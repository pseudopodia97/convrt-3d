"use client";

import { Plus } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { createPlan, deletePlan } from "@/app/studio/actions";
import { unfinished, type PlanDraft } from "@/lib/studio/plan";
import type { FloorPlanTemplate } from "@/types/project";
import { EditorHeader } from "./EditorChrome";
import { PlanFromImage } from "./PlanFromImage";
import { PlanThumb } from "./PlanThumb";

const FAILED = { error: "That didn't work. Check that the server is running, then try again." };
const action = "rounded-full border border-line px-4 py-2 text-sm transition-colors hover:border-gold/60 disabled:opacity-50";

export function PlanList({ projectId, plans, homes, roomHeight }: {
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

  const add = (from?: { copyOf: string } | { draft: PlanDraft }) =>
    start(async () => {
      const result = await createPlan(projectId, from).catch(() => FAILED);
      if ("error" in result) return setError(result.error);
      setError(null);
      router.push(`/studio/${projectId}/plans/${result.id}`);
    });
  const remove = (plan: FloorPlanTemplate) => {
    if (!window.confirm(`Delete ${plan.name}? This can't be undone.`)) return;
    start(async () => setError((await deletePlan(plan.id).catch(() => FAILED))?.error ?? null));
  };

  return (
    <>
      <EditorHeader projectId={projectId} tab="plans" dirty={false} />
      <div className="mx-auto max-w-6xl px-6 py-8">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <h1 className="font-display text-4xl">Floor plans</h1>
          <button type="button" disabled={pending} onClick={() => add()} className={`${action} flex items-center gap-2`}>
            <Plus size={16} strokeWidth={2} aria-hidden />
            Draw by hand
          </button>
        </div>
        <PlanFromImage roomHeight={roomHeight} busy={pending} onAdd={(draft) => add({ draft })} />
        {error && <p role="alert" className="mt-4 text-sm">{error}</p>}
        <ul className="mt-8 grid gap-x-8 gap-y-10 sm:grid-cols-2 lg:grid-cols-3">
          {plans.map((p) => {
            const count = homes[p.id] ?? 0;
            const missing = unfinished(p);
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
                  {p.bhkLabel}, {p.areaSqFt.toLocaleString("en-IN")} sq ft, {count === 0 ? "not used yet" : `${count} ${count === 1 ? "home" : "homes"}`}
                </p>
                {missing && <p className="mt-1 text-sm text-gold">Unfinished: {missing.charAt(0).toLowerCase() + missing.slice(1)}</p>}
                <div className="mt-4 flex flex-wrap gap-2">
                  <button type="button" disabled={pending} aria-label={`Duplicate ${p.name}`} onClick={() => add({ copyOf: p.id })} className={action}>Duplicate</button>
                  <button
                    type="button"
                    disabled={pending || count > 0}
                    title={count > 0 ? "Homes use this plan. Give them another one under Inventory first." : undefined}
                    aria-label={`Delete ${p.name}`}
                    onClick={() => remove(p)}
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
    </>
  );
}
