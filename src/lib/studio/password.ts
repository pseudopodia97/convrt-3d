import { randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { z } from "zod";

export const credentialsSchema = z.object({
  email: z.string().trim().toLowerCase().pipe(z.email("Enter a valid email address")),
  password: z.string().min(12, "Use a password of at least 12 characters").max(200, "Use a shorter password"),
});

const COST = { N: 2 ** 16, r: 8, p: 2 };

const derive = (password: string, salt: Buffer, { N, r, p }: typeof COST) =>
  new Promise<Buffer>((resolve, reject) =>
    scrypt(password.normalize("NFKC"), salt, 32, { N, r, p, maxmem: 256 * N * r }, (error, key) => (error ? reject(error) : resolve(key))),
  );

/** The cost is stored with the hash, so it can be raised later without locking anyone out. */
export async function hashPassword(password: string) {
  const salt = randomBytes(16);
  const key = await derive(password, salt, COST);
  return ["scrypt", COST.N, COST.r, COST.p, salt.toString("base64"), key.toString("base64")].join("$");
}

// Checked when there is no such account, so the time taken doesn't give that away.
const NOBODY = ["scrypt", COST.N, COST.r, COST.p, Buffer.alloc(16).toString("base64"), Buffer.alloc(32).toString("base64")].join("$");

export async function checkPassword(password: string, stored: string | undefined) {
  const [, N, r, p, salt, key] = (stored ?? NOBODY).split("$");
  const wanted = Buffer.from(key, "base64");
  const actual = await derive(password, Buffer.from(salt, "base64"), { N: Number(N), r: Number(r), p: Number(p) });
  return timingSafeEqual(actual, wanted) && stored !== undefined;
}
