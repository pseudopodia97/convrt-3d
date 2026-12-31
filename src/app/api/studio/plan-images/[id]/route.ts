import { db } from "@/lib/db";
import { currentUser } from "@/lib/studio/access";

export async function GET(_: Request, { params }: RouteContext<"/api/studio/plan-images/[id]">) {
  if (!(await currentUser())) return Response.json({ error: "You're signed out. Sign in again in another tab, then retry." }, { status: 401 });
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
