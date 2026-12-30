"use client";

import { Suspense, useEffect, useMemo } from "react";
import { orbitWaypoints, type CameraPose } from "@/lib/geometry/cameraPath";
import {
  buildTowerLayout,
  floorLevel,
  type TowerLayout,
  type TowerProject,
} from "@/lib/geometry/towerLayout";
import { useViewerStore } from "@/store/useViewerStore";
import type { Vec3 } from "@/types/project";
import { getCamera } from "../cameraApi";
import SceneCanvas from "../SceneCanvas";
import { FloorHitboxes } from "./FloorHitboxes";
import { ParametricTower } from "./ParametricTower";
import { SiteContext } from "./SiteContext";
import { SunPath } from "./SunPath";

/** Distance from the axis to the tower's furthest corner. */
const reachOf = ({ bounds: b }: TowerLayout) =>
  Math.hypot(Math.max(-b.x0, b.x1), Math.max(-b.z0, b.z1));

/** South-west by the project's own north, where the afternoon sun falls. */
function overviewPose(layout: TowerLayout, northAngleDeg: number, portrait: boolean): CameraPose {
  const bearing = ((222 + northAngleDeg) * Math.PI) / 180;
  const distance = Math.max(layout.height * 1.78, reachOf(layout) * 4) * (portrait ? 1.35 : 1);
  const { height } = layout;
  return {
    position: [Math.sin(bearing) * distance, height * 0.42 + 6, -Math.cos(bearing) * distance],
    target: [0, height * 0.46, 0],
  };
}

function floorPose(layout: TowerLayout, floor: number, from: Vec3): CameraPose {
  const level = floorLevel(layout, floor);
  const angle = Math.atan2(from[0], from[2]);
  const distance = reachOf(layout) + 38;
  return {
    position: [Math.sin(angle) * distance, Math.max(9, level + 11), Math.cos(angle) * distance],
    target: [0, level + 1, 0],
  };
}

/** Flies the camera whenever the selected floor changes, whatever changed it. */
function FloorFlights({ layout, overview }: { layout: TowerLayout; overview: CameraPose }) {
  useEffect(
    () =>
      useViewerStore.subscribe((s, before) => {
        if (s.selectedFloor === before.selectedFloor) return;
        const camera = getCamera();
        if (!camera) return;
        const from = camera.position();
        const to = s.selectedFloor === null ? overview : floorPose(layout, s.selectedFloor, from);
        camera.fly({
          to,
          mode: "TOWER",
          look: "target",
          waypoints: orbitWaypoints(from, to.position, reachOf(layout) + 14),
        });
      }),
    [layout, overview],
  );
  return null;
}

export default function TowerScene({ project, children }: {
  project: TowerProject;
  children?: React.ReactNode;
}) {
  const layout = useMemo(() => buildTowerLayout(project), [project]);
  const { site, location } = project;
  const overview = useMemo(
    () => overviewPose(layout, location.northAngleDeg, window.innerWidth < window.innerHeight),
    [layout, location.northAngleDeg],
  );
  const reach = reachOf(layout);
  const orbit = useMemo(
    () => ({ min: reach + 16, max: Math.max(layout.height * 2.4, reach * 6) }),
    [reach, layout.height],
  );

  useEffect(() => {
    const { lat, northAngleDeg } = location;
    useViewerStore.getState().setSite({ lat, northAngleDeg });
    return () => useViewerStore.setState({ selectedFloor: null, hoveredFloor: null });
  }, [location]);

  return (
    <SceneCanvas
      initialPose={overview}
      initialMode="TOWER"
      aoRadius={3}
      shadowRadius={Math.max(75, layout.height * 0.75)}
      shadowCenterY={layout.height * 0.4}
      towerOrbit={orbit}
    >
      <Suspense fallback={null}>
        <ParametricTower layout={layout} style={site.facadeStyle} />
      </Suspense>
      <SiteContext layout={layout} plotWidth={site.plotWidthM} plotDepth={site.plotDepthM} />
      <FloorHitboxes layout={layout} project={project} />
      <SunPath radius={reach + 14} />
      <FloorFlights layout={layout} overview={overview} />
      {children}
    </SceneCanvas>
  );
}
