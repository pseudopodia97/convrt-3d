import type { FloorPlanTemplate, Opening, RoomDefinition, UnitInstance, Vec2, Vec3, Wall } from "@/types/project";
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

export const isIndoors = (plan: Pick<FloorPlanTemplate, "rooms">, p: Vec2) =>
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

/** Turns a world position into a plan position. */
export function worldToHome({ centre, angle, planCentre }: HomePlace, [x, , z]: Vec3): Vec2 {
  const [du, dv] = [x - centre[0], z - centre[2]];
  const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
  return [planCentre[0] + du * cos - dv * sin, planCentre[1] + du * sin + dv * cos];
}

/** Doorways at least this wide get sliding glass instead of a swinging leaf. */
export const SLIDING = 1.6;
/** How much of its own width the open panel slides back. */
export const SLID = 0.86;
export const slidingPanels = (width: number) => Math.max(2, Math.round(width / 1.2));

/** The stretch of wall, from its start, that a doorway leaves open to walk through. */
export function passage(o: Opening): [from: number, to: number] {
  const to = o.offset + o.width;
  if (o.width < SLIDING) return [o.offset, to];
  return [to - (o.width / slidingPanels(o.width)) * SLID, to];
}

/**
 * How far a door's leaf stands open, in radians about its hinge at the opening's start: positive
 * swings to the wall's left. Leaves open into the room, not the hall. The front door stays shut.
 */
export function doorSwing(plan: Pick<FloorPlanTemplate, "rooms">, wall: Wall, o: Opening): number {
  const roomOn = (left: number) => {
    const p = onWall(wall, o.offset + o.width / 2, left);
    return plan.rooms.find((r) => r.roomType !== "BALCONY" && pointInPolygon(p, r.polygon));
  };
  const [left, right] = [roomOn(0.4), roomOn(-0.4)];
  if (!left || !right) return 0;
  return left.roomType !== "LIVING" ? 1.4 : -1.4;
}

/** The stretches of a balcony's edge that need a railing: those with no wall along them and no room beside them. */
export function balconyRails(plan: Pick<FloorPlanTemplate, "walls" | "rooms">, { polygon, openAir }: Pick<RoomDefinition, "polygon" | "openAir">): [Vec2, Vec2][] {
  if (openAir) return [];
  return polygon.flatMap((a, i): [Vec2, Vec2][] => {
    const b = polygon[(i + 1) % polygon.length];
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (length < 0.1) return [];
    const [ux, uy] = [(b[0] - a[0]) / length, (b[1] - a[1]) / length];
    const at = (k: number, out = 0): Vec2 => [a[0] + ux * k - uy * out, a[1] + uy * k + ux * out];
    // Walls and rooms can end part of the way along.
    const stops = [...plan.walls.flatMap((w) => [w.start, w.end]), ...plan.rooms.flatMap((r) => r.polygon)]
      .filter((p) => Math.abs((p[0] - a[0]) * uy - (p[1] - a[1]) * ux) < 0.3)
      .map((p) => (p[0] - a[0]) * ux + (p[1] - a[1]) * uy)
      .filter((k) => k > 0.1 && k < length - 0.1);
    const ends = [0, ...stops.sort((p, q) => p - q), length];
    const open: [number, number][] = [];
    for (let k = 1; k < ends.length; k++) {
      const [from, to] = [ends[k - 1], ends[k]];
      if (to - from < 0.01) continue;
      const middle = at((from + to) / 2);
      const walled = plan.walls.some((w) => {
        const size = wallLength(w);
        const [wx, wy] = [(w.end[0] - w.start[0]) / size, (w.end[1] - w.start[1]) / size];
        const [px, py] = [middle[0] - w.start[0], middle[1] - w.start[1]];
        const along = px * wx + py * wy;
        return along > -0.02 && along < size + 0.02 && Math.abs(px * wy - py * wx) < w.thickness / 2 + 0.02;
      });
      if (walled || [0.3, -0.3].some((out) => isIndoors(plan, at((from + to) / 2, out)))) continue;
      const last = open.at(-1);
      if (last && from - last[1] < 0.01) last[1] = to;
      else open.push([from, to]);
    }
    return open.map(([from, to]) => [at(from), at(to)]);
  });
}
