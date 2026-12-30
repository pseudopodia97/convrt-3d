"use client";

import { useCursor } from "@react-three/drei";
import { useFrame, useThree, type ThreeEvent } from "@react-three/fiber";
import { useEffect, useRef, useState } from "react";
import { MathUtils, Vector3, type Group, type Mesh } from "three";
import { homeToWorld, worldToHome, type HomePlace } from "@/lib/geometry/homePlacement";
import type { WalkGrid } from "@/lib/geometry/walkGrid";
import { useViewerStore } from "@/store/useViewerStore";
import type { Vec2, Vec3 } from "@/types/project";
import { getCamera } from "../cameraApi";
import { interior } from "../interior";
import { usePbrMaterials } from "@/lib/materials/pbrPresets";

export const EYE = 1.6;
/** Meters per second on the keys, and meters added per notch of the wheel. */
const PACE = 2.1;
const NOTCH = 0.45;
/** Pointer travel in pixels beyond which a press counts as looking round, not a click. */
const DRAG = 10;
/** Seconds for one slow turn on the spot. */
const TURN = 18;

const KEYS: Record<string, [forward: number, right: number]> = {
  KeyW: [1, 0], ArrowUp: [1, 0],
  KeyS: [-1, 0], ArrowDown: [-1, 0],
  KeyA: [0, -1], ArrowLeft: [0, -1],
  KeyD: [0, 1], ArrowRight: [0, 1],
};

/** Walks the camera through the home to a spot on the plan, by way of its doors. */
export function walkTo(place: HomePlace, grid: WalkGrid, to: Vec2, lookAt?: Vec3) {
  const api = getCamera();
  if (!api) return;
  const here = worldToHome(place, api.position());
  const route = grid.route(here, to);
  const end = route?.[route.length - 1] ?? to;
  const before = route && route.length > 1 ? route[route.length - 2] : here;
  const ahead: Vec3 = lookAt ?? [end[0] + (end[0] - before[0]) * 4, EYE - 0.1, end[1] + (end[1] - before[1]) * 4];
  if (Math.hypot(ahead[0] - end[0], ahead[2] - end[1]) < 0.05) return;
  api.fly({
    to: { position: homeToWorld(place, [end[0], EYE, end[1]]), target: homeToWorld(place, ahead) },
    mode: "ROOM",
    waypoints: route?.slice(1, -1).map(([x, y]) => homeToWorld(place, [x, EYE, y])),
    longest: 5.5,
    free: true,
    cut: route === null,
  });
}

/**
 * Everything a visitor does with the floor of a home. From above, a double click steps into a
 * room. Inside, a click or tap walks there, and the keys and wheel move freely.
 */
