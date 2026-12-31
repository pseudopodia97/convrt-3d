import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { ForgotForm } from "@/components/studio/PasswordForms";
import { canEmail } from "@/lib/email";

export const metadata: Metadata = { title: "Forgot password", robots: { index: false } };

export default function ForgotPage() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-sm flex-col px-5 py-8 sm:py-12">
      <Link href="/login" className="text-sm text-stone transition-colors hover:text-ivory">Back to sign in</Link>
      <div className="my-auto py-10">
        <h1 className="font-display text-4xl">Forgot your password?</h1>
        <Suspense fallback={<p role="status" className="mt-4 text-stone">Loading…</p>}>
          <Forgot />
        </Suspense>
      </div>
    </main>
  );
}

async function Forgot() {
  await connection();
  if (canEmail()) return <ForgotForm />;
  return <p className="mt-4 text-sm text-stone">Ask a teammate to open Team in the studio and send you a new password link. If you are the only one, whoever runs this site can set a new password for you.</p>;
}
