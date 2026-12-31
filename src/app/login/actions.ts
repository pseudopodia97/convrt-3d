"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { rateLimiter } from "@/lib/rateLimit";
import { FLAGSHIP_ORG } from "@/lib/seed/flagshipProject";
import { canSetUp, endSession, startSession } from "@/lib/studio/access";
import { after } from "next/server";
import { canEmail, sendEmail } from "@/lib/email";
import { newPasswordLink, spendPasswordLink } from "@/lib/studio/passwordLink";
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

const forgotPerAddress = rateLimiter("forgot address", 10, WINDOW);
const forgotPerEmail = rateLimiter("forgot email", 3, 60 * 60_000);

/** Emails a link to choose a new password. Says the same whether or not there is such an account. */
export async function forgotPassword(_: { sent: true } | { error: string } | null, form: FormData): Promise<{ sent: true } | { error: string }> {
  if (!canEmail()) return { error: "Email isn't set up here. Ask a teammate for a password link." };
  const email = String(form.get("email") ?? "").trim().toLowerCase().slice(0, 254);
  const address = (await headers()).get("x-forwarded-for")?.split(",")[0].trim() ?? "unknown";
  if (await forgotPerAddress(address)) return { error: "Too many attempts. Try again in 15 minutes." };
  // After the reply, so the time it takes doesn't give away who has an account.
  after(async () => {
    if (await forgotPerEmail(email)) return;
    const user = await db.user.findUnique({ where: { email }, select: { id: true } });
    if (!user) return;
    const path = await newPasswordLink(user.id, 1);
    await sendEmail([email], "Choose a new studio password", (origin) => `Open this link within an hour to choose a new password:\n\n${origin}${path}\n\nIf you didn't ask for this, ignore this email. Your password stays the same.`);
  });
  return { sent: true };
}

/** Sets the password of whoever the link belongs to, and signs them in. */
export async function choosePassword(_: { error: string } | null, form: FormData): Promise<{ error: string }> {
  const parsed = credentialsSchema.shape.password.safeParse(form.get("password"));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const userId = await spendPasswordLink(String(form.get("token") ?? ""), await hashPassword(parsed.data));
  if (!userId) return { error: "This link has expired or was used already. Ask for a new one." };
  await startSession(userId);
  redirect("/studio");
}

export async function signOut() {
  await endSession();
}
