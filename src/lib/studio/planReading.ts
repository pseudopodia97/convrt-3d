import { z } from "zod";
import { SLIDING, wallLength } from "@/lib/geometry/homePlacement";
import { polygonArea } from "@/lib/geometry/polygon";
import type { Vec2 } from "@/types/project";
import { autoFurnish } from "./autoFurnish";
import { BLANK_PLAN, planSchema, unfinished, type PlanDraft } from "./plan";
import { addRoom, addWall, alongWall, fitOnWall, GRID, isTangled, newId, OPENINGS, tidy, type Drawing } from "./planGeometry";

const px = z.number();
const segment = { x1: px, y1: px, x2: px, y2: px };
const meters = z.number().nullish().transform((n) => n ?? null);

/** What an AI reports about a floor plan image. Everything is in pixels of that image. */
export const readingSchema = z.object({
  isFloorPlan: z.boolean().default(true),
  name: z.string().default(""),
  bedrooms: z.number().default(0),
  walls: z.array(z.object({ ...segment, thickness: z.number().positive().default(10) })).max(200),
  openings: z.array(z.object({ ...segment, kind: z.enum(["DOOR", "WINDOW"]), isMainEntrance: z.boolean().default(false) })).max(200),
  rooms: z
    .array(
      z.object({
        name: z.string().default(""),
        type: z.enum(["LIVING", "BEDROOM", "KITCHEN", "DINING", "BATHROOM", "BALCONY"]),
        corners: z.array(z.object({ x: px, y: px })).max(60),
        /** Printed size from left to right, and from top to bottom. */
        acrossM: meters,
        downM: meters,
      }),
    )
    .max(40),
  /** From the leftmost to the rightmost wall, for plans without printed sizes. */
  guessedWidthM: z.number().positive().default(12),
  leftOut: z.array(z.string()).default([]),
});
export type PlanReading = z.infer<typeof readingSchema>;

interface Size {
  width: number;
  height: number;
}

/** The message to paste into an AI chat together with the image. */
export const readingPrompt = ({ width, height }: Size) => `Read the attached floor plan so it can be rebuilt as a 3D home. Reply with one JSON object in a code block, and nothing else.

The image is ${width} pixels wide and ${height} pixels high. Give every position in those pixels, measured from the top left corner of the whole image. Look closely: positions should be within a few pixels. If you measure on another size, put that size in imageWidth and imageHeight.

Use exactly this format:
{
  "imageWidth": ${width},
  "imageHeight": ${height},
  "isFloorPlan": true,
  "name": "short name for the plan",
  "bedrooms": 2,
  "walls": [{ "x1": 100, "y1": 80, "x2": 420, "y2": 80, "thickness": 10 }],
  "openings": [{ "kind": "DOOR", "x1": 170, "y1": 80, "x2": 220, "y2": 80, "isMainEntrance": false }],
  "rooms": [{ "name": "Kitchen", "type": "KITCHEN", "corners": [{ "x": 100, "y": 80 }, { "x": 420, "y": 80 }, { "x": 420, "y": 300 }, { "x": 100, "y": 300 }], "acrossM": 3.15, "downM": 3.2 }],
  "guessedWidthM": 11,
  "leftOut": ["Staircase"]
}

Walls
- Give each straight wall as one line along the middle of its thickness, with that thickness.
- Carry the line straight on through every door, window and doorway in it. Those are listed separately.
- Where walls meet, end both lines at the same point. The outer walls must close all the way round the home.
- Where there is a bay window, follow the main line of the wall. Leave out furniture, counters, steps, railings, plants, shadows, dimension lines and decorative panels.

Openings
- "kind" is DOOR or WINDOW. Give each one as a line along its wall, as long as the opening.
- A sliding or folding glass door is a DOOR. An open passage in the line of a wall is a DOOR too.
- Mark only the home's front door with "isMainEntrance": true.

Rooms
- "type" is LIVING, BEDROOM, KITCHEN, DINING, BATHROOM or BALCONY.
- Outline each room with its corners in order, along the middle of the walls round it. Neighbouring rooms share the same corners.
- Rooms must not overlap, and together they should cover all of the floor inside the outer walls.
- Where two rooms are open to each other with no wall, split them where the use changes.
- Hallways, passages, entrances and the floor under a staircase belong to the room they open into, usually the living room.
- A dressing area belongs to its bedroom. A utility room or second kitchen is a KITCHEN.
- Balconies, terraces, porches, sit-outs and open courtyards are BALCONY. They lie outside the walls of the home.
- Use the names printed on the plan, written out in full.
- "acrossM" and "downM" are the room's printed size in meters, left to right and top to bottom, sorted by the shape you see. 360 x 379 is in centimeters, and 12'0" x 10'6" is in feet and inches. Use null if nothing is printed, or if the size covers only part of your outline.

"guessedWidthM" is your estimate of the real distance in meters from the leftmost to the rightmost wall. List in "leftOut" anything a visitor would miss that this format can't hold, such as a staircase.`;

