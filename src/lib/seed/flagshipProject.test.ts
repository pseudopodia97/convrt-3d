import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { PrismaBetterSqlite3 } from "@prisma/adapter-better-sqlite3";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PrismaClient } from "@/generated/prisma/client";
import { pointInPolygon } from "@/lib/geometry/polygon";
import { projectSchema } from "@/lib/schema/project";
import { flagshipProject } from "./flagshipProject";
import { seedFlagship } from "./seedFlagship";

describe("flagship data", () => {
  it("matches the project schema", () => {
    expect(() => projectSchema.parse(flagshipProject)).not.toThrow();
  });

  it("gives every unit a unique id and a real template", () => {
    const templates = new Set(flagshipProject.floorPlanTemplates.map((t) => t.id));
    expect(flagshipProject.units.every((u) => templates.has(u.templateId))).toBe(true);
    expect(new Set(flagshipProject.units.map((u) => u.unitId)).size).toBe(28 * 4);
    expect(new Set(flagshipProject.units.map((u) => u.status)).size).toBe(3);
  });

  describe.each(flagshipProject.floorPlanTemplates)("$bhkLabel", (t) => {
    const wallOf = (id: string) => t.walls.find((w) => w.id === id)!;

    it("fits every opening inside its wall without overlaps", () => {
      for (const o of t.openings) {
        const w = wallOf(o.wallId);
        expect(w, o.id).toBeDefined();
        const length = Math.hypot(w.end[0] - w.start[0], w.end[1] - w.start[1]);
        expect(o.offset + o.width, o.id).toBeLessThan(length);
        expect(o.sillHeight + o.height, o.id).toBeLessThan(w.height);
        for (const p of t.openings) {
          if (p.id === o.id || p.wallId !== o.wallId) continue;
          expect(o.offset + o.width <= p.offset || p.offset + p.width <= o.offset).toBe(true);
        }
      }
    });

    it("keeps openings clear of intersecting walls", () => {
      for (const o of t.openings) {
        const w = wallOf(o.wallId);
        const axis = w.start[0] === w.end[0] ? 1 : 0;
        const from = w.start[axis] + o.offset;
        for (const other of t.walls) {
          if (other.id === w.id) continue;
          for (const end of [other.start, other.end]) {
            if (Math.abs(end[1 - axis] - w.start[1 - axis]) > 0.01) continue;
            const clear = end[axis] <= from || end[axis] >= from + o.width;
            expect(clear, `${o.id} vs ${other.id}`).toBe(true);
          }
        }
      }
    });

    it("places cameras and hotspots inside their rooms, and waypoints in doorways", () => {
      for (const r of t.rooms) {
        const [cx, , cz] = r.cameraPose.position;
        const [hx, , hz] = r.hotspotPosition;
        expect(pointInPolygon([cx, cz], r.polygon), `${r.id} camera`).toBe(true);
        expect(pointInPolygon([hx, hz], r.polygon), `${r.id} hotspot`).toBe(true);

        const [x, , y] = r.entryWaypoint!;
        for (const w of t.walls) {
          const axis = w.start[0] === w.end[0] ? 1 : 0;
          const p = [x, y];
          const onLine = Math.abs(p[1 - axis] - w.start[1 - axis]) < 0.2;
          const within = p[axis] >= w.start[axis] && p[axis] <= w.end[axis];
          if (!onLine || !within) continue;
          const along = p[axis] - w.start[axis];
          const inDoor = t.openings.some(
            (o) =>
              o.wallId === w.id &&
              o.type === "DOOR" &&
              along > o.offset + 0.3 &&
              along < o.offset + o.width - 0.3,
          );
          expect(inDoor, `${r.id} waypoint through wall ${w.id}`).toBe(true);
        }
      }
    });

    it("puts all furniture inside a room", () => {
      for (const f of t.furniture) {
        const [x, , y] = f.position;
        expect(t.rooms.some((r) => pointInPolygon([x, y], r.polygon)), f.id).toBe(true);
      }
    });
  });
});

describe("seedFlagship", () => {
  const dir = mkdtempSync(path.join(tmpdir(), "convrt-seed-"));
  const url = `file:${path.join(dir, "test.db")}`;
  let db: PrismaClient;

  beforeAll(() => {
    execFileSync("npx", ["prisma", "migrate", "deploy"], {
      env: { ...process.env, DATABASE_URL: url },
      stdio: "pipe",
    });
    db = new PrismaClient({ adapter: new PrismaBetterSqlite3({ url }) });
  }, 30_000);

  afterAll(async () => {
    await db.$disconnect();
    rmSync(dir, { recursive: true, force: true });
  });

  it("creates once, then preserves edits, until reset", async () => {
    const where = { slug: flagshipProject.slug };
    expect(await seedFlagship(db)).toBe("created");
    await db.project.update({ where, data: { name: "Edited" } });

    expect(await seedFlagship(db)).toBe("exists");
    expect((await db.project.findUnique({ where }))?.name).toBe("Edited");
    expect(await db.unit.count()).toBe(112);

    expect(await seedFlagship(db, { reset: true })).toBe("created");
    expect((await db.project.findUnique({ where }))?.name).toBe(flagshipProject.name);
    expect(await db.unit.count()).toBe(112);
  });
});
