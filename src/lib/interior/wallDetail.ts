import { BufferAttribute, BufferGeometry } from "three";
import { FOOTPRINT } from "@/lib/geometry/walkGrid";
import { onWall, SLIDING, wallLength } from "@/lib/geometry/homePlacement";
import { pointInPolygon } from "@/lib/geometry/polygon";
import { curtainGeometry } from "@/lib/geometry/softGeometry";
import type { FloorPlanTemplate, Opening, RoomDefinition, Vec3, Wall } from "@/types/project";
import { TILE_DEPTH } from "./bathroom";
import type { Kit } from "./kit";
import { spanOnWall } from "./space";

type Span = [from: number, to: number];

/** One stretch of a wall's face, seen from one indoor room. */
export interface Face {
  wall: Wall;
  /** 1 on the wall's left when walking from start to end, -1 on its right. */
  left: number;
  room: RoomDefinition;
  from: number;
  to: number;
}

const STEP = 0.01;

/** Every stretch of a wall that a room can see, ending where other walls meet it. */
export function facesOf(plan: FloorPlanTemplate, wall: Wall): Face[] {
  const faces: Face[] = [];
  const others = plan.walls.filter((w) => w.id !== wall.id);
  for (const left of [1, -1]) {
    let open: Face | null = null;
    for (let x = STEP / 2; x < wallLength(wall); x += STEP) {
      const p = onWall(wall, x, left * (wall.thickness / 2 + 0.05));
      const buried = others.some((o) => {
        const length = wallLength(o);
        const [dx, dy] = [(o.end[0] - o.start[0]) / length, (o.end[1] - o.start[1]) / length];
        const [px, py] = [p[0] - o.start[0], p[1] - o.start[1]];
        const along = px * dx + py * dy;
        return Math.abs(px * dy - py * dx) < o.thickness / 2 && along > -0.01 && along < length + 0.01;
      });
      const room = buried ? undefined : plan.rooms.find((r) => r.roomType !== "BALCONY" && pointInPolygon(p, r.polygon));
      if (open && room === open.room) open.to = x + STEP / 2;
      else {
        open = room ? { wall, left, room, from: x - STEP / 2, to: x + STEP / 2 } : null;
        if (open) faces.push(open);
      }
    }
  }
  return faces.filter((f) => f.to - f.from > 0.05);
}

/** What is left of a stretch once some spans are taken out of it. */
export function without([from, to]: Span, taken: Span[]): Span[] {
  const free: Span[] = [];
  let at = from;
  for (const [a, b] of [...taken].sort((p, q) => p[0] - q[0])) {
    if (a > at) free.push([at, Math.min(a, to)]);
    at = Math.max(at, b);
  }
  if (at < to) free.push([at, to]);
  return free.filter(([a, b]) => b - a > 1e-6);
}

/** Where tall furniture stands against a wall's face. */
const behind = (plan: FloorPlanTemplate, face: Face, kinds: string[], within = 0.5): Span[] =>
  plan.furniture.flatMap((item) => {
    const size = kinds.some((k) => item.assetType.startsWith(k)) && FOOTPRINT[item.assetType];
    const span = size && spanOnWall(item, size.map((n) => n * item.scale), face.wall, face.left, within);
    return span && span[0] < face.to && span[1] > face.from ? [span] : [];
  });

/** Distance from the wall's middle out to `off` meters in front of a face, along the kit's Z. */
const outward = ({ wall, left }: Face, off: number) => -left * (wall.thickness / 2 + off);

/** Tiles over a whole bathroom wall, with glazed fingers behind the vanity. */
function addTiles(kit: Kit, plan: FloorPlanTemplate, face: Face, holes: Opening[]) {
  const material = behind(plan, face, ["vanity"], 0.3).length ? "fingerTile" : "wallTile";
  const z = outward(face, TILE_DEPTH / 2);
  const { height } = face.wall;
  // Runs a little way into the walls at each end, so corners close.
  const ends: Span = [face.from - 0.02, face.to + 0.02];
  for (const span of without(ends, holes.map((o) => [o.offset, o.offset + o.width]))) kit.sheet(material, span, [0, height], z, TILE_DEPTH);
  for (const o of holes) {
    const span: Span = [Math.max(ends[0], o.offset), Math.min(ends[1], o.offset + o.width)];
    if (o.sillHeight > 0) kit.sheet(material, span, [0, o.sillHeight], z, TILE_DEPTH);
    kit.sheet(material, span, [o.sillHeight + o.height, height], z, TILE_DEPTH);
  }
}

