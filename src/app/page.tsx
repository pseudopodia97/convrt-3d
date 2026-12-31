import Link from "next/link";
import { Suspense } from "react";
import { RigStage } from "@/components/three/rig/RigStage";
import { listProjects } from "@/lib/projects";
import { locationSchema, siteSchema } from "@/lib/schema/project";

export default function Home() {
  return (
    <main className="relative flex h-dvh flex-col overflow-hidden">
      <RigStage />
      <div className="pointer-events-none absolute inset-0 bg-linear-to-t from-ink via-ink/25 to-ink/50" />
      <header className="pointer-events-none relative p-6 text-sm text-ivory sm:p-10">convrt-3d</header>
      <section className="pointer-events-none relative mt-auto p-6 sm:p-10">
        <h1 className="max-w-2xl font-display text-4xl leading-tight text-balance sm:text-6xl">
          Walk through a home before it is built
        </h1>
        <Suspense fallback={<div className="mt-8 h-24" />}>
          <ProjectList />
        </Suspense>
      </section>
    </main>
  );
}

async function ProjectList() {
  const projects = await listProjects({ publishedOnly: true });
  const studio = (
    <Link href="/studio" className="champagne pointer-events-auto mt-6 inline-flex px-5 py-2.5 text-sm">
      + Create New Project in Studio
    </Link>
  );
  if (projects.length === 0) {
    return (
      <>
        <p className="mt-8 text-stone">No projects published yet.</p>
        {studio}
      </>
    );
  }
  return (
    <>
      <ul className="pointer-events-auto mt-8 flex flex-wrap gap-4">
        {projects.map((p) => {
          const { city } = locationSchema.parse(p.location);
          const { towerFloors } = siteSchema.parse(p.site);
          const villa = p.archetype === "LUXURY_VILLA";
          return (
            <li key={p.id}>
              <Link
                href={`/p/${p.slug}`}
                className="glass block rounded-2xl px-6 py-5 transition-colors hover:border-gold/60"
              >
                <span className="block font-display text-2xl">{p.name}</span>
                <span className="mt-1 block text-sm text-gold">{villa ? "Luxury Residence" : "High-Rise Tower"}</span>
                <span className="mt-1 block text-sm text-stone">
                  {villa ? `${city}, ${towerFloors} levels` : `${city}, ${towerFloors} floors, ${p._count.units} homes`}
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
      {studio}
    </>
  );
}
