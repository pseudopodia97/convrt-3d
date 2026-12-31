import { z } from "zod";
import type { UnitInstance } from "@/types/project";

const range = (name: string, min: number, max: number) =>
  z.number({ error: `Enter the ${name} as a number` }).min(min, `The ${name} must be ${min} or more`).max(max, `The ${name} must be ${max} or less`);

export const projectName = z.string().trim().min(2, "Enter a project name").max(80, "Use a shorter project name");
const city = z.string().trim().min(2, "Enter the city").max(80, "Use a shorter city name");
export const floorCount = range("number of floors", 1, 120).int("Use a whole number of floors");

/** What the Site and Tower form edits. */
export const settingsSchema = z.object({
  name: projectName,
  location: z.object({
    city,
    lat: range("latitude", -90, 90),
    lng: range("longitude", -180, 180),
    northAngleDeg: range("north direction", 0, 359),
  }),
  site: z.object({
    plotWidthM: range("plot width", 10, 500),
    plotDepthM: range("plot depth", 10, 500),
    towerFloors: floorCount,
    // Saving also checks it against the height of the rooms, with floorHeightFor.
    floorHeightM: range("floor height", 3.2, 6),
    facadeStyle: z.enum(["GLASS", "MODERN_CONCRETE", "TERRACE"]),
    // Villas only.
    villaStyle: z.enum(["MODERN_CANTILEVER", "TROPICAL_WOOD", "HERITAGE_TILE"]).optional(),
    hasPool: z.boolean().optional(),
    hasGarage: z.boolean().optional(),
    hasDecking: z.boolean().optional(),
    hasGarden: z.boolean().optional(),
    boundaryWallHeight: range("boundary wall height", 0, 4).optional(),
  }),
});
export type Settings = z.infer<typeof settingsSchema>;

export const newProjectSchema = z.object({
  name: projectName,
  city,
  archetype: z.enum(["HIGH_RISE_TOWER", "LUXURY_VILLA"]).default("HIGH_RISE_TOWER"),
  plotWidthM: range("plot width", 10, 500).optional(),
  plotDepthM: range("plot depth", 10, 500).optional(),
  /** Ignored for a villa, whose floors are its levels. */
  towerFloors: floorCount.default(1),
  /** OWN starts without floor plans or homes. */
  plans: z.enum(["OWN", "DEMO"]),
});
export type NewProject = z.input<typeof newProjectSchema>;

/** A villa's levels from the ground up, and its price and availability. */
export const villaSchema = z.object({
  levels: z
    .array(z.object({ name: z.string().trim().min(1, "Name every level").max(40, "Use shorter level names"), templateId: z.string().min(1) }))
    .min(1, "Add at least one level")
    .max(5, "A villa can have up to 5 levels"),
  priceINR: range("price", 1, 2_000_000_000).int("Use a whole number of rupees"),
  status: z.enum(["AVAILABLE", "HOLD", "SOLD"]),
});
export type VillaDraft = z.infer<typeof villaSchema>;

/**
 * Homes after a change in the number of floors. Lost floors take their homes with them.
 * New floors repeat the highest floor that has homes, all available.
 */
export function resizeUnits(units: UnitInstance[], from: number, to: number): UnitInstance[] {
  if (to <= from) return units.filter((u) => u.floor <= to);
  const top = Math.max(...units.map((u) => u.floor));
  const model = units.filter((u) => u.floor === top);
  const added = Array.from({ length: to - from }, (_, i) => from + i + 1).flatMap((floor) =>
    model.map((u): UnitInstance => ({
      ...u,
      floor,
      unitId: u.unitId.startsWith(String(top)) ? `${floor}${u.unitId.slice(String(top).length)}` : `${floor}-${u.unitId}`,
      status: "AVAILABLE",
    })),
  );
  return [...units, ...added];
}

/** A web address made from a name, such as "skyline-residences-2" when that is the first one free. */
export function freeSlug(name: string, taken: Iterable<string>) {
  const base =
    name
      .normalize("NFKD")
      .replace(/\p{M}/gu, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "") || "project";
  const used = new Set(taken);
  let slug = base;
  for (let n = 2; used.has(slug); n++) slug = `${base}-${n}`;
  return slug;
}
