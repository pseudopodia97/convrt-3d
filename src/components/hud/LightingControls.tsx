"use client";

import { Moon, Sun, Sunset } from "lucide-react";
import { useEffect } from "react";
import type { LightingPreset } from "@/lib/geometry/sunPosition";
import { useViewerStore } from "@/store/useViewerStore";

const PRESETS: { id: LightingPreset; label: string; Icon: typeof Sun }[] = [
  { id: "DAY", label: "Day", Icon: Sun },
  { id: "GOLDEN_HOUR", label: "Golden hour", Icon: Sunset },
  { id: "NIGHT", label: "Night", Icon: Moon },
];

const clock = (hour: number) => {
  const minutes = Math.round(hour * 60);
  return `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
};

export function LightingControls({ site }: { site?: { lat: number; northAngleDeg: number } }) {
  const preset = useViewerStore((s) => s.lightingPreset);
  const sunHour = useViewerStore((s) => s.sunHour);
  const { setLightingPreset, setSunHour, setSite } = useViewerStore.getState();

  const lat = site?.lat;
  const northAngleDeg = site?.northAngleDeg;
  useEffect(() => {
    if (lat !== undefined && northAngleDeg !== undefined) setSite({ lat, northAngleDeg });
  }, [lat, northAngleDeg, setSite]);

  return (
    <div className="glass flex flex-wrap items-center gap-x-5 gap-y-3 rounded-2xl p-2 pr-5">
      <div className="flex gap-1" role="group" aria-label="Lighting">
        {PRESETS.map(({ id, label, Icon }) => (
          <button
            key={id}
            type="button"
            aria-pressed={preset === id}
            onClick={() => setLightingPreset(id)}
            className="flex items-center gap-2 rounded-xl px-3 py-2 text-sm text-stone transition-colors hover:text-ivory aria-pressed:bg-ivory/10 aria-pressed:text-ivory"
          >
            <Icon size={16} strokeWidth={1.5} aria-hidden />
            {label}
          </button>
        ))}
      </div>
      <label className="flex items-center gap-3 text-sm text-stone">
        Sun
        <input
          type="range"
          min={5}
          max={22}
          step={0.05}
          value={sunHour}
          onChange={(e) => setSunHour(Number(e.target.value))}
          aria-valuetext={clock(sunHour)}
          className="w-36 accent-gold"
        />
        <span className="w-11 tabular-nums text-ivory">{clock(sunHour)}</span>
      </label>
    </div>
  );
}
