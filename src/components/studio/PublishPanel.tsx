"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import { savePictures, setPublished } from "@/app/studio/actions";
import { TowerStage } from "@/components/three/tower/TowerStage";
import { VillaStage } from "@/components/three/villa/VillaStage";
import type { TowerProject } from "@/lib/geometry/towerLayout";
import { embedCode, embedScript, isLocal, viewerUrl } from "@/lib/studio/share";
import { useViewerStore } from "@/store/useViewerStore";
import { CopyButton } from "./CopyButton";
import { EditorHeader } from "./EditorChrome";
import { button, Section } from "./PlanInspector";

/** Longest wait for one plan's pictures. A flight in and eight rooms take about 15 seconds. */
const PATIENCE = 60_000;
const FAILED = { error: "That didn't work. Check that the server is running, then try again." };

interface PublishPanelProps {
  projectId: string;
  /** Without room pictures, so taking them doesn't rebuild the scene. */
  project: TowerProject;
  /** Stored room pictures, by plan and then by room. */
  pictures: Record<string, Record<string, string | undefined>>;
  /** The day it went live, or null for a draft. */
  liveSince: string | null;
  origin: string;
}

/** Waits for a state of the viewer, or gives up. */
function until(test: () => boolean, signal: AbortSignal) {
  return new Promise<boolean>((resolve) => {
    const deadline = performance.now() + PATIENCE;
    const check = () => {
      if (signal.aborted || performance.now() > deadline) return resolve(false);
      if (test()) return resolve(true);
      setTimeout(check, 100);
    };
    check();
  });
}

