"use client";

import { useFrame } from "@react-three/fiber";
import { easing } from "maath";
import { useRef } from "react";
import type { RectAreaLight } from "three";
import { RectAreaLightUniformsLib } from "three/examples/jsm/lights/RectAreaLightUniformsLib.js";
import type { LightingPreset } from "@/lib/geometry/sunPosition";
import { useViewerStore } from "@/store/useViewerStore";
import type { Vec3 } from "@/types/project";

RectAreaLightUniformsLib.init();

const SKY: Record<LightingPreset, { color: string; intensity: number }> = {
  DAY: { color: "#f3f7fb", intensity: 1.5 },
  GOLDEN_HOUR: { color: "#ffd9b0", intensity: 1.3 },
  NIGHT: { color: "#7f97c4", intensity: 0.12 },
};

interface WindowPortalProps {
  size: [width: number, height: number];
  at: Vec3;
  /** Rotation about Y. At 0 light travels towards -Z. */
  turn: number;
}

/** Soft skylight entering through a window or balcony opening. */
export function WindowPortal({ size, at, turn }: WindowPortalProps) {
  const light = useRef<RectAreaLight>(null);
  useFrame((_, delta) => {
    if (!light.current) return;
    const { color, intensity } = SKY[useViewerStore.getState().lightingPreset];
    const dt = Math.min(delta, 0.1);
    easing.damp(light.current, "intensity", intensity, 0.4, dt);
    easing.dampC(light.current.color, color, 0.4, dt);
  });
  return <rectAreaLight ref={light} args={["#ffffff", 0, ...size]} position={at} rotation-y={turn} />;
}

/** Large soft panel just under the ceiling, standing in for light bounced off it. */
export function CeilingPanel({ size, at, intensity = 1.2 }: {
  size: [width: number, depth: number];
  at: Vec3;
  intensity?: number;
}) {
  return (
    <rectAreaLight args={["#ffeedb", intensity, ...size]} position={at} rotation-x={-Math.PI / 2} />
  );
}
