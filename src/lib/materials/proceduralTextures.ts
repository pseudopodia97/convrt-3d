import { CanvasTexture, RepeatWrapping, SRGBColorSpace } from "three";

/** Size in meters of the marble slabs that worktops are cut from. */
export const SLAB = 3;

/** Small seeded generator, so every load draws the same texture. */
export function seeded(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Smooth noise in 0-1 that tiles over `period` cells. */
function tilingNoise(period: number, random: () => number) {
  const grid = Float32Array.from({ length: period * period }, random);
  const ease = (t: number) => t * t * (3 - 2 * t);
  const at = (x: number, y: number) => grid[(y % period) * period + (x % period)];
  return (u: number, v: number) => {
    const x = Math.floor(u * period);
    const y = Math.floor(v * period);
    const fx = ease(u * period - x);
    const fy = ease(v * period - y);
    const top = at(x, y) + (at(x + 1, y) - at(x, y)) * fx;
    const bottom = at(x, y + 1) + (at(x + 1, y + 1) - at(x, y + 1)) * fx;
    return top + (bottom - top) * fy;
  };
}

function greyTexture(size: number, meters: number, value: (x: number, y: number) => number) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext("2d")!;
  const image = ctx.createImageData(size, size);
  for (let i = 0; i < size * size; i++) {
    const v = 255 * value(i % size, Math.floor(i / size));
    for (let c = 0; c < 3; c++) image.data[i * 4 + c] = v;
    image.data[i * 4 + 3] = 255;
  }
  ctx.putImageData(image, 0, 0);
  const texture = new CanvasTexture(canvas);
  texture.wrapS = texture.wrapT = RepeatWrapping;
  texture.repeat.setScalar(1 / meters);
  texture.anisotropy = 8;
  return texture;
}

/** Cloudy roughness between `min` and `max`, as left by honing and polishing stone. */
export function honedRoughness(min: number, max: number, meters: number) {
  const random = seeded(11);
  const layers = [4, 11, 29, 83].map((period) => tilingNoise(period, random));
  const weights = [0.4, 0.3, 0.2, 0.1];
  const size = 512;
  return greyTexture(size, meters, (x, y) => {
    const n = layers.reduce((sum, layer, i) => sum + weights[i] * layer(x / size, y / size), 0);
    return min + (max - min) * Math.min(1, Math.max(0, (n - 0.25) * 2));
  });
}

/** Height map of a chunky basket weave: 16 x 16 loops over `meters`. */
export function wovenHeight(meters: number) {
  const random = seeded(23);
  const wobble = tilingNoise(32, random);
  const size = 512;
  const cell = size / 16;
  return greyTexture(size, meters, (x, y) => {
    const over = (Math.floor(x / cell) + Math.floor(y / cell)) % 2 === 0;
    const along = ((over ? x : y) % cell) / cell;
    const across = ((over ? y : x) % cell) / cell;
    const loop = Math.sin(Math.PI * along) ** 0.5 * Math.sin(Math.PI * across) ** 0.6;
    const strands = 0.88 + 0.12 * Math.sin(across * Math.PI * 6);
    return Math.min(1, loop * strands * (0.72 + 0.28 * wobble(x / size, y / size)));
  });
}

/** Colour multiplier for painted plaster: broad, faint clouds with finer brushwork over them. */
export function limewash(meters: number) {
  const random = seeded(17);
  const layers = [3, 7, 17, 61].map((period) => tilingNoise(period, random));
  const weights = [0.45, 0.28, 0.17, 0.1];
  const size = 512;
  const texture = greyTexture(size, meters, (x, y) => 0.88 + 0.12 * layers.reduce((sum, n, i) => sum + weights[i] * n(x / size, y / size), 0));
  // Shade in paint is warm, not grey.
  const ctx = texture.image.getContext("2d")!;
  ctx.globalCompositeOperation = "multiply";
  ctx.fillStyle = "#fffaf0";
  ctx.fillRect(0, 0, size, size);
  texture.colorSpace = SRGBColorSpace;
  return texture;
}

/** Layers of a bed of stone: cells across, stretch along the veins, and weight. */
const BED = [
  { period: 2, stretch: 0.5, weight: 0.35 },
  { period: 7, stretch: 0.4, weight: 0.4 },
  { period: 29, stretch: 0.3, weight: 0.25 },
];

