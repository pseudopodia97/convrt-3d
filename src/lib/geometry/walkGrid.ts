import type { FloorPlanTemplate, Opening, RoomDefinition, Vec2, Wall } from "@/types/project";
import { doorSwing, isIndoors, onWall, passage, SLIDING, wallLength } from "./homePlacement";
import { pointInPolygon } from "./polygon";

const CELL = 0.1;
/** Room kept between the camera and a wall, and between it and furniture. */
const WALL_GAP = 0.28;
const ITEM_GAP = 0.15;
/** Extra cost of hugging an obstacle, so routes run down the middle of a hall. */
const HUG = 1.5;
/** Cost of passing through furniture: only when it blocks the sole way into a room. */
const BLOCKED = 40;

/** Footprints in meters, facing +Z: x from, x to, z from, z to. Types not listed can be walked over. */
export const FOOTPRINT: Record<string, [number, number, number, number]> = {
  sofa: [-1.35, 1.35, -0.5, 0.5],
  armchair: [-0.5, 0.5, -0.66, 0.53],
  "coffee-table": [-0.65, 0.65, -0.65, 0.65],
  "media-console": [-1.22, 1.22, -0.34, 0.34],
  plant: [-0.34, 0.3, -0.36, 0.3],
  "floor-lamp": [-0.2, 0.2, -0.2, 0.2],
  "kitchen-counter": [-2, 2, -0.35, 0.32],
  "kitchen-counter-compact": [-1.2, 1.2, -0.35, 0.32],
  "kitchen-island": [-1.1, 1.1, -0.46, 0.83],
  "dining-table": [-1, 1, -0.5, 0.5],
  "dining-chair": [-0.22, 0.22, -0.33, 0.25],
  "bed-king": [-1.04, 1.04, -1.13, 1.14],
  "bed-queen": [-0.92, 0.92, -1.13, 1.14],
  "bed-single": [-0.58, 0.58, -1.13, 1.14],
  nightstand: [-0.25, 0.25, -0.22, 0.22],
  wardrobe: [-0.9, 0.9, -0.3, 0.3],
  vanity: [-0.6, 0.6, -0.3, 0.3],
  toilet: [-0.3, 0.3, -0.42, 0.25],
  shower: [-0.48, 0.48, -0.48, 0.48],
  "outdoor-chair": [-0.86, 0.38, -0.41, 0.36],
  "outdoor-chair-compact": [-0.38, 0.38, -0.41, 0.36],
};

export interface WalkGrid {
  /** Whether someone can stand here. */
  free: (p: Vec2) => boolean;
  /** Closest spot to stand that suits, or null if there is none within `reach` meters. */
  nearest: (p: Vec2, reach?: number, suits?: (at: Vec2) => boolean) => Vec2 | null;
  /** Points to walk through from one spot to another, both included. Null if there is no way. */
  route: (from: Vec2, to: Vec2) => Vec2[] | null;
  /** Whether no wall or open door stands between two points. */
  sees: (from: Vec2, to: Vec2) => boolean;
  /** Where a step ends: it slides along whatever it runs into. */
  step: (from: Vec2, by: Vec2) => Vec2;
  roomAt: (p: Vec2) => RoomDefinition | null;
}

interface Block {
  x: number;
  y: number;
  dx: number;
  dy: number;
  length: number;
  half: number;
}

const block = (a: Vec2, b: Vec2, half: number): Block => {
  const length = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1e-6;
  return { x: a[0], y: a[1], dx: (b[0] - a[0]) / length, dy: (b[1] - a[1]) / length, length, half };
};

/** Distance from a point to a straight block; 0 inside it. */
function distanceTo({ x, y, dx, dy, length, half }: Block, [px, py]: Vec2) {
  const along = (px - x) * dx + (py - y) * dy;
  const across = Math.abs((px - x) * dy - (py - y) * dx);
  return Math.hypot(Math.max(0, -along, along - length), Math.max(0, across - half));
}

/** What is left of a wall between its doorways. */
function solidParts(w: Wall, openings: Opening[]): Block[] {
  const gaps = openings.filter((o) => o.wallId === w.id && o.type === "DOOR").map(passage).sort((a, b) => a[0] - b[0]);
  const parts: Block[] = [];
  let from = 0;
  for (const [start, end] of [...gaps, [wallLength(w), Infinity] as const]) {
    if (start - from > 0.01) parts.push(block(onWall(w, from), onWall(w, start), w.thickness / 2));
    from = end;
  }
  return parts;
}

