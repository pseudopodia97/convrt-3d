"use client";

import { Plus } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import { createPlan, deletePlan } from "@/app/studio/actions";
import { unfinished, unfinishedLevel, type PlanDraft } from "@/lib/studio/plan";
import type { FloorPlanTemplate } from "@/types/project";
import { Dialog } from "./Dialog";
import { EditorHeader } from "./EditorChrome";
import { PlanFromImage } from "./PlanFromImage";
import { PlanThumb } from "./PlanThumb";

const FAILED = { error: "That didn't work. Check that the server is running, then try again." };
const action = "rounded-full border border-line px-4 py-2 text-sm transition-colors hover:border-gold/60 disabled:opacity-50";

export function PlanList({ projectId, plans, homes, roomHeight, villa }: {
  /** Plans are levels of one house, not homes in a tower. */
  villa: boolean;
  projectId: string;
  plans: FloorPlanTemplate[];
  /** Number of homes using each plan. */
  homes: Record<string, number>;
  /** Height for the rooms of a new plan, which must fit the tower's floors. */
  roomHeight: number;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [doomed, setDoomed] = useState<FloorPlanTemplate | null>(null);
  const [replacement, setReplacement] = useState("");
  const deleting = useRef<HTMLDialogElement>(null);
  const incomplete = villa ? unfinishedLevel : unfinished;
  const others = plans.filter((p) => p !== doomed && !unfinished(p));
  const doomedHomes = doomed ? (homes[doomed.id] ?? 0) : 0;

  const add = (from?: { copyOf: string } | { draft: PlanDraft }) =>
    start(async () => {
      const result = await createPlan(projectId, from).catch(() => FAILED);
      if ("error" in result) return setError(result.error);
      setError(null);
      router.push(`/studio/${projectId}/plans/${result.id}`);
    });
  const askToDelete = (plan: FloorPlanTemplate) => {
    setError(null);
    setDoomed(plan);
    setReplacement(plans.find((p) => p !== plan && !unfinished(p))?.id ?? "");
    deleting.current?.showModal();
  };
  const remove = (plan: FloorPlanTemplate) =>
    start(async () => {
      const result = await deletePlan(plan.id, doomedHomes ? replacement : undefined).catch(() => FAILED);
      setError(result?.error ?? null);
      if (!result) deleting.current?.close();
    });

  return (
    <>
      <EditorHeader projectId={projectId} villa={villa} tab="plans" dirty={false} />
      <div className="mx-auto max-w-6xl px-6 py-8">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <h1 className="font-display text-4xl">Floor plans</h1>
          <button type="button" disabled={pending} onClick={() => add()} className={`${action} flex items-center gap-2`}>
            <Plus size={16} strokeWidth={2} aria-hidden />
            Draw by hand
          </button>
        </div>
        <PlanFromImage roomHeight={roomHeight} busy={pending} onAdd={(draft) => add({ draft })} />
        {error && !doomed && <p role="alert" className="mt-4 text-sm">{error}</p>}
        {plans.length === 0 && <p className="mt-10 text-stone">No floor plans yet. Add one, then {villa ? "choose which level it is" : "choose how many of it go on each floor of the tower"}.</p>}
        <ul className="mt-8 grid gap-x-8 gap-y-10 sm:grid-cols-2 lg:grid-cols-3">
          {plans.map((p) => {
            const count = homes[p.id] ?? 0;
            const missing = incomplete(p);
            return (
              <li key={p.id}>
                <Link
                  href={`/studio/${projectId}/plans/${p.id}`}
                  aria-label={`Edit ${p.name}`}
                  className="block h-52 rounded-2xl border border-line p-4 transition-colors hover:border-gold/60"
                >
                  <PlanThumb plan={p} />
                </Link>
                <h2 className="mt-4 font-display text-2xl wrap-anywhere">{p.name}</h2>
                <p className="mt-1 text-sm text-stone">
                  {p.bhkLabel}, {p.areaSqFt.toLocaleString("en-IN")} sq ft, {count === 0 ? "not used yet" : villa ? "used in the villa" : `${count} ${count === 1 ? "home" : "homes"}`}
                </p>
                {missing && <p className="mt-1 text-sm text-gold">Unfinished: {missing.charAt(0).toLowerCase() + missing.slice(1)}</p>}
                <div className="mt-4 flex flex-wrap gap-2">
                  {!missing && (
                    <Link
                      href={villa ? `/studio/${projectId}/inventory` : `/studio/${projectId}/inventory?build=${count ? "tower" : p.id}`}
                      aria-label={villa ? `Choose the level of ${p.name}` : count ? `Change homes per floor for ${p.name}` : `Use ${p.name} in the tower`}
                      className={count ? action : "champagne px-4 py-2 text-sm"}
                    >
                      {villa ? (count ? "Levels" : "Use as a level") : count ? "Homes per floor" : "Use in tower"}
                    </Link>
                  )}
                  <button type="button" disabled={pending} aria-label={`Duplicate ${p.name}`} onClick={() => add({ copyOf: p.id })} className={action}>Duplicate</button>
                  <button
                    type="button"
                    disabled={pending}
                    aria-label={`Delete ${p.name}`}
                    onClick={() => askToDelete(p)}
                    className={action}
                  >
                    Delete
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      </div>
      <Dialog dialog={deleting} title={`Delete ${doomed?.name ?? "floor plan"}?`} onClose={() => setDoomed(null)}>
        <div className="mt-3 text-sm text-stone">
          {villa && doomedHomes > 0 ? (
            <p>A level of the villa uses this plan. Give that level another plan under Levels and price first.</p>
          ) : doomedHomes === 0 ? (
            <p>This can&apos;t be undone.</p>
          ) : others.length === 0 ? (
            <p>All the homes in the tower use this plan. Add another floor plan first, so they have one to change to.</p>
          ) : (
            <>
              <p>{doomedHomes} {doomedHomes === 1 ? "home uses" : "homes use"} this plan. This can&apos;t be undone.</p>
              <label className="mt-4 block">
                Give those homes
                <select value={replacement} onChange={(e) => setReplacement(e.target.value)} className="field">
                  {others.map((p) => <option key={p.id} value={p.id}>{p.name}, {p.bhkLabel}</option>)}
                </select>
              </label>
              <p className="mt-3">They keep their number and status. Their prices change to suit the new plan.</p>
            </>
          )}
        </div>
        {error && <p role="alert" className="mt-4 text-sm">{error}</p>}
        <div className="mt-6 flex justify-end gap-2">
          <button type="button" onClick={() => deleting.current?.close()} className={action}>Cancel</button>
          <button
            type="button"
            disabled={pending || !doomed || (doomedHomes > 0 && (villa || !others.length))}
            onClick={() => doomed && remove(doomed)}
            className="rounded-full bg-[#b4493a] px-4 py-2 text-sm font-semibold transition-[filter] hover:brightness-110 disabled:opacity-60"
          >
            {pending ? "Deleting…" : "Delete plan"}
          </button>
        </div>
      </Dialog>
    </>
  );
}
