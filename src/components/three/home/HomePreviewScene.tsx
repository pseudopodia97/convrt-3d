"use client";

import { useThree } from "@react-three/fiber";
import { Component, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { CameraPose } from "@/lib/geometry/cameraPath";
import { dollhouseDistance } from "@/lib/geometry/framing";
import type { HomePlace } from "@/lib/geometry/homePlacement";
import { homeOutline } from "@/lib/geometry/towerLayout";
import { buildWalkGrid } from "@/lib/geometry/walkGrid";
import type { FacadeStyle, FloorPlanTemplate } from "@/types/project";
import { getCamera } from "../cameraApi";
import { interior } from "../interior";
import SceneCanvas from "../SceneCanvas";
import { Home, preloadHomes } from "./Home";

/** Camera height above the home, as an angle from the horizon, and how far round it stands. */
const PITCH = 0.96;
const TURN = 0.42;

function poseFor(width: number, depth: number, aspect: number): CameraPose {
  const distance = Math.max(width, depth) * dollhouseDistance(aspect) * 1.12;
  const across = Math.cos(PITCH) * distance;
  return { position: [Math.sin(TURN) * across, 0.6 + Math.sin(PITCH) * distance, Math.cos(TURN) * across], target: [0, 0.6, 0] };
}

/** Keeps the whole home in view as it, or the space for it, changes size. */
function Refit({ width, depth }: { width: number; depth: number }) {
  const aspect = useThree((s) => Math.round((s.size.width / s.size.height) * 10) / 10);
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    getCamera()?.fly({ to: poseFor(width, depth, aspect), mode: "DOLLHOUSE", look: "target", longest: 1 });
  }, [width, depth, aspect]);
  return null;
}

/** A half-drawn plan may fail to build. The next change gets a fresh try. */
class BuildBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? null : this.props.children;
  }
}

export default function HomePreviewScene({ plan, facade }: { plan: FloorPlanTemplate; facade: FacadeStyle }) {
  const [aspect, setAspect] = useState<number | null>(null);
  const { place, grid } = useMemo(() => {
    const xs = plan.walls.flatMap((w) => [w.start[0], w.end[0]]);
    const ys = plan.walls.flatMap((w) => [w.start[1], w.end[1]]);
    const { width, depth } = homeOutline(plan);
    const place: HomePlace = {
      centre: [0, 0, 0],
      angle: 0,
      planCentre: [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2],
      neighbours: [],
      width,
      depth,
    };
    return { place, grid: buildWalkGrid(plan, plan.openings) };
  }, [plan]);
  const { width, depth } = place;

  useLayoutEffect(() => {
    preloadHomes();
    Object.assign(interior, { staged: true, open: true, close: true, walk: 0, indoors: false });
    interior.centre.set(0, 0, 0);
    return () => {
      Object.assign(interior, { staged: false, open: false, close: false });
    };
  }, []);
  useLayoutEffect(() => {
    interior.radius = Math.hypot(width, depth) / 2 + 3;
    interior.version += 1;
  }, [plan, width, depth]);

  // A new home for every change, so its lamps draw their shadows again.
  const [build, setBuild] = useState({ plan, count: 0 });
  if (build.plan !== plan) setBuild({ plan, count: build.count + 1 });

  return (
    <div className="absolute inset-0" ref={(el) => void (el && aspect === null && setAspect(el.clientWidth / Math.max(1, el.clientHeight)))}>
      {aspect !== null && (
        <SceneCanvas initialPose={poseFor(width, depth, aspect)} initialMode="DOLLHOUSE">
          <Refit width={width} depth={depth} />
          <group>
            <group position={[-place.planCentre[0], 0, -place.planCentre[1]]}>
              <BuildBoundary key={build.count}>
                <Home plan={plan} place={place} grid={grid} facade={facade} onReady={nothing} />
              </BuildBoundary>
            </group>
          </group>
        </SceneCanvas>
      )}
    </div>
  );
}

const nothing = () => {};
