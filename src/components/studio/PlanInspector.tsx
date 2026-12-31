"use client";

import { useState } from "react";
import { SLIDING, wallLength } from "@/lib/geometry/homePlacement";
import { polygonArea, SQFT_PER_SQM } from "@/lib/geometry/polygon";
import { autoFurnish } from "@/lib/studio/autoFurnish";
import { fitOnWall, MIN_WALL, remove, roomName, ROOMS, roomViews, setWallLength } from "@/lib/studio/planGeometry";
import { useStudioStore } from "@/store/useStudioStore";
import type { FloorMaterial, Opening, RoomDefinition, RoomType } from "@/types/project";

export const button = "rounded-full border border-line px-4 py-2 text-sm text-ivory transition-colors hover:border-gold/60 disabled:opacity-50";
export const ROOM_TYPES = Object.keys(ROOMS) as RoomType[];
export const TYPE_NAME: Record<RoomType, string> = {
  LIVING: "Living room",
  KITCHEN: "Kitchen",
  DINING: "Dining room",
  BEDROOM: "Bedroom",
  BATHROOM: "Bathroom",
  BALCONY: "Balcony",
};
const FLOORS: Record<FloorMaterial, string> = { OAK: "Oak", STONE: "Limestone", MARBLE: "Marble", TILE: "Tile", DECK: "Timber deck" };

/** A number that is applied while typing whenever it is within its limits. */
export function NumberField({ label, value, min, max, step = 0.05, onChange }: {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  onChange: (value: number) => void;
}) {
  const shown = String(Math.round(value * 1000) / 1000);
  const [text, setText] = useState(shown);
  const [seen, setSeen] = useState(shown);
  if (seen !== shown) {
    setSeen(shown);
    if (Number(text) !== Number(shown)) setText(shown);
  }
  return (
    <label>
      {label}
      <input
        type="number"
        min={min}
        max={max}
        step={step}
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          const n = Number(e.target.value);
          if (e.target.value.trim() && n >= min && n <= max) onChange(n);
        }}
        onBlur={() => setText(shown)}
        className="field"
      />
    </label>
  );
}

