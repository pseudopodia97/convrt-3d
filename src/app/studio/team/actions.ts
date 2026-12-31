"use server";

import { randomBytes } from "node:crypto";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/lib/db";
import { sendEmail } from "@/lib/email";
import { siteOrigin } from "@/lib/siteOrigin";
import { currentUser } from "@/lib/studio/access";
import { credentialsSchema, hashPassword } from "@/lib/studio/password";
import { newPasswordLink } from "@/lib/studio/passwordLink";

const SIGNED_OUT = { error: "You're signed out. Sign in again in another tab, then retry." };
const GONE = { error: "This person is no longer in your team. Reload the page." };
const HOURS = 72;
type LinkResult = { error: string } | { email: string; link: string; emailed: boolean };

async function linkFor(user: { id: string; email: string }, subject: string): Promise<LinkResult> {
  const path = await newPasswordLink(user.id, HOURS);
  const emailed = await sendEmail([user.email], subject, (origin) => `Open this link within 3 days to choose your password for the studio:\n\n${origin}${path}`);
  return { email: user.email, link: `${await siteOrigin()}${path}`, emailed };
}

/** Adds someone to the signed-in user's organization. They choose their own password from the link. */
export async function addTeammate(input: string): Promise<LinkResult> {
  const user = await currentUser();
  if (!user) return SIGNED_OUT;
  const parsed = credentialsSchema.shape.email.safeParse(input);
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const email = parsed.data;
  if (await db.user.findUnique({ where: { email }, select: { id: true } })) return { error: "There is already an account with this email" };
  // Nobody knows this password, so only the link opens the account.
  const passwordHash = await hashPassword(randomBytes(32).toString("base64url"));
  const added = await db.user.create({ data: { email, passwordHash, organizationId: user.organizationId } });
  revalidatePath("/studio/team");
  return linkFor(added, "You've been added to the studio");
}

/** The old password keeps working until the link is used. */
export async function resetPassword(userId: string): Promise<LinkResult> {
  const user = await currentUser();
  if (!user) return SIGNED_OUT;
  const mate = await db.user.findUnique({ where: { id: z.string().parse(userId), organizationId: user.organizationId }, select: { id: true, email: true } });
  return mate ? linkFor(mate, "Choose a new studio password") : GONE;
}

/** Signs them out everywhere at once. Their projects belong to the organization, so they stay. */
export async function removeTeammate(userId: string): Promise<{ error: string } | undefined> {
  const user = await currentUser();
  if (!user) return SIGNED_OUT;
  const id = z.string().parse(userId);
  if (id === user.id) return { error: "You can't remove yourself. Ask a teammate to do it." };
  const { count } = await db.user.deleteMany({ where: { id, organizationId: user.organizationId } });
  revalidatePath("/studio/team");
  return count ? undefined : GONE;
}
