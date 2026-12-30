import type { FurnitureItem, Vec3 } from "@/types/project";
import type { Kit, MaterialName } from "./kit";

const CEILING = 2.7;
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

/** One wall run: base units with a Gola channel, stone top, lit wall units and a tall bank. */
function kitchenCounter(kit: Kit) {
  const [left, tall, right] = [-2, 0.8, 2];
  const back = -0.32;
  const run = tall - left;
  const mid = (left + tall) / 2;
  kit.box("wallCap", [right - left, 0.1, 0.5], [0, 0.05, -0.05]);
  // Base units
  kit.box("bronze", [run, 0.77, 0.56], [mid, 0.485, -0.04]);
  fronts(kit, "lacquer", left, left + 1.4, 0.1, 0.8, 0.26, 2, 3);
  fronts(kit, "lacquer", left + 1.4, tall, 0.1, 0.8, 0.26, 2);
  kit.box("marble", [run, 0.03, 0.62], [mid, 0.885, -0.01], { radius: 0.004 });
  kit.box("marble", [run, 0.56, 0.015], [mid, 1.18, back + 0.008]);
  // Hob, sink and tap
  kit.box("blackGlass", [0.76, 0.008, 0.5], [left + 0.75, 0.904, 0]);
  kit.box("bronze", [0.56, 0.006, 0.4], [tall - 0.65, 0.902, 0.02]);
  kit.box("wallCap", [0.52, 0.008, 0.36], [tall - 0.65, 0.904, 0.02]);
  kit.rod("brass", 0.014, 0.32, [tall - 0.65, 1.06, -0.22]);
  kit.rod("brass", 0.011, 0.2, [tall - 0.65, 1.215, -0.13], { rot: [Math.PI / 2, 0, 0] });
  // Wall units with a light strip tucked under their back edge
  kit.box("lacquer", [run, 0.8, 0.32], [mid, 1.86, back + 0.16]);
  // Dark board behind the doors, so the 3 mm between them reads as a crisp shadow.
  kit.box("slatBacking", [run, 0.8, 0.008], [mid, 1.86, back + 0.324]);
  fronts(kit, "oakPanel", left, tall, 1.46, 2.26, back + 0.34, 4, 1, 0.003);
  kit.box("ledWarm", [run - 0.1, 0.012, 0.02], [mid, 1.452, back + 0.24]);
  kit.card("warmWash", run, 0.55, [mid, 1.18, back + 0.018], [0, 0, Math.PI]);
  // Tall bank: oven tower and integrated fridge
  kit.box("lacquer", [right - tall, 2.16, 0.56], [(tall + right) / 2, 1.18, -0.04]);
  kit.box("bronze", [right - tall - 0.01, 2.14, 0.02], [(tall + right) / 2, 1.18, 0.25]);
  fronts(kit, "lacquer", tall, tall + 0.6, 0.1, 0.72, 0.27, 1);
  kit.box("blackGlass", [0.594, 0.585, 0.024], [tall + 0.3, 1.02, 0.27]);
  kit.box("blackGlass", [0.594, 0.375, 0.024], [tall + 0.3, 1.51, 0.27]);
  // Slim metal frame round the pair of ovens
  for (const y of [0.722, 1.3175, 1.7]) kit.box("steel", [0.6, 0.01, 0.03], [tall + 0.3, y, 0.272]);
  for (const x of [0.005, 0.595]) kit.box("steel", [0.01, 0.988, 0.03], [tall + x, 1.211, 0.272]);
  for (const y of [1.25, 1.65]) kit.box("steel", [0.46, 0.014, 0.02], [tall + 0.3, y, 0.305]);
  fronts(kit, "lacquer", tall, tall + 0.6, 1.708, 2.26, 0.27, 1);
  fronts(kit, "lacquer", tall + 0.62, right, 0.1, 2.26, 0.27, 1, 2);
  // Things left out
  kit.rod("ceramic", 0.05, 0.14, [left + 1.35, 0.97, -0.18], { top: 0.06 });
  kit.box("oakPanel", [0.3, 0.4, 0.02], [left + 1.62, 1.1, -0.24], { rot: [-0.14, 0, 0], radius: 0.008 });
}

function barStool(kit: Kit, x: number, z: number) {
  kit.place([x, 0, z], Math.PI, () => {
    for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      kit.rod("bronze", 0.011, 0.66, [sx * 0.17, 0.33, sz * 0.16], { sides: 8, rot: [sz * 0.05, 0, -sx * 0.05] });
    }
    kit.box("bronze", [0.34, 0.014, 0.014], [0, 0.24, 0.17]);
    kit.box("boucle", [0.43, 0.09, 0.4], [0, 0.7, 0], { radius: 0.04 });
    kit.box("boucle", [0.43, 0.2, 0.06], [0, 0.87, -0.18], { radius: 0.03 });
  });
}

