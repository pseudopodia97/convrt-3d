"use client";

import dynamic from "next/dynamic";
import type { ReactNode } from "react";
import type { TowerProject } from "@/lib/geometry/towerLayout";
import { SceneBoundary, SceneLoading } from "../SceneBoundary";

const TowerScene = dynamic(() => import("./TowerScene"), { ssr: false, loading: SceneLoading });

export function TowerStage({ project, children }: { project: TowerProject; children?: ReactNode }) {
  return (
    <div className="absolute inset-0 bg-ink">
      <SceneBoundary>
        <TowerScene project={project}>{children}</TowerScene>
      </SceneBoundary>
    </div>
  );
}
