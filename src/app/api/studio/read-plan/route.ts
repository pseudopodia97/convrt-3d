import { z } from "zod";
import { db } from "@/lib/db";
import { requireStudio } from "@/lib/studio/access";
import { IMAGE_PATH } from "@/lib/studio/plan";
import { ReadingError, readPlan } from "@/lib/studio/readPlan";

const bodySchema = z.object({ image: z.string().regex(/^\/api\/studio\/plan-images\/[0-9a-f]{64}$/) });

/** Has AI read an uploaded floor plan. Each call costs money, so it is only for the studio. */
export async function POST(request: Request) {
  requireStudio();
  // Other sites can't send this type without asking first, so they can't run up costs through a visitor.
  if (request.headers.get("content-type") !== "application/json") return Response.json({ error: "Send JSON" }, { status: 415 });
  const body = bodySchema.safeParse(await request.json().catch(() => null));
  if (!body.success) return Response.json({ error: "Upload an image first" }, { status: 400 });
  const image = await db.planImage.findUnique({ where: { id: body.data.image.slice(IMAGE_PATH.length) } });
  if (!image) return Response.json({ error: "Upload the image again" }, { status: 404 });
  try {
    return Response.json(await readPlan(image, request.signal));
  } catch (error) {
    if (error instanceof ReadingError) return Response.json({ error: error.message }, { status: 502 });
    throw error;
  }
}
