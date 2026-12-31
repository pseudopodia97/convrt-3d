import type { FloorPlanTemplate, FurnitureItem, Vec3 } from "@/types/project";
import { shower, toilet, vanity } from "./bathroom";
import { ceilingOver } from "./ceiling";
import { books, bottle, candle, foliage, placeSetting, plantInVase, tray, tumbler, vessel } from "./dressing";
import type { Kit, MaterialName } from "./kit";
import { spaceAround, type Space } from "./space";

/** Shadow gap between cabinet doors. */
const GAP = 0.005;

/** A row of flat cabinet fronts facing +Z, each separated by a visible gap. */
function fronts(kit: Kit, material: MaterialName, x0: number, x1: number, y0: number, y1: number, z: number, columns: number, rows = 1, gap = GAP) {
  const w = (x1 - x0) / columns;
  const h = (y1 - y0) / rows;
  for (let i = 0; i < columns; i++) {
    for (let j = 0; j < rows; j++) {
      kit.box(material, [w - gap, h - gap, 0.02], [x0 + w * (i + 0.5), y0 + h * (j + 0.5), z]);
    }
  }
}

/** Half-round oak fluting facing +Z. */
function fluted(kit: Kit, x0: number, x1: number, y0: number, y1: number, z: number) {
  const pitch = 0.045;
  const count = Math.floor((x1 - x0) / pitch);
  const start = (x0 + x1 - (count - 1) * pitch) / 2;
  for (let i = 0; i < count; i++) {
    kit.rod("oakPanel", 0.0215, y1 - y0, [start + i * pitch, (y0 + y1) / 2, z], { sides: 8 });
  }
}

/** Where a counter's low run starts, where its tall cupboards start, and where they end. */
export const COUNTERS: Record<string, { left: number; tall: number; right: number }> = {
  "kitchen-counter": { left: -2, tall: 0.8, right: 2 },
  "kitchen-counter-compact": { left: -1.2, tall: 0.6, right: 1.2 },
};

