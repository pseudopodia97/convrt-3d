"use client";

import { usePbrMaterials } from "@/lib/materials/pbrPresets";
import type { Vec3 } from "@/types/project";
import { Box } from "./primitives";

interface FramedWindowProps {
  width: number;
  height: number;
  /** Centre of the opening. */
  at: Vec3;
  /** Rotation about Y. At 0 the glass faces +Z. */
  turn?: number;
  /** Number of glass panes side by side. */
  panes?: number;
}

const FRAME = 0.045;
const DEPTH = 0.07;

/** Slim dark-bronze window or balcony door frame with physical glass. */
export function FramedWindow({ width, height, at, turn = 0, panes = 2 }: FramedWindowProps) {
  const { bronze, windowGlass } = usePbrMaterials();
  const uprights = Array.from({ length: panes + 1 }, (_, i) => i / panes - 0.5);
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
      <mesh material={windowGlass}>
        <planeGeometry args={[width, height]} />
      </mesh>
    </group>
  );
}
