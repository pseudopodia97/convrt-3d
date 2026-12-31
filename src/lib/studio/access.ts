import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { cache } from "react";
import { db } from "@/lib/db";

const COOKIE = "studio_session";
const DAYS = 30;
const idOf = (token: string) => createHash("sha256").update(token).digest("hex");

/** Who is signed in, or null. Every studio read and write must go through this or `requireStudio`. */
export const currentUser = cache(async () => {
  await connection();
  const token = (await cookies()).get(COOKIE)?.value;
  if (!token) return null;
  const session = await db.session.findUnique({
    where: { id: idOf(token), expiresAt: { gt: new Date() } },
    select: { user: { select: { id: true, email: true, organizationId: true } } },
  });
  return session?.user ?? null;
});

/** For pages: sends anyone who isn't signed in to the login page. */
export async function requireStudio() {
  return (await currentUser()) ?? redirect("/login");
}

/** Only in a server action, where cookies can be set. */
export async function startSession(userId: string) {
  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + DAYS * 24 * 60 * 60_000);
  await db.session.deleteMany({ where: { expiresAt: { lt: new Date() } } });
  await db.session.create({ data: { id: idOf(token), userId, expiresAt } });
  (await cookies()).set(COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    expires: expiresAt,
  });
}

export async function endSession() {
  const jar = await cookies();
  const token = jar.get(COOKIE)?.value;
  if (token) await db.session.deleteMany({ where: { id: idOf(token) } });
  jar.delete(COOKIE);
}

/**
 * Whether the login page may create the first account. Never in production, where a stranger could
 * get there first: use `npm run studio:account` there.
 */
export const canSetUp = async () => process.env.NODE_ENV !== "production" && (await db.user.count()) === 0;