/** Reads an AI's reply, whatever it wrote round the JSON. Throws, with a reason to show, when it can't be used. */
export function parseReply(reply: string, image: Size): PlanReading {
  const [from, to] = [reply.indexOf("{"), reply.lastIndexOf("}")];
  if (from < 0) throw new Error("There is no plan in this reply. Copy the AI's whole answer, from the first { to the last }.");
  let data: unknown;
  try {
    // Some chats curl the quotes or leave a comma after the last item.
    data = JSON.parse(reply.slice(from, to + 1).replace(/[\u201c\u201d]/g, '"').replace(/,(\s*[}\]])/g, "$1"));
  } catch {
    throw new Error("The reply is cut short or isn't complete. Copy the whole answer, or ask the AI to send the full JSON again.");
  }
  const parsed = readingSchema.safeParse(data);
  if (!parsed.success) {
    const [issue] = parsed.error.issues;
    throw new Error(`The reply isn't in the right format (${issue.path.join(".") || "whole reply"}). Ask the AI to use exactly the format in the prompt.`);
  }
  const used = z.object({ imageWidth: z.number().positive(), imageHeight: z.number().positive() }).safeParse(data).data;
  const [kx, ky] = [image.width / (used?.imageWidth ?? image.width), image.height / (used?.imageHeight ?? image.height)];
  const fit = <T extends { x1: number; y1: number; x2: number; y2: number }>(s: T): T => ({ ...s, x1: s.x1 * kx, y1: s.y1 * ky, x2: s.x2 * kx, y2: s.y2 * ky });
  const r = parsed.data;
  const walls = r.walls.map((w) => ({ ...fit(w), thickness: (w.thickness * (kx + ky)) / 2 }));
  const outside = (n: number, size: number) => n < -0.05 * size || n > 1.05 * size;
  if (walls.some((w) => [w.x1, w.x2].some((n) => outside(n, image.width)) || [w.y1, w.y2].some((n) => outside(n, image.height)))) {
    throw new Error("The positions in this reply don't fit your image. Check that you gave the AI the same image, then ask it again.");
  }
  return { ...r, walls, openings: r.openings.map(fit), rooms: r.rooms.map((o) => ({ ...o, corners: o.corners.map((c) => ({ x: c.x * kx, y: c.y * ky })) })) };
}

export interface ReadPlan {
  draft: PlanDraft;
  /** Clockwise quarter turns that put the drawing the way a tower needs it. The image must be turned too. */
  turn: number;
  /** Whether the scale comes from sizes printed on the image. */
  measured: boolean;
  /** What to check, in plain words. */
  notes: string[];
}

/** Wall lines this close are one line, in meters. */
const SAME_LINE = 0.18;
/** How far a room corner is pulled to a wall line. */
const TO_WALL = 0.35;
/** Slope below which a wall counts as level or upright. */
const NEARLY = 0.14;

const median = (list: number[]) => [...list].sort((a, b) => a - b)[Math.floor(list.length / 2)];
const toGrid = (n: number) => tidy(Math.round(n / GRID) * GRID);
const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n));

