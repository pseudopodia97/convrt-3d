import { createProject } from "@/app/studio/actions";
import { listProjects } from "@/lib/projects";
import { locationSchema, siteSchema } from "@/lib/schema/project";
import { currentUser } from "@/lib/studio/access";
import type { NewProject } from "@/lib/studio/settings";

/** Published projects, as anyone can see them on the home page. */
export async function GET() {
  const projects = await listProjects({ publishedOnly: true });
  return Response.json({
    projects: projects.map((p) => ({
      slug: p.slug,
      name: p.name,
      archetype: p.archetype,
      city: locationSchema.parse(p.location).city,
      floors: siteSchema.parse(p.site).towerFloors,
      homes: p._count.units,
    })),
  });
}

/** Creates a draft project in the signed-in user's organization, as the studio's own form does. */
export async function POST(request: Request) {
  // Only JSON, which another website can't send with a visitor's cookie.
  if (!request.headers.get("content-type")?.startsWith("application/json")) return Response.json({ error: "Send JSON" }, { status: 415 });
  if (!(await currentUser())) return Response.json({ error: "Sign in to the studio first" }, { status: 401 });
  // Checked by createProject.
  const result = await createProject((await request.json().catch(() => null)) as NewProject);
  return Response.json(result, { status: "error" in result ? 400 : 201 });
}
