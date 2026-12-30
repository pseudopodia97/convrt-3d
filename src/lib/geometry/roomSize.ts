import type { Vec2 } from "@/types/project";
import { polygonArea, SQFT_PER_SQM } from "./polygon";

const FEET = 3.28084;

/** Metres first, then feet and inches, as Indian floor plans give both. */
export function formatLength(metres: number) {
  const inches = Math.round(metres * FEET * 12);
  return `${metres.toFixed(1)} m (${Math.floor(inches / 12)}′${inches % 12}″)`;
}

/** Width and depth for rectangular rooms; other shapes only have a meaningful area. */
export function roomSize(polygon: Vec2[]) {
  const xs = polygon.map((p) => p[0]);
  const ys = polygon.map((p) => p[1]);
  const width = Math.max(...xs) - Math.min(...xs);
  const depth = Math.max(...ys) - Math.min(...ys);
  const area = polygonArea(polygon);
  const label =
    area > width * depth * 0.99
      ? `${width.toFixed(1)} × ${depth.toFixed(1)} m`
      : `${Math.round(area * SQFT_PER_SQM)} sq ft`;
  return { width, depth, area, label };
}