/** Pixels per meter, from the sizes printed in the rooms. Null when too few of them agree. */
function printedScale({ rooms, walls }: PlanReading) {
  const wall = walls.length ? median(walls.map((w) => w.thickness)) : 0;
  const scales = rooms.flatMap(({ corners, acrossM, downM }) => {
    if (corners.length < 3) return [];
    // Outlines run along the middle of the walls, and sizes are measured between them.
    const span = (list: number[]) => Math.max(...list) - Math.min(...list) - wall;
    return [[span(corners.map((c) => c.x)), acrossM], [span(corners.map((c) => c.y)), downM]].flatMap(([size, meters]) =>
      size && meters && size > 0 && meters > 0.5 ? [size / meters] : [],
    );
  });
  if (!scales.length) return null;
  const scale = median(scales);
  return scales.filter((s) => Math.abs(s / scale - 1) < 0.15).length >= Math.max(1, scales.length / 2) ? scale : null;
}

/** Gathers nearly equal positions into lines, and pulls others to the nearest one. */
function lines(positions: number[]) {
  const groups: number[][] = [];
  for (const p of [...positions].sort((a, b) => a - b)) {
    const last = groups.at(-1);
    if (last && p - last[0] < SAME_LINE) last.push(p);
    else groups.push([p]);
  }
  const found = groups.map((g) => toGrid(g.reduce((a, b) => a + b, 0) / g.length));
  return (p: number, reach: number) => {
    const near = found.reduce((a, b) => (Math.abs(b - p) < Math.abs(a - p) ? b : a), Infinity);
    if (Math.abs(near - p) <= reach) return near;
    found.push(toGrid(p));
    return toGrid(p);
  };
}

/** Joins walls that lie along the same line and touch, so doors have one whole wall to sit in. */
function joinWalls(walls: { start: Vec2; end: Vec2; thickness: number }[]) {
  const joined: typeof walls = [];
  for (const axis of [0, 1] as const) {
    const other = axis === 0 ? 1 : 0;
    const mine = walls
      .filter((w) => w.start[other] === w.end[other] && w.start[axis] !== w.end[axis])
      .map((w) => (w.start[axis] < w.end[axis] ? w : { ...w, start: w.end, end: w.start }))
      .sort((a, b) => a.start[other] - b.start[other] || a.start[axis] - b.start[axis]);
    for (const w of mine) {
      const last = joined.at(-1);
      if (last && last.start[other] === last.end[other] && last.start[other] === w.start[other] && w.start[axis] <= last.end[axis] + 0.02) {
        if (w.end[axis] > last.end[axis]) last.end = w.end;
        last.thickness = Math.max(last.thickness, w.thickness);
      } else joined.push({ ...w });
    }
  }
  return [...joined, ...walls.filter((w) => w.start[0] !== w.end[0] && w.start[1] !== w.end[1])];
}

/** Quarter turns that put a balcony on the outer side and then the front door by the lifts, turning as little as possible. */
function bestTurn(r: PlanReading) {
  const ends = r.walls.flatMap((w) => [[w.x1, w.y1], [w.x2, w.y2]]);
  const [left, right] = [Math.min(...ends.map((p) => p[0])), Math.max(...ends.map((p) => p[0]))];
  const [top, bottom] = [Math.min(...ends.map((p) => p[1])), Math.max(...ends.map((p) => p[1]))];
  const near = 0.06 * Math.max(right - left, bottom - top);
  /** Which outer sides a shape reaches, clockwise from the top. */
  const sides = (points: number[][]) => [
    points.some((p) => p[1] < top + near),
    points.some((p) => p[0] > right - near),
    points.some((p) => p[1] > bottom - near),
    points.some((p) => p[0] < left + near),
  ];
  const balconies = r.rooms.filter((b) => b.type === "BALCONY").map((b) => sides(b.corners.map((c) => [c.x, c.y])));
  const doors = r.openings.filter((o) => o.isMainEntrance).map((o) => sides([[(o.x1 + o.x2) / 2, (o.y1 + o.y2) / 2]]));
  const value = (turn: number) => {
    // After turning clockwise, the side now at the top was `turn` places anticlockwise of it.
    const from = (side: number) => (side - turn + 4) % 4;
    return (balconies.some((s) => s[from(2)]) ? 2 : 0) + (doors.some((s) => s[from(0)]) ? 1 : 0);
  };
  return [0, 2, 1, 3].reduce((a, b) => (value(b) > value(a) ? b : a));
}

