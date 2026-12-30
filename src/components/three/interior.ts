import { Vector3 } from "three";

/**
 * Where the opened home is, and how far the tower has opened around it. Written by HomeStage and
 * read every frame by the lighting and effects, so it lives outside React.
 */
export const interior = {
  /** 0 shows the whole tower, 1 only the home. */
  open: 0,
  /** 0 shows the home from above with everything else gone, 1 from inside with the city around it. */
  walk: 0,
  /** Whether the camera is within the opened home's walls. */
  indoors: false,
  centre: new Vector3(),
  /** Half-width of the area that needs shadows. */
  radius: 14,
};

/** Past this point the tower has nearly gone, and light and shadow settings switch to the home's. */
export const SWAP = 0.85;
