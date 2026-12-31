import { polygonArea, SQFT_PER_SQM } from "@/lib/geometry/polygon";
import type {
  Facing,
  FloorPlanTemplate,
  FurnitureItem,
  Opening,
  ProjectConfig,
  RoomDefinition,
  UnitInstance,
  UnitStatus,
  Vec2,
  Wall,
  WallAccent,
} from "@/types/project";

const WALL_HEIGHT = 2.7;
const OUTER = 0.2;
const INNER = 0.12;
const EYE = 1.6;

const wall = (
  id: string,
  start: Vec2,
  end: Vec2,
  thickness = INNER,
  accents?: WallAccent[],
): Wall => ({
  id,
  start,
  end,
  height: WALL_HEIGHT,
  thickness,
  ...(accents && { accents }),
});

const slats = (side: WallAccent["side"], from: number, to: number, art = false): WallAccent => ({
  side,
  from,
  to,
  finish: "OAK_SLATS",
  ...(art && { art }),
});

const picture = (side: WallAccent["side"], from: number, to: number): WallAccent => ({
  side,
  from,
  to,
  finish: "PLASTER",
  art: true,
});

const door = (id: string, wallId: string, offset: number, width = 0.9, height = 2.1): Opening => ({
  id,
  wallId,
  type: "DOOR",
  offset,
  width,
  height,
  sillHeight: 0,
});

const windowOf = (
  id: string,
  wallId: string,
  offset: number,
  width: number,
  sillHeight = 0.6,
  height = 1.7,
): Opening => ({ id, wallId, type: "WINDOW", offset, width, height, sillHeight });

const rect = (x0: number, y0: number, x1: number, y1: number): Vec2[] => [
  [x0, y0],
  [x1, y0],
  [x1, y1],
  [x0, y1],
];

/** Compact furniture row: asset, plan x, plan y, degrees, optional height off the floor. */
type Placement = [assetType: string, x: number, y: number, deg: number, lift?: number];

const furnish = (prefix: string, rows: Placement[]): FurnitureItem[] =>
  rows.map(([assetType, x, y, deg, lift = 0], i) => ({
    id: `${prefix}-f${i + 1}`,
    assetType,
    position: [x, lift, y],
    rotationY: (deg * Math.PI) / 180,
    scale: 1,
  }));

const areaSqFt = (rooms: RoomDefinition[]) =>
  Math.round(rooms.reduce((sum, r) => sum + polygonArea(r.polygon), 0) * SQFT_PER_SQM);

