import { seeded } from "@/lib/materials/proceduralTextures";
import type { Vec3 } from "@/types/project";
import type { Kit, MaterialName } from "./kit";

// Small things people leave about. Each stands on the point it is given.

/** Hollow vessel: up the outside, over the lip and down the inside. */
export function vessel(kit: Kit, material: MaterialName, outside: [radius: number, height: number][], at: Vec3, wall = 0.006, sides = 28) {
  const [foot] = outside;
  const inside = outside.slice(1).reverse().map(([r, y]): [number, number] => [Math.max(0.001, r - wall), Math.max(y - 0.002, foot[1] + wall)]);
  kit.turned(material, [[0.001, foot[1]], ...outside, ...inside, [0.001, foot[1] + wall]], at, { sides });
}

export function books(kit: Kit, [x, y, z]: Vec3, turn: number, count: number, scale = 1) {
  const covers: MaterialName[] = ["slate", "linen", "clay", "lacquer"];
  let top = y;
  for (let i = 0; i < count; i++) {
    const [w, h, d] = [(0.24 - i * 0.022) * scale, 0.026 + (i % 2) * 0.01, (0.17 - i * 0.012) * scale];
    kit.place([x, top, z], turn + i * 0.16, () => {
      const cover = covers[(count - 1 - i) % covers.length];
      for (const side of [0.0015, h - 0.0015]) kit.box(cover, [w, 0.003, d], [0, side, 0]);
      kit.box(cover, [0.004, h, d], [-w / 2 + 0.002, h / 2, 0]);
      kit.box("trim", [w - 0.01, h - 0.006, d - 0.01], [0, h / 2, 0]);
    });
    top += h;
  }
}

/** Leaves on thin stems, spreading from one point. */
export function foliage(kit: Kit, [x, y, z]: Vec3, { stems, height, spread, leaf, seed = 1 }: { stems: number; height: number; spread: number; leaf: number; seed?: number }) {
  const random = seeded(seed);
  for (let i = 0; i < stems; i++) {
    const turn = ((i + random() * 0.6) / stems) * Math.PI * 2;
    const tall = height * (0.65 + random() * 0.4);
    const out = spread * (0.35 + random() * 0.65);
    const at = (t: number): Vec3 => [x + Math.cos(turn) * out * t * t, y + tall * t * (1 - 0.12 * t), z + Math.sin(turn) * out * t * t];
    kit.tube("leaf", [at(0), at(0.5), at(1)], 0.0022, { sides: 4 });
    const count = Math.max(4, Math.round(tall / (leaf * 0.45)));
    for (let k = 1; k <= count; k++) {
      const side = turn + (k % 2 ? 1.1 : -1.1) + (random() - 0.5) * 0.8;
      kit.leaf("leaf", leaf * (0.75 + random() * 0.5), leaf * 0.42, 0.7 + random() * 0.5, at(0.3 + (0.7 * k) / count), [0.5 + random() * 0.5, Math.PI / 2 - side, 0]);
    }
  }
}

export function plantInVase(kit: Kit, at: Vec3, size = 1, seed = 3) {
  const s = (v: number) => v * size;
  vessel(kit, "clay", [[s(0.045), 0], [s(0.075), s(0.05)], [s(0.082), s(0.1)], [s(0.058), s(0.17)], [s(0.036), s(0.2)], [s(0.042), s(0.215)]], at);
  foliage(kit, [at[0], at[1] + s(0.19), at[2]], { stems: 7, height: s(0.36), spread: s(0.2), leaf: s(0.085), seed });
}

export function tray(kit: Kit, [x, y, z]: Vec3, w: number, d: number, material: MaterialName = "oakPanel") {
  kit.box(material, [w, 0.008, d], [x, y + 0.004, z]);
  for (const side of [-1, 1]) {
    kit.box(material, [w, 0.026, 0.008], [x, y + 0.013, z + side * (d / 2 - 0.004)]);
    kit.box(material, [0.008, 0.026, d - 0.016], [x + side * (w / 2 - 0.004), y + 0.013, z]);
  }
}

export function candle(kit: Kit, [x, y, z]: Vec3, height = 0.09) {
  kit.rod("trim", 0.028, height, [x, y + height / 2, z]);
  kit.rod("wallCap", 0.0012, 0.012, [x, y + height + 0.005, z], { sides: 5 });
}

export function bottle(kit: Kit, material: MaterialName, [x, y, z]: Vec3, height = 0.17, radius = 0.028) {
  kit.turned(material, [[0.001, 0], [radius, 0], [radius, height * 0.68], [radius * 0.45, height * 0.78], [radius * 0.4, height * 0.84]], [x, y, z], { sides: 20 });
  kit.rod("brass", radius * 0.48, height * 0.16, [x, y + height * 0.92, z], { sides: 16 });
}

export function tumbler(kit: Kit, at: Vec3, height = 0.09) {
  kit.turned("crystal", [[0.001, 0.004], [0.026, 0.004], [0.032, height], [0.03, height], [0.025, 0.012]], at, { sides: 24 });
}

export function wineGlass(kit: Kit, at: Vec3) {
  kit.turned("crystal", [[0.034, 0.002], [0.004, 0.008], [0.004, 0.085], [0.03, 0.11], [0.038, 0.145], [0.03, 0.2]], at, { sides: 24 });
}

/** One place at a table, laid for someone sitting on the +Z side. */
export function placeSetting(kit: Kit, at: Vec3, turn: number) {
  kit.place(at, turn, () => {
    kit.turned("clay", [[0.001, 0.002], [0.1, 0.002], [0.14, 0.013], [0.138, 0.015], [0.1, 0.006], [0.001, 0.006]], [0, 0, 0], { sides: 40 });
    kit.turned("ceramic", [[0.001, 0.008], [0.07, 0.008], [0.105, 0.021], [0.103, 0.023], [0.07, 0.012], [0.001, 0.012]], [0, 0, 0], { sides: 40 });
    kit.soft("linen", [0.055, 0.012, 0.16], [0, 0.022, 0.005], { radius: 0.005, crown: 0.003, rot: [0, 0.12, 0] });
    for (const [side, head, long] of [[1, 0.017, 0.07], [-1, 0.02, 0.055]]) {
      kit.box("brass", [0.007, 0.003, 0.19], [side * 0.175, 0.002, 0.01]);
      kit.box("brass", [head, 0.004, long], [side * 0.175, 0.0025, -0.075]);
    }
    wineGlass(kit, [0.17, 0, -0.17]);
  });
}

/** Towel folded over a rail that runs along X at `at`. */
export function towel(kit: Kit, material: MaterialName, [x, y, z]: Vec3, width: number, drop: number) {
  kit.soft(material, [width, drop, 0.016], [x, y - drop / 2 + 0.012, z + 0.014], { radius: 0.007, crown: 0.004, seed: 2 });
  kit.soft(material, [width, drop * 0.8, 0.016], [x, y - drop * 0.4 + 0.012, z - 0.014], { radius: 0.007, crown: 0.003, seed: 5 });
  kit.soft(material, [width, 0.02, 0.044], [x, y + 0.014, z], { radius: 0.009, crown: 0.002 });
  kit.box("linen", [width + 0.001, 0.02, 0.002], [x, y - drop + 0.07, z + 0.0265]);
}

/** Folded towels or blankets in a pile. */
export function folded(kit: Kit, materials: MaterialName[], [x, y, z]: Vec3, [w, d]: [number, number]) {
  materials.forEach((material, i) => kit.soft(material, [w, 0.05, d], [x, y + 0.025 + i * 0.048, z], { radius: 0.022, crown: 0.005, seed: i }));
}
