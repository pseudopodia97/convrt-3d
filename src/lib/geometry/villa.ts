import type { FloorPlanTemplate, ProjectSite, Vec2, Vec3, VillaLevel } from "@/types/project";
import type { Part } from "./facade";
import { isIndoors, onWall, wallLength, type HomePlace } from "./homePlacement";
import type { TowerProject } from "./towerLayout";

const SLAB = 0.36;
/** How far a roof reaches past the walls. */
const EAVES = 0.7;

export interface Box {
  x0: number;
  z0: number;
  x1: number;
  z1: number;
}

export interface PlacedLevel {
  level: VillaLevel;
  /** Its number in the interface, from 1. */
  number: number;
  plan: FloorPlanTemplate;
  place: HomePlace;
  /** Outline of its walls, in the world. */
  walls: Box;
}

const part = (x: number, y: number, z: number, sx: number, sy: number, sz: number, angle = 0): Part => ({ x, y, z, angle, sx, sy, sz, floor: 0 });
const boxOf = (points: Vec2[]): Box => ({
  x0: Math.min(...points.map((p) => p[0])),
  z0: Math.min(...points.map((p) => p[1])),
  x1: Math.max(...points.map((p) => p[0])),
  z1: Math.max(...points.map((p) => p[1])),
});
const slab = ({ x0, z0, x1, z1 }: Box, top: number, height: number) => part((x0 + x1) / 2, top - height / 2, (z0 + z1) / 2, x1 - x0, height, z1 - z0);
const grow = (b: Box, by: number): Box => ({ x0: b.x0 - by, z0: b.z0 - by, x1: b.x1 + by, z1: b.z1 + by });

/** Every drawn level at its place, with the ground floor's middle at the world's origin. */
export function placeLevels({ levels, plans }: Pick<TowerProject, "levels" | "plans">): PlacedLevel[] {
  const drawn = [...levels]
    .sort((a, b) => a.levelIndex - b.levelIndex)
    .flatMap((level, i) => {
      const plan = plans.find((p) => p.id === level.templateId);
      return plan && plan.walls.length > 0 && plan.rooms.length > 0 ? [{ level, number: i + 1, plan, box: boxOf(plan.walls.flatMap((w) => [w.start, w.end])) }] : [];
    });
  if (!drawn.length) return [];
  const { box: base } = drawn[0];
  const [ox, oz] = [(base.x0 + base.x1) / 2, (base.z0 + base.z1) / 2];
  return drawn.map(({ box, ...rest }) => {
    const planCentre: Vec2 = [(box.x0 + box.x1) / 2, (box.z0 + box.z1) / 2];
    return {
      ...rest,
      walls: { x0: box.x0 - ox, z0: box.z0 - oz, x1: box.x1 - ox, z1: box.z1 - oz },
      place: {
        // Lifted a little, so its floor never shares a surface with the slab.
        centre: [planCentre[0] - ox, rest.level.elevationM + 0.02, planCentre[1] - oz] as Vec3,
        angle: 0,
        planCentre,
        neighbours: [],
        width: box.x1 - box.x0,
        depth: box.z1 - box.z0,
      },
    };
  });
}

/** Moves plan coordinates to the world, on the ground. */
export const planToGround = ({ place }: PlacedLevel, [x, y]: Vec2): Vec2 => [x - place.planCentre[0] + place.centre[0], y - place.planCentre[1] + place.centre[2]];

/** The floor area a flight of stairs passes through, in plan coordinates. */
export function stairWell({ foot, head, width }: NonNullable<VillaLevel["stair"]>): Box {
  return {
    x0: Math.min(foot[0], head[0]) - (foot[0] === head[0] ? width / 2 : 0),
    x1: Math.max(foot[0], head[0]) + (foot[0] === head[0] ? width / 2 : 0),
    z0: Math.min(foot[1], head[1]) - (foot[1] === head[1] ? width / 2 : 0),
    z1: Math.max(foot[1], head[1]) + (foot[1] === head[1] ? width / 2 : 0),
  };
}

