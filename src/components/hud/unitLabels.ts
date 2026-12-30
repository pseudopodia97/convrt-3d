import type { UnitInstance } from "@/types/project";

export const STATUS: Record<UnitInstance["status"], { label: string; tone: string }> = {
  AVAILABLE: { label: "Available", tone: "text-gold" },
  HOLD: { label: "On hold", tone: "text-stone" },
  SOLD: { label: "Sold", tone: "text-stone" },
};
export const FACING = { NORTH: "North", EAST: "East", SOUTH: "South", WEST: "West" };
