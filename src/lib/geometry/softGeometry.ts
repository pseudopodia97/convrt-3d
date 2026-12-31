import { BoxGeometry, BufferAttribute, BufferGeometry, PlaneGeometry, Vector3 } from "three";
import { mergeVertices } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { Vec3 } from "@/types/project";

/** Slow, uneven rise and fall between about -1 and 1. */
const ripple = (x: number, y: number, seed: number) =>
  Math.sin(x * 5.3 + y * 2.1 + seed) * 0.5 + Math.sin(y * 7.7 - x * 3.1 + seed * 2.3) * 0.3 + Math.sin(x * 13 + y * 11 + seed) * 0.2;

const made = new Map<string, BufferGeometry>();

/** Shapes nothing twice: a home repeats its cushions, and visitors open one home after another. */
export function onlyOnce<A extends unknown[]>(name: string, shape: (...args: A) => BufferGeometry) {
  return (...args: A) => {
    const key = name + JSON.stringify(args);
    const known = made.get(key) ?? shape(...args);
    made.set(key, known);
    // Callers move and merge what they are given.
    return known.clone();
  };
}

/**
 * Upholstered block: rounded edges, faces that swell by `crown` meters and a few creases. Boxes
 * with flat faces are what make furniture look like a drawing.
 */
export const softBox = onlyOnce("soft", ([w, h, d]: Vec3, radius: number, crown: number, seed: number) => {
  // Every home draws a hundred of these, so no finer than the eye can tell.
  const steps = (size: number) => (size < 0.03 ? 2 : size < 0.3 ? 4 : 8);
  const box: BufferGeometry = new BoxGeometry(w, h, d, steps(w), steps(h), steps(d));
  box.deleteAttribute("normal").deleteAttribute("uv");
  const joined = mergeVertices(box, 1e-5);
  const { position } = joined.attributes;
  const half = [w / 2, h / 2, d / 2];
  const r = Math.min(radius, Math.min(...half) / 1.01);
  const p = new Vector3();
  const inner = new Vector3();
  for (let i = 0; i < position.count; i++) {
    p.fromBufferAttribute(position, i);
    // More vertices near the edges, where the curve is tightest.
    const at = p.toArray().map((v, k) => Math.sin(((v / half[k]) * Math.PI) / 2));
    p.fromArray(at.map((v, k) => v * half[k]));
    inner.fromArray(p.toArray().map((v, k) => Math.max(r - half[k], Math.min(half[k] - r, v))));
    p.sub(inner);
    if (p.lengthSq() > 0) p.setLength(r);
    p.add(inner);
    const out = at.map((v, k) => {
      const [a, b] = [at[(k + 1) % 3], at[(k + 2) % 3]];
      const swell = (1 - a * a) * (1 - b * b);
      const crease = crown * 0.35 * ripple(p.x, p.y + p.z, seed);
      return Math.sign(v) * Math.abs(v) ** 3 * swell * (crown + crease);
    });
    position.setXYZ(i, p.x + out[0], p.y + out[1], p.z + out[2]);
  }
  joined.computeVertexNormals();
  // Each triangle takes its pattern from one side, or the weave would smear round the edges.
  const block = joined.toNonIndexed();
  const at = block.attributes.position;
  const uv = new Float32Array(at.count * 2);
  const [a, b, c] = [new Vector3(), new Vector3(), new Vector3()];
  for (let i = 0; i < at.count; i += 3) {
    a.fromBufferAttribute(at, i);
    b.fromBufferAttribute(at, i + 1).sub(a);
    c.fromBufferAttribute(at, i + 2).sub(a);
    const [nx, ny, nz] = b.cross(c).toArray().map(Math.abs);
    for (let k = i; k < i + 3; k++) {
      uv[k * 2] = nx > ny && nx > nz ? at.getZ(k) : at.getX(k);
      uv[k * 2 + 1] = ny > nx && ny > nz ? at.getZ(k) : at.getY(k);
    }
  }
  block.setAttribute("uv", new BufferAttribute(uv, 2));
  return block;
});

/** Follows a flat top and then a rounded edge down: how far out, and how far down. */
function overEdge(along: number, half: number, round: number): [out: number, drop: number] {
  const past = along - (half - round);
  if (past <= 0) return [along, 0];
  const turn = (round * Math.PI) / 2;
  if (past < turn) return [half - round + round * Math.sin(past / round), round * (1 - Math.cos(past / round))];
  return [half, round + past - turn];
}

