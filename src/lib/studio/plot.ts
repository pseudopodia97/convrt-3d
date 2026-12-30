import { buildTowerLayout, type TowerProject } from "@/lib/geometry/towerLayout";

/** Says so when the tower, which is centred on its plot, sticks out of it. */
export function plotWarning(project: TowerProject) {
  const { bounds: b } = buildTowerLayout(project);
  const [width, depth] = [2 * Math.max(-b.x0, b.x1), 2 * Math.max(-b.z0, b.z1)];
  const fits = width <= project.site.plotWidthM && depth <= project.site.plotDepthM;
  return fits ? null : `The tower needs a plot of at least ${Math.ceil(width)} × ${Math.ceil(depth)} m.`;
}
