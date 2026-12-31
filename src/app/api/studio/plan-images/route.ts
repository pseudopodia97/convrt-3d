import { createHash } from "node:crypto";
import { db } from "@/lib/db";
import { currentUser } from "@/lib/studio/access";
import { imageType, MAX_IMAGE_BYTES } from "@/lib/studio/planImage";
import { IMAGE_PATH } from "@/lib/studio/plan";

/** Stores a floor plan drawing to trace over. The body is the image itself. */
export async function POST(request: Request) {
  if (!(await currentUser())) return Response.json({ error: "You're signed out. Sign in again in another tab, then retry." }, { status: 401 });
  // Other sites can't send this type without asking first, so they can't upload through a visitor.
  if (!request.headers.get("content-type")?.startsWith("image/")) {
    return Response.json({ error: "Send an image" }, { status: 415 });
  }
  const tooLarge = () => Response.json({ error: "This image is too large" }, { status: 413 });
  if (Number(request.headers.get("content-length")) > MAX_IMAGE_BYTES) return tooLarge();
  const data = new Uint8Array(await request.arrayBuffer());
  if (data.length > MAX_IMAGE_BYTES) return tooLarge();
  // Judged by what is in the file, not by what the browser calls it.
  const mime = imageType(data);
  if (!mime) return Response.json({ error: "Use a PNG, JPG or WebP image" }, { status: 415 });
  const id = createHash("sha256").update(data).digest("hex");
  await db.planImage.upsert({ where: { id }, create: { id, mime, data }, update: { createdAt: new Date() } });
  return Response.json({ url: IMAGE_PATH + id }, { status: 201 });
}
