"use client";

import { useThree } from "@react-three/fiber";
import { useEffect } from "react";

/** Exposes the scene on `window.__rig` so lighting levels can be measured from the console. */
export function RigProbe() {
  const get = useThree((s) => s.get);
  useEffect(() => {
    const holder = window as unknown as { __rig?: typeof get };
    holder.__rig = get;
    return () => void delete holder.__rig;
  }, [get]);
  return null;
}
