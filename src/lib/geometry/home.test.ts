import { Vector3, type BufferGeometry } from "three";
import { describe, expect, it } from "vitest";
import { addFurniture, isKnownAsset } from "@/lib/interior/furniture";
import { Kit } from "@/lib/interior/kit";
import { buildShell, floorGeometry, wallGeometry } from "@/lib/interior/shell";
import { flagshipProject } from "@/lib/seed/flagshipProject";
import type { Opening, Wall } from "@/types/project";
import { fitOpenings, homeToWorld, placeHome } from "./homePlacement";
import { polygonArea } from "./polygon";
import { buildTowerLayout, floorLevel, toTowerProject } from "./towerLayout";

/** Signed volume, which only comes out right for a closed mesh with outward faces. */
function volume(g: BufferGeometry) {
  const p = g.attributes.position;
  const [a, b, c] = [new Vector3(), new Vector3(), new Vector3()];
  let sum = 0;
  for (let i = 0; i < p.count; i += 3) {
    a.fromBufferAttribute(p, i);
    b.fromBufferAttribute(p, i + 1);
    c.fromBufferAttribute(p, i + 2);
    sum += a.dot(b.cross(c)) / 6;
  }
  return sum;
}

const project = toTowerProject(flagshipProject);
const layout = buildTowerLayout(project);
const wall: Wall = { id: "w", start: [1, 2], end: [1, 8], height: 2.7, thickness: 0.2 };

describe("walls", () => {
  it("stay closed and lose exactly the volume of their openings", () => {
    const door: Opening = { id: "d", wallId: "w", type: "DOOR", offset: 1, width: 0.9, height: 2.1, sillHeight: 0 };
    const window: Opening = { id: "v", wallId: "w", type: "WINDOW", offset: 3, width: 2, height: 1.5, sillHeight: 0.8 };
    expect(volume(wallGeometry(wall, []))).toBeCloseTo(6 * 2.7 * 0.2, 4);
    expect(volume(wallGeometry(wall, [door, window]))).toBeCloseTo((6 * 2.7 - 0.9 * 2.1 - 2 * 1.5) * 0.2, 4);
  });

  it("run where the plan says", () => {
    const g = wallGeometry(wall, []);
    g.computeBoundingBox();
    expect(g.boundingBox!.min.toArray().map((v) => +v.toFixed(3) + 0)).toEqual([0.9, 0, 2]);
    expect(g.boundingBox!.max.toArray().map((v) => +v.toFixed(3) + 0)).toEqual([1.1, 2.7, 8]);
  });
});

describe.each(flagshipProject.floorPlanTemplates)("$bhkLabel home", (plan) => {
  it("has floors that face up and cover each room exactly", () => {
    for (const room of plan.rooms) {
      const g = floorGeometry(room.polygon);
      const [p, index] = [g.attributes.position, g.index!];
      let area = 0;
      for (let i = 0; i < index.count; i += 3) {
        const [a, b, c] = [0, 1, 2].map((k) => new Vector3().fromBufferAttribute(p, index.getX(i + k)));
        const up = b.sub(a).cross(c.sub(a)).y / 2;
        expect(up).toBeGreaterThan(0);
        area += up;
      }
      expect(area).toBeCloseTo(polygonArea(room.polygon), 4);
    }
  });

  it("builds without broken numbers, and knows all its furniture", () => {
    expect(plan.furniture.filter((f) => !isKnownAsset(f.assetType))).toEqual([]);
    const kit = new Kit();
    addFurniture(kit, plan.furniture);
    const shell = buildShell(plan, plan.openings);
    for (const g of [shell.walls, ...shell.parts.map((p) => p.geometry), ...kit.build().map((p) => p.geometry)]) {
      expect(g.attributes.position.array.every(Number.isFinite)).toBe(true);
    }
  });

  it("sits inside its own outline in the tower, on its floor", () => {
    for (const unit of project.units.filter((u) => u.templateId === plan.id && u.floor < 3)) {
      const place = placeHome(layout, project.units, unit, plan)!;
      const plate = layout.plates[layout.plateOfFloor[unit.floor - 1]];
      const own = plate.homes.find((h) => h.homeId === plan.id && h.facing === unit.facing)!;
      for (const w of plan.walls) {
        const [x, y, z] = homeToWorld(place, [w.start[0], 0, w.start[1]]);
        expect(y).toBeCloseTo(floorLevel(layout, unit.floor));
        expect(x).toBeGreaterThan(own.rect.x0 - 0.01);
        expect(x).toBeLessThan(own.rect.x1 + 0.01);
        expect(z).toBeGreaterThan(own.rect.z0 - 0.01);
        expect(z).toBeLessThan(own.rect.z1 + 0.01);
      }
    }
  });

  it("keeps windows on open air only, and always keeps doors", () => {
    const unit = project.units.find((u) => u.templateId === plan.id)!;
    const place = placeHome(layout, project.units, unit, plan)!;
    const fitted = fitOpenings(plan, place, true);
    const doors = plan.openings.filter((o) => o.type === "DOOR");
    expect(fitted.filter((o) => o.type === "DOOR")).toEqual(doors);
    expect(fitted.some((o) => o.id === "w-primary")).toBe(true);
    for (const o of fitted) expect(o.sillHeight + o.height).toBeLessThan(2.7);
    const boxedIn = { ...place, neighbours: [{ x0: -500, x1: 500, z0: -500, z1: 500 }] };
    expect(fitOpenings(plan, boxedIn, true).filter((o) => o.type === "WINDOW")).toEqual([]);
  });
});
