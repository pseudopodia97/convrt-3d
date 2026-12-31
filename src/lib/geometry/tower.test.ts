import { describe, expect, test } from "vitest";
import { flagshipProject } from "@/lib/seed/flagshipProject";
import type { FacadeStyle, Facing, UnitInstance } from "@/types/project";
import { buildFacade, cladHome } from "./facade";
import { buildTowerLayout, floorLevel, pointOn, overlaps, toTowerProject, type Rect } from "./towerLayout";

const flagship = toTowerProject(flagshipProject);
const STYLES: FacadeStyle[] = ["GLASS", "MODERN_CONCRETE", "TERRACE"];
const SIDES: Facing[] = ["NORTH", "EAST", "SOUTH", "WEST"];

function project(floors: number, facings: Facing[]) {
  const units = Array.from({ length: floors }, (_, f) =>
    facings.map((facing, i): UnitInstance => ({
      unitId: `${f + 1}0${i + 1}`,
      floor: f + 1,
      templateId: flagship.homes[i % 2].id,
      status: "AVAILABLE",
      priceINR: 1e7,
      facing,
    })),
  ).flat();
  return { ...flagship, units, site: { ...flagship.site, towerFloors: floors } };
}

const area = (r: Rect) => (r.x1 - r.x0) * (r.z1 - r.z0);

describe("tower layout", () => {
  const layout = buildTowerLayout(flagship);

  test("the flagship is one repeated floor that fits its plot", () => {
    expect(layout.plates).toHaveLength(1);
    expect(layout.plateOfFloor).toHaveLength(28);
    const { plotWidthM, plotDepthM } = flagship.site;
    expect(Math.max(-layout.bounds.x0, layout.bounds.x1)).toBeLessThan(plotWidthM / 2);
    expect(Math.max(-layout.bounds.z0, layout.bounds.z1)).toBeLessThan(plotDepthM / 2);
  });

  test("homes keep the size of their floor plan", () => {
    for (const h of layout.plates[0].homes) {
      const plan = flagship.homes.find((o) => o.id === h.homeId)!;
      expect(area(h.rect)).toBeCloseTo(plan.width * plan.depth, 5);
    }
  });

  test.each([
    ["1 home", ["SOUTH"]],
    ["2 homes", ["EAST", "WEST"]],
    ["2 homes on one side", ["NORTH", "NORTH"]],
    ["4 homes", SIDES],
    ["6 homes", ["NORTH", "NORTH", "EAST", "SOUTH", "SOUTH", "WEST"]],
    ["8 homes", [...SIDES, ...SIDES]],
  ] as [string, Facing[]][])("%s: nothing overlaps and every balcony is outside", (_, facings) => {
    const [plate] = buildTowerLayout(project(3, facings)).plates;
    const blocks = [plate.core, ...plate.homes.map((h) => h.rect)];
    expect(plate.homes).toHaveLength(facings.length);
    blocks.forEach((a, i) => blocks.slice(i + 1).forEach((b) => expect(overlaps(a, b)).toBe(false)));
    expect(plate.balconies).toHaveLength(facings.length);
    for (const b of plate.balconies) {
      blocks.forEach((block) => expect(overlaps(b.rect, block)).toBe(false));
      expect(b.rails.some((r) => r.angle === plate.homes[b.home].angle)).toBe(true);
    }
  });

  test("the outer wall closes: its length matches the outline of the combined blocks", () => {
    const [plate] = layout.plates;
    const blocks = [plate.core, ...plate.homes.map((h) => h.rect)];
    const inside = (x: number, z: number) =>
      blocks.some((r) => x > r.x0 && x < r.x1 && z > r.z0 && z < r.z1);
    // Count boundary cells on a fine grid as an independent measure.
    const step = 0.25;
    let outline = 0;
    for (let x = -25 + step / 2; x < 25; x += step) {
      for (let z = -25 + step / 2; z < 25; z += step) {
        if (inside(x, z) !== inside(x + step, z)) outline += step;
        if (inside(x, z) !== inside(x, z + step)) outline += step;
      }
    }
    const walls = plate.edges.reduce((sum, e) => sum + e.length, 0);
    expect(walls).toBeCloseTo(outline, 1);
  });

  test("floors with a different mix get their own layout, and empty floors repeat the one below", () => {
    const mixed = project(4, SIDES);
    mixed.units = mixed.units.filter((u) => u.floor !== 3 && !(u.floor === 4 && u.facing === "WEST"));
    const result = buildTowerLayout(mixed);
    expect(result.plateOfFloor).toEqual([0, 0, 0, 1]);
  });

  test("a project without homes still builds", () => {
    const empty = buildTowerLayout({ ...flagship, units: [] });
    expect(empty.plates[0].homes).toHaveLength(0);
    expect(Number.isFinite(empty.bounds.x0)).toBe(true);
  });
});

describe("facade", () => {
  test.each(STYLES)("%s has glass and slabs on every floor, all of real size", (style) => {
    const f = buildFacade(buildTowerLayout(flagship), style);
    for (let floor = 1; floor <= 28; floor++) {
      expect(f.glass.some((g) => g.floor === floor)).toBe(true);
      expect(f.slabs.some((s) => s.floor === floor)).toBe(true);
    }
    for (const part of Object.values(f).flat()) {
      expect(part.sx).toBeGreaterThan(0);
      expect(part.sy).toBeGreaterThan(0);
      expect(part.sz).toBeGreaterThan(0);
      expect(Number.isFinite(part.x + part.y + part.z)).toBe(true);
    }
  });

  test.each([1, 28, 120])("%i floors stay within a sensible number of parts", (floors) => {
    const f = buildFacade(buildTowerLayout(project(floors, SIDES)), "GLASS");
    const parts = Object.values(f).flat().length;
    // The lobby and crown cost the same at any height.
    expect(parts).toBeLessThan(500 + 600 * floors);
  });

  test.each(STYLES)("%s skin covers an opened home, apart from its window", (style) => {
    const layout = buildTowerLayout(flagship);
    const [plate] = layout.plates;
    const e = plate.edges.find((edge) => edge.home === 0 && edge.length > 6)!;
    const { rect } = plate.homes[0];
    const [a, b] = [pointOn(e, 2), pointOn(e, 4)];
    const centre: [number, number] = [(rect.x0 + rect.x1) / 2, (rect.z0 + rect.z1) / 2];
    const skin = cladHome(layout, 5, centre, style, [{ a, b, sill: 0.08, height: 2.42 }]);
    const faces = [...skin.glass, ...skin.walls];
    const [wx, wz] = pointOn(e, 3, 0.1);
    const y = floorLevel(layout, 5) + 1.5;
    const covers = (x: number, z: number) =>
      faces.some((f) => Math.hypot(f.x - x, f.z - z) < f.sx / 2 && Math.abs(f.y - y) < f.sy / 2);
    expect(covers(wx, wz)).toBe(false);
    expect(covers(...pointOn(e, 5, 0.1))).toBe(true);
  });
});
