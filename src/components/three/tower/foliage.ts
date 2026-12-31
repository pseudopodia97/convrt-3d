import { BufferAttribute, IcosahedronGeometry, Vector3 } from "three";
import { mergeGeometries, mergeVertices } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { seeded } from "@/lib/materials/proceduralTextures";

/** A leafy clump about one unit across: overlapping lumpy balls. */
export function clump(seed: number, lumps: number, detail = 3) {
  const random = seeded(seed);
  const balls = Array.from({ length: lumps }, (_, i) => {
    const ball = mergeVertices(new IcosahedronGeometry(1, detail).deleteAttribute("uv").deleteAttribute("normal"));
    const at = ball.attributes.position as BufferAttribute;
    const v = new Vector3();
    const [a, b, c] = [random() * 9, random() * 9, random() * 9];
    for (let k = 0; k < at.count; k++) {
      v.fromBufferAttribute(at, k);
      const bump = Math.sin(v.x * 9 + a) * Math.sin(v.y * 11 + b) * Math.sin(v.z * 10 + c);
      v.multiplyScalar(1 + bump * 0.22 + (random() - 0.5) * 0.12);
      at.setXYZ(k, v.x, v.y, v.z);
    }
    const size = lumps === 1 ? 0.5 : 0.26 + random() * 0.12;
    const turn = (i / lumps) * Math.PI * 2 + random();
    const out = lumps === 1 ? 0 : 0.22 + random() * 0.08;
    ball.scale(size, size * 0.85, size);
    ball.translate(Math.cos(turn) * out, (random() - 0.5) * 0.36, Math.sin(turn) * out);
    ball.computeVertexNormals();
    return ball;
  });
  return mergeGeometries(balls);
}
