import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { SceneLoading } from "@/components/three/SceneBoundary";
import { SiteEditor } from "@/components/studio/SiteEditor";
import { toTowerProject } from "@/lib/geometry/towerLayout";
import { getProjectById } from "@/lib/projects";
import { requireStudio } from "@/lib/studio/access";

export const metadata: Metadata = { title: "Edit project", robots: { index: false } };

export default function EditorPage({ params }: PageProps<"/studio/[projectId]">) {
  return (
    <main className="relative h-dvh overflow-hidden">
      <Suspense fallback={<SceneLoading />}>
        <Editor params={params} />
      </Suspense>
    </main>
  );
}

async function Editor({ params }: Pick<PageProps<"/studio/[projectId]">, "params">) {
  await connection();
  await requireStudio();
  const project = await getProjectById((await params).projectId);
  if (!project) notFound();
  return <SiteEditor key={project.id} projectId={project.id} saved={toTowerProject(project)} />;
}