export function Walker({ place, grid }: { place: HomePlace; grid: WalkGrid }) {
  const { opalGlow } = usePbrMaterials();
  const domElement = useThree((s) => s.gl.domElement);
  const sheet = useRef<Mesh>(null);
  const marker = useRef<Group>(null);
  const [aiming, setAiming] = useState(false);
  useCursor(aiming);
  const held = useRef(new Set<string>());
  const motion = useRef({ forward: 0, right: 0, push: 0, turned: 0 });
  const heading = useRef(new Vector3());
  const [cx, cy] = place.planCentre;

  useEffect(() => {
    const keys = held.current;
    const walking = () => {
      const s = useViewerStore.getState();
      return s.homeView === "WALK" && s.viewMode === "ROOM" && !s.booking;
    };
    const press = (e: KeyboardEvent) => {
      if (!(e.code in KEYS) || e.metaKey || e.ctrlKey || e.altKey || !walking()) return;
      if (e.target instanceof HTMLElement && e.target.closest("input, select, textarea, dialog")) return;
      e.preventDefault();
      keys.add(e.code);
      useViewerStore.getState().setTurning(false);
    };
    const release = (e: KeyboardEvent) => void keys.delete(e.code);
    const stop = () => keys.clear();
    const wheel = (e: WheelEvent) => {
      if (!walking()) return;
      const m = motion.current;
      m.push = MathUtils.clamp(m.push - MathUtils.clamp(e.deltaY / 100, -1, 1) * NOTCH, -1.5, 1.5);
      useViewerStore.getState().setTurning(false);
    };
    const down = () => useViewerStore.getState().setTurning(false);
    const listeners = new AbortController();
    const { signal } = listeners;
    window.addEventListener("keydown", press, { signal });
    window.addEventListener("keyup", release, { signal });
    window.addEventListener("blur", stop, { signal });
    domElement.addEventListener("wheel", wheel, { signal, passive: true });
    domElement.addEventListener("pointerdown", down, { signal });
    return () => {
      listeners.abort();
      stop();
    };
  }, [domElement]);

  useFrame(({ camera }, delta) => {
    const s = useViewerStore.getState();
    const api = getCamera();
    const inside = s.homeView === "WALK" && s.viewMode === "ROOM" && interior.indoors;
    if (marker.current && !inside) marker.current.visible = false;
    if (!inside || !api) return;

    const here = worldToHome(place, camera.position.toArray());
    const room = grid.roomAt(here)?.id ?? s.roomIn;
    if (room !== s.roomIn) s.setRoomIn(room);
    if (s.isTransitioning) return;

    const dt = Math.min(delta, 0.05);
    const m = motion.current;
    if (s.turning) {
      const by = (dt * Math.PI * 2) / TURN;
      m.turned += by;
      api.turn(by);
      if (m.turned >= Math.PI * 2) s.setTurning(false);
    } else {
      m.turned = 0;
    }

    let [forward, right] = [0, 0];
    for (const code of held.current) {
      forward += KEYS[code][0];
      right += KEYS[code][1];
    }
    const size = Math.hypot(forward, right) || 1;
    const ease = 1 - Math.exp(-dt * 9);
    m.forward += ((forward / size) * PACE - m.forward) * ease;
    m.right += ((right / size) * PACE - m.right) * ease;
    const pushed = m.push * (1 - Math.exp(-dt * 6));
    m.push -= pushed;
    const ahead = m.forward * dt + pushed;
    const aside = m.right * dt;
    if (Math.abs(ahead) + Math.abs(aside) < 1e-4) return;

    const d = camera.getWorldDirection(heading.current).setY(0).normalize();
    const { x, y, z } = camera.position;
    const wanted = worldToHome(place, [x + d.x * ahead - d.z * aside, y, z + d.z * ahead + d.x * aside]);
    const next = grid.step(here, [wanted[0] - here[0], wanted[1] - here[1]]);
    const to = homeToWorld(place, [next[0], EYE, next[1]]);
    // Split into the camera's own directions, after any sliding along a wall.
    const [mx, mz] = [to[0] - x, to[2] - z];
    api.move(mx * d.x + mz * d.z, mz * d.x - mx * d.z);
    // Runs before the controls update, so a step shows in the same frame.
  }, -2);

  const spotUnder = (e: ThreeEvent<MouseEvent>): Vec2 | null => {
    if (!sheet.current) return null;
    const { x, y } = sheet.current.worldToLocal(e.point.clone());
    // The sheet lies on its back, so its own Y runs against the plan's.
    return [cx + x, cy - y];
  };
  /** Where a click would walk to, unless a wall is in the way. */
  const goal = (e: ThreeEvent<MouseEvent>) => {
    const s = useViewerStore.getState();
    const spot = spotUnder(e);
    if (!spot || s.homeView !== "WALK" || !interior.indoors) return null;
    const here = worldToHome(place, e.camera.position.toArray());
    return grid.sees(here, spot) ? grid.nearest(spot, 0.9) : null;
  };

  const move = (e: ThreeEvent<PointerEvent>) => {
    if (useViewerStore.getState().homeView !== "WALK") return;
    e.stopPropagation();
    const at = e.pointerType === "mouse" && e.buttons === 0 ? goal(e) : null;
    if (marker.current) {
      marker.current.visible = at !== null;
      if (at) marker.current.position.set(at[0], 0.03, at[1]);
    }
    if (aiming !== (at !== null)) setAiming(at !== null);
  };
  const out = () => {
    if (marker.current) marker.current.visible = false;
    setAiming(false);
  };
  const click = (e: ThreeEvent<MouseEvent>) => {
    if (e.delta > DRAG) return;
    const at = goal(e);
    if (!at) return;
    e.stopPropagation();
    walkTo(place, grid, at);
  };
  const stepIn = (e: ThreeEvent<MouseEvent>) => {
    const s = useViewerStore.getState();
    const spot = spotUnder(e);
    const room = spot && grid.roomAt(spot);
    if (s.homeView === "PLAN" && !s.isTransitioning && room) s.setHomeView("WALK", room.id);
  };

  return (
    <>
      <mesh
        ref={sheet}
        position={[cx, 0, cy]}
        rotation-x={-Math.PI / 2}
        visible={false}
        onPointerMove={move}
        onPointerOut={out}
        onClick={click}
        onDoubleClick={stepIn}
      >
        <planeGeometry args={[place.width + 8, place.depth + 8]} />
      </mesh>
      <group ref={marker} visible={false}>
        <mesh rotation-x={-Math.PI / 2} material={opalGlow}>
          <ringGeometry args={[0.2, 0.225, 48]} />
        </mesh>
      </group>
    </>
  );
}
