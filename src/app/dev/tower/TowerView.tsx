"use client";

import { useSearchParams } from "next/navigation";
import { useEffect, useMemo } from "react";
import { LightingControls } from "@/components/hud/LightingControls";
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
  const light = params.get("light") as LightingPreset | null;
  const project = useMemo(() => {
    const units = Array.from({ length: Math.ceil(floors / base.site.towerFloors) }, (_, i) =>
      base.units.map((u) => ({ ...u, floor: u.floor + i * base.site.towerFloors })),
    )
      .flat()
      .filter((u) => u.floor <= floors);
    const site = { ...base.site, towerFloors: floors, facadeStyle: style ?? base.site.facadeStyle };
    return { ...base, units, site };
  }, [base, floors, style]);
  useEffect(() => {
    if (light) useViewerStore.getState().setLightingPreset(light);
  }, [light]);

  return (
    <>
      <TowerStage project={project}>
        <RigProbe />
      </TowerStage>
      <div className="absolute bottom-6 left-6">
        <LightingControls />
      </div>
    </>
  );
}
