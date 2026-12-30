import earcut from "earcut";
import { BufferAttribute, BufferGeometry } from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { Brush, Evaluator, SUBTRACTION } from "three-bvh-csg";
import { metricBox } from "@/lib/geometry/metricGeometry";
import { isIndoors, onWall, wallLength } from "@/lib/geometry/homePlacement";
import { pointInPolygon } from "@/lib/geometry/polygon";
import type { FloorPlanTemplate, Opening, Vec2, Wall } from "@/types/project";
import { Kit } from "./kit";

const CAP = 0.03;
const SKIRTING = 0.1;
const FRAME = 0.05;
/** Doorways at least this wide get sliding glass instead of a swinging leaf. */
const SLIDING = 1.6;

/** Rotation about Y that turns +X to run along the wall. The wall's left side is then -Z. */
const wallAngle = (w: Wall) => Math.atan2(-(w.end[1] - w.start[1]), w.end[0] - w.start[0]);

/** Flat floor facing up, with UVs in meters. */
export function floorGeometry(polygon: Vec2[]) {
  const flat = polygon.flat();
  const index = earcut(flat);
  for (let i = 0; i < index.length; i += 3) {
    const [a, b, c] = [index[i], index[i + 1], index[i + 2]].map((k) => polygon[k]);
    // Plan y points towards the viewer from above, so an upward face runs the other way round.
    const turn = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
    if (turn > 0) [index[i + 1], index[i + 2]] = [index[i + 2], index[i + 1]];
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(new Float32Array(polygon.flatMap(([x, y]) => [x, 0, y])), 3));
  geometry.setAttribute("normal", new BufferAttribute(new Float32Array(polygon.flatMap(() => [0, 1, 0])), 3));
  geometry.setAttribute("uv", new BufferAttribute(new Float32Array(flat), 2));
  geometry.setIndex(index);
  return geometry;
}

/** How far a wall runs past each end, so corners and junctions close without a notch. */
function overrun(w: Wall, walls: Wall[]) {
  const joins = ([x, y]: Vec2) =>
    walls.some((o) => {
      if (o.id === w.id) return false;
      const length = wallLength(o);
      const [dx, dy] = [(o.end[0] - o.start[0]) / length, (o.end[1] - o.start[1]) / length];
      const [px, py] = [x - o.start[0], y - o.start[1]];
      const along = px * dx + py * dy;
      return Math.abs(px * dy - py * dx) < 0.02 && along > -0.02 && along < length + 0.02;
    });
  return [w.start, w.end].map((p) => (joins(p) ? w.thickness / 2 : 0));
}

/** One wall standing on the floor, with its doors and windows cut out. */
export function wallGeometry(w: Wall, openings: Opening[], walls: Wall[] = []) {
  const [before, after] = overrun(w, walls);
  const length = wallLength(w) + before + after;
  const middle = (wallLength(w) + after - before) / 2;
  const evaluator = new Evaluator();
  evaluator.useGroups = false;
  evaluator.attributes = ["position", "normal", "uv"];
  let solid = new Brush(metricBox(length, w.height, w.thickness));
  solid.position.set(middle, w.height / 2, 0);
  solid.updateMatrixWorld();
  for (const o of openings) {
    // Doors reach below the floor, so no sliver of wall is left under them.
    const below = o.sillHeight > 0 ? 0 : 0.1;
    const hole = new Brush(metricBox(o.width, o.height + below, w.thickness + 0.2));
    hole.position.set(o.offset + o.width / 2, o.sillHeight + (o.height - below) / 2, 0);
    hole.updateMatrixWorld();
    solid = evaluator.evaluate(solid, hole, SUBTRACTION);
    solid.updateMatrixWorld();
  }
  const geometry = solid.geometry.clone().applyMatrix4(solid.matrixWorld);
  geometry.clearGroups();
  geometry.rotateY(wallAngle(w)).translate(w.start[0], 0, w.start[1]);
  return geometry.index ? geometry.toNonIndexed() : geometry;
}

