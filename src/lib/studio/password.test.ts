import { expect, test } from "vitest";
import { checkPassword, credentialsSchema, hashPassword } from "./password";

test("only the right password matches, and no two hashes are alike", async () => {
  const [one, two] = await Promise.all([hashPassword("correct horse battery"), hashPassword("correct horse battery")]);
  expect(one).not.toBe(two);
  expect(one).not.toContain("correct");
  expect(await checkPassword("correct horse battery", one)).toBe(true);
  expect(await checkPassword("correct horse batterz", one)).toBe(false);
  expect(await checkPassword("anything at all", undefined)).toBe(false);
});

test("emails are stored one way, and short passwords refused", () => {
  expect(credentialsSchema.parse({ email: " Me@Example.COM ", password: "x".repeat(12) }).email).toBe("me@example.com");
  expect(credentialsSchema.safeParse({ email: "me@example.com", password: "short" }).success).toBe(false);
  expect(credentialsSchema.safeParse({ email: "me", password: "x".repeat(12) }).success).toBe(false);
});
