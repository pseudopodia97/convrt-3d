import { createHash } from "node:crypto";
import { db } from "./db";

/**
 * Allows `max` calls per key in any one window. Returns the seconds to wait, or 0 to go ahead.
 * Counted in the database, because a host may run several copies of the server.
 */
export function rateLimiter(name: string, max: number, windowMs: number, client = db) {
  return async (key: string, now = Date.now()) => {
    const id = createHash("sha256").update(`${name}:${key}`).digest("hex");
    const [at, end] = [new Date(now), new Date(now + windowMs)];
    // One statement, so calls at the same moment are all counted.
    const [row] = await client.$queryRaw<{ count: number; resetAt: Date }[]>`
      INSERT INTO "RateLimit" AS r ("id", "count", "resetAt") VALUES (${id}, 1, ${end})
      ON CONFLICT ("id") DO UPDATE SET
        "count" = CASE WHEN r."resetAt" <= ${at} THEN 1 ELSE r."count" + 1 END,
        "resetAt" = CASE WHEN r."resetAt" <= ${at} THEN ${end} ELSE r."resetAt" END
      RETURNING "count", "resetAt"`;
    if (row.count === 1) await client.rateLimit.deleteMany({ where: { resetAt: { lte: at } } });
    return row.count > max ? Math.max(1, Math.ceil((row.resetAt.getTime() - now) / 1000)) : 0;
  };
}
