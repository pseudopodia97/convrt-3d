"use client";

import { useFrame, useThree } from "@react-three/fiber";
import gsap from "gsap";
import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import { MathUtils, Plane, Vector3, type Group, type PerspectiveCamera } from "three";
import type { CameraPose } from "@/lib/geometry/cameraPath";
import { clearArea, dollhouseDistance } from "@/lib/geometry/framing";
import { homeToWorld, worldToHome } from "@/lib/geometry/homePlacement";
import type { TowerProject } from "@/lib/geometry/towerLayout";
import { climb, levelParts, placeLevels, planEstate, type PlacedLevel } from "@/lib/geometry/villa";
import { balconyDoor, buildWalkGrid, standIn, type WalkGrid } from "@/lib/geometry/walkGrid";
import { useViewerStore } from "@/store/useViewerStore";
import type { Vec2, Vec3 } from "@/types/project";
import { getCamera } from "../cameraApi";
import { dissolve } from "../dissolve";
import { Home } from "../home/Home";
import { RoomLamps } from "../home/RoomLamps";
import { RoomThumbnails } from "../home/RoomThumbnails";
import { EYE, walkTo } from "../home/Walker";
import { interior } from "../interior";
import SceneCanvas from "../SceneCanvas";
import { SunPath } from "../tower/SunPath";
import { setOpening, stepNight, towerUniforms } from "../tower/towerState";
import { LevelBoxes } from "./LevelBoxes";
import { VillaEstate } from "./VillaEstate";
import { LevelRoof, LevelShell } from "./VillaHouse";

type Level = PlacedLevel & { grid: WalkGrid };

/** Meters from the end of the flight at which the villa opens. */
const NEARLY = 6;
const PITCH = 0.96;
const FOV = { outside: 42, inside: 58, insidePortrait: 74 };
const VIEW_GAIN = 1.5;
/** Far enough that the cutting plane touches nothing. */
const UNCUT = 1e5;
const nothing = () => {};

const levelNumber = () => useViewerStore.getState().selectedFloor ?? 1;
const size = (levels: PlacedLevel[]) => {
  const width = Math.max(...levels.map((l) => l.walls.x1 - l.walls.x0), 8);
  const depth = Math.max(...levels.map((l) => l.walls.z1 - l.walls.z0), 8);
  return { width, depth, height: (levels.at(-1)?.level.elevationM ?? 0) + 3.4 };
};

/** From the garden, on the sunny south-west side. */
function overviewPose(levels: PlacedLevel[], preview: boolean): CameraPose {
  const { width, depth, height } = size(levels);
  const portrait = !preview && window.innerWidth < window.innerHeight;
  const distance = (Math.max(width, depth, height) * 1.75 + 7) * (portrait ? 1.6 : 1);
  return { position: [-0.55 * distance, height * 0.55 + distance * 0.2, 0.83 * distance], target: [0, height * 0.3 - (portrait ? 2 : 0), 2.5] };
}

function planPose({ place }: PlacedLevel): CameraPose {
  const area = clearArea(window.innerWidth, window.innerHeight);
  const distance = Math.max(place.width, place.depth) * dollhouseDistance(area.aspect) * 1.12;
  const [x, y, z] = place.centre;
  const across = Math.cos(PITCH) * distance;
  const turn = 0.3;
  const shift = distance * area.shift;
  const target: Vec3 = [x + Math.cos(turn) * shift, y + 0.6, z - Math.sin(turn) * shift + (area.stacked ? distance * 0.16 : 1)];
  return { position: [target[0] + Math.sin(turn) * across, target[1] + Math.sin(PITCH) * distance, target[2] + Math.cos(turn) * across], target };
}

/** Where the section cuts through the house, a quarter of its depth in from the front. */
const cutAt = (levels: PlacedLevel[]) => (levels[0] ? MathUtils.lerp(levels[0].walls.z0, levels[0].walls.z1, 0.74) : 0);