/** One wall run: base units with a Gola channel, stone top, lit wall units and a tall bank. */
function kitchenCounter(kit: Kit, { left, tall, right }: { left: number; tall: number; right: number }) {
  const back = -0.32;
  const run = tall - left;
  const mid = (left + tall) / 2;
  const small = run < 2.4;
  const drawers = left + run / 2;
  const [hob, sink] = small ? [left + 0.42, tall - 0.4] : [left + 0.75, tall - 0.65];
  const hobWidth = small ? 0.6 : 0.76;
  const basin = small ? 0.46 : 0.54;
  kit.box("wallCap", [right - left, 0.1, 0.5], [0, 0.05, -0.05]);
  // Base units
  kit.box("bronze", [run, 0.58, 0.56], [mid, 0.39, -0.04]);
  kit.box("bronze", [run, 0.19, 0.04], [mid, 0.775, 0.22]);
  fronts(kit, "lacquer", left, drawers, 0.1, 0.8, 0.26, small ? 1 : 2, 3);
  fronts(kit, "lacquer", drawers, tall, 0.1, 0.8, 0.26, 2);
  // Stone top, cut out for the sink
  const [front, rear, z0, z1] = [0.3, -0.32, -0.16, 0.2];
  const [b0, b1] = [sink - basin / 2, sink + basin / 2];
  for (const [x0, x1, za, zb] of [[left, b0, rear, front], [b1, tall, rear, front], [b0, b1, rear, z0], [b0, b1, z1, front]]) {
    kit.box("worktop", [x1 - x0, 0.03, zb - za], [(x0 + x1) / 2, 0.885, (za + zb) / 2]);
  }
  kit.box("worktop", [run, 0.56, 0.015], [mid, 1.18, back + 0.008]);
  // Hob with its zones, and an extractor hidden in the wall units
  kit.box("blackGlass", [hobWidth, 0.006, 0.5], [hob, 0.903, 0], { radius: 0.002 });
  for (const [x, z, r] of [[-0.19, -0.1, 0.09], [-0.19, 0.12, 0.07], [0.17, -0.09, 0.07], [0.17, 0.1, 0.1]]) {
    for (const ring of [r, r * 0.55]) kit.turned("steel", [[ring - 0.0015, 0], [ring, 0.0004], [ring + 0.0015, 0]], [hob + x, 0.9062, z], { sides: 40 });
  }
  // Steel bowl hung under the stone, and a tall brass mixer
  const deep = 0.18;
  const wellZ = (z0 + z1) / 2;
  kit.box("steel", [basin, 0.004, z1 - z0], [sink, 0.87 - deep, wellZ]);
  for (const side of [-1, 1]) {
    kit.box("steel", [0.004, deep, z1 - z0], [sink + side * (basin / 2 + 0.002), 0.87 - deep / 2, wellZ]);
    kit.box("steel", [basin, deep, 0.004], [sink, 0.87 - deep / 2, wellZ + side * ((z1 - z0) / 2 + 0.002)]);
  }
  kit.rod("wallCap", 0.035, 0.004, [sink, 0.873 - deep, wellZ], { sides: 24 });
  kit.rod("brass", 0.022, 0.012, [sink, 0.906, -0.22]);
  kit.tube("brass", [[sink, 0.9, -0.22], [sink, 1.2, -0.22], [sink, 1.27, -0.19], [sink, 1.28, -0.12], [sink, 1.26, -0.05], [sink, 1.2, -0.035]], 0.0115, { sides: 14 });
  kit.box("brass", [0.06, 0.009, 0.012], [sink + 0.04, 1, -0.22], { radius: 0.003 });
  // Wall units with a light strip tucked under their back edge
  kit.box("lacquer", [run, 0.8, 0.32], [mid, 1.86, back + 0.16]);
  // Dark board behind the doors, so the 3 mm between them reads as a crisp shadow.
  kit.box("slatBacking", [run, 0.8, 0.008], [mid, 1.86, back + 0.324]);
  fronts(kit, "oakPanel", left, tall, 1.46, 2.26, back + 0.34, small ? 3 : 4, 1, 0.007);
  kit.box("ledWarm", [run - 0.1, 0.012, 0.02], [mid, 1.452, back + 0.24]);
  kit.card("warmWash", run, 0.55, [mid, 1.18, back + 0.018], [0, 0, Math.PI]);
  // Slim cornice, and end panels that hide the carcasses
  kit.box("lacquer", [right - left + 0.004, 0.022, 0.38], [0, 2.272, back + 0.19]);
  kit.box("oakPanel", [0.018, 0.8, 0.345], [left - 0.002, 1.86, back + 0.175]);
  // Tall bank: oven tower and, where there is room, an integrated fridge
  kit.box("lacquer", [right - tall, 2.16, 0.56], [(tall + right) / 2, 1.18, -0.04]);
  kit.box("bronze", [right - tall - 0.01, 2.14, 0.02], [(tall + right) / 2, 1.18, 0.25]);
  fronts(kit, "lacquer", tall, tall + 0.6, 0.1, 0.72, 0.27, 1);
  kit.box("blackGlass", [0.594, 0.585, 0.024], [tall + 0.3, 1.02, 0.27]);
  kit.box("blackGlass", [0.594, 0.375, 0.024], [tall + 0.3, 1.51, 0.27]);
  // Slim metal frame round the pair of ovens
  for (const y of [0.722, 1.3175, 1.7]) kit.box("steel", [0.6, 0.01, 0.03], [tall + 0.3, y, 0.272]);
  for (const x of [0.005, 0.595]) kit.box("steel", [0.01, 0.988, 0.03], [tall + x, 1.211, 0.272]);
  for (const y of [1.25, 1.65]) {
    kit.rod("steel", 0.008, 0.46, [tall + 0.3, y, 0.312], { rot: [0, 0, Math.PI / 2], sides: 14 });
    for (const x of [0.1, 0.5]) kit.box("steel", [0.012, 0.012, 0.034], [tall + x, y, 0.295]);
  }
  fronts(kit, "lacquer", tall, tall + 0.6, 1.708, 2.26, 0.27, 1);
  if (right - tall > 0.9) {
    fronts(kit, "lacquer", tall + 0.62, right, 0.1, 2.26, 0.27, 1, 2);
    for (const [y, h] of [[0.86, 0.5], [1.5, 0.5]]) {
      kit.rod("brass", 0.008, h, [tall + 0.68, y, 0.318], { sides: 14 });
      for (const end of [-1, 1]) kit.box("brass", [0.012, 0.012, 0.036], [tall + 0.68, y + end * h * 0.42, 0.3]);
    }
  }
  // Things in use, in the space between hob and sink
  const free = (hob + hobWidth / 2 + sink - basin / 2) / 2;
  kit.box("oakPanel", [0.26, 0.38, 0.018], [free + 0.1, 1.09, -0.255], { rot: [-0.13, 0, 0], radius: 0.008 });
  kit.box("worktop", [0.2, 0.28, 0.014], [free + 0.16, 1.04, -0.215], { rot: [-0.15, 0, 0], radius: 0.006 });
  vessel(kit, "clay", [[0.05, 0], [0.056, 0.02], [0.056, 0.13], [0.052, 0.14]], [free - 0.1, 0.9, -0.2]);
  for (const [x, z, lean] of [[-0.015, 0, 0.14], [0.012, 0.012, -0.1], [0.004, -0.018, 0.03]]) {
    kit.rod("oakPanel", 0.006, 0.26, [free - 0.1 + x - lean * 0.1, 1.06, -0.2 + z], { rot: [0, 0, lean], sides: 8 });
    kit.soft("oakPanel", [0.045, 0.07, 0.01], [free - 0.1 + x - lean * 0.24, 1.2, -0.2 + z], { rot: [0, 0, lean], radius: 0.004, crown: 0.002 });
  }
  bottle(kit, "leaf", [tall - 0.06, 0.9, -0.24], 0.27, 0.03);
  if (!small) {
    bottle(kit, "clay", [tall - 0.14, 0.9, -0.25], 0.22, 0.028);
    // Kettle beside the hob
    kit.turned("steel", [[0.001, 0], [0.08, 0], [0.085, 0.01], [0.07, 0.15], [0.05, 0.18], [0.001, 0.185]], [left + 0.17, 0.9, -0.14], { sides: 32 });
    kit.tube("wallCap", [[left + 0.17, 1.075, -0.2], [left + 0.17, 1.14, -0.17], [left + 0.17, 1.14, -0.09], [left + 0.17, 1.065, -0.075]], 0.008);
  }
}

