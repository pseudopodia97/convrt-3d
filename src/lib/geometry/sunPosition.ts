import type { Vec3 } from "@/types/project";

const RAD = Math.PI / 180;

export type LightingPreset = "DAY" | "GOLDEN_HOUR" | "NIGHT";

/** Equinox: the sun rises due east and sets due west, the usual reference for a Vastu study. */
export const EQUINOX_DAY = 80;

export interface SunInput {
  lat: number;
  /** Local solar time in hours: 12 is when the sun is highest, whatever the time zone. */
  hour: number;
  northAngleDeg?: number;
  dayOfYear?: number;
}

export interface SunPosition {
  /** Unit vector pointing from the site towards the sun, in world space. */
  direction: Vec3;
  elevationDeg: number;
  /** Compass bearing, clockwise from true north. */
  azimuthDeg: number;
}

export function sunPosition({
  lat,
  hour,
  northAngleDeg = 0,
  dayOfYear = EQUINOX_DAY,
}: SunInput): SunPosition {
  const declination = 23.44 * RAD * Math.sin(((360 / 365) * (dayOfYear - 80)) * RAD);
  const hourAngle = (hour - 12) * 15 * RAD;
  const phi = lat * RAD;

  // Sun vector in local east / north / up axes.
  const east = -Math.cos(declination) * Math.sin(hourAngle);
  const north =
    Math.sin(declination) * Math.cos(phi) -
    Math.cos(declination) * Math.sin(phi) * Math.cos(hourAngle);
  const up =
    Math.sin(declination) * Math.sin(phi) +
    Math.cos(declination) * Math.cos(phi) * Math.cos(hourAngle);

  // World: north is -Z turned clockwise by northAngleDeg, and east is 90 degrees clockwise of it.
  const n = northAngleDeg * RAD;
  const x = north * Math.sin(n) + east * Math.cos(n);
  const z = -north * Math.cos(n) + east * Math.sin(n);

  return {
    direction: [x, up, z],
    elevationDeg: Math.asin(Math.max(-1, Math.min(1, up))) / RAD,
    azimuthDeg: (Math.atan2(east, north) / RAD + 360) % 360,
  };
}

export function presetForElevation(elevationDeg: number): LightingPreset {
  if (elevationDeg > 20) return "DAY";
  if (elevationDeg > -3) return "GOLDEN_HOUR";
  return "NIGHT";
}

export const PRESET_HOURS: Record<LightingPreset, number> = {
  // Mid-afternoon, so Day and Golden Hour both light the same, west-facing side.
  DAY: 16,
  GOLDEN_HOUR: 17.2,
  NIGHT: 21,
};
