"use client";

import { useState, useTransition } from "react";
import { deleteRequest, setContacted } from "@/app/studio/actions";
import { STATUS } from "@/components/hud/unitLabels";
import { formatPrice } from "@/lib/units/filterUnits";
import type { UnitStatus } from "@/types/project";
import { EditorHeader } from "./EditorChrome";
import { button } from "./PlanInspector";

interface VisitRequest {
  id: string;
  name: string;
  email: string;
  phone: string;
  notes: string;
  received: string;
  visit: string;
  isContacted: boolean;
  /** Null for a general visit. `now` is null if the home has left the tower since. */
  home: { unitId: string; floor: number; now: { size: string; priceINR: number; status: UnitStatus } | null } | null;
  loanDownPct: number | null;
  loanRatePct: number | null;
  loanYears: number | null;
  loanEmiINR: number | null;
}

const FAILED = { error: "That didn't work. Check that the server is running, then try again." };

export function RequestList({ projectId, villa, requests, full }: {
  projectId: string; villa: boolean;
  requests: VisitRequest[];
  /** There may be older ones that aren't shown. */
  full: boolean;
}) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const run = (work: () => Promise<{ error: string } | undefined>) =>
    start(async () => setError((await work().catch(() => FAILED))?.error ?? null));

  const groups = [
    { title: "New", list: requests.filter((r) => !r.isContacted) },
    { title: "Contacted", list: requests.filter((r) => r.isContacted) },
  ].filter((g) => g.list.length);

  return (
    <>
      <EditorHeader projectId={projectId} villa={villa} tab="requests" dirty={false} />
      <div className="mx-auto max-w-4xl px-6 py-8">
        <h1 className="font-display text-4xl">Visit requests</h1>
        {error && <p role="alert" className="mt-4 text-sm">{error}</p>}
        {!requests.length && (
          <p className="mt-8 text-stone">None yet. When a buyer books a visit in the viewer, their details appear here.</p>
        )}
        {full && <p className="mt-4 text-sm text-gold">Only the newest {requests.length} are shown.</p>}
        {groups.map(({ title, list }) => (
          <section key={title} aria-label={title} className="mt-10">
            <h2 className="text-sm text-stone">{title} <span className="tabular-nums">({list.length})</span></h2>
            <ul className="mt-3 divide-y divide-line border-y border-line">
              {list.map((r) => (
                <li key={r.id} className="grid gap-x-8 gap-y-4 py-6 text-sm text-stone sm:grid-cols-[1fr_auto]">
                  <div className="min-w-0">
                    <h3 className="font-display text-2xl text-ivory wrap-anywhere">{r.name}</h3>
                    <p className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-base text-ivory">
                      <a href={`tel:${r.phone.replace(/[^\d+]/g, "")}`} className="underline-offset-4 hover:underline">{r.phone}</a>
                      <a href={`mailto:${encodeURIComponent(r.email)}`} className="underline-offset-4 wrap-anywhere hover:underline">{r.email}</a>
                    </p>
                    <p className="mt-3">Wants to visit on <span className="text-ivory">{r.visit}</span></p>
                    <p className="mt-1">
                      {!r.home ? "General visit, no home chosen" : (
                        <>
                          {villa ? "The villa" : <>Home <span className="text-ivory">{r.home.unitId}</span>, floor {r.home.floor}</>}
                          {r.home.now
                            ? `, ${r.home.now.size}, ${formatPrice(r.home.now.priceINR)}, ${STATUS[r.home.now.status].label.toLowerCase()}`
                            : ". It's no longer in the tower."}
                        </>
                      )}
                    </p>
                    {r.loanEmiINR !== null && (
                      <p className="mt-1">
                        Looked at a loan: {r.loanDownPct}% down, {r.loanRatePct}% over {r.loanYears} years, ₹{r.loanEmiINR.toLocaleString("en-IN")} a month
                      </p>
                    )}
                    {r.notes && <p className="mt-3 border-l border-line pl-3 whitespace-pre-line text-ivory wrap-anywhere">{r.notes}</p>}
                    <p className="mt-3 text-xs">Received {r.received}</p>
                  </div>
                  <div className="flex items-start gap-2 sm:flex-col sm:items-stretch">
                    <button
                      type="button"
                      disabled={pending}
                      aria-label={r.isContacted ? `Mark ${r.name} as new` : `Mark ${r.name} as contacted`}
                      onClick={() => run(() => setContacted(r.id, !r.isContacted))}
                      className={button}
                    >
                      {r.isContacted ? "Mark as new" : "Mark as contacted"}
                    </button>
                    <button
                      type="button"
                      disabled={pending}
                      aria-label={`Delete the request from ${r.name}`}
                      onClick={() => {
                        if (window.confirm(`Delete the request from ${r.name}? Their details can't be recovered.`)) run(() => deleteRequest(r.id));
                      }}
                      className={button}
                    >
                      Delete
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </>
  );
}
