"use client";

import { useFrame, useThree } from "@react-three/fiber";
import gsap from "gsap";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Mesh, type Group } from "three";
import { orbitWaypoints, type CameraPose } from "@/lib/geometry/cameraPath";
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

const isPortrait = () => window.innerWidth < window.innerHeight;

/** Looks down into the home from outside the tower, over its balcony. */
function homePose(place: HomePlace): CameraPose {
  const portrait = isPortrait();
  const distance = Math.max(place.width, place.depth) * (portrait ? 3.3 : 1.78);
  const azimuth = place.angle + 0.42;
  const across = Math.cos(PITCH) * distance;
  const [x, y, z] = place.centre;
  // Off centre, towards the side the inspector leaves clear.
  const shift = portrait ? 0 : distance * 0.1;
  const drop = portrait ? distance * 0.16 : 0;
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
  const target = homeToWorld(place, [(Math.max(...xs) + Math.min(...xs)) / 2, 0.7, (Math.max(...ys) + Math.min(...ys)) / 2]);
  const distance = Math.max(w, d) * (isPortrait() ? 1.7 : 1.05) + 3.2;
  const azimuth = Math.atan2(from[0] - target[0], from[2] - target[2]);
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
function openingTiming(duration: number): gsap.TweenVars {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ? { duration: 0.01, delay: 0.18 }
    : { duration, ease: "sine.inOut" };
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
  const selected = useViewerStore((s) => s.selectedUnitId);
  // Stays set after leaving, until the tower has closed again.
  const [shownId, setShownId] = useState<string | null>(null);
  if (selected && selected !== shownId) setShownId(selected);

  const shown = useMemo(() => {
    const unit = project.units.find((u) => u.unitId === shownId);
    const plan = project.plans.find((p) => p.id === unit?.templateId);
    const place = unit && plan && placeHome(layout, project.units, unit, plan);
    return unit && plan && place ? { unit, plan, place } : null;
  }, [project, layout, shownId]);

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
      api.fly({ to, mode: "DOLLHOUSE", look: "target", waypoints: orbitWaypoints(from, to.position, clearance) });
      tween.current?.kill();
      tween.current = gsap.to(interior, {
        open: 1,
        ...openingTiming(4.2),
        onComplete: () => useViewerStore.getState().setHomeOpen(true),
      });
    });
  }, [shown, get, clearance]);

  useEffect(
    () =>
      useViewerStore.subscribe((s, before) => {
        const api = getCamera();
        if (!api) return;
        if (before.selectedUnitId && !s.selectedUnitId) {
          tween.current?.kill();
          if (interior.open === 0) {
            setShownId(null);
            return;
          }
          const from = api.position();
          const floor = shown?.unit.floor ?? 1;
          const to = floorPose(floor, from);
          api.fly({ to, mode: "TOWER", look: "target", waypoints: orbitWaypoints(from, to.position, clearance) });
          tween.current = gsap.to(interior, {
            open: 0,
            ...openingTiming(3.2),
            onComplete: () => setShownId(null),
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
