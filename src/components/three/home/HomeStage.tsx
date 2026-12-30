"use client";

import { useFrame, useThree } from "@react-three/fiber";
import gsap from "gsap";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { MathUtils, Mesh, type Group, type PerspectiveCamera } from "three";
import { orbitWaypoints, type CameraPose } from "@/lib/geometry/cameraPath";
import { clearArea, dollhouseDistance } from "@/lib/geometry/framing";
import { fitOpenings, homeToWorld, placeHome, worldToHome, type HomePlace } from "@/lib/geometry/homePlacement";
import type { TowerLayout, TowerProject } from "@/lib/geometry/towerLayout";
import { balconyDoor, buildWalkGrid, type BalconyDoor, type WalkGrid } from "@/lib/geometry/walkGrid";
import { useViewerStore } from "@/store/useViewerStore";
import type { FloorPlanTemplate, Vec2, Vec3 } from "@/types/project";
import { getCamera } from "../cameraApi";
import { interior } from "../interior";
import { setOpening, towerUniforms } from "../tower/towerState";
import { Home, preloadHomes } from "./Home";
import { EYE, walkTo } from "./Walker";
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

/** Vertical field of view in degrees: a long lens for the building, a wide one for rooms. */
const FOV = { outside: 42, inside: 58, insidePortrait: 74 };
/** The view outside is brightened by this much from indoors, as an eye used to daylight sees it. */
const VIEW_GAIN = 1.5;

/** Where to stand in a room, and what to look at, in the plan. */
function standIn(plan: FloorPlanTemplate, grid: WalkGrid, roomId: string | null) {
  const room = plan.rooms.find((r) => r.id === roomId) ?? plan.rooms.find((r) => r.roomType === "LIVING") ?? plan.rooms[0];
  const { position, target: lookAt } = room.cameraPose;
  const wanted: Vec2 = [position[0], position[2]];
  // Clear of open doors: the view must reach well into the room, off to both sides too.
  const open = (at: Vec2) => {
    const [dx, dy] = [lookAt[0] - at[0], lookAt[2] - at[1]];
    const length = Math.hypot(dx, dy);
    if (length < 1 || grid.roomAt(at) !== room) return false;
    return [-0.45, 0, 0.45].every((turn) => {
      const [cos, sin] = [(Math.cos(turn) * 0.9) / length, (Math.sin(turn) * 0.9) / length];
      return grid.sees(at, [at[0] + dx * cos - dy * sin, at[1] + dx * sin + dy * cos]);
    });
  };
  return { at: grid.nearest(wanted, 2.5, open) ?? grid.nearest(wanted) ?? wanted, lookAt };
}

const poseIn = (place: HomePlace, at: Vec2, lookAt: Vec3): CameraPose => ({
  position: homeToWorld(place, [at[0], EYE, at[1]]),
  target: homeToWorld(place, lookAt),
});

