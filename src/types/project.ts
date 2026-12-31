/**
 * Shared domain types.
 *
 * Units: all plan geometry is in METERS. Plan [x, y] maps to world [x, 0, y]; Y is up.
 * `scalePixelsPerMeter` only relates the uploaded tracing image to those meters.
 */
export type Vec2 = [number, number];
export type Vec3 = [number, number, number];

/** A tower holds many homes on many floors; a villa is one home on a few stacked levels. */
export type Archetype = "HIGH_RISE_TOWER" | "LUXURY_VILLA";
export type VillaStyle = "MODERN_CANTILEVER" | "TROPICAL_WOOD" | "HERITAGE_TILE";
export type FacadeStyle = "GLASS" | "MODERN_CONCRETE" | "TERRACE";
export type OpeningType = "DOOR" | "WINDOW";
export type RoomType = "LIVING" | "BEDROOM" | "KITCHEN" | "DINING" | "BATHROOM" | "BALCONY";
export type FloorMaterial = "MARBLE" | "OAK" | "STONE" | "TILE" | "DECK";
export type UnitStatus = "AVAILABLE" | "HOLD" | "SOLD";
export type Facing = "NORTH" | "EAST" | "SOUTH" | "WEST";

export interface ProjectLocation {
  city: string;
  lat: number;
  lng: number;
  /** Clockwise angle in degrees from world -Z to true north, seen from above. */
  northAngleDeg: number;
}

export interface ProjectSite {
  plotWidthM: number;
  plotDepthM: number;
  towerFloors: number;
  floorHeightM: number;
  facadeStyle: FacadeStyle;
  customExteriorGlbUrl?: string;
  /** Villas only, from here on. A villa's `towerFloors` is its number of levels. */
  villaStyle?: VillaStyle;
  hasPool?: boolean;
  hasGarage?: boolean;
  hasDecking?: boolean;
  hasGarden?: boolean;
  /** Meters. 0 leaves the plot open. */
  boundaryWallHeight?: number;
}

/** One level of a villa. All levels share the same plan coordinates, so their walls line up. */
export interface VillaLevel {
  /** 0 is the ground floor. */
  levelIndex: number;
  name: string;
  elevationM: number;
  templateId: string;
  /** Centre line of the stairs up to the next level, in plan coordinates. Keep both levels' rooms clear of it. */
  stair?: { foot: Vec2; head: Vec2; width: number };
}

/** A feature finish on part of one wall face. */
export interface WallAccent {
  /** Face on the left or right when walking from the wall's start to its end, seen from above. */
  side: "LEFT" | "RIGHT";
  /** Distances from the wall's start. */
  from: number;
  to: number;
  /** PLASTER leaves the wall as it is, for hanging art on. */
  finish: "OAK_SLATS" | "PLASTER";
  /** Hangs a framed artwork in the middle. */
  art?: boolean;
}

export interface Wall {
  id: string;
  start: Vec2;
  end: Vec2;
  height: number;
  thickness: number;
  accents?: WallAccent[];
}

export interface Opening {
  id: string;
  wallId: string;
  type: OpeningType;
  /** Distance from the wall's start point to the opening's nearest edge. */
  offset: number;
  width: number;
  height: number;
  sillHeight: number;
}

export interface RoomDefinition {
  id: string;
  name: string;
  roomType: RoomType;
  polygon: Vec2[];
  floorMaterial: FloorMaterial;
  hotspotPosition: Vec3;
  cameraPose: { position: Vec3; target: Vec3 };
  entryWaypoint?: Vec3;
  thumbnailDataUrl?: string;
  /** An outdoor room with nothing round or over it, such as a pool deck or roof terrace. */
  openAir?: boolean;
}

/** Origin is the item's footprint centre at floor level. At rotationY 0 it faces world +Z. */
export interface FurnitureItem {
  id: string;
  assetType: string;
  position: Vec3;
  rotationY: number;
  scale: number;
}

export interface FloorPlanTemplate {
  id: string;
  name: string;
  bhkLabel: string;
  areaSqFt: number;
  sourceImageUrl?: string;
  scalePixelsPerMeter: number;
  walls: Wall[];
  openings: Opening[];
  rooms: RoomDefinition[];
  furniture: FurnitureItem[];
  customInteriorGlbUrl?: string;
}

export interface UnitInstance {
  unitId: string;
  floor: number;
  templateId: string;
  status: UnitStatus;
  priceINR: number;
  facing: Facing;
}

export interface ProjectConfig {
  id: string;
  organizationId: string;
  slug: string;
  name: string;
  archetype: Archetype;
  location: ProjectLocation;
  site: ProjectSite;
  floorPlanTemplates: FloorPlanTemplate[];
  /** A villa has one, for its price and visit requests. */
  units: UnitInstance[];
  /** Villas only, from the ground up. */
  levels: VillaLevel[];
}

export interface BookingLead {
  id: string;
  projectId: string;
  unitId: string;
  floor: number;
  name: string;
  email: string;
  phone: string;
  preferredDate: string;
  notes: string;
  /** The loan the buyer was considering, if they tried the calculator. */
  loanDownPct: number | null;
  loanRatePct: number | null;
  loanYears: number | null;
  loanEmiINR: number | null;
  createdAt: string;
}
