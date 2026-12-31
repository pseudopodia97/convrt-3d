import { z } from "zod";
import type {
  FloorPlanTemplate,
  FurnitureItem,
  Opening,
  ProjectConfig,
  ProjectLocation,
  ProjectSite,
  RoomDefinition,
  UnitInstance,
  VillaLevel,
  Wall,
} from "@/types/project";

const vec2 = z.tuple([z.number(), z.number()]);
const vec3 = z.tuple([z.number(), z.number(), z.number()]);
const id = z.string().min(1);
const positive = z.number().positive();

export const locationSchema = z.object({
  city: z.string().min(1),
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  northAngleDeg: z.number(),
}) satisfies z.ZodType<ProjectLocation>;

/** A model on this site or over https, so a project can't point the viewer at anything else. */
export const modelUrl = z
  .string()
  .refine(
    (url) => /^\/(?![/\\])/.test(url) || (URL.canParse(url) && new URL(url).protocol === "https:"),
    "Use an https link or a path on this site",
  );

export const siteSchema = z.object({
  plotWidthM: positive,
  plotDepthM: positive,
  towerFloors: z.number().int().min(1).max(120),
  floorHeightM: z.number().min(2.4).max(6),
  facadeStyle: z.enum(["GLASS", "MODERN_CONCRETE", "TERRACE"]),
  customExteriorGlbUrl: modelUrl.optional(),
  villaStyle: z.enum(["MODERN_CANTILEVER", "TROPICAL_WOOD", "HERITAGE_TILE"]).optional(),
  hasPool: z.boolean().optional(),
  hasGarage: z.boolean().optional(),
  hasDecking: z.boolean().optional(),
  hasGarden: z.boolean().optional(),
  boundaryWallHeight: z.number().min(0).max(4).optional(),
}) satisfies z.ZodType<ProjectSite>;

export const levelSchema = z.object({
  levelIndex: z.number().int().min(0).max(5),
  name: z.string().trim().min(1).max(40),
  elevationM: z.number().min(0).max(40),
  templateId: id,
  stair: z.object({ foot: vec2, head: vec2, width: z.number().min(0.7).max(3) }).optional(),
}) satisfies z.ZodType<VillaLevel>;

export const wallSchema = z.object({
  id,
  start: vec2,
  end: vec2,
  height: positive,
  thickness: positive,
  accents: z
    .array(
      z.object({
        side: z.enum(["LEFT", "RIGHT"]),
        from: z.number().min(0),
        to: positive,
        finish: z.enum(["OAK_SLATS", "PLASTER"]),
        art: z.boolean().optional(),
      }),
    )
    .optional(),
}) satisfies z.ZodType<Wall>;

export const openingSchema = z.object({
  id,
  wallId: id,
  type: z.enum(["DOOR", "WINDOW"]),
  offset: z.number().min(0),
  width: positive,
  height: positive,
  sillHeight: z.number().min(0),
}) satisfies z.ZodType<Opening>;

/** A small JPEG written into the page, so nothing else can be loaded through it. */
export const roomPicture = z.string().max(60_000).regex(/^data:image\/jpeg;base64,[A-Za-z0-9+/]+=*$/);

export const roomSchema = z.object({
  id,
  name: z.string().min(1),
  roomType: z.enum(["LIVING", "BEDROOM", "KITCHEN", "DINING", "BATHROOM", "BALCONY"]),
  polygon: z.array(vec2).min(3),
  floorMaterial: z.enum(["MARBLE", "OAK", "STONE", "TILE", "DECK"]),
  hotspotPosition: vec3,
  cameraPose: z.object({ position: vec3, target: vec3 }),
  entryWaypoint: vec3.optional(),
  thumbnailDataUrl: roomPicture.optional(),
  openAir: z.boolean().optional(),
}) satisfies z.ZodType<RoomDefinition>;

export const furnitureSchema = z.object({
  id,
  assetType: z.string().min(1),
  position: vec3,
  rotationY: z.number(),
  scale: positive,
}) satisfies z.ZodType<FurnitureItem>;

export const templateSchema = z.object({
  id,
  name: z.string().min(1),
  bhkLabel: z.string().min(1),
  areaSqFt: z.number().min(0),
  sourceImageUrl: z.string().optional(),
  scalePixelsPerMeter: positive,
  walls: z.array(wallSchema),
  openings: z.array(openingSchema),
  rooms: z.array(roomSchema),
  furniture: z.array(furnitureSchema),
  customInteriorGlbUrl: modelUrl.optional(),
}) satisfies z.ZodType<FloorPlanTemplate>;

export const unitSchema = z.object({
  unitId: id,
  floor: z.number().int().min(1),
  templateId: id,
  status: z.enum(["AVAILABLE", "HOLD", "SOLD"]),
  priceINR: z.number().int().positive(),
  facing: z.enum(["NORTH", "EAST", "SOUTH", "WEST"]),
}) satisfies z.ZodType<UnitInstance>;

export const projectSchema = z.object({
  id,
  organizationId: id,
  slug: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
  name: z.string().min(1),
  archetype: z.enum(["HIGH_RISE_TOWER", "LUXURY_VILLA"]),
  location: locationSchema,
  site: siteSchema,
  floorPlanTemplates: z.array(templateSchema),
  units: z.array(unitSchema),
  levels: z.array(levelSchema),
}) satisfies z.ZodType<ProjectConfig>;
