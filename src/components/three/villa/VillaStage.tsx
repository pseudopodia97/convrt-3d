"use client";

import dynamic from "next/dynamic";
import type { TowerProject } from "@/lib/geometry/towerLayout";
import { SceneBoundary, SceneLoading } from "../SceneBoundary";

const VillaScene = dynamic(() => import("./VillaScene"), { ssr: false, loading: SceneLoading });

export function VillaStage({ project, preview }: { project: TowerProject; /** Only shows the villa. For the studio. */ preview?: boolean }) {
  return (
    <div className="absolute inset-0 bg-ink">
      <SceneBoundary>
        <VillaScene project={project} preview={preview} />
      </SceneBoundary>
    </div>
  );
}
