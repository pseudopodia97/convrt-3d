import type { Metadata } from "next";
import { Suspense } from "react";
import { ProjectViewer } from "@/components/ProjectViewer";
import { SceneLoading } from "@/components/three/SceneBoundary";
import { getPublicProject } from "@/lib/projects";

/** Search engines should list the project's own page, not this one. */
export async function generateMetadata({ params }: PageProps<"/embed/[slug]">): Promise<Metadata> {
  const found = await getPublicProject((await params).slug);
  return { title: found?.project.name ?? "Project not found", robots: { index: false } };
}

export default function EmbedPage({ params }: PageProps<"/embed/[slug]">) {
  return (
    <main className="relative h-dvh overflow-hidden">
      <Suspense fallback={<SceneLoading />}>
        <ProjectViewer params={params} embedded />
      </Suspense>
    </main>
  );
}
