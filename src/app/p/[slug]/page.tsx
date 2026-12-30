import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { LightingControls } from "@/components/hud/LightingControls";
import { RigStage } from "@/components/three/rig/RigStage";
import { getProjectBySlug } from "@/lib/projects";

export default function ProjectPage({ params }: PageProps<"/p/[slug]">) {
  return (
    <main className="relative h-dvh overflow-hidden">
      <RigStage />
      <Suspense fallback={null}>
        <ProjectHud params={params} />
      </Suspense>
    </main>
  );
}

async function ProjectHud({ params }: Pick<PageProps<"/p/[slug]">, "params">) {
  const { slug } = await params;
  const project = await getProjectBySlug(slug);
  if (!project) notFound();

  const available = project.units.filter((u) => u.status === "AVAILABLE").length;
  const homes = project.floorPlanTemplates.map((t) => t.bhkLabel).join(" and ");

  return (
    <div className="pointer-events-none absolute inset-0 flex flex-col justify-between p-6">
      <title>{`${project.name} | convrt-3d`}</title>
      <header className="flex items-start justify-between gap-4">
        <div className="glass rounded-2xl px-6 py-5">
          <h1 className="font-display text-3xl">{project.name}</h1>
          <p className="mt-1 text-sm text-stone">
            {homes} homes in {project.location.city}. {available} of {project.units.length} available.
          </p>
        </div>
        <Link
          href="/"
          className="glass pointer-events-auto rounded-full px-4 py-2 text-sm transition-colors hover:border-gold/60"
        >
          All projects
        </Link>
      </header>
      <div className="pointer-events-auto self-start">
        <LightingControls site={project.location} />
      </div>
    </div>
  );
}
