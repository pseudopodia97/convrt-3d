"use client";

import { useFrame } from "@react-three/fiber";
import { useEffect, useRef } from "react";

export const START_DPR = 1.75;
const STEP = 0.125;
/** Slightly over one 60 Hz frame. */
const SLOW_FRAME_MS = 17.8;
const WINDOW = 90;

/**
 * Lowers the resolution cap one step at a time until the scene holds 60 fps. It judges by the
 * median frame, so loading hitches don't count, and it never raises the cap again, so quality
 * can't visibly flicker up and down.
 */
export function AdaptiveResolution({ onLower }: { onLower: (step: number) => void }) {
  const frames = useRef<number[]>([]);

  useFrame((_, delta) => {
    frames.current.push(delta * 1000);
  });

  useEffect(() => {
    const timer = setInterval(() => {
      if (document.hidden) frames.current = [];
      if (frames.current.length < WINDOW) return;
      const sorted = frames.current.slice(-WINDOW).sort((a, b) => a - b);
      frames.current = [];
      if (sorted[WINDOW / 2] > SLOW_FRAME_MS) onLower(STEP);
    }, 500);
    return () => clearInterval(timer);
  }, [onLower]);

  return null;
}
