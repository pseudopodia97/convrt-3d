import { expect, test } from "vitest";
import { flagshipProject } from "@/lib/seed/flagshipProject";
import { freeSlug, resizeUnits, settingsSchema } from "./settings";

const { units, site, location, name } = flagshipProject;

test("the demo project fits the form's limits", () => {
  expect(settingsSchema.safeParse({ name, location, site }).success).toBe(true);
});

test("fewer floors drops only the homes above", () => {
  const kept = resizeUnits(units, 28, 20);
  expect(kept).toEqual(units.filter((u) => u.floor <= 20));
});

test("more floors repeats the top one, available and uniquely numbered", () => {
  const grown = resizeUnits(units, 28, 101);
  expect(grown.slice(0, units.length)).toEqual(units);
  expect(grown).toHaveLength(101 * 4);
  expect(new Set(grown.map((u) => u.unitId)).size).toBe(grown.length);
  expect(grown.at(-1)).toMatchObject({ unitId: "10104", floor: 101, status: "AVAILABLE" });
});

test("floors left empty on purpose stay empty, and no homes is fine", () => {
  const gap = units.filter((u) => u.floor <= 10);
  expect(resizeUnits(gap, 12, 13).map((u) => u.floor).filter((f) => f > 10)).toEqual([13, 13, 13, 13]);
  expect(resizeUnits([], 3, 5)).toEqual([]);
});

test("addresses are clean and unique", () => {
  expect(freeSlug("  Café Résidences! ", [])).toBe("cafe-residences");
  expect(freeSlug("Sky", ["sky", "sky-2"])).toBe("sky-3");
  expect(freeSlug("स्काई", [])).toBe("project");
});