function threeBhk(): FloorPlanTemplate {
  const rooms: RoomDefinition[] = [
    {
      id: "living",
      name: "Living Room",
      roomType: "LIVING",
      // L-shaped: the entry hall runs north to the front door.
      polygon: [[4.6, 0], [5.9, 0], [5.9, 4.4], [10, 4.4], [10, 11], [4.6, 11]],
      floorMaterial: "STONE",
      hotspotPosition: [7.4, 1.5, 7.8],
      cameraPose: { position: [5.3, EYE, 5.2], target: [8.4, 1.1, 9.4] },
      entryWaypoint: [5.25, EYE, 4.6],
    },
    {
      id: "kitchen-dining",
      name: "Kitchen & Dining",
      roomType: "KITCHEN",
      polygon: rect(5.9, 0, 14, 4.4),
      floorMaterial: "STONE",
      hotspotPosition: [9.6, 1.5, 2.2],
      cameraPose: { position: [6.6, EYE, 3.7], target: [11.4, 1, 1.5] },
      entryWaypoint: [7.6, EYE, 4.4],
    },
    {
      id: "primary-bedroom",
      name: "Primary Bedroom",
      roomType: "BEDROOM",
      polygon: rect(0, 6.2, 4.6, 11),
      floorMaterial: "OAK",
      hotspotPosition: [2.2, 1.5, 8.6],
      cameraPose: { position: [4, EYE, 6.9], target: [1, 0.9, 9.2] },
      entryWaypoint: [4.6, EYE, 6.95],
    },
    {
      id: "guest-bedroom",
      name: "Guest Bedroom",
      roomType: "BEDROOM",
      polygon: rect(0, 0, 4.6, 3.8),
      floorMaterial: "OAK",
      hotspotPosition: [2.2, 1.5, 1.9],
      cameraPose: { position: [4, EYE, 3.2], target: [1, 0.9, 1.4] },
      entryWaypoint: [4.6, EYE, 3.05],
    },
    {
      id: "bedroom-3",
      name: "Garden Bedroom",
      roomType: "BEDROOM",
      polygon: rect(10, 6.6, 14, 11),
      floorMaterial: "OAK",
      hotspotPosition: [12.2, 1.5, 8.8],
      cameraPose: { position: [10.6, EYE, 7.3], target: [13.2, 0.9, 9.4] },
      entryWaypoint: [10, EYE, 7.45],
    },
    {
      id: "bath",
      name: "Bath",
      roomType: "BATHROOM",
      polygon: rect(0, 3.8, 4.6, 6.2),
      floorMaterial: "TILE",
      hotspotPosition: [2.2, 1.5, 5],
      cameraPose: { position: [4, EYE, 5], target: [0.6, 0.9, 5] },
      entryWaypoint: [4.6, EYE, 5],
    },
    {
      id: "bath-2",
      name: "En-suite Bath",
      roomType: "BATHROOM",
      polygon: rect(10, 4.4, 14, 6.6),
      floorMaterial: "TILE",
      hotspotPosition: [12.2, 1.5, 5.5],
      cameraPose: { position: [12.9, EYE, 6.1], target: [10.6, 0.9, 5] },
      entryWaypoint: [12.95, EYE, 6.6],
    },
    {
      id: "balcony",
      name: "Balcony",
      roomType: "BALCONY",
      polygon: rect(4.6, 11, 10, 12.8),
      floorMaterial: "DECK",
      hotspotPosition: [7.3, 1.5, 11.9],
      cameraPose: { position: [7.3, EYE, 11.6], target: [7.3, 1.4, 16] },
      entryWaypoint: [7.3, EYE, 11],
    },
  ];

  return {
    id: "tpl-3bhk",
    name: "The Verona",
    bhkLabel: "3 BHK",
    areaSqFt: areaSqFt(rooms),
    scalePixelsPerMeter: 60,
    walls: [
      wall("n", [0, 0], [14, 0], OUTER, [picture("RIGHT", 10.4, 13.4)]),
      wall("e", [14, 0], [14, 11], OUTER, [slats("RIGHT", 0.12, 4.3)]),
      wall("s", [0, 11], [14, 11], OUTER),
      wall("w", [0, 0], [0, 11], OUTER, [slats("LEFT", 6.28, 10.88)]),
      wall("hall-w", [4.6, 0], [4.6, 11], INNER, [slats("LEFT", 7.7, 10.7, true)]),
      wall("guest-s", [0, 3.8], [4.6, 3.8]),
      wall("primary-n", [0, 6.2], [4.6, 6.2]),
      wall("hall-e", [5.9, 0], [5.9, 2.9]),
      wall("bed3-w", [10, 4.4], [10, 11]),
      wall("bath2-n", [10, 4.4], [14, 4.4]),
      wall("bath2-s", [10, 6.6], [14, 6.6]),
    ],
    openings: [
      door("d-entry", "n", 4.75, 1, 2.3),
      door("d-guest", "hall-w", 2.6),
      door("d-bath", "hall-w", 4.6, 0.8),
      door("d-primary", "hall-w", 6.5),
      door("d-bed3", "bed3-w", 2.6),
      door("d-bath2", "bath2-s", 2.55, 0.8),
      door("d-balcony", "s", 5.5, 3.6, 2.4),
      windowOf("w-guest", "w", 0.9, 2),
      windowOf("w-bath", "w", 4.6, 0.8, 1.4, 0.8),
      windowOf("w-primary", "s", 1, 2.6, 0.4, 2),
      windowOf("w-bed3", "s", 12, 1.8, 0.4, 2),
      windowOf("w-bath2", "e", 5.1, 0.8, 1.4, 0.8),
      windowOf("w-dining", "e", 1.2, 2, 0.6, 1.7),
    ],
    rooms,
    furniture: furnish("3", [
      ["sofa", 7.4, 9.4, 180],
      ["armchair", 5.45, 8.2, 90],
      ["coffee-table", 7.4, 7.9, 0],
      ["rug", 7.4, 8.2, 0],
      ["media-console", 7.4, 5, 0],
      ["plant", 9.5, 10.4, 0],
      ["floor-lamp", 5.2, 10.4, 0],
      ["kitchen-counter", 8, 0.45, 0],
      ["kitchen-island", 8, 2.3, 0],
      ["dining-rug", 11.9, 2.2, 0],
      ["dining-table", 11.9, 2.2, 0],
      ["dining-chair", 11.3, 1.3, 0],
      ["dining-chair", 12.5, 1.3, 0],
      ["dining-chair", 11.3, 3.1, 180],
      ["dining-chair", 12.5, 3.1, 180],
      ["pendant-light", 11.9, 2.2, 0, 1.75],
      ["bed-king", 1.3, 8.8, 90],
      ["nightstand", 0.4, 7.45, 90],
      ["nightstand", 0.4, 10.15, 90],
      ["wardrobe", 2, 6.6, 0],
      ["bed-queen", 1.26, 1.9, 90],
      ["nightstand", 0.4, 0.6, 90],
      ["wardrobe", 3.3, 0.45, 0],
      ["bed-queen", 12.74, 9, -90],
      ["nightstand", 13.6, 7.7, -90],
      ["wardrobe", 11, 10.55, 180],
      ["vanity", 2, 4.15, 0],
      ["toilet", 3.2, 5.8, 180],
      ["shower", 0.6, 5.5, 90],
      ["vanity", 11.6, 4.75, 0],
      ["toilet", 13.3, 4.85, 0],
      ["shower", 10.6, 6, 90],
      ["outdoor-chair", 5.7, 12, 0],
      ["outdoor-chair", 8.9, 12, 0],
      ["plant", 9.6, 12.4, 0],
    ]),
  };
}