interface TileOptions {
  /** Size of the whole picture in meters, and the tiles across and down it. */
  meters: number;
  columns: number;
  rows: number;
  /** Width of the grout in meters. */
  joint: number;
  colour: string;
  grout: string;
  /** How much tiles differ from each other, and how strongly each is veined, from 0 to 1. */
  vary: number;
  vein: number;
  seed: number;
  /** Pillowed faces and staggered columns, as on small glazed tiles. */
  rounded?: boolean;
}

/** Colour and height of a tiled surface. No two tiles have the same shade or veins. */
export function tiles({ meters, columns, rows, joint, colour, grout, vary, vein, seed, rounded = false }: TileOptions) {
  const size = 1024;
  const random = seeded(seed);
  const shades = Array.from({ length: columns * rows }, () => ({ light: 1 + (random() - 0.5) * 2 * vary, u: random(), v: random() }));
  const noise = BED.map(({ period }) => tilingNoise(period, random));
  const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  const [face, gap] = [rgb(colour), rgb(grout)];
  const [colours, heights] = [0, 1].map(() => {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = size;
    const ctx = canvas.getContext("2d")!;
    return { canvas, ctx, image: ctx.createImageData(size, size) };
  });
  const [w, h] = [meters / columns, meters / rows];
  const [paint, relief] = [colours.image.data, heights.image.data];
  for (let i = 0; i < size * size; i++) {
    const x = (((i % size) + 0.5) / size) * meters;
    const column = Math.floor(x / w);
    const y = ((Math.floor(i / size) + 0.5) / size) * meters + (rounded && column % 2 ? h / 2 : 0);
    const row = Math.floor(y / h) % rows;
    const dx = x - column * w;
    const dy = y % h;
    const edge = Math.min(dx, w - dx, dy, h - dy) - joint / 2;
    const tile = shades[row * columns + column];
    // Each tile shows a different part of the same bed of stone, its veins running along it.
    let light = tile.light;
    if (vein) {
      let stone = 0;
      for (let k = 0; k < noise.length; k++) stone += noise[k]((tile.u + dx * BED[k].stretch) % 1, (tile.v + dy) % 1) * BED[k].weight;
      light *= 1 + (stone - 0.5) * 2 * vein;
    }
    const solid = Math.min(1, Math.max(0, edge / (meters / size) + 0.5));
    for (let c = 0; c < 3; c++) paint[i * 4 + c] = gap[c] + (face[c] * light - gap[c]) * solid;
    const pillow = rounded ? Math.min(1, Math.max(0, edge) / (w * 0.32)) ** 0.5 : 1;
    const height = 255 * solid * (0.35 + 0.65 * pillow);
    for (let c = 0; c < 3; c++) relief[i * 4 + c] = height;
    relief[i * 4 + 3] = paint[i * 4 + 3] = 255;
  }
  const finish = ({ canvas, ctx, image }: typeof colours, srgb: boolean) => {
    ctx.putImageData(image, 0, 0);
    const texture = new CanvasTexture(canvas);
    texture.wrapS = texture.wrapT = RepeatWrapping;
    texture.repeat.setScalar(1 / meters);
    texture.anisotropy = 8;
    if (srgb) texture.colorSpace = SRGBColorSpace;
    return texture;
  };
  return { map: finish(colours, true), bumpMap: finish(heights, false) };
}

