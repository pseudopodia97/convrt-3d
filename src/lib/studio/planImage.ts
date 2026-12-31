/** Vercel refuses requests over 4.5 MB. */
export const MAX_IMAGE_BYTES = 4 * 1024 * 1024;

/** The kind of image, from its first bytes. SVG is left out because it can carry scripts. */
export function imageType(data: Uint8Array) {
  const text = (from: number, to: number) => String.fromCharCode(...data.subarray(from, to));
  if (text(0, 8) === "\x89PNG\r\n\x1a\n") return "image/png";
  if (data[0] === 0xff && data[1] === 0xd8 && data[2] === 0xff) return "image/jpeg";
  if (text(0, 4) === "RIFF" && text(8, 12) === "WEBP") return "image/webp";
  return null;
}