/** Panel frames: how wide one may be, the wall left bare round it, and its foot. */
const PANEL = 1.25;
const MARGIN = 0.13;
const FOOT = 0.25;

/** Painted frames that divide a plain wall into tall panels. */
function addPanels(kit: Kit, face: Face, [from, to]: Span) {
  const count = Math.max(1, Math.round((to - from - MARGIN) / PANEL));
  const width = (to - from - MARGIN * (count + 1)) / count;
  if (width < 0.22) return;
  const top = face.wall.height - 0.2;
  for (let i = 0; i < count; i++) {
    const x0 = from + MARGIN + i * (width + MARGIN);
    const x1 = x0 + width;
    addFrame(kit, face, [x0, x1], [FOOT, top]);
    // Shade that the frame throws into the panel, deepest under its head.
    const [w, h, inner] = [width - BEAD * 2, top - FOOT - BEAD * 2, SHADE];
    shadeStrip(kit, face, [(x0 + x1) / 2, top - BEAD - inner / 2], w, inner, 0);
    for (const side of [-1, 1]) shadeStrip(kit, face, [(x0 + x1) / 2 + side * (w / 2 - inner / 4), (FOOT + top) / 2], h, inner / 2, side);
    shadeStrip(kit, face, [(x0 + x1) / 2, FOOT - inner / 3], width, inner / 1.5, 0);
  }
}

const SHADE = 0.09;

/** Soft shade on a wall, darkest at its head. `side` -1 or 1 puts the dark edge at the lower or higher x instead. */
function shadeStrip(kit: Kit, face: Face, [x, y]: [number, number], long: number, wide: number, side: number, off = 0.0015) {
  const turn = face.left > 0 ? Math.PI : 0;
  // The card's own right-hand side points along the wall, or against it on the far face.
  kit.card("shade", long, wide, [x, y, outward(face, off)], [0, turn, side * (face.left > 0 ? 1 : -1) * (Math.PI / 2)]);
}

const BEAD = 0.045;
/** Section through a frame: distance in from its outer edge, and height off the wall. */
const PROFILE: [number, number][] = [[0, 0], [0.002, 0.012], [0.014, 0.015], [0.018, 0.024], [0.028, 0.025], [0.045, 0.003]];

/** Mitred frame of a moulded profile, standing on a wall's face. */
function addFrame(kit: Kit, face: Face, [x0, x1]: Span, [y0, y1]: Span) {
  const position: number[] = [];
  const corner = (k: number, [into, off]: [number, number]): Vec3 => {
    const [cx, cy] = [[x0 + into, y0 + into], [x1 - into, y0 + into], [x1 - into, y1 - into], [x0 + into, y1 - into]][k % 4];
    return [cx, cy, outward(face, off)];
  };
  for (let k = 0; k < 4; k++) {
    for (let j = 0; j < PROFILE.length - 1; j++) {
      const [a, b, c, d] = [corner(k, PROFILE[j]), corner(k + 1, PROFILE[j]), corner(k + 1, PROFILE[j + 1]), corner(k, PROFILE[j + 1])];
      // Faces outwards on either side of the wall.
      const quad = face.left > 0 ? [a, c, b, a, d, c] : [a, b, c, a, c, d];
      position.push(...quad.flat());
    }
  }
  const frame = new BufferGeometry();
  frame.setAttribute("position", new BufferAttribute(new Float32Array(position), 3));
  frame.setAttribute("uv", new BufferAttribute(new Float32Array((position.length / 3) * 2), 2));
  frame.computeVertexNormals();
  kit.add("moulding", frame, [0, 0, 0], {}, false);
}