/** Layered abstract brushwork in the project palette. Returns the colour canvas. */
export function abstractPainting(aspect: number) {
  const random = seeded(7);
  const canvas = document.createElement("canvas");
  canvas.width = 1536;
  canvas.height = Math.round(1536 / aspect);
  const ctx = canvas.getContext("2d")!;
  const { width: w, height: h } = canvas;
  ctx.fillStyle = "#e9e1d4";
  ctx.fillRect(0, 0, w, h);
  ctx.lineCap = "round";

  /** One loaded brush: many bristles that follow the same curve and run dry towards the end. */
  const stroke = (
    colour: string,
    [x0, y0, cx, cy, x1, y1]: number[],
    breadth: number,
    opacity: number,
  ) => {
    const bristles = Math.round(breadth * h * 1.5);
    const length = Math.hypot(x1 - x0, y1 - y0) || 1;
    const nx = -(y1 - y0) / length;
    const ny = (x1 - x0) / length;
    ctx.strokeStyle = colour;
    for (let i = 0; i < bristles; i++) {
      const offset = (random() - 0.5) * breadth * (0.85 + random() * 0.3);
      const from = random() * 0.06;
      const to = 1 - random() ** 2 * 0.45;
      ctx.globalAlpha = opacity * (0.25 + random() * 0.75);
      ctx.lineWidth = 1.5 + random() * 8;
      ctx.beginPath();
      for (let s = 0; s <= 18; s++) {
        const t = from + (to - from) * (s / 18);
        const a = (1 - t) ** 2;
        const b = 2 * t * (1 - t);
        const c = t * t;
        const px = (a * x0 + b * cx + c * x1) * w + nx * offset * h;
        const py = (a * y0 + b * cy + c * y1) * h + ny * offset * h + Math.sin(t * 9 + i) * 1.2;
        if (s === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.stroke();
    }
  };

  const washes = ["#ded3c2", "#f3ede3", "#d6cdbf", "#efe6d8"];
  for (let i = 0; i < 16; i++) {
    const y = random();
    stroke(washes[i % 4], [-0.1, y, 0.5, y + (random() - 0.5) * 0.3, 1.1, y + (random() - 0.5) * 0.2], 0.3, 0.22);
  }
  stroke("#a9b7bd", [-0.1, 0.5, 0.35, 0.36, 1.1, 0.52], 0.3, 0.4);
  stroke("#6f8a9a", [-0.1, 0.66, 0.3, 0.46, 1.1, 0.7], 0.3, 0.55);
  stroke("#4a667a", [-0.1, 0.84, 0.3, 0.56, 0.95, 0.88], 0.34, 0.75);
  stroke("#2b404d", [-0.08, 0.98, 0.34, 0.76, 0.8, 1.02], 0.24, 0.8);
  stroke("#c89f76", [0.42, 0.86, 0.72, 0.56, 1.1, 0.72], 0.22, 0.8);
  stroke("#a06c42", [0.62, 0.96, 0.82, 0.76, 1.1, 0.88], 0.12, 0.75);
  stroke("#f8f3ea", [0.04, 0.54, 0.42, 0.36, 0.88, 0.56], 0.07, 0.85);
  stroke("#d7a866", [0.67, 0.25, 0.72, 0.19, 0.78, 0.25], 0.15, 0.75);
  stroke("#1f1b18", [0.12, 0.76, 0.3, 0.58, 0.54, 0.74], 0.014, 0.9);
  // Canvas threads showing through.
  ctx.globalAlpha = 0.07;
  ctx.fillStyle = "#3a322a";
  for (let x = 0; x < w; x += 4) ctx.fillRect(x, 0, 1.5, h);
  for (let y = 0; y < h; y += 4) ctx.fillRect(0, y, w, 1.5);
  ctx.globalAlpha = 1;
  return canvas;
}

export function colourTexture(canvas: HTMLCanvasElement) {
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

/** Quiet geometric piece: a sun over two overlapping hills on bare paper. */
export function minimalPainting(aspect: number) {
  const random = seeded(21);
  const canvas = document.createElement("canvas");
  canvas.width = 1536;
  canvas.height = Math.round(1536 / aspect);
  const ctx = canvas.getContext("2d")!;
  const { width: w, height: h } = canvas;
  ctx.fillStyle = "#efe8dc";
  ctx.fillRect(0, 0, w, h);
  const disc = (x: number, y: number, r: number, colour: string) => {
    ctx.fillStyle = colour;
    ctx.beginPath();
    ctx.arc(x * w, y * h, r * h, 0, Math.PI * 2);
    ctx.fill();
  };
  // Everything sits inside a wide margin of paper.
  ctx.save();
  ctx.beginPath();
  ctx.rect(w * 0.1, h * 0.14, w * 0.8, h * 0.72);
  ctx.clip();
  disc(0.62, 0.42, 0.2, "#c89f76");
  disc(0.3, 1.12, 0.62, "#4a667a");
  disc(0.68, 1.3, 0.66, "#b9a88f");
  ctx.restore();
  // Paper grain
  for (let i = 0; i < 9000; i++) {
    ctx.fillStyle = random() > 0.5 ? "rgba(255,255,255,0.10)" : "rgba(60,45,30,0.05)";
    ctx.fillRect(random() * w, random() * h, 1 + random() * 3, 1 + random() * 3);
  }
  return canvas;
}
