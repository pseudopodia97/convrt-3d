"use client";

import { CameraControls } from "@react-three/drei";
import { useFrame, useThree } from "@react-three/fiber";
import gsap from "gsap";
import { useEffect, useRef } from "react";
import { Vector3, type PerspectiveCamera } from "three";
import {
  buildCameraPath,
  flightDuration,
  type CameraPath,
  type CameraPose,
} from "@/lib/geometry/cameraPath";
import { useViewerStore, type ViewMode } from "@/store/useViewerStore";
import type { Vec3 } from "@/types/project";
import { registerCamera, type FlightRequest } from "./cameraApi";

/** In ROOM mode the orbit target sits just ahead of the eye, so dragging looks around in place. */
const LOOK_DISTANCE = 0.05;

const LIMITS: Record<ViewMode, { min: number; max: number; minPolar: number; maxPolar: number }> = {
  TOWER: { min: 45, max: 260, minPolar: 0.35, maxPolar: Math.PI / 2 - 0.04 },
  DOLLHOUSE: { min: 5, max: 90, minPolar: 0.1, maxPolar: Math.PI / 2 - 0.12 },
  ROOM: { min: LOOK_DISTANCE, max: LOOK_DISTANCE, minPolar: 0.6, maxPolar: 2.4 },
};

interface Flight {
  path: CameraPath;
  mode: ViewMode;
  to: CameraPose;
  progress: { t: number };
  tween: gsap.core.Tween;
  /** Being eased to a stop. */
  held?: gsap.core.Tween;
}

/** Seconds a held flight takes to stop. */
const HOLD = 0.3;

/** Nearest visible distance. A larger value outdoors keeps far surfaces from flickering. */
const NEAR: Record<ViewMode, number> = { TOWER: 1, DOLLHOUSE: 0.2, ROOM: 0.04 };

export interface OrbitLimits {
  min: number;
  max: number;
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
        truckSpeed: 0,
        smoothTime: 0.35,
        draggingSmoothTime: 0.16,
        enabled: true,
      });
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
      }
      return { position: position.toArray() as Vec3, target: target.toArray() as Vec3 };
    };

    let fade: gsap.core.Timeline | null = null;
    const drop = () => {
      flight.current?.held?.kill();
      flight.current?.tween.kill();
      flight.current = null;
    };

    const fly = ({ to, mode, waypoints = [], look }: FlightRequest) => {
      const from = currentPose();
      const interrupted = flight.current !== null && !flight.current.held;
      drop();
      fade?.kill();
      c.enabled = false;
      setTransitioning(true);
      setNear(Math.min(NEAR[mode], NEAR[useViewerStore.getState().viewMode]));
      // Set at take-off, so the backdrop changes during the flight.
      setViewMode(mode);

      if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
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
      const ease = gsap.parseEase(interrupted ? "sine.out" : "sine.inOut");
      flight.current = {
        path,
        mode,
        to,
        progress,
        tween: gsap.to(progress, {
          t: 1,
          duration: flightDuration(path, ease),
          ease,
        }),
      };
    };

    const hold = (onStill: () => void) => {
      const f = flight.current;
      if (!f) return onStill();
      f.held?.kill();
      f.held = gsap.to(f.tween, { timeScale: 0, duration: HOLD, ease: "none", onComplete: onStill });
    };

    settle(start.current.pose, start.current.mode);
    const unregister = registerCamera({ fly, hold, position: () => currentPose().position });

    settleRef.current = settle;
    return () => {
      unregister();
      drop();
      fade?.kill();
      setTransitioning(false);
    };
  }, [domElement]);

  useFrame(() => {
    const f = flight.current;
    const c = controls.current;
    if (!f || !c) return;
    if (f.progress.t >= 1) {
      flight.current = null;
      settleRef.current(f.to, f.mode);
      return;
    }
    const { position: p, direction: d } = scratch.current;
    f.path.sample(f.progress.t, p, d);
    void c.setLookAt(p.x, p.y, p.z, p.x + d.x, p.y + d.y, p.z + d.z, false);
  }, -2); // Before CameraControls updates, so there's no frame of lag.

  return <CameraControls ref={controls} makeDefault />;
}
