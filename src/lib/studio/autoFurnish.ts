import { FOOTPRINT } from "@/lib/geometry/walkGrid";
import { onWall, SLIDING } from "@/lib/geometry/homePlacement";
import { pointInPolygon, polygonArea } from "@/lib/geometry/polygon";
import type { FurnitureItem, RoomDefinition, Vec2 } from "@/types/project";
import { alongWall, newId, roomCentre, RUGS, tidy, type Drawing } from "./planGeometry";

/** A rectangle at any angle: its middle, direction of its width, half width and half depth. */
interface Block {
  at: Vec2;
  /** Unit vector along the width. The depth runs along [-u.y, u.x]. */
  u: Vec2;
  w: number;
  d: number;
}

interface Piece {
  type: string;
  at: Vec2;
  /** The way it faces, as a unit vector. */
  face: Vec2;
  lift?: number;
}

/** One side of a room, with its inward direction and the stretches that have a wall. */
interface Side {
  a: Vec2;
  u: Vec2;
  n: Vec2;
  length: number;
  half: number;
  walled: [number, number][];
  windows: [number, number][];
}

/** Space between a piece and the wall behind it, for the skirting. */
const GAP = 0.03;
/** Narrowest way past furniture, as half its width. */
const WAY = 0.3;
const STEP = 0.1;
/** Pieces that would stand in front of a window's glass. */
const TALL = new Set(["wardrobe", "kitchen-counter", "kitchen-counter-compact"]);

const plus = (p: Vec2, u: Vec2, k: number): Vec2 => [p[0] + u[0] * k, p[1] + u[1] * k];
const minus = (p: Vec2, q: Vec2): Vec2 => [p[0] - q[0], p[1] - q[1]];
const dot = (p: Vec2, q: Vec2) => p[0] * q[0] + p[1] * q[1];
const apart = (p: Vec2, q: Vec2) => Math.hypot(p[0] - q[0], p[1] - q[1]);
/** The direction of a piece's own +X when it faces `f`. */
const rightOf = ([x, y]: Vec2): Vec2 => [y, -x];

const block = (a: Vec2, b: Vec2, half: number): Block => {
  const length = apart(a, b) || 1e-6;
  return { at: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], u: [(b[0] - a[0]) / length, (b[1] - a[1]) / length], w: length / 2, d: half };
};

function overlap(p: Block, q: Block) {
  const gap = minus(q.at, p.at);
  const axes: Vec2[] = [p.u, [-p.u[1], p.u[0]], q.u, [-q.u[1], q.u[0]]];
  const reach = (b: Block, axis: Vec2) => b.w * Math.abs(dot(b.u, axis)) + b.d * Math.abs(dot([-b.u[1], b.u[0]], axis));
  return axes.every((axis) => Math.abs(dot(gap, axis)) < reach(p, axis) + reach(q, axis) - 0.005);
}

function distance(b: Block, p: Vec2) {
  const v = minus(p, b.at);
  return Math.hypot(Math.max(0, Math.abs(dot(v, b.u)) - b.w), Math.max(0, Math.abs(dot(v, [-b.u[1], b.u[0]])) - b.d));
}

/** The floor a piece covers. Rugs and lights cover none. */
function footprint({ type, at, face }: Piece): Block | null {
  const size = FOOTPRINT[type];
  if (!size) return null;
  const [x0, x1, z0, z1] = size;
  const right = rightOf(face);
  return { at: plus(plus(at, right, (x0 + x1) / 2), face, (z0 + z1) / 2), u: right, w: (x1 - x0) / 2, d: (z1 - z0) / 2 };
}

/** One room being filled: what is in it, and where more can go. */
class Room {
  readonly sides: Side[];
  readonly pieces: Piece[] = [];
  readonly doors: Vec2[] = [];
  /** Spots just inside each way in. One of them must stay clear. */
  private ways: Vec2[][] = [];
  readonly centre: Vec2;
  readonly area: number;
  private walls: Block[] = [];
  private zones: Block[] = [];
  private taken: Block[] = [];

