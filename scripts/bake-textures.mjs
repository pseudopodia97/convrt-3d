// Bakes seamless marble and limestone colour maps into public/assets/textures.
// Deterministic: the same script always writes the same images.
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const OUT = path.join(path.dirname(fileURLToPath(import.meta.url)), "../public/assets/textures");
const SIZE = 3072;
/** Slabs per side. Every slab is cut differently, so repeats are hard to spot. */
const SLABS = 4;

const mix = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

function hash(x, y, seed) {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(seed, 2147483647);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}

/** Value noise in [-1, 1] that repeats every `period` cells. */
function noise(x, y, period, seed) {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const fx = x - xi;
  const fy = y - yi;
  const u = fx * fx * fx * (fx * (fx * 6 - 15) + 10);
  const v = fy * fy * fy * (fy * (fy * 6 - 15) + 10);
  const wrap = (n) => ((n % period) + period) % period;
  const at = (dx, dy) => hash(wrap(xi + dx), wrap(yi + dy), seed);
  return mix(mix(at(0, 0), at(1, 0), u), mix(at(0, 1), at(1, 1), u), v) * 2 - 1;
}

function fbm(u, v, base, octaves, seed) {
  let sum = 0;
  let amp = 0.5;
  for (let o = 0, f = base; o < octaves; o++, f *= 2, amp *= 0.5) {
    sum += noise(u * f, v * f, f, seed + o) * amp;
  }
  return sum;
}

/** Thin bright lines where warped noise crosses zero. */
function vein(u, v, base, warp, width, seed) {
  const wu = u + fbm(u, v, base, 5, seed + 20) * warp;
  const wv = v + fbm(u, v, base, 5, seed + 40) * warp;
  return 1 - smooth(0, width, Math.abs(fbm(wu, wv, base, 4, seed)));
}

/** Slab joints: `slabs` per side, with a hairline of `px` pixels. */
function joint(x, y, slabs, px) {
  const step = SIZE / slabs;
  const d = Math.min(x % step, step - (x % step), y % step, step - (y % step));
  return 1 - smooth(px * 0.4, px, d);
}

function marble(x, y) {
  const step = SIZE / SLABS;
  const slab = Math.floor(x / step) + SLABS * Math.floor(y / step);
  // Real slabs are cut from different places and turned, so offset and flip each one.
  const px = (x % step) / step;
  const py = (y % step) / step;
  const flipX = hash(slab, 1, 5) > 0.5;
  const flipY = hash(slab, 2, 5) > 0.5;
  const u = (flipX ? 1 - px : px) * 0.5 + hash(slab, 3, 5) * 8;
  const v = (flipY ? 1 - py : py) * 0.5 + hash(slab, 4, 5) * 8;
  // Stretch along one diagonal, so the veins share a direction.
  const a = u + v * 0.55;
  const b = (v - u * 0.55) * 0.6;
  const cloud = fbm(a, b, 3, 5, 7) * 0.5 + 0.5;
  const major = vein(a, b, 2, 0.3, 0.03, 11) * smooth(0.35, 0.65, cloud);
  const haze = vein(a, b, 2, 0.3, 0.26, 11) * 0.34;
  const fine = vein(a, b, 4, 0.12, 0.014, 71) * smooth(0.45, 0.75, cloud) * 0.35;
  const dark = Math.min(1, major * 0.5 + fine * 0.4 + haze * 0.45 + (1 - cloud) * 0.12);
  const k = Math.min(1, dark + joint(x, y, SLABS, 1.8) * 0.35);
  return [mix(240, 128, k), mix(237, 126, k), mix(232, 126, k)];
}

function limestone(x, y) {
  const u = x / SIZE;
  const v = y / SIZE;
  const cloud = fbm(u, v, 8, 6, 101);
  const grain = fbm(u, v, 256, 3, 151);
  // Each slab is a shade of its own, with darker flecks where the stone is open.
  const step = SIZE / SLABS;
  const slab = hash(Math.floor(x / step), Math.floor(y / step), 9) - 0.5;
  const fleck = smooth(0.18, 0.4, fbm(u, v, 96, 3, 171)) * 0.5;
  const k = 0.5 + cloud * 1.1 + grain * 0.5 + slab * 0.55 - fleck - joint(x, y, SLABS, 2.6) * 1.8;
  return [mix(222, 245, k), mix(216, 241, k), mix(206, 234, k)];
}

async function bake(name, shade) {
  const data = Buffer.alloc(SIZE * SIZE * 3);
  for (let y = 0, i = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++, i += 3) {
      const [r, g, b] = shade(x, y);
      data[i] = Math.min(255, Math.max(0, r));
      data[i + 1] = Math.min(255, Math.max(0, g));
      data[i + 2] = Math.min(255, Math.max(0, b));
    }
  }
  const dir = path.join(OUT, name);
  await mkdir(dir, { recursive: true });
  await sharp(data, { raw: { width: SIZE, height: SIZE, channels: 3 } })
    .jpeg({ quality: 88, mozjpeg: true })
    .toFile(path.join(dir, "diff.jpg"));
  console.log(`baked ${name}`);
}

await bake("carrara_marble", marble);
await bake("honed_limestone", limestone);
