"use client";

import dynamic from "next/dynamic";
import type { RigSceneProps } from "./RigScene";
import { SceneBoundary, SceneLoading } from "../SceneBoundary";

const RigScene = dynamic(() => import("./RigScene"), { ssr: false, loading: SceneLoading });

/** Stand-in scene until the parametric tower exists. */
export function RigStage(props: RigSceneProps) {
  return (
    <div className="absolute inset-0 bg-ink">
      <SceneBoundary>
        <RigScene {...props} />
      </SceneBoundary>
    </div>
  );
}
