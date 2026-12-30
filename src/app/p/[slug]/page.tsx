import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { TowerHud } from "@/components/hud/TowerHud";
import { SceneLoading } from "@/components/three/SceneBoundary";
import { TowerStage } from "@/components/three/tower/TowerStage";
import { toTowerProject } from "@/lib/geometry/towerLayout";
import { getProjectBySlug } from "@/lib/projects";

export async function generateMetadata({ params }: PageProps<"/p/[slug]">): Promise<Metadata> {
  const project = await getProjectBySlug((await params).slug);
  return { title: project?.name ?? "Project not found" };
}

export default function ProjectPage({ params }: PageProps<"/p/[slug]">) {
  return (
    <main className="relative h-dvh overflow-hidden">
      <Suspense fallback={<SceneLoading />}>
        <ProjectViewer params={params} />
      </Suspense>
    </main>
  );
}

async function ProjectViewer({ params }: Pick<PageProps<"/p/[slug]">, "params">) {
  const { slug } = await params;
  const project = await getProjectBySlug(slug);
  if (!project) notFound();

  // Plans that no home uses may be unfinished drafts, so they stay in the studio.
  const used = new Set(project.units.map((u) => u.templateId));
  const tower = toTowerProject({ ...project, floorPlanTemplates: project.floorPlanTemplates.filter((t) => used.has(t.id)) });
  return (
    <>
      <TowerStage project={tower} />
      <TowerHud project={tower} />
    </>
  );
}
