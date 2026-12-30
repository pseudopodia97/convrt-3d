"use client";

import { useFrame, useThree } from "@react-three/fiber";
import gsap from "gsap";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Mesh, type Group } from "three";
import { orbitWaypoints, type CameraPose } from "@/lib/geometry/cameraPath";
import { clearArea, dollhouseDistance } from "@/lib/geometry/framing";
import { homeToWorld, placeHome, type HomePlace } from "@/lib/geometry/homePlacement";
import type { TowerLayout, TowerProject } from "@/lib/geometry/towerLayout";
import { useViewerStore } from "@/store/useViewerStore";
import type { FloorPlanTemplate, Vec3 } from "@/types/project";
import { getCamera } from "../cameraApi";
import { interior } from "../interior";
import { setOpening } from "../tower/towerState";
import { Home, preloadHomes } from "./Home";
import { warmUp } from "./warmUp";

/** The tower has melted into the backdrop by here, so it can stop being drawn. */
const GONE = 0.92;
/** Camera height above the home, as an angle from the horizon. */
const PITCH = 0.96;

/** Times the final distance from the axis beyond which a flight starts from the overview. */
const FAR = 1.8;

const screenArea = () => clearArea(window.innerWidth, window.innerHeight);

/** Looks down into the home from outside the tower, over its balcony. */
function homePose(place: HomePlace): CameraPose {
  const area = screenArea();
  const distance = Math.max(place.width, place.depth) * dollhouseDistance(area.aspect);
  const azimuth = place.angle + 0.42;
  const across = Math.cos(PITCH) * distance;
  const [x, y, z] = place.centre;
  // Off centre, towards the part the inspector leaves clear.
  const shift = distance * area.shift;
  const drop = area.stacked ? distance * 0.16 : 0;
  const target: Vec3 = [
    x + Math.cos(azimuth) * shift + Math.sin(azimuth) * drop,
    y + 0.6,
    z - Math.sin(azimuth) * shift + Math.cos(azimuth) * drop,
  ];
  return {
    position: [
      target[0] + Math.sin(azimuth) * across,
      target[1] + Math.sin(PITCH) * distance,
      target[2] + Math.cos(azimuth) * across,
    ],
    target,
  };
}

/** Closer view of one room, from the side the camera is already on. */
function roomPose(place: HomePlace, plan: FloorPlanTemplate, roomId: string, from: Vec3): CameraPose | null {
  const room = plan.rooms.find((r) => r.id === roomId);
  if (!room) return null;
  const xs = room.polygon.map((p) => p[0]);
  const ys = room.polygon.map((p) => p[1]);
  const [w, d] = [Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)];
  const area = screenArea();
  const middle = homeToWorld(place, [(Math.max(...xs) + Math.min(...xs)) / 2, 0.7, (Math.max(...ys) + Math.min(...ys)) / 2]);
  const distance = Math.max(w, d) * (area.stacked ? 1.7 : 1.05 * Math.max(1, 1.25 / area.aspect)) + 3.2;
  const azimuth = Math.atan2(from[0] - middle[0], from[2] - middle[2]);
  const shift = distance * area.shift;
  const target: Vec3 = [middle[0] + Math.cos(azimuth) * shift, middle[1], middle[2] - Math.sin(azimuth) * shift];
  const across = Math.cos(PITCH) * distance;
  return {
    position: [
      target[0] + Math.sin(azimuth) * across,
      target[1] + Math.sin(PITCH) * distance,
      target[2] + Math.cos(azimuth) * across,
    ],
    target,
  };
}

/** With reduced motion, the tower switches in one step while the camera's fade has the screen dark. */
function openingTiming(duration: number, delay = 0): gsap.TweenVars {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ? { duration: 0.01, delay: 0.18 }
    : { duration, delay, ease: "sine.inOut" };
}

interface HomeStageProps {
  project: TowerProject;
  layout: TowerLayout;
  /** Everything outdoors, hidden once the home stands alone. */
  children: ReactNode;
  /** How close the camera may pass to the tower's axis. */
  clearance: number;
  /** Where to return to when leaving a home on this floor. */
  floorPose: (floor: number, from: Vec3) => CameraPose;
}

/**
 * Opens a home inside the tower. The home is built at its real position, compiled while still
 * hidden, then revealed as the floors above it rise and dissolve.
 */
