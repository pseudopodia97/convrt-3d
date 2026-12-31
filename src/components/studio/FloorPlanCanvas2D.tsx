"use client";

import type Konva from "konva";
import { Maximize, Minus, Plus } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { Arc, Circle, Group, Image as Picture, Layer, Line, Rect, Shape, Stage, Text } from "react-konva";
import { doorSwing, SLIDING, wallLength } from "@/lib/geometry/homePlacement";
import {
  addRoom,
  addWall,
  GRID,
  hitTest,
  isTangled,
  moveAll,
  moveCorner,
  moveRoomCorner,
  newId,
  nudge,
  openingAt,
  roomCentre,
  sizeOf,
  snapPoint,
  type Drawing,
  type Selection,
  type Snap,
} from "@/lib/studio/planGeometry";
import type { PlanDraft } from "@/lib/studio/plan";
import { useStudioStore } from "@/store/useStudioStore";
import type { Opening, RoomType, Vec2, Wall } from "@/types/project";

const PAPER = "#f1ece2";
const INK = "#2b2723";
const GOLD = "#a3702a";
const TINT: Record<RoomType, string> = {
  LIVING: "#d9c08c",
  KITCHEN: "#d8a98a",
  DINING: "#dcb487",
  BEDROOM: "#9fb3c8",
  BATHROOM: "#93c1bd",
  BALCONY: "#aec48f",
};
/** Screen distances, in pixels. */
const REACH = 10;
const DRAG_FROM = 4;
const ZOOM = { min: 8, max: 400 };

interface View {
  x: number;
  y: number;
  /** Pixels to a meter. */
  zoom: number;
}

type Drag =
  | { kind: "pan"; from: Vec2; view: View; moved: boolean; pick: Selection | null }
  | { kind: "corner"; at: Vec2; room?: { id: string; index: number }; base: PlanDraft }
  | { kind: "part"; from: Vec2; screen: Vec2; moved: boolean; part: Selection; base: PlanDraft }
  | { kind: "image"; from: Vec2 };

let steps = 0;

function fit(plan: Drawing, size: { width: number; height: number }, image: { width: number; height: number } | null): View {
  const points = [
    ...plan.walls.flatMap((w) => [w.start, w.end]),
    ...plan.rooms.flatMap((r) => r.polygon),
    ...(image ? [[0, 0], [image.width, image.height]] : []),
  ];
  const all = points.length ? points : [[0, 0], [14, 11]];
  const [xs, ys] = [all.map((p) => p[0]), all.map((p) => p[1])];
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  // Room for the toolbar above and the labels round the plan.
  const zoom = Math.min(ZOOM.max, Math.max(ZOOM.min, Math.min((size.width - 64) / (x1 - x0 || 1), (size.height - 168) / (y1 - y0 || 1))));
  return { zoom, x: size.width / 2 - ((x0 + x1) / 2) * zoom, y: size.height / 2 + 24 - ((y0 + y1) / 2) * zoom };
}

function useImage(url: string | undefined) {
  const [image, setImage] = useState<{ url: string; element: HTMLImageElement } | null>(null);
  useEffect(() => {
    if (!url) return;
    const element = new Image();
    element.onload = () => setImage({ url, element });
    element.src = url;
    return () => void (element.onload = null);
  }, [url]);
  return image?.url === url ? image?.element : undefined;
}

export interface CanvasProps {
  roomType: RoomType;
  thickness: number;
  height: number;
  imageOpacity: number;
  /** Two points picked on the image, for setting its scale. */
  onMeasure: (meters: number) => void;
  onProblem: (text: string) => void;
}

