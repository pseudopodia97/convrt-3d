import { onWall } from "@/lib/geometry/homePlacement";
import type { FloorPlanTemplate } from "@/types/project";

/** A small drawing of a floor plan. */
export function PlanThumb({ plan }: { plan: Pick<FloorPlanTemplate, "walls" | "openings" | "rooms"> }) {
  const points = [...plan.walls.flatMap((w) => [w.start, w.end]), ...plan.rooms.flatMap((r) => r.polygon)];
  if (!points.length) return <div className="grid h-full place-items-center text-sm text-stone">Nothing drawn yet</div>;
  const [xs, ys] = [points.map((p) => p[0]), points.map((p) => p[1])];
  const [x0, y0] = [Math.min(...xs) - 0.4, Math.min(...ys) - 0.4];
  return (
    <svg aria-hidden viewBox={`${x0} ${y0} ${Math.max(...xs) - x0 + 0.4} ${Math.max(...ys) - y0 + 0.4}`} className="size-full">
      {plan.rooms.map((r) => (
        <polygon key={r.id} points={r.polygon.join(" ")} className={r.roomType === "BALCONY" ? "fill-gold/20" : "fill-ivory/10"} />
      ))}
      {plan.walls.map((w) => (
        <line key={w.id} x1={w.start[0]} y1={w.start[1]} x2={w.end[0]} y2={w.end[1]} strokeWidth={w.thickness} strokeLinecap="square" className="stroke-ivory" />
      ))}
      {plan.openings.map((o) => {
        const wall = plan.walls.find((w) => w.id === o.wallId);
        if (!wall) return null;
        const [a, b] = [onWall(wall, o.offset), onWall(wall, o.offset + o.width)];
        return <line key={o.id} x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} strokeWidth={wall.thickness + 0.02} className={o.type === "DOOR" ? "stroke-ink" : "stroke-[#7fb2d0]"} />;
      })}
    </svg>
  );
}
