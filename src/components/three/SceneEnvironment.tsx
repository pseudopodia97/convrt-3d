"use client";

import { useFrame, useLoader, useThree } from "@react-three/fiber";
import { easing } from "maath";
import { Suspense, useEffect, useMemo, useRef } from "react";
import {
  Color,
  DataTexture,
  DataUtils,
  EquirectangularReflectionMapping,
  HalfFloatType,
  LinearFilter,
  MathUtils,
  Object3D,
  RGBAFormat,
  type DirectionalLight,
  type HemisphereLight,
} from "three";
import { HDRLoader } from "three/examples/jsm/loaders/HDRLoader.js";
import { sunPosition, type LightingPreset } from "@/lib/geometry/sunPosition";
import { useViewerStore, type ViewMode } from "@/store/useViewerStore";
import { interior } from "./interior";

interface HdriPreset {
  url: string;
  /** Horizontal position of the sun (or main glow) in the image, 0-1, measured from the file. */
  sunU: number;
  /** Brightest value kept. The HDRI's own sun is cut so the directional light is the only sun. */
  clamp: number;
  intensity: number;
  background: number;
  blur: number;
  /** Tint applied to light and reflections only; the visible sky keeps its own colours. */
  balance: [number, number, number];
  /** Warm fill standing in for light bounced around the room. */
  fill: number;
}

const HDRIS: Record<LightingPreset, HdriPreset> = {
  DAY: { url: "/assets/hdri/kloofendal_48d_partly_cloudy_puresky.hdr", sunU: 0.5947, clamp: 3, intensity: 0.45, background: 0.75, blur: 0.04, balance: [1.05, 1, 0.93], fill: 0.45 },
  GOLDEN_HOUR: { url: "/assets/hdri/qwantani_sunset_puresky.hdr", sunU: 0.5996, clamp: 4, intensity: 0.24, background: 0.45, blur: 0.04, balance: [1.25, 1, 0.74], fill: 0.35 },
  NIGHT: { url: "/assets/hdri/qwantani_night_puresky.hdr", sunU: 0.7827, clamp: 4, intensity: 0.12, background: 0.09, blur: 0.02, balance: [1.08, 1, 0.92], fill: 0.25 },
};

const SHADOW_REFRESH_FRAMES = 20;
/** Refreshes after the last change. Redrawing for ever would stutter every walk through a home. */
const SHADOW_REFRESHES = 12;
const LOW_SUN_INTENSITY = 5.5;
const HIGH_SUN_INTENSITY = 4;
/** The dollhouse has no ceiling, so full sun would burn out its walls. */
const OPEN_ROOF_SUN = 0.6;
/**
 * Outdoors nothing blocks the sky, so it does far more of the lighting than in a room, where
 * these levels are kept low to leave the work to the fixtures.
 */
const OUTDOOR_SKY: Record<LightingPreset, number> = { DAY: 1.7, GOLDEN_HOUR: 1.9, NIGHT: 0.5 };
/** Under a ceiling the sun only reaches a patch of floor, so its bounce has to come from here. */
const CEILING_SKY: Record<LightingPreset, number> = { DAY: 2.1, GOLDEN_HOUR: 1.5, NIGHT: 1 };
/** Bounced room light has no place outside, and at night it would grey out the whole city. */
const OUTDOOR_FILL: Record<LightingPreset, number> = { DAY: 0.35, GOLDEN_HOUR: 0.3, NIGHT: 0.05 };
/** Low sun hits a facade square on, so it needs holding back to keep pale slabs from glowing. */
const OUTDOOR_SUN: Record<LightingPreset, number> = { DAY: 0.85, GOLDEN_HOUR: 0.62, NIGHT: 0.62 };
const LOW_SUN = new Color("#ffa45c");
const HIGH_SUN = new Color("#fff3e2");

function clampHighlights(texture: DataTexture, max: number) {
  if (texture.userData.clamped) return;
  const data = texture.image.data as unknown as Uint16Array;
  const limit = DataUtils.toHalfFloat(max);
  // Positive half floats sort like their integer bits, so no decoding is needed.
  for (let i = 0; i < data.length; i++) if (data[i] > limit && i % 4 !== 3) data[i] = limit;
  texture.mapping = EquirectangularReflectionMapping;
  texture.needsUpdate = true;
  texture.userData.clamped = true;
}

/** How much of the sky's own colour reaches surfaces. Interiors photograph as nearly neutral. */
const LIGHT_SATURATION = 0.35;

