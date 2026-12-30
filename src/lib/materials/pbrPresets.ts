"use client";

import { useTexture } from "@react-three/drei";
import {
  CanvasTexture,
  Color,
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
export const BLOOM_THRESHOLD = 2;
export const GLOW_MIN = 4;

const DIR = "/assets/textures";

interface TexturedPreset {
  id: string;
  /** Which maps to use. Leaving out `diff` gives a flat colour with real relief. */
  maps: ("diff" | "nor" | "arm")[];
  /** Meters covered by one texture repeat; geometry UVs are in meters. */
  size: number;
  color: string;
  roughness: number;
  normal?: number;
  env?: number;
}

const TEXTURED = {
  marble: { id: "carrara_marble", maps: ["diff"], size: 4.8, color: "#f4f1ec", roughness: 0.16 },
  oak: { id: "laminate_floor_02", maps: ["diff", "nor", "arm"], size: 2, color: "#ffe9cf", roughness: 0.9, normal: 0.5 },
  stone: { id: "honed_limestone", maps: ["diff"], size: 4.8, color: "#ffffff", roughness: 0.7, env: 0.8 },
  deck: { id: "wood_floor_deck", maps: ["diff", "nor", "arm"], size: 2, color: "#d9b48c", roughness: 1, normal: 0.8, env: 0.7 },
  plaster: { id: "painted_plaster_wall", maps: ["nor", "arm"], size: 2.5, color: "#e4dfd6", roughness: 1, normal: 0.25, env: 0.7 },
  linen: { id: "rough_linen", maps: ["nor", "arm"], size: 0.5, color: "#cdc3b2", roughness: 1, normal: 1, env: 0.7 },
} as const satisfies Record<string, TexturedPreset>;

type TexturedName = keyof typeof TEXTURED;
const PRESETS = Object.entries(TEXTURED) as [TexturedName, TexturedPreset][];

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

function tileTexture() {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 512;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#8f8b85";
  ctx.fillRect(0, 0, 512, 512);
  ctx.fillStyle = "#dedbd5";
  ctx.fillRect(3, 3, 506, 506);
  return repeat(new CanvasTexture(canvas), 0.6, true);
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
          color: p.color,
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

  return {
    ...textured,
    tile: new MeshStandardMaterial({ name: "tile", map: tileTexture(), roughness: 0.28 }),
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
    ledWarm: new MeshStandardMaterial({
      name: "ledWarm",
      color: "#000000",
      emissive: new Color("#ffb46b"),
      emissiveIntensity: GLOW_MIN * 1.75,
    }),
  };
}

export type PbrMaterials = ReturnType<typeof buildMaterials>;
let shared: PbrMaterials | undefined;

/** Suspends until textures load, then returns one shared set of materials for the whole app. */
export function usePbrMaterials(): PbrMaterials {
  const textures = useTexture(URLS) as Record<string, Texture>;
  return (shared ??= buildMaterials(textures));
}