  constructor(d: Drawing, readonly room: RoomDefinition) {
    const { polygon } = room;
    this.centre = roomCentre(polygon);
    this.area = polygonArea(polygon);
    this.sides = polygon.flatMap((a, i): Side[] => {
      const b = polygon[(i + 1) % polygon.length];
      const length = apart(a, b);
      if (length < 0.05) return [];
      const u: Vec2 = [(b[0] - a[0]) / length, (b[1] - a[1]) / length];
      const left: Vec2 = [-u[1], u[0]];
      const n: Vec2 = pointInPolygon(plus(plus(a, u, length / 2), left, 0.02), polygon) ? left : [-left[0], -left[1]];
      const side: Side = { a, u, n, length, half: 0, walled: [], windows: [] };
      for (const w of d.walls) {
        const [s, e] = [w.start, w.end].map((p) => ({ along: dot(minus(p, a), u), aside: Math.abs(dot(minus(p, a), n)) }));
        if (s.aside > 0.1 || e.aside > 0.1) continue;
        const [from, to] = [Math.max(0, Math.min(s.along, e.along)), Math.min(length, Math.max(s.along, e.along))];
        if (to - from < 0.05) continue;
        side.walled.push([from, to]);
        side.half = Math.max(side.half, w.thickness / 2);
        for (const o of d.openings) {
          if (o.wallId !== w.id) continue;
          const ends = [o.offset, o.offset + o.width].map((k) => dot(minus(onWall(w, k), a), u)).sort((p, q) => p - q);
          if (ends[1] < 0.05 || ends[0] > length - 0.05) continue;
          if (o.type === "WINDOW") {
            side.windows.push([ends[0], ends[1]]);
            continue;
          }
          const middle = plus(a, u, (ends[0] + ends[1]) / 2);
          const depth = o.width >= SLIDING ? 0.9 : o.width + 0.15;
          this.doors.push(plus(middle, n, side.half + 0.35));
          this.ways.push([plus(middle, n, side.half + 0.35)]);
          this.zones.push({ at: plus(middle, n, depth / 2), u, w: o.width / 2 + 0.1, d: depth / 2 });
        }
      }
      side.walled = join(side.walled);
      this.walls.push(block(a, b, side.half || 0.02));
      // Where a room opens into the next with no wall between, people walk through.
      let from = 0;
      for (const [start, end] of [...side.walled, [length, length] as [number, number]]) {
        if (start - from > 0.7 && room.roomType !== "BALCONY") {
          const [first, wide] = [from + 0.35, start - from - 0.7];
          const steps = Math.ceil(wide / 0.3);
          this.doors.push(plus(plus(a, u, (from + start) / 2), n, 0.35));
          this.ways.push(Array.from({ length: steps + 1 }, (_, k) => plus(plus(a, u, first + (wide * k) / steps), n, 0.35)));
        }
        from = end;
      }
      return [side];
    });
  }

  private clear(p: Piece, extra: Block[]) {
    if (!pointInPolygon(p.at, this.room.polygon)) return false;
    const shape = footprint(p);
    return !shape || [...this.walls, ...this.zones, ...this.taken, ...extra].every((b) => !overlap(shape, b));
  }

  /** Whether every way in still leads to the others and to some open floor. */
  private passable(extra: Block[]) {
    const solid = [...this.taken, ...extra];
    const xs = this.room.polygon.map((p) => p[0]);
    const ys = this.room.polygon.map((p) => p[1]);
    const [x0, y0] = [Math.min(...xs), Math.min(...ys)];
    const cell = 0.15;
    const [nx, ny] = [Math.ceil((Math.max(...xs) - x0) / cell), Math.ceil((Math.max(...ys) - y0) / cell)];
    const free = Array.from({ length: nx * ny }, (_, i) => {
      const p: Vec2 = [x0 + ((i % nx) + 0.5) * cell, y0 + (Math.floor(i / nx) + 0.5) * cell];
      return pointInPolygon(p, this.room.polygon) && this.walls.every((b) => distance(b, p) > 0.28) && solid.every((b) => distance(b, p) > WAY);
    });
    const nearest = (way: Vec2[]) => {
      let [best, closest] = [-1, 0.45];
      free.forEach((open, i) => {
        if (!open) return;
        const at: Vec2 = [x0 + ((i % nx) + 0.5) * cell, y0 + (Math.floor(i / nx) + 0.5) * cell];
        const far = Math.min(...way.map((p) => apart(at, p)));
        if (far < closest) [best, closest] = [i, far];
      });
      return best;
    };
    const starts = this.ways.map(nearest);
    if (starts.some((i) => i < 0)) return false;
    if (starts.length < 2) return true;
    const seen = new Set([starts[0]]);
    for (const i of seen) {
      const [cx, cy] = [i % nx, Math.floor(i / nx)];
      for (const [x, y] of [[cx - 1, cy], [cx + 1, cy], [cx, cy - 1], [cx, cy + 1]]) {
        if (x >= 0 && y >= 0 && x < nx && y < ny && free[y * nx + x]) seen.add(y * nx + x);
      }
    }
    return starts.every((i) => seen.has(i));
  }

