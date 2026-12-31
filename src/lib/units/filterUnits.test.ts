import { expect, test } from "vitest";
import { homeOutline } from "@/lib/geometry/towerLayout";
import { flagshipProject } from "@/lib/seed/flagshipProject";
import type { Facing } from "@/types/project";
import { compassFacing, filterUnits, floorSummary, formatPrice, homeToOpen, NO_FILTERS, unitsOnFloor } from "./filterUnits";

const { units } = flagshipProject;
const homes = flagshipProject.floorPlanTemplates.map(homeOutline);

test("filters combine", () => {
  expect(filterUnits(units, homes, NO_FILTERS)).toHaveLength(112);
  expect(filterUnits(units, homes, { ...NO_FILTERS, bhk: "3 BHK" })).toHaveLength(56);
  expect(filterUnits(units, homes, { ...NO_FILTERS, availableOnly: true })).toHaveLength(52);
  const maxPrice = 60_000_000;
  const both = filterUnits(units, homes, { bhk: "4 BHK", availableOnly: true, maxPrice });
  expect(both.length).toBeGreaterThan(0);
  expect(
    both.every((u) => u.templateId === "tpl-4bhk" && u.status === "AVAILABLE" && u.priceINR <= maxPrice),
  ).toBe(true);
  expect(filterUnits(units, homes, { ...NO_FILTERS, maxPrice: 1 })).toEqual([]);
});

test("opening a floor picks its first available home", () => {
  const floor = unitsOnFloor(units, 14).map((u, i) => ({ ...u, status: i === 0 ? ("SOLD" as const) : ("AVAILABLE" as const) }));
  expect(homeToOpen(floor, homes, 14, NO_FILTERS)?.unitId).toBe("1402");
  expect(homeToOpen(floor, homes, 14, { ...NO_FILTERS, bhk: "4 BHK" })?.unitId).toBe("1403");
  const sold = floor.map((u) => ({ ...u, status: "SOLD" as const }));
  expect(homeToOpen(sold, homes, 14, NO_FILTERS)?.unitId).toBe("1401");
  expect(homeToOpen(units, homes, 99, NO_FILTERS)).toBeUndefined();
});

test("floor summaries describe the homes on a floor", () => {
  const here = unitsOnFloor(units, 20);
  expect(here.map((u) => u.unitId)).toEqual(["2001", "2002", "2003", "2004"]);
  const summary = floorSummary(units, homes, 20);
  expect(summary.homes).toBe("3 BHK and 4 BHK");
  expect(summary.available).toBe(here.filter((u) => u.status === "AVAILABLE").length);
  expect(floorSummary(units, homes, 99)).toMatchObject({ homes: "No homes", available: 0 });
});

test("prices read the Indian way", () => {
  expect(formatPrice(48_500_000)).toBe("₹4.85 Cr");
  expect(formatPrice(50_000_000)).toBe("₹5 Cr");
  expect(formatPrice(8_500_000)).toBe("₹85 L");
  expect(formatPrice(9_999_900)).toBe("₹1 Cr");
  expect(formatPrice(100_000_000)).toBe("₹10 Cr");
});

test("facing follows the project's north", () => {
  expect(["NORTH", "EAST", "SOUTH", "WEST"].map((f) => compassFacing(f as Facing, 18))).toEqual(["North", "East", "South", "West"]);
  // North lies to the building's east side, so its north side looks west.
  expect(compassFacing("NORTH", 90)).toBe("West");
  expect(compassFacing("EAST", 315)).toBe("South-east");
});
