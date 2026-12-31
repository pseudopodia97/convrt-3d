import type {
  Archetype,
  VillaLevel,
  Facing,
  FloorPlanTemplate,
  ProjectConfig,
  ProjectLocation,
  ProjectSite,
  UnitInstance,
  Vec2,
} from "@/types/project";

/** The parts of a floor plan that show from outside, in plan meters with the origin at a corner. */
export interface HomeOutline {
  id: string;
  name: string;
  bhkLabel: string;
  areaSqFt: number;
  width: number;
  depth: number;
  balconies: PlanRect[];
  /** Windows and balcony doors on the outer walls, as end points in plan. */
  openings: { from: Vec2; to: Vec2; sill: number; height: number }[];
}

type PlanRect = [x0: number, y0: number, x1: number, y1: number];

/** What the viewer needs in the browser. */
export interface TowerProject {
  archetype: Archetype;
  levels: VillaLevel[];
  name: string;
  slug: string;
  location: ProjectLocation;
  site: ProjectSite;
  homes: HomeOutline[];
  units: UnitInstance[];
  /** Full floor plans, for stepping inside a home. */
  plans: FloorPlanTemplate[];
}

/** World rectangle on the ground plane. */
export interface Rect {
  x0: number;
  z0: number;
  x1: number;
  z1: number;
}

export interface FacadeEdge {
  /** Runs so that the outside is on the right when walking from a to b, seen from above. */
  a: Vec2;
  b: Vec2;
  length: number;
  /** Rotation about Y that turns +Z to face outwards. */
  angle: number;
  /** Index into the plate's homes, or -1 for the lift core. */
  home: number;
  /** Distances from `a`. */
  openings: { from: number; to: number; sill: number; height: number }[];
}

export interface PlacedHome {
  homeId: string;
  facing: Facing;
  /** Position among the floor's units, in unit number order. */
  stack: number;
  rect: Rect;
  angle: number;
}

export interface PlacedBalcony {
  home: number;
  rect: Rect;
  /** The sides that need a railing. */
  rails: FacadeEdge[];
}

/** One floor layout, shared by every floor with the same mix of homes. */
export interface FloorPlate {
  core: Rect;
  homes: PlacedHome[];
  edges: FacadeEdge[];
  balconies: PlacedBalcony[];
}

export interface TowerLayout {
  plates: FloorPlate[];
  /** Plate index for each floor; floor 1 is at index 0. */
  plateOfFloor: number[];
  floors: number;
  floorHeight: number;
  height: number;
  /** Everything the tower covers, balconies included. */
  bounds: Rect;
}

/** Height of the lobby under floor 1. */
export const PODIUM_HEIGHT = 6;
export const CORE_SIZE = 9;
const EPS = 0.01;

/** Direction each side faces, turning plan +Y (the balcony side) outwards. */
const ANGLE: Record<Facing, number> = {
  SOUTH: 0,
  EAST: Math.PI / 2,
  NORTH: Math.PI,
  WEST: -Math.PI / 2,
};
const SIDES: Facing[] = ["NORTH", "EAST", "SOUTH", "WEST"];

export function homeOutline(t: FloorPlanTemplate): HomeOutline {
  const indoor = t.rooms.filter((r) => r.roomType !== "BALCONY").flatMap((r) => r.polygon);
  const points = t.walls.length ? t.walls.flatMap((w) => [w.start, w.end]) : indoor;
  const xs = points.map((p) => p[0]);
  const ys = points.map((p) => p[1]);
  const [x0, x1, y0, y1] = points.length
    ? [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)]
    : [0, 12, 0, 10]; // An unfinished plan still gets a plain block.

  const onOutline = ([ax, ay]: Vec2, [bx, by]: Vec2) =>
    [x0, x1].some((x) => Math.abs(ax - x) < EPS && Math.abs(bx - x) < EPS) ||
    [y0, y1].some((y) => Math.abs(ay - y) < EPS && Math.abs(by - y) < EPS);

  const openings = t.openings.flatMap((o) => {
    const wall = t.walls.find((w) => w.id === o.wallId);
    if (!wall || !onOutline(wall.start, wall.end)) return [];
    // The front door opens onto the lift lobby, on the side away from the balcony.
    const isEntry = o.type === "DOOR" && wall.start[1] - y0 < EPS && wall.end[1] - y0 < EPS;
    if (isEntry) return [];
    const [dx, dy] = [wall.end[0] - wall.start[0], wall.end[1] - wall.start[1]];
    const length = Math.hypot(dx, dy);
    const at = (d: number): Vec2 => [
      wall.start[0] + (dx / length) * d - x0,
      wall.start[1] + (dy / length) * d - y0,
    ];
    return [{ from: at(o.offset), to: at(o.offset + o.width), sill: o.sillHeight, height: o.height }];
  });

  return {
    id: t.id,
    name: t.name,
    bhkLabel: t.bhkLabel,
    areaSqFt: t.areaSqFt,
    width: x1 - x0,
    depth: y1 - y0,
    balconies: t.rooms
      .filter((r) => r.roomType === "BALCONY")
      .map(({ polygon }): PlanRect => {
        const px = polygon.map((p) => p[0] - x0);
        const py = polygon.map((p) => p[1] - y0);
        return [Math.min(...px), Math.min(...py), Math.max(...px), Math.max(...py)];
      }),
    openings,
  };
}