export interface Drape {
  /** Flat part, across X and from z = 0 towards +Z. */
  width: number;
  length: number;
  /** How far the cloth hangs down at -X, at +X and at the far end. */
  hang: Vec3;
  round?: number;
  /** Height of the loose waves on top. */
  loose?: number;
  seed?: number;
}

/** Cloth laid over an edge, such as a throw on a bed: it falls in folds and gathers at corners. */
export const drapedCloth = onlyOnce("drape", ({ width, length, hang: [left, right, end], round = 0.05, loose = 0.006, seed = 0 }: Drape) => {
  const [across, down] = [width + left + right, length + end];
  const [nx, nz] = [Math.ceil(across / 0.055), Math.ceil(down / 0.055)];
  const cloth = new PlaneGeometry(1, 1, nx, nz);
  const { position, uv } = cloth.attributes;
  for (let i = 0; i < position.count; i++) {
    const s = (position.getX(i) + 0.5) * across - left - width / 2;
    const t = (0.5 - position.getY(i)) * down;
    const [ox, dx] = overEdge(Math.abs(s), width / 2, round);
    const [oz, dz] = end ? overEdge(t, length, round) : [t, 0];
    const drop = Math.max(dx, dz);
    // Spare cloth at a corner sticks out as one soft fold.
    const spare = Math.min(dx, dz) * 0.14;
    const fold = Math.min(1, drop / 0.2) * 0.012;
    const side = dx > 0 ? fold * (1 + Math.sin(t * 23 + Math.sin(t * 7 + seed) * 2 + seed)) : 0;
    const foot = dz > 0 ? fold * (1 + Math.sin(s * 21 + Math.sin(s * 6 + seed) * 2 + seed)) : 0;
    const flat = Math.max(0, 1 - drop / 0.05);
    position.setXYZ(i, Math.sign(s) * (ox + side + spare), -drop + spare + flat * loose * (1 + ripple(s, t, seed)), oz + foot + spare);
    uv.setXY(i, s, t);
  }
  cloth.computeVertexNormals();
  return cloth;
});

/** Distance between the folds of a curtain. */
const PLEAT = 0.13;

/** Hanging curtain facing +Z, centred on x = 0 with its foot at y = 0. No two folds are alike. */
export function curtainGeometry(width: number, height: number, depth: number, seed = 0, pleat = PLEAT) {
  const cloth = new PlaneGeometry(width, height, Math.max(8, Math.ceil(width / (pleat / 7))), 4);
  cloth.translate(0, height / 2, 0);
  const { position } = cloth.attributes;
  for (let i = 0; i < position.count; i++) {
    const [x, y] = [position.getX(i), position.getY(i) / height];
    const phase = (x / pleat) * Math.PI * 2 + 0.7 * Math.sin(x * 4 + seed) + (1 - y) * 0.6 * Math.sin(x * 9 + seed * 2);
    // Pinched into tidy pleats at the top, fuller and less even towards the floor.
    const full = 0.7 + 0.3 * (1 - y) + 0.25 * (1 - y) * Math.sin(x * 7 + seed);
    position.setZ(i, Math.sin(phase) * depth * full);
    position.setX(i, x + Math.cos(phase) * depth * 0.25 * full);
  }
  cloth.computeVertexNormals();
  return cloth;
}

/** One leaf growing from the origin along +Y, bending towards +Z. */
export function leafGeometry(length: number, width: number, bend: number) {
  const steps = 2;
  const points: number[] = [];
  const index: number[] = [];
  let [y, z] = [0, 0];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const half = (width / 2) * Math.sin(Math.PI * Math.min(0.98, t * 0.92 + 0.06)) ** 0.8;
    // Slightly folded along the middle, so the two halves catch the light differently.
    points.push(-half, y, z + half * 0.35, 0, y, z, half, y, z + half * 0.35);
    y += (length / steps) * Math.cos(bend * t);
    z += (length / steps) * Math.sin(bend * t);
    if (i === steps) break;
    const a = i * 3;
    for (const k of [a, a + 1]) index.push(k, k + 1, k + 3, k + 1, k + 4, k + 3);
  }
  const leaf = new BufferGeometry();
  leaf.setAttribute("position", new BufferAttribute(new Float32Array(points), 3));
  leaf.setAttribute("uv", new BufferAttribute(new Float32Array((points.length / 3) * 2), 2));
  leaf.setIndex(index);
  leaf.computeVertexNormals();
  return leaf;
}
