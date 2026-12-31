import { CatmullRomCurve3, MathUtils, Vector3 } from "three";
import type { Vec3 } from "@/types/project";

export interface CameraPose {
  position: Vec3;
  target: Vec3;
}

/**
 * "travel" leads the view along the path, as when walking through rooms. "target" keeps the
 * subject in frame, as when circling a building.
 */
export type FlightLook = "travel" | "target";

export interface CameraPath {
  length: number;
  /** Writes the camera position and unit view direction at progress t in [0, 1]. */
  sample(t: number, position: Vector3, direction: Vector3): void;
}

const LOOK_AHEAD_M = 2;
const MIN_SPACING_M = 0.05;
const VIEW_SAMPLES = 256;
/** Half-width of the view smoothing window, as a fraction of the flight. */
const VIEW_SMOOTHING = 0.14;

const yawOf = (d: Vector3) => Math.atan2(d.x, d.z);
const pitchOf = (d: Vector3) => Math.asin(MathUtils.clamp(d.y, -1, 1));

/** The angle equivalent to `angle` that lies closest to `reference`. */
const unwrap = (angle: number, reference: number) =>
  reference + Math.atan2(Math.sin(angle - reference), Math.cos(angle - reference));

const directionOf = ({ position, target }: CameraPose) =>
  new Vector3(...target).sub(new Vector3(...position)).normalize();

/** Raised-cosine smoothing that narrows towards the ends, so the first and last values hold. */
function smoothCurve(values: number[]) {
  const last = values.length - 1;
  const reach = Math.round(VIEW_SMOOTHING * last);
  return values.map((_, i) => {
    const r = Math.min(reach, i, last - i);
    let sum = 0;
    let total = 0;
    for (let k = -r; k <= r; k++) {
      const weight = 1 + Math.cos((Math.PI * k) / (r + 1));
      sum += values[i + k] * weight;
      total += weight;
    }
    return sum / total;
  });
}

/**
 * Yaw and pitch along the flight: the starting view eases into the direction of travel, then
 * onto the final target. Angles are unwrapped into continuous numbers before blending, so the
 * view can never flip to turning the other way halfway through.
 */
function buildView(start: Vector3, end: Vector3, travelAt: (u: number) => Vector3 | null) {
  const travelYaw: number[] = [];
  const travelPitch: number[] = [];
  for (let i = 0; i <= VIEW_SAMPLES; i++) {
    const travel = travelAt(i / VIEW_SAMPLES);
    const previous = travelYaw[i - 1] ?? yawOf(start);
    travelYaw.push(travel ? unwrap(yawOf(travel), previous) : previous);
    travelPitch.push(travel ? pitchOf(travel) : pitchOf(start));
  }
  const startYaw = yawOf(start);
  const endYaw = unwrap(yawOf(end), travelYaw[VIEW_SAMPLES]);

  const blend = (from: number, along: number[], to: number) =>
    smoothCurve(
      along.map((value, i) => {
        const u = i / VIEW_SAMPLES;
        const leaving = MathUtils.lerp(from, value, MathUtils.smootherstep(u, 0, 0.6));
        return MathUtils.lerp(leaving, to, MathUtils.smootherstep(u, 0.35, 1));
      }),
    );
  const yaws = blend(startYaw, travelYaw, endYaw);
  const pitches = blend(pitchOf(start), travelPitch, pitchOf(end));

  return (u: number, out: Vector3) => {
    const x = u * VIEW_SAMPLES;
    const i = Math.min(VIEW_SAMPLES - 1, Math.floor(x));
    const yaw = MathUtils.lerp(yaws[i], yaws[i + 1], x - i);
    const pitch = MathUtils.lerp(pitches[i], pitches[i + 1], x - i);
    out.set(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch));
  };
}

/**
 * Builds a fly-through from `start` through `waypoints` to `end`. The curve is centripetal,
 * which avoids the overshoot that would push a camera into a door frame, and is sampled by arc
 * length for constant speed. The view leads along the path, then settles on the final target.
 */
