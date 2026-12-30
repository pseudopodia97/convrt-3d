"use client";

import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useRef } from "react";
import { useViewerStore } from "@/store/useViewerStore";

export const START_DPR = 1.75;
const MIN_DPR = 1;
const MAX_DPR = 2;
const STEP = 0.125;
/** Lower the resolution above this: slightly over one 60 Hz frame. */
const SLOW_MS = 17.8;
/** Raise it only if the next step is predicted to stay under this. */
const ROOMY_MS = 14.5;
const WINDOW = 60;

/**
 * Keeps the scene at 60 fps by moving the resolution cap one step at a time. It judges by the
 * median frame, so loading hitches don't count. Before raising, it predicts the cost from the
 * pixel count; the gap between the two limits stops it bouncing between levels.
 */
export function AdaptiveResolution({ onChange }: { onChange: (dpr: number) => void }) {
  const frames = useRef<number[]>([]);
  const get = useThree((s) => s.get);

  useFrame((_, delta) => {
    frames.current.push(delta * 1000);
  });

  useEffect(() => {
    const deviceMax = Math.min(MAX_DPR, window.devicePixelRatio);
    const timer = setInterval(() => {
      // Resizing the buffers costs a few frames, so never do it during a camera flight.
      if (document.hidden || useViewerStore.getState().isTransitioning) frames.current = [];
      if (frames.current.length < WINDOW) return;
      const median = frames.current.slice(-WINDOW).sort((a, b) => a - b)[WINDOW / 2];
      frames.current = [];

      const dpr = get().viewport.dpr;
      const next = Math.min(deviceMax, dpr + STEP);
      if (median > SLOW_MS && dpr > MIN_DPR) {
        onChange(Math.max(MIN_DPR, dpr - STEP));
      } else if (next > dpr && median * (next / dpr) ** 2 < ROOMY_MS) {
        onChange(next);
      }
    }, 400);
    return () => clearInterval(timer);
  }, [get, onChange]);

  return null;
}
