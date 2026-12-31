/** Below this width the panels sit under the scene. From it up, they sit on its right. */
const STACKED_BELOW = 640;
/** Width of the open-home panel with its margins. */
const PANEL = 372;
/** Vertical extent seen at a distance of 1: twice the tangent of half the 42° field of view. */
const SPAN = 0.768;

/** The part of the screen the open-home panel leaves free. */
export function clearArea(width: number, height: number) {
  const stacked = width < STACKED_BELOW;
  const share = stacked ? 1 : (width - PANEL) / width;
  return {
    stacked,
    /** Width of the free part over the screen's height. */
    aspect: (width / height) * share,
    /** How far to aim to the right of a subject to centre it in the free part, per meter of distance. */
    shift: stacked ? 0 : ((1 - share) / 2) * 0.93 * SPAN * (width / height),
  };
}

/**
 * Camera distance, in lengths of the home's longer side, at which a dollhouse seen from its
 * usual angle fills the free area. The constants are measured from renders: the outline is 0.97
 * wide and 0.71 high at infinity, and its near corner stands 0.52 in front of its centre.
 */
export function dollhouseDistance(aspect: number) {
  const byWidth = 0.97 / (SPAN * aspect * 0.88);
  const byHeight = 0.71 / (SPAN * 0.69);
  return 0.52 + Math.max(byWidth, byHeight);
}