export function PublishPanel({ projectId, project: latest, pictures, liveSince, origin }: PublishPanelProps) {
  // Saving pictures reloads the page's data. The scene keeps its project unless something really changed.
  const [kept, setKept] = useState({ key: JSON.stringify(latest), project: latest });
  const key = JSON.stringify(latest);
  if (key !== kept.key) setKept({ key, project: latest });
  const { project } = kept;

  const villa = project.archetype === "LUXURY_VILLA";
  const plans = project.plans.filter((p) => (villa ? project.levels : project.units).some((u) => u.templateId === p.id));
  const missing = plans.some((p) => p.rooms.some((r) => !pictures[p.id]?.[r.id]));
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  /** The plan being photographed. */
  const [at, setAt] = useState<string | null>(null);
  const taken = useViewerStore((s) => Object.keys(s.roomImages).length);
  const job = useRef<AbortController | null>(null);
  useEffect(() => () => job.current?.abort(), []);

  const photograph = useCallback(async () => {
    const run = new AbortController();
    job.current = run;
    const store = useViewerStore.getState;
    setError(null);
    // The look visitors see first.
    store().setLightingPreset("GOLDEN_HOUR");
    store().setFinish("STONE");
    store().setShowFurniture(true);
    try {
      for (const plan of plans) {
        setAt(plan.id);
        if (villa) {
          const level = [...project.levels].sort((a, b) => a.levelIndex - b.levelIndex).findIndex((l) => l.templateId === plan.id) + 1;
          if (store().selectedUnitId) store().setLevel(level);
          else {
            store().setSelectedFloor(level);
            store().enterHome(project.units[0].unitId, "WALK");
          }
        } else {
          // A home half way up has the city in its windows.
          const homes = project.units.filter((u) => u.templateId === plan.id).sort((a, b) => a.floor - b.floor);
          store().enterHome(homes[Math.floor(homes.length / 2)].unitId, "WALK");
        }
        const done = await until(() => plan.rooms.every((r) => store().roomImages[r.id]), run.signal);
        if (run.signal.aborted) return;
        if (!done) {
          setError(`The pictures of ${plan.name} took too long. Keep this tab in front, then try again.`);
          break;
        }
        const result = await savePictures(plan.id, store().roomImages).catch(() => FAILED);
        if (run.signal.aborted) return;
        if (result) {
          setError(result.error);
          break;
        }
      }
    } finally {
      // Leaving the page takes the whole scene down, and it resets itself.
      if (!run.signal.aborted) store().leaveHome();
      setAt(null);
    }
  }, [plans, project, villa]);

  const publish = (on: boolean) => {
    if (!on && !window.confirm(`Take ${project.name} offline? Its link and every website showing it will stop working.`)) return;
    start(async () => {
      const result = await setPublished(projectId, on).catch(() => FAILED);
      setError(result?.error ?? null);
      if (!result && on && missing) void photograph();
    });
  };

  const link = viewerUrl(origin, project.slug);
  const code = embedCode(origin, project.slug, project.name);
  const script = embedScript(origin, project.slug, project.name);
  const current = plans.find((p) => p.id === at);
  return (
    <div className="flex h-full flex-col md:flex-row-reverse">
      <section aria-label="Live preview" className="relative h-[36dvh] shrink-0 md:h-full md:min-w-0 md:flex-1">
        {villa ? <VillaStage project={project} preview /> : <TowerStage project={project} preview />}
        {current && (
          <>
            {/* Turning the view now would hold up the pictures. */}
            <div className="absolute inset-0 cursor-progress" />
            <p role="status" className="glass absolute bottom-6 left-1/2 -translate-x-1/2 rounded-full px-5 py-2.5 text-sm whitespace-nowrap">
              Taking pictures of {current.name}, {Math.min(taken, current.rooms.length)} of {current.rooms.length} rooms
            </p>
          </>
        )}
      </section>
      <div className="flex min-h-0 flex-1 flex-col border-line text-sm text-stone max-md:border-t md:w-96 md:flex-none md:border-r">
        <EditorHeader projectId={projectId} villa={villa} tab="publish" dirty={false} />
        <div className="flex min-h-0 flex-1 flex-col gap-6 overflow-y-auto p-6">
          <section className="flex flex-col gap-4">
            <h1 className="font-display text-3xl text-ivory">{liveSince ? "Published" : "Not published"}</h1>
            <p>
              {liveSince
                ? `Live since ${liveSince}. Changes you save in the studio show straight away.`
                : "Only you can open this project. Publishing gives it a public link and lists it on the home page."}
            </p>
            {error && <p role="alert" className="text-ivory">{error}</p>}
            {liveSince ? (
              <button type="button" disabled={pending || at !== null} onClick={() => publish(false)} className={`${button} self-start`}>
                {pending ? "Working…" : "Take offline"}
              </button>
            ) : (
              <button type="button" disabled={pending || project.units.length === 0} onClick={() => publish(true)} className="champagne self-start px-5 py-2.5">
                {pending ? "Publishing…" : "Publish"}
              </button>
            )}
            {project.units.length === 0 && <p>{villa ? "Choose its levels under Levels and price first." : "Add homes under Inventory first."}</p>}
          </section>

          {liveSince && (
            <>
              <Section title="Link">
                <input readOnly aria-label="Public link" value={link} onFocus={(e) => e.target.select()} className="field mt-0! text-sm!" />
                <div className="flex gap-2">
                  <CopyButton text={link} label="Copy link" className={button} />
                  <Link href={`/p/${project.slug}`} target="_blank" className={button}>Open</Link>
                </div>
                {isLocal(origin) && <p className="text-xs text-gold">This address only works on your computer or network. It becomes a real link once the site is hosted online.</p>}
              </Section>
              <Section title="Show it on another website">
                <p>Paste this into a page where the viewer should appear. Change the height to suit.</p>
                <textarea readOnly aria-label="Embed code" rows={7} value={code} onFocus={(e) => e.target.select()} className="field mt-0! resize-none font-mono text-xs!" />
                <div className="flex gap-2">
                  <CopyButton text={code} label="Copy embed code" className={button} />
                  <Link href={`/embed/${project.slug}`} target="_blank" className={button}>Open</Link>
                </div>
                <p>If your website builder only takes scripts, use this instead.</p>
                <textarea readOnly aria-label="Embed script" rows={5} value={script} onFocus={(e) => e.target.select()} className="field mt-0! resize-none font-mono text-xs!" />
                <CopyButton text={script} label="Copy script" className={`${button} self-start`} />
              </Section>
            </>
          )}

          <Section title="Room pictures">
            <p>
              Visitors see these in the room list. The studio takes them for you by walking through one home of each plan.
              {missing && !at && " Some are missing or out of date."}
            </p>
            <button type="button" disabled={at !== null || pending || plans.length === 0} onClick={() => void photograph()} className={button}>
              {at ? "Taking pictures…" : missing ? "Take pictures" : "Take them again"}
            </button>
            {plans.map((p) => (
              <div key={p.id}>
                <h3 className="text-ivory">{p.name}</h3>
                <ul className="mt-2 grid grid-cols-3 gap-2">
                  {p.rooms.map((r) => (
                    <li key={r.id} className="text-xs">
                      <span
                        aria-hidden
                        className="block aspect-3/2 rounded-lg bg-ivory/8 bg-cover bg-center"
                        style={pictures[p.id]?.[r.id] ? { backgroundImage: `url(${pictures[p.id][r.id]})` } : undefined}
                      />
                      <span className="mt-1 block truncate">{r.name}</span>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </Section>
        </div>
      </div>
    </div>
  );
}