/** The drawing board: walls, doors, windows, rooms and furniture, over the traced image. */
export default function FloorPlanCanvas2D({ roomType, thickness, height, imageOpacity, onMeasure, onProblem }: CanvasProps) {
  const plan = useStudioStore((s) => s.plan);
  const planId = useStudioStore((s) => s.id);
  const tool = useStudioStore((s) => s.tool);
  const selection = useStudioStore((s) => s.selection);
  const { edit, endStep, select } = useStudioStore.getState();

  const image = useImage(plan.sourceImageUrl);
  const imageSize = useMemo(
    () => (image ? { width: image.naturalWidth / plan.scalePixelsPerMeter, height: image.naturalHeight / plan.scalePixelsPerMeter } : null),
    [image, plan.scalePixelsPerMeter],
  );

  const [size, setSize] = useState<{ width: number; height: number } | null>(null);
  const [view, setView] = useState<View | null>(null);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!box.current) return;
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      if (width && height) setSize({ width, height });
    });
    observer.observe(box.current);
    return () => observer.disconnect();
  }, []);

  // Fits the plan when it opens, when the space changes, and when an image arrives.
  const fitted = `${planId} ${size?.width} ${size?.height} ${image?.src} ${image && plan.scalePixelsPerMeter}`;
  const [lastFit, setLastFit] = useState("");
  if (size && lastFit !== fitted) {
    setLastFit(fitted);
    setView(fit(plan, size, imageSize));
  }

  /** Corners placed so far of a wall run, a room outline or a measured line. */
  const [points, setPoints] = useState<Vec2[]>([]);
  const [hover, setHover] = useState<Snap | null>(null);
  const [ghost, setGhost] = useState<Omit<Opening, "id"> | null>(null);
  const [slide, setSlide] = useState<Vec2 | null>(null);
  const [cursor, setCursor] = useState("default");
  const drag = useRef<Drag | null>(null);
  const [lastTool, setLastTool] = useState(tool);
  if (lastTool !== tool) {
    setLastTool(tool);
    setPoints([]);
    setHover(null);
    setGhost(null);
  }

  const finishRoom = (corners: Vec2[]) => {
    if (corners.length < 3) return;
    if (isTangled(corners)) return onProblem("That outline crosses itself. Click the corners in order, going round the room.");
    const { drawing, id } = addRoom(plan, corners, roomType);
    edit(drawing);
    useStudioStore.getState().setTool("select");
    select({ kind: "room", id });
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).closest?.("input, select, textarea, dialog")) return;
      if (e.key === "Escape") {
        if (points.length) setPoints([]);
        else useStudioStore.getState().setTool("select");
      } else if (e.key === "Enter" && points.length) {
        e.preventDefault();
        if (tool === "room") finishRoom(points);
        else setPoints([]);
      } else if (e.key === "Backspace" && points.length) {
        // Takes back the last corner, not a part of the plan.
        e.stopImmediatePropagation();
        setPoints(points.slice(0, -1));
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  });

  const zoomAt = (factor: number, at?: Vec2) =>
    setView((v) => {
      if (!v || !size) return v;
      const [x, y] = at ?? [size.width / 2, size.height / 2];
      const zoom = Math.min(ZOOM.max, Math.max(ZOOM.min, v.zoom * factor));
      return { zoom, x: x - ((x - v.x) * zoom) / v.zoom, y: y - ((y - v.y) * zoom) / v.zoom };
    });

  const pointer = (e: Konva.KonvaEventObject<PointerEvent | WheelEvent>): { screen: Vec2; at: Vec2; reach: number } | null => {
    const p = e.target.getStage()?.getPointerPosition();
    if (!p || !view) return null;
    return { screen: [p.x, p.y], at: [(p.x - view.x) / view.zoom, (p.y - view.y) / view.zoom], reach: REACH / view.zoom };
  };

  /** Ends of the selected wall, or corners of the selected room. */
  const handles: { at: Vec2; room?: { id: string; index: number } }[] = useMemo(() => {
    if (tool !== "select" || !selection) return [];
    if (selection.kind === "wall") {
      const wall = plan.walls.find((w) => w.id === selection.id);
      return wall ? [{ at: wall.start }, { at: wall.end }] : [];
    }
    if (selection.kind !== "room") return [];
    const room = plan.rooms.find((r) => r.id === selection.id);
    return room?.polygon.map((at, index) => ({ at, room: { id: room.id, index } })) ?? [];
  }, [plan, selection, tool]);
  const handleAt = (p: Vec2, reach: number) => handles.find((h) => Math.hypot(h.at[0] - p[0], h.at[1] - p[1]) < reach * 1.2);

  const target = (at: Vec2, reach: number, square: boolean) => {
    // The scale is measured on the image itself, so nothing pulls the points away from it.
    if (tool === "scale") return { point: at, x: null, y: null };
    return snapPoint(at, plan, reach, points.at(-1), square);
  };

  const down = (e: Konva.KonvaEventObject<PointerEvent>) => {
    const p = pointer(e);
    if (!p || !view) return;
    e.evt.preventDefault();
    (document.activeElement as HTMLElement | null)?.blur();
    // On the element Konva listens to, or it would never hear the button being let go.
    e.target.getStage()?.content.setPointerCapture(e.evt.pointerId);
    const pan = (pick: Selection | null): Drag => ({ kind: "pan", from: p.screen, view, moved: false, pick });
    if (e.evt.button !== 0) {
      drag.current = pan(selection);
      return;
    }
    if (tool === "image") {
      drag.current = { kind: "image", from: p.at };
      return;
    }
    if (tool === "select") {
      const handle = handleAt(p.at, p.reach);
      if (handle) {
        drag.current = { kind: "corner", at: handle.at, room: handle.room, base: plan };
        return;
      }
      const hit = hitTest(plan, p.at, p.reach / 2);
      const chosen = hit && selection?.id === hit.id;
      // Walls move only once selected, so moving round a large plan never shifts one by accident.
      if (hit && (hit.kind === "item" || hit.kind === "opening" || (hit.kind === "wall" && chosen))) {
        select(hit);
        drag.current = { kind: "part", from: p.at, screen: p.screen, moved: false, part: hit, base: plan };
      } else drag.current = pan(hit);
      return;
    }
    if (tool === "door" || tool === "window") {
      const opening = openingAt(plan, p.at, p.reach * 1.5, tool === "door" ? "DOOR" : "WINDOW");
      if (opening) edit({ openings: [...plan.openings, { id: newId(tool), ...opening }] });
      else onProblem(`There is no wall here with room for a ${tool}.`);
      return;
    }
    const { point } = target(p.at, p.reach, e.evt.shiftKey);
    const last = points.at(-1);
    const isSame = (q: Vec2 | undefined) => q && Math.hypot(q[0] - point[0], q[1] - point[1]) < 0.02;
    if (tool === "scale") {
      if (last && !isSame(last)) onMeasure(Math.hypot(point[0] - last[0], point[1] - last[1]));
      setPoints(last && points.length < 2 ? [last, point] : [point]);
      return;
    }
    if (tool === "wall") {
      if (!last) return setPoints([point]);
      if (isSame(last)) return setPoints([]); // A second click on the same spot ends the run.
      edit(addWall(plan, last, point, thickness, height));
      return setPoints(isSame(points[0]) ? [] : [...points, point]);
    }
    if (points.length > 2 && isSame(points[0])) return finishRoom(points);
    if (!isSame(last)) setPoints([...points, point]);
  };

  const move = (e: Konva.KonvaEventObject<PointerEvent>) => {
    const p = pointer(e);
    if (!p) return;
    const d = drag.current;
    const far = (from: Vec2) => Math.hypot(p.screen[0] - from[0], p.screen[1] - from[1]) > DRAG_FROM;
    switch (d?.kind) {
      case "pan":
        if (!d.moved && !far(d.from)) return;
        d.moved = true;
        setCursor("grabbing");
        return setView({ ...d.view, x: d.view.x + p.screen[0] - d.from[0], y: d.view.y + p.screen[1] - d.from[1] });
      case "image":
        return setSlide([p.at[0] - d.from[0], p.at[1] - d.from[1]]);
      case "corner": {
        const snap = snapPoint(p.at, d.base, p.reach, undefined, false, d.at);
        setHover(snap);
        const next = d.room ? moveRoomCorner(d.base, d.room.id, d.room.index, snap.point) : moveCorner(d.base, d.at, snap.point);
        // Dragged onto its other end, the wall would vanish and take the drag with it.
        if (next.walls.length === d.base.walls.length) edit(next, `drag ${steps}`);
        return;
      }
      case "part": {
        if (!d.moved && !far(d.screen)) return;
        d.moved = true;
        const by = [p.at[0] - d.from[0], p.at[1] - d.from[1]].map((n) => Math.round(n / GRID) * GRID) as Vec2;
        return edit(nudge(d.base, d.part, by), `drag ${steps}`);
      }
    }
    if (tool === "door" || tool === "window") return setGhost(openingAt(plan, p.at, p.reach * 1.5, tool === "door" ? "DOOR" : "WINDOW"));
    if (tool === "wall" || tool === "room" || tool === "scale") return setHover(target(p.at, p.reach, e.evt.shiftKey));
    if (tool === "image") return setCursor("move");
    const hit = handleAt(p.at, p.reach) ? "handle" : hitTest(plan, p.at, p.reach / 2);
    setCursor(hit === "handle" || (hit && hit.id === selection?.id && hit.kind !== "room") ? "move" : hit ? "pointer" : "grab");
  };

  const up = () => {
    const d = drag.current;
    drag.current = null;
    if (!d) return;
    if (d.kind === "pan") {
      if (!d.moved && tool === "select") select(d.pick);
      return setCursor("default");
    }
    if (d.kind === "image") {
      // Positions are measured from the image's corner, so it is the drawing that really moves.
      const by = slide?.map((n) => Math.round(n / GRID) * GRID) as Vec2 | undefined;
      setSlide(null);
      if (!by || !view || (!by[0] && !by[1])) return;
      edit(moveAll(plan, [-by[0], -by[1]]));
      return setView({ ...view, x: view.x + by[0] * view.zoom, y: view.y + by[1] * view.zoom });
    }
    steps += 1;
    endStep();
    setHover(null);
  };

  const drawing = tool === "wall" || tool === "room" || tool === "scale";
  const px = 1 / (view?.zoom ?? 1);
  const shownPoints = drawing && hover ? [...points, hover.point] : points;
  const last = points.at(-1);

  return (
    <div
      ref={box}
      role="application"
      aria-label="Floor plan drawing"
      className="absolute inset-0 touch-none"
      style={{ background: PAPER, cursor: tool === "select" || tool === "image" ? cursor : "crosshair" }}
      onContextMenu={(e) => e.preventDefault()}
    >
      {size && view && (
        <Stage
          width={size.width}
          height={size.height}
          onPointerDown={down}
          onPointerMove={move}
          onPointerUp={up}
          onPointerCancel={up}
          onPointerLeave={() => {
            if (drag.current) return;
            setHover(null);
            setGhost(null);
          }}
          onDblClick={() => tool === "wall" && setPoints([])}
          onWheel={(e) => {
            e.evt.preventDefault();
            const p = pointer(e);
            if (p) zoomAt(Math.exp(-Math.max(-60, Math.min(60, e.evt.deltaY)) * 0.004), p.screen);
          }}
        >
          <Layer listening={false}>
            <Group x={view.x} y={view.y} scaleX={view.zoom} scaleY={view.zoom}>
              {image && imageSize && (
                <Picture image={image} x={slide?.[0] ?? 0} y={slide?.[1] ?? 0} {...imageSize} opacity={imageOpacity} />
              )}
              <GridLines view={view} size={size} />
              {plan.rooms.map((r) => {
                const chosen = selection?.id === r.id;
                return (
                  <Line
                    key={r.id}
                    points={r.polygon.flat()}
                    closed
                    fill={TINT[r.roomType]}
                    opacity={image ? 0.45 : 0.6}
                    stroke={chosen ? GOLD : INK}
                    strokeWidth={(chosen ? 3 : 1) * px}
                  />
                );
              })}
              {plan.furniture.map((f) => {
                const [x0, x1, z0, z1] = sizeOf(f);
                const chosen = selection?.id === f.id;
                return (
                  <Group key={f.id} x={f.position[0]} y={f.position[2]} rotation={(-f.rotationY * 180) / Math.PI}>
                    <Rect
                      x={x0}
                      y={z0}
                      width={x1 - x0}
                      height={z1 - z0}
                      cornerRadius={0.05}
                      fill={chosen ? "#e8c98f" : "#ffffff"}
                      opacity={f.assetType.endsWith("rug") ? 0.25 : 0.65}
                      stroke={chosen ? GOLD : INK}
                      strokeWidth={(chosen ? 2 : 0.75) * px}
                    />
                    {/* A bar along the back shows which way it faces. */}
                    {!f.assetType.endsWith("rug") && <Rect x={x0} y={z0} width={x1 - x0} height={0.06} fill={chosen ? GOLD : INK} opacity={0.5} />}
                  </Group>
                );
              })}
              {plan.walls.map((w) => (
                <Line
                  key={w.id}
                  points={[...w.start, ...w.end]}
                  stroke={selection?.id === w.id ? GOLD : INK}
                  strokeWidth={Math.max(w.thickness, 2 * px)}
                  lineCap="square"
                />
              ))}
              {plan.openings.map((o) => {
                const wall = plan.walls.find((w) => w.id === o.wallId);
                return wall && <OpeningMark key={o.id} plan={plan} wall={wall} opening={o} color={selection?.id === o.id ? GOLD : INK} px={px} />;
              })}
              {ghost && (() => {
                const wall = plan.walls.find((w) => w.id === ghost.wallId);
                return wall && <OpeningMark plan={plan} wall={wall} opening={{ id: "ghost", ...ghost }} color={GOLD} px={px} />;
              })()}
              {plan.rooms.map((r) => {
                const [x, y] = roomCentre(r.polygon);
                return (
                  <Text
                    key={r.id}
                    x={x - 90 * px}
                    y={y - 8 * px}
                    width={180 * px}
                    align="center"
                    text={r.name}
                    fontSize={13 * px}
                    fontStyle="600"
                    fontFamily="system-ui, sans-serif"
                    fill={INK}
                  />
                );
              })}
              <SideLabels plan={plan} px={px} />
              {drawing && hover?.x != null && <Line points={[hover.x, -500, hover.x, 500]} stroke={GOLD} strokeWidth={px} dash={[4 * px, 4 * px]} opacity={0.6} />}
              {drawing && hover?.y != null && <Line points={[-500, hover.y, 500, hover.y]} stroke={GOLD} strokeWidth={px} dash={[4 * px, 4 * px]} opacity={0.6} />}
              {shownPoints.length > 1 && (
                <Line
                  points={(tool === "wall" ? shownPoints.slice(-2) : shownPoints).flat()}
                  stroke={GOLD}
                  opacity={tool === "wall" ? 0.7 : 1}
                  strokeWidth={tool === "wall" ? thickness : 2.5 * px}
                  lineCap={tool === "wall" ? "square" : "round"}
                  fill={tool === "room" ? "#c8a56a55" : undefined}
                  closed={tool === "room" && shownPoints.length > 2}
                />
              )}
              {points.map((p, i) => <Dot key={i} at={p} px={px} big={i === 0 && tool === "room" && points.length > 2} />)}
              {drawing && hover && <Dot at={hover.point} px={px} />}
              {handles.map((h, i) => <Dot key={i} at={h.at} px={px} big />)}
              {drawing && hover && last && <Length from={last} to={hover.point} px={px} />}
              {tool === "select" && selection?.kind === "wall" && plan.walls.filter((w) => w.id === selection.id).map((w) => <Length key={w.id} from={w.start} to={w.end} px={px} />)}
            </Group>
          </Layer>
        </Stage>
      )}
      <div className="absolute right-3 bottom-3 flex gap-1 rounded-full bg-ink/85 p-1 text-ivory" onPointerDown={(e) => e.stopPropagation()}>
        {([["Zoom out", Minus, () => zoomAt(1 / 1.3)], ["Zoom in", Plus, () => zoomAt(1.3)], ["Fit the plan", Maximize, () => size && setView(fit(plan, size, imageSize))]] as const).map(
          ([label, Icon, act]) => (
            <button key={label} type="button" aria-label={label} title={label} onClick={act} className="grid size-9 place-items-center rounded-full transition-colors hover:bg-ivory/12">
              <Icon size={16} strokeWidth={1.75} aria-hidden />
            </button>
          ),
        )}
      </div>
    </div>
  );
}