const inside = ([x, y]: Vec2, b: Box, slack = 0.05) => x > b.x0 - slack && x < b.x1 + slack && y > b.z0 - slack && y < b.z1 + slack;

/** A slab with a hole in it, as up to four boxes. */
function slabRound(outer: Box, hole: Box | null, top: number, height = SLAB): Part[] {
  if (!hole) return [slab(outer, top, height)];
  const h = { x0: Math.max(outer.x0, hole.x0), x1: Math.min(outer.x1, hole.x1), z0: Math.max(outer.z0, hole.z0), z1: Math.min(outer.z1, hole.z1) };
  return [
    { ...outer, z1: h.z0 },
    { ...outer, z0: h.z1 },
    { x0: outer.x0, x1: h.x0, z0: h.z0, z1: h.z1 },
    { x0: h.x1, x1: outer.x1, z0: h.z0, z1: h.z1 },
  ].filter((b) => b.x1 - b.x0 > 0.02 && b.z1 - b.z0 > 0.02).map((b) => slab(b, top, height));
}

export interface LevelParts {
  concrete: Part[];
  stone: Part[];
  timber: Part[];
  bronze: Part[];
  glass: Part[];
  glow: Part[];
  /** One sheet behind each outside window, for its glow after dark. */
  panes: Part[];
  stair: { treads: Part[]; rods: Part[]; glow: Part[]; floor: Part[]; rails: [Vec3, Vec3][] };
  /** What lies over this level's rooms, lifted off to see into it. */
  over: { plaster: Part[]; concrete: Part[]; timber: Part[]; bronze: Part[] };
  /** Pitched roof over this level, if it has one: its outline, base height and rise. */
  roof: { box: Box; base: number; rise: number } | null;
}

