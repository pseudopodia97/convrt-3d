"use client";

import { useFrame, useThree } from "@react-three/fiber";
import gsap from "gsap";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { MathUtils, Mesh, type Group, type PerspectiveCamera } from "three";
import { orbitWaypoints, type CameraPose } from "@/lib/geometry/cameraPath";
import { clearArea, dollhouseDistance } from "@/lib/geometry/framing";
import { fitOpenings, homeToWorld, onWall, placeHome, worldToHome, type HomePlace } from "@/lib/geometry/homePlacement";
import type { TowerLayout, TowerProject } from "@/lib/geometry/towerLayout";
import { cladHome } from "@/lib/geometry/facade";
import { balconyDoor, buildWalkGrid, type BalconyDoor, type WalkGrid } from "@/lib/geometry/walkGrid";
import { useViewerStore } from "@/store/useViewerStore";
import type { FloorPlanTemplate, Vec2, Vec3 } from "@/types/project";
import { getCamera } from "../cameraApi";
import { dissolve } from "../dissolve";
import { interior } from "../interior";
import { Instances } from "../tower/Instances";
import { towerMaterials } from "../tower/towerMaterials";
import { setOpening, towerUniforms } from "../tower/towerState";
import { Home, preloadHomes } from "./Home";
import { EYE, walkTo } from "./Walker";
import { warmUp } from "./warmUp";

/** Meters from the end of the flight at which the home takes the tower's place. */
const NEARLY = 8;
/** From further away than this, the flight in glides over its last stretch. */
const FAR = 45;
/** Camera height above the home, as an angle from the horizon. */
const PITCH = 0.96;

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

/** With reduced motion, the roof switches in one step while the camera's fade has the screen dark. */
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
 * hidden. The camera zooms towards the floor, and the view dissolves into the home on its own.
 */