  /** Places a group if all of it fits and nobody is walled in. */
  place(group: Piece[]) {
    const known = group.filter((p) => p.type in FOOTPRINT || p.type in RUGS || p.type === "pendant-light");
    const blocks: Block[] = [];
    for (const p of known) {
      if (!this.clear(p, blocks)) return false;
      const shape = footprint(p);
      if (shape) blocks.push(shape);
    }
    if (!this.passable(blocks)) return false;
    this.pieces.push(...known);
    this.taken.push(...blocks);
    return true;
  }

  /** Every spot where a piece can stand with its back to a wall. */
  spots(type: string): { piece: Piece; side: Side; along: number }[] {
    const size = FOOTPRINT[type];
    if (!size) return [];
    const half = (size[1] - size[0]) / 2;
    return this.sides.flatMap((side) =>
      side.walled.flatMap(([from, to]) => {
        const [first, last] = [from + side.half + half, to - side.half - half];
        const count = Math.floor((last - first) / STEP);
        if (last < first - 0.12) return [];
        const stops = [...Array.from({ length: Math.max(0, count + 1) }, (_, i) => first + i * STEP), last, (first + last) / 2];
        return stops.map((along) => ({
          side,
          along,
          piece: { type, face: side.n, at: plus(plus(side.a, side.u, along), side.n, side.half + GAP - size[2]) },
        }));
      }),
    );
  }

  /** Tries the best-scoring spots first, until one takes the group built round it. */
  best(type: string, score: (s: { piece: Piece; side: Side; along: number }) => number, group: (p: Piece, side: Side) => Piece[] = (p) => [p], overWindows = false) {
    const size = FOOTPRINT[type];
    if (!size) return null;
    const ranked = this.spots(type)
      .filter(({ piece, side, along }) => {
        const covers = side.windows.some(([from, to]) => from < along + size[1] && to > along + size[0]);
        return !(TALL.has(type) && covers && !overWindows) && this.clear(piece, []);
      })
      .map((s) => ({ ...s, value: score(s) }))
      .sort((a, b) => b.value - a.value);
    // Trying every spot is slow in a big room, and by then the good ones are gone.
    return ranked.slice(0, 60).find(({ piece, side }) => this.place(group(piece, side))) ?? null;
  }

  fromDoor = (p: Vec2) => (this.doors.length ? Math.min(...this.doors.map((d) => apart(d, p))) : 3);
  /** Distance to the nearest corner along the wall, less the piece itself. */
  toCorner = (type: string, side: Side, along: number) => {
    const half = (FOOTPRINT[type][1] - FOOTPRINT[type][0]) / 2;
    return Math.min(along, side.length - along) - half - side.half;
  };
  hasWindow = (side: Side, along: number, half: number) => side.windows.some(([from, to]) => from < along + half && to > along - half);
}

function join(spans: [number, number][]) {
  const joined: [number, number][] = [];
  for (const [from, to] of spans.sort((a, b) => a[0] - b[0])) {
    const last = joined.at(-1);
    if (last && from <= last[1] + 0.05) last[1] = Math.max(last[1], to);
    else joined.push([from, to]);
  }
  return joined;
}

