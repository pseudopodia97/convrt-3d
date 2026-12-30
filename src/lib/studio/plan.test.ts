import { describe, expect, it } from "vitest";
import { buildShell } from "@/lib/interior/shell";
import { isKnownAsset } from "@/lib/interior/furniture";
import { isIndoors } from "@/lib/geometry/homePlacement";
import { pointInPolygon } from "@/lib/geometry/polygon";
import { buildWalkGrid } from "@/lib/geometry/walkGrid";
import { flagshipProject } from "@/lib/seed/flagshipProject";
import type { RoomType, Vec2 } from "@/types/project";
import { autoFurnish } from "./autoFurnish";
import { advice, areaSqFt, BLANK_PLAN, floorHeightFor, planSchema, toDraft, toTemplate, unfinished, type PlanDraft } from "./plan";
import { addRoom, addWall, isTangled, moveAll, moveCorner, moveWall, openingAt, remove, snapPoint, type Drawing } from "./planGeometry";

const [three, four] = flagshipProject.floorPlanTemplates;
const box = (x0: number, y0: number, x1: number, y1: number): Vec2[] => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];

/** A small home drawn with the same steps a person takes in the editor. */
function smallHome(): PlanDraft {
  let d: Drawing = { walls: [], openings: [], rooms: [], furniture: [] };
  for (const [a, b, t] of [
    [[0, 0], [9, 0], 0.2], [[9, 0], [9, 7], 0.2], [[9, 7], [0, 7], 0.2], [[0, 7], [0, 0], 0.2],
    [[5, 0], [5, 7], 0.12], [[5, 3.5], [9, 3.5], 0.12], [[7.2, 0], [7.2, 3.5], 0.12],
  ] as [Vec2, Vec2, number][]) d = addWall(d, a, b, t, 2.7);
  for (const [type, at] of [
    ["LIVING", box(0, 0, 5, 7)], ["BEDROOM", box(5, 3.5, 9, 7)], ["KITCHEN", box(5, 0, 7.2, 3.5)],
    ["BATHROOM", box(7.2, 0, 9, 3.5)], ["BALCONY", box(0, 7, 5, 8.5)],
  ] as [RoomType, Vec2[]][]) d = addRoom(d, at, type).drawing;
  for (const [kind, at] of [
    ["DOOR", [1, 0]], ["DOOR", [2.5, 7]], ["DOOR", [5, 4.2]], ["DOOR", [5, 1.7]], ["DOOR", [8, 3.5]], ["WINDOW", [9, 5.5]],
  ] as ["DOOR" | "WINDOW", Vec2][]) {
    const o = openingAt(d, at, 0.2, kind);
    if (o) d = { ...d, openings: [...d.openings, { id: `${at}`, ...o }] };
  }
  return { ...BLANK_PLAN, ...d };
}

