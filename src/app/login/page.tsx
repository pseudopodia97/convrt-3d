import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { LoginForm } from "@/components/studio/LoginForm";
import { canSetUp, currentUser } from "@/lib/studio/access";

export const metadata: Metadata = { title: "Sign in", robots: { index: false } };

export default function LoginPage() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-sm flex-col px-5 py-8 sm:py-12">
      <Link href="/" className="text-sm text-stone transition-colors hover:text-ivory">convrt-3d</Link>
      <div className="my-auto py-10">
        <Suspense fallback={<p role="status" className="text-stone">Loading…</p>}>
          <Login />
        </Suspense>
      </div>
    </main>
  );
}

async function Login() {
  await connection();
  if (await currentUser()) redirect("/studio");
  return <LoginForm isNew={await canSetUp()} />;
}
