import { isIndoors, onWall, wallLength } from "@/lib/geometry/homePlacement";
import { pointInPolygon } from "@/lib/geometry/polygon";
import { FOOTPRINT } from "@/lib/geometry/walkGrid";
import type { FloorMaterial, FurnitureItem, Opening, RoomDefinition, RoomType, Vec2, Wall } from "@/types/project";

/** The parts of a floor plan that are drawn. */
export interface Drawing {
  walls: Wall[];
  openings: Opening[];
  rooms: RoomDefinition[];
  furniture: FurnitureItem[];
}

/** Points are placed on this grid, in meters. */
export const GRID = 0.05;
/** How close a point must be to a wall's line to count as on it. The 3D walls use the same. */
const ON = 0.02;
/** Shortest wall, and the least wall left at each side of a door or window. */
export const MIN_WALL = 0.3;
const MARGIN = 0.05;
const EYE = 1.6;

export const newId = (kind: string) => `${kind}-${crypto.randomUUID().slice(0, 8)}`;
export const tidy = (n: number) => Math.round(n * 1000) / 1000;
const toGrid = (n: number) => tidy(Math.round(n / GRID) * GRID);
const same = (a: Vec2, b: Vec2) => Math.hypot(a[0] - b[0], a[1] - b[1]) < ON;
const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n));

/** How far along a wall a point lies, and how far to its side. */
export function alongWall(w: Pick<Wall, "start" | "end">, [x, y]: Vec2) {
  const length = Math.hypot(w.end[0] - w.start[0], w.end[1] - w.start[1]);
  const [dx, dy] = [(w.end[0] - w.start[0]) / length, (w.end[1] - w.start[1]) / length];
  const [px, py] = [x - w.start[0], y - w.start[1]];
  return { along: px * dx + py * dy, aside: Math.abs(px * dy - py * dx), length };
}

const isOn = (w: Pick<Wall, "start" | "end">, p: Vec2) => {
  const { along, aside, length } = alongWall(w, p);
  return aside < ON && along > -ON && along < length + ON;
};

export const cornersOf = (d: Drawing): Vec2[] => [
  ...d.walls.flatMap((w) => [w.start, w.end]),
  ...d.rooms.flatMap((r) => r.polygon),
];

export interface Snap {
  point: Vec2;
  /** Existing coordinates the point lines up with, to draw guides along. */
  x: number | null;
  y: number | null;
}

/** Directions within about 8 degrees of level or upright are straightened. */
const STRAIGHTEN = 0.14;

/**
 * Pulls a point to a nearby corner, or lines it up with one, or puts it on the grid. With `from`,
 * the line from there is straightened when it is nearly level or upright, always if `square`.
 */
export function snapPoint(p: Vec2, d: Drawing, reach: number, from?: Vec2, square = false, skip?: Vec2): Snap {
  const corners = cornersOf(d).filter((c) => !skip || !same(c, skip));
  if (from) corners.push(from);
  const distance = (c: Vec2) => Math.hypot(c[0] - p[0], c[1] - p[1]);
  const [dx, dy] = from ? [Math.abs(p[0] - from[0]), Math.abs(p[1] - from[1])] : [1, 1];
  const upright = from !== undefined && (square ? dx < dy : dx < dy * STRAIGHTEN);
  const level = from !== undefined && !upright && (square || dy < dx * STRAIGHTEN);

  const near = corners.reduce<Vec2 | null>((best, c) => (distance(c) < (best ? distance(best) : reach) ? c : best), null);
  if (near && !square) return { point: near, x: near[0], y: near[1] };

  const lineUp = (k: 0 | 1) =>
    corners.reduce<number | null>((best, c) => (Math.abs(c[k] - p[k]) < (best === null ? reach : Math.abs(best - p[k])) ? c[k] : best), null);
  const x = upright ? from[0] : lineUp(0);
  const y = level ? from[1] : lineUp(1);
  // Slanted walls can't be lined up with, so their ends and doors meet them on the line itself.
  if (!from || (!upright && !level)) {
    const slanted = d.walls.find((w) => {
      const { along, aside, length } = alongWall(w, p);
      const straight = Math.abs(w.start[0] - w.end[0]) < ON || Math.abs(w.start[1] - w.end[1]) < ON;
      return !straight && aside < reach && along > 0 && along < length;
    });
    if (slanted) {
      const [sx, sy] = onWall(slanted, alongWall(slanted, p).along);
      return { point: [tidy(sx), tidy(sy)], x: null, y: null };
    }
  }
  return { point: [x ?? toGrid(p[0]), y ?? toGrid(p[1])], x, y };
}

