import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { PlanEditor } from "@/components/studio/PlanEditor";
import { getProjectById } from "@/lib/projects";
import { requireStudio } from "@/lib/studio/access";
import { toDraft } from "@/lib/studio/plan";

export const metadata: Metadata = { title: "Edit floor plan", robots: { index: false } };

export default function PlanPage({ params }: PageProps<"/studio/[projectId]/plans/[planId]">) {
  return (
    <main className="relative h-dvh overflow-hidden">
      <Suspense fallback={<p role="status" className="p-6 text-stone">Loading the plan…</p>}>
        <Editor params={params} />
      </Suspense>
    </main>
  );
}

async function Editor({ params }: Pick<PageProps<"/studio/[projectId]/plans/[planId]">, "params">) {
  await connection();
  await requireStudio();
  const { projectId, planId } = await params;
  const project = await getProjectById(projectId);
  const plan = project?.floorPlanTemplates.find((t) => t.id === planId);
  if (!project || !plan) notFound();
  return (
    <PlanEditor
      key={plan.id}
      projectId={project.id}
      planId={plan.id}
      stored={toDraft(plan)}
      levels={project.archetype === "LUXURY_VILLA" ? project.levels : undefined}
      homes={(project.archetype === "LUXURY_VILLA" ? project.levels : project.units).filter((u) => u.templateId === plan.id).length}
      facade={project.site.facadeStyle}
      location={project.location}
    />
  );
}
