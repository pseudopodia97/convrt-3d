"use client";

import { coveWash } from "./coveWash";
import { withoutLights } from "./withoutLights";
import { useTexture } from "@react-three/drei";
import { honedRoughness, limewash, SLAB, tiles, wovenHeight } from "./proceduralTextures";
import {
  AdditiveBlending,
  CanvasTexture,
  Color,
  DoubleSide,
  MeshBasicMaterial,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  RepeatWrapping,
  SRGBColorSpace,
  Vector2,
  type Texture,
} from "three";

/**
 * Lit surfaces must stay at or below 1.0 in HDR and glowing ones start at GLOW_MIN, with the
 * bloom threshold in between. That gap is what keeps sunlit walls from blooming.
 */
export const BLOOM_THRESHOLD = 1.15;
export const GLOW_MIN = 3;

const DIR = "/assets/textures";

interface TexturedPreset {
  id: string;
  /** Which maps to use. Leaving out `diff` gives a flat colour with real relief. */
  maps: ("diff" | "nor" | "arm")[];
  /** Meters covered by one texture repeat; geometry UVs are in meters. */
  size: number;
  /** Hex, or linear RGB multipliers when a photo needs lifting to a target average colour. */
  color: string | [number, number, number];
  roughness: number;
  normal?: number;
  env?: number;
}

const TEXTURED = {
  marble: { id: "carrara_marble", maps: ["diff"], size: 4.8, color: "#f4f1ec", roughness: 0.16 },
  oak: { id: "laminate_floor_02", maps: ["diff", "nor", "arm"], size: 2, color: [1.75, 1.59, 1.43], roughness: 0.9, normal: 0.4 },
  oakPanel: { id: "oak_veneer_01", maps: ["diff", "nor", "arm"], size: 1.2, color: [1.61, 1.65, 1.86], roughness: 0.95, normal: 0.2 },
  stone: { id: "honed_limestone", maps: ["diff"], size: 4.8, color: "#e3dbce", roughness: 0.42 },
  // The deck photo is almost pure red, so only its relief is used.
  deck: { id: "wood_floor_deck", maps: ["nor", "arm"], size: 2, color: "#a88d70", roughness: 1, normal: 0.8, env: 0.7 },
  plaster: { id: "painted_plaster_wall", maps: ["nor", "arm"], size: 1.6, color: "#f3efe8", roughness: 0.96, normal: 0.4 },
  linen: { id: "rough_linen", maps: ["nor", "arm"], size: 0.5, color: "#ddd5c7", roughness: 1, normal: 1 },
} as const satisfies Record<string, TexturedPreset>;

type TexturedName = keyof typeof TEXTURED;
const PRESETS = Object.entries(TEXTURED) as [TexturedName, TexturedPreset][];

/** Slabs along each side of the marble picture. */
const SLABS = 4;

const URLS = Object.fromEntries(
  PRESETS.flatMap(([name, p]) => p.maps.map((map) => [`${name}_${map}`, `${DIR}/${p.id}/${map}.jpg`])),
);

function repeat(texture: Texture, size: number, srgb = false) {
  texture.wrapS = texture.wrapT = RepeatWrapping;
  texture.repeat.setScalar(1 / size);
  texture.anisotropy = 8;
  if (srgb) texture.colorSpace = SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}

/** Brightest along the bottom edge, fading upwards and towards the ends. */
function washTexture() {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 128;
  const ctx = canvas.getContext("2d")!;
  const image = ctx.createImageData(128, 128);
  for (let i = 0; i < 128 * 128; i++) {
    const x = Math.abs(((i % 128) + 0.5) / 64 - 1);
    const up = 1 - (Math.floor(i / 128) + 0.5) / 128;
    const v = 255 * Math.exp(-up * 4) * (1 - up) * (1 - x ** 6);
    image.data.set([v, v, v, 255], i * 4);
  }
  ctx.putImageData(image, 0, 0);
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  return texture;
}

