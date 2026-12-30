import { expect, test } from "vitest";
import { homeOutline } from "@/lib/geometry/towerLayout";
import { flagshipProject } from "@/lib/seed/flagshipProject";
import { filterUnits, floorSummary, formatPrice, NO_FILTERS, unitsOnFloor } from "./filterUnits";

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
