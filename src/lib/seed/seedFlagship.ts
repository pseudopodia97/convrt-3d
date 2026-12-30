import type { Prisma, PrismaClient } from "@/generated/prisma/client";
import { projectSchema } from "@/lib/schema/project";
import { FLAGSHIP_ORG, flagshipProject } from "./flagshipProject";

const json = (value: unknown) => value as Prisma.InputJsonValue;

/**
 * Creates the demo project only in a new database, so edits survive restarts and deleting it lasts.
 * `reset` deletes the demo project first, including any leads captured against it.
 */
export async function seedFlagship(db: PrismaClient, { reset = false } = {}) {
  const project = projectSchema.parse(flagshipProject);

  return db.$transaction(async (tx) => {
    if (reset) {
      // Units go first: they hold a restricting reference to their template.
      await tx.unit.deleteMany({ where: { project: { slug: project.slug } } });
      await tx.project.deleteMany({ where: { slug: project.slug } });
    } else if (await tx.organization.findUnique({ where: { id: FLAGSHIP_ORG.id } })) {
      return "exists" as const;
    }

    await tx.organization.upsert({
      where: { id: FLAGSHIP_ORG.id },
      create: FLAGSHIP_ORG,
      update: {},
    });
    await tx.project.create({
      data: {
        id: project.id,
        organizationId: project.organizationId,
        slug: project.slug,
        name: project.name,
        publishedAt: new Date(),
        location: json(project.location),
        site: json(project.site),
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
    return "created" as const;
  });
}