function fourBhk(): FloorPlanTemplate {
  const rooms: RoomDefinition[] = [
    {
      id: "living",
      name: "Living Room",
      roomType: "LIVING",
      polygon: [[5, 0], [6.4, 0], [6.4, 5], [12, 5], [12, 12.5], [5, 12.5]],
      floorMaterial: "STONE",
      hotspotPosition: [8.6, 1.5, 8.8],
      cameraPose: { position: [5.8, EYE, 5.9], target: [9.6, 1.1, 10.6] },
      entryWaypoint: [5.7, EYE, 5.2],
    },
    {
      id: "kitchen-dining",
      name: "Kitchen & Dining",
      roomType: "KITCHEN",
      polygon: rect(6.4, 0, 12, 5),
      floorMaterial: "STONE",
      hotspotPosition: [9.2, 1.5, 2.4],
      cameraPose: { position: [7, EYE, 4.5], target: [10.2, 1, 1.4] },
      entryWaypoint: [8.2, EYE, 5],
    },
    {
      id: "primary-bedroom",
      name: "Primary Bedroom",
      roomType: "BEDROOM",
      polygon: rect(0, 6.6, 5, 12.5),
      floorMaterial: "OAK",
      hotspotPosition: [2.5, 1.5, 9.6],
      cameraPose: { position: [4.4, EYE, 7.4], target: [1, 0.9, 10.2] },
      entryWaypoint: [5, EYE, 7.45],
    },
    {
      id: "guest-bedroom",
      name: "Guest Bedroom",
      roomType: "BEDROOM",
      polygon: rect(0, 0, 5, 4),
      floorMaterial: "OAK",
      hotspotPosition: [2.5, 1.5, 2],
      cameraPose: { position: [4.4, EYE, 3.4], target: [1, 0.9, 1.5] },
      entryWaypoint: [5, EYE, 3.25],
    },
    {
      id: "bedroom-3",
      name: "Garden Bedroom",
      roomType: "BEDROOM",
      polygon: rect(12, 8.2, 17, 12.5),
      floorMaterial: "OAK",
      hotspotPosition: [14.6, 1.5, 10.4],
      cameraPose: { position: [12.6, EYE, 8.9], target: [16, 0.9, 11] },
      entryWaypoint: [12, EYE, 9.05],
    },
    {
      id: "bedroom-4",
      name: "Family Bedroom",
      roomType: "BEDROOM",
      polygon: rect(12, 0, 17, 6),
      floorMaterial: "OAK",
      hotspotPosition: [14.6, 1.5, 3],
      cameraPose: { position: [12.6, EYE, 5.4], target: [16, 0.9, 2] },
      entryWaypoint: [12, EYE, 5.45],
    },
    {
      id: "bath",
      name: "Bath",
      roomType: "BATHROOM",
      polygon: rect(0, 4, 5, 6.6),
      floorMaterial: "TILE",
      hotspotPosition: [2.5, 1.5, 5.3],
      cameraPose: { position: [4.4, EYE, 5.3], target: [0.6, 0.9, 5.3] },
      entryWaypoint: [5, EYE, 5.3],
    },
    {
      id: "bath-2",
      name: "Second Bath",
      roomType: "BATHROOM",
      polygon: rect(12, 6, 17, 8.2),
      floorMaterial: "TILE",
      hotspotPosition: [14.6, 1.5, 7.1],
      cameraPose: { position: [12.6, EYE, 7.1], target: [16.4, 0.9, 7.1] },
      entryWaypoint: [12, EYE, 7.1],
    },
    {
      id: "balcony",
      name: "Balcony",
      roomType: "BALCONY",
      polygon: rect(5, 12.5, 12, 14.5),
      floorMaterial: "DECK",
      hotspotPosition: [8.5, 1.5, 13.5],
      cameraPose: { position: [8.5, EYE, 13.1], target: [8.5, 1.4, 18] },
      entryWaypoint: [8.5, EYE, 12.5],
    },
  ];

  return {
    id: "tpl-4bhk",
    name: "The Carrara",
    bhkLabel: "4 BHK",
    areaSqFt: areaSqFt(rooms),
    scalePixelsPerMeter: 60,
    walls: [
      wall("n", [0, 0], [17, 0], OUTER),
      wall("e", [17, 0], [17, 12.5], OUTER),
      wall("s", [0, 12.5], [17, 12.5], OUTER),
      wall("w", [0, 0], [0, 12.5], OUTER, [slats("LEFT", 6.68, 12.38)]),
      wall("hall-w", [5, 0], [5, 12.5], INNER, [slats("LEFT", 8.4, 11, true)]),
      wall("guest-s", [0, 4], [5, 4]),
      wall("primary-n", [0, 6.6], [5, 6.6]),
      wall("hall-e", [6.4, 0], [6.4, 3.4]),
      wall("east-w", [12, 0], [12, 12.5], INNER, [slats("RIGHT", 0.12, 4.9, true)]),
      wall("bath2-n", [12, 6], [17, 6]),
      wall("bath2-s", [12, 8.2], [17, 8.2]),
    ],
    openings: [
      door("d-entry", "n", 5.2, 1, 2.3),
      door("d-guest", "hall-w", 2.8),
      door("d-bath", "hall-w", 4.9, 0.8),
      door("d-primary", "hall-w", 7),
      door("d-bed4", "east-w", 5.05, 0.8),
      door("d-bath2", "east-w", 6.7, 0.8),
      door("d-bed3", "east-w", 8.6),
      door("d-balcony", "s", 6.2, 4.6, 2.4),
      windowOf("w-guest", "w", 1, 2),
      windowOf("w-bath", "w", 4.9, 0.8, 1.4, 0.8),
      windowOf("w-primary", "s", 1.1, 2.8, 0.4, 2),
      windowOf("w-bed3", "s", 14.4, 2.3, 0.4, 2),
      windowOf("w-bath2", "e", 6.7, 0.8, 1.4, 0.8),
      windowOf("w-bed4", "e", 1.6, 2.6, 0.4, 2),
      windowOf("w-kitchen", "n", 8, 2.4, 1.1, 1.2),
    ],
    rooms,
    furniture: furnish("4", [
      ["sofa", 8.5, 10.6, 180],
      ["armchair", 10.4, 8.7, -90],
      ["armchair", 6.1, 8.8, 90],
      ["coffee-table", 8.5, 9, 0],
      ["rug", 8.5, 9.3, 0],
      ["plant", 11.4, 11.9, 0],
      ["floor-lamp", 5.6, 11.9, 0],
      ["kitchen-counter", 8.6, 0.45, 0],
      ["kitchen-island", 8.2, 2.2, 0],
      ["dining-rug", 10.6, 3.2, 90],
      ["dining-table", 10.6, 3.2, 90],
      ["dining-chair", 9.7, 2.6, 90],
      ["dining-chair", 9.7, 3.8, 90],
      ["dining-chair", 11.5, 2.6, -90],
      ["dining-chair", 11.5, 3.8, -90],
      ["pendant-light", 10.6, 3.2, 0, 1.75],
      ["bed-king", 1.3, 9.8, 90],
      ["nightstand", 0.4, 8.4, 90],
      ["nightstand", 0.4, 11.2, 90],
      ["wardrobe", 2, 7, 0],
      ["bed-queen", 1.26, 2, 90],
      ["nightstand", 0.4, 0.7, 90],
      ["wardrobe", 3.6, 0.45, 0],
      ["bed-queen", 15.74, 10.5, -90],
      ["nightstand", 16.6, 9.2, -90],
      ["wardrobe", 13.3, 12.05, 180],
      ["bed-queen", 15.74, 3, -90],
      ["nightstand", 16.6, 1.7, -90],
      ["wardrobe", 13.3, 0.45, 0],
      ["vanity", 2.2, 4.35, 0],
      ["toilet", 3.6, 6.2, 180],
      ["shower", 0.6, 5.9, 90],
      ["vanity", 14.2, 6.35, 0],
      ["toilet", 15.4, 7.8, 180],
      ["shower", 16.4, 7.5, -90],
      ["outdoor-chair", 6.4, 13.6, 0],
      ["outdoor-chair", 10.6, 13.6, 0],
      ["plant", 11.6, 14.1, 0],
    ]),
  };
}

