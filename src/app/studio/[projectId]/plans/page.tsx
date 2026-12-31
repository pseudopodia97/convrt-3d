import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { PlanList } from "@/components/studio/PlanList";
import { getProjectById } from "@/lib/projects";
import { requireStudio } from "@/lib/studio/access";
import { roomHeightFor } from "@/lib/studio/plan";

export const metadata: Metadata = { title: "Floor plans", robots: { index: false } };

export default function PlansPage({ params }: PageProps<"/studio/[projectId]/plans">) {
  return (
    <main className="min-h-dvh">
      <Suspense fallback={<p role="status" className="p-6 text-stone">Loading floor plans…</p>}>
        <Plans params={params} />
      </Suspense>
    </main>
  );
}

async function Plans({ params }: Pick<PageProps<"/studio/[projectId]/plans">, "params">) {
  await connection();
  await requireStudio();
  const project = await getProjectById((await params).projectId);
  if (!project) notFound();
  const homes: Record<string, number> = {};
  const villa = project.archetype === "LUXURY_VILLA";
  for (const u of villa ? project.levels : project.units) homes[u.templateId] = (homes[u.templateId] ?? 0) + 1;
  const roomHeight = roomHeightFor(project.site.floorHeightM);
  return <PlanList villa={villa} projectId={project.id} plans={project.floorPlanTemplates} homes={homes} roomHeight={roomHeight} />;
}
