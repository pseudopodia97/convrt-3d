"use client";

import type { TowerProject } from "@/lib/geometry/towerLayout";
import { useViewerStore } from "@/store/useViewerStore";
import { FloorPanel } from "./FloorPanel";
import { LightingControls } from "./LightingControls";
import { BookingDialog } from "./BookingDialog";
import { MoveHint } from "./MoveHint";
import { RoomHud, RoomList } from "./RoomHud";
import { TopBar } from "./TopBar";
import { TowerFilterBar } from "./TowerFilterBar";
import { UnitInspector } from "./UnitInspector";

export function TowerHud({ project, embedded }: { project: TowerProject; embedded?: boolean }) {
  const floorOpen = useViewerStore((s) => s.selectedFloor !== null);
  const inHome = useViewerStore((s) => s.selectedUnitId !== null);
  const walking = useViewerStore((s) => s.selectedUnitId !== null && s.homeView === "WALK");
  const { units, homes, location } = project;
  const available = units.filter((u) => u.status === "AVAILABLE").length;
  const sizes = new Intl.ListFormat("en-GB").format([...new Set(homes.map((h) => h.bhkLabel))].sort());
  return (
    <div data-walking={walking || undefined} className="pointer-events-none absolute inset-0 z-10 flex flex-col gap-3 p-3 sm:p-6 short:p-3">
      {walking && (
        <div aria-hidden className="absolute inset-x-0 bottom-0 -z-10 h-2/5 bg-linear-to-t from-ink/70 to-transparent" />
      )}
      <TopBar
        name={project.name}
        embedded={embedded}
        detail={units.length ? `${sizes} homes in ${location.city}. ${available} of ${units.length} available.` : `${location.city}. No homes yet.`}
      />
      <div className="flex min-h-0 flex-1 flex-col justify-end sm:justify-start">
        <FloorPanel project={project} />
        {walking ? <RoomList project={project} /> : <UnitInspector project={project} />}
      </div>
      <div className="flex">
        {!walking && <MoveHint />}
      </div>
      {/* On phones and low screens the open panel takes this space. */}
      <div
        className={`flex flex-wrap items-end justify-between gap-3 *:pointer-events-auto ${(floorOpen || inHome) && !walking ? "max-sm:hidden short:hidden" : ""}`}
      >
        {!inHome && <TowerFilterBar project={project} />}
        {walking && <RoomHud project={project} />}
        <LightingControls sunPath={!inHome} />
      </div>
      <BookingDialog slug={project.slug} projectName={project.name} units={units} />
    </div>
  );
}
