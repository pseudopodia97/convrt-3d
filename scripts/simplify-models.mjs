// Thins out downloaded models that carry far more triangles than a room view can show, and drops
// the points no longer used. Safe to re-run: a model already within its share is left alone.
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { MeshoptSimplifier } from "three/examples/jsm/libs/meshopt_simplifier.module.js";

const MODELS = path.join(path.dirname(fileURLToPath(import.meta.url)), "../public/assets/models");
/** Triangles to keep, per mesh, in file order. */
const KEEP = {
  potted_plant_01: [3500, 7000, 2700, 30000],
  dining_chair_02: [9000],
};
const READ = { 5121: Uint8Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array };
const WIDTH = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 };

await MeshoptSimplifier.ready;
for (const [id, keep] of Object.entries(KEEP)) {
  const file = path.join(MODELS, id, `${id}.gltf`);
  const gltf = JSON.parse(await readFile(file, "utf8"));
  const binary = path.join(MODELS, id, gltf.buffers[0].uri);
  const bin = await readFile(binary);
  const values = gltf.accessors.map((a) => {
    const view = gltf.bufferViews[a.bufferView];
    const start = bin.byteOffset + (view.byteOffset ?? 0) + (a.byteOffset ?? 0);
    const Type = READ[a.componentType];
    if (view.byteStride || !Type) throw new Error(`${id}: unexpected layout`);
    return new Type(bin.buffer.slice(start, start + a.count * WIDTH[a.type] * Type.BYTES_PER_ELEMENT));
  });

  let changed = false;
  gltf.meshes.flatMap((mesh) => mesh.primitives).forEach((part, i) => {
    const index = Uint32Array.from(values[part.indices]);
    if (!keep[i] || index.length <= keep[i] * 3 * 1.1) return;
    changed = true;
    const { POSITION, NORMAL } = part.attributes;
    const [fewer] = MeshoptSimplifier.simplifyWithAttributes(index, values[POSITION], 3, values[NORMAL], 3, [0.3, 0.3, 0.3], null, keep[i] * 3, 0.05, []);
    const place = new Map();
    for (const v of fewer) if (!place.has(v)) place.set(v, place.size);
    values[part.indices] = Uint32Array.from(fewer, (v) => place.get(v));
    Object.assign(gltf.accessors[part.indices], { count: fewer.length, componentType: 5125 });
    for (const a of Object.values(part.attributes)) {
      const wide = WIDTH[gltf.accessors[a].type];
      const kept = new values[a].constructor(place.size * wide);
      for (const [from, to] of place) kept.set(values[a].subarray(from * wide, (from + 1) * wide), to * wide);
      values[a] = kept;
      gltf.accessors[a].count = place.size;
    }
    console.log(`${id} ${i}: ${index.length / 3} to ${fewer.length / 3} triangles`);
  });
  if (!changed) continue;

  let at = 0;
  gltf.bufferViews = values.map((v) => {
    const view = { buffer: 0, byteOffset: at, byteLength: v.byteLength };
    at += Math.ceil(v.byteLength / 4) * 4;
    return view;
  });
  gltf.accessors.forEach((a, i) => {
    a.bufferView = i;
    delete a.byteOffset;
  });
  gltf.buffers[0].byteLength = at;
  const out = Buffer.alloc(at);
  values.forEach((v, i) => out.set(new Uint8Array(v.buffer, v.byteOffset, v.byteLength), gltf.bufferViews[i].byteOffset));
  await writeFile(binary, out);
  await writeFile(file, JSON.stringify(gltf, null, 2));
}
