"use client";

import { useFrame, useThree } from "@react-three/fiber";
import { easing } from "maath";
import { useEffect, useMemo, useRef } from "react";
import { BufferAttribute, BufferGeometry, ShaderMaterial, Vector3, type Mesh } from "three";
import { useViewerStore } from "@/store/useViewerStore";
import { coverAt, interior, SWAP } from "./interior";

/** Seen by the main camera only, so shadow and contact-shadow passes skip it. */
const BACKDROP_LAYER = 1;

/**
 * Linear HDR inputs that PostFX turns into #06164a (top) and #0c2675 (bottom) on screen.
 * Solve them again if the tone mapping, exposure or grade changes.
 */
export const BACKDROP_TOP = new Vector3(0.0115, 0.0123, 0.0455);
export const BACKDROP_BOTTOM = new Vector3(0.0167, 0.0169, 0.0975);

const sheet = (inFront: boolean) =>
  new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    depthTest: !inFront,
    uniforms: { top: { value: BACKDROP_TOP }, bottom: { value: BACKDROP_BOTTOM }, opacity: { value: 0 } },
    vertexShader: /* glsl */ `
      varying float height;
      void main() {
        height = position.y * 0.5 + 0.5;
        gl_Position = vec4(position.xy, 1.0, 1.0); // On the far plane, behind everything.
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 top;
      uniform vec3 bottom;
      uniform float opacity;
      varying float height;
      void main() {
        gl_FragColor = vec4(mix(bottom, top, smoothstep(0.0, 1.0, height)), opacity);
      }`,
  });

/**
 * Midnight-blue gradient behind the cutaway in dollhouse view. A second sheet in front of
 * everything covers the moment when the tower and the home change places.
 */
export function DollhouseBackdrop() {
  const camera = useThree((s) => s.camera);
  const mesh = useRef<Mesh>(null);
  const cover = useRef<Mesh>(null);
  const fade = useRef({ value: useViewerStore.getState().viewMode === "DOLLHOUSE" ? 1 : 0 });

  const geometry = useMemo(() => {
    const triangle = new BufferGeometry();
    const corners = new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]);
    triangle.setAttribute("position", new BufferAttribute(corners, 3));
    return triangle;
  }, []);

  const material = useMemo(() => sheet(false), []);
  const front = useMemo(() => sheet(true), []);

  useEffect(() => {
    camera.layers.enable(BACKDROP_LAYER);
    mesh.current?.layers.set(BACKDROP_LAYER);
    cover.current?.layers.set(BACKDROP_LAYER);
    return () => {
      camera.layers.disable(BACKDROP_LAYER);
      geometry.dispose();
      material.dispose();
      front.dispose();
    };
  }, [camera, geometry, material, front]);

  useFrame((_, delta) => {
    const { open, walk, staged } = interior;
    if (staged) {
      fade.current.value = open >= SWAP ? 1 - walk : 0;
    } else {
      const shown = useViewerStore.getState().viewMode === "DOLLHOUSE" ? 1 : 0;
      easing.damp(fade.current, "value", shown, 0.45, Math.min(delta, 0.1));
    }
    if (cover.current) {
      const solid = coverAt(open);
      (cover.current.material as ShaderMaterial).uniforms.opacity.value = solid;
      cover.current.visible = solid > 0.002;
    }
    if (!mesh.current) return;
    const live = mesh.current.material as ShaderMaterial;
    live.uniforms.opacity.value = fade.current.value;
    mesh.current.visible = fade.current.value > 0.002;
  });

  return (
    <>
      <mesh ref={mesh} geometry={geometry} material={material} frustumCulled={false} renderOrder={-1000} />
      <mesh ref={cover} geometry={geometry} material={front} frustumCulled={false} renderOrder={1000} visible={false} />
    </>
  );
}
