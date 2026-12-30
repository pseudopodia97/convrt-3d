"use client";

import { useState } from "react";

const PRESETS = [
  ["DAY", "Day"],
  ["GOLDEN_HOUR", "Golden hour"],
  ["NIGHT", "Night"],
];
const VIEWS = [
  ["living", "Living room"],
  ["overview", "Overview"],
];

/** Every lighting preset at once, each in its own live scene. */
export function CompareGrid() {
  const [view, setView] = useState("living");
  return (
    <main className="grid h-dvh grid-cols-2 grid-rows-2 gap-1 bg-ink">
      {PRESETS.map(([preset, label]) => (
        <figure key={preset} className="relative">
          <iframe
            src={`/dev/rig?light=${preset}&view=${view}`}
            title={label}
            className="size-full"
          />
          <figcaption className="glass absolute left-3 top-3 rounded-full px-3 py-1 text-sm text-ivory">
            {label}
          </figcaption>
        </figure>
      ))}
      <div className="flex items-center justify-center gap-2">
        {VIEWS.map(([id, label]) => (
          <button
            key={id}
            type="button"
            aria-pressed={view === id}
            onClick={() => setView(id)}
            className="rounded-xl px-4 py-2 text-stone transition-colors hover:text-ivory aria-pressed:bg-ivory/10 aria-pressed:text-ivory"
          >
            {label}
          </button>
        ))}
      </div>
    </main>
  );
}
