import "server-only";
import { headers } from "next/headers";

/** The address visitors use, for links to share. SITE_URL wins over the address in the browser. */
export async function siteOrigin() {
  const fixed = process.env.SITE_URL;
  if (fixed && URL.canParse(fixed)) return new URL(fixed).origin;
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000";
  return `${h.get("x-forwarded-proto") ?? "http"}://${host}`;
}
