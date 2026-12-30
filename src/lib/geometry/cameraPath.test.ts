import { Vector3 } from "three";
import { describe, expect, it } from "vitest";
import type { Vec3 } from "@/types/project";
import {
  buildCameraPath,
  flightDuration,
  MAX_TURN_RATE,
  orbitWaypoints,
  type CameraPose,
} from "./cameraPath";

const start = { position: [-3, 1.6, 2] as Vec3, target: [-3, 1.6, -2] as Vec3 };
const end = { position: [4, 1.6, -2] as Vec3, target: [2, 1, -2] as Vec3 };
const door: Vec3[] = [
  [0.9, 1.6, 1],
  [1.5, 1.6, 1],
  [2.1, 1.6, 1],
];

const samples = (n: number) => {
  const path = buildCameraPath(start, door, end);
  return Array.from({ length: n + 1 }, (_, i) => {
    const position = new Vector3();
    const direction = new Vector3();
    path.sample(i / n, position, direction);
    return { position, direction };
  });
};

describe("buildCameraPath", () => {
  it("starts and ends exactly on the requested poses", () => {
    const s = samples(100);
    expect(s[0].position.distanceTo(new Vector3(...start.position))).toBeLessThan(1e-6);
    expect(s[100].position.distanceTo(new Vector3(...end.position))).toBeLessThan(1e-6);
    const endDir = new Vector3(...end.target).sub(new Vector3(...end.position)).normalize();
    expect(s[100].direction.angleTo(endDir)).toBeLessThan(1e-4);
    expect(s[0].direction.z).toBeCloseTo(-1, 5);
  });

  it("passes through every waypoint", () => {
    const s = samples(2000);
    for (const w of door) {
      const nearest = Math.min(...s.map((p) => p.position.distanceTo(new Vector3(...w))));
      expect(nearest).toBeLessThan(0.01);
    }
  });

  it("stays inside a 0.9 m doorway through a 0.2 m thick wall", () => {
    for (const { position } of samples(2000)) {
      if (Math.abs(position.x - 1.5) > 0.1) continue;
      expect(Math.abs(position.z - 1)).toBeLessThan(0.3);
    }
  });

  it("moves at constant speed and never whips the view", () => {
    const s = samples(300);
    const steps = s.slice(1).map((p, i) => p.position.distanceTo(s[i].position));
    const mean = steps.reduce((a, b) => a + b) / steps.length;
    for (const step of steps) expect(Math.abs(step - mean) / mean).toBeLessThan(0.05);
    for (let i = 1; i < s.length; i++) {
      expect(s[i].direction.angleTo(s[i - 1].direction)).toBeLessThan(0.1);
    }
  });

  it("handles a pure turn on the spot", () => {
    const path = buildCameraPath(start, [], { position: start.position, target: [0, 1.6, 2] });
    const position = new Vector3();
    const direction = new Vector3();
    path.sample(1, position, direction);
    expect(path.length).toBe(0);
    expect(direction.x).toBeCloseTo(1, 5);
  });

  /** Room-to-room routes: the rig's doorway both ways, and across the flagship 3 BHK. */
  const routes: [string, Vec3, Vec3, Vec3[], Vec3, Vec3][] = [
    ["out of the living room", [-0.6, 1.6, 2.4], [-2.6, 1.1, -2.4], door, [2.3, 1.6, -1.2], [4.6, 1, -0.6]],
    ["back to the living room", [2.3, 1.6, -1.2], [4.6, 1, -0.6], [...door].reverse(), [-0.6, 1.6, 2.4], [-2.6, 1.1, -2.4]],
    ["living to primary bedroom", [5.3, 1.6, 5.2], [8.4, 1.1, 9.4], [[4.6, 1.6, 6.95]], [4, 1.6, 6.9], [1, 0.9, 9.2]],
    ["bedroom to bedroom", [10.6, 1.6, 7.3], [13.2, 0.9, 9.4], [[10, 1.6, 7.45], [4.6, 1.6, 6.95]], [4, 1.6, 6.9], [1, 0.9, 9.2]],
  ];

  it.each(routes)("turns calmly and promptly: %s", (_, position, target, via, toPosition, toTarget) => {
    const path = buildCameraPath({ position, target }, via, { position: toPosition, target: toTarget });
    const ease = (t: number) => (1 - Math.cos(Math.PI * t)) / 2;
    const duration = flightDuration(path, ease);
    expect(duration).toBeLessThan(6); // The longest swings through 232 degrees.

    const frames = Math.round(duration * 60);
    const p = new Vector3();
    const previous = new Vector3();
    const direction = new Vector3();
    path.sample(0, p, previous);
    for (let i = 1; i <= frames; i++) {
      path.sample(ease(i / frames), p, direction);
      const degrees = (direction.angleTo(previous) * 180) / Math.PI;
      expect(degrees).toBeLessThan((MAX_TURN_RATE / 60) * 1.05);
      previous.copy(direction);
    }
  });
});

describe("flights around a tower", () => {
  const from: CameraPose = { position: [90, 60, 60], target: [0, 45, 0] };
  const to: CameraPose = { position: [-50, 70, -20], target: [0, 68, 0] };
  const route = orbitWaypoints(from.position, to.position, 48);
  const path = buildCameraPath(from, route, to, "target");

  it("goes around instead of through, above ground, with the tower in view", () => {
    const p = new Vector3();
    const d = new Vector3();
    for (let i = 0; i <= 200; i++) {
      path.sample(i / 200, p, d);
      expect(Math.hypot(p.x, p.z)).toBeGreaterThan(45);
      expect(p.y).toBeGreaterThan(5);
      const toAxis = new Vector3(-p.x, 0, -p.z).normalize();
      expect(toAxis.dot(d)).toBeGreaterThan(0.8);
    }
  });

  it("adds no detour when the direction barely changes", () => {
    expect(orbitWaypoints([0, 10, 100], [0, 40, 60], 48)).toEqual([]);
  });
});