/** The reading with the image turned clockwise by quarter turns. */
function turned(r: PlanReading, turn: number, image: Size): PlanReading {
  if (!turn) return r;
  const move = (x: number, y: number) => (turn === 1 ? [image.height - y, x] : turn === 2 ? [image.width - x, image.height - y] : [y, image.width - x]);
  const segmentOf = <T extends { x1: number; y1: number; x2: number; y2: number }>(s: T): T => {
    const [[x1, y1], [x2, y2]] = [move(s.x1, s.y1), move(s.x2, s.y2)];
    return { ...s, x1, y1, x2, y2 };
  };
  return {
    ...r,
    walls: r.walls.map(segmentOf),
    openings: r.openings.map(segmentOf),
    rooms: r.rooms.map((room) => ({
      ...room,
      ...(turn !== 2 && { acrossM: room.downM, downM: room.acrossM }),
      corners: room.corners.map((c) => {
        const [x, y] = move(c.x, c.y);
        return { x, y };
      }),
    })),
  };
}

const titled = (name: string) =>
  name.trim().replace(/\s+/g, " ").toLowerCase().replace(/(^|[\s/&(-])\p{L}/gu, (m) => m.toUpperCase()).slice(0, 50);

const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** Turns what the AI saw into a furnished plan with straight walls. Throws, with a reason to show, when too little was found. */
export function planFromReading(seen: PlanReading, image: Size, height: number): ReadPlan {
  if (!seen.isFloorPlan) throw new Error("This doesn't look like a floor plan. Use an image that shows the home from straight above.");
  if (seen.walls.length < 3 || !seen.rooms.length) throw new Error("No walls or rooms were found. Try a sharper image, or draw the plan by hand.");
  const turn = bestTurn(seen);
  const r = turned(seen, turn, image);
  const notes: string[] = [];

  const printed = printedScale(r);
  const across = seen.walls.flatMap((w) => [w.x1, w.x2]);
  const scale = Math.round((printed ?? (Math.max(...across) - Math.min(...across)) / clamp(seen.guessedWidthM, 3, 40)) * 100) / 100;
  if (!printed) notes.push("No room sizes could be read from the image, so the scale is a guess. Use Set scale to correct the image, then check the walls.");

  const straight = r.walls.map((w) => {
    const [x1, y1, x2, y2] = [w.x1, w.y1, w.x2, w.y2].map((n) => n / scale);
    const [dx, dy] = [Math.abs(x2 - x1), Math.abs(y2 - y1)];
    const [x, y] = [(x1 + x2) / 2, (y1 + y2) / 2];
    const thickness = clamp(Math.round((w.thickness / scale) * 100) / 100, 0.1, 0.3);
    if (dy < dx * NEARLY) return { start: [x1, y] as Vec2, end: [x2, y] as Vec2, thickness, upright: false, level: true };
    if (dx < dy * NEARLY) return { start: [x, y1] as Vec2, end: [x, y2] as Vec2, thickness, upright: true, level: false };
    return { start: [x1, y1] as Vec2, end: [x2, y2] as Vec2, thickness, upright: false, level: false };
  });
  // The lines walls run along come first. Wall ends and room corners are then pulled to them.
  const toX = lines(straight.filter((w) => w.upright).map((w) => w.start[0]));
  const toY = lines(straight.filter((w) => w.level).map((w) => w.start[1]));
  const place = ([x, y]: Vec2, reach: number): Vec2 => [toX(x, reach), toY(y, reach)];

  let d: Drawing = { walls: [], openings: [], rooms: [], furniture: [] };
  for (const w of joinWalls(straight.map((s) => ({ start: place(s.start, TO_WALL), end: place(s.end, TO_WALL), thickness: s.thickness })))) {
    d = addWall(d, w.start, w.end, w.thickness, height);
  }

  const lost: string[] = [];
  for (const room of r.rooms) {
    const polygon = room.corners.map((c) => place([c.x / scale, c.y / scale], TO_WALL));
    const name = titled(room.name);
    if (polygon.length < 3 || isTangled(polygon) || polygonArea(polygon) < 0.5) {
      lost.push(name || "A room");
      continue;
    }
    const { drawing, id } = addRoom(d, polygon, room.type);
    let own = name;
    for (let n = 2; d.rooms.some((o) => o.name === own); n++) own = `${name} ${n}`;
    d = { ...drawing, rooms: drawing.rooms.map((o) => (o.id === id && own ? { ...o, name: own } : o)) };
  }
  if (lost.length) notes.push(`${lost.join(", ")} couldn't be outlined. Use the Room tool to add ${lost.length === 1 ? "it" : "them"}.`);

  let missed = 0;
  for (const o of r.openings) {
    const [a, b] = [[o.x1 / scale, o.y1 / scale], [o.x2 / scale, o.y2 / scale]] as [Vec2, Vec2];
    const size = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const middle: Vec2 = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    const best = d.walls
      .map((wall) => {
        const { along, aside, length } = alongWall(wall, middle);
        const lean = Math.abs((b[0] - a[0]) * (wall.end[1] - wall.start[1]) - (b[1] - a[1]) * (wall.end[0] - wall.start[0])) / (size * wallLength(wall) || 1);
        return { wall, along, far: aside + Math.max(0, -along, along - length), lean };
      })
      .filter((w) => w.far < 0.5 && w.lean < 0.5)
      .sort((p, q) => p.far - q.far)[0];
    const isWindow = o.kind === "WINDOW";
    const wide = !isWindow && size >= SLIDING;
    const kind = OPENINGS[isWindow ? "WINDOW" : wide ? "BALCONY" : o.isMainEntrance ? "FRONT" : "DOOR"];
    const wanted = toGrid(isWindow ? clamp(size, 0.5, 5) : wide ? clamp(size, SLIDING, 5) : clamp(size, 0.7, 1.3));
    const fits = best && [wanted, wanted * 0.85, 0.7, 0.6].flatMap((width) => {
      const offset = width > wanted ? null : fitOnWall(d, best.wall, tidy(width), best.along);
      return offset === null ? [] : [{ width: tidy(width), offset }];
    })[0];
    if (!best || !fits) {
      missed++;
      continue;
    }
    // Small windows sit high, as in a bathroom.
    const small = isWindow && fits.width < 1 && { sillHeight: 1.2, height: 1.1 };
    d = { ...d, openings: [...d.openings, { id: newId(isWindow ? "window" : "door"), wallId: best.wall.id, ...kind, ...small, ...fits }] };
  }
  if (missed) notes.push(`${count(missed, "door or window", "doors or windows")} didn't fit a wall and ${missed === 1 ? "was" : "were"} left out.`);
  const leftOut = seen.leftOut.map((s) => s.trim()).filter(Boolean).slice(0, 6);
  if (leftOut.length) notes.push(`Not included: ${leftOut.join(", ").slice(0, 200)}.`);
  if (turn) notes.push("The plan was turned round, so the front door faces the lifts and the balcony faces out.");

  const missing = unfinished(d);
  if (missing) throw new Error("Not enough of the plan could be read. Try a sharper image, or draw the plan by hand.");
  const name = titled(seen.name);
  const draft = {
    ...BLANK_PLAN,
    ...d,
    name: name.length > 1 ? name : BLANK_PLAN.name,
    bhkLabel: `${clamp(Math.round(seen.bedrooms) || d.rooms.filter((o) => o.roomType === "BEDROOM").length, 1, 20)} BHK`,
    scalePixelsPerMeter: scale,
    furniture: autoFurnish(d),
  };
  const checked = planSchema.safeParse(draft);
  if (!checked.success) throw new Error(`The plan couldn't be used: ${checked.error.issues[0].message}. Try a sharper image.`);
  return { draft: checked.data, turn, measured: printed !== null, notes };
}

