import earcut from "earcut";
import { BufferAttribute, BufferGeometry } from "three";
import { polygonArea, pointInPolygon } from "@/lib/geometry/polygon";
import type { FloorPlanTemplate, RoomDefinition, Vec2 } from "@/types/project";
import { Kit } from "./kit";
import { ceilingHeight } from "./space";

type Box = [x0: number, y0: number, x1: number, y1: number];

/** Lowered edge round a tray, how far the tray rises, and the light strip hidden behind the edge. */
const BORDER = 0.5;
const RECESS = 0.16;
const LIP = 0.04;
const STRIP = 0.018;
/** Rooms narrower than this get a flat ceiling. */
const TRAY_FROM = 3;

/** Largest upright rectangle inside a room, using its own corners as guides. */
export function largestBox(polygon: Vec2[]): Box | null {
  const lines = (k: 0 | 1) => [...new Set(polygon.map((p) => p[k]))].sort((a, b) => a - b);
  const [xs, ys] = [lines(0), lines(1)];
  const filled = (i: number, j: number) => {
    const [x0, x1, y0, y1] = [xs[i], xs[i + 1], ys[j], ys[j + 1]];
    return [0.02, 0.5, 0.98].every((u) =>
      [0.02, 0.5, 0.98].every((v) => pointInPolygon([x0 + (x1 - x0) * u, y0 + (y1 - y0) * v], polygon)),
    );
  };
  let best: Box | null = null;
  let area = 0;
  for (let i = 0; i < xs.length - 1; i++) {
    for (let j = 0; j < ys.length - 1; j++) {
      let bottom = ys.length - 1;
      for (let i1 = i; i1 < xs.length - 1; i1++) {
        let j1 = j;
        while (j1 < bottom && filled(i1, j1)) j1++;
        bottom = j1;
        const size = (xs[i1 + 1] - xs[i]) * (ys[bottom] - ys[j]);
        if (size > area) [best, area] = [[xs[i], ys[j], xs[i1 + 1], ys[bottom]], size];
      }
    }
  }
  return best;
}

/** Flat ceiling facing down, with an optional rectangular opening. */
function flatCeiling(polygon: Vec2[], hole: Box | null) {
  const corners: Vec2[] = hole ? [[hole[0], hole[1]], [hole[0], hole[3]], [hole[2], hole[3]], [hole[2], hole[1]]] : [];
  const points = [...polygon, ...corners];
  const index = earcut(points.flat(), hole ? [polygon.length] : undefined);
  for (let i = 0; i < index.length; i += 3) {
    const [a, b, c] = [index[i], index[i + 1], index[i + 2]].map((k) => points[k]);
    const turn = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
    if (turn < 0) [index[i + 1], index[i + 2]] = [index[i + 2], index[i + 1]];
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(new Float32Array(points.flatMap(([x, y]) => [x, 0, y])), 3));
  geometry.setAttribute("normal", new BufferAttribute(new Float32Array(points.flatMap(() => [0, -1, 0])), 3));
  geometry.setAttribute("uv", new BufferAttribute(new Float32Array(points.flat()), 2));
  geometry.setIndex(index);
  return geometry;
}

function addTray(kit: Kit, [x0, y0, x1, y1]: Box, height: number) {
  const [w, d] = [x1 - x0, y1 - y0];
  const [cx, cy] = [(x0 + x1) / 2, (y0 + y1) / 2];
  const top = height + RECESS;
  for (const side of [-1, 1]) {
    kit.box("ceiling", [w + 0.08, RECESS, 0.04], [cx, height + RECESS / 2, cy + side * (d / 2 + 0.02)]);
    kit.box("ceiling", [0.04, RECESS, d], [cx + side * (w / 2 + 0.02), height + RECESS / 2, cy]);
    kit.box("ledWarm", [w, STRIP, STRIP], [cx, height + LIP + STRIP / 2, cy + side * (d / 2 - STRIP / 2)]);
    kit.box("ledWarm", [STRIP, STRIP, d], [cx + side * (w / 2 - STRIP / 2), height + LIP + STRIP / 2, cy]);
  }
  kit.card("trayGlow", w, d, [cx, top, cy], [Math.PI / 2, 0, 0]);
  // Keeps the sun out above the tray.
  kit.box("ceiling", [w + 0.1, 0.03, d + 0.1], [cx, top + 0.03, cy]);
}

