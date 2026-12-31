"use client";

import { useMemo } from "react";
import type { TowerProject } from "@/lib/geometry/towerLayout";
import { filterUnits, floorSummary, formatPrice, isFiltering, NO_FILTERS } from "@/lib/units/filterUnits";
import { useViewerStore } from "@/store/useViewerStore";

const chip =
  "rounded-xl px-3 py-2 text-sm text-stone transition-colors hover:text-ivory aria-pressed:bg-ivory/10 aria-pressed:text-ivory";
const select =
  "rounded-xl border border-line bg-ink/60 px-3 py-2 text-sm text-ivory transition-colors hover:border-gold/60 max-sm:order-last max-sm:min-w-0 max-sm:flex-1";

/** Up to four round price limits spread across what the project's homes cost. */
function priceSteps(prices: number[]) {
  if (prices.length === 0) return [];
  const sorted = [...prices].sort((a, b) => a - b);
  const unit = sorted[sorted.length - 1] >= 1e7 ? 5e6 : 5e5;
  const at = (q: number) => Math.ceil(sorted[Math.floor((sorted.length - 1) * q)] / unit) * unit;
  return [...new Set([0.1, 0.35, 0.6, 0.85].map(at))].filter((p) => p < sorted[sorted.length - 1]);
}

export function TowerFilterBar({ project }: { project: TowerProject }) {
  const { units, homes, site } = project;
  const filters = useViewerStore((s) => s.filters);
  const selectedFloor = useViewerStore((s) => s.selectedFloor);
  const { setFilters, setSelectedFloor } = useViewerStore.getState();

  const labels = useMemo(() => [...new Set(homes.map((h) => h.bhkLabel))].sort(), [homes]);
  const prices = useMemo(() => priceSteps(units.map((u) => u.priceINR)), [units]);
  const matching = useMemo(() => filterUnits(units, homes, filters), [units, homes, filters]);
  const floors = useMemo(() => {
    const wanted = new Set(matching.map((u) => u.floor));
    return Array.from({ length: site.towerFloors }, (_, i) => site.towerFloors - i)
      .filter((floor) => !isFiltering(filters) || wanted.has(floor) || floor === selectedFloor)
      .map((floor) => floorSummary(units, homes, floor));
  }, [matching, filters, selectedFloor, site.towerFloors, units, homes]);

  return (
    <div className="glass flex w-full flex-wrap sm:w-auto items-center gap-x-3 gap-y-2 rounded-2xl p-2">
      <div className="flex gap-1" role="group" aria-label="Home size">
        {labels.map((label) => (
          <button
            key={label}
            type="button"
            aria-pressed={filters.bhk === label}
            onClick={() => setFilters({ bhk: filters.bhk === label ? null : label })}
            className={chip}
          >
            {label}
          </button>
        ))}
        <button
          type="button"
          aria-pressed={filters.availableOnly}
          onClick={() => setFilters({ availableOnly: !filters.availableOnly })}
          className={chip}
        >
          Available
        </button>
      </div>
      <select
        aria-label="Highest price"
        value={filters.maxPrice ?? ""}
        onChange={(e) => setFilters({ maxPrice: e.target.value ? Number(e.target.value) : null })}
        className={select}
      >
        <option value="">Any price</option>
        {prices.map((price) => (
          <option key={price} value={price}>
            Up to {formatPrice(price)}
          </option>
        ))}
      </select>
      <select
        aria-label="Go to floor"
        value={selectedFloor ?? ""}
        onChange={(e) => setSelectedFloor(e.target.value ? Number(e.target.value) : null)}
        className={`${select} sm:w-44`}
      >
        <option value="">All floors</option>
        {floors.map((f) => (
          <option key={f.floor} value={f.floor}>
            Floor {f.floor}, {f.available} available
          </option>
        ))}
      </select>
      <p role="status" className="px-2 text-sm tabular-nums max-sm:ml-auto text-stone">
        {matching.length === 0 ? "No homes match" : `${matching.length} ${matching.length === 1 ? "home" : "homes"}`}
      </p>
      {isFiltering(filters) && (
        <button type="button" onClick={() => setFilters(NO_FILTERS)} className={`${chip} text-gold`}>
          Reset
        </button>
      )}
    </div>
  );
}
