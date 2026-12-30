import { db } from "@/lib/db";
import { leadSchema } from "@/lib/schema/lead";

/** Saves a visit request. There is deliberately no way to read leads back until login exists. */
export async function POST(request: Request) {
  const body: unknown = await request.json().catch(() => null);
  if (typeof body !== "object" || body === null) {
    return Response.json({ error: "Check the form and try again" }, { status: 400 });
  }
  const parsed = leadSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json({ error: parsed.error.issues[0].message }, { status: 400 });
  }
  const { slug, unitId, ...details } = parsed.data;
  const project = await db.project.findUnique({ where: { slug }, select: { id: true } });
  if (!project) return Response.json({ error: "This project is no longer listed" }, { status: 404 });
  const unit = unitId
    ? await db.unit.findFirst({ where: { projectId: project.id, unitId }, select: { floor: true } })
    : null;
  if (unitId && !unit) return Response.json({ error: "This home is no longer listed" }, { status: 404 });
  await db.bookingLead.create({
    data: { ...details, projectId: project.id, unitId, floor: unit?.floor ?? 0 },
  });
  return Response.json({ ok: true }, { status: 201 });
}
