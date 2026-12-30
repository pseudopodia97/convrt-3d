"use client";

import dynamic from "next/dynamic";
import type { FacadeStyle, FloorPlanTemplate } from "@/types/project";
import { SceneBoundary, SceneLoading } from "../SceneBoundary";

const HomePreviewScene = dynamic(() => import("./HomePreviewScene"), { ssr: false, loading: SceneLoading });

/** One home standing alone, seen from above. For the studio. */
export function HomePreview(props: { plan: FloorPlanTemplate; facade: FacadeStyle }) {
  return (
    <div className="absolute inset-0 bg-ink">
      <SceneBoundary>
        <HomePreviewScene {...props} />
      </SceneBoundary>
    </div>
  );
}
