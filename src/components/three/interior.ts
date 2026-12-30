import { MathUtils, Vector3 } from "three";

/**
 * Where the opened home is, and how far the switch from tower to home has gone. Written by
 * HomeStage and read every frame by the lighting and effects, so it lives outside React.
 */
export const interior = {
  /** Set while a tower scene that can open homes is on screen. */
  staged: false,
  /** 0 shows the whole tower, 1 only the home. The two change places at SWAP, behind solid blue. */
  open: 0,
  /** 0 shows the home from above on the blue backdrop, 1 from inside with the city around it. */
  walk: 0,
  /** Whether the camera is within the opened home's walls. */
  indoors: false,
  centre: new Vector3(),
  /** Half-width of the area that needs shadows. */
  radius: 14,
};

/** Past this point the home stands in place of the tower. */
export const SWAP = 0.5;

/** How solid the blue covering the switch is, from 0 to 1. */
export const coverAt = (open: number) => MathUtils.smoothstep(0.5 - Math.abs(open - SWAP), 0, 0.38);
