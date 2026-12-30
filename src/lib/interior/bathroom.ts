import { bottle, foliage, towel, tray, vessel } from "./dressing";
import type { Kit } from "./kit";
import type { Space } from "./space";

/** Middle and size of a vanity's mirror, relative to the vanity. `RoomMirrors` hangs the glass. */
export const MIRROR = { width: 1.1, height: 0.84, y: 1.6, z: -0.206 };

/** How far tiles stand off a wall. */
export const TILE_DEPTH = 0.012;

export function vanity(kit: Kit, { back }: Space) {
  const wall = -Math.min(back, 0.3) + TILE_DEPTH;
  const deep = 0.25 - wall;
  // Carcass hung off the wall, with reeded fronts split by a shadow gap.
  kit.box("oakPanel", [1.2, 0.4, 0.21 - wall], [0, 0.6, (0.21 + wall) / 2]);
  kit.box("slatBacking", [1.19, 0.37, 0.01], [0, 0.6, 0.214]);
  for (const side of [-1, 1]) {
    for (let i = 0; i < 16; i++) kit.rod("oakPanel", 0.0175, 0.366, [side * (0.026 + i * 0.0365), 0.59, 0.222], { sides: 8 });
  }
  kit.box("brass", [1.2, 0.012, 0.014], [0, 0.79, 0.222]);
  kit.box("worktop", [1.24, 0.03, deep], [0, 0.825, (0.25 + wall) / 2], { radius: 0.004 });
  kit.box("worktop", [1.24, 0.1, 0.014], [0, 0.89, wall + 0.007], { radius: 0.003 });
  // Vessel basin with a thin lip and a waste, and a tall mixer behind it
  vessel(kit, "ceramic", [[0.1, 0], [0.15, 0.01], [0.195, 0.06], [0.208, 0.118], [0.206, 0.124]], [0, 0.84, 0.03], 0.012, 44);
  kit.rod("brass", 0.022, 0.006, [0, 0.856, 0.03], { sides: 24 });
  kit.rod("brass", 0.022, 0.01, [0, 0.845, -0.2]);
  kit.tube("brass", [[0, 0.84, -0.2], [0, 1.08, -0.2], [0, 1.13, -0.18], [0, 1.14, -0.13], [0, 1.135, -0.07], [0, 1.11, -0.055]], 0.011, { sides: 14 });
  kit.box("brass", [0.05, 0.008, 0.012], [0.034, 1.02, -0.2], { radius: 0.003 });
  // Mirror on a bronze box, lit all round from behind
  kit.box("ledWarm", [MIRROR.width + 0.012, MIRROR.height + 0.012, 0.01], [0, MIRROR.y, -0.224]);
  kit.box("bronze", [MIRROR.width, MIRROR.height, 0.012], [0, MIRROR.y, -0.213]);
  kit.card("warmWash", 1.5, 0.42, [0, MIRROR.y + 0.62, wall + 0.004]);
  // Glow on the wall under the cabinet, which makes it float
  kit.box("ledWarm", [1.1, 0.008, 0.012], [0, 0.397, wall + 0.05]);
  kit.card("warmWash", 1.25, 0.38, [0, 0.21, wall + 0.004], [0, 0, Math.PI]);
  // Things in use
  tray(kit, [0.42, 0.84, 0.02], 0.24, 0.15, "brass");
  bottle(kit, "clay", [0.36, 0.848, 0.02], 0.18);
  bottle(kit, "ceramic", [0.43, 0.848, 0], 0.15);
  kit.rod("trim", 0.03, 0.05, [0.49, 0.873, 0.03], { sides: 24 });
  vessel(kit, "clay", [[0.03, 0], [0.045, 0.04], [0.03, 0.1], [0.022, 0.12]], [-0.45, 0.84, -0.06]);
  foliage(kit, [-0.45, 0.94, -0.06], { stems: 5, height: 0.24, spread: 0.13, leaf: 0.06, seed: 9 });
  // Towel on a rail across the cabinet front
  kit.tube("brass", [[-0.55, 0.7, 0.24], [-0.55, 0.7, 0.285], [-0.2, 0.7, 0.285], [-0.2, 0.7, 0.24]], 0.007);
  towel(kit, "bedding", [-0.375, 0.7, 0.285], 0.27, 0.36);
  // Bath mat
  kit.soft("bedding", [0.8, 0.02, 0.5], [0, 0.011, 0.58], { radius: 0.01, crown: 0.002 });
}

