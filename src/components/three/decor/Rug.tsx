"use client";

import { usePbrMaterials } from "@/lib/materials/pbrPresets";
import { Box } from "../millwork/primitives";

const THICKNESS = 0.015;
const BORDER = 0.09;

/** Hand-woven rug, 1.5 cm thick, with a darker bound edge. */
export function Rug({ size: [w, d], at: [x, z] }: {
  size: [width: number, depth: number];
  at: [x: number, z: number];
}) {
  const { rug, rugEdge } = usePbrMaterials();
  return (
    <group position={[x, 0, z]}>
      <Box size={[w, THICKNESS - 0.002, d]} at={[0, THICKNESS / 2 - 0.001, 0]} material={rugEdge} />
      <Box size={[w - BORDER, THICKNESS, d - BORDER]} at={[0, THICKNESS / 2, 0]} material={rug} />
    </group>
  );
}
