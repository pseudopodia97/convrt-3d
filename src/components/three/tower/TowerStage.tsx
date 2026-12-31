"use client";

import dynamic from "next/dynamic";
import type { ReactNode } from "react";
import type { TowerProject } from "@/lib/geometry/towerLayout";
import { SceneBoundary, SceneLoading } from "../SceneBoundary";

const TowerScene = dynamic(() => import("./TowerScene"), { ssr: false, loading: SceneLoading });

export function TowerStage({ project, preview, children }: {
  project: TowerProject;
  /** Only shows the tower, and refits the view when its size changes. For the studio. */
  preview?: boolean;
  children?: ReactNode;
}) {
  return (
    <div className="absolute inset-0 bg-ink">
      <SceneBoundary>
        <TowerScene project={project} preview={preview}>{children}</TowerScene>
      </SceneBoundary>
    </div>
  );
}