/** Waterfall stone island with a fluted oak front, seating and a linear pendant. */
function kitchenIsland(kit: Kit) {
  const half = 1.1;
  kit.box("wallCap", [2.08, 0.1, 0.6], [0, 0.05, -0.08]);
  kit.box("bronze", [2.1, 0.76, 0.62], [0, 0.48, -0.09]);
  fluted(kit, -half + 0.05, half - 0.05, 0.1, 0.86, 0.23);
  kit.place([0, 0, 0], Math.PI, () => fronts(kit, "lacquer", -half + 0.05, half - 0.05, 0.1, 0.8, 0.41, 4));
  kit.box("marble", [half * 2, 0.04, 0.92], [0, 0.88, 0], { radius: 0.004 });
  for (const side of [-1, 1]) kit.box("marble", [0.04, 0.86, 0.92], [side * (half - 0.02), 0.43, 0]);
  for (const x of [-0.68, 0, 0.68]) barStool(kit, x, 0.62);
  kit.rod("ceramic", 0.14, 0.07, [0.5, 0.935, -0.05], { top: 0.18, sides: 28 });
  // Linear pendant
  kit.box("bronze", [1.6, 0.04, 0.045], [0, 1.86, 0], { radius: 0.006 });
  kit.box("ledWarm", [1.54, 0.008, 0.026], [0, 1.838, 0]);
  for (const x of [-0.6, 0.6]) kit.rod("bronze", 0.003, CEILING - 1.88, [x, (CEILING + 1.88) / 2, 0], { sides: 6 });
}

function diningTable(kit: Kit) {
  kit.box("oakPanel", [2, 0.04, 0.96], [0, 0.73, 0], { radius: 0.015 });
  for (const side of [-1, 1]) {
    for (const lean of [-1, 1]) {
      kit.box("bronze", [0.05, 0.74, 0.03], [side * 0.72, 0.36, lean * 0.17], { rot: [lean * 0.42, 0, 0] });
    }
  }
  kit.rod("ceramic", 0.06, 0.2, [0.1, 0.85, 0], { top: 0.035 });
  kit.rod("slate", 0.14, 0.035, [-0.22, 0.768, 0.02], { top: 0.17, sides: 28 });
}

function pendantCluster(kit: Kit, lift: number) {
  const top = CEILING - lift;
  const globes: [number, number, number, number][] = [[-0.34, 0.06, 0, 0.1], [0, -0.05, -0.16, 0.13], [0.34, 0.05, 0.08, 0.09]];
  kit.box("brass", [0.9, 0.025, 0.1], [0, top - 0.012, 0], { radius: 0.008 });
  for (const [x, z, y, r] of globes) {
    kit.rod("brass", 0.004, top - y - r, [x, (top + y + r) / 2, z], { sides: 8 });
    kit.rod("brass", 0.034, 0.05, [x, y + r, z], { top: 0.024 });
    kit.ball("opalGlow", r, [x, y, z]);
  }
}

/** Low modular sofa with a chaise, facing +Z. */
function sofa(kit: Kit) {
  kit.box("wallCap", [2.5, 0.08, 0.76], [0, 0.04, 0]);
  const parts: [Vec3, Vec3, number][] = [
    [[2.7, 0.24, 0.98], [0, 0.2, 0], 0.05],
    [[2.7, 0.46, 0.2], [0, 0.5, -0.4], 0.08],
    [[0.2, 0.36, 0.98], [-1.25, 0.42, 0], 0.07],
    [[0.2, 0.36, 0.98], [1.25, 0.42, 0], 0.07],
    [[1.13, 0.2, 0.76], [-0.575, 0.41, 0.1], 0.07],
    [[1.13, 0.2, 0.76], [0.575, 0.41, 0.1], 0.07],
  ];
  for (const [size, at, radius] of parts) kit.box("linen", size, at, { radius });
  for (const x of [-0.575, 0.575]) kit.box("linen", [1.08, 0.4, 0.2], [x, 0.68, -0.22], { radius: 0.09, rot: [-0.16, 0, 0] });
  kit.pillow("slate", [0.5, 0.48, 0.2], [-0.9, 0.73, 0], [-0.3, 0.32, 0.1]);
  kit.pillow("boucle", [0.44, 0.42, 0.17], [-0.6, 0.7, 0.1], [-0.36, 0.12, -0.12], 2);
  kit.pillow("slate", [0.5, 0.48, 0.2], [0.9, 0.73, 0], [-0.3, -0.34, -0.14], 4);
  kit.box("slate", [0.56, 0.025, 0.8], [0.42, 0.522, 0.1], { radius: 0.01 });
}

