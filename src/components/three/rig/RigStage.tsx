"use client";

import dynamic from "next/dynamic";
import { SceneBoundary, SceneLoading } from "../SceneBoundary";

const RigScene = dynamic(() => import("./RigScene"), { ssr: false, loading: SceneLoading });

/** Stand-in scene until the parametric tower exists. */
export function RigStage({ children }: { children?: React.ReactNode }) {
  return (
    <div className="absolute inset-0 bg-ink">
      <SceneBoundary>
        <RigScene>{children}</RigScene>
      </SceneBoundary>
    </div>
  );
}