describe("editing a plan", () => {
  it("accepts the demo plans as they are", () => {
    for (const plan of [three, four]) {
      expect(planSchema.parse(toDraft(plan))).toEqual(toDraft(plan));
      expect(unfinished(plan)).toBeNull();
      expect(advice(plan)).toEqual([]);
      expect(areaSqFt(plan.rooms)).toBe(plan.areaSqFt);
    }
    expect(floorHeightFor([three, four])).toBe(3.3);
  });

  it("snaps to corners, lines points up, and straightens nearly level lines", () => {
    expect(snapPoint([4.55, 0.06], three, 0.15).point).toEqual([4.6, 0]);
    expect(snapPoint([4.66, 20.02], three, 0.15)).toEqual({ point: [4.6, 20], x: 4.6, y: null });
    expect(snapPoint([30, 20.3], three, 0.1, [20, 20]).point).toEqual([30, 20]);
    expect(snapPoint([24, 23], three, 0.1, [20, 20], true).point).toEqual([24, 20]);
  });

  it("moves a wall with everything on it, and keeps right angles", () => {
    const moved = moveWall(three, "hall-w", -0.4);
    const wall = (id: string) => moved.walls.find((w) => w.id === id)!;
    expect(wall("hall-w")).toMatchObject({ start: [5, 0], end: [5, 11] });
    expect(wall("guest-s").end).toEqual([5, 3.8]);
    expect(wall("n")).toEqual(three.walls.find((w) => w.id === "n"));
    expect(moved.rooms.find((r) => r.id === "balcony")!.polygon).toEqual(box(5, 11, 10, 12.8));
    // Rooms away from the wall keep their hand-set views.
    expect(moved.rooms.find((r) => r.id === "bedroom-3")).toBe(three.rooms.find((r) => r.id === "bedroom-3"));
  });

  it("keeps doors in place when their wall's start moves", () => {
    const moved = moveWall(three, "w", 1);
    const wall = moved.walls.find((w) => w.id === "n")!;
    const door = moved.openings.find((o) => o.id === "d-entry")!;
    expect(wall.start).toEqual([-1, 0]);
    expect(wall.start[0] + door.offset).toBeCloseTo(4.75);
  });

  it("moves all that meets at a corner", () => {
    const moved = moveCorner(three, [14, 11], [14, 12]);
    expect(moved.walls.find((w) => w.id === "e")!.end).toEqual([14, 12]);
    expect(moved.rooms.find((r) => r.id === "bedroom-3")!.polygon).toContainEqual([14, 12]);
  });

  it("slides the whole plan without changing its shape", () => {
    const back = moveAll(moveAll(three, [2, -1]), [-2, 1]);
    expect(back.walls).toEqual(three.walls);
    expect(back.furniture).toEqual(three.furniture);
  });

  it("places doors clear of each other, and none where they can't fit", () => {
    const beside = openingAt(three, [4.6, 3.1], 0.2, "DOOR")!;
    const taken = three.openings.filter((o) => o.wallId === "hall-w");
    expect(beside.wallId).toBe("hall-w");
    for (const o of taken) expect(beside.offset >= o.offset + o.width || beside.offset + beside.width <= o.offset).toBe(true);
    expect(openingAt(three, [20, 20], 0.2, "DOOR")).toBeNull();
    expect(openingAt(three, [7, 0], 0.2, "DOOR")!.width).toBe(1);
  });

  it("removes a wall's doors with it", () => {
    expect(remove(three, { kind: "wall", id: "n" }).openings.some((o) => o.wallId === "n")).toBe(false);
  });

  it("refuses broken plans", () => {
    const draft = toDraft(three);
    const says = (p: unknown) => planSchema.safeParse(p).error?.issues[0]?.message;
    const reroom = (polygon: Vec2[]) => ({ ...draft, rooms: [{ ...draft.rooms[0], polygon }] });
    expect(isTangled([[0, 0], [4, 4], [4, 0], [0, 4]])).toBe(true);
    expect(isTangled(three.rooms[0].polygon)).toBe(false);
    expect(says(reroom([[0, 0], [4, 4], [6, 0], [0, 4]]))).toMatch(/crosses itself/);
    expect(says({ ...draft, openings: [{ ...draft.openings[0], offset: 13.8 }] })).toMatch(/fit its wall/);
    expect(says({ ...draft, walls: draft.walls.map((w) => ({ ...w, height: 2.2 })) })).toMatch(/at least 2.6 m/);
    expect(planSchema.safeParse({ ...draft, sourceImageUrl: "https://example.com/a.png" }).success).toBe(false);
    expect(planSchema.parse(BLANK_PLAN)).toEqual(BLANK_PLAN);
    expect(unfinished(BLANK_PLAN)).toMatch(/walls/);
  });

  it("points out what is missing", () => {
    const home = toTemplate("x", smallHome());
    expect(advice(home)).toEqual([]);
    expect(advice({ ...home, openings: home.openings.filter((o) => o.width < 2 && o.offset !== home.openings[0].offset) }).join(" ")).toMatch(/front door.*can't be reached/i);
    expect(advice({ ...home, furniture: [{ ...three.furniture[0], position: [30, 0, 30] }] })).toEqual([expect.stringMatching(/outside the rooms/)]);
  });
});

describe.each([
  ["3 BHK", toDraft(three)],
  ["4 BHK", toDraft(four)],
  ["small home", smallHome()],
])("furnishing the %s", (_, draft) => {
  const plan = toTemplate("x", { ...draft, furniture: autoFurnish(draft) });
  const inRoom = (type: RoomType) =>
    plan.rooms.filter((r) => r.roomType === type).map((r) => plan.furniture.filter((f) => pointInPolygon([f.position[0], f.position[2]], r.polygon)).map((f) => f.assetType));

  it("puts the main pieces in each kind of room", () => {
    for (const items of inRoom("BEDROOM")) {
      expect(items.some((t) => t.startsWith("bed-"))).toBe(true);
      expect(items).toContain("wardrobe");
    }
    for (const items of inRoom("BATHROOM")) expect(items).toEqual(expect.arrayContaining(["shower", "toilet", "vanity"]));
    for (const items of inRoom("LIVING")) expect(items).toEqual(expect.arrayContaining(["sofa", "coffee-table", "media-console"]));
    for (const items of inRoom("BALCONY")) expect(items.some((t) => t.startsWith("outdoor-chair"))).toBe(true);
    expect(plan.furniture.filter((f) => f.assetType === "dining-table").length).toBe(1);
    expect(plan.furniture.every((f) => isKnownAsset(f.assetType))).toBe(true);
  });

  it("leaves every room reachable, and passes the checks for saving", () => {
    expect(advice(plan)).toEqual([]);
    expect(planSchema.safeParse(toDraft(plan)).success).toBe(true);
    const grid = buildWalkGrid(plan, plan.openings);
    const bare = buildWalkGrid({ ...plan, furniture: [] }, plan.openings);
    const spot = (r: (typeof plan.rooms)[number]) => grid.nearest([r.cameraPose.position[0], r.cameraPose.position[2]], 3, (p) => grid.roomAt(p) === r)!;
    const from = spot(plan.rooms.find((r) => r.roomType === "LIVING")!);
    for (const r of plan.rooms) {
      // The route only steps through furniture when there is no other way.
      const route = grid.route(from, spot(r))!;
      expect(route.every((p) => grid.free(p) || !bare.free(p)), r.name).toBe(true);
    }
  });
});

it("seats a narrow living room with doors at both ends", () => {
  let d: Drawing = { walls: [], openings: [], rooms: [], furniture: [] };
  for (const [a, b] of [[[0, 0], [4, 0]], [[4, 0], [4, 7.5]], [[4, 7.5], [0, 7.5]], [[0, 7.5], [0, 0]]] as [Vec2, Vec2][]) d = addWall(d, a, b, 0.12, 2.7);
  d = addRoom(d, box(0, 0, 4, 7.5), "LIVING").drawing;
  const door = (wall: number, offset: number, width: number) => ({ id: `${wall}-${offset}`, wallId: d.walls[wall].id, type: "DOOR" as const, offset, width, height: 2.1, sillHeight: 0 });
  d = { ...d, openings: [door(0, 0.75, 1), door(1, 0.8, 0.9), door(1, 5.8, 0.9), door(2, 0.3, 2.4)] };
  expect(autoFurnish(d).map((f) => f.assetType)).toEqual(expect.arrayContaining(["sofa", "media-console"]));
});

it("furnishes one room and leaves the others alone", () => {
  const items = autoFurnish(three, ["guest-bedroom"]);
  const outside = (f: { position: number[] }) => !pointInPolygon([f.position[0], f.position[2]], box(0, 0, 4.6, 3.8));
  expect(items.filter(outside)).toEqual(three.furniture.filter(outside));
  expect(items.some((f) => !outside(f) && f.assetType === "bed-queen")).toBe(true);
});

it("builds in 3D after edits", () => {
  const plan = toTemplate("x", smallHome());
  expect(isIndoors(plan, [2, 2])).toBe(true);
  expect(buildShell(plan, plan.openings).walls.attributes.position.count).toBeGreaterThan(100);
});