/** Bed facing +Z with a wide channelled headboard, lit from behind. The wall is at its back. */
function bed(kit: Kit, width: number, headboard: number) {
  const back = -1.13;
  const channel = 0.24;
  const count = Math.round(headboard / channel);
  kit.box("bronze", [headboard - 0.06, 1.08, 0.03], [0, 0.6, back + 0.02]);
  for (let i = 0; i < count; i++) {
    const w = headboard / count;
    kit.box("boucle", [w - 0.006, 1.02, 0.09], [(i + 0.5) * w - headboard / 2, 0.65, back + 0.08], { radius: 0.03 });
  }
  kit.box("ledWarm", [headboard - 0.12, 0.014, 0.016], [0, 1.15, back + 0.022]);
  kit.card("warmWash", headboard + 0.2, 0.9, [0, 1.6, back + 0.045]);
  // Base, mattress and layered bedding
  kit.box("wallCap", [width - 0.2, 0.1, 1.8], [0, 0.05, 0]);
  kit.box("boucle", [width + 0.08, 0.22, 2.08], [0, 0.21, 0.02], { radius: 0.05 });
  kit.box("bedding", [width, 0.24, 2], [0, 0.42, 0.02], { radius: 0.08 });
  kit.box("bedding", [width + 0.1, 0.1, 1.38], [0, 0.545, 0.36], { radius: 0.05 });
  kit.box("bedding", [width + 0.11, 0.07, 0.28], [0, 0.592, -0.24], { radius: 0.034 });
  kit.box("slate", [width + 0.12, 0.035, 0.62], [0, 0.6, 0.66], { radius: 0.016 });
  for (const side of [-1, 1]) {
    const x = (side * width) / 4;
    kit.pillow("bedding", [0.72, 0.48, 0.2], [x, 0.79, -0.84], [-0.4, 0, 0], side + 2);
    kit.pillow("linen", [0.64, 0.44, 0.18], [x, 0.76, -0.68], [-0.5, side * 0.05, 0], side + 5);
  }
  kit.pillow("slate", [0.7, 0.3, 0.16], [0, 0.72, -0.5], [-0.55, 0, 0], 3);
}

function nightstand(kit: Kit) {
  kit.box("oakPanel", [0.48, 0.36, 0.4], [0, 0.34, 0], { radius: 0.006 });
  fronts(kit, "lacquer", -0.235, 0.235, 0.17, 0.51, 0.205, 1, 2);
  kit.rod("brass", 0.06, 0.015, [-0.08, 0.528, -0.02], { sides: 28 });
  kit.rod("brass", 0.008, 0.2, [-0.08, 0.63, -0.02], { sides: 10 });
  kit.ball("opalGlow", 0.085, [-0.08, 0.78, -0.02]);
  kit.box("slate", [0.16, 0.025, 0.11], [0.12, 0.533, 0.05], { rot: [0, 0.3, 0] });
}

function wardrobe(kit: Kit) {
  kit.box("wallCap", [1.78, 0.08, 0.5], [0, 0.04, -0.03]);
  kit.box("oakPanel", [1.8, 2.3, 0.54], [0, 1.23, -0.03]);
  kit.box("bronze", [1.78, 2.28, 0.02], [0, 1.23, 0.25]);
  fronts(kit, "oakPanel", -0.9, 0.9, 0.08, 2.38, 0.27, 4);
  for (const x of [-0.45, 0.45]) kit.box("brass", [0.016, 0.9, 0.014], [x, 1.15, 0.284]);
}

function vanity(kit: Kit) {
  kit.box("oakPanel", [1.2, 0.4, 0.46], [0, 0.6, 0]);
  fronts(kit, "oakPanel", -0.6, 0.6, 0.41, 0.77, 0.24, 2);
  kit.box("marble", [1.24, 0.04, 0.5], [0, 0.82, 0], { radius: 0.004 });
  kit.rod("ceramic", 0.17, 0.12, [0, 0.9, 0.02], { top: 0.21, sides: 32 });
  kit.rod("brass", 0.012, 0.26, [0, 0.97, -0.19]);
  kit.rod("brass", 0.01, 0.14, [0, 1.09, -0.13], { rot: [Math.PI / 2, 0, 0] });
  kit.box("ledWarm", [1.12, 0.86, 0.012], [0, 1.6, -0.225]);
  kit.box("mirror", [1.1, 0.84, 0.014], [0, 1.6, -0.21]);
}

