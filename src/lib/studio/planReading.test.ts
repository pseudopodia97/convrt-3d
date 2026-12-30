import { describe, expect, it } from "vitest";
import { wallLength } from "@/lib/geometry/homePlacement";
import { buildShell } from "@/lib/interior/shell";
import { advice, planSchema, toTemplate } from "./plan";
import { parseReply, planFromReading, readingPrompt, readingSchema, type PlanReading } from "./planReading";
import { HOUSE, HOUSE_IMAGE } from "./planReading.fixture";

const read = (r: PlanReading, image = HOUSE_IMAGE) => planFromReading(readingSchema.parse(r), image, 2.7);

/** The same drawing after the image was turned clockwise by a quarter. */
const quarter = (r: PlanReading, height: number): PlanReading => ({
  ...r,
  walls: r.walls.map((w) => ({ ...w, x1: height - w.y1, y1: w.x1, x2: height - w.y2, y2: w.x2 })),
  openings: r.openings.map((o) => ({ ...o, x1: height - o.y1, y1: o.x1, x2: height - o.y2, y2: o.x2 })),
  rooms: r.rooms.map((o) => ({ ...o, acrossM: o.downM, downM: o.acrossM, corners: o.corners.map((c) => ({ x: height - c.y, y: c.x })) })),
});

describe("a plan read from an image", () => {
  const { draft, measured, turn, notes } = read(HOUSE);

  it("takes its scale from the printed sizes", () => {
    expect(measured).toBe(true);
    // The master bedroom is printed as 360 cm across, inside walls 11 pixels thick.
    expect((615 - 392 - 11) / draft.scalePixelsPerMeter).toBeCloseTo(3.6, 0);
    expect(draft.scalePixelsPerMeter).toBeGreaterThan(54);
    expect(draft.scalePixelsPerMeter).toBeLessThan(64);
  });

  it("straightens the walls and closes their corners", () => {
    for (const w of draft.walls) expect(w.start[0] === w.end[0] || w.start[1] === w.end[1]).toBe(true);
    const onWalls = (p: number[]) =>
      draft.walls.some((w) => {
        const [x0, x1] = [w.start[0], w.end[0]].sort((a, b) => a - b);
        const [y0, y1] = [w.start[1], w.end[1]].sort((a, b) => a - b);
        return p[0] >= x0 - 0.01 && p[0] <= x1 + 0.01 && p[1] >= y0 - 0.01 && p[1] <= y1 + 0.01;
      });
    for (const r of draft.rooms.filter((o) => o.roomType !== "BALCONY")) expect(r.polygon.filter((p) => !onWalls(p)), r.name).toEqual([]);
  });

  it("keeps every room, door and window, and furnishes it", () => {
    expect(draft.rooms.map((r) => r.name)).toEqual(expect.arrayContaining(["Master Bedroom", "Toilet", "Toilet 2", "Sit Out", "W/Kitchen"]));
    expect(draft.rooms.length).toBe(HOUSE.rooms.length);
    expect(draft.openings.length).toBe(HOUSE.openings.length);
    expect(draft.furniture.map((f) => f.assetType)).toEqual(expect.arrayContaining(["sofa", "dining-table", "toilet", "vanity", "kitchen-counter-compact"]));
    expect(notes).toEqual([expect.stringMatching(/Staircase/)]);
    expect(turn).toBe(0);
  });

  it("can be saved, built in 3D and walked through", () => {
    expect(planSchema.safeParse(draft).success).toBe(true);
    const plan = toTemplate("x", draft);
    expect(buildShell(plan, plan.openings).walls.attributes.position.count).toBeGreaterThan(100);
    expect(advice(plan).filter((n) => /can't be reached|overlap|no free floor|past the outer/.test(n))).toEqual([
      // The image shows glass, not a door, between the dining area and the courtyard.
      expect.stringMatching(/^Courtyard can't be reached/),
    ]);
  });

  it("turns a sideways plan so its balcony faces out", () => {
    const house = { ...HOUSE, rooms: HOUSE.rooms.filter((r) => r.name !== "COURTYARD") };
    const sideways = read(quarter(house, HOUSE_IMAGE.height), { width: HOUSE_IMAGE.height, height: HOUSE_IMAGE.width });
    expect(sideways.turn).toBe(3);
    expect(sideways.draft.walls.map(wallLength).sort()).toEqual(draft.walls.map(wallLength).sort());
  });

  it("says when the scale is only a guess", () => {
    const bare = read({ ...HOUSE, rooms: HOUSE.rooms.map((r) => ({ ...r, acrossM: null, downM: null })) });
    expect(bare.measured).toBe(false);
    expect(bare.notes[0]).toMatch(/scale is a guess/);
  });

  it("refuses images it can't use", () => {
    expect(() => read({ ...HOUSE, isFloorPlan: false })).toThrow(/doesn't look like a floor plan/);
    expect(() => read({ ...HOUSE, walls: [] })).toThrow(/No walls/);
  });
});

describe("a reply pasted from an AI chat", () => {
  const text = JSON.stringify(HOUSE);

  it("is found inside other text", () => {
    expect(parseReply(`Here is your plan:\n\`\`\`json\n${text.replace(/]}$/, "],}")}\n\`\`\`\nTell me if you need more.`, HOUSE_IMAGE)).toEqual(HOUSE);
  });

  it("is resized when the AI measured on another size", () => {
    const { walls } = parseReply(JSON.stringify({ ...HOUSE, imageWidth: 1456, imageHeight: 1952 }), HOUSE_IMAGE);
    expect(walls[0].x1).toBe(HOUSE.walls[0].x1 / 2);
    expect(walls[0].thickness).toBe(HOUSE.walls[0].thickness / 2);
  });

  it("explains what is wrong with it", () => {
    expect(() => parseReply("I can't see an image.", HOUSE_IMAGE)).toThrow(/no plan/);
    expect(() => parseReply(text.slice(0, 900), HOUSE_IMAGE)).toThrow(/cut short/);
    expect(() => parseReply(JSON.stringify({ ...HOUSE, rooms: undefined }), HOUSE_IMAGE)).toThrow(/rooms/);
    expect(() => parseReply(text, { width: 300, height: 400 })).toThrow(/don't fit your image/);
  });

  it("matches the example in the prompt", () => {
    const prompt = readingPrompt(HOUSE_IMAGE);
    const example = prompt.slice(prompt.indexOf("{\n"), prompt.indexOf("\n}\n") + 2);
    expect(parseReply(example, HOUSE_IMAGE).rooms[0].acrossM).toBe(3.15);
  });
});