function addFrame(kit: Kit, w: number, h: number, x: number, sill: number, depth: number, panes: number) {
  const y = sill + h / 2;
  for (const side of [-1, 1]) kit.box("bronze", [w, FRAME, depth], [x, y + (side * (h - FRAME)) / 2, 0]);
  for (let i = 0; i <= panes; i++) {
    kit.box("bronze", [FRAME, h, depth], [x + (i / panes - 0.5) * (w - FRAME), y, 0]);
  }
  kit.box("glazing", [w - FRAME, h - FRAME, 0.012], [x, y, 0]);
}

function addSlider(kit: Kit, o: Opening, x: number) {
  const panels = Math.max(2, Math.round(o.width / 1.2));
  const w = o.width / panels;
  kit.box("bronze", [o.width, FRAME, 0.14], [x, o.height - FRAME / 2, 0]);
  kit.box("bronze", [o.width, 0.012, 0.14], [x, 0.006, 0]);
  for (let i = 0; i < panels; i++) {
    // The last panel stands open behind its neighbour.
    const at = i === panels - 1 ? i - 0.86 : i;
    kit.place([o.offset + w * (at + 0.5), 0, i === panels - 1 ? 0.045 : -0.03], 0, () =>
      addFrame(kit, w, o.height - FRAME, 0, 0, 0.045, 1),
    );
  }
}

function addDoor(kit: Kit, plan: FloorPlanTemplate, wall: Wall, o: Opening) {
  const x = o.offset + o.width / 2;
  const depth = wall.thickness + 0.03;
  for (const side of [-1, 1]) {
    kit.box("trim", [0.035, o.height, depth], [x + side * (o.width / 2 - 0.0175), o.height / 2, 0]);
  }
  kit.box("trim", [o.width, 0.035, depth], [x, o.height - 0.0175, 0]);
  // Leaves swing into the room, not into the hall. The front door stays shut.
  const middle = o.offset + o.width / 2;
  const roomOn = (left: number) => {
    const p = onWall(wall, middle, left);
    return plan.rooms.find((r) => r.roomType !== "BALCONY" && pointInPolygon(p, r.polygon));
  };
  const [left, right] = [roomOn(0.4), roomOn(-0.4)];
  const intoLeft = left?.roomType !== "LIVING" && left !== undefined;
  const swing = left && right ? (intoLeft ? 1.4 : -1.4) : 0;
  const leaf = o.width - 0.08;
  const face = left && right ? (intoLeft ? -1 : 1) * (wall.thickness / 2 - 0.02) : 0;
  kit.place([o.offset + 0.04, 0, face], swing, () => {
    kit.box("oakPanel", [leaf, o.height - 0.05, 0.042], [leaf / 2, (o.height - 0.05) / 2 + 0.008, 0]);
    for (const side of [-1, 1]) {
      kit.box("bronze", [0.016, 0.34, 0.016], [leaf - 0.07, 1.05, side * 0.05]);
      for (const y of [0.92, 1.18]) kit.box("bronze", [0.012, 0.012, 0.03], [leaf - 0.07, y, side * 0.034]);
    }
  });
}

function addSkirting(kit: Kit, plan: FloorPlanTemplate, wall: Wall, openings: Opening[]) {
  const doors = openings.filter((o) => o.sillHeight < SKIRTING).sort((a, b) => a.offset - b.offset);
  let from = 0;
  for (const stop of [...doors, null]) {
    const to = stop ? stop.offset : wallLength(wall);
    const length = to - from;
    if (length > 0.05) {
      for (const left of [1, -1]) {
        const reach = wall.thickness / 2;
        if (!isIndoors(plan, onWall(wall, from + length / 2, left * (reach + 0.1)))) continue;
        kit.box("trim", [length, SKIRTING, 0.012], [from + length / 2, SKIRTING / 2, -left * (reach + 0.006)]);
      }
    }
    if (stop) from = stop.offset + stop.width;
  }
}

