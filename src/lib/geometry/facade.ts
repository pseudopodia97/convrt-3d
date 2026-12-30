import type { FacadeStyle } from "@/types/project";
import {
  floorLevel,
  PODIUM_HEIGHT,
  pointOn,
  type FacadeEdge,
  type FloorPlate,
  type Rect,
  type TowerLayout,
} from "./towerLayout";

/** A box: centre, rotation about Y, and size with x along the wall and z through it. */
export interface Part {
  x: number;
  y: number;
  z: number;
  angle: number;
  sx: number;
  sy: number;
  sz: number;
  /** 0 for the lobby and roof. */
  floor: number;
}

export interface Pane extends Part {
  /** Same for every pane of one home, so its lights go on together. */
  home: number;
  /** Distance of the pane's centre along its wall. */
  along: number;
}

export interface Facade {
  glass: Pane[];
  slabs: Part[];
  balconySlabs: Part[];
  walls: Part[];
  frames: Part[];
  railGlass: Part[];
  railCaps: Part[];
  uplights: Part[];
  planters: Part[];
}

export const SLAB = 0.4;
const BAY = 1.6;
const MULLION = 0.07;
const RAIL = 1.05;
const LEDGE = 0.9;
const WALL = 0.3;

const rectPart = (r: Rect, y: number, sy: number, floor: number, grow = 0): Part => ({
  x: (r.x0 + r.x1) / 2,
  y,
  z: (r.z0 + r.z1) / 2,
  angle: 0,
  sx: r.x1 - r.x0 + grow * 2,
  sy,
  sz: r.z1 - r.z0 + grow * 2,
  floor,
});

/** A box on an edge, from one distance along it to another. `out` moves it away from the wall. */
function onEdge(e: FacadeEdge, from: number, to: number, y0: number, y1: number, depth: number, out: number, floor: number): Part {
  const [x, z] = pointOn(e, (from + to) / 2, out);
  return { x, y: (y0 + y1) / 2, z, angle: e.angle, sx: to - from, sy: y1 - y0, sz: depth, floor };
}

/** Splits a stretch into equal bays no wider than about BAY. */
function bays(from: number, to: number) {
  const count = Math.max(1, Math.round((to - from) / BAY));
  return Array.from({ length: count + 1 }, (_, i) => from + ((to - from) * i) / count);
}

function addRail(f: Facade, e: FacadeEdge, y: number, floor: number, inset = 0.06) {
  f.railGlass.push(onEdge(e, 0.02, e.length - 0.02, y + 0.06, y + RAIL, 0.02, -inset, floor));
  f.railCaps.push(onEdge(e, 0, e.length, y + RAIL, y + RAIL + 0.045, 0.06, -inset, floor));
}

function addGlazing(f: Facade, e: FacadeEdge, from: number, to: number, y0: number, y1: number, floor: number, home: number) {
  const stops = bays(from, to);
  stops.forEach((at, i) => {
    f.frames.push(onEdge(e, at - MULLION / 2, at + MULLION / 2, y0, y1, 0.14, -0.05, floor));
    if (i === 0) return;
    f.glass.push({ ...onEdge(e, stops[i - 1], at, y0, y1, 0.02, -0.08, floor), home, along: (stops[i - 1] + at) / 2 });
  });
}

