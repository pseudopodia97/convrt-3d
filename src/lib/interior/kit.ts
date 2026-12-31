import {
  Box3,
  BufferAttribute,
  CatmullRomCurve3,
  CylinderGeometry,
  Euler,
  LatheGeometry,
  Matrix4,
  PlaneGeometry,
  Quaternion,
  SphereGeometry,
  TubeGeometry,
  Vector2,
  Vector3,
  type BufferGeometry,
} from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { metricBox } from "@/lib/geometry/metricGeometry";
import { pillowGeometry } from "@/lib/geometry/pillowGeometry";
import { drapedCloth, leafGeometry, onlyOnce, softBox, type Drape } from "@/lib/geometry/softGeometry";
import type { PbrMaterials } from "@/lib/materials/pbrPresets";
import { SLAB } from "@/lib/materials/proceduralTextures";
import type { Vec3 } from "@/types/project";

export type MaterialName = keyof PbrMaterials;

/** Slabs of the marble picture, by column and row from its lower left, with a vein across the middle. */
const VEINED = [[2, 2], [1, 1], [3, 2], [0, 1], [2, 0]];

interface Placing {
  /** Euler angles in radians. */
  rot?: Vec3;
}

const pillow = onlyOnce("pillow", pillowGeometry);

/** UVs in meters, taken from whichever way each corner mostly faces. */
function metricUv(geometry: BufferGeometry) {
  const { position, normal, uv } = geometry.attributes;
  for (let i = 0; i < position.count; i++) {
    const [nx, ny, nz] = [Math.abs(normal.getX(i)), Math.abs(normal.getY(i)), Math.abs(normal.getZ(i))];
    const u = nx > ny && nx > nz ? position.getZ(i) : position.getX(i);
    const v = ny > nx && ny > nz ? position.getZ(i) : position.getY(i);
    uv.setXY(i, u, v);
  }
  return geometry;
}

/** The veneer's grain runs along V. Turns it to run along a board's longest side. */
function alongGrain(geometry: BufferGeometry, [w, h, d]: Vec3) {
  if (h >= w && h >= d) return geometry;
  const { normal, uv } = geometry.attributes;
  for (let i = 0; i < uv.count; i++) {
    const [nx, ny, nz] = [Math.abs(normal.getX(i)), Math.abs(normal.getY(i)), Math.abs(normal.getZ(i))];
    const facesX = nx > ny && nx > nz;
    if (w >= d ? !facesX : facesX) uv.setXY(i, uv.getY(i), uv.getX(i));
  }
  return geometry;
}

/**
 * Collects simple shapes and merges them into one geometry per material, so a furnished home
 * draws in about twenty calls however many pieces it has.
 */
export class Kit {
  private parts = new Map<MaterialName, BufferGeometry[]>();
  private frame = new Matrix4();
  private count = 0;

  /** Runs `draw` with the origin moved to `at` and turned about Y. */
  place(at: Vec3, turn: number, draw: () => void) {
    const outer = this.frame.clone();
    this.frame.multiply(new Matrix4().makeRotationY(turn).setPosition(...at));
    draw();
    this.frame.copy(outer);
    return this;
  }

