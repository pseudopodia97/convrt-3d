"use client";

import { useActionState } from "react";
import { choosePassword, forgotPassword } from "@/app/login/actions";

export function ForgotForm() {
  const [state, action, pending] = useActionState(forgotPassword, null);
  if (state && "sent" in state) return <p role="status" className="mt-4 text-sm text-stone">If there is an account with that email, a link is on its way. It works for an hour.</p>;
  return (
    <form action={action} className="mt-8 flex flex-col gap-4 text-sm text-stone">
      <label>
        Email
        <input name="email" type="email" required autoComplete="username" className="field" />
      </label>
      {state && <p role="alert" className="text-ivory">{state.error}</p>}
      <button type="submit" disabled={pending} className="champagne mt-2 justify-center px-5 py-2.5">{pending ? "One moment…" : "Email me a link"}</button>
    </form>
  );
}

export function ChoosePasswordForm({ token }: { token: string }) {
  const [state, action, pending] = useActionState(choosePassword, null);
  return (
    <form action={action} className="mt-8 flex flex-col gap-4 text-sm text-stone">
      <input type="hidden" name="token" value={token} />
      <label>
        New password
        <input name="password" type="password" required minLength={12} maxLength={200} autoComplete="new-password" aria-describedby="password-rule" className="field" />
      </label>
      <p id="password-rule" className="text-xs">At least 12 characters. A few random words work well.</p>
      {state && <p role="alert" className="text-ivory">{state.error}</p>}
      <button type="submit" disabled={pending} className="champagne mt-2 justify-center px-5 py-2.5">{pending ? "One moment…" : "Save and sign in"}</button>
    </form>
  );
}
