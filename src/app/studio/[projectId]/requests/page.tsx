import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { RequestList } from "@/components/studio/RequestList";
import { getProjectById, listRequests, MAX_REQUESTS } from "@/lib/projects";
import { requireStudio } from "@/lib/studio/access";

export const metadata: Metadata = { title: "Visit requests", robots: { index: false } };

// shortcut: India's time for every project, until projects have a time zone of their own.
const received = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit", hour12: true, timeZone: "Asia/Kolkata" });
const visit = new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

export default function RequestsPage({ params }: PageProps<"/studio/[projectId]/requests">) {
  return (
    <main className="min-h-dvh">
      <Suspense fallback={<p role="status" className="p-6 text-stone">Loading visit requests…</p>}>
        <Requests params={params} />
      </Suspense>
    </main>
  );
}

async function Requests({ params }: Pick<PageProps<"/studio/[projectId]/requests">, "params">) {
  await connection();
  await requireStudio();
  const { projectId } = await params;
  const [project, rows] = await Promise.all([getProjectById(projectId), listRequests(projectId)]);
  if (!project) notFound();
  const units = new Map(project.units.map((u) => [u.unitId, u]));
  const plans = new Map(project.floorPlanTemplates.map((t) => [t.id, t]));
  return (
    <RequestList
      projectId={project.id}
      villa={project.archetype === "LUXURY_VILLA"}
      full={rows.length === MAX_REQUESTS}
      requests={rows.map(({ createdAt, contactedAt, preferredDate, unitId, floor, ...r }) => {
        const unit = units.get(unitId);
        return {
          ...r,
          received: received.format(createdAt),
          visit: visit.format(new Date(preferredDate)),
          isContacted: contactedAt !== null,
          home: unitId
            ? { unitId, floor, now: unit ? { size: plans.get(unit.templateId)?.bhkLabel ?? "", priceINR: unit.priceINR, status: unit.status } : null }
            : null,
        };
      })}
    />
  );
}
