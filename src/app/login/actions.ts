"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { rateLimiter } from "@/lib/rateLimit";
import { FLAGSHIP_ORG } from "@/lib/seed/flagshipProject";
import { canSetUp, endSession, startSession } from "@/lib/studio/access";
import { checkPassword, credentialsSchema, hashPassword } from "@/lib/studio/password";

export type LoginState = { error: string; email: string } | null;

const WINDOW = 15 * 60_000;
const perAddress = rateLimiter("sign-in address", 20, WINDOW);
// Holds even if someone fakes their address. High, so a stranger can't easily lock the owner out.
const perEmail = rateLimiter("sign-in email", 100, WINDOW);

export async function signIn(_: LoginState, form: FormData): Promise<LoginState> {
  const email = String(form.get("email") ?? "").trim().toLowerCase().slice(0, 254);
  const password = String(form.get("password") ?? "").slice(0, 200);
  const address = (await headers()).get("x-forwarded-for")?.split(",")[0].trim() ?? "unknown";
  const wait = Math.max(...(await Promise.all([perAddress(address), perEmail(email)])));
  if (wait) return { email, error: `Too many attempts. Try again in ${Math.ceil(wait / 60)} minutes.` };
  const user = await db.user.findUnique({ where: { email } });
  if (!(await checkPassword(password, user?.passwordHash)) || !user) return { email, error: "That email and password don't match" };
  await startSession(user.id);
  redirect("/studio");
}

/** Creates the first account of a new installation. */
export async function setUp(_: LoginState, form: FormData): Promise<LoginState> {
  const parsed = credentialsSchema.safeParse({ email: form.get("email"), password: form.get("password") });
  if (!parsed.success) return { email: String(form.get("email") ?? ""), error: parsed.error.issues[0].message };
  const { email, password } = parsed.data;
  if (!(await canSetUp())) return { email, error: "An account exists already. Reload the page to sign in." };
  await db.organization.upsert({ where: { id: FLAGSHIP_ORG.id }, create: FLAGSHIP_ORG, update: {} });
  const user = await db.user.create({ data: { email, passwordHash: await hashPassword(password), organizationId: FLAGSHIP_ORG.id } });
  await startSession(user.id);
  redirect("/studio");
}

export async function signOut() {
  await endSession();
}
