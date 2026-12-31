"use client";

import { usePbrMaterials } from "@/lib/materials/pbrPresets";
import type { PointLight } from "three";
import type { Vec3 } from "@/types/project";
import { usePresetLight, type PresetLevels } from "../lighting/usePresetLight";

const GLOW: PresetLevels = {
  DAY: { intensity: 1.2 },
  GOLDEN_HOUR: { intensity: 2.2 },
  NIGHT: { intensity: 3.4 },
};

/** Offsets from the cluster centre and drop below the ceiling, in meters. */
const GLOBES: { x: number; z: number; drop: number; radius: number }[] = [
  { x: -0.24, z: 0.06, drop: 0.62, radius: 0.1 },
  { x: 0.05, z: -0.16, drop: 0.86, radius: 0.13 },
  { x: 0.26, z: 0.14, drop: 0.5, radius: 0.085 },
];

/** Three opal globes on brass stems. `at` is the fixing point on the ceiling. */
export function PendantCluster({ at }: { at: Vec3 }) {
  const { brass, opalGlow } = usePbrMaterials();
  const light = usePresetLight<PointLight>(GLOW);
  return (
    <group position={at}>
      <mesh material={brass} position-y={-0.015}>
        <cylinderGeometry args={[0.2, 0.2, 0.03, 48]} />
      </mesh>
      {GLOBES.map(({ x, z, drop, radius }) => (
        <group key={x} position={[x * 0.6, 0, z * 0.6]}>
          <mesh material={brass} position-y={-(drop - radius) / 2}>
            <cylinderGeometry args={[0.005, 0.005, drop - radius, 8]} />
          </mesh>
          <mesh material={brass} position-y={-(drop - radius)}>
            <cylinderGeometry args={[0.028, 0.034, 0.05, 24]} />
          </mesh>
          <mesh material={opalGlow} position-y={-drop}>
            <sphereGeometry args={[radius, 40, 24]} />
          </mesh>
        </group>
      ))}
      <pointLight
        ref={light}
        position-y={-0.84}
        color="#ffdfb0"
        intensity={0}
        distance={8}
        decay={2}
        castShadow
        shadow-mapSize={[1024, 1024]}
        shadow-bias={-0.002}
        shadow-normalBias={0.02}
        shadow-radius={5}
      />
    </group>
  );
}
