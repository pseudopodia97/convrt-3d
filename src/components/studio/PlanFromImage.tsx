"use client";

import { Sparkles } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { polygonArea } from "@/lib/geometry/polygon";
import { areaSqFt, type PlanDraft } from "@/lib/studio/plan";
import { readableSize } from "@/lib/studio/planImage";
import { planFromReading, readingSchema, type ReadPlan } from "@/lib/studio/planReading";
import { openImage, uploadImage } from "@/lib/studio/uploadImage";
import { PlanThumb } from "./PlanThumb";
import { button } from "./PlanInspector";

/** Has AI turn an image into a floor plan, and shows the result before it is added. */
export function PlanFromImage({ roomHeight, busy, onAdd }: { roomHeight: number; busy: boolean; onAdd: (draft: PlanDraft) => void }) {
  const picker = useRef<HTMLInputElement>(null);
  const job = useRef<AbortController | null>(null);
  const [reading, setReading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [found, setFound] = useState<(ReadPlan & { image: string }) | null>(null);
  useEffect(() => () => job.current?.abort(), []);

  const read = async (file: File | undefined) => {
    if (picker.current) picker.current.value = "";
    if (!file) return;
    const run = new AbortController();
    job.current = run;
    setReading(true);
    setError(null);
    setFound(null);
    try {
      const image = await openImage(file);
      const size = readableSize(image.width, image.height);
      const url = await uploadImage(image, size);
      const response = await fetch("/api/studio/read-plan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ image: url }),
        signal: run.signal,
      }).catch(() => null);
      if (run.signal.aborted) return;
      const body: unknown = await response?.json().catch(() => null);
      if (!response?.ok) throw new Error((body as { error?: string } | null)?.error ?? "That didn't work. Check that the server is running, then try again.");
      const plan = planFromReading(readingSchema.parse(body), size, roomHeight);
      const turnedUrl = plan.turn ? await uploadImage(image, size, plan.turn) : url;
      if (!run.signal.aborted) setFound({ ...plan, image: turnedUrl });
    } catch (problem) {
      if (!run.signal.aborted) setError((problem as Error).message);
    } finally {
      if (job.current === run) setReading(false);
    }
  };
  const cancel = () => {
    job.current?.abort();
    setReading(false);
  };

  return (
    <section aria-label="Create from an image" className="mt-8 rounded-2xl border border-line p-6">
      <input ref={picker} type="file" accept="image/png,image/jpeg,image/webp" aria-label="Floor plan image" className="sr-only" tabIndex={-1} onChange={(e) => void read(e.target.files?.[0])} />
      {found ? (
        <div className="grid gap-6 md:grid-cols-2">
          <div className="grid h-96 grid-cols-2 gap-4">
            {/* eslint-disable-next-line @next/next/no-img-element -- private image, served only to the studio */}
            <img src={found.image} alt="The image you uploaded" className="size-full min-h-0 object-contain" />
            <PlanThumb plan={found.draft} />
          </div>
          <div className="text-sm text-stone">
            <h2 className="font-display text-2xl text-ivory">Check the result</h2>
            <p className="mt-1">
              {found.draft.bhkLabel}, {areaSqFt(found.draft.rooms).toLocaleString("en-IN")} sq ft, {found.draft.walls.length} walls, {found.draft.openings.length} doors and windows
            </p>
            <ul className="mt-4 grid grid-cols-2 gap-x-6 gap-y-1">
              {found.draft.rooms.map((r) => (
                <li key={r.id} className="flex justify-between gap-2">
                  <span className="truncate text-ivory">{r.name}</span>
                  {polygonArea(r.polygon).toFixed(1)} m²
                </li>
              ))}
            </ul>
            {found.notes.length > 0 && (
              <ul className="mt-4 flex list-disc flex-col gap-1 pl-4 text-gold">
                {found.notes.map((n) => <li key={n}>{n}</li>)}
              </ul>
            )}
            <p className="mt-4">AI can misread a plan. You can correct anything in the editor, with your image underneath.</p>
            <div className="mt-5 flex flex-wrap gap-2">
              <button type="button" disabled={busy} onClick={() => onAdd({ ...found.draft, sourceImageUrl: found.image })} className="champagne px-5 py-2.5">
                {busy ? "Adding…" : "Add and open"}
              </button>
              <button type="button" disabled={busy} onClick={() => picker.current?.click()} className={button}>Try another image</button>
              <button type="button" disabled={busy} onClick={() => setFound(null)} className={button}>Discard</button>
            </div>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="max-w-xl">
            <h2 className="font-display text-2xl">Create from an image</h2>
            {reading ? (
              <p role="status" className="mt-1 text-sm text-stone">Reading walls, doors and rooms. Keep this page open.</p>
            ) : (
              <p className="mt-1 text-sm text-stone">Upload a floor plan, and AI draws and furnishes it. The image is sent to Claude, made by Anthropic, to be read.</p>
            )}
            {error && <p role="alert" className="mt-3 text-sm">{error}</p>}
          </div>
          {reading ? (
            <div className="flex items-center gap-4">
              <span aria-hidden className="h-px w-32 overflow-hidden bg-line">
                <span className="block h-full w-1/3 animate-sweep bg-gold motion-reduce:animate-none" />
              </span>
              <button type="button" onClick={cancel} className={button}>Cancel</button>
            </div>
          ) : (
            <button type="button" disabled={busy} onClick={() => picker.current?.click()} className="champagne gap-2 px-5 py-2.5">
              <Sparkles size={16} strokeWidth={2} aria-hidden />
              Upload a floor plan
            </button>
          )}
        </div>
      )}
    </section>
  );
}
