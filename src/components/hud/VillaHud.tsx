"use client";

import { Footprints, LayoutPanelTop } from "lucide-react";
import type { TowerProject } from "@/lib/geometry/towerLayout";
import { formatPrice } from "@/lib/units/filterUnits";
import { useViewerStore } from "@/store/useViewerStore";
import { BookingDialog } from "./BookingDialog";
import { LightingControls } from "./LightingControls";
import { MoveHint } from "./MoveHint";
import { levelsOf } from "./openHome";
import { RoomHud, RoomList } from "./RoomHud";
import { TopBar } from "./TopBar";
import { UnitInspector } from "./UnitInspector";
import { STATUS } from "./unitLabels";

const choice =
  "rounded-xl px-3 py-2 text-left text-sm whitespace-nowrap text-stone transition-colors hover:text-ivory aria-pressed:bg-ivory/12 aria-pressed:text-ivory disabled:opacity-50";

/** The whole house, or one of its levels. */
function LevelSelector({ project }: { project: TowerProject }) {
  const floor = useViewerStore((s) => s.selectedFloor);
  const inside = useViewerStore((s) => s.selectedUnitId !== null);
  const open = useViewerStore((s) => s.homeOpen);
  const section = useViewerStore((s) => s.section);
  const { setLevel, setSelectedFloor, setHoveredFloor, leaveHome } = useViewerStore.getState();
  const whole = () => {
    if (inside) leaveHome();
    setSelectedFloor(null);
  };
  return (
    <div role="group" aria-label="Levels" className="glass pointer-events-auto flex w-fit max-w-full gap-1 overflow-x-auto rounded-2xl p-2 sm:flex-col">
      <button type="button" aria-pressed={!inside && floor === null} onClick={whole} className={choice}>
        Whole Villa
      </button>
      {levelsOf(project).map(({ number, name }) => (
        <button
          key={number}
          type="button"
          disabled={inside && !open}
          aria-pressed={!section && (inside ? (floor ?? 1) : floor) === number}
          onPointerEnter={() => !inside && setHoveredFloor(number)}
          onPointerLeave={() => !inside && setHoveredFloor(null)}
          onClick={() => (inside ? setLevel(number) : setSelectedFloor(number))}
          className={choice}
        >
          {name}
        </button>
      ))}
    </div>
  );
}

function ViewChoice() {
  const section = useViewerStore((s) => s.section);
  const open = useViewerStore((s) => s.homeOpen);
  const { setSection } = useViewerStore.getState();
  return (
    <div role="group" aria-label="Floor plan view" className="flex rounded-xl border border-line p-1">
      <button type="button" disabled={!open} aria-pressed={!section} onClick={() => setSection(false)} className={`${choice} flex-1 text-center`}>
        Single Level
      </button>
      <button type="button" disabled={!open} aria-pressed={section} onClick={() => setSection(true)} className={`${choice} flex-1 text-center`}>
        Stacked Section
      </button>
    </div>
  );
}

/** Price and ways in, while the villa is seen from outside. */
function VillaCard({ project }: { project: TowerProject }) {
  const floor = useViewerStore((s) => s.selectedFloor);
  const { enterHome, setBooking } = useViewerStore.getState();
  const unit = project.units[0];
  if (!unit) return null;
  const levels = levelsOf(project);
  const level = levels.find((l) => l.number === floor);
  const names = (level?.plan.rooms ?? []).map((r) => r.name);
  return (
    <section aria-label={project.name} className="glass pointer-events-auto rounded-2xl p-4 sm:fixed sm:top-20 sm:right-4 sm:w-[340px] sm:max-w-[90vw] sm:p-5">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="font-display text-2xl">{level?.name ?? levels[0]?.plan.bhkLabel}</h2>
        <p className="text-lg tabular-nums">{formatPrice(unit.priceINR)}</p>
      </div>
      <div className="mt-1 flex justify-between gap-3 text-sm text-stone">
        <p>{level ? names.join(", ") : `${levels.length} levels on a ${project.site.plotWidthM} × ${project.site.plotDepthM} m plot`}</p>
        <p className={STATUS[unit.status].tone}>{STATUS[unit.status].label}</p>
      </div>
      <div className="mt-4 flex gap-2">
        <button type="button" onClick={() => enterHome(unit.unitId)} className="flex flex-1 items-center justify-center gap-2 rounded-full border border-line py-2.5 text-sm transition-colors hover:border-gold/60">
          <LayoutPanelTop size={16} strokeWidth={1.5} aria-hidden />
          Explore Floor Plan
        </button>
        <button type="button" onClick={() => enterHome(unit.unitId, "WALK")} className="flex items-center justify-center gap-2 rounded-full border border-line px-4 py-2.5 text-sm transition-colors hover:border-gold/60">
          <Footprints size={16} strokeWidth={1.5} aria-hidden />
          Walk inside
        </button>
      </div>
      <button type="button" onClick={() => setBooking({ unitId: unit.unitId })} className="champagne mt-2 w-full justify-center py-2.5">
        {unit.status === "AVAILABLE" ? "Book Now" : "Ask about this home"}
      </button>
    </section>
  );
}

export function VillaHud({ project, embedded }: { project: TowerProject; embedded?: boolean }) {
  const inHome = useViewerStore((s) => s.selectedUnitId !== null);
  const walking = useViewerStore((s) => s.selectedUnitId !== null && s.homeView === "WALK");
  return (
    <div data-walking={walking || undefined} className="pointer-events-none absolute inset-0 z-10 flex flex-col gap-3 p-3 sm:p-6 short:p-3">
      {walking && <div aria-hidden className="absolute inset-x-0 bottom-0 -z-10 h-2/5 bg-linear-to-t from-ink/70 to-transparent" />}
      <TopBar name={project.name} embedded={embedded} detail={`Luxury residence in ${project.location.city}.`} />
      <LevelSelector project={project} />
      <div className={`flex min-h-0 flex-1 flex-col justify-end sm:justify-start ${walking ? "sm:fixed sm:top-20 sm:right-4 sm:bottom-28 sm:items-end" : ""}`}>
        {walking ? (
          <RoomList project={project} />
        ) : inHome ? (
          <UnitInspector project={project}>
            <ViewChoice />
          </UnitInspector>
        ) : (
          <VillaCard project={project} />
        )}
      </div>
      <div className="flex">{!walking && <MoveHint />}</div>
      <div className={`flex flex-wrap items-end justify-between gap-3 *:pointer-events-auto ${inHome && !walking ? "max-sm:hidden short:hidden" : ""}`}>
        {walking && <RoomHud project={project} />}
        <LightingControls sunPath={!inHome} />
      </div>
      <BookingDialog slug={project.slug} projectName={project.name} units={project.units} />
    </div>
  );
}
