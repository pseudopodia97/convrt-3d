"use client";

import { useTransition } from "react";
import { signOut } from "@/app/login/actions";

export function SignOut({ email }: { email: string }) {
  const [pending, start] = useTransition();
  return (
    <p className="flex min-w-0 items-center gap-4 text-sm text-stone">
      <span className="truncate">{email}</span>
      <button
        type="button"
        disabled={pending}
        // Reloading leads to the login page, and drops the studio pages that Next.js keeps in memory.
        onClick={() => start(() => signOut().finally(() => window.location.reload()))}
        className="shrink-0 text-ivory transition-colors hover:text-gold"
      >
        Sign out
      </button>
    </p>
  );
}