/** Oak board along the foot of a wall. */
const SKIRTING = 0.1;
const SKIRTING_DEPTH = 0.018;
/** Oak casing round a doorway: how wide it is beyond the opening. */
const CASED = 0.062;

/** Flat plate with two rockers, or a socket. */
function addPlate(kit: Kit, face: Face, x: number, y: number, kind: "switch" | "socket") {
  kit.box("trim", [0.15, 0.086, 0.009], [x, y, outward(face, 0.0045)], { radius: 0.004 });
  if (kind === "switch") {
    for (const side of [-1, 1]) kit.box("trim", [0.062, 0.07, 0.006], [x + side * 0.0335, y, outward(face, 0.0105)], { rot: [0.05, 0, 0] });
    return;
  }
  for (const side of [-1, 1]) {
    kit.rod("ceramic", 0.026, 0.004, [x + side * 0.035, y, outward(face, 0.0095)], { rot: [Math.PI / 2, 0, 0], sides: 24 });
    for (const pin of [-1, 1]) kit.rod("wallCap", 0.003, 0.002, [x + side * 0.035 + pin * 0.01, y, outward(face, 0.012)], { rot: [Math.PI / 2, 0, 0], sides: 8 });
  }
}

/** Distance from a wall to the middle of its curtains, and how deep their folds are. */
const HUNG = 0.11;
const FOLD = 0.036;
/** Width of a heavy curtain drawn back, how far it covers the glass, and the sheer beside it. */
const STACK = 0.42;
const OVERLAP = 0.1;
const SHEER = 0.24;

/** Heavy curtains drawn back at each side of a tall window, with sheers inside them. */
function addCurtains(kit: Kit, face: Face, o: Opening, blocked: Span[]) {
  const height = face.wall.height - 0.05;
  const z = outward(face, HUNG);
  const limits = without([face.from + 0.05, face.to - 0.05], blocked).find(([a, b]) => a < o.offset + o.width / 2 && b > o.offset + o.width / 2);
  if (!limits) return;
  const from = Math.max(limits[0], o.offset + OVERLAP - STACK);
  const to = Math.min(limits[1], o.offset + o.width - OVERLAP + STACK);
  kit.box("bronze", [to - from, 0.022, 0.03], [(from + to) / 2, height + 0.032, z]);
  const heavy = [Math.min(STACK, o.offset + OVERLAP + 0.12 - from), Math.min(STACK, to - (o.offset + o.width - OVERLAP - 0.12))];
  const hang = (material: "drape" | "sheer", x: number, width: number, off: number, pleat?: number) =>
    kit.add(material, curtainGeometry(width, height, FOLD * (material === "drape" ? 1.25 : 0.8), x * 7, pleat), [x, 0.012, outward(face, off)], {}, false);
  hang("drape", from + heavy[0] / 2, heavy[0], HUNG, 0.1);
  hang("drape", to - heavy[1] / 2, heavy[1], HUNG, 0.1);
  // A sliding door stays clear where it stands open, at the end of its opening.
  const sheer = o.width * SHEER;
  hang("sheer", from + heavy[0] + sheer / 2 - 0.02, sheer, HUNG - 0.03);
  if (o.type === "WINDOW") hang("sheer", to - heavy[1] - sheer / 2 + 0.02, sheer, HUNG - 0.03);
}

/** Linen blind drawn up in folds at the head of a window that is too high for curtains. */
function addBlind(kit: Kit, face: Face, o: Opening) {
  const top = Math.min(face.wall.height - 0.03, o.sillHeight + o.height + 0.1);
  const [x, w] = [o.offset + o.width / 2, o.width + 0.12];
  kit.box("bronze", [w, 0.03, 0.05], [x, top - 0.015, outward(face, 0.03)]);
  for (let i = 0; i < 4; i++) {
    const drop = 0.15 + i * 0.05;
    kit.soft("drape", [w, drop, 0.014], [x, top - 0.03 - drop / 2, outward(face, 0.022 + (3 - i) * 0.013)], { radius: 0.006, crown: 0.003, seed: i });
  }
}

const CORNER = 0.24;