/** Small recessed lights in a flat ceiling, about one every 1.5 m. */
function addDownlights(kit: Kit, room: RoomDefinition, height: number) {
  const box = largestBox(room.polygon);
  if (!box) return;
  const [x0, y0, x1, y1] = box;
  const [nx, ny] = [Math.max(1, Math.round((x1 - x0) / 1.5)), Math.max(1, Math.round((y1 - y0) / 1.5))];
  for (let i = 0; i < nx; i++) {
    for (let j = 0; j < ny; j++) {
      const at = [x0 + ((i + 0.5) / nx) * (x1 - x0), y0 + ((j + 0.5) / ny) * (y1 - y0)];
      kit.rod("bronze", 0.05, 0.008, [at[0], height - 0.003, at[1]], { sides: 24 });
      kit.rod("opalGlow", 0.036, 0.008, [at[0], height - 0.006, at[1]], { sides: 24 });
    }
  }
}

/** The part of a main room's ceiling that is raised and lit, if the room is large enough. */
function trayOf(room: RoomDefinition): Box | null {
  const box = room.roomType === "BATHROOM" || room.roomType === "BALCONY" ? null : largestBox(room.polygon);
  if (!box || Math.min(box[2] - box[0], box[3] - box[1]) < TRAY_FROM) return null;
  return [box[0] + BORDER, box[1] + BORDER, box[2] - BORDER, box[3] - BORDER];
}

/** Height of the ceiling over a point, for things that hang from it. */
export function ceilingOver(plan: FloorPlanTemplate, at: Vec2) {
  const room = plan.rooms.find((r) => pointInPolygon(at, r.polygon));
  const tray = room && trayOf(room);
  const under = tray && at[0] > tray[0] && at[0] < tray[2] && at[1] > tray[1] && at[1] < tray[3];
  return ceilingHeight(plan.walls) + (under ? RECESS : 0);
}

const SOFFIT = 0.06;

/** Boarded soffit over a balcony, held back from the tower's edge, with recessed lights. */
function addSoffit(kit: Kit, room: RoomDefinition, height: number) {
  const box = largestBox(room.polygon);
  if (!box) return;
  const [x0, y0, x1, y1] = [box[0] + 0.16, box[1] + 0.16, box[2] - 0.16, box[3] - 0.16];
  kit.box("slatBacking", [x1 - x0, 0.02, y1 - y0], [(x0 + x1) / 2, height - 0.01, (y0 + y1) / 2]);
  const boards = Math.max(1, Math.round((y1 - y0) / 0.13));
  for (let i = 0; i < boards; i++) {
    const w = (y1 - y0) / boards;
    kit.box("oakPanel", [x1 - x0, 0.02, w - 0.008], [(x0 + x1) / 2, height - 0.03, y0 + (i + 0.5) * w]);
  }
  addDownlights(kit, room, height - SOFFIT + 0.02);
}

/** Ceilings for every indoor room, in plan coordinates: lit trays in the main rooms, flat elsewhere. */
export function buildCeilings(plan: FloorPlanTemplate) {
  // Just below the wall tops, so the two never flicker against each other.
  const height = ceilingHeight(plan.walls) - 0.002;
  const kit = new Kit();
  for (const room of plan.rooms) {
    if (room.openAir || polygonArea(room.polygon) < 0.1) continue;
    if (room.roomType === "BALCONY") {
      addSoffit(kit, room, height);
      continue;
    }
    const tray = trayOf(room);
    kit.add("ceiling", flatCeiling(room.polygon, tray), [0, height, 0]);
    if (tray) addTray(kit, tray, height);
    else addDownlights(kit, room, height);
  }
  return kit.build();
}
