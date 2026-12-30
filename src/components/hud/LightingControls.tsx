"use client";

import { Compass, Moon, Sun, Sunset } from "lucide-react";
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

interface LightingControlsProps {
  site?: { lat: number; northAngleDeg: number };
  /** Offers the compass and sun arc, for scenes that draw them. */
  sunPath?: boolean;
}

export function LightingControls({ site, sunPath }: LightingControlsProps) {
  const preset = useViewerStore((s) => s.lightingPreset);
  const sunHour = useViewerStore((s) => s.sunHour);
  const showSunPath = useViewerStore((s) => s.showSunPath);
  const { setLightingPreset, setSunHour, setSite, setShowSunPath, setSunInUse } = useViewerStore.getState();

  const lat = site?.lat;
  const northAngleDeg = site?.northAngleDeg;
  useEffect(() => {
    if (lat !== undefined && northAngleDeg !== undefined) setSite({ lat, northAngleDeg });
  }, [lat, northAngleDeg, setSite]);

  return (
    <div className="glass flex flex-wrap items-center justify-between gap-x-3 gap-y-3 max-sm:w-full sm:gap-x-5 rounded-2xl p-2">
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
            <span className="max-sm:sr-only">{label}</span>
          </button>
        ))}
      </div>
      <label className="flex items-center gap-3 text-sm text-stone">
        <span className="max-sm:sr-only">Sun</span>
        <input
          type="range"
          min={5}
          max={22}
          step={0.05}
          value={sunHour}
          onChange={(e) => setSunHour(Number(e.target.value))}
          onPointerDown={() => setSunInUse(true)}
          onPointerUp={() => setSunInUse(false)}
          onPointerCancel={() => setSunInUse(false)}
          onKeyDown={(e) => e.key.startsWith("Arrow") && setSunInUse(true)}
          onBlur={() => setSunInUse(false)}
          aria-valuetext={clock(sunHour)}
          className="w-20 accent-gold sm:w-32"
        />
        <span className="w-11 tabular-nums text-ivory">{clock(sunHour)}</span>
      </label>
      {sunPath && (
        <button
          type="button"
          aria-pressed={showSunPath}
          onClick={() => setShowSunPath(!showSunPath)}
          className="flex items-center gap-2 rounded-xl px-3 py-2 text-sm text-stone transition-colors hover:text-ivory aria-pressed:bg-ivory/10 aria-pressed:text-gold"
        >
          <Compass size={16} strokeWidth={1.5} aria-hidden />
          <span className="max-sm:sr-only">Vastu</span>
        </button>
      )}
    </div>
  );
}
