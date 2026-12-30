import "server-only";
import { cache } from "react";
import { connection } from "next/server";
import { db } from "@/lib/db";
import { projectSchema } from "@/lib/schema/project";
import type { ProjectConfig } from "@/types/project";

async function read(where: { slug: string } | { id: string }): Promise<ProjectConfig | null> {
  await connection();
  const row = await db.project.findUnique({
    where,
    include: {
      templates: { orderBy: { sortOrder: "asc" } },
      units: { orderBy: [{ floor: "asc" }, { unitId: "asc" }] },
    },
  });
  if (!row) return null;
  const { templates, ...project } = row;
  return projectSchema.parse({
    ...project,
    floorPlanTemplates: templates.map((t) => ({
      ...t,
      sourceImageUrl: t.sourceImageUrl ?? undefined,
      customInteriorGlbUrl: t.customInteriorGlbUrl ?? undefined,
    })),
  });
}

/** Both read at request time: callers must sit inside <Suspense>. */
export const getProjectBySlug = cache((slug: string) => read({ slug }));
export const getProjectById = cache((id: string) => read({ id }));

export async function listProjects() {
  await connection();
  return db.project.findMany({
    orderBy: { createdAt: "asc" },
    select: {
      id: true,
      slug: true,
      name: true,
      location: true,
      site: true,
      _count: { select: { units: true, leads: true } },
    },
  });
}