function addFloor(f: Facade, plate: FloorPlate, style: FacadeStyle, level: number, height: number, floor: number) {
  const top = level + height - SLAB;
  const overhang = style === "MODERN_CONCRETE" ? 0.06 : 0.22;
  const slabY = level - SLAB / 2;
  for (const h of plate.homes) f.slabs.push(rectPart(h.rect, slabY, SLAB, floor, overhang));

  for (const e of plate.edges) {
    if (e.home < 0) {
      f.walls.push(onEdge(e, 0, e.length, level - SLAB, top, WALL, -WALL / 2, floor));
      continue;
    }
    const home = floor * 16 + e.home;
    if (style === "MODERN_CONCRETE") {
      let at = 0;
      const solid = (from: number, to: number, y0: number, y1: number) => {
        if (to - from > 0.02 && y1 - y0 > 0.02) {
          f.walls.push(onEdge(e, from, to, y0, y1, WALL, -WALL / 2, floor));
        }
      };
      for (const o of e.openings) {
        const from = Math.max(at, o.from);
        const head = Math.min(top, level + o.sill + o.height);
        solid(at, from, level, top);
        solid(from, o.to, level, level + o.sill);
        solid(from, o.to, head, top);
        addGlazing(f, e, from, o.to, level + o.sill, head, floor, home);
        at = o.to;
      }
      solid(at, e.length, level, top);
    } else {
      addGlazing(f, e, 0, e.length, level, top, floor, home);
      if (style === "TERRACE" && e.angle === plate.homes[e.home].angle) {
        f.slabs.push(onEdge(e, 0, e.length, level - SLAB, level, LEDGE, LEDGE / 2, floor));
        f.planters.push(onEdge(e, 0.1, e.length - 0.1, level, level + 0.5, 0.42, LEDGE - 0.25, floor));
      }
    }
  }

  for (const b of plate.balconies) {
    f.balconySlabs.push(rectPart(b.rect, slabY, SLAB * 0.7, floor, 0.02));
    for (const rail of b.rails) addRail(f, rail, level, floor);
    const front = b.rails.find((r) => r.angle === plate.homes[b.home].angle);
    if (!front) continue;
    const lamps = Math.max(2, Math.round(front.length / 1.8));
    for (let i = 0; i < lamps; i++) {
      const at = ((i + 0.5) / lamps) * front.length;
      f.uplights.push(onEdge(front, at - 0.09, at + 0.09, level + 0.005, level + 0.045, 0.12, -0.24, floor));
    }
    // Planting on roughly a third of balconies, in a pattern that doesn't line up between floors.
    if ((floor * 7 + b.home * 5) % 3 === 0) {
      f.planters.push(onEdge(front, 0.25, front.length * 0.42, level, level + 0.5, 0.4, -0.55, floor));
    }
  }
}

/** Every repeated piece of the tower, ready to draw as instances. */
export function buildFacade(layout: TowerLayout, style: FacadeStyle): Facade {
  const f: Facade = {
    glass: [],
    slabs: [],
    balconySlabs: [],
    walls: [],
    frames: [],
    railGlass: [],
    railCaps: [],
    uplights: [],
    planters: [],
  };

  // Lobby: tall glass set back under the first floor, so the tower appears to float.
  const ground = layout.plates[layout.plateOfFloor[0]];
  for (const e of ground.edges) {
    if (e.home < 0) f.walls.push(onEdge(e, 0, e.length, 0, PODIUM_HEIGHT - SLAB, WALL, -WALL / 2, 0));
    else addGlazing(f, e, 0, e.length, 0.1, PODIUM_HEIGHT - SLAB, 0, 0);
  }

  layout.plateOfFloor.forEach((index, i) => {
    addFloor(f, layout.plates[index], style, floorLevel(layout, i + 1), layout.floorHeight, i + 1);
  });

  // Roof: a closing slab with a parapet, a plant room over the lifts, and a slim crown frame.
  const roof = layout.plates[layout.plateOfFloor[layout.floors - 1]];
  const top = layout.height;
  for (const h of roof.homes) f.slabs.push(rectPart(h.rect, top - SLAB / 2, SLAB, 0, 0.3));
  f.slabs.push(rectPart(roof.core, top - SLAB / 2, SLAB, 0));
  f.walls.push(rectPart(roof.core, top + 2.4, 4.8, 0));
  f.slabs.push(rectPart(roof.core, top + 4.95, 0.3, 0, 0.5));
  for (const e of roof.edges) if (e.home >= 0) addRail(f, e, top, 0, 0.1);
  return f;
}