export function toTowerProject(p: ProjectConfig): TowerProject {
  return {
    name: p.name,
    archetype: p.archetype,
    levels: p.levels,
    slug: p.slug,
    location: p.location,
    site: p.site,
    homes: p.floorPlanTemplates.map(homeOutline),
    units: p.units,
    plans: p.floorPlanTemplates.map((t) => ({ ...t, sourceImageUrl: undefined })),
  };
}

export const overlaps = (a: Rect, b: Rect, slack = EPS) =>
  a.x0 < b.x1 - slack && b.x0 < a.x1 - slack && a.z0 < b.z1 - slack && b.z0 < a.z1 - slack;

const union = (rects: Rect[]): Rect => ({
  x0: Math.min(...rects.map((r) => r.x0)),
  z0: Math.min(...rects.map((r) => r.z0)),
  x1: Math.max(...rects.map((r) => r.x1)),
  z1: Math.max(...rects.map((r) => r.z1)),
});

/** Where a home's plan points land in the world. */
function planToWorld(home: HomeOutline, cx: number, cz: number, angle: number) {
  const cos = Math.round(Math.cos(angle));
  const sin = Math.round(Math.sin(angle));
  return ([x, y]: Vec2): Vec2 => {
    const u = x - home.width / 2;
    const v = y - home.depth / 2;
    return [cx + u * cos + v * sin, cz - u * sin + v * cos];
  };
}

const rectOf = ([ax, az]: Vec2, [bx, bz]: Vec2): Rect => ({
  x0: Math.min(ax, bx),
  z0: Math.min(az, bz),
  x1: Math.max(ax, bx),
  z1: Math.max(az, bz),
});

export function sidesOf(r: Rect, home: number): FacadeEdge[] {
  const edge = (a: Vec2, b: Vec2, facing: Facing): FacadeEdge => ({
    a,
    b,
    length: Math.hypot(b[0] - a[0], b[1] - a[1]),
    angle: ANGLE[facing],
    home,
    openings: [],
  });
  // `a` to `b` follows local +X once the edge is turned to face outwards.
  return [
    edge([r.x1, r.z0], [r.x0, r.z0], "NORTH"),
    edge([r.x1, r.z1], [r.x1, r.z0], "EAST"),
    edge([r.x0, r.z1], [r.x1, r.z1], "SOUTH"),
    edge([r.x0, r.z0], [r.x0, r.z1], "WEST"),
  ];
}

export function pointOn(e: FacadeEdge, distance: number, out = 0): Vec2 {
  const t = distance / e.length;
  return [
    e.a[0] + (e.b[0] - e.a[0]) * t + Math.sin(e.angle) * out,
    e.a[1] + (e.b[1] - e.a[1]) * t + Math.cos(e.angle) * out,
  ];
}

/** Cuts away the stretches of an edge that touch another block. */
function exposed(e: FacadeEdge, blocks: Rect[]): FacadeEdge[] {
  let free: [number, number][] = [[0, e.length]];
  const [ox, oz] = pointOn(e, 0, 0.05);
  const [ux, uz] = [(e.b[0] - e.a[0]) / e.length, (e.b[1] - e.a[1]) / e.length];
  for (const r of blocks) {
    const across = Math.abs(ux) > 0.5 ? oz > r.z0 && oz < r.z1 : ox > r.x0 && ox < r.x1;
    if (!across) continue;
    const ends = Math.abs(ux) > 0.5 ? [(r.x0 - ox) / ux, (r.x1 - ox) / ux] : [(r.z0 - oz) / uz, (r.z1 - oz) / uz];
    const lo = Math.min(...ends);
    const hi = Math.max(...ends);
    free = free.flatMap(([from, to]): [number, number][] => [
      [from, Math.min(to, lo)],
      [Math.max(from, hi), to],
    ]);
    free = free.filter(([from, to]) => to - from > 0.05);
  }
  return free.map(([from, to]) => ({ ...e, a: pointOn(e, from), b: pointOn(e, to), length: to - from }));
}

