import "server-only";
import { cache } from "react";
import { connection } from "next/server";
import { db } from "@/lib/db";
import { projectSchema } from "@/lib/schema/project";
import { studioOpen } from "@/lib/studio/access";
import type { ProjectConfig } from "@/types/project";

async function read(where: { slug: string } | { id: string }): Promise<{ project: ProjectConfig; publishedAt: Date | null } | null> {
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
  return { project: parsed, publishedAt };
}

/** Both read at request time: callers must sit inside <Suspense>. */
export const getProjectById = cache(async (id: string) => (await read({ id }))?.project ?? null);
export const getForPublishing = cache((id: string) => read({ id }));

/** A project as visitors see it. Drafts open only where the studio does. */
export const getPublicProject = cache(async (slug: string) => {
  const found = await read({ slug });
  if (!found || (!found.publishedAt && !studioOpen())) return null;
  const { project, publishedAt } = found;
  // Plans that no home uses may be unfinished, so they stay in the studio.
  const used = new Set(project.units.map((u) => u.templateId));
  return {
    project: { ...project, floorPlanTemplates: project.floorPlanTemplates.filter((t) => used.has(t.id)) },
    isDraft: !publishedAt,
  };
});

export async function listProjects({ publishedOnly = false } = {}) {
  await connection();
  return db.project.findMany({
    where: publishedOnly ? { publishedAt: { not: null } } : {},
    orderBy: { createdAt: "asc" },
    select: {
      id: true,
      slug: true,
      name: true,
      location: true,
      site: true,
      publishedAt: true,
      _count: { select: { units: true, leads: true } },
    },
  });
}
