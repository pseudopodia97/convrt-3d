"use client";

import { Plus } from "lucide-react";
import Link from "next/link";
import { useMemo, useState, useTransition, type FormEvent } from "react";
import { saveVilla } from "@/app/studio/actions";
import { STATUS } from "@/components/hud/unitLabels";
import { VillaStage } from "@/components/three/villa/VillaStage";
import type { TowerProject } from "@/lib/geometry/towerLayout";
import { unfinishedLevel } from "@/lib/studio/plan";
import { villaSchema } from "@/lib/studio/settings";
import { formatPrice } from "@/lib/units/filterUnits";
import type { UnitStatus } from "@/types/project";
import { EditorHeader, SaveBar, type SaveMessage } from "./EditorChrome";

const STATUSES: UnitStatus[] = ["AVAILABLE", "HOLD", "SOLD"];
const NAMES = ["Ground Floor", "First Floor", "Second Floor", "Third Floor", "Roof Terrace"];

const toDraft = (p: TowerProject) => ({
  levels: [...p.levels].sort((a, b) => a.levelIndex - b.levelIndex).map(({ name, templateId }) => ({ name, templateId })),
  price: p.units[0] ? String(p.units[0].priceINR) : "",
  status: p.units[0]?.status ?? ("AVAILABLE" as UnitStatus),
});
type Draft = ReturnType<typeof toDraft>;
const read = ({ levels, price, status }: Draft) => villaSchema.safeParse({ levels, status, priceINR: price.trim() === "" ? NaN : Number(price) });

/** Which plan each level of a villa uses, and its price and availability, beside a live view. */
export function VillaEditor({ projectId, saved }: { projectId: string; saved: TowerProject }) {
  const [draft, setDraft] = useState(() => toDraft(saved));
  const [message, setMessage] = useState<SaveMessage>(null);
  const [pending, start] = useTransition();
  // Next.js keeps this page alive in the background. Start afresh if the project changed meanwhile.
  const [base, setBase] = useState(saved);
  if (saved !== base) {
    setBase(saved);
    if (JSON.stringify(toDraft(saved)) !== JSON.stringify(toDraft(base))) setDraft(toDraft(saved));
  }
  const dirty = JSON.stringify(draft) !== JSON.stringify(toDraft(saved));
  const usable = saved.plans.filter((p) => !unfinishedLevel(p));
  const change = (values: Partial<Draft>) => {
    setDraft({ ...draft, ...values });
    setMessage(null);
  };
  const setLevel = (at: number, values: Partial<Draft["levels"][number]>) => change({ levels: draft.levels.map((l, i) => (i === at ? { ...l, ...values } : l)) });

  // Only the choice of plans changes the model, not names or prices.
  const plans = draft.levels.map((l) => l.templateId).join();
  const preview = useMemo((): TowerProject => {
    const before = [...saved.levels].sort((a, b) => a.levelIndex - b.levelIndex);
    const ids = plans ? plans.split(",") : [];
    return {
      ...saved,
      levels: ids.map((templateId, levelIndex) => ({
        name: "",
        templateId,
        levelIndex,
        elevationM: levelIndex * saved.site.floorHeightM,
        ...(before[levelIndex]?.templateId === templateId && before[levelIndex + 1]?.templateId === ids[levelIndex + 1] && { stair: before[levelIndex].stair }),
      })),
    };
  }, [saved, plans]);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const parsed = read(draft);
    if (!parsed.success) return setMessage({ error: true, text: parsed.error.issues[0].message });
    start(async () => {
      const result = await saveVilla(projectId, parsed.data).catch(() => ({ error: "Not saved. Check that the server is running, then try again." }));
      setMessage(result ? { error: true, text: result.error } : { error: false, text: "Saved" });
    });
  };
  const price = Number(draft.price);

  return (
    <div className="flex h-full flex-col md:flex-row-reverse">
      <section aria-label="Live preview" className="relative h-[42dvh] shrink-0 md:h-full md:min-w-0 md:flex-1">
        <VillaStage key={plans} project={preview} preview />
      </section>
      <form noValidate onSubmit={submit} className="flex min-h-0 flex-1 flex-col border-line text-sm text-stone max-md:border-t md:w-96 md:flex-none md:border-r">
        <EditorHeader projectId={projectId} villa tab="inventory" dirty={dirty} />
        <div className="min-h-0 flex-1 overflow-y-auto p-6">
          <h1 className="text-base text-ivory">Levels, from the ground up</h1>
          {usable.length === 0 ? (
            <p className="mt-3">
              Add a finished floor plan first, under <Link href={`/studio/${projectId}/plans`} className="text-ivory underline underline-offset-4">Floor plans</Link>.
            </p>
          ) : (
            <>
              <ol className="mt-3 flex flex-col gap-4">
                {draft.levels.map((l, i) => (
                  <li key={i} className="grid grid-cols-2 gap-3">
                    <label>
                      Level {i + 1} name
                      <input value={l.name} maxLength={40} onChange={(e) => setLevel(i, { name: e.target.value })} className="field" />
                    </label>
                    <label>
                      Floor plan
                      <select value={l.templateId} onChange={(e) => setLevel(i, { templateId: e.target.value })} className="field">
                        {usable.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                      </select>
                    </label>
                  </li>
                ))}
              </ol>
              <div className="mt-4 flex items-center gap-4">
                <button
                  type="button"
                  disabled={draft.levels.length >= 5}
                  onClick={() => change({ levels: [...draft.levels, { name: NAMES[draft.levels.length] ?? "Level", templateId: (usable.find((p) => !draft.levels.some((l) => l.templateId === p.id)) ?? usable[0]).id }] })}
                  className="flex items-center gap-2 text-ivory disabled:opacity-50"
                >
                  <Plus size={16} strokeWidth={2} aria-hidden />
                  Add a level
                </button>
                {draft.levels.length > 1 && (
                  <button type="button" onClick={() => change({ levels: draft.levels.slice(0, -1) })} className="transition-colors hover:text-ivory">
                    Remove the top one
                  </button>
                )}
              </div>
              <p className="mt-4 text-xs">
                Levels line up by their position on the drawing sheet. Changing a plan here removes the stairs next to it, and visitors then fade between those levels.
              </p>
            </>
          )}

          <h2 className="mt-8 text-base text-ivory">Price and availability</h2>
          <label className="mt-3 block">
            <span className="flex justify-between">
              Total price (₹) <span className="text-ivory">{price > 0 ? formatPrice(price) : ""}</span>
            </span>
            <input type="number" min={1} step={1} required value={draft.price} onChange={(e) => change({ price: e.target.value })} className="field" />
          </label>
          <label className="mt-4 block">
            Availability
            <select value={draft.status} onChange={(e) => change({ status: e.target.value as UnitStatus })} className="field">
              {STATUSES.map((s) => <option key={s} value={s}>{STATUS[s].label}</option>)}
            </select>
          </label>
        </div>
        <SaveBar message={message} dirty={dirty} pending={pending} onDiscard={() => change(toDraft(saved))} />
      </form>
    </div>
  );
}