function sectionPose(levels: PlacedLevel[]): CameraPose {
  const area = clearArea(window.innerWidth, window.innerHeight);
  const { width, height } = size(levels);
  const distance = Math.max((width * 1.2) / (0.768 * area.aspect), (height * 1.5) / 0.768) + 2;
  const shift = distance * area.shift;
  return { position: [shift - distance * 0.22, height * 0.62 + distance * 0.16, cutAt(levels) + distance * 0.95], target: [shift, height * 0.4, cutAt(levels) - 3] };
}

const inLevel = ({ place }: PlacedLevel, [x, y]: Vec2): Vec3 => homeToWorld(place, [x, EYE, y]);

/** Walks to a room on the next level by the stairs, or fades there when no stairs lead to it. */
function changeLevel(levels: Level[], from: Level, to: Level, roomId: string | null) {
  const api = getCamera();
  if (!api) return;
  const end = standIn(to.plan, to.grid, roomId);
  const pose: CameraPose = { position: inLevel(to, end.at), target: homeToWorld(to.place, end.lookAt) };
  const up = to.number > from.number;
  const [lower, upper] = up ? [from, to] : [to, from];
  const { stair } = lower.level;
  const cut = () => api.fly({ to: pose, mode: "ROOM", cut: true });
  if (!stair || upper.number - lower.number !== 1) return cut();
  const run = Math.hypot(stair.head[0] - stair.foot[0], stair.head[1] - stair.foot[1]);
  const [ux, uy] = [(stair.head[0] - stair.foot[0]) / run, (stair.head[1] - stair.foot[1]) / run];
  const foot: Vec2 = [stair.foot[0] - ux * 0.45, stair.foot[1] - uy * 0.45];
  const head: Vec2 = [stair.head[0] + ux * 0.45, stair.head[1] + uy * 0.45];
  const there = from.grid.route(worldToHome(from.place, api.position()), up ? foot : head);
  const onwards = to.grid.route(up ? head : foot, end.at);
  if (!there || !onwards) return cut();
  const steps = climb(lower, stair, upper.level.elevationM - lower.level.elevationM, EYE);
  api.fly({
    to: pose,
    mode: "ROOM",
    longest: 9,
    waypoints: [...there.slice(1).map((p) => inLevel(from, p)), ...(up ? steps : steps.reverse()), ...onwards.slice(0, -1).map((p) => inLevel(to, p))],
  });
}