const TOWER_FLOORS = 28;
const FACINGS: Facing[] = ["NORTH", "EAST", "SOUTH", "WEST"];
const FACING_PREMIUM: Record<Facing, number> = { NORTH: 1, EAST: 1.03, SOUTH: 1.01, WEST: 1.05 };

/** Fixed pattern, so every machine seeds identical inventory. */
function statusFor(floor: number, stack: number): UnitStatus {
  const n = (floor * 7 + stack * 5 + floor * stack) % 11;
  if (n < 4) return "SOLD";
  if (n < 6) return "HOLD";
  return "AVAILABLE";
}

function buildUnits(templates: FloorPlanTemplate[]): UnitInstance[] {
  const [three, four] = templates;
  return Array.from({ length: TOWER_FLOORS }, (_, i) => i + 1).flatMap((floor) =>
    FACINGS.map((facing, stack): UnitInstance => {
      // Stacks 01-02 are 3 BHK, 03-04 are 4 BHK.
      const template = stack < 2 ? three : four;
      const perSqFt = 21_500 + floor * 180;
      const price = template.areaSqFt * perSqFt * FACING_PREMIUM[facing];
      return {
        unitId: `${floor}${String(stack + 1).padStart(2, "0")}`,
        floor,
        templateId: template.id,
        status: statusFor(floor, stack),
        priceINR: Math.round(price / 10_000) * 10_000,
        facing,
      };
    }),
  );
}

const floorPlanTemplates = [threeBhk(), fourBhk()];

export const FLAGSHIP_ORG = { id: "org-default", slug: "default", name: "Default Organization" };

export const flagshipProject: ProjectConfig = {
  id: "prj-skyline-residences",
  organizationId: FLAGSHIP_ORG.id,
  slug: "skyline-residences",
  name: "Skyline Residences",
  archetype: "HIGH_RISE_TOWER",
  location: { city: "Mumbai", lat: 19.076, lng: 72.8777, northAngleDeg: 18 },
  site: {
    plotWidthM: 72,
    plotDepthM: 60,
    towerFloors: TOWER_FLOORS,
    floorHeightM: 3.3,
    facadeStyle: "GLASS",
  },
  floorPlanTemplates,
  units: buildUnits(floorPlanTemplates),
  levels: [],
};
