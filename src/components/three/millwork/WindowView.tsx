"use client";

import { useFrame } from "@react-three/fiber";
import { easing } from "maath";
import { useEffect, useMemo, useRef } from "react";
import { Color, ShaderMaterial, Vector3, type Mesh, type Texture } from "three";
import { sunPosition, type LightingPreset } from "@/lib/geometry/sunPosition";
import { colourTexture } from "@/lib/materials/proceduralTextures";
import { useViewerStore } from "@/store/useViewerStore";
import type { Vec3 } from "@/types/project";
import { paintCityView } from "./cityViews";

const views = new Map<LightingPreset, Texture>();
function cityView(preset: LightingPreset) {
  let view = views.get(preset);
  if (!view) views.set(preset, (view = colourTexture(paintCityView(preset))));
  return view;
}

const LEVEL: Record<LightingPreset, number> = { DAY: 1.1, GOLDEN_HOUR: 0.95, NIGHT: 0.9 };

/**
 * Sky and city seen through a window. The pane fills only the opening, but looks up the view by
 * direction, so the city sits at a true distance and never sticks out of the building.
 */
export function WindowView({ size, at, turn }: {
  size: [width: number, height: number];
  at: Vec3;
  /** Rotation about Y. At 0 the view is seen from the +Z side. */
  turn: number;
}) {
  const mesh = useRef<Mesh>(null);
  const shown = useRef<LightingPreset>(useViewerStore.getState().lightingPreset);

  const material = useMemo(() => {
    const preset = useViewerStore.getState().lightingPreset;
    return new ShaderMaterial({
      uniforms: {
        from: { value: cityView(preset) },
        to: { value: cityView(preset) },
        blend: { value: 1 },
        level: { value: LEVEL[preset] },
        sun: { value: new Vector3(0, -1, 0) },
        glow: { value: new Color("#fff0d6") },
      },
      vertexShader: /* glsl */ `
        varying vec3 world;
        varying mat3 toLocal;
        void main() {
          toLocal = transpose(mat3(modelMatrix));
          vec4 p = modelMatrix * vec4(position, 1.0);
          world = p.xyz;
          gl_Position = projectionMatrix * viewMatrix * p;
        }`,
      fragmentShader: /* glsl */ `
        uniform sampler2D from;
        uniform sampler2D to;
        uniform float blend;
        uniform float level;
        uniform vec3 sun;
        uniform vec3 glow;
        varying vec3 world;
        varying mat3 toLocal;
        void main() {
          vec3 dir = normalize(world - cameraPosition);
          vec3 d = toLocal * dir;
          vec2 uv = vec2(
            0.5 + atan(d.x, -d.z) / 3.14159265,
            1.0 - (60.0 - degrees(asin(clamp(d.y, -1.0, 1.0)))) / 150.0
          );
          vec3 view = mix(textureLod(from, uv, 0.0).rgb, textureLod(to, uv, 0.0).rgb, blend);
          float toSun = max(dot(dir, sun), 0.0);
          float up = smoothstep(-0.05, 0.1, sun.y);
          view += glow * up * (0.22 * pow(toSun, 6.0) + 0.6 * pow(toSun, 60.0));
          // Stays under the bloom threshold, so only light fittings get a halo.
          gl_FragColor = vec4(min(view * level, vec3(1.12)), 1.0);
        }`,
    });
  }, []);
  useEffect(() => () => material.dispose(), [material]);

  useFrame((_, delta) => {
    if (!mesh.current) return;
    const { uniforms } = mesh.current.material as ShaderMaterial;
    const { lightingPreset, sunHour, site } = useViewerStore.getState();
    const dt = Math.min(delta, 0.1);
    if (shown.current !== lightingPreset) {
      shown.current = lightingPreset;
      uniforms.from.value = uniforms.to.value;
      uniforms.to.value = cityView(lightingPreset);
      uniforms.blend.value = 0;
    }
    easing.damp(uniforms.blend, "value", 1, 0.4, dt);
    easing.damp(uniforms.level, "value", LEVEL[lightingPreset], 0.4, dt);
    uniforms.sun.value.set(...sunPosition({ ...site, hour: sunHour }).direction);
  });

  return (
    <mesh ref={mesh} material={material} position={at} rotation-y={turn}>
      <planeGeometry args={size} />
    </mesh>
  );
}