function buildPlate(units: UnitInstance[], homes: Map<string, HomeOutline>): FloorPlate {
  const half = CORE_SIZE / 2;
  const core: Rect = { x0: -half, z0: -half, x1: half, z1: half };
  const placed: PlacedHome[] = [];
  const balconies: PlacedBalcony[] = [];
  const worldOpenings: { a: Vec2; b: Vec2; sill: number; height: number; home: number }[] = [];

  // A pinwheel: each side's row starts at a different corner of the core and runs past the next
  // one, so rows never overlap however wide the homes are.
  for (const facing of SIDES) {
    let along = 0;
    units.forEach((unit, stack) => {
      const home = homes.get(unit.templateId);
      if (unit.facing !== facing || !home) return;
      const mid = along + home.width / 2 - half;
      const out = half + home.depth / 2;
      along += home.width;
      const centre: Record<Facing, Vec2> = {
        NORTH: [mid, -out],
        EAST: [out, mid],
        SOUTH: [-mid, out],
        WEST: [-out, -mid],
      };
      const [cx, cz] = centre[facing];
      const angle = ANGLE[facing];
      const world = planToWorld(home, cx, cz, angle);
      const index = placed.length;
      placed.push({
        homeId: home.id,
        facing,
        stack,
        rect: rectOf(world([0, 0]), world([home.width, home.depth])),
        angle,
      });
      for (const [x0, y0, x1, y1] of home.balconies) {
        balconies.push({ home: index, rect: rectOf(world([x0, y0]), world([x1, y1])), rails: [] });
      }
      for (const o of home.openings) {
        worldOpenings.push({ a: world(o.from), b: world(o.to), sill: o.sill, height: o.height, home: index });
      }
    });
  }

  const blocks = [core, ...placed.map((h) => h.rect)];
  const edges = blocks.flatMap((block, i) =>
    sidesOf(block, i - 1).flatMap((side) => exposed(side, blocks.filter((b) => b !== block))),
  );
  for (const e of edges) {
    const [ux, uz] = [(e.b[0] - e.a[0]) / e.length, (e.b[1] - e.a[1]) / e.length];
    for (const o of worldOpenings) {
      if (o.home !== e.home) continue;
      const along = (p: Vec2) => (p[0] - e.a[0]) * ux + (p[1] - e.a[1]) * uz;
      const aside = (p: Vec2) => Math.abs((p[0] - e.a[0]) * uz - (p[1] - e.a[1]) * ux);
      if (aside(o.a) > EPS || aside(o.b) > EPS) continue;
      const from = Math.max(0.1, Math.min(along(o.a), along(o.b)));
      const to = Math.min(e.length - 0.1, Math.max(along(o.a), along(o.b)));
      if (to - from > 0.3) e.openings.push({ from, to, sill: o.sill, height: o.height });
    }
    e.openings.sort((p, q) => p.from - q.from);
  }
  for (const b of balconies) {
    b.rails = sidesOf(b.rect, b.home).flatMap((side) => exposed(side, blocks));
  }
  return { core, homes: placed, edges, balconies };
}

/** Works out the tower's shape from its homes. Floors without homes repeat the floor below. */
export function buildTowerLayout({ site, homes, units }: Pick<TowerProject, "site" | "homes" | "units">): TowerLayout {
  const byId = new Map(homes.map((h) => [h.id, h]));
  const byFloor = new Map<number, UnitInstance[]>();
  for (const unit of units) {
    const list = byFloor.get(unit.floor);
    if (list) list.push(unit);
    else byFloor.set(unit.floor, [unit]);
  }

  const plates: FloorPlate[] = [];
  const known = new Map<string, number>();
  const plateFor = (list: UnitInstance[]) => {
    const sorted = [...list].sort((a, b) => a.unitId.localeCompare(b.unitId, "en", { numeric: true }));
    const key = sorted.map((u) => `${u.templateId}@${u.facing}`).join("|");
    let index = known.get(key);
    if (index === undefined) {
      index = plates.push(buildPlate(sorted, byId)) - 1;
      known.set(key, index);
    }
    return index;
  };

  const lowest = Math.min(...byFloor.keys());
  let current = plateFor(byFloor.get(lowest) ?? []);
  const plateOfFloor = Array.from({ length: site.towerFloors }, (_, i) => {
    const list = byFloor.get(i + 1);
    if (list) current = plateFor(list);
    return current;
  });

  return {
    plates,
    plateOfFloor,
    floors: site.towerFloors,
    floorHeight: site.floorHeightM,
    height: PODIUM_HEIGHT + site.towerFloors * site.floorHeightM,
    bounds: union(
      plates.flatMap((p) => [p.core, ...p.homes.map((h) => h.rect), ...p.balconies.map((b) => b.rect)]),
    ),
  };
}

/** Height of a floor's finished surface. Floor 1 sits on the lobby. */
export const floorLevel = (layout: Pick<TowerLayout, "floorHeight">, floor: number) =>
  PODIUM_HEIGHT + (floor - 1) * layout.floorHeight;
