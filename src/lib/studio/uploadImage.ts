import { MAX_IMAGE_BYTES } from "./planImage";

/** Opens an image file in the browser. */
export async function openImage(file: File) {
  const bitmap = await createImageBitmap(file).catch(() => null);
  if (!bitmap) throw new Error("This file can't be read. Use a PNG, JPG or WebP image. Save a PDF as an image first.");
  return bitmap;
}

/** Longest side of a stored image, in pixels. Sharp enough to trace, and quick to load. */
const LONGEST = 2400;

export function storedSize({ width, height }: { width: number; height: number }) {
  const shrink = Math.min(1, LONGEST / Math.max(width, height));
  return { width: Math.round(width * shrink), height: Math.round(height * shrink) };
}

/** Redraws an image at a sensible size, which also drops anything hidden in the file, and stores it. `turn` is in clockwise quarter turns. */
export async function uploadImage(image: ImageBitmap, size: { width: number; height: number }, turn = 0) {
  const canvas = document.createElement("canvas");
  [canvas.width, canvas.height] = turn % 2 ? [size.height, size.width] : [size.width, size.height];
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.translate(canvas.width / 2, canvas.height / 2);
  ctx.rotate((turn * Math.PI) / 2);
  ctx.drawImage(image, -size.width / 2, -size.height / 2, size.width, size.height);
  const encode = (quality: number) => new Promise<Blob | null>((done) => canvas.toBlob(done, "image/jpeg", quality));
  let blob = await encode(0.88);
  if (blob && blob.size > MAX_IMAGE_BYTES) blob = await encode(0.6);
  const failed = new Error("The image wasn't uploaded. Check that the server is running, then try again.");
  if (!blob) throw failed;
  const response = await fetch("/api/studio/plan-images", { method: "POST", headers: { "Content-Type": blob.type }, body: blob }).catch(() => null);
  if (!response) throw failed;
  const body = (await response.json().catch(() => ({}))) as { url?: string; error?: string };
  if (!response.ok || !body.url) throw body.error ? new Error(body.error) : failed;
  return body.url;
}
