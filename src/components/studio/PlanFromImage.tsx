"use client";

import { Sparkles } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { polygonArea } from "@/lib/geometry/polygon";
import { areaSqFt, type PlanDraft } from "@/lib/studio/plan";
import { parseReply, planFromReading, readingPrompt, type ReadPlan } from "@/lib/studio/planReading";
import { openImage, storedSize, uploadImage } from "@/lib/studio/uploadImage";
import { CopyButton } from "./CopyButton";
import { button } from "./PlanInspector";
import { PlanThumb } from "./PlanThumb";

interface Picked {
  image: ImageBitmap;
  size: { width: number; height: number };
  /** Shows the image on this page. */
  preview: string;
}

/** Makes a floor plan from an image, read by an AI chat of the user's choice, and shows it before it is added. */
export function PlanFromImage({ roomHeight, busy, onAdd }: { roomHeight: number; busy: boolean; onAdd: (draft: PlanDraft) => void }) {
  const picker = useRef<HTMLInputElement>(null);
  const [picked, setPicked] = useState<Picked | null>(null);
  const [reply, setReply] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [building, setBuilding] = useState(false);
  const [found, setFound] = useState<(ReadPlan & { image: string }) | null>(null);
  const preview = picked?.preview;
  useEffect(() => () => {
    if (preview) URL.revokeObjectURL(preview);
  }, [preview]);

  const reset = () => {
    setPicked(null);
    setFound(null);
    setReply("");
    setError(null);
  };
  const pick = async (file: File | undefined) => {
    if (picker.current) picker.current.value = "";
    if (!file) return;
    try {
      const image = await openImage(file);
      reset();
      setPicked({ image, size: storedSize(image), preview: URL.createObjectURL(file) });
    } catch (problem) {
      setError((problem as Error).message);
    }
  };
  const build = async () => {
    if (!picked) return;
    setBuilding(true);
    setError(null);
    try {
      const plan = planFromReading(parseReply(reply, picked.size), picked.size, roomHeight);
      setFound({ ...plan, image: await uploadImage(picked.image, picked.size, plan.turn) });
    } catch (problem) {
      setError((problem as Error).message);
    } finally {
      setBuilding(false);
    }
  };

  const problem = error && <p role="alert" className="text-sm text-ivory">{error}</p>;
  return (
    <section aria-label="Create from an image" className="mt-8 rounded-2xl border border-line p-6 text-sm text-stone">
      <input ref={picker} type="file" accept="image/png,image/jpeg,image/webp" aria-label="Floor plan image" className="sr-only" tabIndex={-1} onChange={(e) => void pick(e.target.files?.[0])} />
      {!picked && (
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="max-w-xl">
            <h2 className="font-display text-2xl text-ivory">Create from an image</h2>
            <p className="mt-1">Have ChatGPT, Claude or Gemini read a floor plan, and get it drawn and furnished here.</p>
            <div className="mt-3 empty:hidden">{problem}</div>
          </div>
          <button type="button" disabled={busy} onClick={() => picker.current?.click()} className="champagne gap-2 px-5 py-2.5">
            <Sparkles size={16} strokeWidth={2} aria-hidden />
            Choose an image
          </button>
        </div>
      )}

      {picked && !found && (
        <div className="grid gap-8 md:grid-cols-[16rem_1fr]">
          {/* eslint-disable-next-line @next/next/no-img-element -- a file on this computer */}
          <img src={picked.preview} alt="The floor plan you chose" className="max-h-80 w-full object-contain" />
          <ol className="flex flex-col gap-6">
            <li>
              <h2 className="text-base text-ivory">1. Ask an AI</h2>
              <p className="mt-1 mb-3">Copy this prompt. Paste it into an AI chat, attach the same image, and send.</p>
              <CopyButton text={readingPrompt(picked.size)} label="Copy prompt" className={button} />
              <details className="mt-3">
                <summary className="cursor-pointer">Show the prompt</summary>
                <textarea readOnly aria-label="Prompt" rows={8} value={readingPrompt(picked.size)} onFocus={(e) => e.target.select()} className="field resize-y font-mono text-xs!" />
              </details>
            </li>
            <li>
              <label htmlFor="plan-reply" className="text-base text-ivory">2. Paste its reply</label>
              <textarea id="plan-reply" rows={6} value={reply} onChange={(e) => setReply(e.target.value)} placeholder="{ … }" spellCheck={false} className="field resize-y font-mono text-xs!" />
            </li>
            {problem}
            <li className="flex list-none flex-wrap gap-2">
              <button type="button" disabled={building || !reply.trim()} onClick={() => void build()} className="champagne px-5 py-2.5">
                {building ? "Building…" : "Build the plan"}
              </button>
              <button type="button" onClick={() => picker.current?.click()} className={button}>Change image</button>
              <button type="button" onClick={reset} className={button}>Cancel</button>
            </li>
          </ol>
        </div>
      )}

      {found && (
        <div className="grid gap-6 md:grid-cols-2">
          <div className="grid h-96 grid-cols-2 gap-4">
            {/* eslint-disable-next-line @next/next/no-img-element -- private image, served only to the studio */}
            <img src={found.image} alt="The image you chose" className="size-full min-h-0 object-contain" />
            <PlanThumb plan={found.draft} />
          </div>
          <div>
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
              <button type="button" disabled={busy} onClick={() => setFound(null)} className={button}>Paste another reply</button>
              <button type="button" disabled={busy} onClick={reset} className={button}>Discard</button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
