import type { CameraPose, FlightLook } from "@/lib/geometry/cameraPath";
import type { ViewMode } from "@/store/useViewerStore";
import type { Vec3 } from "@/types/project";

export interface FlightRequest {
  to: CameraPose;
  mode: ViewMode;
  waypoints?: Vec3[];
  look?: FlightLook;
  /** Longest the flight may take, in seconds, unless the view would then turn too fast. */
  longest?: number;
}

export interface CameraApi {
  fly: (request: FlightRequest) => void;
  /** Eases any flight to a stop, then calls back. Calls back at once if the camera is still. */
  hold: (onStill: () => void) => void;
  /** Current camera position, for callers that choose a route. */
  position: () => Vec3;
}

let current: CameraApi | null = null;

/** Called by the mounted CameraRig; returns its own unregister function. */
export function registerCamera(api: CameraApi) {
  current = api;
  return () => {
    if (current === api) current = null;
  };
}

/** Lets DOM controls outside the canvas start flights. Null until the scene has loaded. */
export const getCamera = () => current;