/** The point inside a room furthest from its edges, which is where its label goes. */
export function roomCentre(polygon: Vec2[]): Vec2 {
  const xs = polygon.map((p) => p[0]);
  const ys = polygon.map((p) => p[1]);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const middle: Vec2 = [xs.reduce((a, b) => a + b, 0) / xs.length, ys.reduce((a, b) => a + b, 0) / ys.length];
  let best: Vec2 = middle;
  let score = -Infinity;
  const steps = 24;
  for (let i = 1; i < steps; i++) {
    for (let j = 1; j < steps; j++) {
      const p: Vec2 = [x0 + ((x1 - x0) * i) / steps, y0 + ((y1 - y0) * j) / steps];
      if (!pointInPolygon(p, polygon)) continue;
      const clear = Math.min(
        ...polygon.map((a, k) => {
          const b = polygon[(k + 1) % polygon.length];
          const { along, aside, length } = alongWall({ start: a, end: b }, p);
          return length < 1e-6 ? Infinity : Math.hypot(aside, Math.max(0, -along, along - length));
        }),
      );
      // In a long room many points tie, so the one nearest the middle wins.
      const value = clear - 0.05 * Math.hypot(p[0] - middle[0], p[1] - middle[1]);
      if (value > score) [best, score] = [p, value];
    }
  }
  return [tidy(best[0]), tidy(best[1])];
}

/** Doorways on a room's edges, by their middle. */
export const doorsOf = (d: Drawing, polygon: Vec2[]): Vec2[] =>
  d.openings.flatMap((o) => {
    const wall = d.walls.find((w) => w.id === o.wallId);
    if (o.type !== "DOOR" || !wall) return [];
    const at = onWall(wall, o.offset + o.width / 2);
    return polygon.some((a, i) => {
      const b = polygon[(i + 1) % polygon.length];
      return !same(a, b) && isOn({ start: a, end: b }, at);
    })
      ? [at]
      : [];
  });

/** Where the room's label floats, and where a visitor stands: by the door, looking across. */
export function roomViews(d: Drawing, room: Pick<RoomDefinition, "polygon" | "roomType">) {
  const { polygon, roomType } = room;
  const [cx, cy] = roomCentre(polygon);
  const doors = doorsOf(d, polygon);
  const hotspotPosition: RoomDefinition["hotspotPosition"] = [cx, 1.5, cy];
  if (roomType === "BALCONY") {
    // Out over the rail: away from the home, or down the plan when there is no door yet.
    const [ox, oy] = doors[0] ? [cx - doors[0][0], cy - doors[0][1]] : [0, 1];
    const length = Math.hypot(ox, oy) || 1;
    return {
      hotspotPosition,
      cameraPose: {
        position: [cx, EYE, cy],
        target: [tidy(cx + (ox / length) * 4), 1.4, tidy(cy + (oy / length) * 4)],
      } as RoomDefinition["cameraPose"],
    };
  }
  const spots = polygon.flatMap((p): Vec2[] => {
    const length = Math.hypot(cx - p[0], cy - p[1]) || 1;
    const spot: Vec2 = [tidy(p[0] + ((cx - p[0]) / length) * 0.9), tidy(p[1] + ((cy - p[1]) / length) * 0.9)];
    return pointInPolygon(spot, polygon) ? [spot] : [];
  });
  const [door] = doors;
  const toDoor = (p: Vec2) => (door ? Math.hypot(p[0] - door[0], p[1] - door[1]) : -p[1]);
  const [x, y] = spots.sort((a, b) => toDoor(a) - toDoor(b))[0] ?? [cx, cy + 0.5];
  return {
    hotspotPosition,
    cameraPose: { position: [x, EYE, y], target: [tidy(cx + (cx - x) * 0.6), 1, tidy(cy + (cy - y) * 0.6)] } as RoomDefinition["cameraPose"],
  };
}

