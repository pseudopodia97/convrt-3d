import { autoFurnish } from "@/lib/studio/autoFurnish";
import { areaSqFt } from "@/lib/studio/plan";
import { pointInPolygon } from "@/lib/geometry/polygon";
import { roomViews } from "@/lib/studio/planGeometry";
import type { FloorMaterial, FloorPlanTemplate, FurnitureItem, Opening, OpeningType, ProjectConfig, RoomDefinition, RoomType, Vec2, VillaLevel, Wall } from "@/types/project";
import { FLAGSHIP_ORG } from "./flagshipProject";

const STOREY = 3.4;
const [OUTER, INNER] = [0.24, 0.12];

const rect = (x0: number, y0: number, x1: number, y1: number): Vec2[] => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];

type WallRow = [id: string, x0: number, y0: number, x1: number, y1: number, thickness: number];
type OpeningRow = [id: string, wallId: string, type: OpeningType, offset: number, width: number, height: number, sill: number];
type RoomRow = [id: string, name: string, type: RoomType, polygon: Vec2[], floor: FloorMaterial, openAir?: boolean, lookAt?: Vec2];
/** Furniture placed by hand: asset, x, y, degrees. A room with any indoors is left out of auto-furnish. */
type ItemRow = [asset: string, x: number, y: number, deg: number];

function level(id: string, name: string, height: number, wallRows: WallRow[], openingRows: OpeningRow[], roomRows: RoomRow[], placed: ItemRow[]): FloorPlanTemplate {
  const walls = wallRows.map(([key, x0, y0, x1, y1, thickness]): Wall => ({ id: `${id}-${key}`, start: [x0, y0], end: [x1, y1], height, thickness }));
  const openings = openingRows.map(([key, wall, type, offset, width, h, sillHeight]): Opening => ({ id: `${id}-${key}`, wallId: `${id}-${wall}`, type, offset, width, height: h, sillHeight }));
  const drawing = { walls, openings, rooms: [] as RoomDefinition[], furniture: [] as FurnitureItem[] };
  const rooms = roomRows.map(([key, title, roomType, polygon, floorMaterial, openAir, lookAt]): RoomDefinition => {
    const views = roomViews(drawing, { polygon, roomType });
    if (lookAt) views.cameraPose = { ...views.cameraPose, target: [lookAt[0], 1.3, lookAt[1]] };
    return { id: `${id}-${key}`, name: title, roomType, polygon, floorMaterial, ...views, ...(openAir && { openAir }) };
  });
  const indoor = rooms.filter((r) => r.roomType !== "BALCONY" && !placed.some(([, x, y]) => pointInPolygon([x, y], r.polygon))).map((r) => r.id);
  // Numbered here, so every computer seeds the same data.
  const furniture = [
    ...(indoor.length ? autoFurnish({ ...drawing, rooms }, indoor) : []),
    ...placed.map(([assetType, x, y, deg]) => ({ assetType, position: [x, 0, y] as FurnitureItem["position"], rotationY: (deg * Math.PI) / 180, scale: 1 })),
  ].map((f, i): FurnitureItem => ({ ...f, id: `${id}-f${i + 1}` }));
  return { id: `tpl-${id}`, name, bhkLabel: "4 BHK", areaSqFt: areaSqFt(rooms), scalePixelsPerMeter: 60, walls, openings, rooms, furniture };
}

/** Straight flight along the living room's east wall. Rooms on both levels stop at its edge. */
const stair = { foot: [11.35, 6.15] as Vec2, head: [11.35, 1.35] as Vec2, width: 1.1 };
const roundTheStair: Vec2[] = [[5, 0], [12, 0], [12, 1.35], [10.75, 1.35], [10.75, 6.15], [12, 6.15], [12, 11], [5, 11]];

