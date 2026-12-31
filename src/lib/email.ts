import "server-only";
import { db } from "./db";

/**
 * Email goes through Resend. All three settings are needed: links in emails use SITE_URL only,
 * because the address in a request can be faked to steal a password link.
 */
const settings = () => {
  const { RESEND_API_KEY: key, EMAIL_FROM: from, SITE_URL: site } = process.env;
  return key && from && site && URL.canParse(site) ? { key, from, origin: new URL(site).origin } : null;
};
export const canEmail = () => settings() !== null;

/** Sends a plain email if email is set up. Never throws, and says whether it was accepted. */
export async function sendEmail(to: string[], subject: string, text: (origin: string) => string) {
  const s = settings();
  if (!s || !to.length) return false;
  try {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${s.key}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from: s.from, to, subject, text: text(s.origin) }),
      redirect: "error",
      signal: AbortSignal.timeout(8000),
    });
    if (!response.ok) console.error(`Email not accepted: ${response.status}`);
    return response.ok;
  } catch (error) {
    console.error(`Email not sent: ${(error as Error).name}`);
    return false;
  }
}

/** Tells the team about a new visit request. The buyer's details stay in the studio. */
export async function alertTeam(organizationId: string, projectName: string, path: string) {
  if (!canEmail()) return;
  // shortcut: 50 is the most one email can go to, send in batches once a team is larger.
  const team = await db.user.findMany({ where: { organizationId }, select: { email: true }, take: 50 });
  await sendEmail(team.map((u) => u.email), `New visit request for ${projectName}`, (origin) => `Someone asked to visit ${projectName}. See who, and when:\n\n${origin}${path}`);
}
