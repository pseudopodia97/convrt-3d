"use client";

import { Html, useCursor } from "@react-three/drei";
import { useFrame, type ThreeEvent } from "@react-three/fiber";
import { useEffect, useMemo, useRef, useState } from "react";
import { BoxGeometry, EdgesGeometry, type Group } from "three";
import type { PlacedLevel } from "@/lib/geometry/villa";
import { useViewerStore } from "@/store/useViewerStore";
import type { Vec3 } from "@/types/project";
import { interior } from "../interior";

const DRAG = 12;
const DOUBLE_MS = 700;

/** Invisible boxes, one per level, that light up under the pointer. A double click opens the level's plan. */
export function LevelBoxes({ placed, storey, unitId }: { placed: PlacedLevel[]; storey: number; unitId: string | undefined }) {
  const group = useRef<Group>(null);
  const [anchor, setAnchor] = useState<{ number: number; at: Vec3 } | null>(null);
  const hovered = useViewerStore((s) => s.hoveredFloor);
  const selected = useViewerStore((s) => s.selectedFloor);
  useCursor(anchor !== null);
  const boxes = useMemo(
    () =>
      placed.map(({ walls: w, level, number }) => {
        const size: Vec3 = [w.x1 - w.x0 + 0.7, storey - 0.1, w.z1 - w.z0 + 0.7];
        const box = new BoxGeometry(...size);
        const edges = new EdgesGeometry(box);
        box.dispose();
        return { number, name: level.name, rooms: placed[number - 1].plan.rooms.length, size, edges, at: [(w.x0 + w.x1) / 2, level.elevationM + storey / 2 - 0.1, (w.z0 + w.z1) / 2] as Vec3 };
      }),
    [placed, storey],
  );
  useEffect(() => () => boxes.forEach((b) => b.edges.dispose()), [boxes]);
  useEffect(() => () => useViewerStore.getState().setHoveredFloor(null), []);
  useFrame(() => {
    if (group.current) group.current.visible = !interior.open;
  });

  const leave = () => {
    setAnchor(null);
    useViewerStore.getState().setHoveredFloor(null);
  };
  const move = (number: number) => (e: ThreeEvent<PointerEvent>) => {
    // Every box along the line of sight gets this event, nearest first. Only the first counts.
    e.stopPropagation();
    if (e.pointerType !== "mouse") return;
    const s = useViewerStore.getState();
    if (interior.open || s.isTransitioning || s.selectedUnitId || e.buttons > 0) {
      if (s.hoveredFloor !== null) leave();
      return;
    }
    if (s.hoveredFloor === number && anchor) return;
    setAnchor({ number, at: e.point.toArray() });
    s.setHoveredFloor(number);
  };
  // Timed here because not every phone browser sends a double-click event.
  const first = useRef<{ number: number; at: number } | null>(null);
  const click = (number: number) => (e: ThreeEvent<MouseEvent>) => {
    const s = useViewerStore.getState();
    if (e.delta > DRAG || interior.open || s.selectedUnitId) return;
    e.stopPropagation();
    const before = first.current;
    first.current = null;
    if (before && e.nativeEvent.timeStamp - before.at < DOUBLE_MS) {
      leave();
      s.setSelectedFloor(before.number);
      if (unitId) s.enterHome(unitId);
      return;
    }
    first.current = { number, at: e.nativeEvent.timeStamp };
    s.setSelectedFloor(number);
  };

  const label = anchor && boxes.find((b) => b.number === anchor.number);
  return (
    <>
      <group ref={group}>
        {boxes.map(({ number, size, at, edges }) => (
          <group key={number} position={at}>
            <mesh visible={false} onPointerMove={move(number)} onPointerOut={leave} onClick={click(number)}>
              <boxGeometry args={size} />
            </mesh>
            {(hovered ?? selected) === number && (
              <>
                <mesh raycast={() => null} renderOrder={6}>
                  <boxGeometry args={size} />
                  <meshBasicMaterial color="#ffc27a" transparent opacity={0.1} depthWrite={false} fog={false} />
                </mesh>
                <lineSegments geometry={edges} raycast={() => null} renderOrder={7}>
                  <lineBasicMaterial color={[3.2, 2.1, 1.1]} fog={false} />
                </lineSegments>
              </>
            )}
          </group>
        ))}
      </group>
      {label && (
        <Html position={anchor.at} zIndexRange={[5, 4]} className="pointer-events-none">
          <div className="glass w-max -translate-y-1/2 translate-x-5 rounded-xl px-4 py-3">
            <p className="font-display text-lg leading-tight">{label.name}</p>
            <p className="mt-1 text-sm text-stone">{label.rooms === 1 ? "1 space" : `${label.rooms} rooms and spaces`}</p>
            <p className="mt-1.5 text-sm text-ivory/80">Double-click to see the floor plan</p>
          </div>
        </Html>
      )}
    </>
  );
}