const Dot = ({ at, px, big }: { at: Vec2; px: number; big?: boolean }) => (
  <Circle x={at[0]} y={at[1]} radius={(big ? 6 : 4) * px} fill={big ? "#fff" : GOLD} stroke={GOLD} strokeWidth={2 * px} />
);

function Length({ from, to, px }: { from: Vec2; to: Vec2; px: number }) {
  const [x, y] = [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2];
  return (
    <Group x={x} y={y - 24 * px}>
      <Rect x={-34 * px} y={-10 * px} width={68 * px} height={20 * px} cornerRadius={6 * px} fill={INK} />
      <Text x={-34 * px} y={-6 * px} width={68 * px} align="center" text={`${Math.hypot(to[0] - from[0], to[1] - from[1]).toFixed(2)} m`} fontSize={12 * px} fontFamily="system-ui, sans-serif" fill="#fff" />
    </Group>
  );
}

/** Which way round the plan goes in the tower. */
function SideLabels({ plan, px }: { plan: Drawing; px: number }) {
  const ys = [...plan.walls.flatMap((w) => [w.start[1], w.end[1]]), ...plan.rooms.flatMap((r) => r.polygon.map((p) => p[1]))];
  const xs = plan.walls.flatMap((w) => [w.start[0], w.end[0]]);
  if (!xs.length) return null;
  const x = (Math.min(...xs) + Math.max(...xs)) / 2;
  return [
    ["Lifts and front door", Math.min(...ys) - 28 * px],
    ["Outer side, with the view", Math.max(...ys) + 16 * px],
  ].map(([text, y]) => (
    <Text key={text} x={x - 120 * px} y={y as number} width={240 * px} align="center" text={text as string} fontSize={12 * px} fontFamily="system-ui, sans-serif" fill="#7a6f60" />
  ));
}

