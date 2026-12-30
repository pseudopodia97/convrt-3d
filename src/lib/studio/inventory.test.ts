import { expect, test } from "vitest";
import { flagshipProject } from "@/lib/seed/flagshipProject";
import {
  assignPlans, changePrices, committedChanges, floorGroups, inventorySchema, MAX_PRICE, nextSuffix, signature, slotsOf, sortUnits,
} from "./inventory";

const { units, floorPlanTemplates: plans } = flagshipProject;
const [three, four] = plans.map((p) => p.id);
const at = (list: typeof units, id: string) => list.find((u) => u.unitId === id);

test("the demo is one group of floors, and passes the save check in any order", () => {
  expect(floorGroups(units, 28)).toMatchObject([{ from: 1, to: 28 }]);
  expect(inventorySchema.safeParse(units).success).toBe(true);
  expect(signature([...units].reverse())).toBe(signature(units));
});

test("applying the same homes changes nothing", () => {
  expect(assignPlans(units, plans, { from: 1, to: 28, slots: slotsOf(units, 1) })).toEqual(sortUnits(units));
});

test("a range gets its own plans, and splits the floors into groups", () => {
  const slots = slotsOf(units, 1).map((s) => ({ ...s, templateId: three }));
  const after = assignPlans(units, plans, { from: 11, to: 20, slots });
  expect(floorGroups(after, 28).map((g) => [g.from, g.to])).toEqual([[1, 10], [11, 20], [21, 28]]);
  expect(at(after, "1101")).toEqual(at(units, "1101"));
  const changed = at(after, "1103")!;
  expect(changed.templateId).toBe(three);
  expect(changed.status).toBe(at(units, "1103")!.status);
  expect([at(units, "1101")!.priceINR, at(units, "1102")!.priceINR]).toContain(changed.priceINR);
});

test("removing a home leaves the others' numbers alone, and new homes fill the gap", () => {
  const slots = slotsOf(units, 5).filter((s) => s.suffix !== "02");
  const after = assignPlans(units, plans, { from: 5, to: 5, slots });
  expect(after.filter((u) => u.floor === 5).map((u) => u.unitId)).toEqual(["501", "503", "504"]);
  expect(at(after, "503")).toEqual(at(units, "503"));
  expect(nextSuffix(slots)).toBe("02");
});

test("floors can be emptied", () => {
  const after = assignPlans(units, plans, { from: 28, to: 28, slots: [] });
  expect(after).toHaveLength(108);
  expect(floorGroups(after, 28).at(-1)).toEqual({ from: 28, to: 28, slots: [] });
});

test("only sold and held homes that really change are reported", () => {
  const removed = units.filter((u) => u.floor !== 3);
  const committed = units.filter((u) => u.floor === 3 && u.status !== "AVAILABLE");
  expect(committedChanges(units, removed)).toEqual(committed);
  expect(committedChanges(units, changePrices(units, new Set(units.map((u) => u.unitId)), 5))).toEqual([]);
});

test("a plan nobody has yet is priced by area", () => {
  const only = units.filter((u) => u.templateId === three && u.floor === 1).slice(0, 1);
  const after = assignPlans(only, plans, { from: 2, to: 2, slots: [{ suffix: "01", templateId: four, facing: "SOUTH" }] });
  const ratio = plans[1].areaSqFt / plans[0].areaSqFt;
  expect(at(after, "201")!.priceINR / (only[0].priceINR * ratio)).toBeCloseTo(1, 2);
});

test("percentages round, touch only the chosen homes and stay storable", () => {
  const after = changePrices(units, new Set(["101"]), 5);
  expect(at(after, "101")!.priceINR).toBe(Math.round((at(units, "101")!.priceINR * 1.05) / 1000) * 1000);
  expect(at(after, "102")).toEqual(at(units, "102"));
  expect(at(changePrices(units, new Set(["101"]), 1e9), "101")!.priceINR).toBe(MAX_PRICE);
});

test("duplicate numbers, missing prices and an empty tower are refused", () => {
  expect(inventorySchema.safeParse([units[0], units[0]]).success).toBe(false);
  expect(inventorySchema.safeParse([{ ...units[0], priceINR: NaN }]).success).toBe(false);
  expect(inventorySchema.safeParse([]).success).toBe(false);
});
