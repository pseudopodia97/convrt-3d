"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import type { Prisma } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import { levelSchema, roomPicture, siteSchema, templateSchema, unitSchema } from "@/lib/schema/project";
import { flagshipProject } from "@/lib/seed/flagshipProject";
import { serenityVilla } from "@/lib/seed/serenityVilla";
import { currentUser } from "@/lib/studio/access";
import { inventorySchema, MAX_HOMES_PER_FLOOR, swapPlan } from "@/lib/studio/inventory";
import { areaSqFt, BLANK_PLAN, floorHeightFor, IMAGE_PATH, planSchema, unfinished, unfinishedLevel, withoutPictures, type PlanDraft } from "@/lib/studio/plan";
import { floorCount, freeSlug, newProjectSchema, resizeUnits, settingsSchema, villaSchema, type NewProject, type Settings, type VillaDraft } from "@/lib/studio/settings";
import type { UnitInstance, VillaLevel } from "@/types/project";

type Result = { error: string } | undefined;
type Tx = Prisma.TransactionClient;

const idSchema = z.string().min(1);
/** Returned rather than redirecting, so unsaved work stays on the page. */
const SIGNED_OUT = { error: "You're signed out. Sign in again in another tab, then retry." };
const GONE = { error: "This project no longer exists. Reload the page." };
const PLAN_GONE = { error: "This floor plan no longer exists. Go back to the list of plans." };
const MAX_PLANS = 30;
const json = (value: unknown) => value as Prisma.InputJsonValue;
const levelsSchema = levelSchema.array();
const drawn = templateSchema.pick({ walls: true, rooms: true });
const lookSchema = templateSchema.pick({ walls: true, openings: true, rooms: true, furniture: true });

/** Drops drawings that no plan uses. A day's grace keeps those just uploaded and not saved yet. */
async function pruneImages(tx: Tx) {
  const rows = await tx.floorPlanTemplate.findMany({ where: { sourceImageUrl: { not: null } }, select: { sourceImageUrl: true } });
  await tx.planImage.deleteMany({
    where: {
      id: { notIn: rows.map((r) => r.sourceImageUrl!.replace(IMAGE_PATH, "")) },
      createdAt: { lt: new Date(Date.now() - 24 * 60 * 60_000) },
    },
  });
}

async function slugFor(tx: Tx, name: string) {
  const rows = await tx.project.findMany({ select: { slug: true } });
  return freeSlug(name, rows.map((r) => r.slug));
}

/** The same levels, using copies of their plans. */
const withPlans = (levels: VillaLevel[], ids: Map<string, string>) => levels.map((l) => ({ ...l, templateId: ids.get(l.templateId) ?? l.templateId }));