/** Everything a level wears outside, and its stairs. Its rooms, walls and windows come from its plan. */
export function levelParts(all: PlacedLevel[], index: number, site: ProjectSite): LevelParts {
  const it = all[index];
  const { plan, level, walls } = it;
  const below = all[index - 1];
  const style = site.villaStyle ?? "MODERN_CANTILEVER";
  const y = level.elevationM;
  const height = Math.max(...plan.walls.map((w) => w.height));
  const parts: LevelParts = { concrete: [], stone: [], timber: [], bronze: [], glass: [], glow: [], panes: [], stair: { treads: [], rods: [], glow: [], floor: [], rails: [] }, over: { plaster: [], concrete: [], timber: [], bronze: [] }, roof: null };
  const well = below?.level.stair ? stairWell(below.level.stair) : null;
  const ownWell = level.stair ? stairWell(level.stair) : null;
  const toWorld = (p: Vec2) => planToGround(it, p);
  const boxToWorld = (b: Box): Box => {
    const [[x0, z0], [x1, z1]] = [toWorld([b.x0, b.z0]), toWorld([b.x1, b.z1])];
    return { x0, z0, x1, z1 };
  };

  // Floor slab, reaching out under balconies. Its edge is what reads as a line across the front.
  const hole = well && boxToWorld(well);
  parts.concrete.push(...slabRound(grow(walls, index ? 0.3 : 0.15), hole, y, index ? SLAB : 0.3));
  const outdoor = plan.rooms.filter((r) => r.roomType === "BALCONY" && !r.polygon.every(([x, z]) => inside(toWorld([x, z]), walls)));
  if (index) for (const room of outdoor) parts.concrete.push(slab(grow(boxToWorld(boxOf(room.polygon)), 0.12), y - 0.005, SLAB - 0.01));

  // Cladding on the solid stretches of outside walls.
  const outside = (p: Vec2) => !isIndoors(plan, p) && !(ownWell && inside(p, ownWell)) && !(well && inside(p, well));
  for (const wall of plan.walls) {
    if (wall.height < 2) continue;
    const length = wallLength(wall);
    const angle = Math.atan2(-(wall.end[1] - wall.start[1]), wall.end[0] - wall.start[0]);
    for (const left of [1, -1]) {
      const holes = plan.openings.filter((o) => o.wallId === wall.id).sort((a, b) => a.offset - b.offset);
      let from = -wall.thickness / 2;
      for (const end of [...holes.map((o) => [o.offset - 0.1, o.offset + o.width + 0.1]), [length + wall.thickness / 2, 0]]) {
        // Walls can be outside for only part of their length, so long stretches are checked in pieces.
        const pieces = Math.max(1, Math.round((end[0] - from) / 0.5));
        const size = (end[0] - from) / pieces;
        for (let i = 0; i < pieces && end[0] - from > 0.3; i++) {
          const at = from + (i + 0.5) * size;
          if (!outside(onWall(wall, Math.min(length - 0.2, Math.max(0.2, at)), left * 0.4))) continue;
          const place = (off: number, along = at) => toWorld(onWall(wall, along, left * (wall.thickness / 2 + off)));
          const stone = index === 0 ? style !== "TROPICAL_WOOD" : false;
          const timber = !stone && (style === "TROPICAL_WOOD" || (style === "MODERN_CANTILEVER" && index > 0));
          if (stone) {
            const [x, z] = place(0.03);
            parts.stone.push(part(x, y + height / 2, z, size, height, 0.07, angle));
          } else if (timber) {
            const slats = Math.max(1, Math.round(size / 0.125));
            for (let k = 0; k < slats; k++) {
              const [x, z] = place(0.045, at + ((k + 0.5) / slats - 0.5) * size);
              parts.timber.push(part(x, y + height / 2, z, 0.055, height, 0.09, angle));
            }
          }
        }
        from = end[1];
      }
    }
  }

  for (const o of plan.openings) {
    const wall = plan.walls.find((w) => w.id === o.wallId);
    const middle = o.offset + o.width / 2;
    if (!wall || [1, -1].every((left) => isIndoors(plan, onWall(wall, middle, left * 0.4)))) continue;
    const [x, z] = toWorld(onWall(wall, middle));
    parts.panes.push(part(x, y + o.sillHeight + o.height / 2, z, o.width, o.height, 0.01, Math.atan2(-(wall.end[1] - wall.start[1]), wall.end[0] - wall.start[0])));
  }

  // Rooms stop at the stairs, so the floor and ceiling there are drawn here.
  if (ownWell && !well) parts.stair.floor.push(slab(boxToWorld(ownWell), y + 0.02, 0.02));
  if (well && height > 2) parts.over.plaster.push(slab(boxToWorld(well), y + height + 0.03, 0.03));
  if (level.stair) addStair(parts.stair, it, level.stair, (all[index + 1]?.level.elevationM ?? y + site.floorHeightM) - y);
  // A rail round the opening on the level the stairs arrive at.
  if (well && below.level.stair && Math.max(...plan.walls.map((w) => w.height)) > 2) {
    const { head } = below.level.stair;
    const w = boxToWorld(well);
    const edges: [Vec2, Vec2][] = [[[w.x0, w.z0], [w.x1, w.z0]], [[w.x1, w.z0], [w.x1, w.z1]], [[w.x1, w.z1], [w.x0, w.z1]], [[w.x0, w.z1], [w.x0, w.z0]]];
    const [hx, hz] = toWorld(head);
    for (const [a, b] of edges) {
      const middle: Vec2 = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
      const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const arrives = Math.hypot(middle[0] - hx, middle[1] - hz) < 0.1;
      // Open where the stairs arrive, and against walls.
      const walled = plan.walls.some((wall) => {
        const [p, q] = [toWorld(wall.start), toWorld(wall.end)];
        const size = Math.hypot(q[0] - p[0], q[1] - p[1]);
        return Math.abs((middle[0] - p[0]) * (q[1] - p[1]) - (middle[1] - p[1]) * (q[0] - p[0])) / size < 0.35;
      });
      if (arrives || walled) continue;
      const angle = Math.atan2(-(b[1] - a[1]), b[0] - a[0]);
      parts.glass.push(part(middle[0], y + 0.52, middle[1], length, 0.98, 0.016, angle));
      parts.bronze.push(part(middle[0], y + 1.05, middle[1], length + 0.05, 0.035, 0.05, angle));
    }
  }

  // The roof: over the highest level with rooms, unless a terrace on it is a level of its own.
  if (index === all.length - 1) {
    const top = y + height;
    if (height > 2) {
      const eaves = grow(walls, EAVES);
      if (style === "MODERN_CANTILEVER") {
        parts.over.concrete.push(slab(eaves, top + 0.42, 0.34));
        parts.over.timber.push(slab(grow(walls, EAVES - 0.15), top + 0.08, 0.05));
      } else {
        parts.over.concrete.push(slab(grow(walls, 0.15), top + 0.12, 0.12));
        parts.roof = { box: eaves, base: top + 0.1, rise: Math.min(walls.x1 - walls.x0, walls.z1 - walls.z0) * (style === "TROPICAL_WOOD" ? 0.3 : 0.24) };
      }
    } else {
      // A pergola over part of the terrace.
      const [w, d] = [(walls.x1 - walls.x0) * 0.42, (walls.z1 - walls.z0) * 0.62];
      const p: Box = { x0: walls.x0 + 0.5, x1: walls.x0 + 0.5 + w, z0: walls.z1 - 0.5 - d, z1: walls.z1 - 0.5 };
      for (const x of [p.x0 + 0.08, p.x1 - 0.08]) for (const z of [p.z0 + 0.08, p.z1 - 0.08]) parts.over.bronze.push(part(x, y + 1.3, z, 0.12, 2.6, 0.12));
      for (const z of [p.z0 + 0.08, p.z1 - 0.08]) parts.over.bronze.push(part((p.x0 + p.x1) / 2, y + 2.65, z, w, 0.16, 0.14));
      for (let x = p.x0 + 0.1; x < p.x1; x += 0.42) parts.over.timber.push(part(x, y + 2.8, (p.z0 + p.z1) / 2, 0.06, 0.16, d + 0.5));
    }
  }
  // A thin warm line under the slab's edge at the front.
  if (index) parts.glow.push(part((walls.x0 + walls.x1) / 2, y - SLAB - 0.01, walls.z1 + 0.2, walls.x1 - walls.x0 - 0.6, 0.02, 0.03));
  return parts;
}

