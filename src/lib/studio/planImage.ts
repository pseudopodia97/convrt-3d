export const MAX_IMAGE_BYTES = 6 * 1024 * 1024;

/** The kind of image, from its first bytes. SVG is left out because it can carry scripts. */
export function imageType(data: Uint8Array) {
  const text = (from: number, to: number) => String.fromCharCode(...data.subarray(from, to));
  if (text(0, 8) === "\x89PNG\r\n\x1a\n") return "image/png";
  if (data[0] === 0xff && data[1] === 0xd8 && data[2] === 0xff) return "image/jpeg";
  if (text(0, 4) === "RIFF" && text(8, 12) === "WEBP") return "image/webp";
  return null;
}

/** The AI sees an image this size or smaller as it is. It would shrink a larger one, and its positions would be off. */
const LONGEST = 2576;
const TILES = 4784;

/** The size to give an image so that the AI's positions match its pixels. */
export function readableSize(width: number, height: number) {
  const tiles = (n: number) => Math.ceil(n / 28);
  for (let k = 1; ; k -= 0.005) {
    const [w, h] = [Math.max(1, Math.round(width * k)), Math.max(1, Math.round(height * k))];
    if (tiles(Math.max(w, h)) * 28 <= LONGEST && tiles(w) * tiles(h) <= TILES) return { width: w, height: h };
  }
}