/** Starts without floor plans, or with the demo's plans and prices. */
export async function createProject(input: NewProject): Promise<{ error: string } | { id: string }> {
  const user = await currentUser();
  if (!user) return SIGNED_OUT;
  const { organizationId } = user;
  const parsed = newProjectSchema.safeParse(input);
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const { name, city, archetype, plotWidthM, plotDepthM } = parsed.data;
  const villa = archetype === "LUXURY_VILLA";
  const demo = villa ? serenityVilla : flagshipProject;
  const { location, site } = demo;
  const towerFloors = villa ? site.towerFloors : parsed.data.towerFloors;
  const { floorPlanTemplates, units, levels } = parsed.data.plans === "DEMO" ? demo : { floorPlanTemplates: [], units: [], levels: [] };

  const id = await db.$transaction(async (tx) => {
    const project = await tx.project.create({
      data: {
        organizationId,
        slug: await slugFor(tx, name),
        name,
        location: json({ ...location, city, northAngleDeg: 0 }),
        archetype,
        site: json({ ...site, towerFloors, ...(plotWidthM && { plotWidthM }), ...(plotDepthM && { plotDepthM }) }),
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
    await tx.project.update({ where: { id: project.id }, data: { levels: json(withPlans(levels, ids)) } });
    return project.id;
  });
  revalidatePath("/", "layout");
  return { id };
}

/** Copies everything except visit requests. */
export async function duplicateProject(projectId: string): Promise<Result> {
  const user = await currentUser();
  if (!user) return SIGNED_OUT;
  const { organizationId } = user;
  const id = idSchema.parse(projectId);
  const copied = await db.$transaction(async (tx) => {
    const source = await tx.project.findUnique({ where: { id, organizationId }, include: { templates: true, units: true } });
    if (!source) return false;
    const name = `${source.name} copy`;
    const project = await tx.project.create({
      data: {
        organizationId: source.organizationId,
        slug: await slugFor(tx, name),
        name,
        location: json(source.location),
        site: json(source.site),
        archetype: source.archetype,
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
    await tx.project.update({ where: { id: project.id }, data: { levels: json(withPlans(levelsSchema.parse(source.levels), ids)) } });
    return true;
  });
  if (!copied) return GONE;
  revalidatePath("/", "layout");
}

/** Also deletes the project's floor plans, homes and visit requests. */
export async function deleteProject(projectId: string): Promise<Result> {
  const user = await currentUser();
  if (!user) return SIGNED_OUT;
  const { organizationId } = user;
  const id = idSchema.parse(projectId);
  await db.$transaction(async (tx) => {
    // Units go first: they hold a restricting reference to their floor plan.
    await tx.unit.deleteMany({ where: { project: { id, organizationId } } });
    await tx.project.deleteMany({ where: { id, organizationId } });
    await pruneImages(tx);
  });
  revalidatePath("/", "layout");
  return undefined;
}

/** Saves the Site and Tower form, adding or removing homes to match the number of floors. */
export async function saveSettings(projectId: string, input: Settings): Promise<Result> {
  const user = await currentUser();
  if (!user) return SIGNED_OUT;
  const { organizationId } = user;
  const id = idSchema.parse(projectId);
  const parsed = settingsSchema.safeParse(input);
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const { name, location, site } = parsed.data;

  const error = await db.$transaction(async (tx) => {
    const row = await tx.project.findUnique({ where: { id, organizationId }, include: { units: true, templates: { select: { walls: true, rooms: true } } } });
    if (!row) return GONE.error;
    const lowest = floorHeightFor(row.templates.map((t) => drawn.parse(t)));
    if (site.floorHeightM < lowest) return `The rooms in this project need a floor height of at least ${lowest} m`;
    const before = siteSchema.parse(row.site);
    if (row.archetype === "LUXURY_VILLA") {
      const { floorHeightM } = site;
      await tx.project.update({
        where: { id },
        data: {
          name,
          location: json(location),
          site: json({ ...before, ...site, towerFloors: before.towerFloors }),
          levels: json(levelsSchema.parse(row.levels).map((l) => ({ ...l, elevationM: l.levelIndex * floorHeightM }))),
        },
      });
      return null;
    }
    const units: UnitInstance[] = row.units.map((u) => unitSchema.parse(u));
    const added = resizeUnits(units, before.towerFloors, site.towerFloors).slice(units.length);
    await tx.unit.deleteMany({ where: { projectId: id, floor: { gt: site.towerFloors } } });
    if (added.length) await tx.unit.createMany({ data: added.map((u) => ({ ...u, projectId: id })) });
    await tx.project.update({
      where: { id },
      // Keeps settings this form doesn't show, such as a custom tower model.
      data: { name, location: json(location), site: json({ ...before, ...site }) },
    });
    return null;
  });
  if (error) return { error };
  revalidatePath("/", "layout");
}

/**
 * Replaces all of a project's homes, and sets the number of floors if given. Visit requests refer
 * to homes by number, so they stay valid.
 */
export async function saveInventory(projectId: string, input: UnitInstance[], floors?: number): Promise<Result> {
  const user = await currentUser();
  if (!user) return SIGNED_OUT;
  const { organizationId } = user;
  const id = idSchema.parse(projectId);
  const parsed = inventorySchema.safeParse(input);
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const units = parsed.data;
  const height = floorCount.optional().safeParse(floors);
  if (!height.success) return { error: height.error.issues[0].message };

  const error = await db.$transaction(async (tx) => {
    const row = await tx.project.findUnique({ where: { id, organizationId, archetype: "HIGH_RISE_TOWER" }, select: { site: true, templates: true } });
    if (!row) return GONE.error;
    const plans = new Set(row.templates.map((t) => t.id));
    const site = siteSchema.parse(row.site);
    const towerFloors = height.data ?? site.towerFloors;
    // Another tab may have changed the tower since this page loaded.
    if (units.some((u) => u.floor > towerFloors || !plans.has(u.templateId))) {
      return "The tower has changed since you opened this page. Reload it, then make your changes again.";
    }
    const used = new Set(units.map((u) => u.templateId));
    const blocked = row.templates.find((t) => used.has(t.id) && unfinished(drawn.parse(t)));
    if (blocked) return `${blocked.name} isn't finished, so homes can't use it yet`;
    const perFloor = new Map<number, number>();
    for (const u of units) perFloor.set(u.floor, (perFloor.get(u.floor) ?? 0) + 1);
    if (Math.max(...perFloor.values()) > MAX_HOMES_PER_FLOOR) return `A floor can have up to ${MAX_HOMES_PER_FLOOR} homes`;
    await tx.unit.deleteMany({ where: { projectId: id } });
    await tx.unit.createMany({ data: units.map((u) => ({ ...u, projectId: id })) });
    if (towerFloors !== site.towerFloors) await tx.project.update({ where: { id }, data: { site: json({ ...site, towerFloors }) } });
    return null;
  });
  if (error) return { error };
  revalidatePath("/", "layout");
}

/** Saves a villa's levels, price and availability. */
export async function saveVilla(projectId: string, input: VillaDraft): Promise<Result> {
  const user = await currentUser();
  if (!user) return SIGNED_OUT;
  const { organizationId } = user;
  const id = idSchema.parse(projectId);
  const parsed = villaSchema.safeParse(input);
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const { levels, priceINR, status } = parsed.data;

  const error = await db.$transaction(async (tx) => {
    const row = await tx.project.findUnique({ where: { id, organizationId, archetype: "LUXURY_VILLA" }, include: { templates: true, units: true } });
    if (!row) return GONE.error;
    for (const { name, templateId } of levels) {
      const plan = row.templates.find((t) => t.id === templateId);
      if (!plan) return `The floor plan of ${name} no longer exists. Choose another.`;
      if (unfinishedLevel(drawn.parse(plan))) return `${plan.name} isn't finished, so ${name} can't use it yet`;
    }
    const site = siteSchema.parse(row.site);
    const before = levelsSchema.parse(row.levels);
    const next = levels.map((l, levelIndex): VillaLevel => {
      // Stairs belong to a pair of plans, so they stay only while both do.
      const same = (i: number) => before[i] && before[i].templateId === levels[i]?.templateId;
      const { stair } = before[levelIndex] ?? {};
      return { ...l, levelIndex, elevationM: levelIndex * site.floorHeightM, ...(stair && same(levelIndex) && same(levelIndex + 1) && { stair }) };
    });
    await tx.project.update({ where: { id }, data: { levels: json(next), site: json({ ...site, towerFloors: next.length }) } });
    const home = { templateId: levels[0].templateId, priceINR, status, floor: 1 };
    const [unit] = row.units;
    if (unit) await tx.unit.update({ where: { id: unit.id }, data: home });
    else await tx.unit.create({ data: { ...home, projectId: id, unitId: "VILLA", facing: "SOUTH" } });
    return null;
  });
  if (error) return { error };
  revalidatePath("/", "layout");
}

/** Adds a floor plan: blank, a copy, or one read from an image. */
export async function createPlan(projectId: string, start?: { copyOf: string } | { draft: PlanDraft }): Promise<{ error: string } | { id: string }> {
  const user = await currentUser();
  if (!user) return SIGNED_OUT;
  const { organizationId } = user;
  const id = idSchema.parse(projectId);
  const from = start && "copyOf" in start ? idSchema.parse(start.copyOf) : undefined;
  const drawn = start && "draft" in start ? planSchema.safeParse(start.draft) : null;
  if (drawn && !drawn.success) return { error: drawn.error.issues[0].message };
  const fresh = drawn?.data ?? BLANK_PLAN;
  const result = await db.$transaction(async (tx) => {
    const project = await tx.project.findUnique({ where: { id, organizationId }, include: { templates: true } });
    if (!project) return GONE;
    if (project.templates.length >= MAX_PLANS) return { error: `A project can have up to ${MAX_PLANS} floor plans` };
    const source = project.templates.find((t) => t.id === from);
    if (from && !source) return PLAN_GONE;
    const plan = source ? { ...source, id: undefined, name: `${source.name} copy`.slice(0, 60) } : { ...fresh, areaSqFt: areaSqFt(fresh.rooms) };
    return tx.floorPlanTemplate.create({
      data: {
        ...plan,
        projectId: id,
        sortOrder: Math.max(-1, ...project.templates.map((t) => t.sortOrder)) + 1,
        walls: json(plan.walls),
        openings: json(plan.openings),
        rooms: json(plan.rooms),
        furniture: json(plan.furniture),
      },
      select: { id: true },
    });
  });
  if ("id" in result) revalidatePath("/", "layout");
  return result;
}

/** Saves a drawn floor plan. Homes that use it change with it. */
export async function savePlan(planId: string, input: PlanDraft): Promise<Result> {
  const user = await currentUser();
  if (!user) return SIGNED_OUT;
  const { organizationId } = user;
  const id = idSchema.parse(planId);
  const parsed = planSchema.safeParse(input);
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const { walls, openings, furniture, sourceImageUrl = null, ...plan } = parsed.data;

  const error = await db.$transaction(async (tx) => {
    const row = await tx.floorPlanTemplate.findUnique({
      where: { id, project: { organizationId } },
      select: { walls: true, openings: true, rooms: true, furniture: true, project: { select: { site: true, levels: true } }, _count: { select: { units: true } } },
    });
    if (!row) return PLAN_GONE.error;
    const isLevel = levelsSchema.parse(row.project.levels).some((l) => l.templateId === id);
    const missing = (isLevel ? unfinishedLevel : unfinished)(parsed.data);
    if (missing && (isLevel || row._count.units)) return `Homes use this plan, so it must stay complete. ${missing}.`;
    const { floorHeightM } = siteSchema.parse(row.project.site);
    const lowest = floorHeightFor([parsed.data]);
    if (floorHeightM < lowest) {
      return `Rooms this high need floors of at least ${lowest} m, and this tower's are ${floorHeightM} m. Change that under Site and tower first.`;
    }
    // Room pictures last only as long as the rooms look the same.
    const before = lookSchema.parse(row);
    const look = (p: typeof before) => JSON.stringify(lookSchema.parse({ ...p, rooms: withoutPictures(p.rooms) }));
    const unchanged = look(before) === look(parsed.data);
    const rooms = withoutPictures(parsed.data.rooms).map((r, i) => (unchanged ? { ...r, thumbnailDataUrl: before.rooms[i].thumbnailDataUrl } : r));
    await tx.floorPlanTemplate.update({
      where: { id },
      data: { ...plan, sourceImageUrl, areaSqFt: areaSqFt(rooms), walls: json(walls), openings: json(openings), rooms: json(rooms), furniture: json(furniture) },
    });
    await pruneImages(tx);
    return null;
  });
  if (error) return { error };
  revalidatePath("/", "layout");
}

/** Homes that use the plan get `replacementId` instead. */
export async function deletePlan(planId: string, replacementId?: string): Promise<Result> {
  const user = await currentUser();
  if (!user) return SIGNED_OUT;
  const { organizationId } = user;
  const id = idSchema.parse(planId);
  const nextId = idSchema.optional().parse(replacementId);
  const error = await db.$transaction(async (tx) => {
    const plan = await tx.floorPlanTemplate.findUnique({ where: { id, project: { organizationId } }, select: { projectId: true, project: { select: { levels: true } } } });
    if (!plan) return null;
    if (levelsSchema.parse(plan.project.levels).some((l) => l.templateId === id)) return "A level of the villa uses this plan. Give that level another plan under Levels and price first.";
    const { projectId } = plan;
    const units = (await tx.unit.findMany({ where: { projectId } })).map((u) => unitSchema.parse(u));
    if (units.some((u) => u.templateId === id)) {
      const plans = await tx.floorPlanTemplate.findMany({ where: { projectId } });
      const next = plans.find((t) => t.id === nextId && t.id !== id);
      if (!next) return "Homes use this plan. Choose another plan for them first.";
      if (unfinished(drawn.parse(next))) return `${next.name} isn't finished, so homes can't use it yet`;
      await tx.unit.deleteMany({ where: { projectId } });
      await tx.unit.createMany({ data: swapPlan(units, plans, id, next.id).map((u) => ({ ...u, projectId })) });
    }
    await tx.floorPlanTemplate.deleteMany({ where: { id } });
    await pruneImages(tx);
    return null;
  });
  if (error) return { error };
  revalidatePath("/", "layout");
}

/** Puts a project online, or takes it off again. Later edits to a published project show at once. */
export async function setPublished(projectId: string, publish: boolean): Promise<Result> {
  const user = await currentUser();
  if (!user) return SIGNED_OUT;
  const { organizationId } = user;
  const id = idSchema.parse(projectId);
  const on = z.boolean().parse(publish);
  const error = await db.$transaction(async (tx) => {
    const row = await tx.project.findUnique({ where: { id, organizationId }, select: { _count: { select: { units: true } } } });
    if (!row) return GONE.error;
    if (on && !row._count.units) return "Add homes under Inventory before publishing";
    await tx.project.update({ where: { id }, data: { publishedAt: on ? new Date() : null } });
    return null;
  });
  if (error) return { error };
  revalidatePath("/", "layout");
}

/** Keeps a picture of each room of a plan, by room id. */
export async function savePictures(planId: string, input: Record<string, string>): Promise<Result> {
  const user = await currentUser();
  if (!user) return SIGNED_OUT;
  const { organizationId } = user;
  const id = idSchema.parse(planId);
  const pictures = z.record(z.string(), roomPicture).safeParse(input);
  if (!pictures.success) return { error: "The room pictures couldn't be saved" };
  const saved = await db.$transaction(async (tx) => {
    const row = await tx.floorPlanTemplate.findUnique({ where: { id, project: { organizationId } }, select: { walls: true, rooms: true } });
    if (!row) return false;
    const rooms = drawn.parse(row).rooms.map((r) => ({ ...r, thumbnailDataUrl: pictures.data[r.id] ?? r.thumbnailDataUrl }));
    await tx.floorPlanTemplate.update({ where: { id }, data: { rooms: json(rooms) } });
    return true;
  });
  if (!saved) return PLAN_GONE;
  revalidatePath("/", "layout");
}

/** Marks a visit request as answered, or as new again. */
export async function setContacted(requestId: string, contacted: boolean): Promise<Result> {
  const user = await currentUser();
  if (!user) return SIGNED_OUT;
  const id = idSchema.parse(requestId);
  const contactedAt = z.boolean().parse(contacted) ? new Date() : null;
  const { count } = await db.bookingLead.updateMany({ where: { id, project: { organizationId: user.organizationId } }, data: { contactedAt } });
  if (!count) return { error: "This request no longer exists. Reload the page." };
  revalidatePath("/", "layout");
}

export async function deleteRequest(requestId: string): Promise<Result> {
  const user = await currentUser();
  if (!user) return SIGNED_OUT;
  await db.bookingLead.deleteMany({ where: { id: idSchema.parse(requestId), project: { organizationId: user.organizationId } } });
  revalidatePath("/", "layout");
}
