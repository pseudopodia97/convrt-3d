import { Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { flagshipProject } from "@/lib/seed/flagshipProject";
import type { Vec2, Vec3 } from "@/types/project";
import { buildCameraPath } from "./cameraPath";
import { homeToWorld, worldToHome } from "./homePlacement";
import { balconyDoor, buildWalkGrid } from "./walkGrid";

describe.each(flagshipProject.floorPlanTemplates)("walking through $name", (plan) => {
  const grid = buildWalkGrid(plan, plan.openings);
  const spots = plan.rooms.map((r) => {
    const [x, , y] = r.cameraPose.position;
    return { room: r, at: grid.nearest([x, y], 1.2)! };
  });

  it("has a place to stand in every room, near its camera", () => {
    for (const { room, at } of spots) {
      expect(at, room.id).not.toBeNull();
      expect(grid.roomAt(at)?.id).toBe(room.id);
    }
  });

  it("links every pair of rooms without the camera meeting a wall", () => {
    for (const a of spots) {
      for (const b of spots) {
        if (a === b) continue;
        const route = grid.route(a.at, b.at);
        expect(route, `${a.room.id} to ${b.room.id}`).not.toBeNull();
        const points = route!.map(([x, y]): Vec3 => [x, 1.6, y]);
        const end = points[points.length - 1];
        const path = buildCameraPath(
          { position: points[0], target: [points[0][0] + 1, 1.6, points[0][2]] },
          points.slice(1, -1),
          { position: end, target: [end[0] + 1, 1.6, end[2]] },
        );
        const [at, look] = [new Vector3(), new Vector3()];
        let before: Vec2 = [points[0][0], points[0][2]];
        for (let i = 0; i <= 200; i++) {
          path.sample(i / 200, at, look);
          const now: Vec2 = [at.x, at.z];
          expect(grid.sees(before, now), `${a.room.id} to ${b.room.id}`).toBe(true);
          expect(grid.nearest(now, 0.2), `${a.room.id} to ${b.room.id}, off the path`).not.toBeNull();
          before = now;
        }
      }
    }
  });

  it("blocks walls, furniture and the drop beyond the balcony", () => {
    const [bed] = plan.furniture.filter((f) => f.assetType === "bed-king");
    expect(grid.free([bed.position[0], bed.position[2]])).toBe(false);
    expect(grid.free([-1, -1])).toBe(false);
    const balcony = spots.find((s) => s.room.roomType === "BALCONY")!;
    let at = balcony.at;
    for (let i = 0; i < 200; i++) at = grid.step(at, [0, 0.05]);
    expect(grid.roomAt(at)?.roomType).toBe("BALCONY");
  });

  it("finds the balcony door, open to walk through and facing out", () => {
    const door = balconyDoor(plan, plan.openings)!;
    expect(grid.free(door.gap)).toBe(true);
    expect(door.out[1]).toBeCloseTo(1);
  });
});

it("converts between plan and world both ways", () => {
  const place = { centre: [3, 40, -8] as Vec3, angle: 1.1, planCentre: [7, 5] as Vec2, neighbours: [], width: 14, depth: 11 };
  const [x, y] = worldToHome(place, homeToWorld(place, [2, 1.6, 9]));
  expect([x, y].map((n) => +n.toFixed(6))).toEqual([2, 9]);
});

it("never flies in through a door that faces a neighbour", () => {
  const [plan] = flagshipProject.floorPlanTemplates;
  const flip = ([x, y]: Vec2): Vec2 => [x, -y];
  const turned = {
    ...plan,
    walls: plan.walls.map((w) => ({ ...w, start: flip(w.start), end: flip(w.end) })),
    rooms: plan.rooms.map((r) => ({ ...r, polygon: r.polygon.map(flip) })),
  };
  expect(balconyDoor(turned, turned.openings)).toBeNull();
});
