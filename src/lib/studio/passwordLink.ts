import { createHash, randomBytes } from "node:crypto";
import { db } from "@/lib/db";

const idOf = (token: string) => createHash("sha256").update(token).digest("hex");

/** The path of a one-time link to choose a password. Replaces any earlier link of that person. */
export async function newPasswordLink(userId: string, hours: number, client = db) {
  const token = randomBytes(32).toString("base64url");
  await client.$transaction([
    client.passwordLink.deleteMany({ where: { OR: [{ userId }, { expiresAt: { lt: new Date() } }] } }),
    client.passwordLink.create({ data: { id: idOf(token), userId, expiresAt: new Date(Date.now() + hours * 60 * 60_000) } }),
  ]);
  return `/login/password?token=${token}`;
}

/** Sets the password and signs out every device. Returns whose it was, or null if the link is no good. */
export async function spendPasswordLink(token: string, passwordHash: string, client = db) {
  return client.$transaction(async (tx) => {
    const link = await tx.passwordLink.findUnique({ where: { id: idOf(token), expiresAt: { gt: new Date() } } });
    // Deleting decides the winner when a link is used twice at once.
    if (!link || !(await tx.passwordLink.deleteMany({ where: { id: link.id } })).count) return null;
    await tx.user.update({ where: { id: link.userId }, data: { passwordHash } });
    await tx.session.deleteMany({ where: { userId: link.userId } });
    return link.userId;
  });
}
