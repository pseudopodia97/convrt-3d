import { describe, expect, it } from "vitest";
import { levelParts, placeLevels, planEstate, stairWell } from "@/lib/geometry/villa";
import { pointInPolygon } from "@/lib/geometry/polygon";
import { buildWalkGrid, standIn } from "@/lib/geometry/walkGrid";
import { projectSchema } from "@/lib/schema/project";
import { floorHeightFor } from "@/lib/studio/plan";
import type { Vec2 } from "@/types/project";
import { serenityVilla as villa } from "./serenityVilla";

const levels = placeLevels({ levels: villa.levels, plans: villa.floorPlanTemplates });

describe("Serenity Villa", () => {
  it("is a valid project", () => {
    expect(projectSchema.safeParse(villa).error).toBeUndefined();
    expect(levels.map((l) => l.number)).toEqual([1, 2, 3]);
    // Or its settings could never be saved in the studio.
    expect(villa.site.floorHeightM).toBeGreaterThanOrEqual(floorHeightFor(villa.floorPlanTemplates));
  });

  it("can be walked through on every level, and between them by the stairs", () => {
    const { foot, head } = villa.levels[0].stair!;
    for (const { plan, number } of levels) {
      const grid = buildWalkGrid(plan, plan.openings);
      const from = standIn(plan, grid, plan.rooms[0].id).at;
      for (const room of plan.rooms) {
        const { at } = standIn(plan, grid, room.id);
        expect(grid.roomAt(at)?.id, room.name).toBe(room.id);
        expect(grid.route(from, at), room.name).not.toBeNull();
      }
      const step: Vec2 | null = number === 1 ? [foot[0], foot[1] + 0.45] : number === 2 ? [head[0], head[1] - 0.45] : null;
      if (step) expect(grid.route(from, step)).not.toBeNull();
    }
  });

  it("keeps the stairs clear of rooms and furniture on both levels", () => {
    const well = stairWell(villa.levels[0].stair!);
    const middle: Vec2 = [(well.x0 + well.x1) / 2, (well.z0 + well.z1) / 2];
    for (const plan of [villa.floorPlanTemplates[0], villa.floorPlanTemplates[1]]) {
      expect(plan.rooms.some((r) => pointInPolygon(middle, r.polygon))).toBe(false);
      expect(plan.furniture.some((f) => f.position[0] > well.x0 && f.position[0] < well.x1 && f.position[2] > well.z0 && f.position[2] < well.z1)).toBe(false);
    }
  });

  it("leaves a hole in the slab for the stairs, and fits its plot", () => {
    const upper = levelParts(levels, 1, villa.site);
    const [x, z] = [11.35 - 8, 3.75 - 5.5];
    expect(upper.concrete.some((p) => Math.abs(p.x - x) < p.sx / 2 && Math.abs(p.z - z) < p.sz / 2 && p.sy < 0.5)).toBe(false);
    const estate = planEstate(levels, villa.site);
    expect(estate.pool).not.toBeNull();
    for (const box of [estate.pool!, ...estate.built]) expect(Math.max(-box.x0, box.x1) < estate.hx && Math.max(-box.z0, box.z1) < estate.hz).toBe(true);
  });

  it("draws nothing for a villa without levels", () => {
    expect(placeLevels({ levels: [], plans: [] })).toEqual([]);
    expect(planEstate([], villa.site).pool).not.toBeNull();
  });
});