function addStair(parts: LevelParts["stair"], it: PlacedLevel, stair: NonNullable<VillaLevel["stair"]>, rise: number) {
  const [a, b] = [planToGround(it, stair.foot), planToGround(it, stair.head)];
  const run = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const [ux, uz] = [(b[0] - a[0]) / run, (b[1] - a[1]) / run];
  const angle = Math.atan2(ux, uz);
  const y = it.level.elevationM;
  const steps = Math.max(3, Math.round(rise / 0.178));
  const [deep, high] = [run / (steps - 1), rise / steps];
  for (const side of [-1, 1]) {
    const [ox, oz] = [uz * side * (stair.width / 2 - 0.03), -ux * side * (stair.width / 2 - 0.03)];
    parts.rails.push([[a[0] + ox, y + high * 0.5 + 0.9, a[1] + oz], [b[0] + ox, y + rise - high * 0.5 + 0.9, b[1] + oz]]);
  }
  for (let i = 0; i < steps - 1; i++) {
    const [x, z] = [a[0] + ux * (i + 0.5) * deep, a[1] + uz * (i + 0.5) * deep];
    parts.treads.push(part(x, y + (i + 1) * high - 0.035, z, stair.width, 0.07, deep + 0.03, angle));
    parts.glow.push(part(x - ux * deep * 0.42, y + (i + 1) * high - 0.078, z - uz * deep * 0.42, stair.width * 0.8, 0.012, 0.02, angle));
    // Rods carry the handrail on both open sides.
    for (const side of [-1, 1]) {
      const [px, pz] = [x + uz * side * (stair.width / 2 - 0.03), z - ux * side * (stair.width / 2 - 0.03)];
      parts.rods.push(part(px, y + (i + 1) * high + 0.45, pz, 0.016, 0.9, 0.016, angle));
    }
  }
}

