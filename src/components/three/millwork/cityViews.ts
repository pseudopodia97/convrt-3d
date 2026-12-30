import { seeded } from "@/lib/materials/proceduralTextures";
import type { LightingPreset } from "@/lib/geometry/sunPosition";

/** The painted view covers 180 degrees across, and from 60 above to 90 below the horizon. */
const W = 2048;
const H = 1536;
const PX_PER_DEG = H / 150;
const HORIZON = 60 * PX_PER_DEG;

interface Mood {
  sky: [stop: number, colour: string][];
  ground: [string, string];
  /** Building layers from far to near. */
  layers: { colour: string; top: number; width: number }[];
  floors: string;
  cloud?: { colour: string; opacity: number };
  lights: { count: number; opacity: number };
}

const MOODS: Record<LightingPreset, Mood> = {
  DAY: {
    sky: [[0, "#4a8bd2"], [0.65, "#7db4e6"], [0.88, "#aed2ee"], [1, "#e6eef0"]],
    ground: ["#c3cdd0", "#8d9a94"],
    layers: [
      { colour: "#c9d6de", top: 4, width: 22 },
      { colour: "#a9bac6", top: 1, width: 34 },
      { colour: "#8a9ba6", top: -5, width: 52 },
    ],
    floors: "rgba(70,95,115,0.28)",
    cloud: { colour: "#ffffff", opacity: 0.09 },
    lights: { count: 0, opacity: 0 },
  },
  GOLDEN_HOUR: {
    sky: [[0, "#6b86b8"], [0.45, "#c9a9a6"], [0.8, "#f6bd84"], [1, "#ffdfab"]],
    ground: ["#b98a72", "#5d4a4c"],
    layers: [
      { colour: "#dba888", top: 4, width: 22 },
      { colour: "#b08274", top: 1, width: 34 },
      { colour: "#7c5e60", top: -5, width: 52 },
    ],
    floors: "rgba(255,214,150,0.3)",
    cloud: { colour: "#ffd9b8", opacity: 0.07 },
    lights: { count: 220, opacity: 0.45 },
  },
  NIGHT: {
    sky: [[0, "#040b26"], [0.5, "#0b1a48"], [0.86, "#1c3272"], [1, "#4c4a78"]],
    ground: ["#0a1230", "#040714"],
    layers: [
      { colour: "#14224f", top: 5, width: 22 },
      { colour: "#0d1738", top: 1.5, width: 34 },
      { colour: "#070d22", top: -5, width: 52 },
    ],
    floors: "rgba(255,196,120,0.16)",
    lights: { count: 2600, opacity: 0.95 },
  },
};

const LIGHT_COLOURS = ["#ffd08a", "#ffb765", "#ffe7c4", "#ffe7c4", "#bcd4ff", "#ff8a63", "#8fd8d2"];

function canvasOf(width: number, height: number) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  return { canvas, ctx: canvas.getContext("2d")! };
}

/** Out-of-focus city panorama, drawn as a camera focused on the room would see it. */
export function paintCityView(preset: LightingPreset) {
  const mood = MOODS[preset];
  const random = seeded(41);
  const { canvas, ctx } = canvasOf(W, H);

  const sky = ctx.createLinearGradient(0, 0, 0, HORIZON);
  mood.sky.forEach(([stop, colour]) => sky.addColorStop(stop, colour));
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, W, HORIZON + 1);
  const ground = ctx.createLinearGradient(0, HORIZON, 0, H);
  ground.addColorStop(0, mood.ground[0]);
  ground.addColorStop(0.7, mood.ground[1]);
  ctx.fillStyle = ground;
  ctx.fillRect(0, HORIZON, W, H - HORIZON);

  const disc = (x: number, y: number, rx: number, ry: number, colour: string, soft: boolean) => {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(rx, ry);
    const fade = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
    fade.addColorStop(0, colour);
    if (!soft) fade.addColorStop(0.82, colour);
    fade.addColorStop(1, `${colour}00`);
    ctx.fillStyle = fade;
    ctx.fillRect(-1, -1, 2, 2);
    ctx.restore();
  };

  if (mood.cloud) {
    ctx.globalAlpha = mood.cloud.opacity;
    for (let bank = 0; bank < 16; bank++) {
      const x = random() * W;
      const y = HORIZON * (0.25 + random() * 0.65);
      const spread = 120 + random() * 260;
      for (let puff = 0; puff < 26; puff++) {
        const r = 30 + random() * 80;
        disc(x + (random() - 0.5) * spread * 2, y + (random() - 0.5) * 40, r * 1.7, r * 0.55, mood.cloud.colour, true);
      }
    }
    ctx.globalAlpha = 1;
  }

  // Drawn small and scaled up, which softens the edges like a shallow depth of field.
  const small = 2.5;
  mood.layers.forEach(({ colour, top, width }) => {
    const layer = canvasOf(W / small, H / small);
    for (let x = -width; x < W; ) {
      const w = width * (0.5 + random());
      const peak = HORIZON - (top + (random() ** 2 * 9 - 3)) * PX_PER_DEG;
      const foot = HORIZON + 14 * PX_PER_DEG;
      layer.ctx.fillStyle = colour;
      layer.ctx.fillRect(x / small, peak / small, w / small, (foot - peak) / small);
      // Faint floor lines, enough to read as buildings when blurred.
      layer.ctx.fillStyle = mood.floors;
      for (let y = peak + 5; y < foot; y += 7) {
        layer.ctx.fillRect((x + w * 0.12) / small, y / small, (w * 0.76) / small, 2.4 / small);
      }
      x += w * (0.9 + random() * 0.5);
    }
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(layer.canvas, 0, 0, W, H);
  });

  ctx.globalCompositeOperation = "lighter";
  for (let i = 0; i < mood.lights.count; i++) {
    // Dense near the horizon, thinning out and growing towards the streets below.
    const below = random() ** 1.7;
    const y = HORIZON + (below * 62 - 9 * random()) * PX_PER_DEG;
    const r = 2 + random() * 3.5 + below * 9;
    ctx.globalAlpha = mood.lights.opacity * (0.2 + 0.8 * random() ** 2);
    disc(random() * W, y, r, r, LIGHT_COLOURS[Math.floor(random() * LIGHT_COLOURS.length)], false);
  }
  return canvas;
}