function toilet(kit: Kit) {
  kit.box("lacquer", [0.6, 1.1, 0.12], [0, 0.55, -0.3]);
  kit.box("brass", [0.22, 0.14, 0.01], [0, 0.95, -0.236]);
  kit.box("ceramic", [0.37, 0.3, 0.5], [0, 0.27, 0], { radius: 0.13 });
  kit.box("ceramic", [0.38, 0.035, 0.48], [0, 0.43, 0.01], { radius: 0.017 });
}

function shower(kit: Kit) {
  kit.box("stone", [0.96, 0.04, 0.96], [0, 0.02, 0], { radius: 0.006 });
  kit.box("glazing", [0.012, 2, 0.94], [0.47, 1.02, 0]);
  kit.box("bronze", [0.024, 0.024, 0.94], [0.47, 2.03, 0]);
  kit.box("bronze", [0.02, 2, 0.02], [0.47, 1.02, 0.46]);
  kit.rod("brass", 0.011, 1.1, [0, 1.6, -0.45]);
  kit.rod("brass", 0.01, 0.34, [0, 2.15, -0.28], { rot: [Math.PI / 2, 0, 0] });
  kit.rod("brass", 0.12, 0.012, [0, 2.12, -0.11], { sides: 32 });
}

function outdoorChair(kit: Kit) {
  for (const side of [-1, 1]) {
    kit.box("bronze", [0.03, 0.03, 0.7], [side * 0.36, 0.56, 0], { radius: 0.008 });
    for (const z of [-0.33, 0.33]) kit.box("bronze", [0.03, 0.56, 0.03], [side * 0.36, 0.28, z]);
  }
  kit.box("bronze", [0.72, 0.03, 0.68], [0, 0.26, 0]);
  kit.box("linen", [0.66, 0.15, 0.64], [0, 0.35, 0.01], { radius: 0.05 });
  kit.box("linen", [0.66, 0.44, 0.15], [0, 0.6, -0.28], { radius: 0.06, rot: [-0.18, 0, 0] });
}

function floorLamp(kit: Kit) {
  kit.rod("bronze", 0.15, 0.02, [0, 0.01, 0], { sides: 32 });
  kit.rod("bronze", 0.011, 1.45, [0, 0.74, 0]);
  kit.rod("opalGlow", 0.19, 0.26, [0, 1.56, 0], { top: 0.15, sides: 36 });
}

function rug(kit: Kit) {
  kit.box("rugEdge", [3.7, 0.013, 2.8], [0, 0.0075, 0]);
  kit.box("rug", [3.61, 0.015, 2.71], [0, 0.0085, 0]);
}

function diningRug(kit: Kit) {
  kit.box("rugEdge", [3.2, 0.013, 2.5], [0, 0.0075, 0]);
  kit.box("rug", [3.1, 0.015, 2.4], [0, 0.0085, 0]);
}

/** Sculpted furniture drawn from CC0 models instead of parts. */
export const MODELS: Record<string, { id: string; turn?: number }> = {
  "coffee-table": { id: "coffee_table_round_01" },
  "dining-chair": { id: "dining_chair_02" },
  armchair: { id: "mid_century_lounge_chair" },
  "media-console": { id: "modern_wooden_cabinet" },
  plant: { id: "potted_plant_01" },
};

const CATALOG: Record<string, (kit: Kit, item: FurnitureItem) => void> = {
  sofa,
  rug,
  "dining-rug": diningRug,
  "floor-lamp": floorLamp,
  "kitchen-counter": kitchenCounter,
  "kitchen-island": kitchenIsland,
  "dining-table": diningTable,
  "pendant-light": (kit, item) => pendantCluster(kit, item.position[1]),
  "bed-king": (kit) => bed(kit, 1.86, 3.5),
  "bed-queen": (kit) => bed(kit, 1.62, 3.2),
  nightstand,
  wardrobe,
  vanity,
  toilet,
  shower,
  "outdoor-chair": outdoorChair,
};

export const isKnownAsset = (type: string) => type in CATALOG || type in MODELS;

/** Adds every generated piece. Unknown types are skipped, so an old viewer survives a new plan. */
export function addFurniture(kit: Kit, items: FurnitureItem[]) {
  for (const item of items) {
    const draw = CATALOG[item.assetType];
    if (draw) kit.place(item.position, item.rotationY, () => draw(kit, item));
  }
}