/** Depth of the warm glow that the edge light throws across the deck. */
const EDGE_GLOW = 0.75;

/** Glass rail, lit along its foot, on every side of a balcony that isn't against the home. */
function addBalcony(kit: Kit, plan: FloorPlanTemplate, polygon: Vec2[]) {
  const centre = [0, 1].map((k) => polygon.reduce((sum, p) => sum + p[k], 0) / polygon.length);
  polygon.forEach((a, i) => {
    const b = polygon[(i + 1) % polygon.length];
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const middle: Vec2 = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    const beside = [0.3, -0.3].some((d) =>
      isIndoors(plan, [middle[0] + ((b[1] - a[1]) / length) * d, middle[1] - ((b[0] - a[0]) / length) * d]),
    );
    if (beside || length < 0.1) return;
    kit.place([a[0], 0, a[1]], Math.atan2(-(b[1] - a[1]), b[0] - a[0]), () => {
      kit.box("glazing", [length, 0.98, 0.016], [length / 2, 0.52, 0]);
      kit.box("bronze", [length + 0.05, 0.035, 0.05], [length / 2, 1.05, 0]);
      kit.box("bronze", [length + 0.05, 0.05, 0.05], [length / 2, 0.025, 0]);
      for (let x = 0; x <= length + 0.01; x += length / Math.ceil(length / 1.8)) {
        kit.box("bronze", [0.03, 1.03, 0.03], [x, 0.52, 0]);
      }
      const across = (a[1] - b[1]) * (centre[0] - middle[0]) + (b[0] - a[0]) * (centre[1] - middle[1]);
      const inward = Math.sign(across);
      kit.box("ledWarm", [length - 0.08, 0.016, 0.018], [length / 2, 0.026, inward * 0.036]);
      kit.card(
        "warmWash",
        length - 0.08,
        EDGE_GLOW,
        [length / 2, 0.014, inward * (EDGE_GLOW / 2 + 0.03)],
        [-Math.PI / 2, 0, inward > 0 ? Math.PI : 0],
      );
    });
  });
}

/** Walls, floors, windows and doors of one home, in plan coordinates with the floor at y = 0. */
export function buildShell(plan: FloorPlanTemplate, openings: Opening[]) {
  const on = (w: Wall) => openings.filter((o) => o.wallId === w.id);
  const walls = mergeGeometries(plan.walls.map((w) => wallGeometry(w, on(w), plan.walls)));

  const kit = new Kit();
  for (const wall of plan.walls) {
    const [before, after] = overrun(wall, plan.walls);
    const length = wallLength(wall);
    kit.place([wall.start[0], 0, wall.start[1]], wallAngle(wall), () => {
      kit.box(
        "wallCap",
        [length + before + after + 0.01, CAP, wall.thickness + 0.01],
        [(length + after - before) / 2, wall.height + CAP / 2, 0],
      );
      addSkirting(kit, plan, wall, on(wall));
      for (const o of on(wall)) {
        const x = o.offset + o.width / 2;
        if (o.type === "WINDOW") addFrame(kit, o.width, o.height, x, o.sillHeight, 0.08, Math.max(1, Math.round(o.width / 1.1)));
        else if (o.width >= SLIDING) addSlider(kit, o, x);
        else addDoor(kit, plan, wall, o);
      }
    });
  }

  for (const room of plan.rooms) {
    const xs = room.polygon.map((p) => p[0]);
    const ys = room.polygon.map((p) => p[1]);
    const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    if (room.roomType === "BALCONY") addBalcony(kit, plan, room.polygon);
    // A thin dark plinth under everything, seen from the side in the cutaway.
    kit.box("wallCap", [x1 - x0 + 0.2, 0.24, y1 - y0 + 0.2], [(x0 + x1) / 2, -0.13, (y0 + y1) / 2]);
  }

  const floors = plan.rooms.map((room) => ({ room, geometry: floorGeometry(room.polygon) }));
  return { walls, parts: kit.build(), floors };
}
