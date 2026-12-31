"use client";

import type { RectAreaLight } from "three";
import { RectAreaLightUniformsLib } from "three/examples/jsm/lights/RectAreaLightUniformsLib.js";
import type { Vec3 } from "@/types/project";
import { usePresetLight, type PresetLevels } from "./usePresetLight";

RectAreaLightUniformsLib.init();

const SKYLIGHT: PresetLevels = {
  DAY: { intensity: 3.6, color: "#fff3e2" },
  GOLDEN_HOUR: { intensity: 2, color: "#ffc996" },
  NIGHT: { intensity: 0.7, color: "#5f86d8" },
};

const COVE: PresetLevels = {
  DAY: { intensity: 2.5 },
  GOLDEN_HOUR: { intensity: 5 },
  NIGHT: { intensity: 7 },
};

interface WindowPortalProps {
  size: [width: number, height: number];
  /** Centre of the opening, just outside the glass. */
  at: Vec3;
  /** Rotation about Y. At 0 light travels towards -Z. */
  turn: number;
}

/** Skylight entering through a window or balcony opening: warm white by day, blue at night. */
export function WindowPortal({ size, at, turn }: WindowPortalProps) {
  const light = usePresetLight<RectAreaLight>(SKYLIGHT);
  return <rectAreaLight ref={light} args={["#ffffff", 0, ...size]} position={at} rotation-y={turn} />;
}

function CoveRun({ length, at, turn }: { length: number; at: Vec3; turn: number }) {
  const light = usePresetLight<RectAreaLight>(COVE);
  return (
    <group position={at} rotation-y={turn}>
      <rectAreaLight ref={light} args={["#ffc98a", 0, length, 0.1]} rotation-x={-0.65} />
    </group>
  );
}

/**
 * Warm light from a tray ceiling's cove, washing down the two long walls. Kept apart from
 * TrayCeiling, whose visibility changes with the camera.
 */
export function CoveLights({ size: [w, d], at: [x, z], height = 2.7, border = 0.5 }: {
  size: [width: number, depth: number];
  at: [x: number, z: number];
  height?: number;
  border?: number;
}) {
  // Tucked under the lowered edge, so the light doesn't burn out the ceiling lip beside it.
  const inset = d / 2 - border + 0.14;
  const length = w - border * 2;
  return (
    <>
      <CoveRun length={length} at={[x, height - 0.07, z - inset]} turn={0} />
      <CoveRun length={length} at={[x, height - 0.07, z + inset]} turn={Math.PI} />
    </>
  );
}

const UNDER_CABINET: PresetLevels = {
  DAY: { intensity: 5 },
  GOLDEN_HOUR: { intensity: 9 },
  NIGHT: { intensity: 14 },
};

/** Warm strip under kitchen wall units, washing the worktop. Shines straight down. */
export function UnderCabinetLight({ length, at, turn }: { length: number; at: Vec3; turn: number }) {
  const light = usePresetLight<RectAreaLight>(UNDER_CABINET);
  return (
    <group position={at} rotation-y={turn}>
      <rectAreaLight ref={light} args={["#ffc98a", 0, length, 0.06]} rotation-x={-Math.PI / 2} />
    </group>
  );
}

const PANEL: PresetLevels = {
  DAY: { intensity: 2.4 },
  GOLDEN_HOUR: { intensity: 2.8 },
  NIGHT: { intensity: 3.6 },
};

/** Broad, soft light from the ceiling: even over a large room, with no bright spot above it. */
export function CeilingPanel({ size, at }: { size: [width: number, depth: number]; at: Vec3 }) {
  const light = usePresetLight<RectAreaLight>(PANEL);
  return <rectAreaLight ref={light} args={["#ffe2bd", 0, ...size]} position={at} rotation-x={-Math.PI / 2} />;
}
