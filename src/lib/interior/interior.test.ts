import { Box3 } from "three";
import { describe, expect, it } from "vitest";
import { fitOpenings, placeHome } from "@/lib/geometry/homePlacement";
import { buildTowerLayout, toTowerProject } from "@/lib/geometry/towerLayout";
import { FOOTPRINT } from "@/lib/geometry/walkGrid";
import { flagshipProject } from "@/lib/seed/flagshipProject";
import type { FloorPlanTemplate, FurnitureItem } from "@/types/project";
import { ceilingOver } from "./ceiling";
import { addFurniture, MODELS } from "./furniture";
import { Kit } from "./kit";
import { buildShell } from "./shell";
import { spaceAround } from "./space";
import { addWallDetail, facesOf, without } from "./wallDetail";

/** Extent of a piece in the plan, leaving out painted light and rugs, which block nothing. */
function extent(items: FurnitureItem[], plan?: FloorPlanTemplate) {
  const kit = new Kit();
  addFurniture(kit, items, plan);
  const box = new Box3();
  for (const { material, geometry } of kit.build()) {
    if (["warmWash", "rug", "rugEdge"].includes(material)) continue;
    geometry.computeBoundingBox();
    box.union(geometry.boundingBox!);
  }
  return box;
}

const raised = (plan: FloorPlanTemplate, height: number): FloorPlanTemplate => ({ ...plan, walls: plan.walls.map((w) => ({ ...w, height })) });
const project = toTowerProject(flagshipProject);
const layout = buildTowerLayout(project);

describe.each(flagshipProject.floorPlanTemplates)("detail in the $bhkLabel home", (plan) => {
  it.each([2.7, 3.2])("keeps every piece inside the outer walls and under a ceiling %d m up", (height) => {
    const tall = raised(plan, height);
    const xs = plan.walls.flatMap((w) => [w.start[0], w.end[0]]);
    const ys = plan.walls.flatMap((w) => [w.start[1], w.end[1]]);
    for (const item of plan.furniture) {
      const { min, max } = extent([item], tall);
      if (min.x === Infinity || item.assetType === "outdoor-chair") continue;
      expect(min.x, item.id).toBeGreaterThan(Math.min(...xs));
      expect(max.x, item.id).toBeLessThan(Math.max(...xs));
      expect(min.z, item.id).toBeGreaterThan(Math.min(...ys));
      expect(max.z, item.id).toBeLessThan(Math.max(...ys));
      expect(min.y, item.id).toBeGreaterThan(-0.02);
      const over = ceilingOver(tall, [item.position[0], item.position[2]]);
      if (item.assetType === "pendant-light" || item.assetType === "kitchen-island") expect(max.y).toBeCloseTo(over, 2);
      else expect(max.y, item.id).toBeLessThan(over);
    }
  });

  it("fixes nothing across a doorway or the clear part of a window", () => {
    const unit = project.units.find((u) => u.templateId === plan.id)!;
    const place = placeHome(layout, project.units, unit, plan)!;
    const openings = fitOpenings(plan, place, true);
    const solid = buildShell(plan, openings).parts.filter((p) => ["wallTile", "fingerTile", "moulding", "shade", "worktop", "trim"].includes(p.material));
    for (const o of openings) {
      const wall = plan.walls.find((w) => w.id === o.wallId)!;
      const length = Math.hypot(wall.end[0] - wall.start[0], wall.end[1] - wall.start[1]);
      const [dx, dy] = [(wall.end[0] - wall.start[0]) / length, (wall.end[1] - wall.start[1]) / length];
      for (const { material, geometry } of solid) {
        const p = geometry.attributes.position;
        let across = 0;
        for (let i = 0; i < p.count; i++) {
          const [x, z] = [p.getX(i) - wall.start[0], p.getZ(i) - wall.start[1]];
          const along = x * dx + z * dy - o.offset;
          const inside = Math.abs(x * dy - z * dx) < 0.13 && along > 0.03 && along < o.width - 0.03 && p.getY(i) > o.sillHeight + 0.03 && p.getY(i) < o.sillHeight + o.height - 0.03;
          if (inside) across += 1;
        }
        expect(across, `${material} across ${o.id}`).toBe(0);
      }
    }
  });

  it("lists each wall face with the room that sees it", () => {
    const seen = plan.walls.flatMap((w) => facesOf(plan, w));
    for (const room of plan.rooms.filter((r) => r.roomType !== "BALCONY")) expect(seen.filter((f) => f.room === room).length, room.id).toBeGreaterThanOrEqual(3);
    for (const f of seen) expect(f.to - f.from).toBeGreaterThan(0);
  });
});

it("draws every standing piece within its footprint", () => {
  // Headboards run on behind the nightstands, and a bath mat can be walked on.
  const loose = 0.03;
  for (const [assetType, [x0, x1, z0, z1]] of Object.entries(FOOTPRINT)) {
    if (assetType in MODELS) continue;
    const box = extent([{ id: "a", assetType, position: [0, 0, 0], rotationY: 0, scale: 1 }]);
    if (!assetType.startsWith("bed-")) {
      expect(box.min.x, assetType).toBeGreaterThan(x0 - loose);
      expect(box.max.x, assetType).toBeLessThan(x1 + loose);
    }
    expect(box.min.z, assetType).toBeGreaterThan(z0 - loose);
    if (assetType !== "vanity") expect(box.max.z, assetType).toBeLessThan(z1 + loose);
  }
});

it("measures the room round a piece, whichever way it faces", () => {
  const room = flagshipProject.floorPlanTemplates[0];
  const at = (rotationY: number) => spaceAround({ id: "a", assetType: "vanity", position: [2, 0, 4.15], rotationY, scale: 1 }, room.walls);
  expect(at(0).back).toBeCloseTo(4.15 - 3.86);
  expect(at(0).left).toBeCloseTo(1.9);
  expect(at(0).right).toBeCloseTo(4.54 - 2);
  expect(at(Math.PI / 2).back).toBeCloseTo(1.9);
});

it("tiles only the vanity's own wall with finger tiles, not others in line with it", () => {
  const kit = new Kit();
  const plan = flagshipProject.floorPlanTemplates[1];
  addWallDetail(kit, plan, plan.walls.find((w) => w.id === "primary-n")!, []);
  expect(kit.build().map((p) => p.material)).not.toContain("fingerTile");
});

it("takes spans out of a stretch", () => {
  expect(without([0, 10], [[2, 3], [2.5, 4], [9, 12]])).toEqual([[0, 2], [4, 9]]);
  expect(without([0, 1], [[-1, 2]])).toEqual([]);
});
