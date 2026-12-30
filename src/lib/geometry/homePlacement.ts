import type { FloorPlanTemplate, Opening, UnitInstance, Vec2, Vec3, Wall } from "@/types/project";
import { pointInPolygon } from "./polygon";
import { floorLevel, type Rect, type TowerLayout } from "./towerLayout";

/** Where one home sits in the tower. */
export interface HomePlace {
  /** World position of the middle of the plan, at floor level. */
  centre: Vec3;
  /** Rotation about Y. */
  angle: number;
  /** Middle of the plan, in plan coordinates. */
  planCentre: Vec2;
  /** Other homes and the lift core on the same floor. */
  neighbours: Rect[];
  width: number;
  depth: number;
}

export function placeHome(
  layout: TowerLayout,
  units: UnitInstance[],
  unit: UnitInstance,
  plan: FloorPlanTemplate,
): HomePlace | null {
  const plate = layout.plates[layout.plateOfFloor[unit.floor - 1]];
  const stack = units
    .filter((u) => u.floor === unit.floor)
    .sort((a, b) => a.unitId.localeCompare(b.unitId, "en", { numeric: true }))
    .findIndex((u) => u.unitId === unit.unitId);
  const home = plate?.homes.find((h) => h.stack === stack);
  if (!home || plan.walls.length === 0) return null;
  const xs = plan.walls.flatMap((w) => [w.start[0], w.end[0]]);
  const ys = plan.walls.flatMap((w) => [w.start[1], w.end[1]]);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const { rect } = home;
  return {
    centre: [(rect.x0 + rect.x1) / 2, floorLevel(layout, unit.floor), (rect.z0 + rect.z1) / 2],
    angle: home.angle,
    planCentre: [(x0 + x1) / 2, (y0 + y1) / 2],
    neighbours: [plate.core, ...plate.homes.filter((h) => h !== home).map((h) => h.rect)],
    width: x1 - x0,
    depth: y1 - y0,
  };
}

/** Turns a position in the plan into one in the world. */
export function homeToWorld({ centre, angle, planCentre }: HomePlace, [x, y, z]: Vec3): Vec3 {
  const [u, v] = [x - planCentre[0], z - planCentre[1]];
  const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
  return [centre[0] + u * cos + v * sin, centre[1] + y, centre[2] - u * sin + v * cos];
}

export const wallLength = (w: Wall) => Math.hypot(w.end[0] - w.start[0], w.end[1] - w.start[1]);

/** Point `along` a wall, moved `left` of it when walking from start to end. */
export function onWall(w: Wall, along: number, left = 0): Vec2 {
  const length = wallLength(w);
  const [dx, dy] = [(w.end[0] - w.start[0]) / length, (w.end[1] - w.start[1]) / length];
  return [w.start[0] + dx * along + dy * left, w.start[1] + dy * along - dx * left];
}

export const isIndoors = (plan: FloorPlanTemplate, p: Vec2) =>
  plan.rooms.some((r) => r.roomType !== "BALCONY" && pointInPolygon(p, r.polygon));

const FULL_SILL = 0.08;
const FULL_HEAD = 2.5;

/**
 * Fits a plan's windows to where the home really sits. A window onto a neighbour or the lift core
 * is walled up, and glass towers get floor-to-ceiling panes, set high above a bed's headboard.
 */
export function fitOpenings(plan: FloorPlanTemplate, place: HomePlace, glassTower: boolean): Opening[] {
  const near = (p: Vec2, kind: string, reach: number) =>
    plan.furniture.some(
      (f) => f.assetType.startsWith(kind) && Math.hypot(f.position[0] - p[0], f.position[2] - p[1]) < reach,
    );
  return plan.openings.flatMap((o) => {
    const wall = plan.walls.find((w) => w.id === o.wallId);
    if (!wall) return [];
    if (o.type === "DOOR") return [o];
    const middle = o.offset + o.width / 2;
    const at = onWall(wall, middle);
    const outside = [0.4, -0.4].map((d) => onWall(wall, middle, d)).find((p) => !isIndoors(plan, p));
    if (outside) {
      const [wx, , wz] = homeToWorld(place, [outside[0], 0, outside[1]]);
      if (place.neighbours.some((r) => wx > r.x0 && wx < r.x1 && wz > r.z0 && wz < r.z1)) return [];
    }
    if (!glassTower || o.height < 1.2 || near(at, "kitchen-counter", 2.4)) return [o];
    const sillHeight = near(at, "bed", 1.9) ? 1.4 : FULL_SILL;
    return [{ ...o, sillHeight, height: FULL_HEAD - sillHeight }];
  });
}
