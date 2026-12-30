import { expect, test } from "vitest";
import { rateLimiter } from "./rateLimit";

test("blocks past the limit, per key, until the window has passed", () => {
  const limit = rateLimiter(2, 1000);
  expect([limit("a", 0), limit("a", 400), limit("a", 500)]).toEqual([0, 0, 1]);
  expect(limit("b", 500)).toBe(0);
  expect(limit("a", 1000)).toBe(0);
  expect(limit("a", 1100)).toBe(1);
});
