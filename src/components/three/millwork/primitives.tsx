"use client";

import { useMemo } from "react";
import type { Material } from "three";
import { metricBox, metricFloor } from "@/lib/geometry/metricGeometry";
import type { Vec3 } from "@/types/project";

interface PartProps {
  at: Vec3;
  material: Material;
}

/** Box centred on `at`, textured at real-world scale. */
export function Box({ size, at, material }: PartProps & { size: Vec3 }) {
  const [w, h, d] = size;
  const geometry = useMemo(() => metricBox(w, h, d), [w, h, d]);
  return <mesh geometry={geometry} material={material} position={at} castShadow receiveShadow />;
}

/** Upward-facing floor, textured at real-world scale. */
export function Floor({ size, at, material }: PartProps & { size: [number, number] }) {
  const [w, d] = size;
  const geometry = useMemo(() => metricFloor(w, d), [w, d]);
  return <mesh geometry={geometry} material={material} position={at} receiveShadow />;
}
