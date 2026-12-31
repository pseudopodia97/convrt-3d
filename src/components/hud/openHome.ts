import type { TowerProject } from "@/lib/geometry/towerLayout";
import { useViewerStore } from "@/store/useViewerStore";

/** A villa's levels from the ground up, with the number each has in the viewer. Empty for a tower. */
export const levelsOf = (project: TowerProject) =>
  [...project.levels]
    .sort((a, b) => a.levelIndex - b.levelIndex)
    .flatMap((level, i) => {
      const plan = project.plans.find((p) => p.id === level.templateId);
      return plan ? [{ number: i + 1, name: level.name, plan }] : [];
    });

/** The open home and the plan on show: a villa's is that of the chosen level. */
export function useOpenHome(project: TowerProject) {
  const unitId = useViewerStore((s) => s.selectedUnitId);
  const floor = useViewerStore((s) => s.selectedFloor ?? 1);
  const unit = project.units.find((u) => u.unitId === unitId);
  const level = project.archetype === "LUXURY_VILLA" ? levelsOf(project).find((l) => l.number === floor) : undefined;
  const plan = level?.plan ?? project.plans.find((p) => p.id === unit?.templateId);
  return unit && plan ? { unit, plan, level } : null;
}