  add(material: MaterialName, source: BufferGeometry, at: Vec3, { rot }: Placing = {}, shiftGrain = true) {
    const geometry = source.index ? source.toNonIndexed() : source;
    for (const name of Object.keys(geometry.attributes)) {
      if (name !== "position" && name !== "normal" && name !== "uv") geometry.deleteAttribute(name);
    }
    geometry.clearGroups();
    if (shiftGrain) {
      // So neighbouring doors and slats don't share identical grain.
      this.count += 1;
      const uv = geometry.attributes.uv as BufferAttribute;
      let [du, dv] = [(this.count * 0.137) % 1, (this.count * 0.381) % 1];
      if (material === "worktop") {
        // Cut from the middle of a well-veined slab, so no joint falls across a top that fits in one.
        const [column, row] = VEINED[this.count % VEINED.length];
        const { min, max } = new Box3().setFromBufferAttribute(uv);
        du = SLAB * (column + 0.5) - (min.x + max.x) / 2;
        dv = SLAB * (row + 0.5) - (min.y + max.y) / 2;
      }
      for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) + du, uv.getY(i) + dv);
    }
    const turn = new Quaternion();
    if (rot) turn.setFromEuler(new Euler(...rot));
    const local = new Matrix4().compose(new Vector3(...at), turn, new Vector3(1, 1, 1));
    geometry.applyMatrix4(local.premultiply(this.frame));
    const list = this.parts.get(material);
    if (list) list.push(geometry);
    else this.parts.set(material, [geometry]);
    return this;
  }

  /** Box centred on `at`. A radius softens its edges. */
  box(material: MaterialName, [w, h, d]: Vec3, at: Vec3, { radius = 0, ...placing }: Placing & { radius?: number } = {}) {
    const geometry = radius
      ? metricUv(new RoundedBoxGeometry(w, h, d, radius < 0.01 ? 1 : 2, Math.min(radius, Math.min(w, h, d) / 2.01)))
      : metricBox(w, h, d);
    return this.add(material, material === "oakPanel" ? alongGrain(geometry, [w, h, d]) : geometry, at, placing);
  }

  /** Upholstered block with swelling faces, for cushions and mattresses. */
  soft(material: MaterialName, size: Vec3, at: Vec3, { radius = 0.06, crown = 0.015, seed = 0, ...placing }: Placing & { radius?: number; crown?: number; seed?: number } = {}) {
    return this.add(material, softBox(size, radius, crown, seed), at, placing);
  }

  /** Cloth lying on a surface at `at`, running towards +Z and hanging over its edges. */
  drape(material: MaterialName, cloth: Drape, at: Vec3, rot?: Vec3) {
    return this.add(material, drapedCloth(cloth), at, { rot });
  }

  /** Turned piece standing on `at`: `profile` lists [radius, height] from the foot up. */
  turned(material: MaterialName, profile: [radius: number, height: number][], at: Vec3, { sides = 28, ...placing }: Placing & { sides?: number } = {}) {
    const geometry = new LatheGeometry(profile.map(([r, y]) => new Vector2(r, y)), sides);
    const wide = Math.max(...profile.map(([r]) => r)) * 6.283;
    const { uv, position } = geometry.attributes;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * wide, position.getY(i));
    return this.add(material, geometry, at, placing);
  }

  /** Round bar bent smoothly through some points. */
  tube(material: MaterialName, points: Vec3[], radius: number, { closed = false, sides = 8, steps = 4 } = {}) {
    const curve = new CatmullRomCurve3(points.map((p) => new Vector3(...p)), closed, "catmullrom", 0.15);
    return this.add(material, new TubeGeometry(curve, points.length * steps, radius, sides, closed), [0, 0, 0]);
  }

  leaf(material: MaterialName, length: number, width: number, bend: number, at: Vec3, rot: Vec3) {
    return this.add(material, leafGeometry(length, width, bend), at, { rot }, false);
  }

  /** Sheet standing on a wall, whose pattern lines up with its neighbours'. Spans are in meters. */
  sheet(material: MaterialName, [x0, x1]: [number, number], [y0, y1]: [number, number], z: number, depth: number) {
    const geometry = metricBox(x1 - x0, y1 - y0, depth);
    const { uv, position } = geometry.attributes;
    const [cx, cy] = [(x0 + x1) / 2, (y0 + y1) / 2];
    for (let i = 0; i < uv.count; i++) uv.setXY(i, position.getX(i) + cx, position.getY(i) + cy);
    return this.add(material, geometry, [cx, cy, z], {}, false);
  }

  /** Upright cylinder centred on `at`. */
  rod(material: MaterialName, radius: number, height: number, at: Vec3, { top = radius, sides = 20, ...placing }: Placing & { top?: number; sides?: number } = {}) {
    const geometry = new CylinderGeometry(top, radius, height, sides);
    const { uv } = geometry.attributes;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * radius * 6.283, uv.getY(i) * height);
    return this.add(material, geometry, at, placing);
  }

  ball(material: MaterialName, radius: number, at: Vec3) {
    return this.add(material, new SphereGeometry(radius, 24, 14), at);
  }

  pillow(material: MaterialName, [w, h, t]: Vec3, at: Vec3, rot: Vec3, seed = 0) {
    return this.add(material, pillow(w, h, t, seed, 12), at, { rot });
  }

  /** Flat card facing +Z whose picture fills it once. */
  card(material: MaterialName, w: number, h: number, at: Vec3, rot?: Vec3) {
    return this.add(material, new PlaneGeometry(w, h), at, { rot }, false);
  }

  build(): { material: MaterialName; geometry: BufferGeometry }[] {
    return [...this.parts].map(([material, list]) => {
      const geometry = mergeGeometries(list);
      list.forEach((g) => g.dispose());
      return { material, geometry };
    });
  }
}