/** Points on a straight line out from the balcony door, nearest first, at eye level then rising. */
const runway = (place: HomePlace, { gap, out }: BalconyDoor, distances: number[]) =>
  distances.map((d) =>
    homeToWorld(place, [gap[0] + out[0] * d, EYE + Math.max(0, d - 6) * 0.12, gap[1] + out[1] * d]),
  );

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
    if (!unit || !plan || !place) return null;
    const openings = fitOpenings(plan, place, project.site.facadeStyle !== "MODERN_CONCRETE");
    return { unit, plan, place, grid: buildWalkGrid(plan, openings), door: balconyDoor(plan, openings) };
  }, [project, layout, visit]);

  const outdoors = useRef<Group>(null);
  const group = useRef<Group>(null);
  const get = useThree((s) => s.get);
  const tween = useRef<gsap.core.Tween | null>(null);
  const roof = useRef<gsap.core.Tween | null>(null);
  /** Coming down into a room: the ceiling closes once the camera is under it. */
  const landing = useRef(false);

  const onReady = useCallback(() => {
    if (!shown) return;
    const { gl, scene, camera } = get();
    const stage = group.current;
    if (!stage) return;
    const { place, plan, grid, door } = shown;
    interior.centre.set(...place.centre);
    interior.radius = Math.hypot(place.width, place.depth) / 2 + 3;
    const corners = plan.rooms.flatMap((r) => r.polygon.map(([x, y]) => homeToWorld(place, [x, 0, y])));
    const [xs, zs] = [corners.map((c) => c[0]), corners.map((c) => c[2])];
    const edge = 0.35;
    towerUniforms.openBox.value.set(Math.min(...xs) - edge, Math.max(...xs) + edge, Math.min(...zs) - edge, Math.max(...zs) + edge);
    const walking = useViewerStore.getState().homeView === "WALK";
    roof.current?.kill();
    landing.current = false;
    interior.walk = walking ? 1 : 0;

    void warmUp(gl, scene, camera, stage).then(() => {
      const state = useViewerStore.getState();
      const api = getCamera();
      if (state.selectedUnitId !== shown.unit.unitId || !api || group.current !== stage) return;
      const from = api.position();
      if (walking) {
        const living = standIn(plan, grid, null);
        const done = () => useViewerStore.getState().setHomeOpen(true);
        tween.current?.kill();
        if (!door) {
          api.fly({ to: poseIn(place, living.at, living.lookAt), mode: "ROOM", cut: true });
          tween.current = gsap.to(interior, { open: 1, duration: 0.01, delay: 0.18, onComplete: done });
          return;
        }
        // Round to the balcony, straight in through its open door, to a spot just inside.
        const { gap, out } = door;
        const inside = grid.nearest([gap[0] - out[0] * 1.1, gap[1] - out[1] * 1.1]) ?? living.at;
        const [entry] = runway(place, door, [24]);
        const far = Math.hypot(from[0] - entry[0], from[2] - entry[2]) > 60;
        api.fly({
          to: poseIn(place, inside, [living.at[0], 1.25, living.at[1]]),
          mode: "ROOM",
          look: "target",
          longest: 7.5,
          arrive: true,
          waypoints: [
            ...orbitWaypoints(from, entry, clearance),
            ...runway(place, door, [24, 16, 10, 6, 3, 1.2, 0]),
          ],
        });
        tween.current = gsap.to(interior, { open: 1, ...openingTiming(3, far ? 2 : 0), onComplete: done });
        return;
      }
      const to = homePose(place);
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
          roof.current?.kill();
          landing.current = false;
          if (interior.open === 0) {
            setVisit(null);
            // Left before the home was ready, with the camera stopped on its way to the floor.
            if (s.selectedFloor === null) return;
            const from = api.position();
            const to = floorPose(s.selectedFloor, from);
            api.fly({ to, mode: "TOWER", look: "target", waypoints: orbitWaypoints(from, to.position, clearance) });
            return;
          }
          const from = api.position();
          const floor = shown?.unit.floor ?? 1;
          // From inside, walk out through the balcony door and turn back to face the tower.
          const door = shown && interior.indoors && interior.walk > 0.5 ? shown.door : null;
          const route = door && shown?.grid.route(worldToHome(shown.place, from), door.gap);
          if (shown && door && route) {
            const path = runway(shown.place, door, [1.2, 3, 7, 14]);
            const outside = path[path.length - 1];
            const to = floorPose(floor, outside);
            api.fly({
              to,
              mode: "TOWER",
              waypoints: [
                ...route.slice(1).map(([x, y]) => homeToWorld(shown.place, [x, EYE, y])),
                ...path,
                ...orbitWaypoints(outside, to.position, clearance),
              ],
            });
          } else {
            const to = floorPose(floor, from);
            api.fly({ to, mode: "TOWER", look: "target", waypoints: orbitWaypoints(from, to.position, clearance) });
          }
          tween.current = gsap.to(interior, {
            open: 0,
            ...openingTiming(3.2, route ? 2.4 : 0),
            onComplete: () => {
              interior.walk = 0;
              setVisit(null);
              const next = useViewerStore.getState().selectedUnitId;
              if (next) enter(next);
            },
          });
        } else if (shown && s.selectedUnitId && s.homeOpen && s.homeView !== before.homeView) {
          roof.current?.kill();
          landing.current = s.homeView === "WALK";
          if (s.homeView === "PLAN") {
            // The roof lifts off, and the camera rises through it.
            roof.current = gsap.to(interior, { walk: 0, ...openingTiming(1) });
            api.fly({ to: homePose(shown.place), mode: "DOLLHOUSE", look: "target" });
            return;
          }
          const { at, lookAt } = standIn(shown.plan, shown.grid, s.activeRoomId);
          const to = poseIn(shown.place, at, lookAt);
          const [x, y, z] = to.position;
          // Straight down for the last stretch, clear of the walls.
          api.fly({ to, mode: "ROOM", look: "target", waypoints: [[x, y + 5, z], [x, y + 2.5, z]] });
        } else if (shown && s.homeOpen && s.homeView === "WALK") {
          if (s.roomPicks === before.roomPicks || !s.activeRoomId) return;
          const { at, lookAt } = standIn(shown.plan, shown.grid, s.activeRoomId);
          walkTo(shown.place, shown.grid, at, lookAt);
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
      roof.current?.kill();
      interior.open = interior.walk = 0;
      interior.indoors = false;
      towerUniforms.openGain.value = 1;
      setOpening(0, 0, 0, 0, 1);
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
      const { homeOpen, homeView, isTransitioning, activeRoomId } = useViewerStore.getState();
      const api = getCamera();
      if (!shown || !api || !homeOpen || isTransitioning || homeView === "WALK") return;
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
  useFrame(({ gl, camera, size }, delta) => {
    const { open } = interior;
    const { x, y, z } = camera.position;
    const box = towerUniforms.openBox.value;
    const { y: level } = interior.centre;
    interior.indoors =
      open > 0 && x > box.x && x < box.y && z > box.z && z < box.w && y > level && y < level + layout.floorHeight;
    if (landing.current && y < level + 2.4) {
      landing.current = false;
      roof.current = gsap.to(interior, { walk: 1, duration: 0.9, ease: "sine.out" });
    }

    const ease = 1 - Math.exp(-Math.min(delta, 0.1) * 3);
    const lens = camera as PerspectiveCamera;
    const wide = interior.indoors && interior.walk > 0.5;
    const fov = wide ? (size.width < size.height ? FOV.insidePortrait : FOV.inside) : FOV.outside;
    if (Math.abs(lens.fov - fov) > 0.01) {
      lens.fov = MathUtils.lerp(lens.fov, fov, ease);
      lens.updateProjectionMatrix();
    }
    const gain = towerUniforms.openGain;
    gain.value = MathUtils.lerp(gain.value, wide ? VIEW_GAIN : 1, ease);

    setOpening(open, interior.walk, interior.centre.y, layout.floorHeight, gl.domElement.height);
    if (group.current) group.current.visible = open > 0;
    const world = outdoors.current;
    if (!world) return;
    world.visible = open < GONE || interior.walk > 0;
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
              grid={shown.grid}
              facade={project.site.facadeStyle}
              onReady={onReady}
            />
          </group>
        </group>
      )}
    </>
  );
}
