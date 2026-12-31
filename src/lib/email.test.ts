import { afterEach, expect, test, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { canEmail, sendEmail } from "./email";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

test("sends only when everything is set, with links to SITE_URL", async () => {
  const post = vi.fn<typeof fetch>(async () => new Response("{}"));
  vi.stubGlobal("fetch", post);
  vi.stubEnv("RESEND_API_KEY", "key");
  vi.stubEnv("EMAIL_FROM", "studio@test.example");
  vi.stubEnv("SITE_URL", "");
  expect(canEmail()).toBe(false);
  expect(await sendEmail(["a@test.example"], "Hi", (o) => o)).toBe(false);
  expect(post).not.toHaveBeenCalled();
  vi.stubEnv("SITE_URL", "https://homes.example/");
  expect(await sendEmail(["a@test.example"], "Hi", (o) => `${o}/x`)).toBe(true);
  expect(JSON.parse(String(post.mock.calls[0][1]?.body))).toEqual({ from: "studio@test.example", to: ["a@test.example"], subject: "Hi", text: "https://homes.example/x" });
});

test("never throws", async () => {
  for (const [k, v] of [["RESEND_API_KEY", "key"], ["EMAIL_FROM", "a@b.example"], ["SITE_URL", "https://homes.example"]]) vi.stubEnv(k, v);
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.stubGlobal("fetch", async () => { throw new Error("offline"); });
  expect(await sendEmail(["a@test.example"], "Hi", (o) => o)).toBe(false);
});
