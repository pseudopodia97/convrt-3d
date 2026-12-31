/**
 * Creates a studio account, or sets a new password for one:
 *   npm run studio:account -- someone@example.com
 * It asks for the password, so the password never lands in the shell history.
 */
import { createInterface } from "node:readline";
import { Writable } from "node:stream";
import { db } from "@/lib/db";
import { FLAGSHIP_ORG } from "@/lib/seed/flagshipProject";
import { credentialsSchema, hashPassword } from "@/lib/studio/password";

function askPassword() {
  process.stdout.write("Password (at least 12 characters, not shown): ");
  const silent = new Writable({ write: (_chunk, _encoding, done) => done() });
  const lines = createInterface({ input: process.stdin, output: silent, terminal: process.stdin.isTTY });
  return new Promise<string>((resolve) => {
    lines.once("line", (line) => {
      resolve(line);
      lines.close();
      process.stdout.write("\n");
    });
    lines.once("close", () => resolve(""));
  });
}

async function main() {
  const parsed = credentialsSchema.safeParse({ email: process.argv[2] ?? "", password: await askPassword() });
  if (!parsed.success) throw new Error(parsed.error.issues[0].message);
  const { email, password } = parsed.data;
  const passwordHash = await hashPassword(password);
  const known = await db.user.findUnique({ where: { email } });
  if (known) {
    // A new password signs out every device.
    await db.$transaction([
      db.user.update({ where: { email }, data: { passwordHash } }),
      db.session.deleteMany({ where: { userId: known.id } }),
    ]);
  } else {
    await db.organization.upsert({ where: { id: FLAGSHIP_ORG.id }, create: FLAGSHIP_ORG, update: {} });
    await db.user.create({ data: { email, passwordHash, organizationId: FLAGSHIP_ORG.id } });
  }
  console.log(known ? `New password set for ${email}` : `Account created for ${email}`);
}

main()
  .catch((error: Error) => {
    console.error(error.message);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