export function buildCameraPath(
  start: CameraPose,
  waypoints: Vec3[],
  end: CameraPose,
  look: FlightLook = "travel",
): CameraPath {
  const points: Vector3[] = [];
  for (const p of [start.position, ...waypoints, end.position]) {
    const v = new Vector3(...p);
    if (!points.length || points[points.length - 1].distanceTo(v) > MIN_SPACING_M) points.push(v);
  }

  const startDir = directionOf(start);
  const endDir = directionOf(end);

  if (points.length < 2) {
    const view = buildView(startDir, endDir, () => null);
    return {
      length: 0,
      sample(t, position, direction) {
        position.copy(points[0]);
        view(MathUtils.clamp(t, 0, 1), direction);
      },
    };
  }

  const curve = new CatmullRomCurve3(points, false, "centripetal");
  curve.arcLengthDivisions = Math.max(200, points.length * 80);
  const length = curve.getLength();

  if (look === "target") {
    const from = new Vector3(...start.target);
    const to = new Vector3(...end.target);
    return {
      length,
      sample(t, position, direction) {
        const u = MathUtils.clamp(t, 0, 1);
        curve.getPointAt(u, position);
        direction.lerpVectors(from, to, u).sub(position).normalize();
      },
    };
  }

  const view = buildView(startDir, endDir, (u) => {
    const lead = Math.min(1, u + LOOK_AHEAD_M / length);
    const travel =
      lead - u > 0.001
        ? curve.getPointAt(lead).sub(curve.getPointAt(u))
        : curve.getTangentAt(1);
    travel.y *= 0.3; // Keep the horizon calm when the path changes height.
    return travel.normalize();
  });

  return {
    length,
    sample(t, position, direction) {
      const u = MathUtils.clamp(t, 0, 1);
      curve.getPointAt(u, position);
      view(u, direction);
    },
  };
}

/** Fastest the view may swing, in degrees per second. Quicker than this feels like a snap. */
export const MAX_TURN_RATE = 120;

/**
 * Seconds a flight should take under `ease`: long enough to cover the distance at a gliding
 * pace, and longer still if the view would otherwise turn faster than MAX_TURN_RATE.
 */
export function flightDuration(path: CameraPath, ease: (t: number) => number, longest = 5.5, turnRate = MAX_TURN_RATE) {
  const steps = 300;
  const position = new Vector3();
  const previous = new Vector3();
  const direction = new Vector3();
  path.sample(ease(0), position, previous);

  let peak = 0;
  for (let i = 1; i <= steps; i++) {
    path.sample(ease(i / steps), position, direction);
    peak = Math.max(peak, direction.angleTo(previous) * MathUtils.RAD2DEG * steps);
    previous.copy(direction);
  }

  const byDistance = MathUtils.clamp(1.2 + path.length * 0.32, 1.4, longest);
  return Math.min(8, Math.max(byDistance, peak / turnRate));
}

/**
 * Points that carry the camera around a vertical axis at the origin the short way, never closer
 * than `clearance`, so a flight across a tower goes around it.
 */
export function orbitWaypoints(from: Vec3, to: Vec3, clearance: number): Vec3[] {
  const startAngle = Math.atan2(from[0], from[2]);
  const turn = unwrap(Math.atan2(to[0], to[2]), startAngle) - startAngle;
  const startRadius = Math.hypot(from[0], from[2]);
  const endRadius = Math.hypot(to[0], to[2]);
  const count = Math.ceil(Math.abs(turn) / (Math.PI / 10));
  return Array.from({ length: Math.max(0, count - 1) }, (_, i): Vec3 => {
    const t = (i + 1) / count;
    const angle = startAngle + turn * t;
    const radius = Math.max(clearance, MathUtils.lerp(startRadius, endRadius, t));
    return [Math.sin(angle) * radius, MathUtils.lerp(from[1], to[1], t), Math.cos(angle) * radius];
  });
}