const ground = level(
  "villa-g", "Ground Floor", 2.9,
  [
    ["n", 0, 0, 12, 0, OUTER], ["ne", 12, 4.4, 16, 4.4, OUTER], ["e", 16, 4.4, 16, 11, OUTER], ["s", 0, 11, 16, 11, OUTER], ["w", 0, 0, 0, 11, OUTER],
    ["mid", 12, 0, 12, 11, OUTER], ["kitchen", 5, 0, 5, 3.2, INNER], ["bath", 12, 6.6, 16, 6.6, INNER],
  ],
  [
    ["entry", "n", "DOOR", 7, 2, 2.4, 0], ["slot", "n", "WINDOW", 5.5, 0.9, 2.1, 0.3],
    ["pool", "s", "DOOR", 5.9, 5.2, 2.5, 0], ["dining", "s", "WINDOW", 0.8, 3.4, 2.3, 0.2], ["dining-w", "w", "WINDOW", 6.4, 2.6, 2.3, 0.2],
    ["sink", "w", "WINDOW", 1.2, 2, 1.1, 1.05], ["guest", "mid", "DOOR", 6.85, 0.9, 2.1, 0], ["guest-s", "s", "WINDOW", 12.8, 2.4, 2.1, 0.4],
    ["bath-door", "bath", "DOOR", 0.5, 0.8, 2.1, 0], ["bath-e", "e", "WINDOW", 0.7, 0.8, 0.8, 1.4],
  ],
  [
    ["living", "Living Room", "LIVING", roundTheStair, "STONE"],
    ["kitchen", "Kitchen", "KITCHEN", rect(0, 0, 5, 4.4), "STONE"],
    ["dining", "Dining", "DINING", rect(0, 4.4, 5, 11), "STONE"],
    ["guest", "Guest Bedroom", "BEDROOM", rect(12, 6.6, 16, 11), "OAK"],
    ["bath", "Guest Bath", "BATHROOM", rect(12, 4.4, 16, 6.6), "TILE"],
    ["verandah", "Verandah", "BALCONY", rect(5, 11, 12, 13.4), "DECK", true, [8.5, 18]],
    ["deck", "Pool Deck", "BALCONY", rect(0, 13.4, 16, 15.8), "DECK", true, [8, 20]],
    ["parking", "Parking", "BALCONY", [[6, -3], [17, -3], [17, 4.3], [12.1, 4.3], [12.1, 0], [6, 0]], "STONE", true, [14.5, 3]],
  ],
  [
    ["rug", 7.8, 7.4, 0], ["sofa", 6, 7.4, 90], ["coffee-table", 7.7, 7.4, 0], ["armchair", 7.8, 5.3, 0], ["media-console", 11.55, 9.3, 270], ["floor-lamp", 5.6, 9.3, 0], ["plant", 5.5, 10.5, 0],
    ["outdoor-chair", 6.4, 12.2, 90], ["outdoor-chair", 10.9, 12.2, 270], ["plant", 11.6, 11.5, 0],
    ["outdoor-chair", 1.6, 14.6, 0], ["outdoor-chair", 3.4, 14.6, 0], ["outdoor-chair", 13.4, 14.6, 0], ["plant", 0.5, 13.9, 0], ["plant", 15.5, 13.9, 0],
  ],
);