/** Moves wall ends and room corners. Doors, windows and panels stay where they were in the plan. */
function reshape(d: Drawing, move: (p: Vec2) => Vec2): Drawing {
  const openings = new Map(d.openings.map((o) => [o.id, o]));
  const walls = d.walls.flatMap((w) => {
    const [start, end] = [move(w.start), move(w.end)];
    if (start === w.start && end === w.end) return [w];
    const next: Wall = { ...w, start, end };
    const length = wallLength(next);
    const mine = d.openings.filter((o) => o.wallId === w.id);
    if (length < MIN_WALL) {
      for (const o of mine) openings.delete(o.id);
      return [];
    }
    for (const o of mine) {
      const middle = alongWall(next, onWall(w, o.offset + o.width / 2)).along;
      const width = Math.min(o.width, length - 2 * MARGIN);
      openings.set(o.id, { ...o, width: tidy(width), offset: tidy(clamp(middle - width / 2, MARGIN, length - MARGIN - width)) });
    }
    const shift = alongWall(next, w.start).along;
    const accents = w.accents
      ?.map((a) => ({ ...a, from: tidy(clamp(a.from + shift, 0, length)), to: tidy(clamp(a.to + shift, 0, length)) }))
      .filter((a) => a.to - a.from > 0.5);
    return [{ ...next, ...(accents && { accents }) }];
  });
  const shaped = { ...d, walls, openings: [...openings.values()] };
  const rooms = d.rooms.map((r) => {
    const polygon = r.polygon.map(move);
    if (polygon.every((p, i) => p === r.polygon[i])) return r;
    const { entryWaypoint, ...rest } = r;
    void entryWaypoint; // Nothing reads it, and it would now be wrong.
    return { ...rest, polygon, ...roomViews(shaped, { ...r, polygon }) };
  });
  return { ...shaped, rooms };
}

/** Moves everything that meets at one corner. */
export const moveCorner = (d: Drawing, from: Vec2, to: Vec2) => reshape(d, (p) => (same(p, from) ? to : p));

/** Moves a wall sideways with all that touches it. Whatever was at a right angle stays so. */
export function moveWall(d: Drawing, wallId: string, by: number): Drawing {
  const wall = d.walls.find((w) => w.id === wallId);
  if (!wall || !by) return d;
  const length = wallLength(wall);
  const [nx, ny] = [-(wall.end[1] - wall.start[1]) / length, (wall.end[0] - wall.start[0]) / length];
  const lines = [...d.walls.map((w) => [w.start, w.end]), ...d.rooms.flatMap((r) => r.polygon.map((p, i) => [p, r.polygon[(i + 1) % r.polygon.length]]))]
    // Only lines running along the wall move whole. Those across it just get longer or shorter.
    .filter(([a, b]) => !same(a, b) && Math.abs((b[0] - a[0]) * nx + (b[1] - a[1]) * ny) < ON)
    .map(([start, end]) => ({ start, end }));
  const moving = new Set([lines.find((l) => l.start === wall.start && l.end === wall.end)!]);
  // A set grows while it is walked, so this follows every line that meets one already moving.
  for (const line of moving) {
    for (const other of lines) {
      if (isOn(line, other.start) || isOn(line, other.end) || isOn(other, line.start) || isOn(other, line.end)) moving.add(other);
    }
  }
  const stuck = [...moving];
  const moved = (p: Vec2): Vec2 => [tidy(p[0] + nx * by), tidy(p[1] + ny * by)];
  return reshape(d, (p) => (stuck.some((l) => isOn(l, p)) ? moved(p) : p));
}

