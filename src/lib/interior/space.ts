import { onWall, wallLength } from "@/lib/geometry/homePlacement";
import type { FurnitureItem, Wall } from "@/types/project";

/** Room round a piece of furniture, in meters from its middle to the face of each wall. */
export interface Space {
  left: number;
  right: number;
  back: number;
  /** Floor to ceiling. */
  height: number;
}

/** Walls of a plan share one height. */
export const ceilingHeight = (walls: Wall[]) => (walls.length ? Math.max(...walls.map((w) => w.height)) : 2.7);

/** What stands round a piece facing +Z, so it can reach its walls without going through them. */
export function spaceAround(item: FurnitureItem, walls: Wall[]): Space {
  const [px, , py] = item.position;
  const [cos, sin] = [Math.cos(item.rotationY), Math.sin(item.rotationY)];
  const reach = (x: number, z: number) => {
    const [dx, dy] = [x * cos + z * sin, z * cos - x * sin];
    let nearest = Infinity;
    for (const w of walls) {
      const length = wallLength(w);
      const [ux, uy] = [(w.end[0] - w.start[0]) / length, (w.end[1] - w.start[1]) / length];
      const across = dx * uy - dy * ux;
      if (Math.abs(across) < 0.3) continue;
      const [ox, oy] = [w.start[0] - px, w.start[1] - py];
      const distance = (ox * uy - oy * ux) / across;
      const hit = distance * (dx * ux + dy * uy) - (ox * ux + oy * uy);
      if (distance > 0 && hit > -0.01 && hit < length + 0.01) nearest = Math.min(nearest, distance - w.thickness / 2 / Math.abs(across));
    }
    return nearest;
  };
  return { left: reach(-1, 0), right: reach(1, 0), back: reach(0, -1), height: ceilingHeight(walls) };
}

/** Points on a wall between which a piece's footprint stands against it, or null if it stands clear. */
export function spanOnWall(item: FurnitureItem, [x0, x1, z0, z1]: readonly number[], wall: Wall, left: number, within: number): [number, number] | null {
  const [cos, sin] = [Math.cos(item.rotationY), Math.sin(item.rotationY)];
  const [ax, ay] = onWall(wall, 0);
  const [bx, by] = onWall(wall, 1);
  const spots = [[x0, z0], [x1, z0], [x0, z1], [x1, z1]].map(([x, z]) => {
    const [px, py] = [item.position[0] + x * cos + z * sin - ax, item.position[2] - x * sin + z * cos - ay];
    const [ux, uy] = [bx - ax, by - ay];
    return { along: px * ux + py * uy, off: left * (px * uy - py * ux) - wall.thickness / 2 };
  });
  const off = spots.map((s) => s.off);
  if (Math.max(...off) < 0 || Math.min(...off) > within) return null;
  const along = spots.map((s) => s.along);
  return [Math.min(...along), Math.max(...along)];
}
