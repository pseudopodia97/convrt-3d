import earcut from "earcut";
import { BufferAttribute, BufferGeometry } from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { Brush, Evaluator, SUBTRACTION } from "three-bvh-csg";
import { pointInPolygon } from "@/lib/geometry/polygon";
import { metricBox } from "@/lib/geometry/metricGeometry";
import { doorSwing, isIndoors, onWall, SLID, SLIDING, slidingPanels, wallLength } from "@/lib/geometry/homePlacement";
import type { FloorPlanTemplate, Opening, Vec2, Wall } from "@/types/project";
import { foliage } from "./dressing";
import { Kit } from "./kit";
import { addWallDetail } from "./wallDetail";

const CAP = 0.03;
/** Oak casing round a doorway: its width, and how far it stands off the wall. */
const CASING = 0.07;
const CASING_DEPTH = 0.022;
const FRAME = 0.05;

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
  const panels = slidingPanels(o.width);
  const w = o.width / panels;
  kit.box("bronze", [o.width, FRAME, 0.14], [x, o.height - FRAME / 2, 0]);
  kit.box("bronze", [o.width, 0.012, 0.14], [x, 0.006, 0]);
  for (let i = 0; i < panels; i++) {
    // The last panel stands open behind its neighbour.
    const at = i === panels - 1 ? i - SLID : i;
    kit.place([o.offset + w * (at + 0.5), 0, i === panels - 1 ? 0.045 : -0.03], 0, () =>
      addFrame(kit, w, o.height - FRAME, 0, 0, 0.045, 1),
    );
  }
}

/** Flat oak boards framing a doorway on each indoor side of its wall. */
function addCasing(kit: Kit, plan: FloorPlanTemplate, wall: Wall, o: Opening) {
  const x = o.offset + o.width / 2;
  for (const left of [1, -1]) {
    if (!isIndoors(plan, onWall(wall, x, left * (wall.thickness / 2 + 0.1)))) continue;
    const z = -left * (wall.thickness / 2 + CASING_DEPTH / 2);
    for (const side of [-1, 1]) {
      kit.box("oakPanel", [CASING, o.height + CASING, CASING_DEPTH], [x + side * (o.width / 2 + CASING / 2 - 0.008), (o.height + CASING) / 2, z]);
    }
    kit.box("oakPanel", [o.width - 0.016, CASING, CASING_DEPTH], [x, o.height + CASING / 2, z]);
  }
}

function addDoor(kit: Kit, plan: FloorPlanTemplate, wall: Wall, o: Opening) {
  const x = o.offset + o.width / 2;
  const depth = wall.thickness + 0.006;
  // Lining of the opening, with a stop that the closed leaf rests against.
  for (const side of [-1, 1]) {
    kit.box("oakPanel", [0.035, o.height, depth], [x + side * (o.width / 2 - 0.0175), o.height / 2, 0]);
    kit.box("oakPanel", [0.012, o.height - 0.035, 0.03], [x + side * (o.width / 2 - 0.041), (o.height - 0.035) / 2, 0]);
  }
  kit.box("oakPanel", [o.width - 0.07, 0.035, depth], [x, o.height - 0.0175, 0]);
  addCasing(kit, plan, wall, o);
  // Threshold between two floors, which also stops light under a shut door.
  kit.box("bronze", [o.width - 0.07, 0.012, depth - 0.02], [x, 0.005, 0]);
  const swing = doorSwing(plan, wall, o);
  const leaf = o.width - 0.08;
  const face = -Math.sign(swing) * (wall.thickness / 2 - 0.02);
  kit.place([o.offset + 0.04, 0, face], swing, () => {
    kit.box("oakPanel", [leaf, o.height - 0.05, 0.042], [leaf / 2, (o.height - 0.05) / 2 + 0.008, 0]);
    // Slim metal inlay near the handle edge, right through the leaf
    kit.box("bronze", [0.005, o.height - 0.05, 0.046], [leaf - 0.15, (o.height - 0.05) / 2 + 0.008, 0]);
    for (const y of [0.25, o.height / 2, o.height - 0.3]) kit.rod("brass", 0.007, 0.1, [0.002, y, 0], { sides: 12 });
    for (const side of [-1, 1]) {
      // Lever handle on a round plate, with a keyhole plate below.
      const [at, y] = [leaf - 0.065, 1.02];
      kit.rod("brass", 0.026, 0.008, [at, y, side * 0.025], { rot: [Math.PI / 2, 0, 0], sides: 28 });
      kit.rod("brass", 0.02, 0.006, [at, y - 0.09, side * 0.024], { rot: [Math.PI / 2, 0, 0], sides: 24 });
      kit.rod("brass", 0.009, 0.045, [at, y, side * 0.046], { rot: [Math.PI / 2, 0, 0], sides: 16 });
      kit.box("brass", [0.125, 0.018, 0.014], [at - 0.053, y, side * 0.066], { radius: 0.006 });
    }
  });
}

