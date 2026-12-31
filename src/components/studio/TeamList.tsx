"use client";

import { useState, useTransition, type FormEvent } from "react";
import { addTeammate, removeTeammate, resetPassword } from "@/app/studio/team/actions";
import { CopyButton } from "./CopyButton";
import { button } from "./PlanInspector";

interface Person {
  id: string;
  email: string;
  since: string;
  isYou: boolean;
}
const FAILED = { error: "That didn't work. Check that the server is running, then try again." };

/** Everyone who can sign in to the studio. */
export function TeamList({ people }: { people: Person[] }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [made, setMade] = useState<{ email: string; link: string; emailed: boolean } | null>(null);

  const makeLink = (work: () => ReturnType<typeof addTeammate>, done?: () => void) =>
    start(async () => {
      const result = await work().catch(() => FAILED);
      if ("error" in result) return setError(result.error);
      setError(null);
      setMade(result);
      done?.();
    });
  const add = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = e.currentTarget;
    makeLink(() => addTeammate(String(new FormData(form).get("email"))), () => form.reset());
  };
  const remove = (p: Person) => {
    if (!window.confirm(`Remove ${p.email}? They are signed out at once. Their projects stay.`)) return;
    start(async () => {
      const result = await removeTeammate(p.id).catch(() => FAILED);
      setError(result?.error ?? null);
      if (!result && made?.email === p.email) setMade(null);
    });
  };

  return (
    <>
      <h1 className="mt-6 font-display text-4xl">Team</h1>
      <p className="mt-2 text-sm text-stone">Everyone here can edit all projects, read visit requests and manage the team.</p>
      <form onSubmit={add} className="mt-8 flex flex-wrap items-end gap-3 text-sm text-stone">
        <label className="min-w-0 flex-1 basis-60">
          Email of a new teammate
          <input name="email" type="email" required maxLength={254} autoComplete="off" className="field" />
        </label>
        <button type="submit" disabled={pending} className="champagne px-5 py-3">Add teammate</button>
      </form>
      {error && <p role="alert" className="mt-4 text-sm">{error}</p>}
      {made && (
        <section role="status" className="mt-6 rounded-2xl border border-gold/50 p-5 text-sm text-stone">
          <p>
            {made.emailed ? "We emailed this link to " : "Send this link to "}
            <span className="text-ivory wrap-anywhere">{made.email}</span>. It lets them choose a password, works once and lasts 3 days. You won&apos;t see it again.
          </p>
          <input readOnly aria-label="Password link" value={made.link} onFocus={(e) => e.target.select()} className="field text-sm!" />
          <CopyButton text={made.link} label="Copy link" className={`${button} mt-3`} />
        </section>
      )}
      <ul className="mt-8 divide-y divide-line border-y border-line">
        {people.map((p) => (
          <li key={p.id} className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 py-4 text-sm">
            <div className="min-w-0">
              <p className="wrap-anywhere">{p.email}{p.isYou && <span className="text-stone"> (you)</span>}</p>
              <p className="mt-1 text-stone">Added {p.since}</p>
            </div>
            <div className="flex gap-2">
              <button type="button" disabled={pending} aria-label={`New password link for ${p.email}`} onClick={() => makeLink(() => resetPassword(p.id))} className={button}>New password link</button>
              {!p.isYou && <button type="button" disabled={pending} aria-label={`Remove ${p.email}`} onClick={() => remove(p)} className={button}>Remove</button>}
            </div>
          </li>
        ))}
      </ul>
    </>
  );
}
