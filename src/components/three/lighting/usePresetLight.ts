"use client";

import { useFrame } from "@react-three/fiber";
import { easing } from "maath";
import { useRef, type RefObject } from "react";
import type { Light, LightShadow } from "three";
import type { LightingPreset } from "@/lib/geometry/sunPosition";
import { useViewerStore } from "@/store/useViewerStore";

export type PresetLevels = Record<LightingPreset, { intensity: number; color?: string }>;

/** Frames at the start during which a fixture's shadow map is drawn. Furniture doesn't move. */
const SHADOW_FRAMES = 6;

/**
 * Fades a light between lighting presets. Lights stay mounted and visible at all times: changing
 * how many there are recompiles every material and drops frames.
 */
export function usePresetLight<T extends Light>(levels: PresetLevels): RefObject<T | null> {
  const light = useRef<T>(null);
  const frame = useRef(0);
  const lit = useRef(false);
  useFrame((_, delta) => {
    const l = light.current;
    if (!l) return;
    const { intensity, color } = levels[useViewerStore.getState().lightingPreset];
    const dt = Math.min(delta, 0.1);
    // On at once when it first appears, then eased between presets.
    const smooth = lit.current ? 0.4 : 0;
    lit.current = true;
    easing.damp(l, "intensity", intensity, smooth, dt);
    if (color) easing.dampC(l.color, color, smooth, dt);
    const { shadow } = l as Light & { shadow?: LightShadow };
    if (l.castShadow && shadow && frame.current < SHADOW_FRAMES) {
      frame.current += 1;
      shadow.autoUpdate = false;
      shadow.needsUpdate = true;
    }
  });
  return light;
}
