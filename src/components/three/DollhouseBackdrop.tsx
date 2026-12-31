"use client";

import { useFrame, useThree } from "@react-three/fiber";
import { easing } from "maath";
import { useEffect, useMemo, useRef } from "react";
import { BufferAttribute, BufferGeometry, ShaderMaterial, Vector3, type Mesh } from "three";
import type { LightingPreset } from "@/lib/geometry/sunPosition";
import { useViewerStore } from "@/store/useViewerStore";
import { interior } from "./interior";

/** Seen by the main camera only, so shadow and contact-shadow passes skip it. */
const BACKDROP_LAYER = 1;

/**
 * Linear HDR inputs, solved so that PostFX turns them into the screen colours noted above each.
 * Solve them again if the tone mapping, exposure or grade changes.
 */
const BACKDROPS: Record<LightingPreset, { top: Vector3; bottom: Vector3 }> = {
  // #b4c3ce to #d9dad8
  DAY: { top: new Vector3(0.3681, 0.4804, 0.5979), bottom: new Vector3(0.7847, 0.8039, 0.7719) },
  // #a89289 to #d9ab86
  GOLDEN_HOUR: { top: new Vector3(0.2861, 0.1978, 0.1673), bottom: new Vector3(0.6762, 0.3143, 0.1426) },
  // #0c1018 to #272d3a
  NIGHT: { top: new Vector3(0.0105, 0.0116, 0.0148), bottom: new Vector3(0.0232, 0.0253, 0.0345) },
};

/** The live colours, shared with the tower's materials, which blend into them. */
export const backdropUniforms = {
  backdropTop: { value: BACKDROPS.GOLDEN_HOUR.top.clone() },
  backdropBottom: { value: BACKDROPS.GOLDEN_HOUR.bottom.clone() },
};

/** Plain studio gradient behind the cutaway in dollhouse view, in the tones of the time of day. */
export function DollhouseBackdrop() {
  const camera = useThree((s) => s.camera);
  const mesh = useRef<Mesh>(null);
  const fade = useRef({ value: useViewerStore.getState().viewMode === "DOLLHOUSE" ? 1 : 0 });

  const geometry = useMemo(() => {
    const triangle = new BufferGeometry();
    const corners = new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]);
    triangle.setAttribute("position", new BufferAttribute(corners, 3));
    return triangle;
  }, []);

  const material = useMemo(
    () =>
      new ShaderMaterial({
        transparent: true,
        depthWrite: false,
        uniforms: { ...backdropUniforms, opacity: { value: 0 } },
        vertexShader: /* glsl */ `
          varying float height;
          void main() {
            height = position.y * 0.5 + 0.5;
            gl_Position = vec4(position.xy, 1.0, 1.0); // On the far plane, behind everything.
          }`,
        fragmentShader: /* glsl */ `
          uniform vec3 backdropTop;
          uniform vec3 backdropBottom;
          uniform float opacity;
          varying float height;
          void main() {
            gl_FragColor = vec4(mix(backdropBottom, backdropTop, smoothstep(0.0, 1.0, height)), opacity);
          }`,
      }),
    [],
  );

  useEffect(() => {
    camera.layers.enable(BACKDROP_LAYER);
    mesh.current?.layers.set(BACKDROP_LAYER);
    return () => {
      camera.layers.disable(BACKDROP_LAYER);
      geometry.dispose();
      material.dispose();
    };
  }, [camera, geometry, material]);

  useFrame((_, delta) => {
    const { open, walk, staged } = interior;
    if (staged) {
      fade.current.value = open ? 1 - walk : 0;
    } else {
      const shown = useViewerStore.getState().viewMode === "DOLLHOUSE" ? 1 : 0;
      easing.damp(fade.current, "value", shown, 0.45, Math.min(delta, 0.1));
    }
    const { top, bottom } = BACKDROPS[useViewerStore.getState().lightingPreset];
    const ease = 1 - Math.exp(-Math.min(delta, 0.1) * 3.5);
    backdropUniforms.backdropTop.value.lerp(top, ease);
    backdropUniforms.backdropBottom.value.lerp(bottom, ease);
    if (!mesh.current) return;
    const live = mesh.current.material as ShaderMaterial;
    live.uniforms.opacity.value = fade.current.value;
    mesh.current.visible = fade.current.value > 0.002;
  });

  return <mesh ref={mesh} geometry={geometry} material={material} frustumCulled={false} renderOrder={-1000} />;
}