/** Slides the whole drawing, to line it up with the traced image. */
export function moveAll(d: Drawing, [dx, dy]: Vec2): Drawing {
  const flat = ([x, y]: Vec2): Vec2 => [tidy(x + dx), tidy(y + dy)];
  const up = ([x, h, y]: [number, number, number]): [number, number, number] => [tidy(x + dx), h, tidy(y + dy)];
  return {
    walls: d.walls.map((w) => ({ ...w, start: flat(w.start), end: flat(w.end) })),
    openings: d.openings,
    rooms: d.rooms.map((r) => ({
      ...r,
      polygon: r.polygon.map(flat),
      hotspotPosition: up(r.hotspotPosition),
      cameraPose: { position: up(r.cameraPose.position), target: up(r.cameraPose.target) },
      ...(r.entryWaypoint && { entryWaypoint: up(r.entryWaypoint) }),
    })),
    furniture: d.furniture.map((f) => ({ ...f, position: up(f.position) })),
  };
}

export const OPENINGS = {
  DOOR: { type: "DOOR", width: 0.9, height: 2.1, sillHeight: 0 },
  FRONT: { type: "DOOR", width: 1, height: 2.3, sillHeight: 0 },
  BALCONY: { type: "DOOR", width: 2.4, height: 2.4, sillHeight: 0 },
  WINDOW: { type: "WINDOW", width: 1.8, height: 1.7, sillHeight: 0.6 },
} as const;

/**
 * Fits an opening on a wall as near as possible to `middle`, clear of the others there.
 * Null when there is no room for it.
 */
export function fitOnWall(d: Drawing, wall: Wall, width: number, middle: number, ownId?: string): number | null {
  const length = wallLength(wall);
  const taken = d.openings.filter((o) => o.wallId === wall.id && o.id !== ownId);
  const fits = (at: number) =>
    at >= MARGIN - 1e-6 &&
    at + width <= length - MARGIN + 1e-6 &&
    taken.every((o) => at + width <= o.offset - MARGIN + 1e-6 || at >= o.offset + o.width + MARGIN - 1e-6);
  const spots = [
    toGrid(middle - width / 2),
    MARGIN,
    length - MARGIN - width,
    ...taken.flatMap((o) => [o.offset - MARGIN - width, o.offset + o.width + MARGIN]),
  ].filter(fits);
  if (!spots.length) return null;
  return tidy(spots.reduce((a, b) => (Math.abs(b + width / 2 - middle) < Math.abs(a + width / 2 - middle) ? b : a)));
}

/** The wall under the pointer, and where along it. */
export function wallAt(d: Drawing, p: Vec2, reach: number) {
  let best: { wall: Wall; along: number; aside: number } | null = null;
  for (const wall of d.walls) {
    const { along, aside, length } = alongWall(wall, p);
    if (along < -reach || along > length + reach || aside > Math.max(reach, wall.thickness / 2)) continue;
    if (!best || aside < best.aside) best = { wall, along, aside };
  }
  return best;
}

/** What a door or window dropped here would be, if it fits. */
export function openingAt(d: Drawing, p: Vec2, reach: number, kind: "DOOR" | "WINDOW"): Omit<Opening, "id"> | null {
  const hit = wallAt(d, p, reach);
  if (!hit) return null;
  const middle = clamp(hit.along, 0, wallLength(hit.wall));
  const sides = [0.3, -0.3].map((out) => onWall(hit.wall, middle, out));
  const balcony = sides.some((s) => d.rooms.some((r) => r.roomType === "BALCONY" && pointInPolygon(s, r.polygon)));
  const outer = d.rooms.length > 0 && !sides.every((s) => isIndoors(d, s));
  const top = Math.min(...d.walls.flatMap((w) => [w.start[1], w.end[1]]));
  const front = outer && Math.abs(hit.wall.start[1] - top) < ON && Math.abs(hit.wall.end[1] - top) < ON;
  const size = OPENINGS[kind === "WINDOW" ? "WINDOW" : balcony ? "BALCONY" : front ? "FRONT" : "DOOR"];
  const tries = kind === "WINDOW" || balcony ? [size.width, 1.2, 0.9, 0.6] : [size.width, 0.8, 0.7];
  for (const width of tries) {
    const offset = width <= size.width ? fitOnWall(d, hit.wall, width, middle) : null;
    if (offset !== null) return { wallId: hit.wall.id, ...size, width, offset };
  }
  return null;
}

