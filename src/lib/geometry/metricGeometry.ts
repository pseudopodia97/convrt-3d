import { BoxGeometry, PlaneGeometry } from "three";

/** Box whose UVs are in meters, so textures keep their real-world size on any wall. */
export function metricBox(width: number, height: number, depth: number) {
  const geometry = new BoxGeometry(width, height, depth);
  const uv = geometry.attributes.uv;
  // Face order: +X, -X, +Y, -Y, +Z, -Z, with four vertices each.
  const sizes = [
    [depth, height],
    [depth, height],
    [width, depth],
    [width, depth],
    [width, height],
    [width, height],
  ];
  sizes.forEach(([u, v], face) => {
    for (let i = face * 4; i < face * 4 + 4; i++) uv.setXY(i, uv.getX(i) * u, uv.getY(i) * v);
  });
  return geometry;
}

/** Horizontal plane facing up, with UVs in meters. */
export function metricFloor(width: number, depth: number) {
  const geometry = new PlaneGeometry(width, depth).rotateX(-Math.PI / 2);
  const uv = geometry.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * width, uv.getY(i) * depth);
  return geometry;
}