/** The villa on its plot. Opens in place: levels above are lifted off, or the whole house is cut through. */
function VillaStage({ project, levels, overview }: { project: TowerProject; levels: Level[]; overview: CameraPose }) {
  const { site } = project;
  const gl = useThree((s) => s.gl);
  const number = useViewerStore((s) => s.selectedFloor ?? 1);
  const open = useViewerStore((s) => s.homeOpen);
  const furnished = useViewerStore((s) => s.showFurniture);
  const images = useViewerStore((s) => s.roomImages);
  const parts = useMemo(() => levels.map((_, i) => levelParts(levels, i, site)), [levels, site]);
  const estate = useMemo(() => planEstate(levels, site), [levels, site]);
  const active = levels.find((l) => l.number === number) ?? levels[0];

  const groups = useRef<(Group | null)[]>([]);
  const roof = useRef<Group>(null);
  const lift = useRef<gsap.core.Tween | null>(null);
  /** Where a flight in ends, until it is close enough for the villa to open. */
  const nearing = useRef<Vec3 | null>(null);
  const landing = useRef(false);
  const entering = useRef(false);
  const leaving = useRef(false);
  /** Changes the scene once the current frame is drawn, under a still of it. */
  const swap = useRef<(() => void) | null>(null);
  // One plane from the start, moved to cut: changing the number of planes recompiles every material.
  const knife = useMemo(() => new Plane(new Vector3(0, 0, -1), UNCUT), []);

  useLayoutEffect(() => {
    gl.clippingPlanes = [knife];
    return () => {
      gl.clippingPlanes = [];
    };
  }, [gl, knife]);

  useLayoutEffect(() => {
    const { width, depth } = size(levels);
    interior.staged = true;
    interior.centre.set(0, 1.5, 0);
    interior.radius = Math.hypot(width, depth) / 2 + 5;
    interior.version += 1;
  }, [levels]);
  useEffect(
    () => () => {
      lift.current?.kill();
      Object.assign(interior, { staged: false, open: false, close: false, indoors: false, walk: 0 });
      towerUniforms.openGain.value = 1;
    },
    [],
  );

  useEffect(
    () =>
      useViewerStore.subscribe((s, before) => {
        const api = getCamera();
        if (!api || !levels.length) return;
        const at = levels.find((l) => l.number === (s.selectedFloor ?? 1)) ?? levels[0];
        const was = levels.find((l) => l.number === (before.selectedFloor ?? 1)) ?? levels[0];
        const plan = () => api.fly({ to: s.section ? sectionPose(levels) : planPose(at), mode: "DOLLHOUSE", look: "target", longest: 2 });

        if (s.selectedUnitId !== before.selectedUnitId) {
          lift.current?.kill();
          nearing.current = null;
          landing.current = entering.current = leaving.current = false;
          swap.current = null;
          const door = balconyDoor(at.plan, at.plan.openings);
          const runway = (distances: number[]) =>
            door ? distances.map((d) => homeToWorld(at.place, [door.gap[0] + door.out[0] * d, EYE + Math.max(0, d - 4) * 0.3, door.gap[1] + door.out[1] * d])) : [];
          if (s.selectedUnitId && s.homeView === "WALK") {
            interior.walk = 1;
            interior.open = true;
            entering.current = true;
            const { at: spot, lookAt } = standIn(at.plan, at.grid, s.activeRoomId);
            const to: CameraPose = { position: inLevel(at, spot), target: homeToWorld(at.place, lookAt) };
            const inside = door && at.number === 1 ? at.grid.nearest([door.gap[0] - door.out[0] * 1.1, door.gap[1] - door.out[1] * 1.1]) : null;
            if (!inside) return api.fly({ to, mode: "ROOM", cut: true });
            api.fly({ to: { position: inLevel(at, inside), target: homeToWorld(at.place, [spot[0], 1.25, spot[1]]) }, mode: "ROOM", look: "target", longest: 6, arrive: true, waypoints: runway([13, 8, 4, 1.2, 0]) });
          } else if (s.selectedUnitId) {
            const to = planPose(at);
            api.fly({ to, mode: "DOLLHOUSE", look: "target", longest: 3 });
            nearing.current = to.position;
          } else if (interior.open) {
            const route = door && was.number === 1 && interior.walk > 0.5 && was.grid.route(worldToHome(was.place, api.position()), door.gap);
            if (route) {
              // Out through the garden door, then round to face the house.
              leaving.current = true;
              api.fly({ to: overview, mode: "TOWER", look: "travel", longest: 7, waypoints: [...route.slice(1).map((p) => inLevel(was, p)), ...runway([1.2, 4, 9])] });
              return;
            }
            swap.current = () => {
              interior.open = false;
              interior.walk = 0;
              const [x, y, z] = overview.position;
              api.fly({ from: { position: [x * 0.8, y * 0.9, z * 0.8], target: overview.target }, to: overview, mode: "TOWER", look: "target" });
            };
          } else {
            api.fly({ to: overview, mode: "TOWER", look: "target", longest: 2.5 });
          }
          return;
        }
        if (!s.selectedUnitId) {
          if (s.floorPicks !== before.floorPicks && s.selectedFloor === null) api.fly({ to: overview, mode: "TOWER", look: "target", longest: 2.5 });
          return;
        }
        if (!s.homeOpen) return;
        if (s.homeView !== before.homeView) {
          lift.current?.kill();
          landing.current = s.homeView === "WALK";
          if (s.homeView === "PLAN") {
            lift.current = gsap.to(interior, { walk: 0, duration: 0.6, ease: "sine.inOut" });
            plan();
            return;
          }
          const { at: spot, lookAt } = standIn(at.plan, at.grid, s.activeRoomId);
          const position = inLevel(at, spot);
          const [x, y, z] = position;
          api.fly({ to: { position, target: homeToWorld(at.place, lookAt) }, mode: "ROOM", look: "target", waypoints: [[x, y + 5, z], [x, y + 2.5, z]] });
        } else if (s.homeView === "PLAN") {
          if (at !== was || s.section !== before.section) plan();
        } else if (at !== was) {
          changeLevel(levels, was, at, s.activeRoomId);
        } else if (s.roomPicks !== before.roomPicks && s.activeRoomId) {
          const { at: spot, lookAt } = standIn(at.plan, at.grid, s.activeRoomId);
          walkTo(at.place, at.grid, spot, lookAt);
        }
      }),
    [levels, overview],
  );

  // Fits the view again after the window changes width, or a phone is turned.
  useEffect(() => {
    let timer = 0;
    let width = window.innerWidth;
    const resized = () => {
      if (window.innerWidth === width) return;
      width = window.innerWidth;
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        const s = useViewerStore.getState();
        const at = levels.find((l) => l.number === levelNumber());
        if (!at || !s.homeOpen || s.isTransitioning || s.homeView === "WALK") return;
        getCamera()?.fly({ to: s.section ? sectionPose(levels) : planPose(at), mode: "DOLLHOUSE", look: "target" });
      }, 300);
    };
    window.addEventListener("resize", resized);
    return () => {
      window.removeEventListener("resize", resized);
      window.clearTimeout(timer);
    };
  }, [levels]);

  const shown = useRef("");
  useFrame(({ camera, size: screen, gl: renderer }, delta) => {
    const dt = Math.min(delta, 0.1);
    const s = useViewerStore.getState();
    stepNight({ DAY: 0, GOLDEN_HOUR: 0.45, NIGHT: 1 }[s.lightingPreset], dt);
    const at = levels.find((l) => l.number === (s.selectedFloor ?? 1)) ?? levels[0];
    if (!at) return;
    const { x, y, z } = camera.position;

    if (landing.current && y < at.level.elevationM + 2.4) {
      landing.current = false;
      lift.current = gsap.to(interior, { walk: 1, duration: 0.5, ease: "sine.out" });
    }
    const walking = interior.open && interior.walk > 0.5;
    const room = walking ? at.grid.roomAt(worldToHome(at.place, [x, y, z])) : null;
    const within = levels.some((l) => x > l.walls.x0 && x < l.walls.x1 && z > l.walls.z0 && z < l.walls.z1) && y < size(levels).height;
    const outdoors = room ? room.roomType === "BALCONY" : !within;
    interior.indoors = walking && (within || !!room);
    // A terrace or the pool deck keeps the garden's light.
    interior.close = interior.open && !(walking && outdoors);

    if (entering.current && (interior.indoors || !s.isTransitioning)) {
      entering.current = false;
      s.setHomeOpen(true);
    }
    if (leaving.current && !s.isTransitioning) {
      leaving.current = false;
      interior.open = false;
      interior.walk = 0;
    }
    const end = nearing.current;
    if (end && (!s.isTransitioning || Math.hypot(x - end[0], y - end[1], z - end[2]) < NEARLY)) {
      nearing.current = null;
      swap.current = () => {
        interior.open = true;
        useViewerStore.getState().setHomeOpen(true);
      };
    }

    const cut = interior.open && s.section && s.homeView === "PLAN";
    knife.constant = cut ? cutAt(levels) : UNCUT;
    const whole = !interior.open || interior.walk > 0.5 || cut;
    levels.forEach((l, i) => {
      const group = groups.current[i];
      if (group) group.visible = whole || l.number <= at.number;
    });
    if (roof.current) roof.current.visible = whole;
    // The sun reaches a level once those above are lifted off.
    const now = `${whole}${at.number}`;
    if (now !== shown.current) interior.version += 1;
    shown.current = now;

    const ease = 1 - Math.exp(-dt * 3);
    const lens = camera as PerspectiveCamera;
    const wide = walking && interior.indoors;
    const fov = wide ? (screen.width < screen.height ? FOV.insidePortrait : FOV.inside) : FOV.outside;
    if (Math.abs(lens.fov - fov) > 0.01) {
      lens.fov = MathUtils.lerp(lens.fov, fov, ease);
      lens.updateProjectionMatrix();
    }
    const gain = towerUniforms.openGain;
    gain.value = MathUtils.lerp(gain.value, wide && !outdoors ? VIEW_GAIN : 1, ease);
    setOpening(false, 0, 0, 0, renderer.domElement.height);
  });

  // Runs after the frame is drawn, which is when it can still be copied.
  useFrame(({ gl: renderer }) => {
    const change = swap.current;
    if (!change) return;
    swap.current = null;
    try {
      dissolve(renderer.domElement);
    } finally {
      change();
    }
  }, 2);

  return (
    <>
      {levels.map((l, i) => (
        <group key={l.level.templateId} ref={(g) => void (groups.current[i] = g)}>
          <LevelShell parts={parts[i]} />
          <group position={l.place.centre}>
            <group position={[-l.place.planCentre[0], 0, -l.place.planCentre[1]]}>
              <Home plan={l.plan} place={l.place} grid={l.grid} facade={site.facadeStyle} onReady={nothing} level={{ active: l === active }} />
            </group>
          </group>
        </group>
      ))}
      {active && (
        <group position={active.place.centre}>
          <group position={[-active.place.planCentre[0], 0, -active.place.planCentre[1]]}>
            <RoomLamps plan={active.plan} furnished={furnished} />
          </group>
        </group>
      )}
      <group ref={roof}>
        {parts.map((p, i) => <LevelRoof key={levels[i].level.templateId} parts={p} style={site.villaStyle} />)}
      </group>
      {/* Pictures of the other levels, until each has its own. */}
      {open &&
        levels.map((l) => l !== active && !images[l.plan.rooms.at(-1)?.id ?? ""] && <RoomThumbnails key={l.number} plan={l.plan} place={l.place} grid={l.grid} />)}
      <VillaEstate estate={estate} site={site} />
    </>
  );
}

