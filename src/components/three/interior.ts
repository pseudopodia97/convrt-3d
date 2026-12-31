import { Vector3 } from "three";

/**
 * Whether a home stands in place of the tower, and where. Written by
 * HomeStage and read every frame by the lighting and effects, so it lives outside React.
 */
export const interior = {
  /** Set while a tower scene that can open homes is on screen. */
  staged: false,
  /** True while the opened home stands in place of the tower. */
  open: false,
  /** 0 shows the home from above on a studio backdrop, 1 from inside with the city around it. */
  walk: 0,
  /** Light, shadows and haze are set for the home, not the whole tower. False while flying in. */
  close: false,
  /** Whether the camera is within the opened home's walls. */
  indoors: false,
  centre: new Vector3(),
  /** Half-width of the area that needs shadows. */
  radius: 14,
  /** Goes up when the home itself is changed, so its shadows are drawn again. */
  version: 0,
};
