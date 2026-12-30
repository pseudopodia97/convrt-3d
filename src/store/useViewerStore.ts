import { create } from "zustand";
import {
  PRESET_HOURS,
  presetForElevation,
  sunPosition,
  type LightingPreset,
} from "@/lib/geometry/sunPosition";

export type ViewMode = "TOWER" | "DOLLHOUSE" | "ROOM";
export type FinishPreset = "MARBLE" | "OAK" | "STONE";

interface ViewerState {
  viewMode: ViewMode;
  selectedFloor: number | null;
  selectedUnitId: string | null;
  activeRoomId: string | null;
  /** Always derived from sunHour, so the two can't disagree. */
  lightingPreset: LightingPreset;
  sunHour: number;
  site: { lat: number; northAngleDeg: number };
  finishPreset: FinishPreset;
  showFurniture: boolean;
  showDimensions: boolean;
  isTransitioning: boolean;

  setViewMode: (viewMode: ViewMode) => void;
  setSunHour: (sunHour: number) => void;
  setLightingPreset: (preset: LightingPreset) => void;
  setSite: (site: { lat: number; northAngleDeg: number }) => void;
  setTransitioning: (isTransitioning: boolean) => void;
}

const presetAt = (hour: number, lat: number) =>
  presetForElevation(sunPosition({ lat, hour }).elevationDeg);

export const useViewerStore = create<ViewerState>()((set) => ({
  viewMode: "TOWER",
  selectedFloor: null,
  selectedUnitId: null,
  activeRoomId: null,
  lightingPreset: "GOLDEN_HOUR",
  sunHour: PRESET_HOURS.GOLDEN_HOUR,
  site: { lat: 19.076, northAngleDeg: 0 },
  finishPreset: "MARBLE",
  showFurniture: true,
  showDimensions: false,
  isTransitioning: false,

  setViewMode: (viewMode) => set({ viewMode }),
  setSunHour: (sunHour) =>
    set((s) => ({ sunHour, lightingPreset: presetAt(sunHour, s.site.lat) })),
  setLightingPreset: (preset) =>
    set((s) => ({
      sunHour: PRESET_HOURS[preset],
      lightingPreset: presetAt(PRESET_HOURS[preset], s.site.lat),
    })),
  setSite: (site) => set((s) => ({ site, lightingPreset: presetAt(s.sunHour, site.lat) })),
  setTransitioning: (isTransitioning) => set({ isTransitioning }),
}));
