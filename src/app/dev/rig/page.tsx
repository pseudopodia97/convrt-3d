import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { RigView } from "./RigView";

export const metadata: Metadata = { title: "Lighting rig" };

/** Development-only scene for calibrating light, materials and camera flights. */
export default function RigPage() {
  if (process.env.NODE_ENV === "production") notFound();
  return (
    <main className="relative h-dvh overflow-hidden">
      <Suspense>
        <RigView />
      </Suspense>
    </main>
  );
}