function barStool(kit: Kit, x: number, z: number) {
  kit.place([x, 0, z], Math.PI, () => {
    for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      kit.rod("bronze", 0.011, 0.66, [sx * 0.17, 0.33, sz * 0.16], { sides: 10, rot: [sz * 0.05, 0, -sx * 0.05] });
    }
    // Foot rail all the way round
    kit.tube("brass", [[-0.18, 0.24, -0.17], [0.18, 0.24, -0.17], [0.18, 0.24, 0.17], [-0.18, 0.24, 0.17]], 0.007, { closed: true });
    kit.soft("boucle", [0.44, 0.1, 0.42], [0, 0.7, 0], { radius: 0.045, crown: 0.018, seed: x });
    // Curved back wrapping round the sitter
    for (const side of [-1, 0, 1]) {
      kit.soft("boucle", [0.18, 0.2, 0.06], [side * 0.145, 0.88, -0.19 + Math.abs(side) * 0.035], { rot: [-0.06, -side * 0.45, 0], radius: 0.029, crown: 0.01, seed: side });
    }
  });
}

/** Rods holding something up, from `y` to the ceiling. */
function hangers(kit: Kit, material: MaterialName, spots: [x: number, z: number][], y: number, ceiling: number, radius = 0.003) {
  for (const [x, z] of spots) {
    kit.rod(material, radius, ceiling - y, [x, (ceiling + y) / 2, z], { sides: 6 });
    kit.rod(material, 0.03, 0.02, [x, ceiling - 0.01, z], { sides: 20 });
  }
}

