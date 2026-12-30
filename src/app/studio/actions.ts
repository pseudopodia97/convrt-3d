"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import type { Prisma } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import { siteSchema, unitSchema } from "@/lib/schema/project";
import { FLAGSHIP_ORG, flagshipProject } from "@/lib/seed/flagshipProject";
import { requireStudio } from "@/lib/studio/access";
import { inventorySchema, MAX_HOMES_PER_FLOOR } from "@/lib/studio/inventory";
import { freeSlug, newProjectSchema, resizeUnits, settingsSchema, type NewProject, type Settings } from "@/lib/studio/settings";
import type { UnitInstance } from "@/types/project";

type Result = { error: string } | undefined;
type Tx = Prisma.TransactionClient;

const idSchema = z.string().min(1);
const GONE = { error: "This project no longer exists. Reload the page." };
const json = (value: unknown) => value as Prisma.InputJsonValue;

async function slugFor(tx: Tx, name: string) {
  const rows = await tx.project.findMany({ select: { slug: true } });
  return freeSlug(name, rows.map((r) => r.slug));
}

/** Starts from the demo's floor plans and prices, so a new project has a tower to look at. */
export async function createProject(input: NewProject): Promise<{ error: string } | { id: string }> {
  requireStudio();
  const parsed = newProjectSchema.safeParse(input);
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const { name, city, towerFloors } = parsed.data;
  const { location, site, floorPlanTemplates, units } = flagshipProject;

  const id = await db.$transaction(async (tx) => {
    await tx.organization.upsert({ where: { id: FLAGSHIP_ORG.id }, create: FLAGSHIP_ORG, update: {} });
    const project = await tx.project.create({
      data: {
        organizationId: FLAGSHIP_ORG.id,
        slug: await slugFor(tx, name),
        name,
        location: json({ ...location, city, northAngleDeg: 0 }),
        site: json({ ...site, towerFloors }),
      },
    });
    const ids = new Map<string, string>();
    for (const [sortOrder, { id: oldId, walls, openings, rooms, furniture, ...plan }] of floorPlanTemplates.entries()) {
      const row = await tx.floorPlanTemplate.create({
        data: {
          ...plan,
          projectId: project.id,
          sortOrder,
          walls: json(walls),
          openings: json(openings),
          rooms: json(rooms),
          furniture: json(furniture),
        },
      });
      ids.set(oldId, row.id);
    }
    await tx.unit.createMany({
      data: resizeUnits(units, site.towerFloors, towerFloors).map((u) => ({
        ...u,
        status: "AVAILABLE" as const,
        templateId: ids.get(u.templateId)!,
        projectId: project.id,
      })),
    });
    return project.id;
  });
  revalidatePath("/", "layout");
  return { id };
}

/** Copies everything except visit requests. */
export async function duplicateProject(projectId: string): Promise<Result> {
  requireStudio();
  const id = idSchema.parse(projectId);
  const copied = await db.$transaction(async (tx) => {
    const source = await tx.project.findUnique({ where: { id }, include: { templates: true, units: true } });
    if (!source) return false;
    const name = `${source.name} copy`;
    const project = await tx.project.create({
      data: {
        organizationId: source.organizationId,
        slug: await slugFor(tx, name),
        name,
        location: json(source.location),
        site: json(source.site),
      },
    });
    const ids = new Map<string, string>();
    for (const { id: oldId, walls, openings, rooms, furniture, ...plan } of source.templates) {
      const row = await tx.floorPlanTemplate.create({
        data: {
          ...plan,
          projectId: project.id,
          walls: json(walls),
          openings: json(openings),
          rooms: json(rooms),
          furniture: json(furniture),
        },
      });
      ids.set(oldId, row.id);
    }
    await tx.unit.createMany({
      data: source.units.map(({ unitId, floor, templateId, status, priceINR, facing }) => ({
        unitId, floor, status, priceINR, facing, templateId: ids.get(templateId)!, projectId: project.id,
      })),
    });
    return true;
  });
  if (!copied) return GONE;
  revalidatePath("/", "layout");
}

/** Also deletes the project's floor plans, homes and visit requests. */
export async function deleteProject(projectId: string): Promise<Result> {
  requireStudio();
  const id = idSchema.parse(projectId);
  await db.$transaction([
    // Units go first: they hold a restricting reference to their floor plan.
    db.unit.deleteMany({ where: { projectId: id } }),
    db.project.deleteMany({ where: { id } }),
  ]);
  revalidatePath("/", "layout");
  return undefined;
}

/** Saves the Site and Tower form, adding or removing homes to match the number of floors. */
export async function saveSettings(projectId: string, input: Settings): Promise<Result> {
  requireStudio();
  const id = idSchema.parse(projectId);
  const parsed = settingsSchema.safeParse(input);
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const { name, location, site } = parsed.data;

  const saved = await db.$transaction(async (tx) => {
    const row = await tx.project.findUnique({ where: { id }, include: { units: true } });
    if (!row) return false;
    const before = siteSchema.parse(row.site);
    const units: UnitInstance[] = row.units.map((u) => unitSchema.parse(u));
    const added = resizeUnits(units, before.towerFloors, site.towerFloors).slice(units.length);
    await tx.unit.deleteMany({ where: { projectId: id, floor: { gt: site.towerFloors } } });
    if (added.length) await tx.unit.createMany({ data: added.map((u) => ({ ...u, projectId: id })) });
    await tx.project.update({
      where: { id },
      // Keeps settings this form doesn't show, such as a custom tower model.
      data: { name, location: json(location), site: json({ ...before, ...site }) },
    });
    return true;
  });
  if (!saved) return GONE;
  revalidatePath("/", "layout");
}

/** Replaces all of a project's homes. Visit requests refer to homes by number, so they stay valid. */
export async function saveInventory(projectId: string, input: UnitInstance[]): Promise<Result> {
  requireStudio();
  const id = idSchema.parse(projectId);
  const parsed = inventorySchema.safeParse(input);
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const units = parsed.data;

  const error = await db.$transaction(async (tx) => {
    const row = await tx.project.findUnique({ where: { id }, select: { site: true, templates: { select: { id: true } } } });
    if (!row) return GONE.error;
    const plans = new Set(row.templates.map((t) => t.id));
    const { towerFloors } = siteSchema.parse(row.site);
    // Another tab may have changed the tower since this page loaded.
    if (units.some((u) => u.floor > towerFloors || !plans.has(u.templateId))) {
      return "The tower has changed since you opened this page. Reload it, then make your changes again.";
    }
    const perFloor = new Map<number, number>();
    for (const u of units) perFloor.set(u.floor, (perFloor.get(u.floor) ?? 0) + 1);
    if (Math.max(...perFloor.values()) > MAX_HOMES_PER_FLOOR) return `A floor can have up to ${MAX_HOMES_PER_FLOOR} homes`;
    await tx.unit.deleteMany({ where: { projectId: id } });
    await tx.unit.createMany({ data: units.map((u) => ({ ...u, projectId: id })) });
    return null;
  });
  if (error) return { error };
  revalidatePath("/", "layout");
}