/** Whether a rug lies flat on this room's floor without running under a wall. */
function rugFits(r: Room, type: string, at: Vec2, face: Vec2) {
  const [, w, , d] = RUGS[type];
  const right = rightOf(face);
  const rug: Block = { at, u: right, w, d };
  return pointInPolygon(at, r.room.polygon) && r.sides.every((s) => !overlap(rug, block(s.a, plus(s.a, s.u, s.length), s.half)));
}

/** Beds with fewer nightstands, then in a corner, until the wardrobe fits in the room too. */
function bedroom(empty: () => Room) {
  let first: Room | null = null;
  const beds = (empty().area >= 19 ? ["bed-king", "bed-queen", "bed-single"] : ["bed-queen", "bed-single"]).filter((t) => t in FOOTPRINT);
  for (const type of beds) {
    for (const [centred, stands] of [[true, [-1, 1]], [true, [-1]], [true, [1]], [false, [-1]], [false, [1]], [false, []]] as [boolean, number[]][]) {
      const r = empty();
      const [half, back] = [FOOTPRINT[type][1], FOOTPRINT[type][2] - FOOTPRINT.nightstand[2]];
      const placed = r.best(
        type,
        ({ piece, side, along }) =>
          Math.min(r.fromDoor(piece.at), 3) * 0.6 -
          (centred ? Math.abs(along - side.length / 2) : r.toCorner(type, side, along)) * 0.5 -
          (r.hasWindow(side, along, half) ? 1.5 : 0) +
          Math.min(side.length, 4) * 0.2,
        (p) => [
          p,
          ...stands.map((side): Piece => ({
            type: "nightstand",
            face: p.face,
            at: plus(plus(p.at, rightOf(p.face), side * (half + 0.04 + FOOTPRINT.nightstand[1])), p.face, back),
          })),
        ],
      );
      if (!placed) continue;
      first ??= r;
      if (!r.best("wardrobe", ({ side, along }) => -r.toCorner("wardrobe", side, along) - (side.windows.length ? 1 : 0))) continue;
      if (r.area >= 14) r.best("plant", ({ piece, side, along }) => Math.min(r.fromDoor(piece.at), 3) * 0.3 - r.toCorner("plant", side, along));
      return r;
    }
  }
  return first ?? empty();
}

/** `tucked` keeps the table to one end, leaving the rest of the room for something else. */
function dining(r: Room, tucked = false) {
  const directions: Vec2[] = r.sides.slice().sort((a, b) => b.length - a.length).slice(0, 1).flatMap(({ n, u }) => [n, u]);
  const spots: { at: Vec2; face: Vec2; value: number }[] = [];
  const xs = r.room.polygon.map((p) => p[0]);
  const ys = r.room.polygon.map((p) => p[1]);
  for (let x = Math.min(...xs) + 1; x <= Math.max(...xs) - 1; x += 0.25) {
    for (let y = Math.min(...ys) + 1; y <= Math.max(...ys) - 1; y += 0.25) {
      const at: Vec2 = [x, y];
      if (!pointInPolygon(at, r.room.polygon)) continue;
      const room = Math.min(...r.sides.map((s) => {
        const { along, aside, length } = alongWall({ start: s.a, end: plus(s.a, s.u, s.length) }, at);
        return Math.hypot(aside, Math.max(0, -along, along - length));
      }));
      for (const face of directions) spots.push({ at, face, value: (tucked ? -Math.abs(room - 1.6) : Math.min(room, 2.2)) + Math.min(r.fromDoor(at), 2) * 0.3 });
    }
  }
  const chair = (at: Vec2, face: Vec2, x: number, z: number): Piece => ({
    type: "dining-chair",
    at: plus(plus(at, rightOf(face), x), face, z),
    face: z < 0 ? face : [-face[0], -face[1]],
  });
  const likely = spots.sort((a, b) => b.value - a.value).slice(0, 150);
  // A small room seats people along one side only.
  return [[-0.9, 0.9], [0.9], [-0.9]].some((rows) =>
    likely.some(({ at, face }) => {
      const set: Piece[] = [
        { type: "dining-table", at, face },
        ...[-0.6, 0.6].flatMap((x) => rows.map((z) => chair(at, face, x, z))),
        { type: "pendant-light", at, face, lift: 1.75 },
      ];
      if (rugFits(r, "dining-rug", at, face)) set.unshift({ type: "dining-rug", at, face });
      return r.place(set);
    }),
  );
}