/** Waterfall stone island with a fluted oak front, seating and a linear pendant. */
function kitchenIsland(kit: Kit, { height }: Space) {
  const half = 1.1;
  kit.box("wallCap", [2.08, 0.1, 0.6], [0, 0.05, -0.08]);
  kit.box("bronze", [2.1, 0.76, 0.62], [0, 0.48, -0.09]);
  fluted(kit, -half + 0.05, half - 0.05, 0.1, 0.86, 0.23);
  kit.place([0, 0, 0], Math.PI, () => fronts(kit, "lacquer", -half + 0.05, half - 0.05, 0.1, 0.8, 0.41, 4));
  kit.box("worktop", [half * 2, 0.04, 0.92], [0, 0.88, 0], { radius: 0.004 });
  for (const side of [-1, 1]) kit.box("worktop", [0.04, 0.86, 0.92], [side * (half - 0.02), 0.43, 0]);
  for (const x of [-0.68, 0, 0.68]) barStool(kit, x, 0.62);
  // Fruit bowl, and a tray with a plant and glasses
  vessel(kit, "ceramic", [[0.06, 0], [0.07, 0.008], [0.14, 0.05], [0.175, 0.085]], [0.52, 0.9, -0.05], 0.007, 40);
  for (const [x, y, z, r] of [[-0.05, 0.05, 0.02, 0.038], [0.04, 0.052, 0.045, 0.04], [0.035, 0.05, -0.045, 0.037], [-0.03, 0.052, -0.055, 0.036], [0, 0.1, 0, 0.038]]) {
    kit.ball("leaf", r, [0.52 + x, 0.9 + y, -0.05 + z]);
  }
  tray(kit, [-0.52, 0.9, -0.1], 0.46, 0.28);
  plantInVase(kit, [-0.62, 0.908, -0.12], 0.9);
  for (const [x, z] of [[-0.44, -0.16], [-0.36, -0.1], [-0.44, -0.04]]) tumbler(kit, [x, 0.908, z]);
  // Linear pendant
  kit.box("bronze", [1.6, 0.04, 0.045], [0, 1.86, 0], { radius: 0.006 });
  kit.box("ledWarm", [1.54, 0.008, 0.026], [0, 1.838, 0]);
  hangers(kit, "bronze", [[-0.6, 0], [0.6, 0]], 1.88, height);
}

function diningTable(kit: Kit) {
  kit.box("oakPanel", [2, 0.04, 0.96], [0, 0.73, 0], { radius: 0.015 });
  kit.box("oakPanel", [1.5, 0.05, 0.06], [0, 0.685, 0]);
  for (const side of [-1, 1]) {
    for (const lean of [-1, 1]) {
      kit.box("bronze", [0.05, 0.74, 0.03], [side * 0.72, 0.36, lean * 0.17], { rot: [lean * 0.42, 0, 0], radius: 0.006 });
    }
  }
  // Linen runner falling over both ends, places for four and a centrepiece
  const top = 0.7505;
  for (const end of [-1, 1]) kit.drape("linen", { width: 0.3, length: 1, hang: [0, 0, 0.17], round: 0.02, loose: 0.0015, seed: end }, [0, top + 0.001, 0], [0, (end * Math.PI) / 2, 0]);
  for (const x of [-0.6, 0.6]) {
    for (const side of [-1, 1]) placeSetting(kit, [x, top, side * 0.31], side > 0 ? 0 : Math.PI);
  }
  plantInVase(kit, [0.02, top + 0.004, 0], 1.05, 8);
  for (const [x, h] of [[-0.26, 0.12], [-0.19, 0.08], [0.27, 0.1]]) {
    kit.rod("brass", 0.045, 0.008, [x, top + 0.008, 0.02], { sides: 28 });
    candle(kit, [x, top + 0.012, 0.02], h);
  }
}

function pendantCluster(kit: Kit, lift: number, { height }: Space) {
  const top = height - lift;
  const globes: [number, number, number, number][] = [[-0.34, 0.06, 0, 0.1], [0, -0.05, -0.16, 0.13], [0.34, 0.05, 0.08, 0.09]];
  kit.box("brass", [0.9, 0.025, 0.1], [0, top - 0.012, 0], { radius: 0.008 });
  for (const [x, z, y, r] of globes) {
    kit.rod("brass", 0.004, top - y - r, [x, (top + y + r) / 2, z], { sides: 8 });
    kit.rod("brass", 0.034, 0.05, [x, y + r, z], { top: 0.024 });
    kit.ball("opalGlow", r, [x, y, z]);
  }
}

/** Seam cord running round a cushion of this size, at height `y`. */
function piping(kit: Kit, material: MaterialName, [w, d]: [number, number], [x, y, z]: Vec3, radius: number) {
  const [a, b, c] = [w / 2, d / 2, radius * 0.3];
  const corners: Vec3[] = [];
  for (const [sx, sz] of [[1, 1], [1, -1], [-1, -1], [-1, 1]]) {
    const [along, into]: Vec3[] = [[x + sx * a, y, z + sz * (b - radius)], [x + sx * (a - radius), y, z + sz * b]];
    const round: Vec3 = [x + sx * (a - c), y, z + sz * (b - c)];
    corners.push(...(sx === sz ? [into, round, along] : [along, round, into]));
  }
  kit.tube(material, corners, 0.0045, { closed: true, sides: 6 });
}