export function addWall(d: Drawing, start: Vec2, end: Vec2, thickness: number, height: number): Drawing {
  if (Math.hypot(end[0] - start[0], end[1] - start[1]) < MIN_WALL) return d;
  return { ...d, walls: [...d.walls, { id: newId("wall"), start, end, height, thickness }] };
}

export const ROOMS: Record<RoomType, { name: string; floor: FloorMaterial }> = {
  LIVING: { name: "Living Room", floor: "STONE" },
  KITCHEN: { name: "Kitchen", floor: "STONE" },
  DINING: { name: "Dining", floor: "STONE" },
  BEDROOM: { name: "Bedroom", floor: "OAK" },
  BATHROOM: { name: "Bath", floor: "TILE" },
  BALCONY: { name: "Balcony", floor: "DECK" },
};

/** "Bedroom", then "Bedroom 2" and so on. */
export function roomName(rooms: RoomDefinition[], type: RoomType) {
  const { name } = ROOMS[type];
  const used = new Set(rooms.map((r) => r.name));
  let next = name;
  for (let n = 2; used.has(next); n++) next = `${name} ${n}`;
  return next;
}

export function addRoom(d: Drawing, corners: Vec2[], roomType: RoomType): { drawing: Drawing; id: string } {
  const id = newId("room");
  const polygon = straighten(corners);
  const room: RoomDefinition = {
    id,
    name: roomName(d.rooms, roomType),
    roomType,
    polygon,
    floorMaterial: ROOMS[roomType].floor,
    ...roomViews(d, { polygon, roomType }),
  };
  return { drawing: { ...d, rooms: [...d.rooms, room] }, id };
}

/** Drops corners that repeat or lie on a straight line between their neighbours. */
function straighten(corners: Vec2[]) {
  const kept = corners.filter((p, i) => !same(p, corners[(i + 1) % corners.length]));
  return kept.filter((p, i) => {
    const [a, b] = [kept[(i + kept.length - 1) % kept.length], kept[(i + 1) % kept.length]];
    return Math.abs((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0])) > 0.01;
  });
}

const crosses = (a: Vec2, b: Vec2, c: Vec2, d: Vec2) => {
  const side = (p: Vec2, q: Vec2, r: Vec2) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
  return side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0;
};

/** Whether a room outline crosses itself, which can't be given a floor. */
export const isTangled = (polygon: Vec2[]) =>
  polygon.some((a, i) =>
    polygon.some((c, j) => j > i + 1 && crosses(a, polygon[(i + 1) % polygon.length], c, polygon[(j + 1) % polygon.length])),
  );

export type Selection = { kind: "wall" | "opening" | "room" | "item"; id: string };

export function remove(d: Drawing, { kind, id }: Selection): Drawing {
  switch (kind) {
    case "wall":
      return { ...d, walls: d.walls.filter((w) => w.id !== id), openings: d.openings.filter((o) => o.wallId !== id) };
    case "opening":
      return { ...d, openings: d.openings.filter((o) => o.id !== id) };
    case "room":
      return { ...d, rooms: d.rooms.filter((r) => r.id !== id) };
    case "item":
      return { ...d, furniture: d.furniture.filter((f) => f.id !== id) };
  }
}