function kitchen(r: Room, withIsland: boolean) {
  for (const type of ["kitchen-counter", "kitchen-counter-compact"]) {
    if (!FOOTPRINT[type]) continue;
    const score = ({ piece, side, along }: { piece: Piece; side: Side; along: number }) =>
      side.length * 0.2 - r.toCorner(type, side, along) * 0.4 + Math.min(r.fromDoor(piece.at), 2) * 0.2;
    // The island stands across a working aisle from the counter.
    const island = (p: Piece): Piece => ({ type: "kitchen-island", face: p.face, at: plus(p.at, p.face, 1.9) });
    if ((withIsland && r.best(type, score, (p) => [p, island(p)])) || r.best(type, score)) return;
  }
  // Every wall has a window or a door, so a window is partly covered rather than having no kitchen.
  r.best("kitchen-counter-compact", ({ side, along }) => -r.toCorner("kitchen-counter-compact", side, along) - (r.hasWindow(side, along, 1.2) ? 1 : 0), undefined, true);
}

function living(r: Room) {
  const set = (p: Piece, distance: number, extras: "all" | "table" | "none"): Piece[] => {
    const back: Vec2 = [-p.face[0], -p.face[1]];
    const sofa: Piece = { type: "sofa", face: back, at: plus(p.at, p.face, distance) };
    const table = plus(sofa.at, back, 1.5);
    const right = rightOf(back);
    const group: Piece[] = [p, sofa];
    if (extras !== "none") group.push({ type: "coffee-table", face: back, at: table });
    const rug = plus(sofa.at, back, 1.2);
    if (rugFits(r, "rug", rug, back)) group.unshift({ type: "rug", face: back, at: rug });
    if (extras === "all") group.push({ type: "armchair", face: right, at: plus(table, right, -1.75) });
    return group;
  };
  const score = ({ piece, side, along }: { piece: Piece; side: Side; along: number }) =>
    -Math.abs(along - side.length / 2) * 0.4 -
    (r.hasWindow(side, along, 1.3) ? 1.5 : 0) +
    Math.min(side.length, 5) * 0.2 -
    apart(plus(piece.at, side.n, 2), r.centre) * 0.3;
  // In a narrow room the way through runs between sofa and television, so the table goes first.
  const seated = ([[4.2, "all"], [3.7, "all"], [3.2, "all"], [3.7, "table"], [3.2, "table"], [2.8, "table"], [3.2, "none"], [2.8, "none"]] as const).some(
    ([distance, extras]) => r.best("media-console", score, (p) => set(p, distance, extras)),
  );
  // No wall suits a television, so at least somewhere to sit.
  if (!seated) r.best("sofa", ({ side, along }) => -Math.abs(along - side.length / 2) + side.length * 0.2);
  const sofa = r.pieces.find((p) => p.type === "sofa");
  if (sofa) {
    const right = rightOf(sofa.face);
    [1.7, -1.7].some((x) => r.place([{ type: "floor-lamp", face: sofa.face, at: plus(plus(sofa.at, right, x), sofa.face, -0.25) }]));
  }
  r.best("plant", ({ piece, side, along }) => Math.min(r.fromDoor(piece.at), 2) * 0.2 - r.toCorner("plant", side, along));
}

/** Tries the big pieces in each order, since in a small bathroom the first one can leave no room for the rest. */
function bathroom(empty: () => Room) {
  const tries = [["shower", "toilet", "vanity"], ["toilet", "vanity", "shower"], ["vanity", "toilet", "shower"]].map((order) => {
    const r = empty();
    for (const type of order) fitBathroom(r, type);
    return r;
  });
  // A toilet and basin matter more than a shower.
  const worth = (r: Room) => r.pieces.reduce((sum, p) => sum + (p.type === "shower" ? 2 : 3), 0);
  return tries.reduce((a, b) => (worth(b) > worth(a) ? b : a));
}

