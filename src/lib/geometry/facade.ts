import type { FacadeStyle, Vec2 } from "@/types/project";
import {
  floorLevel,
  PODIUM_HEIGHT,
  pointOn,
  sidesOf,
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
  /** Shared spaces such as the lobby, whose lights are always on after dark. */
  lit?: boolean;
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
  /** Linear lights of the crown. */
  strips: Part[];
  /** Slim bronze pieces: balcony fins, pergola blades and posts. */
  fins: Part[];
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

function addGlazing(f: Facade, e: FacadeEdge, from: number, to: number, y0: number, y1: number, floor: number, home: number, lit = false) {
  const stops = bays(from, to);
  stops.forEach((at, i) => {
    f.frames.push(onEdge(e, at - MULLION / 2, at + MULLION / 2, y0, y1, 0.14, -0.05, floor));
    if (i === 0) return;
    f.glass.push({ ...onEdge(e, stops[i - 1], at, y0, y1, 0.02, -0.08, floor), home, along: (stops[i - 1] + at) / 2, lit });
  });
}

/** Full-height fins at both ends of its front frame each balcony as a bay of its own. */
function addFins(f: Facade, rails: FacadeEdge[], angle: number, level: number, top: number, floor: number) {
  const front = rails.find((r) => r.angle === angle);
  if (!front) return;
  for (const at of [0.06, front.length - 0.06]) {
    f.fins.push(onEdge(front, at - 0.04, at + 0.04, level, top, 0.32, -0.16, floor));
  }
}

function addFloor(f: Facade, plate: FloorPlate, style: FacadeStyle, level: number, height: number, floor: number) {
  const top = level + height - SLAB;
  const overhang = style === "MODERN_CONCRETE" ? 0.18 : 0.5;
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
    addFins(f, b.rails, front.angle, level, top, floor);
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

const LOUNGE_HEIGHT = 4.6;

const grow = (r: Rect, by: number): Rect => ({
  x0: r.x0 - by,
  z0: r.z0 - by,
  x1: r.x1 + by,
  z1: r.z1 + by,
});

/** A glazed sky lounge under a lit canopy, ringed by a pergola, above a planted roof terrace. */
function addCrown(f: Facade, layout: TowerLayout) {
  const roof = layout.plates[layout.plateOfFloor[layout.floors - 1]];
  const top = layout.height;
  for (const h of roof.homes) f.slabs.push(rectPart(h.rect, top - SLAB / 2, SLAB, 0, 0.6));
  f.slabs.push(rectPart(roof.core, top - SLAB / 2, SLAB, 0));
  for (const e of roof.edges) {
    if (e.home < 0) continue;
    addRail(f, e, top, 0, 0.1);
    f.strips.push(onEdge(e, 0, e.length, top - SLAB - 0.12, top - SLAB - 0.01, 0.08, 0.46, 0));
    if (e.length > 3) f.planters.push(onEdge(e, 0.8, e.length - 0.8, top, top + 0.55, 0.5, -0.75, 0));
  }

  // Unusual layouts may leave open air around the core, so the lounge needs roof under its corners.
  const onRoof = (x: number, z: number) =>
    roof.homes.some(({ rect: h }) => x >= h.x0 && x <= h.x1 && z >= h.z0 && z <= h.z1);
  const supported = (r: Rect) =>
    onRoof(r.x0, r.z0) && onRoof(r.x1, r.z0) && onRoof(r.x0, r.z1) && onRoof(r.x1, r.z1);
  const lounge = [3.2, 1.6].map((by) => grow(roof.core, by)).find(supported) ?? roof.core;
  const ceiling = top + LOUNGE_HEIGHT;
  for (const side of sidesOf(lounge, 0)) {
    addGlazing(f, side, 0, side.length, top, ceiling, 0, 3, true);
  }
  const canopy = grow(lounge, 1.3);
  f.slabs.push(rectPart(canopy, ceiling + 0.16, 0.32, 0));
  for (const side of sidesOf(canopy, 0)) {
    f.strips.push(onEdge(side, 0.1, side.length - 0.1, ceiling - 0.1, ceiling, 0.1, -0.05, 0));
  }
  f.walls.push(rectPart(roof.core, ceiling + 1.2, 1.8, 0, -1.5));

  // The pergola cantilevers from the canopy, with posts wherever there is roof to stand on.
  const ring = grow(canopy, 2.6);
  for (const side of sidesOf(ring, 0)) {
    f.fins.push(onEdge(side, 0, side.length, ceiling + 0.04, ceiling + 0.32, 0.16, -0.08, 0));
    f.strips.push(onEdge(side, 0.15, side.length - 0.15, ceiling - 0.06, ceiling + 0.035, 0.1, -0.08, 0));
    for (const at of [0.1, side.length / 2, side.length - 0.1]) {
      if (!onRoof(...pointOn(side, at, -0.1))) continue;
      f.fins.push(onEdge(side, at - 0.08, at + 0.08, top, ceiling + 0.04, 0.16, -0.1, 0));
    }
    const blades = Math.round((side.length - 5.2) / 0.75);
    for (let i = 0; i <= blades; i++) {
      const at = 2.6 + ((side.length - 5.2) * i) / blades;
      f.fins.push(onEdge(side, at - 0.03, at + 0.03, ceiling + 0.08, ceiling + 0.28, 2.6, -1.3, 0));
    }
  }
}

const emptyFacade = (): Facade => ({
  glass: [],
  slabs: [],
  balconySlabs: [],
  walls: [],
  frames: [],
  railGlass: [],
  railCaps: [],
  uplights: [],
  strips: [],
  fins: [],
  planters: [],
});

/** An opening in a home's walls, between two points in the world. */
export interface WorldOpening {
  a: Vec2;
  b: Vec2;
  sill: number;
  height: number;
}

/** How far the skin stands off the tower's edge, clear of the home's own walls. */
const CLAD = 0.2;

/**
 * The tower's own skin for an opened home, which would otherwise show bare walls among its
 * neighbours. It covers everything but the home's real doors and windows.
 */
export function cladHome(layout: TowerLayout, floor: number, centre: Vec2, style: FacadeStyle, openings: WorldOpening[]): Facade {
  const f = emptyFacade();
  const plate = layout.plates[layout.plateOfFloor[floor - 1]];
  const index = plate.homes.findIndex(
    ({ rect: r }) => Math.hypot((r.x0 + r.x1) / 2 - centre[0], (r.z0 + r.z1) / 2 - centre[1]) < 0.1,
  );
  const level = floorLevel(layout, floor);
  const top = level + layout.floorHeight - SLAB;
  const id = floor * 16 + index;
  for (const flush of plate.edges.filter((e) => e.home === index)) {
    const e = { ...flush, a: pointOn(flush, 0, CLAD), b: pointOn(flush, flush.length, CLAD) };
    const skin = (from: number, to: number, y0: number, y1: number) => {
      if (to - from < 0.1 || y1 - y0 < 0.1) return;
      if (style === "MODERN_CONCRETE") f.walls.push(onEdge(e, from, to, y0, y1, 0.04, -0.06, floor));
      else addGlazing(f, e, from, to, y0, y1, floor, id);
    };
    const [ux, uz] = [(flush.b[0] - flush.a[0]) / flush.length, (flush.b[1] - flush.a[1]) / flush.length];
    const along = ([x, z]: Vec2) => (x - flush.a[0]) * ux + (z - flush.a[1]) * uz;
    const isOn = ([x, z]: Vec2) => Math.abs((x - flush.a[0]) * uz - (z - flush.a[1]) * ux) < 0.25;
    let at = 0;
    openings
      .filter((o) => isOn(o.a) && isOn(o.b))
      .map((o) => ({ ...o, from: Math.min(along(o.a), along(o.b)), to: Math.max(along(o.a), along(o.b)) }))
      .filter((o) => o.to > 0 && o.from < flush.length)
      .sort((p, q) => p.from - q.from)
      .forEach((o) => {
        skin(at, o.from, level, top);
        skin(o.from, o.to, level, level + o.sill);
        skin(o.from, o.to, level + o.sill + o.height, top);
        at = o.to;
      });
    skin(at, flush.length, level, top);
  }
  for (const b of plate.balconies.filter((balcony) => balcony.home === index)) addFins(f, b.rails, plate.homes[index].angle, level, top, floor);
  return f;
}

/** Every repeated piece of the tower, ready to draw as instances. */
export function buildFacade(layout: TowerLayout, style: FacadeStyle): Facade {
  const f = emptyFacade();

  // Lobby: tall glass set back under the first floor, so the tower appears to float.
  const ground = layout.plates[layout.plateOfFloor[0]];
  for (const e of ground.edges) {
    if (e.home < 0) f.walls.push(onEdge(e, 0, e.length, 0, PODIUM_HEIGHT - SLAB, WALL, -WALL / 2, 0));
    else addGlazing(f, e, 0, e.length, 0.1, PODIUM_HEIGHT - SLAB, 0, 0, true);
  }

  layout.plateOfFloor.forEach((index, i) => {
    addFloor(f, layout.plates[index], style, floorLevel(layout, i + 1), layout.floorHeight, i + 1);
  });

  addCrown(f, layout);
  return f;
}