/** Where a visitor can walk in a home, worked out from its walls, doorways and furniture. */
export function buildWalkGrid(plan: FloorPlanTemplate, openings: Opening[]): WalkGrid {
  const walls = plan.walls.flatMap((w) => solidParts(w, openings));
  const whole = plan.walls.map((w) => block(w.start, w.end, w.thickness / 2));
  // Balcony edges that no wall runs along carry a railing.
  for (const room of plan.rooms) {
    if (room.roomType !== "BALCONY") continue;
    room.polygon.forEach((a, i) => {
      const b = room.polygon[(i + 1) % room.polygon.length];
      const middle: Vec2 = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
      if (whole.every((w) => distanceTo(w, middle) > 0.02)) walls.push(block(a, b, 0.03));
    });
  }
  const leaves = openings.flatMap((o) => {
    const wall = plan.walls.find((w) => w.id === o.wallId);
    const swing = wall && o.type === "DOOR" && o.width < SLIDING ? doorSwing(plan, wall, o) : 0;
    if (!wall || !swing) return [];
    const [hinge, leaf] = [o.offset + 0.04, o.width - 0.08];
    const face = Math.sign(swing) * (wall.thickness / 2 - 0.02);
    return [block(onWall(wall, hinge, face), onWall(wall, hinge + Math.cos(swing) * leaf, face + Math.sin(swing) * leaf), 0.02)];
  });
  const items = plan.furniture.flatMap((f) => {
    const size = FOOTPRINT[f.assetType];
    if (!size) return [];
    const [x0, x1, z0, z1] = size.map((n) => n * f.scale);
    const [cos, sin] = [Math.cos(f.rotationY), Math.sin(f.rotationY)];
    const at = (x: number, z: number): Vec2 => [f.position[0] + x * cos + z * sin, f.position[2] - x * sin + z * cos];
    const middle = (z0 + z1) / 2;
    return [block(at(x0, middle), at(x1, middle), (z1 - z0) / 2)];
  });

  const xs = plan.rooms.flatMap((r) => r.polygon.map((p) => p[0]));
  const ys = plan.rooms.flatMap((r) => r.polygon.map((p) => p[1]));
  const [x0, y0] = [Math.min(...xs), Math.min(...ys)];
  const nx = Math.ceil((Math.max(...xs) - x0) / CELL);
  const ny = Math.ceil((Math.max(...ys) - y0) / CELL);
  const middleOf = (i: number): Vec2 => [x0 + ((i % nx) + 0.5) * CELL, y0 + (Math.floor(i / nx) + 0.5) * CELL];
  const cellOf = ([x, y]: Vec2) => {
    const [cx, cy] = [Math.floor((x - x0) / CELL), Math.floor((y - y0) / CELL)];
    return cx < 0 || cy < 0 || cx >= nx || cy >= ny ? -1 : cy * nx + cx;
  };
  const roomAt = (p: Vec2) => plan.rooms.find((r) => pointInPolygon(p, r.polygon)) ?? null;

  /** Cost of crossing each cell, or 0 inside walls. BLOCKED cells hold furniture. */
  const cost = new Float32Array(nx * ny);
  for (let i = 0; i < cost.length; i++) {
    const p = middleOf(i);
    if (!roomAt(p)) continue;
    const fromWall = Math.min(...walls.map((b) => distanceTo(b, p) - WALL_GAP));
    if (fromWall < 0) continue;
    const spare = Math.min(fromWall, ...[...items, ...leaves].map((b) => distanceTo(b, p) - ITEM_GAP));
    cost[i] = spare < 0 ? BLOCKED : 1 + HUG * Math.max(0, 1 - spare / 0.3);
  }

  const free = (p: Vec2) => {
    const i = cellOf(p);
    return i >= 0 && cost[i] > 0 && cost[i] < BLOCKED;
  };
  const along = (from: Vec2, to: Vec2, test: (p: Vec2) => boolean) => {
    const steps = Math.max(1, Math.ceil(Math.hypot(to[0] - from[0], to[1] - from[1]) / 0.04));
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      if (!test([from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t])) return false;
    }
    return true;
  };
  const nearest = (p: Vec2, reach = Infinity, suits: (at: Vec2) => boolean = () => true) => {
    if (free(p) && suits(p)) return p;
    let best: Vec2 | null = null;
    let closest = reach;
    for (let i = 0; i < cost.length; i++) {
      if (cost[i] === 0 || cost[i] === BLOCKED) continue;
      const at = middleOf(i);
      const distance = Math.hypot(at[0] - p[0], at[1] - p[1]);
      if (distance < closest && suits(at)) [best, closest] = [at, distance];
    }
    return best;
  };

  const route = (from: Vec2, to: Vec2) => {
    const [a, b] = [nearest(from), nearest(to)];
    if (!a || !b) return null;
    const [start, goal] = [cellOf(a), cellOf(b)];
    const total = new Float32Array(cost.length).fill(Infinity);
    const cameFrom = new Int32Array(cost.length).fill(-1);
    const done = new Uint8Array(cost.length);
    total[start] = 0;
    // Cells waiting, grouped by rounded cost: quick, and close enough to the true shortest way.
    const waiting: number[][] = [[start]];
    for (let level = 0; level < waiting.length && !done[goal]; level++) {
      const list = (waiting[level] ??= []);
      for (let k = 0; k < list.length; k++) {
        const i = list[k];
        if (done[i]) continue;
        done[i] = 1;
        const [cx, cy] = [i % nx, Math.floor(i / nx)];
        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            const [x, y] = [cx + dx, cy + dy];
            if ((!dx && !dy) || x < 0 || y < 0 || x >= nx || y >= ny) continue;
            const j = y * nx + x;
            // No cutting diagonally past a corner.
            if (!cost[j] || !cost[cy * nx + x] || !cost[y * nx + cx]) continue;
            const next = total[i] + Math.hypot(dx, dy) * cost[j];
            if (next >= total[j]) continue;
            total[j] = next;
            cameFrom[j] = i;
            (waiting[Math.floor(next * 2)] ??= []).push(j);
          }
        }
      }
    }
    if (!done[goal]) return null;
    const cells: Vec2[] = [b];
    for (let i = cameFrom[goal]; i >= 0 && i !== start; i = cameFrom[i]) cells.unshift(middleOf(i));
    cells.unshift(a);

    // Pull the path straight wherever it stays clear, then space points evenly so a curve drawn
    // through them can't swing wide at a corner.
    const corners: Vec2[] = [cells[0]];
    for (let i = 0; i < cells.length - 1; ) {
      let j = cells.length - 1;
      while (j > i + 1 && !along(cells[i], cells[j], free)) j--;
      corners.push(cells[j]);
      i = j;
    }
    return corners.flatMap((p, i): Vec2[] => {
      if (i === 0) return [p];
      const q = corners[i - 1];
      const count = Math.max(1, Math.round(Math.hypot(p[0] - q[0], p[1] - q[1]) / 0.6));
      return Array.from({ length: count }, (_, k): Vec2 => {
        const t = (k + 1) / count;
        return [q[0] + (p[0] - q[0]) * t, q[1] + (p[1] - q[1]) * t];
      });
    });
  };

  return {
    free,
    nearest,
    route,
    roomAt,
    sees: (from, to) => along(from, to, (p) => walls.every((w) => distanceTo(w, p) > 0) && leaves.every((l) => distanceTo(l, p) > 0)),
    step: ([x, y], [dx, dy]) => {
      const tries: Vec2[] = [[x + dx, y + dy], [x + dx, y], [x, y + dy]];
      return tries.find((p) => free(p)) ?? [x, y];
    },
  };
}

