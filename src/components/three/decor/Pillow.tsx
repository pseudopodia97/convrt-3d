"use client";

import { useMemo } from "react";
import type { Material } from "three";
import { pillowGeometry } from "@/lib/geometry/pillowGeometry";
import type { Vec3 } from "@/types/project";

interface PillowProps {
  size: Vec3;
  at: Vec3;
  rotation: Vec3;
  material: Material;
  /** Changes where the creases fall. */
  seed?: number;
}

/** Soft scatter cushion. */
export function Pillow({ size: [w, h, t], at, rotation, material, seed = 0 }: PillowProps) {
  const geometry = useMemo(() => pillowGeometry(w, h, t, seed), [w, h, t, seed]);
  return (
    <mesh geometry={geometry} material={material} position={at} rotation={rotation} castShadow receiveShadow />
  );
}
