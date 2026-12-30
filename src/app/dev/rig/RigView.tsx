"use client";

import { useSearchParams } from "next/navigation";
import { useEffect } from "react";
import { RigStage } from "@/components/three/rig/RigStage";
import type { LightingPreset } from "@/lib/geometry/sunPosition";
import { useViewerStore } from "@/store/useViewerStore";
import { RigControls } from "./RigControls";
import { RigProbe } from "./RigProbe";

/** `?light=NIGHT&view=living` opens a fixed view without controls, for side-by-side checks. */
export function RigView() {
  const params = useSearchParams();
  const light = params.get("light");
  useEffect(() => {
    if (light) useViewerStore.getState().setLightingPreset(light as LightingPreset);
  }, [light]);
  return (
    <>
      <RigStage startInside={params.get("view") === "living"}>
        <RigProbe />
      </RigStage>
      {!light && <RigControls />}
    </>
  );
}
