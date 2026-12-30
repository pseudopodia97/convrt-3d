import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { RigStage } from "@/components/three/rig/RigStage";
import { RigControls } from "./RigControls";
import { RigProbe } from "./RigProbe";

export const metadata: Metadata = { title: "Lighting rig" };

/** Development-only scene for calibrating light, materials and camera flights. */
export default function RigPage() {
  if (process.env.NODE_ENV === "production") notFound();
  return (
    <main className="relative h-dvh overflow-hidden">
      <RigStage>
        <RigProbe />
      </RigStage>
      <RigControls />
    </main>
  );
}