/** The balcony doorway a visitor flies in through. */
export interface BalconyDoor {
  /** Middle of the open panel. */
  gap: Vec2;
  /** Unit vector pointing out of the home. */
  out: Vec2;
}

export function balconyDoor(plan: FloorPlanTemplate, openings: Opening[]): BalconyDoor | null {
  const onBalcony = (p: Vec2) => plan.rooms.some((r) => r.roomType === "BALCONY" && pointInPolygon(p, r.polygon));
  const wide = openings.filter((o) => o.type === "DOOR" && o.width >= SLIDING).sort((a, b) => b.width - a.width);
  for (const o of wide) {
    const wall = plan.walls.find((w) => w.id === o.wallId);
    if (!wall) continue;
    const [from, to] = passage(o);
    const gap = onWall(wall, (from + to) / 2);
    for (const side of [1, -1]) {
      const beside = onWall(wall, (from + to) / 2, side * 0.4);
      const inside = onWall(wall, (from + to) / 2, side * -0.4);
      if (!onBalcony(beside) || !isIndoors(plan, inside)) continue;
      return { gap, out: [(beside[0] - gap[0]) / 0.4, (beside[1] - gap[1]) / 0.4] };
    }
  }
  return null;
}

/** Where to stand in a room, and what to look at, in the plan. */
export function standIn(plan: FloorPlanTemplate, grid: WalkGrid, roomId: string | null) {
  const room = plan.rooms.find((r) => r.id === roomId) ?? plan.rooms.find((r) => r.roomType === "LIVING") ?? plan.rooms[0];
  const { position, target: lookAt } = room.cameraPose;
  const wanted: Vec2 = [position[0], position[2]];
  // Clear of open doors: the view must reach well into the room, off to both sides too.
  const open = (at: Vec2) => {
    const [dx, dy] = [lookAt[0] - at[0], lookAt[2] - at[1]];
    const length = Math.hypot(dx, dy);
    if (length < 1 || grid.roomAt(at) !== room) return false;
    return [-0.45, 0, 0.45].every((turn) => {
      const [cos, sin] = [(Math.cos(turn) * 0.9) / length, (Math.sin(turn) * 0.9) / length];
      return grid.sees(at, [at[0] + dx * cos - dy * sin, at[1] + dx * sin + dy * cos]);
    });
  };
  return { at: grid.nearest(wanted, 2.5, open) ?? grid.nearest(wanted) ?? wanted, lookAt };
}
