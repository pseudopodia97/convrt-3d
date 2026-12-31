import { expect, test } from "vitest";
import { clearArea, dollhouseDistance } from "./framing";

test("wide screens frame by height, narrow ones step back", () => {
  const at = (w: number, h: number) => dollhouseDistance(clearArea(w, h).aspect);
  expect(at(1440, 806)).toBeCloseTo(1.86, 1);
  expect(at(1920, 1080)).toBeCloseTo(at(1440, 806));
  expect(at(1024, 700)).toBeGreaterThan(at(1440, 806));
  expect(at(768, 1024)).toBeGreaterThan(at(1024, 700));
});

test("aims beside the home only when the panel is beside it", () => {
  expect(clearArea(390, 844).shift).toBe(0);
  expect(clearArea(768, 1024).shift).toBeGreaterThan(0);
});