/** Points at eye level up a flight of stairs, in the world, from its foot to its head. */
export function climb(it: PlacedLevel, stair: NonNullable<VillaLevel["stair"]>, rise: number, eye: number): Vec3[] {
  const [a, b] = [planToGround(it, stair.foot), planToGround(it, stair.head)];
  return Array.from({ length: 7 }, (_, i): Vec3 => {
    const t = i / 6;
    return [a[0] + (b[0] - a[0]) * t, it.place.centre[1] + eye + rise * t, a[1] + (b[1] - a[1]) * t];
  });
}

/** Where things stand on the plot, round the ground floor. */
export function planEstate(all: PlacedLevel[], site: ProjectSite) {
  const ground = all[0];
  const [hx, hz] = [site.plotWidthM / 2, site.plotDepthM / 2];
  const rooms = ground?.plan.rooms.filter((r) => r.roomType === "BALCONY") ?? [];
  const outdoor = rooms.map((r) => boxOf(r.polygon.map((p) => planToGround(ground, p))));
  const walls = ground?.walls ?? { x0: -6, z0: -5, x1: 6, z1: 5 };
  // Everything already built on, so the garden keeps clear.
  const built = all.flatMap((l) => [grow(l.walls, 0.5)]).concat(outdoor);
  const south = Math.max(walls.z1, ...outdoor.map((b) => b.z1));
  const width = Math.min(12, hx * 2 - 6);
  const room = hz - 1.6 - south - 0.9;
  const pool: Box | null = site.hasPool && room > 2.4 ? { x0: -width / 2, x1: width / 2, z0: south + 0.9, z1: south + 0.9 + Math.min(4.6, room) } : null;
  // The drive runs in from the north wall, to the parking bay if the plan has one.
  const bay = outdoor.filter((b) => b.z0 < walls.z0 + 0.5).sort((a, b) => a.z0 - b.z0)[0];
  const driveX = bay ? Math.min(bay.x1 - 2.4, hx - 4) : Math.min(walls.x1 - 2.4, hx - 4);
  const drive: Box = { x0: driveX - 2.3, x1: driveX + 2.3, z0: -hz, z1: bay ? bay.z0 : walls.z0 - 0.3 };
  const path: Box = { x0: driveX - 2.3, x1: driveX + 2.3, z0: -hz - 3, z1: -hz };
  // Without a floor above to park under, a garage gets its own canopy.
  const covered = all.some((l, i) => i > 0 && l.walls.x1 >= driveX + 1 && l.walls.z0 <= (ground?.walls.z0 ?? 0) + 0.5 && bay);
  const canopy: Box | null = site.hasGarage && !covered ? { x0: driveX - 2.5, x1: driveX + 2.5, z0: drive.z1 - 5.4, z1: drive.z1 - 0.1 } : null;
  return { hx, hz, pool, drive, path, canopy, built, outdoor, walls };
}
export type Estate = ReturnType<typeof planEstate>;

/** Whether a spot on the plot is free for planting. */
export const isGarden = (e: Estate, x: number, z: number, gap = 1) =>
  ![...e.built, e.drive, e.canopy, e.pool && grow(e.pool, 1.3)].some((b) => b && x > b.x0 - gap && x < b.x1 + gap && z > b.z0 - gap && z < b.z1 + gap);
