"use client";

import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import {
  CubeCamera,
  HalfFloatType,
  Vector3,
  WebGLCubeRenderTarget,
  type Mesh,
  type MeshPhysicalMaterial,
} from "three";
import { usePbrMaterials } from "@/lib/materials/pbrPresets";
import { useViewerStore } from "@/store/useViewerStore";
import type { Vec3 } from "@/types/project";
import { Box } from "./primitives";
import { WindowView } from "./WindowView";

interface FramedWindowProps {
  width: number;
  height: number;
  /** Centre of the opening. */
  at: Vec3;
  /** Rotation about Y. At 0 the glass faces +Z, into the room. */
  turn?: number;
  /** Number of glass panes side by side. */
  panes?: number;
}

const FRAME = 0.045;
const DEPTH = 0.07;
/** Seconds after a lighting or view change before the room is captured again. */
const SETTLE = 1.4;

/** Slim dark-bronze window or balcony door, with a city view and glass that reflects the room. */
export function FramedWindow({ width, height, at, turn = 0, panes = 2 }: FramedWindowProps) {
  const { bronze, windowGlass } = usePbrMaterials();
  const glass = useRef<Mesh>(null);
  const uprights = Array.from({ length: panes + 1 }, (_, i) => i / panes - 0.5);

  const probe = useMemo(
    () => new CubeCamera(0.1, 30, new WebGLCubeRenderTarget(256, { type: HalfFloatType })),
    [],
  );
  const capture = useRef({ key: "", wait: SETTLE });

  useEffect(() => {
    const target = probe.renderTarget;
    return () => {
      if (windowGlass.envMap === target.texture) windowGlass.setValues({ envMap: null });
      target.dispose();
    };
  }, [probe, windowGlass]);

  // Photograph the room from just inside the glass, once things have stopped changing.
  useFrame(({ gl, scene }, delta) => {
    const mesh = glass.current;
    if (!mesh) return;
    const { lightingPreset, viewMode, isTransitioning } = useViewerStore.getState();
    const c = capture.current;
    const key = `${lightingPreset} ${viewMode}`;
    if (key !== c.key || isTransitioning) {
      c.key = key;
      c.wait = SETTLE;
      return;
    }
    if (c.wait <= 0) return;
    c.wait -= delta;
    if (c.wait > 0) return;
    mesh.localToWorld(probe.position.copy(new Vector3(0, 0, 0.5)));
    mesh.visible = false;
    probe.update(gl, scene);
    mesh.visible = true;
    const material = mesh.material as MeshPhysicalMaterial;
    if (material.envMap !== probe.renderTarget.texture) {
      material.envMap = probe.renderTarget.texture;
      material.needsUpdate = true;
    }
  });

  return (
    <group position={at} rotation-y={turn}>
      <Box size={[width, FRAME, DEPTH]} at={[0, (height - FRAME) / 2, 0]} material={bronze} />
      <Box size={[width, FRAME, DEPTH]} at={[0, (FRAME - height) / 2, 0]} material={bronze} />
      {uprights.map((t) => (
        <Box
          key={t}
          size={[FRAME, height, DEPTH]}
          at={[t * (width - FRAME), 0, 0]}
          material={bronze}
        />
      ))}
      <mesh ref={glass} material={windowGlass}>
        <planeGeometry args={[width, height]} />
      </mesh>
      <WindowView size={[width, height]} at={[0, 0, -0.05]} turn={0} />
    </group>
  );
}