/** Settings of whatever is selected on the drawing. */
export function PlanInspector({ onProblem }: { onProblem: (text: string) => void }) {
  const plan = useStudioStore((s) => s.plan);
  const selection = useStudioStore((s) => s.selection);
  const { edit, select } = useStudioStore.getState();
  if (!selection) return null;
  const { kind, id } = selection;
  const removeIt = (label: string) => (
    <button type="button" onClick={() => edit(remove(plan, selection))} className={button}>{label}</button>
  );

  if (kind === "wall") {
    const wall = plan.walls.find((w) => w.id === id);
    if (!wall) return null;
    return (
      <Section title="Wall">
        <div className="grid grid-cols-2 gap-3">
          <NumberField key={`${id} length`} label="Length (m)" value={wallLength(wall)} min={MIN_WALL} max={60} onChange={(n) => edit(setWallLength(plan, id, n), `length ${id}`)} />
          <NumberField
            key={`${id} thickness`}
            label="Thickness (cm)"
            value={wall.thickness * 100}
            min={5}
            max={60}
            step={1}
            onChange={(n) => edit({ walls: plan.walls.map((w) => (w.id === id ? { ...w, thickness: n / 100 } : w)) }, `thickness ${id}`)}
          />
        </div>
        <p className="text-xs">Drag the wall to move it, with everything that meets it.</p>
        {removeIt("Delete wall")}
      </Section>
    );
  }

  if (kind === "opening") {
    const opening = plan.openings.find((o) => o.id === id);
    const wall = plan.walls.find((w) => w.id === opening?.wallId);
    if (!opening || !wall) return null;
    const isDoor = opening.type === "DOOR";
    const change = (values: Partial<Opening>) => edit({ openings: plan.openings.map((o) => (o.id === id ? { ...o, ...values } : o)) }, `opening ${id}`);
    const head = wall.height - 0.1;
    return (
      <Section title={isDoor ? (opening.width >= SLIDING ? "Sliding door" : "Door") : "Window"}>
        <div className="grid grid-cols-2 gap-3">
          <NumberField
            key={`${id} width`}
            label="Width (m)"
            value={opening.width}
            min={0.5}
            max={Math.max(0.5, wallLength(wall) - 0.1)}
            onChange={(width) => {
              const offset = fitOnWall(plan, wall, width, opening.offset + opening.width / 2, id);
              if (offset === null) return onProblem("There isn't room for that width on this wall.");
              change({ width, offset });
            }}
          />
          <NumberField key={`${id} height`} label="Height (m)" value={opening.height} min={0.4} max={head - opening.sillHeight} onChange={(height) => change({ height })} />
          {!isDoor && (
            <NumberField key={`${id} sill`} label="Height above floor (m)" value={opening.sillHeight} min={0.05} max={head - opening.height} onChange={(sillHeight) => change({ sillHeight })} />
          )}
        </div>
        <p className="text-xs">
          {isDoor
            ? `Doors ${SLIDING} m or wider become sliding glass. Balconies need one.`
            : "Glass towers show larger windows at full height, whatever is set here."}
        </p>
        {removeIt(isDoor ? "Delete door" : "Delete window")}
      </Section>
    );
  }

  if (kind === "room") {
    const room = plan.rooms.find((r) => r.id === id);
    if (!room) return null;
    const change = (values: Partial<RoomDefinition>, step?: string) => edit({ rooms: plan.rooms.map((r) => (r.id === id ? { ...r, ...values } : r)) }, step);
    const setType = (roomType: RoomType) => {
      // A name the person chose is theirs to keep.
      const isDefault = room.name.replace(/ \d+$/, "") === ROOMS[room.roomType].name;
      change({
        roomType,
        floorMaterial: ROOMS[roomType].floor,
        ...(isDefault && { name: roomName(plan.rooms.filter((r) => r.id !== id), roomType) }),
        ...roomViews(plan, { ...room, roomType }),
      });
    };
    const living = room.roomType === "LIVING" || room.roomType === "KITCHEN" || room.roomType === "DINING";
    return (
      <Section title="Room">
        <label>
          Name
          <input value={room.name} maxLength={60} onChange={(e) => change({ name: e.target.value }, `name ${id}`)} className="field" />
        </label>
        <label>
          Type
          <select value={room.roomType} onChange={(e) => setType(e.target.value as RoomType)} className="field">
            {ROOM_TYPES.map((t) => <option key={t} value={t}>{TYPE_NAME[t]}</option>)}
          </select>
        </label>
        {living ? (
          <p className="text-xs">Visitors choose the floor finish of living areas themselves.</p>
        ) : (
          <label>
            Floor
            <select value={room.floorMaterial} onChange={(e) => change({ floorMaterial: e.target.value as FloorMaterial })} className="field">
              {Object.entries(FLOORS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </label>
        )}
        {room.roomType === "BALCONY" && (
          <label className="flex items-center justify-between gap-3">
            At ground level, without a railing
            <input type="checkbox" checked={!!room.openAir} onChange={(e) => change({ openAir: e.target.checked || undefined })} className="size-5 accent-gold" />
          </label>
        )}
        <p className="tabular-nums">
          {polygonArea(room.polygon).toFixed(1)} m² ({Math.round(polygonArea(room.polygon) * SQFT_PER_SQM)} sq ft)
        </p>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => edit({ furniture: autoFurnish(plan, [id]) })} className={button}>Furnish this room</button>
          {removeIt("Delete room")}
        </div>
      </Section>
    );
  }

  const item = plan.furniture.find((f) => f.id === id);
  if (!item) return null;
  const name = item.assetType.replace(/-/g, " ");
  return (
    <Section title={name.charAt(0).toUpperCase() + name.slice(1)}>
      <p className="text-xs">Drag to move it. The dark edge is its back.</p>
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={() => rotateItem(id)} className={button}>Turn</button>
        {removeIt("Remove")}
        <button type="button" onClick={() => select(null)} className={button}>Done</button>
      </div>
    </Section>
  );
}

/** Quarter turn, anticlockwise from above. */
export function rotateItem(id: string) {
  const { plan, edit } = useStudioStore.getState();
  edit({ furniture: plan.furniture.map((f) => (f.id === id ? { ...f, rotationY: (f.rotationY + Math.PI / 2) % (Math.PI * 2) } : f)) });
}

export function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-4 border-t border-line pt-6 first-of-type:border-0 first-of-type:pt-0 [&>button]:self-start">
      <h2 className="text-base text-ivory">{title}</h2>
      {children}
    </section>
  );
}