/** Low modular sofa, facing +Z. */
function sofa(kit: Kit) {
  kit.box("wallCap", [2.5, 0.08, 0.76], [0, 0.04, 0]);
  kit.soft("linen", [2.66, 0.24, 0.94], [0, 0.2, 0.01], { radius: 0.04, crown: 0.004 });
  kit.soft("linen", [2.4, 0.52, 0.2], [0, 0.5, -0.39], { radius: 0.07, crown: 0.012, seed: 3 });
  for (const side of [-1, 1]) kit.soft("linen", [0.21, 0.42, 0.98], [side * 1.24, 0.41, 0], { radius: 0.075, crown: 0.012, seed: side });
  for (const x of [-0.57, 0.57]) {
    kit.soft("linen", [1.135, 0.2, 0.8], [x, 0.41, 0.09], { radius: 0.06, crown: 0.035, seed: x * 9 });
    piping(kit, "linen", [1.14, 0.805], [x, 0.475, 0.09], 0.06);
    kit.soft("linen", [1.1, 0.42, 0.2], [x, 0.7, -0.22], { radius: 0.085, crown: 0.045, rot: [-0.17, x * 0.03, 0], seed: x * 5 });
  }
  kit.pillow("slate", [0.5, 0.48, 0.2], [-0.92, 0.75, 0.02], [-0.3, 0.32, 0.1]);
  kit.pillow("boucle", [0.44, 0.42, 0.17], [-0.6, 0.72, 0.12], [-0.36, 0.12, -0.12], 2);
  kit.pillow("bedding", [0.5, 0.48, 0.2], [0.92, 0.75, 0], [-0.3, -0.34, -0.1], 4);
  kit.pillow("slate", [0.56, 0.32, 0.15], [0.68, 0.68, 0.15], [-0.42, -0.16, 0.05], 6);
  // Throw over one arm
  kit.drape("boucle", { width: 0.225, length: 0.46, hang: [0.1, 0.36, 0], round: 0.07, loose: 0.004, seed: 2 }, [1.24, 0.637, -0.12]);
}

/** Flat woven rug with a bound edge, centred on [x, z]. */
function rugAt(kit: Kit, w: number, d: number, [x, z]: [number, number] = [0, 0], border = 0.09) {
  kit.box("rugEdge", [w, 0.013, d], [x, 0.0075, z]);
  kit.box("rug", [w - border, 0.015, d - border], [x, 0.0085, z]);
}

/** Bed facing +Z with a wide channelled headboard, lit from behind. The wall is at its back. */
function bed(kit: Kit, width: number, headboard: number, { left, right }: Space) {
  const back = -1.13;
  // Kept clear of the side walls, however narrow the room.
  const from = -Math.min(headboard / 2, left - 0.04);
  const wide = Math.min(headboard / 2, right - 0.04) - from;
  const mid = from + wide / 2;
  const count = Math.round(wide / 0.24);
  kit.box("bronze", [wide - 0.06, 1.08, 0.03], [mid, 0.6, back + 0.02]);
  for (let i = 0; i < count; i++) {
    const w = wide / count;
    kit.soft("boucle", [w - 0.004, 1.02, 0.09], [from + (i + 0.5) * w, 0.65, back + 0.08], { radius: 0.035, crown: 0.012, seed: i % 2 });
  }
  kit.box("ledWarm", [wide - 0.12, 0.014, 0.016], [mid, 1.15, back + 0.022]);
  kit.card("warmWash", wide + 0.2, 0.9, [mid, 1.6, back + 0.045]);
  // Rug reaching out past the bed on both sides
  const reach = Math.min(0.7, left - width / 2 - 0.25, right - width / 2 - 0.25);
  if (reach > 0.3) rugAt(kit, width + reach * 2, 2.1, [0, 0.62]);
  // Base and mattress
  kit.box("wallCap", [width - 0.2, 0.1, 1.8], [0, 0.05, 0]);
  kit.soft("boucle", [width + 0.08, 0.22, 2.08], [0, 0.21, 0.02], { radius: 0.045, crown: 0.004 });
  kit.soft("bedding", [width, 0.24, 2], [0, 0.42, 0.02], { radius: 0.07, crown: 0.012 });
  piping(kit, "linen", [width + 0.002, 2.002], [0, 0.5, 0.02], 0.07);
  // Duvet falling over three sides, turned back at the pillows, with a throw across the foot
  kit.drape("bedding", { width: width + 0.1, length: 1.345, hang: [0.34, 0.34, 0.34], round: 0.07, loose: 0.013, seed: 1 }, [0, 0.558, -0.26]);
  kit.soft("bedding", [width + 0.11, 0.055, 0.34], [0, 0.585, -0.2], { radius: 0.026, crown: 0.012, seed: 7 });
  kit.box("linen", [width + 0.05, 0.003, 0.03], [0, 0.6225, -0.1], { rot: [0.05, 0, 0] });
  kit.drape("slate", { width: width + 0.158, length: 0.5, hang: [0.4, 0.4, 0], round: 0.08, loose: 0.008, seed: 5 }, [0, 0.589, 0.38]);
  const heads = width > 1.2 ? [-1, 1] : [0];
  for (const side of heads) {
    const x = (side * width) / 4;
    kit.pillow("bedding", [0.72, 0.48, 0.2], [x, 0.79, -0.84], [-0.4, 0, 0], side + 2);
    kit.pillow("linen", [0.64, 0.44, 0.18], [x, 0.76, -0.68], [-0.5, side * 0.05, 0], side + 5);
    if (heads.length > 1) kit.pillow("boucle", [0.42, 0.4, 0.16], [x * 0.92, 0.76, -0.53], [-0.55, side * 0.08, side * 0.06], side + 8);
  }
  kit.pillow("slate", [Math.min(0.7, width * 0.55), 0.3, 0.16], [0, 0.735, -0.4], [-0.6, 0, 0], 3);
}

