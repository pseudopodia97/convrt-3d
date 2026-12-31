import { afterAll, beforeAll, expect, test } from "vitest";
import { rateLimiter } from "./rateLimit";
import { testDatabase } from "./testDatabase";

let database: ReturnType<typeof testDatabase>;
beforeAll(() => {
  database = testDatabase();
}, 30_000);
afterAll(() => database.drop());

test("blocks past the limit, per key, until the window has passed", async () => {
  const limit = rateLimiter("test", 2, 1000, database.db);
  expect([await limit("a", 0), await limit("a", 400), await limit("a", 500)]).toEqual([0, 0, 1]);
  expect(await limit("b", 500)).toBe(0);
  expect(await limit("a", 1000)).toBe(0);
  expect(await rateLimiter("other", 2, 1000, database.db)("a", 1000)).toBe(0);
});

test("counts calls made at the same moment", async () => {
  const limit = rateLimiter("burst", 5, 60_000, database.db);
  const waits = await Promise.all(Array.from({ length: 20 }, () => limit("c")));
  expect(waits.filter((w) => w === 0)).toHaveLength(5);
});
