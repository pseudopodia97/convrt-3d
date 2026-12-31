import type { CameraPose } from "@/lib/geometry/cameraPath";
import type { Vec3 } from "@/types/project";
import { getCamera } from "../cameraApi";

export const RIG_OVERVIEW: CameraPose = { position: [-3.5, 6.5, 10.5], target: [0, 0.6, -0.4] };

export const LIVING: CameraPose = { position: [-0.6, 1.6, 2.4], target: [-2.6, 1.1, -2.4] };
const GALLERY: CameraPose = { position: [2.3, 1.6, -1.2], target: [4.6, 1, -0.6] };

const WALL_X = 1.5;
/** Points either side of the doorway keep the camera square to the opening. */
const DOORWAY: Vec3[] = [
  [0.8, 1.6, 1],
  [1.5, 1.6, 1],
  [2.2, 1.6, 1],
];

function flyToRoom(to: CameraPose, side: "living" | "gallery") {
  const camera = getCamera();
  if (!camera) return;
  const inGallery = camera.position()[0] > WALL_X;
  const crosses = inGallery !== (side === "gallery");
  const route = side === "gallery" ? DOORWAY : [...DOORWAY].reverse();
  camera.fly({ to, mode: "ROOM", waypoints: crosses ? route : [] });
}

export const flyToLiving = () => flyToRoom(LIVING, "living");
export const flyToGallery = () => flyToRoom(GALLERY, "gallery");
export const flyToOverview = () => {
  const camera = getCamera();
  if (!camera) return;
  // Rise straight up first, so the camera clears the walls.
  const [x, , z] = camera.position();
  const waypoints: Vec3[] = camera.position()[1] < 3 ? [[x, 3.6, z]] : [];
  camera.fly({ to: RIG_OVERVIEW, mode: "DOLLHOUSE", waypoints });
};
