"use client";

import type { TowerProject } from "@/lib/geometry/towerLayout";
import { useViewerStore } from "@/store/useViewerStore";
import { FloorPanel } from "./FloorPanel";
import { LightingControls } from "./LightingControls";
import { TopBar } from "./TopBar";
import { TowerFilterBar } from "./TowerFilterBar";

export function TowerHud({ project }: { project: TowerProject }) {
  const floorOpen = useViewerStore((s) => s.selectedFloor !== null);
  const { units, homes, location } = project;
  const available = units.filter((u) => u.status === "AVAILABLE").length;
  const sizes = [...new Set(homes.map((h) => h.bhkLabel))].sort().join(" and ");
  return (
    <div className="pointer-events-none absolute inset-0 z-10 flex flex-col gap-3 p-3 sm:p-6">
      <TopBar
        name={project.name}
        detail={`${sizes} homes in ${location.city}. ${available} of ${units.length} available.`}
      />
      <div className="flex min-h-0 flex-1 flex-col justify-end sm:justify-start">
        <FloorPanel project={project} />
      </div>
      {/* On phones the open floor takes this space, so the tower stays in view. */}
      <div
        className={`flex flex-wrap items-end justify-between gap-3 *:pointer-events-auto ${floorOpen ? "max-sm:hidden" : ""}`}
      >
        <TowerFilterBar project={project} />
        <LightingControls sunPath />
      </div>
    </div>
  );
}
