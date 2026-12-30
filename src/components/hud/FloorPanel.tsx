"use client";

import { ChevronDown, ChevronUp, X } from "lucide-react";
import { useEffect, useMemo } from "react";
import type { TowerProject } from "@/lib/geometry/towerLayout";
import { filterUnits, floorSummary, formatPrice, unitsOnFloor } from "@/lib/units/filterUnits";
import { useViewerStore } from "@/store/useViewerStore";
import type { UnitInstance } from "@/types/project";

const STATUS: Record<UnitInstance["status"], { label: string; tone: string }> = {
  AVAILABLE: { label: "Available", tone: "text-gold" },
  HOLD: { label: "On hold", tone: "text-stone" },
  SOLD: { label: "Sold", tone: "text-stone" },
};
const FACING = { NORTH: "North", EAST: "East", SOUTH: "South", WEST: "West" };
const area = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 0 });
const iconButton =
  "rounded-lg p-2 text-stone transition-colors hover:bg-ivory/10 hover:text-ivory disabled:pointer-events-none disabled:opacity-35";

/** Homes on the selected floor. Beside the tower on wide screens, below it on phones. */
export function FloorPanel({ project }: { project: TowerProject }) {
  const { units, homes, site } = project;
  const floor = useViewerStore((s) => s.selectedFloor);
  const filters = useViewerStore((s) => s.filters);
  const { setSelectedFloor } = useViewerStore.getState();
  const matching = useMemo(
    () => new Set(filterUnits(units, homes, filters).map((u) => u.unitId)),
    [units, homes, filters],
  );

  const open = floor !== null;
  useEffect(() => {
    if (!open) return;
    const close = (e: KeyboardEvent) => {
      if (e.key === "Escape") useViewerStore.getState().setSelectedFloor(null);
    };
    window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  }, [open]);

  if (floor === null) return null;
  const summary = floorSummary(units, homes, floor);
  return (
    <section
      aria-label="Selected floor"
      className="glass pointer-events-auto flex max-h-[42dvh] w-full flex-col self-end rounded-2xl sm:max-h-full sm:w-80"
    >
      <div className="flex items-start justify-between gap-2 border-b border-line p-4 pr-2">
        <div aria-live="polite">
          <h2 className="font-display text-2xl leading-tight">Floor {floor}</h2>
          <p className="mt-1 text-sm text-stone">{summary.availability}</p>
        </div>
        <div className="flex">
          <button
            type="button"
            aria-label="Floor above"
            disabled={floor >= site.towerFloors}
            onClick={() => setSelectedFloor(floor + 1)}
            className={iconButton}
          >
            <ChevronUp size={18} strokeWidth={1.5} aria-hidden />
          </button>
          <button
            type="button"
            aria-label="Floor below"
            disabled={floor <= 1}
            onClick={() => setSelectedFloor(floor - 1)}
            className={iconButton}
          >
            <ChevronDown size={18} strokeWidth={1.5} aria-hidden />
          </button>
          <button
            type="button"
            aria-label="Back to the whole tower"
            onClick={() => setSelectedFloor(null)}
            className={iconButton}
          >
            <X size={18} strokeWidth={1.5} aria-hidden />
          </button>
        </div>
      </div>
      <ul className="min-h-0 divide-y divide-line overflow-y-auto px-4">
        {unitsOnFloor(units, floor).map((unit) => {
          const home = homes.find((h) => h.id === unit.templateId);
          const status = STATUS[unit.status];
          return (
            <li key={unit.unitId} className={matching.has(unit.unitId) ? "py-3" : "py-3 opacity-60"}>
              <div className="flex items-baseline justify-between gap-3">
                <span className="text-base tabular-nums">{unit.unitId}</span>
                <span className="text-base tabular-nums">{formatPrice(unit.priceINR)}</span>
              </div>
              <div className="mt-1 flex items-baseline justify-between gap-3 text-sm text-stone">
                <span>
                  {home && `${home.bhkLabel}, ${area.format(home.areaSqFt)} sq ft, `}
                  {FACING[unit.facing]} facing
                </span>
                <span className={`shrink-0 ${status.tone}`}>{status.label}</span>
              </div>
            </li>
          );
        })}
        {summary.homes === "No homes" && <li className="py-4 text-sm text-stone">No homes on this floor.</li>}
      </ul>
    </section>
  );
}
