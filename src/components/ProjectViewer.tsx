import { notFound } from "next/navigation";
import { TowerHud } from "@/components/hud/TowerHud";
import { VillaHud } from "@/components/hud/VillaHud";
import { VillaStage } from "@/components/three/villa/VillaStage";
import { TowerStage } from "@/components/three/tower/TowerStage";
import { toTowerProject } from "@/lib/geometry/towerLayout";
import { getPublicProject } from "@/lib/projects";
import { EmbedGuard } from "./EmbedGuard";

/** The public viewer of one project. `embedded` is for showing it inside another website. */
export async function ProjectViewer({ params, embedded }: { params: Promise<{ slug: string }>; embedded?: boolean }) {
  const found = await getPublicProject((await params).slug);
  if (!found) notFound();
  const tower = toTowerProject(found.project);
  const villa = tower.archetype === "LUXURY_VILLA";
  return (
    <>
      {villa ? <VillaStage project={tower} /> : <TowerStage project={tower} />}
      {embedded && <EmbedGuard />}
      {villa ? <VillaHud project={tower} embedded={embedded} /> : <TowerHud project={tower} embedded={embedded} />}
      {found.isDraft && (
        <p role="status" className="pointer-events-none absolute top-3 left-1/2 z-20 -translate-x-1/2 rounded-full bg-gold px-4 py-1.5 text-xs font-semibold whitespace-nowrap text-ink max-sm:top-auto max-sm:bottom-3">
          Draft, not published yet
        </p>
      )}
    </>
  );
}
