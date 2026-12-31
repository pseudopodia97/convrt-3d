import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { toTowerProject } from "@/lib/geometry/towerLayout";
import { flagshipProject } from "@/lib/seed/flagshipProject";
import { TowerView } from "./TowerView";

export const metadata: Metadata = { title: "Tower" };

/** Development-only. Try `?style=TERRACE&floors=60&light=NIGHT`. */
export default function TowerPage() {
  if (process.env.NODE_ENV === "production") notFound();
  return (
    <main className="relative h-dvh overflow-hidden">
      <Suspense>
        <TowerView base={toTowerProject(flagshipProject)} />
      </Suspense>
    </main>
  );
}