export function toilet(kit: Kit, { back }: Space) {
  const wall = -Math.min(back, 0.42);
  kit.box("lacquer", [0.62, 1.1, -0.24 - wall], [0, 0.55, (wall - 0.24) / 2]);
  kit.box("worktop", [0.66, 0.025, -0.225 - wall], [0, 1.112, (wall - 0.225) / 2], { radius: 0.004 });
  // Dual flush plate
  kit.box("brass", [0.24, 0.15, 0.008], [0, 0.95, -0.236], { radius: 0.003 });
  for (const [x, w] of [[-0.05, 0.12], [0.065, 0.08]]) kit.box("brass", [w, 0.12, 0.006], [x, 0.95, -0.231], { radius: 0.002 });
  // Wall-hung pan, seat and lid: round at the front, running back into the panel
  const pan = (y: number, r: number, h: number, foot: number) => {
    const at = 0.06;
    kit.turned("ceramic", [[0.001, 0], [r * foot, 0], [r * Math.min(1, foot + 0.2), h * 0.3], [r, h * 0.8], [r - 0.004, h], [0.001, h]], [0, y, at], { sides: 44 });
    const long = at + 0.24;
    kit.box("ceramic", [r * (1 + Math.min(1, foot + 0.35)), h * 0.7, long], [0, y + h * 0.63, at - long / 2], { radius: Math.min(0.05, h * 0.3) });
  };
  pan(0.13, 0.178, 0.27, 0.55);
  pan(0.404, 0.186, 0.014, 0.97);
  pan(0.422, 0.183, 0.02, 0.97);
  // Roll on a brass arm, brush and a small plant on the ledge
  kit.tube("brass", [[0.24, 0.72, -0.24], [0.24, 0.72, -0.15], [0.12, 0.72, -0.15]], 0.006);
  kit.rod("bedding", 0.05, 0.1, [0.18, 0.72, -0.15], { rot: [0, 0, Math.PI / 2] });
  kit.rod("bronze", 0.045, 0.3, [-0.25, 0.15, -0.18]);
  kit.rod("brass", 0.006, 0.14, [-0.25, 0.37, -0.18], { sides: 10 });
  kit.box("clay", [0.09, 0.08, 0.09], [-0.2, 1.165, -0.29], { radius: 0.01 });
  foliage(kit, [-0.2, 1.2, -0.29], { stems: 8, height: 0.13, spread: 0.1, leaf: 0.05, seed: 4 });
}

/** Walk-in shower. Its fixed glass stands on whichever side is open to the room. */
export function shower(kit: Kit, space: Space) {
  const near = (gap: number) => (gap < 0.8 ? gap : 0.48);
  const flip = space.right < 0.8 && space.left >= 0.8 ? -1 : 1;
  const [shut, back] = [near(flip > 0 ? space.left : space.right), near(space.back)];
  const x = (v: number) => v * flip;
  const wall = -back + TILE_DEPTH;
  kit.box("stone", [shut + 0.48, 0.03, back + 0.48], [x((0.48 - shut) / 2), 0.015, (0.48 - back) / 2], { radius: 0.006 });
  // Slot drain
  kit.box("steel", [0.7, 0.003, 0.06], [0, 0.031, -back + 0.12]);
  kit.box("wallCap", [0.68, 0.003, 0.012], [0, 0.0325, -back + 0.12]);
  // Side glass with a short return, held by slim bronze channels and a brace
  const depth = 0.47 - wall;
  const mid = (0.47 + wall) / 2;
  kit.box("glazing", [0.01, 2.05, depth], [x(0.47), 1.055, mid]);
  kit.box("bronze", [0.022, 0.022, depth], [x(0.47), 0.041, mid]);
  kit.box("bronze", [0.022, 2.05, 0.022], [x(0.47), 1.055, wall + 0.011]);
  kit.box("glazing", [0.34, 2.05, 0.01], [x(0.3), 1.055, 0.47]);
  kit.box("bronze", [0.34, 0.022, 0.022], [x(0.3), 0.041, 0.47]);
  kit.box("bronze", [0.016, 0.016, depth], [x(0.47), 2.09, mid]);
  kit.box("bronze", [shut + 0.47, 0.016, 0.016], [x((0.47 - shut) / 2), 2.09, 0.47]);
  // Riser, rain head, thermostatic bar and hand shower
  kit.tube("brass", [[0, 1.12, wall + 0.05], [0, 2.1, wall + 0.05], [0, 2.17, wall + 0.08], [0, 2.18, wall + 0.16], [0, 2.18, wall + 0.4]], 0.0105, { sides: 14 });
  kit.rod("brass", 0.14, 0.01, [0, 2.15, wall + 0.4], { sides: 44 });
  kit.rod("brass", 0.02, 0.03, [0, 2.168, wall + 0.4]);
  for (const y of [1.3, 1.95]) kit.rod("brass", 0.009, 0.05, [0, y, wall + 0.025], { rot: [Math.PI / 2, 0, 0], sides: 12 });
  kit.rod("brass", 0.019, 0.27, [0, 1.1, wall + 0.05], { rot: [0, 0, Math.PI / 2] });
  for (const side of [-1, 1]) kit.rod("brass", 0.025, 0.045, [side * 0.16, 1.1, wall + 0.05], { rot: [0, 0, Math.PI / 2] });
  kit.rod("brass", 0.012, 0.2, [x(-0.13), 1.62, wall + 0.09], { rot: [0.35, 0, 0], top: 0.02 });
  kit.tube("brass", [[x(-0.13), 1.53, wall + 0.06], [x(-0.2), 1.1, wall + 0.06], [x(-0.15), 0.72, wall + 0.06], [x(-0.06), 0.8, wall + 0.06], [x(-0.03), 1.08, wall + 0.05]], 0.0055, { sides: 7 });
  // Stone shelf
  kit.box("worktop", [0.34, 0.02, 0.1], [x(-0.26), 0.96, wall + 0.05], { radius: 0.004 });
  bottle(kit, "slate", [x(-0.36), 0.97, wall + 0.05], 0.19, 0.026);
  bottle(kit, "clay", [x(-0.29), 0.97, wall + 0.05], 0.16, 0.026);
}
