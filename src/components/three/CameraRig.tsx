"use client";

import { CameraControls, CameraControlsImpl } from "@react-three/drei";
import { useFrame, useThree } from "@react-three/fiber";
import gsap from "gsap";
import { useEffect, useRef } from "react";
import { Box3, MathUtils, Vector3, type PerspectiveCamera } from "three";
import {
  buildCameraPath,
  flightDuration,
  type CameraPath,
  type CameraPose,
} from "@/lib/geometry/cameraPath";
import { useViewerStore, type ViewMode } from "@/store/useViewerStore";
import type { Vec3 } from "@/types/project";
import { registerCamera, type FlightRequest } from "./cameraApi";
import { interior } from "./interior";

const { ACTION } = CameraControlsImpl;
// By default a frame over half a second counts as 33 ms, so on a slow machine flights never end.
gsap.ticker.lagSmoothing(500, 200);

/** How far the view may be moved sideways off the tower's axis. */
const TOWER_PAN = 10;

/** In ROOM mode the orbit target sits just ahead of the eye, so dragging looks around in place. */
const LOOK_DISTANCE = 0.05;

/** Fastest the view swings while walking between rooms, in degrees per second. */
const WALK_TURN = 75;

const LIMITS: Record<ViewMode, { min: number; max: number; minPolar: number; maxPolar: number }> = {
  TOWER: { min: 45, max: 260, minPolar: 0.35, maxPolar: Math.PI / 2 - 0.04 },
  DOLLHOUSE: { min: 5, max: 90, minPolar: 0.1, maxPolar: Math.PI / 2 - 0.12 },
  ROOM: { min: LOOK_DISTANCE, max: LOOK_DISTANCE, minPolar: 0.8, maxPolar: 2.3 },
};

interface Flight {
  path: CameraPath;
  mode: ViewMode;
  to: CameraPose;
  progress: { t: number };
  tween: gsap.core.Tween;
  free: boolean;
  /** The end inside a home, for a flight in or out of the building. */
  indoorEnd: Vec3 | null;
  /** Being eased to a stop. */
  held?: gsap.core.Tween;
  onStill?: () => void;
  /** The flight ends by this time whatever happens, so the controls always come back. */
  deadline: number;
}

/** Quick over the distance, then slow: covers the last twentieth in a third of the time. */
const arriving = (t: number) => 1 - (1 - t ** 1.6) ** 4;

/** Seconds a held flight takes to stop. */
const HOLD = 0.3;

/** Nearest visible distance. A larger value outdoors keeps far surfaces from flickering. */
const NEAR: Record<ViewMode, number> = { TOWER: 1, DOLLHOUSE: 0.2, ROOM: 0.08 };

export interface OrbitLimits {
  min: number;
  max: number;
  /** Top of the tower, which limits how far up the view can be moved. */
  height: number;
}

interface CameraRigProps {
  /** Orbit distances for the tower, which depend on its size. */
  towerOrbit?: OrbitLimits;
  initialPose: CameraPose;
  initialMode: ViewMode;
}

