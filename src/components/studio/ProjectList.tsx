"use client";

import { Plus } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState, useTransition, type FormEvent, type RefObject } from "react";
import { embedCode } from "@/lib/studio/share";
import { createProject, deleteProject, duplicateProject } from "@/app/studio/actions";
import { CopyButton } from "./CopyButton";
import { Dialog } from "./Dialog";

interface ProjectRow {
  id: string;
  slug: string;
  name: string;
  city: string;
  floors: number;
  homes: number;
  villa: boolean;
  leads: number;
  /** Visit requests nobody has answered yet. */
  newLeads: number;
  isLive: boolean;
}

const FAILED = "That didn't work. Check that the server is running, then try again.";
const count = (n: number, one: string) => `${n} ${n === 1 ? one : `${one}s`}`;
const action = "rounded-full border border-line px-4 py-2 text-sm transition-colors hover:border-gold/60 disabled:opacity-50";

export function ProjectList({ projects, origin }: { projects: ProjectRow[]; origin: string }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [doomed, setDoomed] = useState<ProjectRow | null>(null);
  const creating = useRef<HTMLDialogElement>(null);
  const deleting = useRef<HTMLDialogElement>(null);

  const run = (work: () => Promise<{ error: string } | undefined>) =>
    start(async () => {
      const result = await work();
      setError(result?.error ?? null);
      if (!result) deleting.current?.close();
    });
  const attempt = (work: () => Promise<{ error: string } | undefined>) => run(() => work().catch(() => ({ error: FAILED })));

  return (
    <>
      <div className="mt-6 flex flex-wrap items-center justify-between gap-4">
        <h1 className="font-display text-4xl">Projects</h1>
        <button type="button" onClick={() => creating.current?.showModal()} className="champagne gap-2 px-5 py-2.5">
          <Plus size={16} strokeWidth={2} aria-hidden />
          New project
        </button>
      </div>
      {error && !doomed && <p role="alert" className="mt-4 text-sm">{error}</p>}
      {projects.length === 0 ? (
        <p className="mt-10 text-stone">No projects yet. Create one to start.</p>
      ) : (
        <ul className="mt-8 divide-y divide-line border-y border-line">
          {projects.map((p) => (
            <li key={p.id} className="flex flex-wrap items-center justify-between gap-x-6 gap-y-4 py-5">
              <div className="min-w-0">
                <h2 className="font-display text-2xl wrap-anywhere">{p.name}</h2>
                <p className="mt-1 text-sm text-stone">
                  {p.isLive ? "Published" : <span className="text-gold">Draft</span>}. {p.villa ? "Luxury villa" : "High-rise tower"} in {p.city}, {p.villa ? count(p.floors, "level") : `${count(p.floors, "floor")}, ${count(p.homes, "home")}`}
                </p>
                {p.newLeads > 0 && (
                  <Link href={`/studio/${p.id}/requests`} className="mt-1 inline-block text-sm text-gold underline-offset-4 hover:underline">
                    {count(p.newLeads, "new visit request")}
                  </Link>
                )}
              </div>
              <div className="flex flex-wrap gap-2">
                <Link href={`/studio/${p.id}`} aria-label={`Edit ${p.name}`} className={action}>Edit</Link>
                <Link href={`/p/${p.slug}`} aria-label={`Open the viewer for ${p.name}`} className={action}>Open viewer</Link>
                {p.isLive ? (
                  <CopyButton text={embedCode(origin, p.slug, p.name)} label="Copy embed code" describe={`Copy embed code for ${p.name}`} className={action} />
                ) : (
                  <Link href={`/studio/${p.id}/publish`} aria-label={`Publish ${p.name}`} className={action}>Publish</Link>
                )}
                <button
                  type="button"
                  disabled={pending}
                  aria-label={`Duplicate ${p.name}`}
                  onClick={() => attempt(() => duplicateProject(p.id))}
                  className={action}
                >
                  Duplicate
                </button>
                <button
                  type="button"
                  disabled={pending}
                  aria-label={`Delete ${p.name}`}
                  onClick={() => {
                    setError(null);
                    setDoomed(p);
                    deleting.current?.showModal();
                  }}
                  className={action}
                >
                  Delete
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}

      <NewProject dialog={creating} />
      <Dialog dialog={deleting} title={`Delete ${doomed?.name ?? "project"}?`} onClose={() => setDoomed(null)}>
        {doomed && (
          <p className="mt-3 text-sm text-stone">
            This permanently deletes its floor plans, {doomed.villa ? "its price" : count(doomed.homes, "home")} and{" "}
            {count(doomed.leads, "visit request")}. Its viewer link will stop working.
          </p>
        )}
        {error && <p role="alert" className="mt-4 text-sm">{error}</p>}
        <div className="mt-6 flex justify-end gap-2">
          <button type="button" onClick={() => deleting.current?.close()} className={action}>Cancel</button>
          <button
            type="button"
            disabled={pending || !doomed}
            onClick={() => doomed && attempt(() => deleteProject(doomed.id))}
            className="rounded-full bg-[#b4493a] px-4 py-2 text-sm font-semibold transition-[filter] hover:brightness-110 disabled:opacity-60"
          >
            {pending ? "Deleting…" : "Delete project"}
          </button>
        </div>
      </Dialog>
    </>
  );
}

function NewProject({ dialog }: { dialog: RefObject<HTMLDialogElement | null> }) {
  const router = useRouter();
  const form = useRef<HTMLFormElement>(null);
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [villa, setVilla] = useState(false);

  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    const plans = data.get("plans") === "DEMO" ? "DEMO" : "OWN";
    start(async () => {
      const result = await createProject({
        plans,
        name: String(data.get("name")),
        city: String(data.get("city")),
        archetype: villa ? "LUXURY_VILLA" : "HIGH_RISE_TOWER",
        plotWidthM: Number(data.get("plotWidthM")),
        plotDepthM: Number(data.get("plotDepthM")),
        ...(!villa && { towerFloors: Number(data.get("towerFloors")) }),
      }).catch(() => ({ error: FAILED }));
      if ("error" in result) return setError(result.error);
      router.push(plans === "OWN" ? `/studio/${result.id}/plans` : `/studio/${result.id}`);
      // Next.js keeps this page alive behind the editor, open dialogs included.
      dialog.current?.close();
    });
  };

  return (
    <Dialog
      dialog={dialog}
      title="New project"
      onClose={() => {
        setError(null);
        setVilla(false);
        form.current?.reset();
      }}
    >
      <form ref={form} onSubmit={submit} className="mt-5 flex flex-col gap-4 text-sm text-stone">
        <fieldset>
          <legend className="mb-2">What are you building?</legend>
          <div className="grid grid-cols-2 gap-2">
            {[false, true].map((v) => (
              <label key={String(v)} className="cursor-pointer rounded-xl border border-line p-3 transition-colors hover:text-ivory has-checked:border-gold has-checked:text-ivory has-focus-visible:outline-2 has-focus-visible:outline-gold">
                <input type="radio" name="archetype" checked={villa === v} onChange={() => setVilla(v)} className="sr-only" />
                {v ? "Standalone Luxury Villa / House" : "High-Rise Residential Tower"}
              </label>
            ))}
          </div>
        </fieldset>
        <label>
          Project name
          <input name="name" required minLength={2} maxLength={80} autoComplete="off" className="field" />
        </label>
        <label>
          City
          <input key={String(villa)} name="city" required minLength={2} maxLength={80} defaultValue={villa ? "Goa" : "Mumbai"} className="field" />
        </label>
        <div key={String(villa)} className="grid grid-cols-3 gap-3">
          <label>
            Plot width (m)
            <input name="plotWidthM" type="number" required min={10} max={500} step="any" defaultValue={villa ? 36 : 72} className="field" />
          </label>
          <label>
            Plot depth (m)
            <input name="plotDepthM" type="number" required min={10} max={500} step="any" defaultValue={villa ? 42 : 60} className="field" />
          </label>
          {!villa && (
            <label>
              Floors
              <input name="towerFloors" type="number" required min={1} max={120} defaultValue={20} className="field" />
            </label>
          )}
        </div>
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-2">Floor plans</legend>
          <label className="flex items-start gap-3">
            <input type="radio" name="plans" value="OWN" defaultChecked className="mt-1 accent-gold" />
            <span><span className="text-ivory">My own</span><br />Add them from an image or draw them, then {villa ? "choose one for each level" : "fill the tower"}.</span>
          </label>
          <label className="flex items-start gap-3">
            <input type="radio" name="plans" value="DEMO" className="mt-1 accent-gold" />
            <span><span className="text-ivory">Demo plans</span><br />{villa ? "A finished 4 BHK villa on three levels to look around." : "A finished tower of 3 and 4 BHK homes to look around."}</span>
          </label>
        </fieldset>
        {error && <p role="alert" className="text-ivory">{error}</p>}
        <div className="mt-2 flex justify-end gap-2">
          <button type="button" onClick={() => dialog.current?.close()} className={`${action} text-ivory`}>Cancel</button>
          <button type="submit" disabled={pending} className="champagne px-5 py-2">
            {pending ? "Creating…" : "Create project"}
          </button>
        </div>
      </form>
    </Dialog>
  );
}
