import type { Prisma, PrismaClient } from "@/generated/prisma/client";
import { projectSchema } from "@/lib/schema/project";
import { FLAGSHIP_ORG, flagshipProject } from "./flagshipProject";
import { serenityVilla } from "./serenityVilla";

const json = (value: unknown) => value as Prisma.InputJsonValue;

/**
 * Creates the demo projects only in a new database, so edits survive restarts and deleting one lasts.
 * `reset` deletes the demo projects first, including any leads captured against them.
 */
export async function seedFlagship(db: PrismaClient, { reset = false } = {}) {
  const projects = [flagshipProject, serenityVilla].map((p) => projectSchema.parse(p));
  const slug = { in: projects.map((p) => p.slug) };

  return db.$transaction(async (tx) => {
    if (reset) {
      // Units go first: they hold a restricting reference to their template.
      await tx.unit.deleteMany({ where: { project: { slug } } });
      await tx.project.deleteMany({ where: { slug } });
    } else if (await tx.organization.findUnique({ where: { id: FLAGSHIP_ORG.id } })) {
      return "exists" as const;
    }

    await tx.organization.upsert({
      where: { id: FLAGSHIP_ORG.id },
      create: FLAGSHIP_ORG,
      update: {},
    });
    for (const project of projects) {
      await tx.project.create({
        data: {
          id: project.id,
          organizationId: project.organizationId,
          slug: project.slug,
          name: project.name,
          publishedAt: new Date(),
          location: json(project.location),
          site: json(project.site),
          archetype: project.archetype,
          levels: json(project.levels),
        },
      });
      await tx.floorPlanTemplate.createMany({
        data: project.floorPlanTemplates.map((t, sortOrder) => ({
          ...t,
          projectId: project.id,
          sortOrder,
          walls: json(t.walls),
          openings: json(t.openings),
          rooms: json(t.rooms),
          furniture: json(t.furniture),
        })),
      });
      await tx.unit.createMany({
        data: project.units.map((u) => ({ ...u, projectId: project.id })),
      });
    }
    return "created" as const;
  });
}
