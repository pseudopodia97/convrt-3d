import type { Metadata } from "next";
import { Suspense } from "react";
import { ProjectViewer } from "@/components/ProjectViewer";
import { SceneLoading } from "@/components/three/SceneBoundary";
import { getPublicProject } from "@/lib/projects";

export async function generateMetadata({ params }: PageProps<"/p/[slug]">): Promise<Metadata> {
  const found = await getPublicProject((await params).slug);
  if (!found) return { title: "Project not found" };
  const { name, location } = found.project;
  const description = `Explore ${name} in ${location.city} in 3D, from the tower down to each room.`;
  return { title: name, description, openGraph: { title: name, description }, ...(found.isDraft && { robots: { index: false } }) };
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