/** Half-size, white-balanced copy for lighting, so a blue sky doesn't turn cream walls grey. */
function lightingCopy(source: DataTexture, balance: HdriPreset["balance"]) {
  const { width, height } = source.image as { width: number; height: number };
  const from = source.image.data as unknown as Uint16Array;
  const w = width / 2;
  const h = height / 2;
  const to = new Uint16Array(w * h * 4);
  const rgb = [0, 0, 0];
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * 2 * width + x * 2) * 4;
      for (let c = 0; c < 3; c++) {
        rgb[c] = (DataUtils.fromHalfFloat(from[i + c]) + DataUtils.fromHalfFloat(from[i + width * 4 + 4 + c])) / 2;
      }
      const grey = 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2];
      const o = (y * w + x) * 4;
      for (let c = 0; c < 3; c++) {
        to[o + c] = DataUtils.toHalfFloat(MathUtils.lerp(grey, rgb[c], LIGHT_SATURATION) * balance[c]);
      }
      to[o + 3] = 15360; // 1.0 as a half float
    }
  }
  const copy = new DataTexture(to, w, h, RGBAFormat, HalfFloatType, EquirectangularReflectionMapping);
  copy.flipY = source.flipY;
  copy.magFilter = copy.minFilter = LinearFilter;
  copy.colorSpace = source.colorSpace;
  copy.needsUpdate = true;
  return copy;
}

interface LoadedHdri {
  texture: DataTexture;
  light: DataTexture;
  preset: HdriPreset;
}

function HdriSource({ preset, onReady }: { preset: LightingPreset; onReady: (h: LoadedHdri) => void }) {
  const config = HDRIS[preset];
  const texture = useLoader(HDRLoader, config.url);
  useEffect(() => {
    clampHighlights(texture, config.clamp);
    // Kept on the texture, which the loader caches, so each sky is converted once.
    texture.userData.light ??= lightingCopy(texture, config.balance);
    onReady({ texture, light: texture.userData.light, preset: config });
  }, [texture, config, onReady]);
  return null;
}

/** Which light levels apply. In a tower scene they change with what is shown, not at take-off. */
function lightingMode(viewMode: ViewMode): ViewMode {
  if (!interior.staged) return viewMode;
  if (!interior.close) return "TOWER";
  return interior.walk > 0.5 ? "ROOM" : "DOLLHOUSE";
}

interface SceneEnvironmentProps {
  /** Half-width in meters of the area that receives sun shadows. */
  shadowRadius?: number;
  /** Height the shadow area is centred on. */
  shadowCenterY?: number;
}