/** Moves one corner of one room. The walls stay. */
export function moveRoomCorner(d: Drawing, roomId: string, index: number, to: Vec2): Drawing {
  return {
    ...d,
    rooms: d.rooms.map((r) => {
      if (r.id !== roomId) return r;
      const polygon = r.polygon.map((p, i) => (i === index ? to : p));
      return { ...r, polygon, ...roomViews(d, { ...r, polygon }) };
    }),
  };
}

/** Extent of a piece seen from above, in its own directions: x from, x to, z from, z to. */
export const sizeOf = ({ assetType, scale }: FurnitureItem) =>
  (FOOTPRINT[assetType] ?? RUGS[assetType] ?? [-0.25, 0.25, -0.25, 0.25]).map((n) => n * scale) as [number, number, number, number];

/** Rugs, which are walked over, so they have no footprint. */
export const RUGS: Record<string, [number, number, number, number]> = {
  rug: [-1.85, 1.85, -1.4, 1.4],
  "dining-rug": [-1.6, 1.6, -1.25, 1.25],
};

/** What is under the pointer, smallest things first. */
export function hitTest(d: Drawing, p: Vec2, reach: number): Selection | null {
  const wall = wallAt(d, p, reach);
  const opening = wall && d.openings.find((o) => o.wallId === wall.wall.id && wall.along >= o.offset && wall.along <= o.offset + o.width);
  if (opening) return { kind: "opening", id: opening.id };
  const over = d.furniture.filter((f) => {
    const [x, y] = [p[0] - f.position[0], p[1] - f.position[2]];
    const [cos, sin] = [Math.cos(f.rotationY), Math.sin(f.rotationY)];
    const [u, v] = [x * cos - y * sin, x * sin + y * cos];
    const [x0, x1, z0, z1] = sizeOf(f);
    return u >= x0 && u <= x1 && v >= z0 && v <= z1;
  });
  const item = over.find((f) => !(f.assetType in RUGS)) ?? null;
  if (item) return { kind: "item", id: item.id };
  if (wall) return { kind: "wall", id: wall.wall.id };
  if (over[0]) return { kind: "item", id: over[0].id };
  const room = d.rooms.find((r) => pointInPolygon(p, r.polygon));
  return room ? { kind: "room", id: room.id } : null;
}

/** Moves the selected thing by a step, for the arrow keys and for dragging. */
export function nudge(d: Drawing, { kind, id }: Selection, [dx, dy]: Vec2): Drawing {
  if (kind === "item") {
    return {
      ...d,
      furniture: d.furniture.map((f) => (f.id === id ? { ...f, position: [tidy(f.position[0] + dx), f.position[1], tidy(f.position[2] + dy)] } : f)),
    };
  }
  if (kind === "wall") {
    const wall = d.walls.find((w) => w.id === id);
    if (!wall) return d;
    const length = wallLength(wall);
    const across = (-(wall.end[1] - wall.start[1]) * dx + (wall.end[0] - wall.start[0]) * dy) / length;
    return moveWall(d, id, tidy(Math.round(across / GRID) * GRID));
  }
  if (kind === "opening") {
    const opening = d.openings.find((o) => o.id === id);
    const wall = d.walls.find((w) => w.id === opening?.wallId);
    if (!opening || !wall) return d;
    const length = wallLength(wall);
    const along = ((wall.end[0] - wall.start[0]) * dx + (wall.end[1] - wall.start[1]) * dy) / length;
    const offset = fitOnWall(d, wall, opening.width, opening.offset + opening.width / 2 + along, id);
    return offset === null ? d : { ...d, openings: d.openings.map((o) => (o.id === id ? { ...o, offset } : o)) };
  }
  return d;
}

/** Changes a wall's length by moving its far end, and what meets it there. */
export function setWallLength(d: Drawing, wallId: string, length: number): Drawing {
  const wall = d.walls.find((w) => w.id === wallId);
  if (!wall) return d;
  const [x, y] = onWall(wall, length);
  return moveCorner(d, wall.end, [tidy(x), tidy(y)]);
}