/** Lines every meter, and every 10 cm up close. */
function GridLines({ view, size }: { view: View; size: { width: number; height: number } }) {
  return (
    <Shape
      sceneFunc={(ctx) => {
        const [x0, y0] = [-view.x / view.zoom, -view.y / view.zoom];
        const [x1, y1] = [x0 + size.width / view.zoom, y0 + size.height / view.zoom];
        for (const [gap, alpha] of [[0.1, view.zoom > 90 ? 0.07 : 0], [1, 0.14]]) {
          if (!alpha) continue;
          ctx.beginPath();
          for (let x = Math.ceil(x0 / gap) * gap; x < x1; x += gap) {
            ctx.moveTo(x, y0);
            ctx.lineTo(x, y1);
          }
          for (let y = Math.ceil(y0 / gap) * gap; y < y1; y += gap) {
            ctx.moveTo(x0, y);
            ctx.lineTo(x1, y);
          }
          ctx.setAttr("strokeStyle", `rgba(43, 39, 35, ${alpha})`);
          ctx.setAttr("lineWidth", 1 / view.zoom);
          ctx.stroke();
        }
      }}
    />
  );
}

/** A door with its swing, a sliding door or a window, drawn as on an architect's plan. */
function OpeningMark({ plan, wall, opening: o, color, px }: { plan: Drawing; wall: Wall; opening: Opening; color: string; px: number }) {
  const turn = (Math.atan2(wall.end[1] - wall.start[1], wall.end[0] - wall.start[0]) * 180) / Math.PI;
  const t = Math.max(wall.thickness, 2 * px);
  const line = 1.5 * px;
  const swings = o.type === "DOOR" && o.width < SLIDING;
  const swing = swings && wallLength(wall) > 0 ? doorSwing(plan, wall, o) : 0;
  return (
    <Group x={wall.start[0]} y={wall.start[1]} rotation={turn}>
      <Rect x={o.offset} y={-t / 2 - px} width={o.width} height={t + 2 * px} fill={PAPER} stroke={color} strokeWidth={line} />
      {o.type === "WINDOW" && <Line points={[o.offset, 0, o.offset + o.width, 0]} stroke="#3f86ad" strokeWidth={Math.max(t / 3, 2 * px)} />}
      {o.type === "DOOR" && !swings && (
        <>
          <Line points={[o.offset, -t / 5, o.offset + o.width * 0.55, -t / 5]} stroke={color} strokeWidth={2 * px} />
          <Line points={[o.offset + o.width * 0.45, t / 5, o.offset + o.width, t / 5]} stroke={color} strokeWidth={2 * px} />
        </>
      )}
      {swings && !swing && <Line points={[o.offset, 0, o.offset + o.width, 0]} stroke={color} strokeWidth={Math.max(t / 3, 2 * px)} />}
      {swing !== 0 && (
        <>
          <Line points={[o.offset, 0, o.offset, -Math.sign(swing) * o.width]} stroke={color} strokeWidth={2 * px} />
          <Arc x={o.offset} y={0} innerRadius={o.width} outerRadius={o.width} angle={90} rotation={swing > 0 ? -90 : 0} stroke={color} strokeWidth={px} />
        </>
      )}
    </Group>
  );
}
