"use client";

import { Html, useCursor } from "@react-three/drei";
import { useFrame, type ThreeEvent } from "@react-three/fiber";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Matrix4, Quaternion, Vector3, type InstancedMesh } from "three";
import { floorLevel, type Rect, type TowerLayout, type TowerProject } from "@/lib/geometry/towerLayout";
import { filterUnits, floorSummary, homeToOpen, isFiltering } from "@/lib/units/filterUnits";
import { useViewerStore } from "@/store/useViewerStore";
import type { Vec3 } from "@/types/project";
import { stepFloors, stepNight, type FloorTargets } from "./towerState";

/** Pointer travel in pixels beyond which a press counts as a drag, not a click. */
const DRAG = 6;
/** Longest gap in ms, and furthest apart in pixels, for two clicks or taps to be a double one. */
const DOUBLE_MS = 500;
const DOUBLE_PX = 14;

/**
 * Invisible boxes, one per block on each floor, that turn pointer events into floors. They follow
 * the real outline, so pointing past a corner picks the floor that is actually seen there.
 */
export function FloorHitboxes({ layout, project }: { layout: TowerLayout; project: TowerProject }) {
  const mesh = useRef<InstancedMesh>(null);
  const [anchor, setAnchor] = useState<{ floor: number; at: Vec3 } | null>(null);
  useCursor(anchor !== null);

  const boxes = useMemo(
    () =>
      layout.plateOfFloor.flatMap((index, i) => {
        const plate = layout.plates[index];
        const rects = [plate.core, ...plate.homes.map((h) => h.rect), ...plate.balconies.map((b) => b.rect)];
        return rects.map((rect) => ({ rect, floor: i + 1 }));
      }),
    [layout],
  );

  useLayoutEffect(() => {
    if (!mesh.current) return;
    const matrix = new Matrix4();
    const none = new Quaternion();
    const at = ({ x0, x1, z0, z1 }: Rect, y: number) => new Vector3((x0 + x1) / 2, y, (z0 + z1) / 2);
    boxes.forEach(({ rect, floor }, i) => {
      const y = floorLevel(layout, floor) + layout.floorHeight / 2 - 0.2;
      const size = new Vector3(rect.x1 - rect.x0 + 0.5, layout.floorHeight, rect.z1 - rect.z0 + 0.5);
      mesh.current?.setMatrixAt(i, matrix.compose(at(rect, y), none, size));
    });
    mesh.current.instanceMatrix.needsUpdate = true;
    mesh.current.computeBoundingSphere();
  }, [boxes, layout]);

  const targets = useRef<FloorTargets>({ matching: null, hovered: null, selected: null });
  useEffect(() => {
    const update = () => {
      const { filters, hoveredFloor, selectedFloor } = useViewerStore.getState();
      targets.current = {
        matching: isFiltering(filters)
          ? new Set(filterUnits(project.units, project.homes, filters).map((u) => u.floor))
          : null,
        hovered: hoveredFloor,
        selected: selectedFloor,
      };
    };
    update();
    return useViewerStore.subscribe((s, before) => {
      // Selecting from the list or panel moves the tower out from under a resting mouse.
      if (s.selectedFloor !== before.selectedFloor && s.hoveredFloor !== null) {
        setAnchor(null);
        s.setHoveredFloor(null);
      }
      if (
        s.filters !== before.filters ||
        s.hoveredFloor !== before.hoveredFloor ||
        s.selectedFloor !== before.selectedFloor
      ) {
        update();
      }
    });
  }, [project]);

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.1);
    stepFloors(targets.current, dt);
    const { lightingPreset } = useViewerStore.getState();
    stepNight({ DAY: 0, GOLDEN_HOUR: 0.45, NIGHT: 1 }[lightingPreset], dt);
  });

  const leave = () => {
    setAnchor(null);
    useViewerStore.getState().setHoveredFloor(null);
  };
  useEffect(() => () => useViewerStore.getState().setHoveredFloor(null), []);

  const move = (e: ThreeEvent<PointerEvent>) => {
    // Every box along the line of sight gets this event, nearest first. Only the first counts.
    e.stopPropagation();
    // A finger has no hover: a tap goes straight to selecting.
    if (e.pointerType !== "mouse" || e.instanceId === undefined) return;
    const state = useViewerStore.getState();
    if (state.isTransitioning || state.selectedUnitId || e.buttons > 0) {
      if (state.hoveredFloor !== null) leave();
      return;
    }
    const { floor } = boxes[e.instanceId];
    if (state.hoveredFloor === floor && anchor) return;
    setAnchor({ floor, at: e.point.toArray() });
    state.setHoveredFloor(floor);
  };

  // The first click already sets the tower moving, so a double click opens the floor that one hit.
  // Timed here because not every phone browser sends a double-click event.
  const first = useRef<{ floor: number; at: number; x: number; y: number } | null>(null);
  const click = (e: ThreeEvent<MouseEvent>) => {
    const state = useViewerStore.getState();
    if (e.delta > DRAG || e.instanceId === undefined || state.selectedUnitId) return;
    e.stopPropagation();
    const { timeStamp: at, clientX: x, clientY: y } = e.nativeEvent;
    const before = first.current;
    first.current = null;
    if (before && at - before.at < DOUBLE_MS && Math.hypot(x - before.x, y - before.y) < DOUBLE_PX) {
      const home = homeToOpen(project.units, project.homes, before.floor, state.filters);
      if (home) state.enterHome(home.unitId);
      return;
    }
    if (state.isTransitioning) return;
    const { floor } = boxes[e.instanceId];
    first.current = { floor, at, x, y };
    leave();
    state.setSelectedFloor(floor);
  };

  const summary = anchor && floorSummary(project.units, project.homes, anchor.floor);
  return (
    <>
      <instancedMesh
        key={boxes.length}
        ref={mesh}
        args={[undefined, undefined, boxes.length]}
        visible={false}
        onPointerMove={move}
        onPointerOut={leave}
        onClick={click}
      >
        <boxGeometry />
      </instancedMesh>
      {summary && (
        <Html position={anchor.at} zIndexRange={[5, 4]} className="pointer-events-none">
          <div className="glass w-max -translate-y-1/2 translate-x-5 rounded-xl px-4 py-3">
            <p className="font-display text-lg leading-tight">Floor {summary.floor}</p>
            <p className="mt-1 text-sm text-stone">{summary.homes}</p>
            <p className={summary.available ? "text-sm text-gold" : "text-sm text-stone"}>
              {summary.availability}
            </p>
            {summary.homes !== "No homes" && <p className="mt-1.5 text-sm text-ivory/80">Double-click to look inside</p>}
          </div>
        </Html>
      )}
    </>
  );
}