export function CameraRig({ initialPose, initialMode, towerOrbit }: CameraRigProps) {
  const controls = useRef<CameraControls>(null);
  const flight = useRef<Flight | null>(null);
  const scratch = useRef({ position: new Vector3(), direction: new Vector3() });
  const domElement = useThree((s) => s.gl.domElement);
  const start = useRef({ pose: initialPose, mode: initialMode });
  const orbit = useRef(towerOrbit);
  useEffect(() => {
    orbit.current = towerOrbit;
  }, [towerOrbit]);
  /** Set by the mount effect; the frame loop calls it once a flight reaches its end. */
  const settleRef = useRef<(pose: CameraPose, mode: ViewMode) => void>(() => {});

  useEffect(() => {
    const c = controls.current;
    if (!c) return;
    const { setTransitioning, setViewMode } = useViewerStore.getState();

    const release = () => {
      Object.assign(c, { minDistance: 0, maxDistance: Infinity, minPolarAngle: 0, maxPolarAngle: Math.PI });
      c.setBoundary(undefined);
    };

    /** Where the view's centre may be moved to. Always includes `target`, so settling never jumps. */
    const panArea = (mode: ViewMode, target: Vector3) => {
      if (mode === "DOLLHOUSE") {
        const { centre, radius } = interior;
        const reach = new Vector3(radius, 0, radius);
        return new Box3(centre.clone().sub(reach), centre.clone().add(reach).setY(centre.y + 2)).expandByPoint(target);
      }
      const top = orbit.current?.height ?? 0;
      return new Box3(new Vector3(-TOWER_PAN, 0, -TOWER_PAN), new Vector3(TOWER_PAN, top, TOWER_PAN)).expandByPoint(target);
    };

    const setNear = (near: number) => {
      const camera = c.camera as PerspectiveCamera;
      if (camera.near === near) return;
      camera.near = near;
      camera.updateProjectionMatrix();
    };

    const settle = ({ position, target }: CameraPose, mode: ViewMode) => {
      release();
      const eye = new Vector3(...position);
      const look = new Vector3(...target);
      if (mode === "ROOM") look.sub(eye).setLength(LOOK_DISTANCE).add(eye);
      void c.setLookAt(...eye.toArray(), ...look.toArray(), false);
      c.normalizeRotations();

      const limit = { ...LIMITS[mode], ...(mode === "TOWER" ? orbit.current : null) };
      setNear(NEAR[mode]);
      Object.assign(c, {
        minDistance: limit.min,
        maxDistance: limit.max,
        minPolarAngle: limit.minPolar,
        maxPolarAngle: limit.maxPolar,
        // Negative speeds make a drag pull the view, as in a panorama.
        azimuthRotateSpeed: mode === "ROOM" ? -0.35 : 0.8,
        polarRotateSpeed: mode === "ROOM" ? -0.35 : 0.8,
        truckSpeed: mode === "ROOM" ? 0 : 2,
        // Scrolling closes in on whatever is under the pointer.
        dollyToCursor: mode !== "ROOM",
        smoothTime: 0.35,
        draggingSmoothTime: 0.18,
        enabled: true,
      });
      // Moving the view climbs the tower, but slides across the floor of a home.
      const home = mode === "DOLLHOUSE";
      c.mouseButtons.right = home ? ACTION.SCREEN_PAN : ACTION.TRUCK;
      // The library supports this action for two fingers, but its types leave it out.
      c.touches.two = (home ? ACTION.TOUCH_DOLLY_SCREEN_PAN : ACTION.TOUCH_DOLLY_TRUCK) as typeof c.touches.two;
      if (mode !== "ROOM") c.setBoundary(panArea(mode, look));
      setViewMode(mode);
      setTransitioning(false);
    };

    const currentPose = (): CameraPose => {
      const position = c.getPosition(new Vector3(), false);
      const target = c.getTarget(new Vector3(), false);
      if (flight.current) {
        // Flights only set a direction, with the target 1 m ahead. The next flight needs the real
        // subject, or it would look past the tower, so push the target out to the same distance.
        const reach = position.distanceTo(new Vector3(...flight.current.to.target));
        target.sub(position).setLength(reach).add(position);
      } else if (useViewerStore.getState().viewMode === "ROOM") {
        // Looking round a room turns about a point just ahead of the eye, too near to fly from.
        target.sub(position).setLength(3).add(position);
      }
      return { position: position.toArray() as Vec3, target: target.toArray() as Vec3 };
    };

    let fade: gsap.core.Timeline | null = null;
    const drop = () => {
      flight.current?.held?.kill();
      flight.current?.tween.kill();
      flight.current = null;
    };

    const fly = ({ to, mode, from: start, waypoints = [], look, longest, arrive, cut, free = false }: FlightRequest) => {
      const from = start ?? currentPose();
      const waiting = flight.current?.onStill;
      const interrupted = !start && flight.current !== null && !flight.current.held;
      drop();
      fade?.kill();
      waiting?.();
      c.enabled = false;
      setTransitioning(true);
      const inwards = mode !== "TOWER" && interior.staged && !interior.close;
      const indoorEnd = inwards ? to.position : mode === "TOWER" && interior.close && !start ? from.position : null;
      if (!indoorEnd) setNear(Math.min(NEAR[mode], NEAR[useViewerStore.getState().viewMode]));
      // Set at take-off, so the backdrop changes during the flight.
      setViewMode(mode);

      if (cut || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
        fade = gsap
          .timeline()
          .to(domElement, { opacity: 0, duration: 0.18 })
          .add(() => settle(to, mode))
          .to(domElement, { opacity: 1, duration: 0.25 });
        return;
      }

      release();
      const path = buildCameraPath(from, waypoints, to, look);
      const progress = { t: 0 };
      // A redirected flight is already moving, so it skips the slow start.
      const ease = arrive ? arriving : gsap.parseEase(interrupted ? "sine.out" : "sine.inOut");
      const duration = flightDuration(path, ease, longest, free ? WALK_TURN : undefined);
      flight.current = {
        path,
        mode,
        to,
        progress,
        free,
        indoorEnd,
        tween: gsap.to(progress, {
          t: 1,
          duration,
          ease,
        }),
        deadline: performance.now() + duration * 2000 + 1000,
      };
    };

    const hold = (onStill: () => void) => {
      const f = flight.current;
      if (!f) return onStill();
      f.held?.kill();
      f.onStill = onStill;
      const stopped = () => {
        // Hands the camera back while the caller works, however long that takes.
        if (flight.current === f) {
          const pose = currentPose();
          drop();
          settle(pose, f.mode);
          onStill();
        }
      };
      f.held = gsap.to(f.tween, { timeScale: 0, duration: HOLD, ease: "none", onComplete: stopped });
    };

    // Pressing or scrolling hands the camera straight back, except on the way in or out of a home.
    const takeOver = () => {
      const f = flight.current;
      if (!f || f.held) return;
      const above = f.mode === "DOLLHOUSE" && interior.open && interior.walk === 0;
      if (!f.free && !above && !(f.mode === "TOWER" && !interior.open)) return;
      const pose = currentPose();
      drop();
      settle(pose, f.mode);
    };
    const down = (e: PointerEvent) => {
      takeOver();
      // Shift-drag moves the view, for trackpads where a right-drag is awkward.
      c.mouseButtons.left = e.shiftKey ? c.mouseButtons.right : ACTION.ROTATE;
    };
    const listeners = new AbortController();
    const options = { capture: true, passive: true, signal: listeners.signal };
    domElement.addEventListener("pointerdown", down, options);
    domElement.addEventListener("wheel", takeOver, options);

    settle(start.current.pose, start.current.mode);
    const unregister = registerCamera({
      fly,
      hold,
      position: () => currentPose().position,
      move: (forward, right) => {
        void c.forward(forward, false);
        void c.truck(right, 0, false);
      },
      turn: (angle) => void c.rotate(angle, 0, false),
    });

    settleRef.current = settle;
    return () => {
      unregister();
      listeners.abort();
      drop();
      fade?.kill();
      setTransitioning(false);
    };
  }, [domElement]);

  useFrame(() => {
    const f = flight.current;
    const c = controls.current;
    if (!f || !c) return;
    if (f.progress.t >= 1 || performance.now() > f.deadline) {
      f.held?.kill();
      f.tween.kill();
      flight.current = null;
      settleRef.current(f.to, f.mode);
      f.onStill?.();
      return;
    }
    const { position: p, direction: d } = scratch.current;
    f.path.sample(f.progress.t, p, d);
    // A tiny near distance makes far surfaces flicker, so it shrinks only on coming close.
    if (f.indoorEnd) {
      const [x, y, z] = f.indoorEnd;
      const lens = c.camera as PerspectiveCamera;
      lens.near = MathUtils.clamp(Math.hypot(p.x - x, p.y - y, p.z - z) * 0.02, f.mode === "TOWER" ? NEAR.ROOM : NEAR[f.mode], NEAR.TOWER);
      lens.updateProjectionMatrix();
    }
    void c.setLookAt(p.x, p.y, p.z, p.x + d.x, p.y + d.y, p.z + d.z, false);
  }, -2); // Before CameraControls updates, so there's no frame of lag.

  return <CameraControls ref={controls} makeDefault />;
}