/** Alpha falling away from the top edge. */
function shadeTexture() {
  const canvas = document.createElement("canvas");
  canvas.width = 4;
  canvas.height = 128;
  const ctx = canvas.getContext("2d")!;
  for (let y = 0; y < 128; y++) {
    const v = Math.round(255 * (1 - y / 127) ** 2.2);
    ctx.fillStyle = `rgb(${v},${v},${v})`;
    ctx.fillRect(0, y, 4, 1);
  }
  return new CanvasTexture(canvas);
}

/** Shifts the texture for each instance, so repeated slats don't share identical grain. */
function varyByInstance(material: MeshStandardMaterial) {
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace(
      "#include <uv_vertex>",
      `#include <uv_vertex>
      #ifdef USE_INSTANCING
        vec2 grain = vec2(0.137, 0.381) * float(gl_InstanceID);
        vMapUv += grain;
        vNormalMapUv += grain;
        vRoughnessMapUv += grain;
      #endif`,
    );
  };
}

function buildMaterials(t: Record<string, Texture>) {
  const textured = Object.fromEntries(
    PRESETS.map(([name, p]) => {
      const map = (key: "diff" | "nor" | "arm") => {
        const texture = t[`${name}_${key}`];
        return texture ? repeat(texture, p.size, key === "diff") : null;
      };
      return [
        name,
        new MeshStandardMaterial({
          name,
          color: typeof p.color === "string" ? p.color : new Color(...p.color),
          map: map("diff"),
          normalMap: map("nor"),
          normalScale: new Vector2(1, 1).multiplyScalar(p.normal ?? 1),
          roughnessMap: map("arm"),
          roughness: p.roughness,
          envMapIntensity: p.env ?? 1,
        }),
      ];
    }),
  ) as Record<TexturedName, MeshStandardMaterial>;
  varyByInstance(textured.oakPanel);
  // Hand-applied paint is never quite one colour, which is what gives a long wall depth.
  textured.plaster.map = limewash(3.1);
  // Shadow maps normally record only the far side of a wall, which lets sun leak in at corners.
  textured.plaster.shadowSide = DoubleSide;
  for (const name of ["stone", "marble"] as const) {
    textured[name].roughnessMap = honedRoughness(0.18, 0.35, TEXTURED[name].size);
    textured[name].roughness = 1;
  }

  // The linen photo's threads are too fine to see across a room, so upholstery uses a coarser weave.
  // three.js ignores a bump map when a normal map is set.
  const threads = wovenHeight(0.09);
  textured.linen.normalMap = null;
  textured.linen.bumpMap = threads;
  textured.linen.bumpScale = 1;

  /** Upholstery with the soft edge highlight of brushed fabric. */
  const fabric = (name: string, color: string, sheenColor: string) =>
    new MeshPhysicalMaterial({
      name,
      color,
      roughness: 0.9,
      sheen: 0.5,
      sheenRoughness: 0.55,
      sheenColor: new Color(sheenColor),
      bumpMap: threads,
      bumpScale: 1.1,
    });
  const weave = wovenHeight(0.4);
  // Kitchen and vanity tops: the marble cut in slabs large enough for one to cover a whole top.
  const worktop = textured.marble.clone();
  worktop.name = "worktop";
  for (const map of ["map", "roughnessMap"] as const) {
    worktop[map] = textured.marble[map]!.clone();
    worktop[map].repeat.setScalar(1 / (SLABS * SLAB));
  }
  const floorTile = tiles({ meters: 2.4, columns: 4, rows: 4, joint: 0.004, colour: "#c9c2b7", grout: "#8d867c", vary: 0.05, vein: 0.1, seed: 31 });
  const wallTile = tiles({ meters: 2.4, columns: 4, rows: 2, joint: 0.004, colour: "#e6ddcf", grout: "#b3a899", vary: 0.04, vein: 0.14, seed: 47 });
  const fingerTile = tiles({ meters: 0.72, columns: 16, rows: 4, joint: 0.003, colour: "#5f7078", grout: "#87908f", vary: 0.13, vein: 0, seed: 53, rounded: true });
  // Room lamps stand in for whole fixtures and hang just below the ceiling, where they would burn
  // a white spot into it. Ceilings are lit by the sky and their own coves instead.
  const ceiling = withoutLights(textured.plaster.clone(), "POINT");
  ceiling.name = "ceiling";
  // A little of the light bounced up from the floor.
  ceiling.emissive.set("#f3e6d4");
  ceiling.emissiveIntensity = 0.12;

  const set = {
    ...textured,
    ceiling,
    /** Thin curtain that softens a view without hiding it. */
    sheer: new MeshStandardMaterial({
      name: "sheer",
      color: "#f6f1e8",
      roughness: 0.95,
      transparent: true,
      opacity: 0.62,
      side: DoubleSide,
      depthWrite: false,
    }),
    bedding: fabric("bedding", "#efeae1", "#ffffff"),
    /** Matte cabinet fronts. */
    lacquer: new MeshStandardMaterial({ name: "lacquer", color: "#e6dfd3", roughness: 0.42 }),
    ceramic: new MeshStandardMaterial({ name: "ceramic", color: "#f4f3f0", roughness: 0.14 }),
    blackGlass: new MeshStandardMaterial({ name: "blackGlass", color: "#0c0d0e", roughness: 0.07 }),
    mirror: new MeshStandardMaterial({ name: "mirror", color: "#dfe5e6", metalness: 1, roughness: 0.03 }),
    /** Light grazing a wall from a hidden strip. Painted, because each real strip light costs 1.5 ms. */
    warmWash: new MeshBasicMaterial({
      name: "warmWash",
      color: "#ffb56e",
      map: washTexture(),
      transparent: true,
      opacity: 0.45,
      blending: AdditiveBlending,
      depthWrite: false,
    }),
    tile: new MeshStandardMaterial({ name: "tile", ...floorTile, bumpScale: 1.5, roughness: 0.38 }),
    /** Large stone-look tiles for bathroom walls. */
    wallTile: new MeshStandardMaterial({ name: "wallTile", ...wallTile, bumpScale: 1.5, roughness: 0.3 }),
    /** Slender hand-glazed tiles, stacked upright. */
    fingerTile: new MeshStandardMaterial({ name: "fingerTile", ...fingerTile, bumpScale: 0.7, roughness: 0.22 }),
    worktop,
    /** Painted frames on walls. They cast no shadows: from so fine an edge those only flicker. */
    moulding: new MeshStandardMaterial({ name: "moulding", color: "#ebe5db", roughness: 0.8 }),
    /** Soft shade in corners and under edges, darkest along its top. Painted, like `warmWash`. */
    shade: new MeshBasicMaterial({ name: "shade", color: "#3b3027", alphaMap: shadeTexture(), transparent: true, opacity: 0.3, depthWrite: false }),
    /** Drinking glasses. */
    crystal: new MeshStandardMaterial({ name: "crystal", color: "#ffffff", roughness: 0.02, envMapIntensity: 2.5, transparent: true, opacity: 0.24, side: DoubleSide, depthWrite: false }),
    /** Heavy curtains and blinds. */
    drape: new MeshStandardMaterial({ name: "drape", color: "#cfc3b1", roughness: 0.95, side: DoubleSide, bumpMap: threads, bumpScale: 0.6 }),
    leaf: new MeshStandardMaterial({ name: "leaf", color: "#5f7a4e", roughness: 0.5, side: DoubleSide }),
    /** Unglazed stoneware, for pots and vases. */
    clay: new MeshStandardMaterial({ name: "clay", color: "#b59c82", roughness: 0.85 }),
    brass: new MeshStandardMaterial({
      name: "brass",
      color: "#b08d57",
      metalness: 1,
      roughness: 0.3,
    }),
    wallCap: new MeshStandardMaterial({ name: "wallCap", color: "#1b1a19", roughness: 0.6 }),
    /** Close-up glass only: transmission re-renders the scene behind it. */
    clearGlass: new MeshPhysicalMaterial({
      name: "clearGlass",
      transmission: 1,
      thickness: 0.02,
      roughness: 0.02,
      ior: 1.5,
      color: "#eef4f2",
    }),
    frostedGlass: new MeshPhysicalMaterial({
      name: "frostedGlass",
      transmission: 1,
      thickness: 0.04,
      roughness: 0.55,
      ior: 1.5,
      color: "#f2f5f4",
    }),
    slate: fabric("slate", "#4a667a", "#9fb6c6"),
    boucle: fabric("boucle", "#c9ae8e", "#f0dcc0"),
    rug: new MeshStandardMaterial({
      name: "rug",
      color: "#e4d8c5",
      roughness: 0.95,
      bumpMap: weave,
      bumpScale: 4,
      // The gaps between loops are darker as well as deeper.
      aoMap: weave,
      aoMapIntensity: 0.55,
    }),
    rugEdge: new MeshStandardMaterial({ name: "rugEdge", color: "#8f7f6a", roughness: 0.95 }),
    trim: new MeshStandardMaterial({ name: "trim", color: "#f7f5f1", roughness: 0.45 }),
    slatBacking: new MeshStandardMaterial({ name: "slatBacking", color: "#2a211a", roughness: 0.9 }),
    bronze: new MeshStandardMaterial({
      name: "bronze",
      color: "#4a3a2e",
      metalness: 0.85,
      roughness: 0.42,
    }),
    /**
     * Glass for the windows of the room being viewed. Transmission renders the scene twice, so
     * repeated windows such as the tower's use `glazing`.
     */
    windowGlass: new MeshPhysicalMaterial({
      name: "windowGlass",
      color: "#f2f7f8",
      transmission: 0.9,
      roughness: 0.05,
      ior: 1.5,
      envMapIntensity: 1.4,
    }),
    /** Cheap reflective glazing for repeated windows. */
    glazing: new MeshStandardMaterial({
      name: "glazing",
      color: "#9fb4ba",
      metalness: 0.1,
      roughness: 0.05,
      transparent: true,
      opacity: 0.18,
      depthWrite: false,
    }),
    /** The raised part of a ceiling, lit from the cove round its edge. */
    trayGlow: withoutLights(new MeshStandardMaterial({
      name: "trayGlow",
      color: "#f3efe8",
      roughness: 1,
      emissive: new Color("#ffd3a1"),
      emissiveMap: coveWash(),
      emissiveIntensity: 0.55,
      shadowSide: DoubleSide,
    }), "POINT"),
    steel: new MeshStandardMaterial({ name: "steel", color: "#b9b6b0", metalness: 1, roughness: 0.28 }),
    ledWarm: new MeshStandardMaterial({
      name: "ledWarm",
      color: "#000000",
      emissive: new Color("#ffb46b"),
      emissiveIntensity: GLOW_MIN * 1.75,
    }),
    opalGlow: new MeshStandardMaterial({
      name: "opalGlow",
      color: "#fff6ea",
      emissive: new Color("#ffdcb0"),
      emissiveIntensity: GLOW_MIN,
      roughness: 0.3,
    }),
  };
  // Rooms are never hazy, even when the home is seen inside the tower's outdoor scene.
  for (const material of Object.values(set)) material.fog = false;
  return set;
}

export type PbrMaterials = ReturnType<typeof buildMaterials>;
let shared: PbrMaterials | undefined;

/** Starts fetching textures early, before anything needs them. */
export const preloadPbrTextures = () => useTexture.preload(Object.values(URLS));

/** Suspends until textures load, then returns one shared set of materials for the whole app. */
export function usePbrMaterials(): PbrMaterials {
  const textures = useTexture(URLS) as Record<string, Texture>;
  return (shared ??= buildMaterials(textures));
}
