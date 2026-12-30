/** Opens an image file in the browser. */
export async function openImage(file: File) {
  const bitmap = await createImageBitmap(file).catch(() => null);
  if (!bitmap) throw new Error("This file can't be read. Use a PNG, JPG or WebP image. Save a PDF as an image first.");
  return bitmap;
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
  const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, "image/jpeg", 0.88));
  const failed = new Error("The image wasn't uploaded. Check that the server is running, then try again.");
  if (!blob) throw failed;
  const response = await fetch("/api/studio/plan-images", { method: "POST", headers: { "Content-Type": blob.type }, body: blob }).catch(() => null);
  if (!response) throw failed;
  const body = (await response.json().catch(() => ({}))) as { url?: string; error?: string };
  if (!response.ok || !body.url) throw body.error ? new Error(body.error) : failed;
  return body.url;
}
