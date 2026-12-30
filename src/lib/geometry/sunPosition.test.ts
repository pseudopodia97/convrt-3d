import { describe, expect, it } from "vitest";
import { PRESET_HOURS, presetForElevation, sunPosition } from "./sunPosition";

const MUMBAI = 19.076;

describe("sunPosition", () => {
  it("is highest and due south at solar noon in Mumbai", () => {
    const { elevationDeg, azimuthDeg, direction } = sunPosition({ lat: MUMBAI, hour: 12 });
    expect(elevationDeg).toBeCloseTo(90 - MUMBAI, 1);
    expect(azimuthDeg).toBeCloseTo(180, 1);
    expect(direction[2]).toBeGreaterThan(0);
  });

  it("rises in the east and sets in the west at equinox", () => {
    const sunrise = sunPosition({ lat: MUMBAI, hour: 6 });
    const sunset = sunPosition({ lat: MUMBAI, hour: 18 });
    expect(sunrise.elevationDeg).toBeCloseTo(0, 1);
    expect(sunrise.direction[0]).toBeCloseTo(1, 3);
    expect(sunset.elevationDeg).toBeCloseTo(0, 1);
    expect(sunset.direction[0]).toBeCloseTo(-1, 3);
  });

  it("turns clockwise with northAngleDeg", () => {
    // With north turned to +X, an easterly sunrise comes from +Z.
    const { direction } = sunPosition({ lat: MUMBAI, hour: 6, northAngleDeg: 90 });
    expect(direction[0]).toBeCloseTo(0, 3);
    expect(direction[2]).toBeCloseTo(1, 3);
  });

  it("always returns a unit vector", () => {
    for (let hour = 0; hour < 24; hour += 1.5) {
      const { direction } = sunPosition({ lat: 51.5, hour, northAngleDeg: 33, dayOfYear: 200 });
      expect(Math.hypot(...direction)).toBeCloseTo(1, 6);
    }
  });

  it("maps each preset's hour back to that preset", () => {
    for (const [preset, hour] of Object.entries(PRESET_HOURS)) {
      expect(presetForElevation(sunPosition({ lat: MUMBAI, hour }).elevationDeg)).toBe(preset);
    }
  });
});