/** Everything fixed to the walls of indoor rooms: tiles, panelling, plates and curtains. */
export function addWallDetail(kit: Kit, plan: FloorPlanTemplate, wall: Wall, openings: Opening[]) {
  for (const face of facesOf(plan, wall)) {
    const { from, to, room, left } = face;
    const holes = openings.filter((o) => o.offset < to && o.offset + o.width > from);
    // Dark line under the ceiling, as left by a shadow-gap bead.
    kit.box("slatBacking", [to - from, 0.012, 0.004], [(from + to) / 2, wall.height - 0.008, outward(face, (room.roomType === "BATHROOM" ? TILE_DEPTH : 0) + 0.002)]);
    // Rooms darken gently into their corners and under the ceiling.
    const lift = (room.roomType === "BATHROOM" ? TILE_DEPTH : 0) + 0.001;
    for (const [a, b] of without([from, to], holes.filter((o) => o.sillHeight + o.height > wall.height - CORNER).map((o): Span => [o.offset, o.offset + o.width]))) {
      shadeStrip(kit, face, [(a + b) / 2, wall.height - CORNER / 2], b - a, CORNER, 0, lift);
    }
    for (const side of [-1, 1]) {
      const x = side > 0 ? to - CORNER / 2 : from + CORNER / 2;
      if (to - from > CORNER * 2 && holes.every((o) => Math.abs(o.offset + o.width / 2 - x) > (o.width + CORNER) / 2)) {
        shadeStrip(kit, face, [x, wall.height / 2], wall.height, CORNER, side, lift + 0.0005);
      }
    }
    for (const o of holes) {
      if (o.type === "WINDOW" && o.sillHeight >= 0.3) {
        kit.box("worktop", [o.width + 0.08, 0.025, wall.thickness / 2 + 0.02], [o.offset + o.width / 2, o.sillHeight - 0.012, outward(face, 0.045 - (wall.thickness / 2 + 0.02) / 2)], { radius: 0.004 });
      }
    }
    if (room.roomType === "BATHROOM") {
      addTiles(kit, plan, face, holes);
      continue;
    }
    const doors = holes.filter((o) => o.sillHeight < SKIRTING).map((o): Span => [o.offset - CASED, o.offset + o.width + CASED]);
    for (const [a, b] of without([from, to], doors)) kit.box("oakPanel", [b - a, SKIRTING, SKIRTING_DEPTH], [(a + b) / 2, SKIRTING / 2, outward(face, SKIRTING_DEPTH / 2)]);
    const accents = (wall.accents ?? []).filter((a) => (a.side === "LEFT" ? 1 : -1) === left).map((a): Span => [a.from - 0.02, a.to + 0.02]);
    const tall = behind(plan, face, ["wardrobe", "kitchen-counter"]);
    const curtained = (o: Opening) => o.sillHeight < 0.3 && (o.type === "WINDOW" || o.width >= SLIDING);
    for (const o of holes) {
      if (curtained(o)) addCurtains(kit, face, o, tall);
      else if (o.type === "WINDOW") addBlind(kit, face, o);
    }
    const plates: Span[] = [];
    for (const o of holes) {
      if (o.type !== "DOOR" || o.width >= SLIDING) continue;
      // On the handle side, clear of the open leaf.
      const x = o.offset + o.width + 0.19;
      const shut = [...accents, ...tall, ...holes.filter((h) => h !== o).map((h): Span => [h.offset - 0.08, h.offset + h.width + 0.08])];
      if (x + 0.09 > to || shut.some(([a, b]) => x > a - 0.09 && x < b + 0.09)) continue;
      addPlate(kit, face, x, 1.12, "switch");
      plates.push([o.offset + o.width, x + 0.09]);
    }
    const reach = (o: Opening) => (curtained(o) ? STACK - OVERLAP + 0.02 : 0.08);
    const taken = [...accents, ...tall, ...plates, ...holes.map((o): Span => [o.offset - reach(o), o.offset + o.width + reach(o)])];
    for (const span of without([from, to], taken)) {
      addPanels(kit, face, span);
      if (span[1] - span[0] > 1.6) addPlate(kit, face, span[0] + 0.35, 0.175, "socket");
    }
  }
}
