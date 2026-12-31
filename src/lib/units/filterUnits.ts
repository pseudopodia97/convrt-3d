import type { HomeOutline } from "@/lib/geometry/towerLayout";
import type { Facing, UnitInstance } from "@/types/project";

export interface UnitFilters {
  /** Null means any. */
  bhk: string | null;
  availableOnly: boolean;
  maxPrice: number | null;
}

export const NO_FILTERS: UnitFilters = { bhk: null, availableOnly: false, maxPrice: null };

export const isFiltering = (f: UnitFilters) =>
  f.bhk !== null || f.availableOnly || f.maxPrice !== null;

type Homes = Pick<HomeOutline, "id" | "bhkLabel">[];

export function filterUnits(units: UnitInstance[], homes: Homes, f: UnitFilters) {
  const bhkOf = new Map(homes.map((h) => [h.id, h.bhkLabel]));
  return units.filter(
    (u) =>
      (f.bhk === null || bhkOf.get(u.templateId) === f.bhk) &&
      (!f.availableOnly || u.status === "AVAILABLE") &&
      (f.maxPrice === null || u.priceINR <= f.maxPrice),
  );
}

export function unitsOnFloor(units: UnitInstance[], floor: number) {
  return units
    .filter((u) => u.floor === floor)
    .sort((a, b) => a.unitId.localeCompare(b.unitId, "en", { numeric: true }));
}

/** The home to open for a whole floor: the first available one that fits the filters, if any. */
export function homeToOpen(units: UnitInstance[], homes: Homes, floor: number, f: UnitFilters) {
  const here = unitsOnFloor(units, floor);
  const available = here.filter((u) => u.status === "AVAILABLE");
  return filterUnits(available, homes, f)[0] ?? available[0] ?? here[0];
}

export interface FloorSummary {
  floor: number;
  /** For example "3 BHK and 4 BHK". */
  homes: string;
  available: number;
  /** For example "2 units available". */
  availability: string;
}

export function floorSummary(units: UnitInstance[], homes: Homes, floor: number): FloorSummary {
  const bhkOf = new Map(homes.map((h) => [h.id, h.bhkLabel]));
  const here = unitsOnFloor(units, floor);
  const labels = [...new Set(here.map((u) => bhkOf.get(u.templateId)).filter(Boolean))].sort();
  const available = here.filter((u) => u.status === "AVAILABLE").length;
  return {
    floor,
    homes: labels.length ? labels.join(" and ") : "No homes",
    available,
    availability:
      available === 0
        ? here.length
          ? "None available"
          : "Services"
        : `${available} ${available === 1 ? "unit" : "units"} available`,
  };
}

const COMPASS = ["North", "North-east", "East", "South-east", "South", "South-west", "West", "North-west"];
const SIDES: Facing[] = ["NORTH", "EAST", "SOUTH", "WEST"];

/** A unit's `facing` is its side of the building. This is the way that side looks on a real compass. */
export function compassFacing(facing: Facing, northAngleDeg: number) {
  const eighths = Math.round((SIDES.indexOf(facing) * 90 - northAngleDeg) / 45);
  return COMPASS[((eighths % 8) + 8) % 8];
}

/** Indian style: ₹4.85 Cr, ₹85 L. */
export function formatPrice(inr: number) {
  const trim = (n: number) => n.toFixed(2).replace(/\.?0+$/, "");
  // 99.995 lakh and up would round to "100 L".
  if (inr >= 9_999_500) return `₹${trim(inr / 1e7)} Cr`;
  return `₹${trim(inr / 1e5)} L`;
}
