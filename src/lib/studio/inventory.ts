import { z } from "zod";
import { unitSchema } from "@/lib/schema/project";
import type { Facing, UnitInstance } from "@/types/project";

/** Prices are stored as 32-bit whole rupees, which end at about ₹214 Cr. */
export const MAX_PRICE = 2_000_000_000;
export const MAX_HOMES_PER_FLOOR = 12;

export const inventorySchema = z
  .array(
    unitSchema.extend({
      priceINR: z.number({ error: "Enter a price for every home" }).int().min(1, "Enter a price for every home").max(MAX_PRICE, "Prices can go up to ₹200 Cr"),
    }),
  )
  .min(1, "Keep at least one home in the tower")
  .max(120 * MAX_HOMES_PER_FLOOR, "There are too many homes")
  .refine((units) => new Set(units.map((u) => u.unitId)).size === units.length, "Two homes have the same number");

/** One home position, repeated on a range of floors. */
export interface Slot {
  /** The end of the unit number, such as "03" in 1203. It never changes, so sold homes keep their number. */
  suffix: string;
  templateId: string;
  facing: Facing;
}

export const suffixOf = (u: Pick<UnitInstance, "unitId" | "floor">) =>
  u.unitId.startsWith(String(u.floor)) ? u.unitId.slice(String(u.floor).length) : u.unitId;

const bySuffix = (a: string, b: string) => a.localeCompare(b, "en", { numeric: true });

export const sortUnits = (units: UnitInstance[]) =>
  [...units].sort((a, b) => a.floor - b.floor || bySuffix(a.unitId, b.unitId));

export const slotsOf = (units: UnitInstance[], floor: number): Slot[] =>
  sortUnits(units.filter((u) => u.floor === floor)).map((u) => ({
    suffix: suffixOf(u),
    templateId: u.templateId,
    facing: u.facing,
  }));

export interface FloorGroup {
  from: number;
  to: number;
  slots: Slot[];
}

/** Runs of neighbouring floors with the same homes. */
export function floorGroups(units: UnitInstance[], floors: number): FloorGroup[] {
  const groups: FloorGroup[] = [];
  for (let floor = 1; floor <= floors; floor++) {
    const slots = slotsOf(units, floor);
    const last = groups.at(-1);
    if (last && JSON.stringify(last.slots) === JSON.stringify(slots)) last.to = floor;
    else groups.push({ from: floor, to: floor, slots });
  }
  return groups;
}

export function nextSuffix(slots: Slot[]) {
  const used = new Set(slots.map((s) => s.suffix));
  let n = 1;
  while (used.has(String(n).padStart(2, "0"))) n++;
  return String(n).padStart(2, "0");
}

type Plan = { id: string; areaSqFt: number };

/** Rupees per sq ft in a tower that has no prices yet. */
const USUAL_RATE = 10_000;
// An unfinished plan has no area.
const areaOf = (id: string, plans: Plan[]) => plans.find((p) => p.id === id)?.areaSqFt || 1000;
const priceAt = (rate: number, templateId: string, plans: Plan[]) =>
  Math.min(MAX_PRICE, Math.max(1, Math.round((rate * areaOf(templateId, plans)) / 10_000) * 10_000));

/** The price of the nearest home with the same plan, or the nearest home's rate per sq ft. */
function likelyPrice(units: UnitInstance[], plans: Plan[], templateId: string, floor: number) {
  const nearest = (list: UnitInstance[]) =>
    list.reduce<UnitInstance | null>(
      (best, u) => (!best || Math.abs(u.floor - floor) < Math.abs(best.floor - floor) ? u : best),
      null,
    );
  const same = nearest(units.filter((u) => u.templateId === templateId));
  if (same) return same.priceINR;
  const other = nearest(units);
  return priceAt(other ? other.priceINR / areaOf(other.templateId, plans) : USUAL_RATE, templateId, plans);
}

/** Homes per floor for each plan, by plan id. */
export type HomesPerFloor = Record<string, number>;

/** The arrangement most floors have. */
export function usualSlots(units: UnitInstance[], floors: number): Slot[] {
  const size = (g: FloorGroup) => g.to - g.from;
  return floorGroups(units, floors).filter((g) => g.slots.length).reduce<FloorGroup | null>((a, b) => (a && size(a) >= size(b) ? a : b), null)?.slots ?? [];
}

