import { z } from "zod";
import { SLIDING, wallLength } from "@/lib/geometry/homePlacement";
import { polygonArea, pointInPolygon, SQFT_PER_SQM } from "@/lib/geometry/polygon";
import { buildWalkGrid } from "@/lib/geometry/walkGrid";
import { templateSchema, wallSchema } from "@/lib/schema/project";
import type { FloorPlanTemplate, RoomDefinition, Vec2 } from "@/types/project";
import { alongWall, isTangled, MIN_WALL } from "./planGeometry";

/** Ceiling recess, slab and finishes above a room. Any less and the slab shows through. */
const ABOVE_ROOM = 0.6;
/** Rooms can't be lower, or full-height windows on glass towers would reach the ceiling. */
export const ROOM_HEIGHT = { min: 2.6, max: 3.6, usual: 2.7 };
/** Lowest wall round a roof terrace, which has no rooms to stand up in. */
export const PARAPET = 0.9;
/** Longest side of a home, in meters. */
const MAX_SIDE = 40;

/** Where uploaded floor plan images are served from. The name is a hash of the image. */
export const IMAGE_PATH = "/api/studio/plan-images/";

const inReach = (n: number) => Math.abs(n) <= 200;
const point = z.tuple([z.number().refine(inReach), z.number().refine(inReach)]);
const shortId = z.string().min(1).max(60);

/** What the floor plan editor saves. */
export const planSchema = templateSchema
  .pick({ openings: true, furniture: true, rooms: true })
  .extend({
    name: z.string().trim().min(2, "Enter a name for the plan").max(60, "Use a shorter plan name"),
    bhkLabel: z.string().trim().min(1, "Enter a size, such as 3 BHK").max(20, "Use a shorter size, such as 3 BHK"),
    scalePixelsPerMeter: z.number().min(1, "The image scale is too small. Set it again.").max(5000, "The image scale is too large. Set it again."),
    sourceImageUrl: z.string().regex(/^\/api\/studio\/plan-images\/[0-9a-f]{64}$/).optional(),
    walls: z
      .array(
        wallSchema.extend({
          id: shortId,
          start: point,
          end: point,
          height: z
            .number()
            .min(PARAPET, `Walls must be at least ${PARAPET} m high`)
            .max(ROOM_HEIGHT.max, `Rooms can be up to ${ROOM_HEIGHT.max} m high`),
          thickness: z.number().min(0.05, "Walls must be at least 5 cm thick").max(0.6, "Walls can be up to 60 cm thick"),
        }),
      )
      .max(200, "A plan can have up to 200 walls"),
  })
  .superRefine((p, ctx) => {
    const fail = (message: string) => ctx.addIssue({ code: "custom", message });
    if (p.openings.length > 200) fail("A plan can have up to 200 doors and windows");
    if (p.rooms.length > 40) fail("A plan can have up to 40 rooms");
    if (p.furniture.length > 400) fail("A plan can have up to 400 pieces of furniture");
    if (p.furniture.some((f) => f.assetType.length > 40 || f.position.some((n) => !inReach(n)))) fail("Some furniture is out of place. Furnish the plan again.");
    if (p.walls.some((w) => wallLength(w) < MIN_WALL - 0.001)) fail("One of the walls is too short");
    for (const room of p.rooms) {
      if (!room.name.trim() || room.name.length > 60) fail("Give every room a name of up to 60 letters");
      if (room.polygon.length > 60 || !room.polygon.flat().every(inReach)) fail(`The outline of ${room.name} is too large`);
      if (isTangled(room.polygon)) fail(`The outline of ${room.name} crosses itself`);
      else if (polygonArea(room.polygon) < 0.5) fail(`${room.name} is too small`);
    }
    if (p.rooms.some((r) => r.roomType !== "BALCONY") && p.walls.some((w) => w.height < ROOM_HEIGHT.min)) fail(`Rooms must be at least ${ROOM_HEIGHT.min} m high`);
    for (const o of p.openings) {
      const wall = p.walls.find((w) => w.id === o.wallId);
      if (!wall || o.offset + o.width > wallLength(wall) + 0.01) fail("A door or window doesn't fit its wall");
      else if (o.sillHeight + o.height > wall.height - 0.02) fail("A door or window is taller than its wall");
    }
  });
export type PlanDraft = z.infer<typeof planSchema>;

export const withoutPictures = (rooms: RoomDefinition[]) =>
  rooms.map((r) => (r.thumbnailDataUrl === undefined ? r : { ...r, thumbnailDataUrl: undefined }));

export const toDraft = (t: FloorPlanTemplate): PlanDraft => ({
  name: t.name,
  bhkLabel: t.bhkLabel,
  scalePixelsPerMeter: t.scalePixelsPerMeter,
  ...(t.sourceImageUrl && { sourceImageUrl: t.sourceImageUrl }),
  walls: t.walls,
  openings: t.openings,
  // Pictures are taken by the Publish tab, and would only be out of date after an edit.
  rooms: withoutPictures(t.rooms),
  furniture: t.furniture,
});

export const BLANK_PLAN: PlanDraft = {
  name: "New floor plan",
  bhkLabel: "2 BHK",
  scalePixelsPerMeter: 60,
  walls: [],
  openings: [],
  rooms: [],
  furniture: [],
};

export const areaSqFt = (rooms: Pick<FloorPlanTemplate["rooms"][number], "polygon">[]) =>
  Math.round(rooms.reduce((sum, r) => sum + polygonArea(r.polygon), 0) * SQFT_PER_SQM);