function nightstand(kit: Kit) {
  // Drawers held in an oak case on slim brass legs
  for (const x of [-0.21, 0.21]) for (const z of [-0.16, 0.16]) kit.rod("brass", 0.009, 0.15, [x, 0.075, z], { sides: 12 });
  kit.box("oakPanel", [0.5, 0.38, 0.4], [0, 0.33, 0], { radius: 0.006 });
  kit.box("slatBacking", [0.47, 0.34, 0.006], [0, 0.33, 0.2]);
  fronts(kit, "lacquer", -0.235, 0.235, 0.165, 0.495, 0.21, 1, 2, 0.008);
  for (const y of [0.31, 0.475]) kit.box("brass", [0.12, 0.008, 0.014], [0, y, 0.225], { radius: 0.003 });
  kit.rod("brass", 0.06, 0.015, [-0.1, 0.528, -0.06], { sides: 28 });
  kit.rod("brass", 0.008, 0.2, [-0.1, 0.63, -0.06], { sides: 10 });
  kit.ball("opalGlow", 0.085, [-0.1, 0.78, -0.06]);
  books(kit, [0.12, 0.52, 0.07], 0.25, 2, 0.8);
  vessel(kit, "clay", [[0.02, 0], [0.036, 0.03], [0.03, 0.075], [0.014, 0.1], [0.017, 0.11]], [0.15, 0.52, -0.12]);
  foliage(kit, [0.15, 0.62, -0.12], { stems: 4, height: 0.17, spread: 0.08, leaf: 0.045, seed: 6 });
}

function wardrobe(kit: Kit) {
  kit.box("wallCap", [1.78, 0.08, 0.5], [0, 0.04, -0.03]);
  kit.box("oakPanel", [1.8, 2.3, 0.54], [0, 1.23, -0.03]);
  kit.box("bronze", [1.78, 2.28, 0.02], [0, 1.23, 0.25]);
  // Tall doors with loft doors above, each with a slim raised edge and a full-length pull
  const y = 1.9;
  fronts(kit, "oakPanel", -0.9, 0.9, 0.08, y, 0.27, 4, 1, 0.007);
  fronts(kit, "oakPanel", -0.9, 0.9, y, 2.38, 0.27, 4, 1, 0.007);
  for (let i = 0; i < 4; i++) {
    const x = -0.675 + i * 0.45;
    for (const [y0, y1] of [[0.12, y - 0.04], [y + 0.04, 2.34]]) {
      for (const side of [-1, 1]) {
        kit.box("oakPanel", [0.014, y1 - y0, 0.008], [x + side * 0.178, (y0 + y1) / 2, 0.284]);
        kit.box("oakPanel", [0.342, 0.014, 0.008], [x, side > 0 ? y1 - 0.007 : y0 + 0.007, 0.2842]);
      }
    }
    const meet = i % 2 ? -1 : 1;
    kit.rod("brass", 0.0075, 1.1, [x + meet * 0.2, 1.1, 0.306], { sides: 14 });
    for (const end of [0.62, 1.58]) kit.box("brass", [0.01, 0.01, 0.03], [x + meet * 0.2, end, 0.292]);
  }
  kit.box("oakPanel", [1.83, 0.03, 0.6], [0, 2.395, -0.01], { radius: 0.004 });
}