const first = level(
  "villa-f", "First Floor", 2.9,
  [
    ["n", 0, 0, 16, 0, OUTER], ["e", 16, 0, 16, 11, OUTER], ["s", 0, 11, 16, 11, OUTER], ["w", 0, 0, 0, 11, OUTER],
    ["master", 5, 0, 5, 11, INNER], ["master-bath", 0, 3.6, 5, 3.6, INNER], ["beds", 12, 0, 12, 11, INNER],
    ["bed3", 12, 4.4, 16, 4.4, INNER], ["bed2", 12, 6.6, 16, 6.6, INNER],
  ],
  [
    ["lounge-s", "s", "DOOR", 5.9, 5.2, 2.5, 0], ["lounge-n", "n", "WINDOW", 5.8, 3.4, 2.1, 0.4],
    ["master-door", "master", "DOOR", 4, 0.9, 2.1, 0], ["master-s", "s", "WINDOW", 0.8, 3.4, 2.1, 0.4], ["master-w", "w", "WINDOW", 6, 2.6, 2.1, 0.4],
    ["mbath-door", "master-bath", "DOOR", 3.7, 0.8, 2.1, 0], ["mbath-w", "w", "WINDOW", 1.4, 0.9, 0.8, 1.4],
    ["bed3-door", "beds", "DOOR", 0.25, 0.9, 2.1, 0], ["bed3-n", "n", "WINDOW", 13.3, 2, 1.7, 0.6], ["bed3-e", "e", "WINDOW", 1.4, 2, 1.7, 0.6],
    ["bed2-door", "beds", "DOOR", 6.85, 0.9, 2.1, 0], ["bed2-s", "s", "WINDOW", 12.8, 2.4, 2.1, 0.4],
    ["bath2-door", "bed2", "DOOR", 0.5, 0.8, 2.1, 0], ["bath2-e", "e", "WINDOW", 5.1, 0.8, 0.8, 1.4],
  ],
  [
    ["lounge", "Family Lounge", "LIVING", roundTheStair, "OAK"],
    ["master", "Master Bedroom", "BEDROOM", rect(0, 3.6, 5, 11), "OAK"],
    ["mbath", "Master Bath", "BATHROOM", rect(0, 0, 5, 3.6), "TILE"],
    ["bed2", "Garden Bedroom", "BEDROOM", rect(12, 6.6, 16, 11), "OAK"],
    ["bed3", "Studio Bedroom", "BEDROOM", rect(12, 0, 16, 4.4), "OAK"],
    ["bath2", "Family Bath", "BATHROOM", rect(12, 4.4, 16, 6.6), "TILE"],
    ["balcony", "Balcony", "BALCONY", rect(5, 11, 12, 13.4), "DECK", false, [8.5, 19]],
  ],
  [["outdoor-chair", 6.5, 12.2, 90], ["outdoor-chair", 10.7, 12.2, 270]],
);

const roof = level(
  "villa-r", "Roof Terrace", 1,
  [["n", 0, 0, 16, 0, OUTER], ["e", 16, 0, 16, 11, OUTER], ["s", 0, 11, 16, 11, OUTER], ["w", 0, 0, 0, 11, OUTER]],
  [],
  [["terrace", "Roof Terrace", "BALCONY", rect(0, 0, 16, 11), "DECK", true, [8, 20]]],
  [
    ["outdoor-chair", 3, 6, 90], ["outdoor-chair", 6, 6, 270], ["outdoor-chair", 10.4, 8.4, 0], ["outdoor-chair", 12.6, 8.4, 0],
    ["plant", 0.7, 0.7, 0], ["plant", 15.3, 0.7, 0], ["plant", 15.3, 10.3, 0], ["plant", 0.7, 10.3, 0],
  ],
);

const levels: VillaLevel[] = [ground, first, roof].map((plan, levelIndex) => ({
  levelIndex,
  name: plan.name,
  elevationM: levelIndex * STOREY,
  templateId: plan.id,
  ...(levelIndex === 0 && { stair }),
}));

export const serenityVilla: ProjectConfig = {
  id: "prj-serenity-villa",
  organizationId: FLAGSHIP_ORG.id,
  slug: "serenity-villa",
  name: "Serenity Villa",
  archetype: "LUXURY_VILLA",
  location: { city: "Goa", lat: 15.4909, lng: 73.8278, northAngleDeg: 0 },
  site: {
    plotWidthM: 36,
    plotDepthM: 42,
    towerFloors: levels.length,
    floorHeightM: STOREY,
    facadeStyle: "MODERN_CONCRETE",
    villaStyle: "MODERN_CANTILEVER",
    hasPool: true,
    hasGarage: true,
    hasDecking: true,
    hasGarden: true,
    boundaryWallHeight: 2.2,
  },
  floorPlanTemplates: [ground, first, roof],
  units: [{ unitId: "VILLA", floor: 1, templateId: ground.id, status: "AVAILABLE", priceINR: 185_000_000, facing: "SOUTH" }],
  levels,
};
