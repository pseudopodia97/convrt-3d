"use client";

import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useRef } from "react";
import { Matrix4 } from "three";
import { useViewerStore, type ViewMode } from "@/store/useViewerStore";

export const START_DPR = 1.75;
/** Never softer than this share of a plain screen, or than a plain screen on a sharp one. */
const minDpr = () => (window.devicePixelRatio > 1 ? 1 : 0.75);
/** Highest resolution by view. Rooms fill the screen with lit surfaces, so they start lower. */
const MAX_DPR: Record<ViewMode, number> = { TOWER: 2, DOLLHOUSE: 2, ROOM: 1.375 };
const STEP = 0.125;
/** Lower the resolution above this: slightly over one 60 Hz frame. */
const SLOW_MS = 17.8;
/** Raise it only if the next step is predicted to stay under this. */
const ROOMY_MS = 14.5;
const WINDOW = 60;
/** Milliseconds the camera must rest before the resolution may change, unless it is badly slow. */
const REST = 500;
const STRUGGLING_MS = 30;

/**
 * Keeps the scene at 60 fps by moving the resolution cap one step at a time. It judges by the
 * median frame, so loading hitches don't count. Before raising, it predicts the cost from the
 * pixel count; the gap between the two limits stops it bouncing between levels.
 */
export function AdaptiveResolution({ onChange }: { onChange: (dpr: number) => void }) {
  const frames = useRef<number[]>([]);
  const get = useThree((s) => s.get);

  const view = useRef({ matrix: new Matrix4(), moved: 0 });

  useFrame(({ camera }, delta) => {
    frames.current.push(delta * 1000);
    if (!view.current.matrix.equals(camera.matrixWorld)) {
      view.current.matrix.copy(camera.matrixWorld);
      view.current.moved = performance.now();
    }
  });

  useEffect(() => {
    const deviceMax = () => Math.min(MAX_DPR[useViewerStore.getState().viewMode], window.devicePixelRatio);
    // Stepping into a room lowers the limit once, as the camera sets off, not bit by bit inside.
    const unsubscribe = useViewerStore.subscribe((s, before) => {
      if (s.viewMode === before.viewMode) return;
      frames.current = [];
      if (get().viewport.dpr > deviceMax()) onChange(deviceMax());
    });
    const timer = setInterval(() => {
      // Resizing the buffers costs a few frames, so never do it during a camera flight.
      if (document.hidden || useViewerStore.getState().isTransitioning) frames.current = [];
      if (frames.current.length < WINDOW) return;
      const median = frames.current.slice(-WINDOW).sort((a, b) => a - b)[WINDOW / 2];
      frames.current = [];
      // A change of resolution drops a few frames, which shows most while walking.
      if (performance.now() - view.current.moved < REST && median < STRUGGLING_MS) return;

      const dpr = get().viewport.dpr;
      const next = Math.min(deviceMax(), dpr + STEP);
      if (median > SLOW_MS && dpr > minDpr()) {
        onChange(Math.max(minDpr(), dpr - STEP));
      } else if (next > dpr && median * (next / dpr) ** 2 < ROOMY_MS) {
        onChange(next);
      }
    }, 400);
    return () => {
      clearInterval(timer);
      unsubscribe();
    };
  }, [get, onChange]);

  return null;
}
