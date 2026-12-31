"use client";

import { useLayoutEffect, useMemo, useRef } from "react";
import { Matrix4, type InstancedMesh } from "three";
import { metricBox } from "@/lib/geometry/metricGeometry";
import { usePbrMaterials } from "@/lib/materials/pbrPresets";
import type { Vec3 } from "@/types/project";
import { Box } from "./primitives";

const SLAT = 0.042;
const PITCH = 0.062;
const DEPTH = 0.028;
/** Thicker than a baseboard stands proud, so the two never share a surface. */
const BACKING = 0.02;

interface SlatWallProps {
  width: number;
  height: number;
  /** Centre of the panel's bottom edge, on the wall surface. */
  at: Vec3;
  /** Rotation about Y. At 0 the panel faces +Z. */
  turn?: number;
  /** Turn off where many small lights would make the narrow gaps shimmer. */
  slatShadows?: boolean;
}

/** Vertical oak slats on a dark backing, for feature walls. */
export function SlatWall({ width, height, at, turn = 0, slatShadows = true }: SlatWallProps) {
  const m = usePbrMaterials();
  const slats = useRef<InstancedMesh>(null);
  const count = Math.max(1, Math.floor(width / PITCH));
  const geometry = useMemo(() => metricBox(SLAT, height, DEPTH), [height]);

  useLayoutEffect(() => {
    const mesh = slats.current;
    if (!mesh) return;
    const matrix = new Matrix4();
    for (let i = 0; i < count; i++) {
      matrix.makeTranslation((i - (count - 1) / 2) * PITCH, height / 2, BACKING + DEPTH / 2);
      mesh.setMatrixAt(i, matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingSphere();
  }, [count, height]);

  return (
    <group position={at} rotation-y={turn}>
      <Box size={[width, height, BACKING]} at={[0, height / 2, BACKING / 2]} material={m.slatBacking} />
      <instancedMesh
        key={count}
        ref={slats}
        args={[geometry, m.oakPanel, count]}
        castShadow={slatShadows}
        receiveShadow
      />
    </group>
  );
}
