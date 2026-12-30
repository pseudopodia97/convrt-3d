"use client";

import { useFrame, useLoader, useThree } from "@react-three/fiber";
import { easing } from "maath";
import { Suspense, useEffect, useMemo, useRef } from "react";
import {
  Color,
  DataUtils,
  EquirectangularReflectionMapping,
  MathUtils,
  Object3D,
  type DataTexture,
  type DirectionalLight,
} from "three";
import { HDRLoader } from "three/examples/jsm/loaders/HDRLoader.js";
import { sunPosition, type LightingPreset } from "@/lib/geometry/sunPosition";
import { useViewerStore } from "@/store/useViewerStore";

interface HdriPreset {
  url: string;
  /** Horizontal position of the sun (or main glow) in the image, 0-1, measured from the file. */
  sunU: number;
  /** Brightest value kept. The HDRI's own sun is cut so the directional light is the only sun. */
  clamp: number;
  intensity: number;
  background: number;
  blur: number;
}

const HDRIS: Record<LightingPreset, HdriPreset> = {
  DAY: { url: "/assets/hdri/kloofendal_48d_partly_cloudy_puresky.hdr", sunU: 0.5947, clamp: 3, intensity: 0.85, background: 0.6, blur: 0.04 },
  GOLDEN_HOUR: { url: "/assets/hdri/qwantani_sunset_puresky.hdr", sunU: 0.5996, clamp: 4, intensity: 0.42, background: 0.3, blur: 0.04 },
  NIGHT: { url: "/assets/hdri/qwantani_night_puresky.hdr", sunU: 0.7827, clamp: 4, intensity: 0.16, background: 0.09, blur: 0.02 },
};

const SHADOW_REFRESH_FRAMES = 20;
const LOW_SUN = new Color("#ff9a4d");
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

interface LoadedHdri {
  texture: DataTexture;
  preset: HdriPreset;
}

function HdriSource({ preset, onReady }: { preset: LightingPreset; onReady: (h: LoadedHdri) => void }) {
  const config = HDRIS[preset];
  const texture = useLoader(HDRLoader, config.url);
  useEffect(() => {
    clampHighlights(texture, config.clamp);
    onReady({ texture, preset: config });
  }, [texture, config, onReady]);
  return null;
}

interface SceneEnvironmentProps {
  /** Half-width in meters of the area that receives sun shadows. */
  shadowRadius?: number;
}

export function SceneEnvironment({ shadowRadius = 12 }: SceneEnvironmentProps) {
  // A tight depth range keeps the shadow bias to millimeters, so light can't leak under walls.
  const sunDistance = shadowRadius * 3;
  const scene = useThree((s) => s.scene);
  const preset = useViewerStore((s) => s.lightingPreset);
  const sun = useRef<DirectionalLight>(null);
  const target = useMemo(() => new Object3D(), []);
  const wanted = useRef<LoadedHdri | null>(null);
  const shown = useRef<LoadedHdri | null>(null);
  const live = useRef({ hour: useViewerStore.getState().sunHour, fade: 0, frame: 0, shadowHour: -1 });

  const onReady = useMemo(() => (h: LoadedHdri) => void (wanted.current = h), []);

  useEffect(() => {
    return () => {
      scene.environment = null;
      scene.background = null;
      shown.current = null;
    };
  }, [scene]);

  useFrame(({ scene }, delta) => {
    const { sunHour, site } = useViewerStore.getState();
    const l = live.current;
    const dt = Math.min(delta, 0.1);

    easing.damp(l, "hour", sunHour, 0.45, dt);
    const { direction, elevationDeg } = sunPosition({ ...site, hour: l.hour });

    if (sun.current) {
      const high = MathUtils.smoothstep(elevationDeg, 4, 35);
      sun.current.position.set(...direction).multiplyScalar(sunDistance);
      sun.current.intensity = 2.2 * MathUtils.smoothstep(elevationDeg, -1, 10);
      sun.current.color.lerpColors(LOW_SUN, HIGH_SUN, high);
      sun.current.visible = sun.current.intensity > 0.001;

      // Redraw shadows while the sun moves, and now and then to pick up newly loaded objects.
      l.frame += 1;
      const moving = Math.abs(l.hour - l.shadowHour) > 0.002;
      if (moving || l.frame % SHADOW_REFRESH_FRAMES === 0) {
        sun.current.shadow.needsUpdate = true;
        l.shadowHour = l.hour;
      }
    }

    // Dim, swap the HDRI at the darkest point, then brighten again.
    const swapping = wanted.current !== shown.current;
    easing.damp(l, "fade", swapping ? 0 : 1, swapping ? 0.12 : 0.35, dt);
    if (swapping && wanted.current && l.fade < 0.06) {
      shown.current = wanted.current;
      scene.environment = scene.background = shown.current.texture;
    }

    if (shown.current) {
      const { intensity, background, blur, sunU } = shown.current.preset;
      scene.environmentIntensity = intensity * l.fade;
      scene.backgroundIntensity = background * l.fade;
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
      <primitive object={target} />
      <directionalLight
        ref={sun}
        target={target}
        castShadow
        shadow-autoUpdate={false}
        shadow-mapSize={[2048, 2048]}
        shadow-bias={-0.0001}
        shadow-normalBias={0.02}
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
