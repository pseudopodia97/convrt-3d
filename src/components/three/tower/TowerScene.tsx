"use client";

import { Suspense, useCallback, useEffect, useMemo, useRef } from "react";
import { orbitWaypoints, type CameraPose } from "@/lib/geometry/cameraPath";
import {
  buildTowerLayout,
  floorLevel,
  type TowerLayout,
  type TowerProject,
} from "@/lib/geometry/towerLayout";
import { NO_FILTERS } from "@/lib/units/filterUnits";
import { useViewerStore } from "@/store/useViewerStore";
import type { Vec3 } from "@/types/project";
import { getCamera } from "../cameraApi";
import { HomeStage } from "../home/HomeStage";
import SceneCanvas from "../SceneCanvas";
import { CustomExterior } from "./CustomExterior";
import { FloorHitboxes } from "./FloorHitboxes";
import { ParametricTower } from "./ParametricTower";
import { SiteContext } from "./SiteContext";
import { SunPath } from "./SunPath";

/** Distance from the axis to the tower's furthest corner. */
const reachOf = ({ bounds: b }: TowerLayout) =>
  Math.hypot(Math.max(-b.x0, b.x1), Math.max(-b.z0, b.z1));

/**
 * On a phone the panels cover the lower part of the screen, so views look lower to lift their
 * subject into the clear part. A share of the camera's distance.
 */
const PORTRAIT_DROP = 0.13;
const isPortrait = () => window.innerWidth < window.innerHeight;

/** South-west by the project's own north, where the afternoon sun falls. */
function overviewPose(layout: TowerLayout, northAngleDeg: number, portrait: boolean): CameraPose {
  const bearing = ((222 + northAngleDeg) * Math.PI) / 180;
  const distance = Math.max(layout.height * 1.78, reachOf(layout) * 4) * (portrait ? 1.5 : 1);
  const { height } = layout;
  return {
    // High enough to see a short tower over its neighbours.
    position: [Math.sin(bearing) * distance, Math.max(height * 0.42 + 6, 48), -Math.cos(bearing) * distance],
    target: [0, height * 0.46 - (portrait ? distance * PORTRAIT_DROP * 0.3 : 0), 0],
  };
}

function floorPose(layout: TowerLayout, floor: number, from: Vec3): CameraPose {
  const level = floorLevel(layout, floor);
  const angle = Math.atan2(from[0], from[2]);
  const portrait = isPortrait();
  const distance = (reachOf(layout) + 38) * (portrait ? 1.5 : 1);
  return {
    position: [Math.sin(angle) * distance, Math.max(9, level + 11), Math.cos(angle) * distance],
    target: [0, level + 1 - (portrait ? distance * PORTRAIT_DROP : 0), 0],
  };
}

/** Flies the camera whenever a floor is chosen, however it was chosen. */
function FloorFlights({ layout, overview }: { layout: TowerLayout; overview: CameraPose }) {
  useEffect(
    () =>
      useViewerStore.subscribe((s, before) => {
        if (s.floorPicks === before.floorPicks) return;
        const camera = getCamera();
        if (!camera) return;
        const from = camera.position();
        const to = s.selectedFloor === null ? overview : floorPose(layout, s.selectedFloor, from);
        camera.fly({
          to,
          mode: "TOWER",
          look: "target",
          longest: 3,
          waypoints: orbitWaypoints(from, to.position, reachOf(layout) + 14),
        });
      }),
    [layout, overview],
  );
  return null;
}

/** Keeps the whole tower in view while its size is being edited. */
function RefitView({ overview, height, reach }: { overview: CameraPose; height: number; reach: number }) {
  const pose = useRef(overview);
  useEffect(() => {
    pose.current = overview;
  }, [overview]);
  const size = useRef(`${height} ${reach}`);
  useEffect(() => {
    if (size.current === `${height} ${reach}`) return;
    size.current = `${height} ${reach}`;
    getCamera()?.fly({ to: pose.current, mode: "TOWER", look: "target", longest: 1.5 });
  }, [height, reach]);
  return null;
}

export default function TowerScene({ project, preview, children }: {
  project: TowerProject;
  preview?: boolean;
  children?: React.ReactNode;
}) {
  const layout = useMemo(() => buildTowerLayout(project), [project]);
  const { site, location } = project;
  const overview = useMemo(
    () => overviewPose(layout, location.northAngleDeg, !preview && isPortrait()),
    [layout, location.northAngleDeg, preview],
  );
  const reach = reachOf(layout);
  const orbit = useMemo(
    () => ({ min: reach + 16, max: Math.hypot(overview.position[0], overview.position[2]) * 1.35, height: layout.height }),
    [reach, overview, layout.height],
  );

  const poseOfFloor = useCallback((floor: number, from: Vec3) => floorPose(layout, floor, from), [layout]);

  useEffect(() => {
    const { lat, northAngleDeg } = location;
    useViewerStore.getState().setSite({ lat, northAngleDeg });
  }, [location]);

  useEffect(
    () => () =>
      useViewerStore.setState({
        selectedFloor: null,
        hoveredFloor: null,
        filters: NO_FILTERS,
        showSunPath: false,
        sunInUse: false,
        selectedUnitId: null,
        activeRoomId: null,
        homeOpen: false,
        homeView: "PLAN",
        roomIn: null,
        turning: false,
        booking: null,
        showFurniture: true,
        showDimensions: false,
      }),
    [project.slug],
  );

  return (
    <SceneCanvas
      initialPose={overview}
      initialMode="TOWER"
      aoRadius={3}
      shadowRadius={Math.max(75, layout.height * 0.75)}
      shadowCenterY={layout.height * 0.4}
      towerOrbit={orbit}
    >
      <HomeStage project={project} layout={layout} clearance={reach + 5} floorPose={poseOfFloor}>
        <Suspense fallback={null}>
          {site.customExteriorGlbUrl ? (
            <CustomExterior
              key={site.customExteriorGlbUrl}
              url={site.customExteriorGlbUrl}
              layout={layout}
              fallback={<ParametricTower layout={layout} style={site.facadeStyle} />}
            />
          ) : (
            <ParametricTower layout={layout} style={site.facadeStyle} />
          )}
        </Suspense>
        <SiteContext layout={layout} plotWidth={site.plotWidthM} plotDepth={site.plotDepthM} />
        <SunPath radius={reach + 14} />
      </HomeStage>
      {preview ? (
        <RefitView overview={overview} height={layout.height} reach={reach} />
      ) : (
        <>
          <FloorHitboxes layout={layout} project={project} />
          <FloorFlights layout={layout} overview={overview} />
        </>
      )}
      {children}
    </SceneCanvas>
  );
}
