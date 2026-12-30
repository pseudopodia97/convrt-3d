import { create } from "zustand";
import {
  PRESET_HOURS,
  presetForElevation,
  sunPosition,
  type LightingPreset,
} from "@/lib/geometry/sunPosition";
import { NO_FILTERS, type UnitFilters } from "@/lib/units/filterUnits";

export type ViewMode = "TOWER" | "DOLLHOUSE" | "ROOM";
export type FinishPreset = "MARBLE" | "OAK" | "STONE";

interface ViewerState {
  viewMode: ViewMode;
  hoveredFloor: number | null;
  selectedFloor: number | null;
  /** Goes up with every choice of floor, so choosing the same one again flies back to it. */
  floorPicks: number;
  filters: UnitFilters;
  /** Keeps the compass and sun arc on screen. */
  showSunPath: boolean;
  /** True while the sun slider is being used, which shows the sun path too. */
  sunInUse: boolean;
  selectedUnitId: string | null;
  activeRoomId: string | null;
  /** False while the chosen home is loading and flying in. */
  homeOpen: boolean;
  /** Set while the booking form is open; `unitId` is null for a general visit. */
  booking: { unitId: string | null } | null;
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
  setHoveredFloor: (hoveredFloor: number | null) => void;
  setSelectedFloor: (selectedFloor: number | null) => void;
  setFilters: (filters: Partial<UnitFilters>) => void;
  setShowSunPath: (showSunPath: boolean) => void;
  setSunInUse: (sunInUse: boolean) => void;
  enterHome: (unitId: string) => void;
  leaveHome: () => void;
  setHomeOpen: (homeOpen: boolean) => void;
  setActiveRoom: (activeRoomId: string | null) => void;
  setFinish: (finishPreset: FinishPreset) => void;
  setShowFurniture: (showFurniture: boolean) => void;
  setShowDimensions: (showDimensions: boolean) => void;
  setBooking: (booking: { unitId: string | null } | null) => void;
}

const presetAt = (hour: number, lat: number) =>
  presetForElevation(sunPosition({ lat, hour }).elevationDeg);

export const useViewerStore = create<ViewerState>()((set) => ({
  viewMode: "TOWER",
  hoveredFloor: null,
  selectedFloor: null,
  floorPicks: 0,
  filters: NO_FILTERS,
  showSunPath: false,
  sunInUse: false,
  selectedUnitId: null,
  activeRoomId: null,
  homeOpen: false,
  booking: null,
  lightingPreset: "GOLDEN_HOUR",
  sunHour: PRESET_HOURS.GOLDEN_HOUR,
  site: { lat: 19.076, northAngleDeg: 0 },
  finishPreset: "STONE",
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
  setHoveredFloor: (hoveredFloor) => set({ hoveredFloor }),
  setSelectedFloor: (selectedFloor) => set((s) => ({ selectedFloor, floorPicks: s.floorPicks + 1 })),
  setFilters: (filters) => set((s) => ({ filters: { ...s.filters, ...filters } })),
  setShowSunPath: (showSunPath) => set({ showSunPath }),
  setSunInUse: (sunInUse) => set({ sunInUse }),
  enterHome: (selectedUnitId) => set({ selectedUnitId, activeRoomId: null, homeOpen: false }),
  leaveHome: () => set({ selectedUnitId: null, activeRoomId: null, homeOpen: false }),
  setHomeOpen: (homeOpen) => set({ homeOpen }),
  setActiveRoom: (activeRoomId) => set({ activeRoomId }),
  setFinish: (finishPreset) => set({ finishPreset }),
  setShowFurniture: (showFurniture) => set({ showFurniture }),
  setShowDimensions: (showDimensions) => set({ showDimensions }),
  setBooking: (booking) => set({ booking }),
}));