function fitBathroom(r: Room, type: string) {
  const corner = (type: string) => ({ piece, side, along }: { piece: Piece; side: Side; along: number }) =>
    Math.min(r.fromDoor(piece.at), 4) * 0.5 - r.toCorner(type, side, along) * 1.5;
  if (type === "shower") r.best("shower", corner("shower"));
  // Away from the door, so it isn't the first thing seen.
  if (type === "toilet") r.best("toilet", ({ piece }) => Math.min(r.fromDoor(piece.at), 4) * 0.4);
  if (type === "vanity") r.best("vanity", ({ piece, side, along }) => -apart(piece.at, r.centre) * 0.3 - (r.hasWindow(side, along, 0.6) ? 1 : 0));
}

function balcony(r: Room, isInside: (p: Vec2) => boolean) {
  const outer = r.sides
    .filter((s) => !isInside(plus(plus(s.a, s.u, s.length / 2), s.n, -0.3)))
    .sort((a, b) => b.length - a.length)[0];
  if (!outer) return;
  const out: Vec2 = [-outer.n[0], -outer.n[1]];
  for (const from of [(k: number) => k, (k: number) => outer.length - k]) {
    const spots = [1.1, 0.8, 0.5].flatMap((along) => [0.8, 0.6, 0.42].map((back) => plus(plus(outer.a, outer.u, from(along)), outer.n, back)));
    // The full chair has a side table, which a small balcony has no room for.
    ["outdoor-chair", "outdoor-chair-compact"].some((type) => spots.some((at) => r.place([{ type, face: out, at }])));
  }
  [outer.length - 0.45, 0.45].some((along) => r.place([{ type: "plant", face: out, at: plus(plus(outer.a, outer.u, along), outer.n, 0.45) }]));
}

/** Furnishes the rooms given, or all of them, replacing what stood there. */
export function autoFurnish(d: Drawing, roomIds?: string[]): FurnitureItem[] {
  const chosen = d.rooms.filter((r) => !roomIds || roomIds.includes(r.id));
  const kept = roomIds ? d.furniture.filter((f) => !chosen.some((r) => pointInPolygon([f.position[0], f.position[2]], r.polygon))) : [];
  const isInside = (p: Vec2) => d.rooms.some((r) => r.roomType !== "BALCONY" && pointInPolygon(p, r.polygon));
  let table = kept.some((f) => f.assetType === "dining-table");
  // Kitchens and dining rooms come first, so the living room knows whether it needs the table.
  const order = ["DINING", "KITCHEN", "LIVING", "BEDROOM", "BATHROOM", "BALCONY"];
  const placed = [...chosen]
    .sort((a, b) => order.indexOf(a.roomType) - order.indexOf(b.roomType))
    .flatMap((definition) => {
      let r = new Room(d, definition);
      switch (definition.roomType) {
        case "DINING":
          table = dining(r) || table;
          break;
        case "KITCHEN":
          kitchen(r, true);
          if (table || d.rooms.some((o) => o.roomType === "DINING") || (table = dining(r))) break;
          // A table matters more than an island.
          r = new Room(d, definition);
          kitchen(r, false);
          table = dining(r);
          if (table) break;
          r = new Room(d, definition);
          kitchen(r, true);
          break;
        case "LIVING": {
          living(r);
          if (table || d.rooms.some((o) => o.roomType === "DINING") || (table = dining(r))) break;
          const shared = new Room(d, definition);
          if (dining(shared, true)) {
            living(shared);
            if (!shared.pieces.some((p) => p.type === "media-console")) break;
            r = shared;
            table = true;
          }
          break;
        }
        case "BEDROOM":
          r = bedroom(() => new Room(d, definition));
          break;
        case "BATHROOM":
          r = bathroom(() => new Room(d, definition));
          break;
        case "BALCONY":
          balcony(r, isInside);
      }
      return r.pieces;
    });
  return [
    ...kept,
    ...placed.map(({ type, at, face, lift = 0 }): FurnitureItem => ({
      id: newId("item"),
      assetType: type,
      position: [tidy(at[0]), lift, tidy(at[1])],
      rotationY: Math.atan2(face[0], face[1]),
      scale: 1,
    })),
  ];
}
