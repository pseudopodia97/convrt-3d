"use client";

import { useActionState } from "react";
import Link from "next/link";
import { setUp, signIn } from "@/app/login/actions";

/** Signs in, or creates the first account of a new installation. */
export function LoginForm({ isNew }: { isNew: boolean }) {
  const [state, action, pending] = useActionState(isNew ? setUp : signIn, null);
  return (
    <>
      <h1 className="font-display text-4xl">{isNew ? "Create your account" : "Sign in"}</h1>
      <p className="mt-2 text-sm text-stone">
        {isNew ? "This is the first account, so it owns the studio and all its projects." : "To edit your projects in the studio."}
      </p>
      <form action={action} className="mt-8 flex flex-col gap-4 text-sm text-stone">
        <label>
          Email
          {/* React clears the form after each attempt, so the email is put back. */}
          <input key={state?.email} name="email" type="email" required autoComplete="username" defaultValue={state?.email} className="field" />
        </label>
        <label>
          Password
          <input
            name="password"
            type="password"
            required
            minLength={isNew ? 12 : undefined}
            maxLength={200}
            autoComplete={isNew ? "new-password" : "current-password"}
            aria-describedby={isNew ? "password-rule" : undefined}
            className="field"
          />
        </label>
        {isNew && <p id="password-rule" className="text-xs">At least 12 characters. A few random words work well.</p>}
        {state && <p role="alert" className="text-ivory">{state.error}</p>}
        <button type="submit" disabled={pending} className="champagne mt-2 justify-center px-5 py-2.5">
          {pending ? "One moment…" : isNew ? "Create account" : "Sign in"}
        </button>
        {!isNew && <Link href="/login/forgot" className="self-start text-stone transition-colors hover:text-ivory">Forgot your password?</Link>}
      </form>
    </>
  );
}
