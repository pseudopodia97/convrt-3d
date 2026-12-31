import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { PublishPanel } from "@/components/studio/PublishPanel";
import { SceneLoading } from "@/components/three/SceneBoundary";
import { toTowerProject } from "@/lib/geometry/towerLayout";
import { getForPublishing } from "@/lib/projects";
import { siteOrigin } from "@/lib/siteOrigin";
import { requireStudio } from "@/lib/studio/access";
import { withoutPictures } from "@/lib/studio/plan";

export const metadata: Metadata = { title: "Publish", robots: { index: false } };

export default function PublishPage({ params }: PageProps<"/studio/[projectId]/publish">) {
  return (
    <main className="relative h-dvh overflow-hidden">
      <Suspense fallback={<SceneLoading />}>
        <Panel params={params} />
      </Suspense>
    </main>
  );
}

async function Panel({ params }: Pick<PageProps<"/studio/[projectId]/publish">, "params">) {
  await connection();
  await requireStudio();
  const found = await getForPublishing((await params).projectId);
  if (!found) notFound();
  const { project, publishedAt } = found;
  const tower = toTowerProject({
    ...project,
    floorPlanTemplates: project.floorPlanTemplates.map((t) => ({ ...t, rooms: withoutPictures(t.rooms) })),
  });
  return (
    <PublishPanel
      key={project.id}
      projectId={project.id}
      project={tower}
      pictures={Object.fromEntries(project.floorPlanTemplates.map((t) => [t.id, Object.fromEntries(t.rooms.map((r) => [r.id, r.thumbnailDataUrl]))]))}
      liveSince={publishedAt && publishedAt.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })}
      origin={await siteOrigin()}
    />
  );
}
