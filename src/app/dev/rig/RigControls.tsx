"use client";

import { LightingControls } from "@/components/hud/LightingControls";
import { flyToGallery, flyToLiving, flyToOverview } from "@/components/three/rig/rigPoses";

const FLIGHTS = [
  { label: "Overview", go: flyToOverview },
  { label: "Living room", go: flyToLiving },
  { label: "Through the doorway", go: flyToGallery },
];

export function RigControls() {
  return (
    <div className="absolute inset-x-6 bottom-6 flex flex-wrap items-end justify-between gap-4">
      <LightingControls />
      <div className="glass flex gap-1 rounded-2xl p-2">
        {FLIGHTS.map(({ label, go }) => (
          <button
            key={label}
            type="button"
            onClick={go}
            className="rounded-xl px-3 py-2 text-sm text-stone transition-colors hover:bg-ivory/10 hover:text-ivory"
          >
            {label}
          </button>
        ))}
      </div>
    </div>
  );
}
