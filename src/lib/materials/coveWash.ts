import { CanvasTexture, SRGBColorSpace } from "three";

/** Light grazing inwards from the cove, painted instead of lit: four more area lights are too slow. */
export function coveWash() {
  const size = 256;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext("2d")!;
  const image = ctx.createImageData(size, size);
  for (let i = 0; i < size * size; i++) {
    const x = i % size;
    const y = Math.floor(i / size);
    const edge = Math.min(x, y, size - 1 - x, size - 1 - y) / (size / 2);
    const v = 255 * (0.12 + 0.88 * Math.exp(-edge * 5));
    image.data.set([v, v, v, 255], i * 4);
  }
  ctx.putImageData(image, 0, 0);
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  return texture;
}
