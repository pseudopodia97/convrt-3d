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

/** The price of the nearest home with the same plan, or the nearest home's rate per sq ft. */
function likelyPrice(units: UnitInstance[], plans: Plan[], templateId: string, floor: number) {
  const nearest = (list: UnitInstance[]) =>
    list.reduce<UnitInstance | null>(
      (best, u) => (!best || Math.abs(u.floor - floor) < Math.abs(best.floor - floor) ? u : best),
      null,
    );
  const same = nearest(units.filter((u) => u.templateId === templateId));
  if (same) return same.priceINR;
  const area = (id: string) => plans.find((p) => p.id === id)?.areaSqFt ?? 1000;
  const other = nearest(units);
  const rate = other ? other.priceINR / area(other.templateId) : 10_000;
  return Math.min(MAX_PRICE, Math.max(1, Math.round((rate * area(templateId)) / 10_000) * 10_000));
}

/**
 * Gives floors `from` to `to` these homes. A home whose plan stays the same keeps its price and
 * status. One with a new plan keeps its status and gets a likely price.
 */
export function assignPlans(units: UnitInstance[], plans: Plan[], { from, to, slots }: FloorGroup): UnitInstance[] {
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
        priceINR: likelyPrice(units, plans, templateId, floor),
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
