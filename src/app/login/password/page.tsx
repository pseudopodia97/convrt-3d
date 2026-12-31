import type { Metadata } from "next";
import { Suspense } from "react";
import { ChoosePasswordForm } from "@/components/studio/PasswordForms";

// The link is a secret, so it must not reach other sites.
export const metadata: Metadata = { title: "Choose a password", robots: { index: false }, referrer: "no-referrer" };

export default function PasswordPage({ searchParams }: PageProps<"/login/password">) {
  return (
    <main className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center px-5 py-8 sm:py-12">
      <h1 className="font-display text-4xl">Choose a password</h1>
      <Suspense fallback={<p role="status" className="mt-4 text-stone">Loading…</p>}>
        <Choose searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function Choose({ searchParams }: Pick<PageProps<"/login/password">, "searchParams">) {
  const { token } = await searchParams;
  return <ChoosePasswordForm token={typeof token === "string" ? token : ""} />;
}
