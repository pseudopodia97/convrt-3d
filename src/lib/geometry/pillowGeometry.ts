import { BufferAttribute, BufferGeometry } from "three";
import { mergeVertices } from "three/examples/jsm/utils/BufferGeometryUtils.js";

const GRID = 36;

/** Stuffed cushion facing +Z: full in the middle, pinched at the seams, with pointed corners. */
export function pillowGeometry(width: number, height: number, thickness: number, seed = 0) {
  const position: number[] = [];
  const uv: number[] = [];
  const index: number[] = [];
  for (const side of [1, -1]) {
    const base = position.length / 3;
    for (let j = 0; j <= GRID; j++) {
      for (let i = 0; i <= GRID; i++) {
        // Cosine spacing puts more vertices near the seams, where the curve is tightest.
        const u = -Math.cos((i / GRID) * Math.PI);
        const v = -Math.cos((j / GRID) * Math.PI);
        const x = (u * width * (1 - 0.09 * (1 - v * v))) / 2;
        const y = (v * height * (1 - 0.09 * (1 - u * u))) / 2;
        const fill = Math.max(0, (1 - u * u) * (1 - v * v)) ** 0.42;
        const creases =
          Math.sin(u * 5 + v * 3 + seed) * 0.05 + Math.sin(v * 7 - u * 4 + seed * 2) * 0.035;
        // Weight settles towards the bottom.
        const sag = 1 - 0.12 * v;
        position.push(x, y, (side * thickness * fill * (sag + creases)) / 2);
        uv.push(x, y);
      }
    }
    for (let j = 0; j < GRID; j++) {
      for (let i = 0; i < GRID; i++) {
        const a = base + j * (GRID + 1) + i;
        const [b, c, d] = [a + 1, a + GRID + 1, a + GRID + 2];
        // Split each square through the pillow's corners; the other way, both halves would share a face.
        const falling = i < GRID / 2 === j < GRID / 2;
        const faces = falling ? [a, b, d, a, d, c] : [a, b, c, b, d, c];
        index.push(...(side > 0 ? faces : faces.reverse()));
      }
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(new Float32Array(position), 3));
  geometry.setAttribute("uv", new BufferAttribute(new Float32Array(uv), 2));
  geometry.setIndex(index);
  // Joining the two halves lets the normals run smoothly over the seam.
  const joined = mergeVertices(geometry, 1e-5);
  joined.computeVertexNormals();
  return joined;
}