function outdoorChair(kit: Kit, withTable: boolean) {
  for (const side of [-1, 1]) {
    kit.box("oakPanel", [0.05, 0.022, 0.74], [side * 0.36, 0.58, 0], { radius: 0.009 });
    for (const z of [-0.33, 0.33]) kit.rod("bronze", 0.014, 0.57, [side * 0.36, 0.285, z], { sides: 14 });
    kit.box("bronze", [0.022, 0.022, 0.66], [side * 0.36, 0.26, 0]);
    // Cord woven between the frame's rails
    for (let i = 0; i < 9; i++) kit.rod("linen", 0.004, 0.31, [side * 0.36, 0.415, -0.28 + i * 0.07], { sides: 6 });
  }
  for (const z of [-0.33, 0.33]) kit.box("bronze", [0.72, 0.022, 0.022], [0, 0.26, z]);
  for (let i = 0; i < 6; i++) kit.box("oakPanel", [0.7, 0.014, 0.07], [0, 0.275, -0.27 + i * 0.108]);
  for (let i = 0; i < 9; i++) kit.rod("linen", 0.004, 0.5, [-0.28 + i * 0.07, 0.52, -0.345], { sides: 6, rot: [-0.18, 0, 0] });
  kit.rod("bronze", 0.013, 0.72, [0, 0.77, -0.39], { sides: 12, rot: [0, 0, Math.PI / 2] });
  for (const side of [-1, 1]) kit.rod("bronze", 0.013, 0.26, [side * 0.355, 0.66, -0.365], { sides: 12, rot: [-0.18, 0, 0] });
  kit.soft("linen", [0.66, 0.15, 0.64], [0, 0.355, 0.01], { radius: 0.05, crown: 0.025 });
  piping(kit, "linen", [0.665, 0.645], [0, 0.4, 0.01], 0.05);
  kit.soft("linen", [0.64, 0.42, 0.15], [0, 0.61, -0.25], { radius: 0.06, crown: 0.03, rot: [-0.18, 0, 0], seed: 4 });
  kit.pillow("slate", [0.46, 0.3, 0.13], [0.03, 0.57, -0.1], [-0.35, 0.08, 0.05], 3);
  if (!withTable) return;
  // Round side table with a drink and something to read
  kit.place([-0.62, 0, 0.04], 0.4, () => {
    kit.rod("bronze", 0.14, 0.014, [0, 0.007, 0], { sides: 36 });
    kit.rod("bronze", 0.014, 0.42, [0, 0.22, 0], { sides: 16 });
    kit.turned("worktop", [[0.001, 0], [0.21, 0], [0.218, 0.008], [0.216, 0.02], [0.001, 0.02]], [0, 0.43, 0], { sides: 48 });
    books(kit, [-0.06, 0.45, -0.05], 0.3, 2, 0.8);
    tumbler(kit, [0.09, 0.45, 0.07], 0.1);
  });
}

function floorLamp(kit: Kit) {
  kit.turned("bronze", [[0.001, 0], [0.155, 0], [0.155, 0.014], [0.03, 0.026], [0.012, 0.05]], [0, 0, 0], { sides: 40 });
  kit.rod("bronze", 0.011, 1.45, [0, 0.74, 0]);
  kit.rod("opalGlow", 0.19, 0.26, [0, 1.56, 0], { top: 0.15, sides: 36 });
  for (const [y, r] of [[1.43, 0.191], [1.69, 0.151]]) kit.turned("brass", [[r, -0.004], [r + 0.0015, 0], [r, 0.004]], [0, y, 0], { sides: 40 });
  // Pull cord
  kit.rod("brass", 0.0015, 0.12, [0.07, 1.37, 0.05], { sides: 5 });
  kit.ball("brass", 0.008, [0.07, 1.305, 0.05]);
}