export function SceneEnvironment({ shadowRadius = 12, shadowCenterY = 0 }: SceneEnvironmentProps) {
  // A tight depth range keeps the shadow bias to millimeters, so light can't leak under walls.
  const sunDistance = shadowRadius * 3;
  const scene = useThree((s) => s.scene);
  const preset = useViewerStore((s) => s.lightingPreset);
  const sun = useRef<DirectionalLight>(null);
  const fillLight = useRef<HemisphereLight>(null);
  const target = useMemo(() => new Object3D(), []);
  const wanted = useRef<LoadedHdri | null>(null);
  const shown = useRef<LoadedHdri | null>(null);
  const live = useRef({ hour: useViewerStore.getState().sunHour, fade: 0, inside: false, radius: 0, roof: 1, sky: 1, frame: 0, shadowHour: -1, refreshes: 0, scene: "" });

  const onReady = useMemo(() => (h: LoadedHdri) => void (wanted.current = h), []);

  useEffect(() => {
    return () => {
      scene.environment = null;
      scene.background = null;
      shown.current = null;
    };
  }, [scene]);

  useFrame(({ scene }, delta) => {
    const { sunHour, site, viewMode: view, lightingPreset } = useViewerStore.getState();
    const viewMode = lightingMode(view);
    const l = live.current;
    const dt = Math.min(delta, 0.1);

    easing.damp(l, "hour", sunHour, 0.45, dt);
    const { direction, elevationDeg } = sunPosition({ ...site, hour: l.hour });

    const sunLevel = { TOWER: OUTDOOR_SUN[lightingPreset], DOLLHOUSE: OPEN_ROOF_SUN, ROOM: 1 }[viewMode];
    // The plan is lit from its first frame; everything else fades.
    const smooth = interior.close === l.inside || interior.walk > 0.5 ? 0.5 : 0;
    easing.damp(l, "roof", sunLevel, smooth, dt);
    easing.damp(l, "sky", viewMode === "TOWER" ? OUTDOOR_SKY[lightingPreset] : interior.walk > 0.5 ? CEILING_SKY[lightingPreset] : 1, smooth, dt);
    if (sun.current) {
      const high = MathUtils.smoothstep(elevationDeg, 4, 35);
      // Shadows cover the whole tower, or closely fit the home that has been opened.
      const inside = interior.close;
      if (inside !== l.inside || (inside && l.radius !== interior.radius)) {
        l.inside = inside;
        l.radius = interior.radius;
        const { shadow } = sun.current;
        const radius = inside ? interior.radius : shadowRadius;
        Object.assign(shadow.camera, { left: -radius, right: radius, top: radius, bottom: -radius, far: radius * 6 });
        shadow.camera.updateProjectionMatrix();
        shadow.bias = inside || shadowRadius <= 40 ? -0.0003 : -0.0001;
        shadow.normalBias = inside || shadowRadius <= 40 ? 0.02 : 0.08;
        shadow.needsUpdate = true;
        if (inside) sun.current.target.position.copy(interior.centre);
        else sun.current.target.position.set(0, shadowCenterY, 0);
      }
      sun.current.position
        .set(...direction)
        .multiplyScalar(inside ? interior.radius * 3 : sunDistance)
        .add(sun.current.target.position);
      sun.current.intensity =
        l.roof *
        MathUtils.lerp(LOW_SUN_INTENSITY, HIGH_SUN_INTENSITY, high) *
        MathUtils.smoothstep(elevationDeg, -1, 10);
      sun.current.color.lerpColors(LOW_SUN, HIGH_SUN, high);

      // Redraw shadows while the sun moves, and now and then to pick up newly loaded objects.
      l.frame += 1;
      const moving = Math.abs(l.hour - l.shadowHour) > 0.002;
      // The tower scene settles; elsewhere objects may still be loading.
      const { showFurniture, selectedUnitId } = useViewerStore.getState();
      const shows = `${selectedUnitId}${showFurniture}${inside}${interior.walk > 0.5}${interior.version}`;
      if (moving || shows !== l.scene) l.refreshes = 0;
      l.scene = shows;
      const due = l.frame % SHADOW_REFRESH_FRAMES === 0 && l.refreshes < SHADOW_REFRESHES;
      if (due) l.refreshes += 1;
      if (moving || due) {
        sun.current.shadow.needsUpdate = true;
        l.shadowHour = l.hour;
      }
    }

    // Dim, swap the HDRI at the darkest point, then brighten again.
    const swapping = wanted.current !== shown.current;
    easing.damp(l, "fade", swapping ? 0 : 1, swapping ? 0.12 : 0.35, dt);
    if (swapping && wanted.current && l.fade < 0.06) {
      shown.current = wanted.current;
      scene.background = shown.current.texture;
      scene.environment = shown.current.light;
    }

    if (shown.current) {
      const { intensity, background, blur, fill, sunU } = shown.current.preset;
      scene.environmentIntensity = intensity * l.sky * l.fade;
      scene.backgroundIntensity = background * l.fade;
      if (fillLight.current) {
        const level = viewMode === "TOWER" ? OUTDOOR_FILL[lightingPreset] : fill;
        easing.damp(fillLight.current, "intensity", level, smooth, dt);
      }
      scene.backgroundBlurriness = blur;
      // Turn the HDRI so its sun shares the directional light's bearing.
      const imageAngle = (sunU - 0.5) * Math.PI * 2;
      const turn = imageAngle - Math.atan2(direction[2], direction[0]);
      scene.environmentRotation.set(0, turn, 0);
      scene.backgroundRotation.set(0, turn, 0);
    }
  });

  return (
    <>
      <color attach="background" args={["#0b0b0c"]} />
      <Suspense fallback={null}>
        <HdriSource preset={preset} onReady={onReady} />
      </Suspense>
      <hemisphereLight ref={fillLight} args={["#f8fafc", "#e2d9ce", 0]} />
      <primitive object={target} position-y={shadowCenterY} />
      <directionalLight
        ref={sun}
        target={target}
        castShadow
        shadow-autoUpdate={false}
        shadow-mapSize={shadowRadius > 40 ? [4096, 4096] : [2048, 2048]}
        // Scaled so the offset stays about 1.5 cm in a room and a few centimeters outdoors.
        shadow-bias={shadowRadius > 40 ? -0.0001 : -0.0003}
        shadow-normalBias={shadowRadius > 40 ? 0.08 : 0.02}
        shadow-radius={4}
      >
        <orthographicCamera
          attach="shadow-camera"
          args={[-shadowRadius, shadowRadius, shadowRadius, -shadowRadius, 1, sunDistance * 2]}
        />
      </directionalLight>
    </>
  );
}
