"use client";

import { useSearchParams } from "next/navigation";
import { useEffect, useMemo } from "react";
import { TowerHud } from "@/components/hud/TowerHud";
import { TowerStage } from "@/components/three/tower/TowerStage";
import type { LightingPreset } from "@/lib/geometry/sunPosition";
import type { TowerProject } from "@/lib/geometry/towerLayout";
import { useViewerStore } from "@/store/useViewerStore";
import type { FacadeStyle } from "@/types/project";
import { RigProbe } from "../rig/RigProbe";

export function TowerView({ base }: { base: TowerProject }) {
  const params = useSearchParams();
  const style = params.get("style") as FacadeStyle | null;
  const floors = Number(params.get("floors")) || base.site.towerFloors;
  const model = params.get("model") ?? undefined;
  const interior = params.get("interior");
  const light = params.get("light") as LightingPreset | null;
  const project = useMemo(() => {
    const units = Array.from({ length: Math.ceil(floors / base.site.towerFloors) }, (_, i) =>
      base.units.map((u) => {
        const floor = u.floor + i * base.site.towerFloors;
        return { ...u, floor, unitId: `${floor}${u.unitId.slice(-2)}` };
      }),
    )
      .flat()
      .filter((u) => u.floor <= floors);
    const site = { ...base.site, towerFloors: floors, facadeStyle: style ?? base.site.facadeStyle, customExteriorGlbUrl: model };
    const plans = interior ? base.plans.map((p) => ({ ...p, customInteriorGlbUrl: interior })) : base.plans;
    return { ...base, units, site, plans };
  }, [base, floors, style, model, interior]);
  useEffect(() => {
    if (light) useViewerStore.getState().setLightingPreset(light);
  }, [light]);

  return (
    <>
      <TowerStage project={project}>
        <RigProbe />
      </TowerStage>
      <TowerHud project={project} />
    </>
  );
}
