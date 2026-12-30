import { expect, test } from "vitest";
import { pillowGeometry } from "./pillowGeometry";

test("a pillow is a closed shape whose faces point outwards", () => {
  const geometry = pillowGeometry(0.5, 0.48, 0.2);
  const p = geometry.attributes.position;
  const index = geometry.index!;
  let volume = 0;
  const edges = new Map<string, number>();
  for (let i = 0; i < index.count; i += 3) {
    const [a, b, c] = [index.getX(i), index.getX(i + 1), index.getX(i + 2)];
    const [ax, ay, az] = [p.getX(a), p.getY(a), p.getZ(a)];
    const [bx, by, bz] = [p.getX(b), p.getY(b), p.getZ(b)];
    const [cx, cy, cz] = [p.getX(c), p.getY(c), p.getZ(c)];
    volume += (ax * (by * cz - bz * cy) + ay * (bz * cx - bx * cz) + az * (bx * cy - by * cx)) / 6;
    for (const [u, v] of [[a, b], [b, c], [c, a]]) {
      const key = u < v ? `${u}-${v}` : `${v}-${u}`;
      edges.set(key, (edges.get(key) ?? 0) + 1);
    }
  }
  expect(volume).toBeGreaterThan(0.01);
  expect([...edges.values()].every((n) => n === 2)).toBe(true);
  geometry.computeBoundingBox();
  expect(geometry.boundingBox!.max.z).toBeLessThan(0.15);
});