/** A plan as the viewer takes it. */
export const toTemplate = (id: string, draft: PlanDraft): FloorPlanTemplate => ({ id, areaSqFt: areaSqFt(draft.rooms), ...draft });

export const roomHeight = (p: Pick<PlanDraft, "walls">) => (p.walls.length ? Math.max(...p.walls.map((w) => w.height)) : ROOM_HEIGHT.usual);

/** Lowest floor height that fits a plan's rooms. */
export const floorHeightFor = (plans: Pick<PlanDraft, "walls">[]) =>
  Math.round((Math.max(ROOM_HEIGHT.min, ...plans.filter((p) => p.walls.length).map(roomHeight)) + ABOVE_ROOM) * 100) / 100;

/** The usual room height, or less where a tower's floors are low. */
export const roomHeightFor = (floorHeightM: number) =>
  Math.round(Math.max(ROOM_HEIGHT.min, Math.min(ROOM_HEIGHT.usual, floorHeightM - ABOVE_ROOM)) * 100) / 100;

function extent(p: Pick<PlanDraft, "walls">) {
  const xs = p.walls.flatMap((w) => [w.start[0], w.end[0]]);
  const ys = p.walls.flatMap((w) => [w.start[1], w.end[1]]);
  return { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) };
}

/** Why a plan can't be used for homes yet, or null when it can. */
export function unfinished(p: Pick<PlanDraft, "walls" | "rooms">): string | null {
  if (p.walls.length < 3) return "Draw the walls first";
  if (!p.rooms.some((r) => r.roomType !== "BALCONY")) return "Outline at least one indoor room";
  const { x0, x1, y0, y1 } = extent(p);
  if (x1 - x0 < 3 || y1 - y0 < 3) return "A home must be at least 3 m on each side";
  if (x1 - x0 > MAX_SIDE || y1 - y0 > MAX_SIDE) return `A home can be up to ${MAX_SIDE} m on each side. Check the image scale.`;
  return null;
}

/** The same for a level of a villa, which may be all outdoors, such as a roof terrace. */
export const unfinishedLevel = (p: Pick<PlanDraft, "walls" | "rooms">) =>
  p.walls.length < 3 ? "Draw the walls first" : p.rooms.length === 0 ? "Outline at least one room" : null;

/** Things that will look or work badly in the viewer, though the plan can be saved. */
export function advice(t: FloorPlanTemplate): string[] {
  if (unfinished(t)) return [];
  const notes: string[] = [];
  const { x0, x1, y0, y1 } = extent(t);
  const doors = t.openings.flatMap((o) => {
    const wall = t.walls.find((w) => w.id === o.wallId);
    return o.type === "DOOR" && wall ? [{ o, wall }] : [];
  });
  if (!doors.some(({ wall }) => Math.max(wall.start[1], wall.end[1]) - y0 < 0.02)) {
    notes.push("Add a front door on the top wall, which faces the lifts.");
  }
  const balconies = t.rooms.filter((r) => r.roomType === "BALCONY");
  if (!balconies.length) notes.push("Without a balcony, visitors cut straight to the inside instead of flying in.");
  for (const b of balconies) {
    const reached = doors.some(({ o, wall }) => {
      if (o.width < SLIDING) return false;
      const k = (o.offset + o.width / 2) / wallLength(wall);
      const at: Vec2 = [wall.start[0] + (wall.end[0] - wall.start[0]) * k, wall.start[1] + (wall.end[1] - wall.start[1]) * k];
      return b.polygon.some((a, i) => {
        const { along, aside, length } = alongWall({ start: a, end: b.polygon[(i + 1) % b.polygon.length] }, at);
        return aside < 0.05 && along > 0 && along < length;
      });
    });
    if (!reached) notes.push(`Give ${b.name} a door at least ${SLIDING} m wide, so visitors can fly in through it.`);
    if (Math.max(...b.polygon.map((p) => p[1])) < y1 - 0.02) notes.push(`${b.name} should be on the bottom side, which faces out of the tower.`);
  }
  for (const r of t.rooms) {
    if (r.roomType !== "BALCONY" && r.polygon.some(([x, y]) => x < x0 - 0.05 || x > x1 + 0.05 || y < y0 - 0.05 || y > y1 + 0.05)) {
      notes.push(`${r.name} reaches past the outer walls.`);
    }
    const over = t.rooms.find((o) => o !== r && pointInPolygon([r.hotspotPosition[0], r.hotspotPosition[2]], o.polygon));
    if (over) notes.push(`${r.name} and ${over.name} overlap.`);
  }
  if (t.furniture.some((f) => !t.rooms.some((r) => pointInPolygon([f.position[0], f.position[2]], r.polygon)))) {
    notes.push("Some furniture stands outside the rooms. Move it, or furnish the plan again.");
  }
  const grid = buildWalkGrid(t, t.openings);
  const start = t.rooms.find((r) => r.roomType === "LIVING") ?? t.rooms.find((r) => r.roomType !== "BALCONY")!;
  const spot = (r: typeof start) => grid.nearest([r.hotspotPosition[0], r.hotspotPosition[2]], 4, (p) => grid.roomAt(p) === r);
  const from = spot(start);
  for (const r of t.rooms) {
    if (r === start) continue;
    const to = spot(r);
    if (!to) notes.push(`There is no free floor to stand on in ${r.name}.`);
    else if (from && !grid.route(from, to)) notes.push(`${r.name} can't be reached from ${start.name}. Add a door.`);
  }
  if (!from) notes.push(`There is no free floor to stand on in ${start.name}.`);
  return notes;
}