/** Trough of greenery standing along a short side of a balcony, within arm's reach of the rail. */
function addTrough(kit: Kit, length: number, inward: number, seed: number) {
  const [deep, x, z] = [0.2, length / 2, inward * 0.16];
  const long = length - 0.5;
  kit.box("clay", [long, 0.42, deep], [x, 0.235, z], { radius: 0.012 });
  kit.box("wallCap", [long - 0.03, 0.01, deep - 0.03], [x, 0.442, z]);
  const plants = Math.round(long / 0.24);
  for (let i = 0; i < plants; i++) {
    foliage(kit, [x + ((i + 0.5) / plants - 0.5) * long, 0.43, z], { stems: 13, height: 0.42 + (i % 3) * 0.09, spread: 0.17, leaf: 0.08, seed: seed + i });
  }
}

/** Thickness of the tower's cladding over an outside wall. See `cladHome`. */
const OUTER_SKIN = 0.06;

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
      const clear = plan.furniture.every(({ position: [x, , y] }) => Math.hypot(x - middle[0], y - middle[1]) > 0.75);
      if (length > 1 && length < 3 && clear) addTrough(kit, length, inward, i * 10);
    });
  });
}

/** Bronze lights washing the outside wall up and down, one at each side of the balcony door. */
function addWallLights(kit: Kit, plan: FloorPlanTemplate, wall: Wall, o: Opening) {
  for (const left of [1, -1]) {
    for (const x of [o.offset - 0.32, o.offset + o.width + 0.32]) {
      const [px, py] = onWall(wall, x, left * (wall.thickness / 2 + 0.3));
      const outside = plan.rooms.some((r) => r.roomType === "BALCONY" && pointInPolygon([px, py], r.polygon));
      if (!outside || isIndoors(plan, [px, py])) continue;
      const z = (off: number) => -left * (wall.thickness / 2 + OUTER_SKIN + off);
      kit.box("bronze", [0.06, 0.24, 0.02], [x, 1.75, z(0.01)]);
      kit.rod("bronze", 0.038, 0.24, [x, 1.75, z(0.055)], { sides: 24 });
      for (const up of [1, -1]) {
        kit.rod("ledWarm", 0.03, 0.004, [x, 1.75 + up * 0.121, z(0.055)], { sides: 24 });
        kit.card("warmWash", 0.6, 0.75, [x, 1.75 + up * 0.5, z(0.006)], [0, left > 0 ? Math.PI : 0, up > 0 ? 0 : Math.PI]);
      }
    }
  }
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
      for (const o of on(wall)) {
        const x = o.offset + o.width / 2;
        if (o.type === "WINDOW") addFrame(kit, o.width, o.height, x, o.sillHeight, 0.08, Math.max(1, Math.round(o.width / 1.1)));
        else if (o.width >= SLIDING) {
          addSlider(kit, o, x);
          addCasing(kit, plan, wall, o);
          addWallLights(kit, plan, wall, o);
        }
        else addDoor(kit, plan, wall, o);
      }
      addWallDetail(kit, plan, wall, on(wall));
    });
  }

  for (const room of plan.rooms) {
    const xs = room.polygon.map((p) => p[0]);
    const ys = room.polygon.map((p) => p[1]);
    const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    if (room.roomType === "BALCONY") {
      addBalcony(kit, plan, room.polygon);
      // Kept within the tower's own slab, which is what shows from outside.
      kit.box("wallCap", [x1 - x0, 0.2, y1 - y0], [(x0 + x1) / 2, -0.15, (y0 + y1) / 2]);
      continue;
    }
    // A thin dark plinth under everything, seen from the side in the cutaway.
    kit.box("wallCap", [x1 - x0 + 0.2, 0.24, y1 - y0 + 0.2], [(x0 + x1) / 2, -0.13, (y0 + y1) / 2]);
  }

  const floors = plan.rooms.map((room) => ({ room, geometry: floorGeometry(room.polygon) }));
  return { walls, parts: kit.build(), floors };
}