export function HomeStage({ project, layout, children, clearance, floorPose }: HomeStageProps) {
  // Stays set after leaving, until the tower has closed again. A new object for every visit.
  const [visit, setVisit] = useState<{ unitId: string } | null>(null);

  const shown = useMemo(() => {
    const unit = project.units.find((u) => u.unitId === visit?.unitId);
    const plan = project.plans.find((p) => p.id === unit?.templateId);
    const place = unit && plan && placeHome(layout, project.units, unit, plan);
    return unit && plan && place ? { unit, plan, place } : null;
  }, [project, layout, visit]);

  const outdoors = useRef<Group>(null);
  const group = useRef<Group>(null);
  const get = useThree((s) => s.get);
  const tween = useRef<gsap.core.Tween | null>(null);

  const onReady = useCallback(() => {
    if (!shown) return;
    const { gl, scene, camera } = get();
    const stage = group.current;
    if (!stage) return;
    const { place } = shown;
    interior.centre.set(...place.centre);
    interior.radius = Math.hypot(place.width, place.depth) / 2 + 3;

    void warmUp(gl, scene, camera, stage).then(() => {
      const state = useViewerStore.getState();
      const api = getCamera();
      if (state.selectedUnitId !== shown.unit.unitId || !api || group.current !== stage) return;
      const to = homePose(place);
      const from = api.position();
      // From the overview, the camera closes in on the floor before the tower opens.
      const far = Math.hypot(from[0], from[2]) > Math.hypot(to.position[0], to.position[2]) * FAR;
      api.fly({ to, mode: "DOLLHOUSE", look: "target", waypoints: orbitWaypoints(from, to.position, clearance) });
      tween.current?.kill();
      tween.current = gsap.to(interior, {
        open: 1,
        ...openingTiming(4.2, far ? 1.3 : 0),
        onComplete: () => useViewerStore.getState().setHomeOpen(true),
      });
    });
  }, [shown, get, clearance]);

  useEffect(
    () =>
      useViewerStore.subscribe((s, before) => {
        const api = getCamera();
        if (!api) return;
        // Building a home stalls the page for a moment, so the camera is brought to rest first.
        const enter = (unitId: string) =>
          api.hold(() => {
            if (useViewerStore.getState().selectedUnitId === unitId) setVisit({ unitId });
          });
        if (s.selectedUnitId && s.selectedUnitId !== before.selectedUnitId) {
          // While the last home is still closing, `onComplete` below opens the next one.
          if (interior.open === 0) enter(s.selectedUnitId);
        } else if (before.selectedUnitId && !s.selectedUnitId) {
          tween.current?.kill();
          if (interior.open === 0) {
            setVisit(null);
            // Left before the home was ready, with the camera held on its way to the floor.
            if (!s.isTransitioning || s.selectedFloor === null) return;
            const from = api.position();
            const to = floorPose(s.selectedFloor, from);
            api.fly({ to, mode: "TOWER", look: "target", waypoints: orbitWaypoints(from, to.position, clearance) });
            return;
          }
          const from = api.position();
          const floor = shown?.unit.floor ?? 1;
          const to = floorPose(floor, from);
          api.fly({ to, mode: "TOWER", look: "target", waypoints: orbitWaypoints(from, to.position, clearance) });
          tween.current = gsap.to(interior, {
            open: 0,
            ...openingTiming(3.2),
            onComplete: () => {
              setVisit(null);
              const next = useViewerStore.getState().selectedUnitId;
              if (next) enter(next);
            },
          });
        } else if (shown && s.selectedUnitId && s.homeOpen && s.activeRoomId !== before.activeRoomId) {
          const to = s.activeRoomId
            ? roomPose(shown.place, shown.plan, s.activeRoomId, api.position())
            : homePose(shown.place);
          if (to) api.fly({ to, mode: "DOLLHOUSE", look: "target" });
        }
      }),
    [shown, clearance, floorPose],
  );

  useEffect(
    () => () => {
      tween.current?.kill();
      interior.open = 0;
      setOpening(0, 0, 0, 1);
    },
    [],
  );

  useEffect(
    () =>
      useViewerStore.subscribe((s, before) => {
        if (s.selectedFloor !== null && before.selectedFloor === null) preloadHomes();
      }),
    [],
  );

  // Fits the view again after the window changes width, or a phone is turned.
  useEffect(() => {
    let width = window.innerWidth;
    let timer = 0;
    const refit = () => {
      const { homeOpen, isTransitioning, activeRoomId } = useViewerStore.getState();
      const api = getCamera();
      if (!shown || !api || !homeOpen || isTransitioning) return;
      const to = activeRoomId
        ? roomPose(shown.place, shown.plan, activeRoomId, api.position())
        : homePose(shown.place);
      if (to) api.fly({ to, mode: "DOLLHOUSE", look: "target" });
    };
    const resized = () => {
      if (window.innerWidth === width) return;
      width = window.innerWidth;
      window.clearTimeout(timer);
      timer = window.setTimeout(refit, 300);
    };
    window.addEventListener("resize", resized);
    return () => {
      window.removeEventListener("resize", resized);
      window.clearTimeout(timer);
    };
  }, [shown]);

  const casting = useRef(true);
  useFrame(({ gl }) => {
    const { open } = interior;
    setOpening(open, interior.centre.y, layout.floorHeight, gl.domElement.height);
    if (group.current) group.current.visible = open > 0;
    const world = outdoors.current;
    if (!world) return;
    world.visible = open < GONE;
    // The dissolving floors would otherwise keep the home in their shade.
    const casts = open < 0.3;
    if (casts !== casting.current) {
      casting.current = casts;
      world.traverse((o) => {
        if (!(o instanceof Mesh)) return;
        o.userData.casts ??= o.castShadow;
        o.castShadow = casts && o.userData.casts;
      });
    }
  });

  return (
    <>
      <group ref={outdoors}>{children}</group>
      {shown && (
        // Lifted a little, so its floor never shares a surface with the tower's slab.
        <group
          ref={group}
          position={[shown.place.centre[0], shown.place.centre[1] + 0.02, shown.place.centre[2]]}
          rotation-y={shown.place.angle}
          visible={false}
        >
          <group position={[-shown.place.planCentre[0], 0, -shown.place.planCentre[1]]}>
            <Home
              key={shown.unit.unitId}
              plan={shown.plan}
              place={shown.place}
              facade={project.site.facadeStyle}
              onReady={onReady}
            />
          </group>
        </group>
      )}
    </>
  );
}
