import { after } from "next/server";
import { db } from "@/lib/db";
import { alertTeam } from "@/lib/email";
import { sendLead } from "@/lib/leadWebhook";
import { rateLimiter } from "@/lib/rateLimit";
import { leadSchema } from "@/lib/schema/lead";
import { repayment } from "@/lib/units/emi";

/** Generous, because many phones can share one address on a mobile network. */
const limit = rateLimiter("visit request", 10, 10 * 60_000);

/** Saves a visit request. Only the studio can read them, under Visit requests. */
export async function POST(request: Request) {
  const body: unknown = await request.json().catch(() => null);
  if (typeof body !== "object" || body === null) {
    return Response.json({ error: "Check the form and try again" }, { status: 400 });
  }
  const parsed = leadSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json({ error: parsed.error.issues[0].message }, { status: 400 });
  }
  // Set by the host. Behind a proxy that passes on what the visitor sends, it can be faked.
  const wait = await limit(request.headers.get("x-forwarded-for")?.split(",")[0].trim() ?? "unknown");
  if (wait > 0) {
    return Response.json(
      { error: "Too many requests from this connection. Try again in a few minutes." },
      { status: 429, headers: { "Retry-After": String(wait) } },
    );
  }
  const { slug, unitId, loan, ...details } = parsed.data;
  const project = await db.project.findUnique({ where: { slug, publishedAt: { not: null } }, select: { id: true, name: true, organizationId: true } });
  if (!project) return Response.json({ error: "This project is no longer listed" }, { status: 404 });
  const unit = unitId
    ? await db.unit.findFirst({ where: { projectId: project.id, unitId }, select: { floor: true, priceINR: true } })
    : null;
  if (unitId && !unit) return Response.json({ error: "This home is no longer listed" }, { status: 404 });
  const lead = await db.bookingLead.create({
    data: {
      ...details,
      projectId: project.id,
      unitId,
      floor: unit?.floor ?? 0,
      // Worked out from the listed price, not from anything the browser sends.
      ...(unit &&
        loan && {
          loanDownPct: loan.downPaymentPct,
          loanRatePct: loan.ratePct,
          loanYears: loan.years,
          loanEmiINR: repayment(unit.priceINR, loan).monthly,
        }),
    },
  });
  after(() => alertTeam(project.organizationId, project.name, `/studio/${project.id}/requests`));
  after(() => sendLead({ ...lead, project: { slug, name: project.name }, priceINR: unit?.priceINR ?? null }));
  return Response.json({ ok: true }, { status: 201 });
}
