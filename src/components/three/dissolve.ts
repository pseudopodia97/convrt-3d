/** Milliseconds for the old view to fade off the new one. */
const FADE = 800;

/**
 * Lays a still of the current frame over the scene and fades it out. Nothing waits for it, so the
 * scene underneath is live at once. Call straight after rendering, while the frame can be read.
 */
export function dissolve(canvas: HTMLCanvasElement) {
  const still = document.createElement("canvas");
  still.width = canvas.width;
  still.height = canvas.height;
  still.getContext("2d")?.drawImage(canvas, 0, 0);
  still.style.cssText = "position:absolute;inset:0;width:100%;height:100%;pointer-events:none";
  canvas.parentElement?.append(still);
  still.animate({ opacity: [1, 0] }, { duration: FADE, easing: "ease-in-out", fill: "forwards" });
  window.setTimeout(() => still.remove(), FADE);
}
