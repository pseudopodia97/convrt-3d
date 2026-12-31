import "server-only";
import { cache } from "react";
import { connection } from "next/server";
import { db } from "@/lib/db";
import { projectSchema } from "@/lib/schema/project";
import { currentUser, requireStudio } from "@/lib/studio/access";
import type { ProjectConfig } from "@/types/project";

async function read(where: { slug: string } | { id: string; organizationId: string }): Promise<{ project: ProjectConfig; organizationId: string; publishedAt: Date | null } | null> {
  await connection();
  const row = await db.project.findUnique({
    where,
    include: {
      templates: { orderBy: { sortOrder: "asc" } },
      units: { orderBy: [{ floor: "asc" }, { unitId: "asc" }] },
    },
  });
  if (!row) return null;
  const { templates, publishedAt, ...project } = row;
  const parsed = projectSchema.parse({
    ...project,
    floorPlanTemplates: templates.map((t) => ({
      ...t,
      sourceImageUrl: t.sourceImageUrl ?? undefined,
      customInteriorGlbUrl: t.customInteriorGlbUrl ?? undefined,
    })),
  });
  return { project: parsed, organizationId: row.organizationId, publishedAt };
}

/**
 * For the studio: only the signed-in user's own projects. Read at request time, so callers must sit
 * inside <Suspense>.
 */
export const getForPublishing = cache(async (id: string) => read({ id, organizationId: (await requireStudio()).organizationId }));
export const getProjectById = async (id: string) => (await getForPublishing(id))?.project ?? null;

/** A project as visitors see it. Drafts open only for the people who can edit them. */
export const getPublicProject = cache(async (slug: string) => {
  const found = await read({ slug });
  if (!found) return null;
  if (!found.publishedAt && (await currentUser())?.organizationId !== found.organizationId) return null;
  const { project, publishedAt } = found;
  // Plans that no home uses may be unfinished, so they stay in the studio.
  const used = new Set([...project.units, ...project.levels].map((u) => u.templateId));
  return {
    project: { ...project, floorPlanTemplates: project.floorPlanTemplates.filter((t) => used.has(t.id)) },
    isDraft: !publishedAt,
  };
});

/** Everyone's published projects, or all of the signed-in user's own. */
export async function listProjects({ publishedOnly = false } = {}) {
  await connection();
  return db.project.findMany({
    where: publishedOnly ? { publishedAt: { not: null } } : { organizationId: (await requireStudio()).organizationId },
    orderBy: { createdAt: "asc" },
    select: {
      id: true,
      slug: true,
      name: true,
      location: true,
      site: true,
      archetype: true,
      levels: true,
      publishedAt: true,
      _count: { select: { units: true, leads: true } },
      // Only the ones nobody has answered.
      leads: { where: { contactedAt: null }, select: { id: true } },
    },
  });
}

/** Most visit requests shown at once. shortcut: add pages once a project gets more than this. */
export const MAX_REQUESTS = 500;

/** Buyers' personal details: only for the project's own organization. Newest first. */
export async function listRequests(projectId: string) {
  const { organizationId } = await requireStudio();
  return db.bookingLead.findMany({
    where: { projectId, project: { organizationId } },
    orderBy: { createdAt: "desc" },
    take: MAX_REQUESTS,
    omit: { projectId: true },
  });
}