/** Books, a tray and flowers for the coffee table, whose top is 0.49 m up. */
function coffeeTableTop(kit: Kit) {
  books(kit, [-0.24, 0.492, 0.12], 0.5, 3, 1.25);
  vessel(kit, "ceramic", [[0.02, 0], [0.05, 0.012], [0.062, 0.03]], [-0.24, 0.586, 0.12], 0.004);
  tray(kit, [0.2, 0.492, -0.08], 0.38, 0.26, "bronze");
  plantInVase(kit, [0.27, 0.5, -0.11], 0.85, 12);
  candle(kit, [0.11, 0.5, -0.04], 0.1);
  candle(kit, [0.12, 0.5, -0.13], 0.07);
}

/** Lamp, books and vases along the media console, whose top is 0.68 m up. */
function consoleTop(kit: Kit) {
  const top = 0.681;
  books(kit, [-0.35, top, 0.02], 0.1, 3, 1.1);
  kit.ball("clay", 0.045, [-0.35, top + 0.14, 0.02]);
  plantInVase(kit, [-0.85, top, 0], 1.35, 5);
  vessel(kit, "ceramic", [[0.04, 0], [0.075, 0.06], [0.07, 0.15], [0.03, 0.22], [0.03, 0.27], [0.036, 0.28]], [0.35, top, 0.03]);
  vessel(kit, "slate", [[0.035, 0], [0.06, 0.04], [0.055, 0.1], [0.025, 0.14], [0.03, 0.15]], [0.51, top, -0.03]);
  kit.turned("clay", [[0.001, 0], [0.06, 0], [0.095, 0.08], [0.09, 0.17], [0.03, 0.25], [0.016, 0.27], [0.001, 0.27]], [0.92, top, 0], { sides: 36 });
  kit.rod("opalGlow", 0.14, 0.2, [0.92, top + 0.38, 0], { top: 0.11, sides: 36 });
}

/** Sculpted furniture drawn from CC0 models instead of parts. */
export const MODELS: Record<string, { id: string; turn?: number }> = {
  "coffee-table": { id: "coffee_table_round_01" },
  "dining-chair": { id: "dining_chair_02" },
  armchair: { id: "mid_century_lounge_chair" },
  "media-console": { id: "modern_wooden_cabinet" },
  plant: { id: "potted_plant_01" },
};

const CATALOG: Record<string, (kit: Kit, space: Space, item: FurnitureItem) => void> = {
  sofa,
  rug: (kit) => rugAt(kit, 3.7, 2.8),
  "dining-rug": (kit) => rugAt(kit, 3.2, 2.5, [0, 0], 0.1),
  "floor-lamp": floorLamp,
  "kitchen-counter": (kit) => kitchenCounter(kit, COUNTERS["kitchen-counter"]),
  "kitchen-counter-compact": (kit) => kitchenCounter(kit, COUNTERS["kitchen-counter-compact"]),
  "kitchen-island": kitchenIsland,
  "dining-table": diningTable,
  "pendant-light": (kit, space, item) => pendantCluster(kit, item.position[1], space),
  "bed-king": (kit, space) => bed(kit, 1.86, 3.5, space),
  "bed-queen": (kit, space) => bed(kit, 1.62, 3.2, space),
  "bed-single": (kit, space) => bed(kit, 0.94, 1.1, space),
  nightstand,
  wardrobe,
  vanity,
  toilet,
  shower,
  "outdoor-chair": (kit) => outdoorChair(kit, true),
  "outdoor-chair-compact": (kit) => outdoorChair(kit, false),
  "coffee-table": coffeeTableTop,
  "media-console": consoleTop,
};

export const isKnownAsset = (type: string) => type in CATALOG || type in MODELS;

/**
 * Adds every generated piece. Unknown types are skipped, so an old viewer survives a new plan.
 * With the plan given, pieces reach its walls and ceiling and never pass through them.
 */
export function addFurniture(kit: Kit, items: FurnitureItem[], plan?: FloorPlanTemplate) {
  for (const item of items) {
    const draw = CATALOG[item.assetType];
    if (!draw) continue;
    const space = spaceAround(item, plan?.walls ?? []);
    if (plan) space.height = ceilingOver(plan, [item.position[0], item.position[2]]);
    kit.place(item.position, item.rotationY, () => draw(kit, space, item));
  }
}
