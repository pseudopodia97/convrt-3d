import {
  BufferAttribute,
  CylinderGeometry,
  Euler,
  Matrix4,
  PlaneGeometry,
  Quaternion,
  SphereGeometry,
  Vector3,
  type BufferGeometry,
} from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { metricBox } from "@/lib/geometry/metricGeometry";
import { pillowGeometry } from "@/lib/geometry/pillowGeometry";
import type { PbrMaterials } from "@/lib/materials/pbrPresets";
import type { Vec3 } from "@/types/project";

export type MaterialName = keyof PbrMaterials;

interface Placing {
  /** Euler angles in radians. */
  rot?: Vec3;
}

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
      const [du, dv] = [(this.count * 0.137) % 1, (this.count * 0.381) % 1];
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
      ? metricUv(new RoundedBoxGeometry(w, h, d, 2, Math.min(radius, Math.min(w, h, d) / 2.01)))
      : metricBox(w, h, d);
    return this.add(material, geometry, at, placing);
  }

  /** Upright cylinder centred on `at`. */
  rod(material: MaterialName, radius: number, height: number, at: Vec3, { top = radius, sides = 20, ...placing }: Placing & { top?: number; sides?: number } = {}) {
    const geometry = new CylinderGeometry(top, radius, height, sides);
    const { uv } = geometry.attributes;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * radius * 6.283, uv.getY(i) * height);
    return this.add(material, geometry, at, placing);
  }

  ball(material: MaterialName, radius: number, at: Vec3) {
    return this.add(material, new SphereGeometry(radius, 28, 18), at);
  }

  pillow(material: MaterialName, [w, h, t]: Vec3, at: Vec3, rot: Vec3, seed = 0) {
    return this.add(material, pillowGeometry(w, h, t, seed, 18), at, { rot });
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
