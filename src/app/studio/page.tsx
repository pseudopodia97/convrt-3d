import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { ProjectList } from "@/components/studio/ProjectList";
import { SignOut } from "@/components/studio/SignOut";
import { listProjects } from "@/lib/projects";
import { locationSchema, siteSchema } from "@/lib/schema/project";
import { siteOrigin } from "@/lib/siteOrigin";
import { requireStudio } from "@/lib/studio/access";

export const metadata: Metadata = { title: "Studio", robots: { index: false } };

export default function StudioPage() {
  return (
    <main className="mx-auto min-h-dvh max-w-5xl px-5 py-8 sm:px-10 sm:py-12">
      <div className="flex items-center justify-between gap-6">
        <Link href="/" className="text-sm text-stone transition-colors hover:text-ivory">
          convrt-3d
        </Link>
        <div className="flex min-w-0 items-center gap-6">
          <Link href="/studio/team" className="text-sm text-stone transition-colors hover:text-ivory">Team</Link>
          <Suspense>
            <Account />
          </Suspense>
        </div>
      </div>
      <Suspense fallback={<p role="status" className="mt-8 text-stone">Loading projects…</p>}>
        <Projects />
      </Suspense>
    </main>
  );
}

async function Account() {
  return <SignOut email={(await requireStudio()).email} />;
}

async function Projects() {
  await connection();
  const projects = await listProjects();
  return (
    <ProjectList
      origin={await siteOrigin()}
      projects={projects.map((p) => ({
        id: p.id,
        slug: p.slug,
        name: p.name,
        city: locationSchema.parse(p.location).city,
        floors: siteSchema.parse(p.site).towerFloors,
        villa: p.archetype === "LUXURY_VILLA",
        homes: p._count.units,
        leads: p._count.leads,
        newLeads: p.leads.length,
        isLive: p.publishedAt !== null,
      }))}
    />
  );
}