/** Homes already there keep their number and side as far as possible. New ones go on the emptiest side. */
export function arrange(current: Slot[], perFloor: HomesPerFloor): Slot[] {
  const left = { ...perFloor };
  const slots = current.filter((s) => (left[s.templateId] ?? 0) > 0 && left[s.templateId]-- > 0);
  for (const [templateId, count] of Object.entries(left)) {
    for (let i = 0; i < count; i++) {
      const on = (f: Facing) => slots.filter((s) => s.facing === f).length;
      const facing = (["SOUTH", "NORTH", "EAST", "WEST"] as const).reduce((best, f) => (on(f) < on(best) ? f : best));
      slots.push({ suffix: nextSuffix(slots), templateId, facing });
    }
  }
  return slots.sort((a, b) => bySuffix(a.suffix, b.suffix));
}

/** The whole tower with the same homes on every floor. */
export const fillTower = (units: UnitInstance[], plans: Plan[], floors: number, perFloor: HomesPerFloor, ratePerSqFt: number) =>
  assignPlans(
    units.filter((u) => u.floor <= floors),
    plans,
    { from: 1, to: floors, slots: arrange(usualSlots(units, floors), perFloor) },
    ratePerSqFt,
  );

/** The average price per sq ft, to the nearest ₹100. */
export function usualRate(units: UnitInstance[], plans: Plan[]) {
  if (!units.length) return USUAL_RATE;
  const total = (of: (u: UnitInstance) => number) => units.reduce((sum, u) => sum + of(u), 0);
  return Math.max(100, Math.round(total((u) => u.priceINR) / total((u) => areaOf(u.templateId, plans)) / 100) * 100);
}

/** Gives every home that uses one plan another plan, at a likely price for it. */
export const swapPlan = (units: UnitInstance[], plans: Plan[], from: string, to: string) =>
  units.map((u) => (u.templateId === from ? { ...u, templateId: to, priceINR: likelyPrice(units, plans, to, u.floor) } : u));

/**
 * Gives floors `from` to `to` these homes. A home whose plan stays the same keeps its price and
 * status. One with a new plan keeps its status and is priced by `ratePerSqFt`, or gets a likely price.
 */
export function assignPlans(units: UnitInstance[], plans: Plan[], { from, to, slots }: FloorGroup, ratePerSqFt?: number): UnitInstance[] {
  const before = new Map(units.map((u) => [u.unitId, u]));
  const kept = units.filter((u) => u.floor < from || u.floor > to);
  const placed = Array.from({ length: to - from + 1 }, (_, i) => from + i).flatMap((floor) =>
    slots.map(({ suffix, templateId, facing }): UnitInstance => {
      const unitId = `${floor}${suffix}`;
      const old = before.get(unitId);
      if (old?.templateId === templateId) return { ...old, facing };
      return {
        unitId,
        floor,
        templateId,
        status: old?.status ?? "AVAILABLE",
        priceINR: ratePerSqFt ? priceAt(ratePerSqFt, templateId, plans) : likelyPrice(units, plans, templateId, floor),
        facing,
      };
    }),
  );
  return sortUnits([...kept, ...placed]);
}

/** Homes sold or on hold that a change removes, moves to another side or gives a different plan. */
export function committedChanges(before: UnitInstance[], after: UnitInstance[]) {
  const now = new Map(after.map((u) => [u.unitId, u]));
  return before.filter((u) => {
    if (u.status === "AVAILABLE") return false;
    const next = now.get(u.unitId);
    return !next || next.templateId !== u.templateId || next.facing !== u.facing;
  });
}

/** Changes prices by a percentage, to the nearest ₹1,000. */
export const changePrices = (units: UnitInstance[], chosen: ReadonlySet<string>, percent: number) =>
  units.map((u) =>
    chosen.has(u.unitId)
      ? { ...u, priceINR: Math.min(MAX_PRICE, Math.max(1000, Math.round((u.priceINR * (1 + percent / 100)) / 1000) * 1000)) }
      : u,
  );

/** Equal for two lists with the same homes, whatever their order. */
export const signature = (units: UnitInstance[]) =>
  JSON.stringify(sortUnits(units).map((u) => [u.unitId, u.floor, u.templateId, u.status, u.priceINR, u.facing]));
