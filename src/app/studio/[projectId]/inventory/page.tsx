import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { InventoryEditor } from "@/components/studio/InventoryEditor";
import { VillaEditor } from "@/components/studio/VillaEditor";
import { toTowerProject } from "@/lib/geometry/towerLayout";
import { getProjectById } from "@/lib/projects";
import { requireStudio } from "@/lib/studio/access";

export const metadata: Metadata = { title: "Inventory", robots: { index: false } };

export default function InventoryPage({ params, searchParams }: PageProps<"/studio/[projectId]/inventory">) {
  return (
    <main className="relative h-dvh overflow-hidden">
      <Suspense fallback={<p role="status" className="p-6 text-stone">Loading homes…</p>}>
        <Editor params={params} searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function Editor({ params, searchParams }: PageProps<"/studio/[projectId]/inventory">) {
  await connection();
  await requireStudio();
  const project = await getProjectById((await params).projectId);
  if (!project) notFound();
  if (project.archetype === "LUXURY_VILLA") return <VillaEditor key={project.id} projectId={project.id} saved={toTowerProject(project)} />;
  const { build } = await searchParams;
  return <InventoryEditor key={project.id} projectId={project.id} saved={toTowerProject(project)} build={typeof build === "string" ? build : null} />;
}