export default function VillaScene({ project, preview }: { project: TowerProject; preview?: boolean }) {
  const { location, site } = project;
  const levels = useMemo(() => placeLevels(project).map((l): Level => ({ ...l, grid: buildWalkGrid(l.plan, l.plan.openings) })), [project]);
  const overview = useMemo(() => overviewPose(levels, !!preview), [levels, preview]);
  const reach = Math.hypot(...overview.position);
  const orbit = useMemo(() => ({ min: 12, max: reach * 1.9, height: size(levels).height }), [reach, levels]);

  useEffect(() => {
    useViewerStore.getState().setSite({ lat: location.lat, northAngleDeg: location.northAngleDeg });
  }, [location]);
  useEffect(
    () => () =>
      useViewerStore.setState({
        selectedFloor: null, hoveredFloor: null, showSunPath: false, sunInUse: false, selectedUnitId: null, activeRoomId: null, homeOpen: false,
        homeView: "PLAN", section: false, roomIn: null, roomImages: {}, turning: false, booking: null, showFurniture: true, showDimensions: false,
      }),
    [project.slug],
  );

  return (
    <SceneCanvas initialPose={overview} initialMode="TOWER" aoRadius={1.2} shadowRadius={34} shadowCenterY={2} towerOrbit={orbit}>
      <VillaStage project={project} levels={levels} overview={overview} />
      <SunPath radius={Math.max(site.plotWidthM, site.plotDepthM) / 2 + 4} />
      {!preview && <LevelBoxes placed={levels} storey={site.floorHeightM} unitId={project.units[0]?.unitId} />}
    </SceneCanvas>
  );
}