export function HomeStage({ project, layout, children, clearance, floorPose }: HomeStageProps) {
  // Stays set after leaving, until the tower has closed again. A new object for every visit.
  const [visit, setVisit] = useState<{ unitId: string } | null>(null);

  const shown = useMemo(() => {
    const unit = project.units.find((u) => u.unitId === visit?.unitId);
    const plan = project.plans.find((p) => p.id === unit?.templateId);
    const place = unit && plan && placeHome(layout, project.units, unit, plan);
    if (!unit || !plan || !place) return null;
    const { facadeStyle } = project.site;
    const openings = fitOpenings(plan, place, facadeStyle !== "MODERN_CONCRETE");
    const inWorld = openings.flatMap((o) => {
      const wall = plan.walls.find((w) => w.id === o.wallId);
      if (!wall) return [];
      const [a, b] = [o.offset, o.offset + o.width].map((along): Vec2 => {
        const [x, y] = onWall(wall, along);
        const [wx, , wz] = homeToWorld(place, [x, 0, y]);
        return [wx, wz];
      });
      return [{ a, b, sill: o.sillHeight, height: o.height }];
    });
    const skin = cladHome(layout, unit.floor, [place.centre[0], place.centre[2]], facadeStyle, inWorld);
    return { unit, plan, place, skin, grid: buildWalkGrid(plan, openings), door: balconyDoor(plan, openings) };
  }, [project, layout, visit]);

  const outdoors = useRef<Group>(null);
  const group = useRef<Group>(null);
  const skin = useRef<Group>(null);
  const get = useThree((s) => s.get);
  const roof = useRef<gsap.core.Tween | null>(null);
  /** Coming down into a room: the ceiling closes once the camera is under it. */
  const landing = useRef(false);
  /** Where a flight to a home ends, until it is close enough for the home to appear. */
  const nearing = useRef<Vec3 | null>(null);

  /** Flying in from outside: the home counts as open once the camera is through the door. */
  const entering = useRef(false);
  /** Flying out to the tower: closes the home once the camera has landed. */
  const leaving = useRef<(() => void) | null>(null);
  /** Changes the tower for the home, or back, once the current frame is drawn. */
  const swap = useRef<(() => void) | null>(null);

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
    roof.current?.kill();
    landing.current = false;
    const walking = useViewerStore.getState().homeView === "WALK";
    interior.walk = 0;

    const prepared = warmUp(gl, scene, camera, stage).catch((error) => console.warn("Home not warmed up.", error));
    void prepared.then(() => {
      const state = useViewerStore.getState();
      const api = getCamera();
      if (state.selectedUnitId !== shown.unit.unitId || !api || group.current !== stage) return;
      const from = api.position();
      if (walking) {
        // The home takes the place of its painted facade at once, while the camera is still far off.
        interior.walk = 1;
        interior.open = true;
        entering.current = true;
        const living = standIn(plan, grid, null);
        if (!door) {
          api.fly({ to: poseIn(place, living.at, living.lookAt), mode: "ROOM", cut: true });
          return;
        }
        // Round to the balcony, straight in through its open door, to a spot just inside.
        const { gap, out } = door;
        const inside = grid.nearest([gap[0] - out[0] * 1.1, gap[1] - out[1] * 1.1]) ?? living.at;
        const [entry] = runway(place, door, [24]);
        api.fly({
          to: poseIn(place, inside, [living.at[0], 1.25, living.at[1]]),
          mode: "ROOM",
          look: "target",
          longest: 7.5,
          arrive: true,
          waypoints: [...orbitWaypoints(from, entry, clearance), ...runway(place, door, [24, 16, 10, 6, 3, 1.2, 0])],
        });
        return;
      }
      const to = homePose(place);
      // Zooms in on the floor first. The home only appears once the camera is nearly there.
      api.fly({
        to,
        mode: "DOLLHOUSE",
        look: "target",
        arrive: Math.hypot(from[0] - to.position[0], from[2] - to.position[2]) > FAR,
        waypoints: orbitWaypoints(from, to.position, clearance),
      });
      nearing.current = to.position;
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
        if (s.selectedUnitId !== before.selectedUnitId) {
          roof.current?.kill();
          landing.current = false;
          nearing.current = null;
          entering.current = false;
          leaving.current = null;
          swap.current = null;
          if (interior.open && shown) {
            const { unit, place, grid, door } = shown;
            const close = () => {
              interior.open = false;
              interior.walk = 0;
              setVisit(null);
            };
            const from = api.position();
            const here = worldToHome(place, from);
            const onBalcony = grid.roomAt(here)?.roomType === "BALCONY";
            const route = door && (onBalcony ? [here] : grid.route(here, door.gap));
            const walking = interior.walk > 0.5 && !s.selectedUnitId;
            if (walking && (!interior.indoors || (door && route))) {
              // Out through the balcony door, then round to face the tower. From outside, straight there.
              const path = interior.indoors && door ? runway(place, door, onBalcony ? [4, 8, 14] : [1.2, 3, 7, 14]) : [];
              const outside = path.at(-1) ?? from;
              const steps = path.length && route ? route.slice(1).map(([x, y]) => homeToWorld(place, [x, EYE, y])) : [];
              const to = floorPose(unit.floor, outside);
              interior.walk = 1;
              leaving.current = close;
              api.fly({
                to,
                mode: "TOWER",
                look: path.length ? "travel" : "target",
                waypoints: [...steps, ...path, ...orbitWaypoints(outside, to.position, clearance)],
              });
              return;
            }
            swap.current = () => {
              close();
              // Pulls back from just outside the home's floor, wherever the camera was.
              const to = floorPose(unit.floor, homePose(place).position);
              const [x, y, z] = to.position;
              const near: CameraPose = { position: [x * 0.8, y - 3, z * 0.8], target: to.target };
              api.fly({ from: near, to, mode: "TOWER", look: "target" });
              const next = useViewerStore.getState().selectedUnitId;
              if (next) enter(next);
            };
          } else if (s.selectedUnitId) {
            enter(s.selectedUnitId);
          } else {
            setVisit(null);
            // Left before the home was ready, with the camera stopped on its way to the floor.
            if (s.selectedFloor === null) return;
            const from = api.position();
            const to = floorPose(s.selectedFloor, from);
            api.fly({ to, mode: "TOWER", look: "target", waypoints: orbitWaypoints(from, to.position, clearance) });
          }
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
        }
      }),
    [shown, clearance, floorPose],
  );

  useEffect(() => {
    interior.staged = true;
    return () => {
      roof.current?.kill();
      interior.walk = 0;
      interior.open = interior.close = interior.indoors = interior.staged = false;
      towerUniforms.openGain.value = 1;
      setOpening(false, 0, 0, 0, 1);
    };
  }, [],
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
      const { homeOpen, homeView, isTransitioning } = useViewerStore.getState();
      const api = getCamera();
      if (!shown || !api || !homeOpen || isTransitioning || homeView === "WALK") return;
      api.fly({ to: homePose(shown.place), mode: "DOLLHOUSE", look: "target" });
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
      open && x > box.x && x < box.y && z > box.z && z < box.w && y > level && y < level + layout.floorHeight;
    if (landing.current && y < level + 2.4) {
      landing.current = false;
      roof.current = gsap.to(interior, { walk: 1, duration: 0.9, ease: "sine.out" });
    }

    const { viewMode, isTransitioning: flying } = useViewerStore.getState();
    interior.close = open && (interior.indoors || interior.walk <= 0.5 || viewMode === "DOLLHOUSE");
    if (entering.current && (interior.indoors || !flying)) {
      entering.current = false;
      useViewerStore.getState().setHomeOpen(true);
    }

    if (leaving.current && !flying) {
      leaving.current();
      leaving.current = null;
    }

    const end = nearing.current;
    if (end) {
      if (!flying || Math.hypot(x - end[0], y - end[1], z - end[2]) < NEARLY) {
        nearing.current = null;
        swap.current = () => {
          interior.open = true;
          if (group.current) group.current.visible = true;
          useViewerStore.getState().setHomeOpen(true);
        };
      }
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

    setOpening(open, interior.walk, level, layout.floorHeight, gl.domElement.height);
    if (group.current) group.current.visible = open;
    if (skin.current) skin.current.visible = open && interior.walk > 0.5;
    const world = outdoors.current;
    if (!world) return;
    world.visible = !open || interior.walk > 0;
    // The floors above would otherwise keep the home in their shade.
    const casts = !interior.close;
    if (casts !== casting.current) {
      casting.current = casts;
      world.traverse((o) => {
        if (!(o instanceof Mesh)) return;
        o.userData.casts ??= o.castShadow;
        o.castShadow = casts && o.userData.casts;
      });
    }
  });

  const skinOf = towerMaterials(project.site.facadeStyle, true);

  // Runs after the frame is drawn, which is when it can still be copied.
  useFrame(({ gl }) => {
    const change = swap.current;
    if (!change) return;
    swap.current = null;
    try {
      dissolve(gl.domElement);
    } finally {
      change();
    }
  }, 2);

  return (
    <>
      <group ref={outdoors}>{children}</group>
      {shown && (
        <group ref={skin} visible={false}>
          <Instances parts={shown.skin.glass} material={skinOf.glass} />
          <Instances parts={shown.skin.walls} material={skinOf.walls} receiveShadow />
          <Instances parts={shown.skin.frames} material={skinOf.frames} />
          <Instances parts={shown.skin.fins} material={skinOf.frames} />
        </group>
      )}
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
