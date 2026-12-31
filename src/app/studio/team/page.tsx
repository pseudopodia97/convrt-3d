import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { TeamList } from "@/components/studio/TeamList";
import { db } from "@/lib/db";
import { requireStudio } from "@/lib/studio/access";

export const metadata: Metadata = { title: "Team", robots: { index: false } };
const day = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Kolkata" });

export default function TeamPage() {
  return (
    <main className="mx-auto min-h-dvh max-w-3xl px-5 py-8 sm:px-10 sm:py-12">
      <Link href="/studio" className="text-sm text-stone transition-colors hover:text-ivory">Projects</Link>
      <Suspense fallback={<p role="status" className="mt-8 text-stone">Loading your team…</p>}>
        <Team />
      </Suspense>
    </main>
  );
}

async function Team() {
  await connection();
  const user = await requireStudio();
  const people = await db.user.findMany({
    where: { organizationId: user.organizationId },
    orderBy: { createdAt: "asc" },
    select: { id: true, email: true, createdAt: true },
  });
  return <TeamList people={people.map((p) => ({ id: p.id, email: p.email, since: day.format(p.createdAt), isYou: p.id === user.id }))} />;
}
