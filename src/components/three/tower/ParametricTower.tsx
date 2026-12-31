"use client";

import { useMemo } from "react";
import { buildFacade, type Part } from "@/lib/geometry/facade";
import type { TowerLayout } from "@/lib/geometry/towerLayout";
import { seeded } from "@/lib/materials/proceduralTextures";
import type { FacadeStyle } from "@/types/project";
import { clump } from "./foliage";
import { Instances } from "./Instances";
import { towerMaterials } from "./towerMaterials";

const leafShape = clump(5, 1, 1);

/** Shrubs along each planter, slightly irregular so rows don't look stamped. */
function plant(planters: Part[]): { troughs: Part[]; leaves: Part[] } {
  const random = seeded(17);
  const troughs = planters.map((p) => ({ ...p, sy: p.sy * 0.7, y: p.y - p.sy * 0.15 }));
  const leaves = planters.flatMap((p) => {
    const count = Math.max(1, Math.round(p.sx / 0.5));
    return Array.from({ length: count }, (_, i): Part => {
      const along = ((i + 0.5) / count - 0.5) * p.sx + (random() - 0.5) * 0.15;
      const size = 0.55 + random() * 0.4;
      return {
        ...p,
        x: p.x + Math.cos(p.angle) * along,
        z: p.z - Math.sin(p.angle) * along,
        y: p.y + p.sy * 0.2 + size * 0.3,
        angle: random() * 6,
        sx: size,
        sy: size,
        sz: size,
      };
    });
  });
  return { troughs, leaves };
}

/** The whole tower, generated from its homes. About a dozen draw calls at any height. */
export function ParametricTower({ layout, style }: { layout: TowerLayout; style: FacadeStyle }) {
  const facade = useMemo(() => buildFacade(layout, style), [layout, style]);
  const { troughs, leaves } = useMemo(() => plant(facade.planters), [facade]);
  const m = towerMaterials(style);
  return (
    <group>
      <Instances parts={facade.slabs} material={m.slabs} castShadow receiveShadow />
      <Instances parts={facade.balconySlabs} material={m.balconySlabs} castShadow receiveShadow />
      <Instances parts={facade.walls} material={m.walls} castShadow receiveShadow />
      <Instances parts={facade.glass} material={m.glass} receiveShadow />
      <Instances parts={facade.frames} material={m.frames} receiveShadow />
      <Instances parts={facade.railCaps} material={m.frames} receiveShadow />
      <Instances parts={facade.fins} material={m.frames} castShadow receiveShadow />
      <Instances parts={facade.uplights} material={m.uplights} />
      <Instances parts={facade.strips} material={m.strips} />
      <Instances parts={troughs} material={m.frames} receiveShadow />
      <Instances parts={leaves} material={m.leaves} shape={leafShape} castShadow receiveShadow />
      <Instances parts={facade.railGlass} material={m.railGlass} renderOrder={2} />
    </group>
  );
}
