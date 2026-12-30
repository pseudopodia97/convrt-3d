import { db } from "@/lib/db";
import { requireStudio } from "@/lib/studio/access";

export async function GET(_: Request, { params }: RouteContext<"/api/studio/plan-images/[id]">) {
  requireStudio();
  const image = await db.planImage.findUnique({ where: { id: (await params).id } });
  if (!image) return new Response("Not found", { status: 404 });
  return new Response(image.data, {
    headers: {
      "Content-Type": image.mime,
      "X-Content-Type-Options": "nosniff",
      // The name is a hash of the contents, so it can never go stale.
      "Cache-Control": "private, max-age=31536000, immutable",
    },
  });
}
