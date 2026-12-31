import {
  AdditiveBlending,
  CanvasTexture,
  Color,
  MeshBasicMaterial,
  MeshStandardMaterial,
  RepeatWrapping,
  SRGBColorSpace,
} from "three";
import { GLOW_MIN } from "@/lib/materials/pbrPresets";
import { openable, towerUniforms } from "./towerState";

function radial(stops: [number, string][]) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 256;
  const ctx = canvas.getContext("2d")!;
  const fade = ctx.createRadialGradient(128, 128, 0, 128, 128, 128);
  stops.forEach(([at, colour]) => fade.addColorStop(at, colour));
  ctx.fillStyle = fade;
  ctx.fillRect(0, 0, 256, 256);
  return new CanvasTexture(canvas);
}

function paving() {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 1024;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#8d867b";
  ctx.fillRect(0, 0, 1024, 1024);
  for (let row = 0; row < 8; row++) {
    for (let col = -1; col < 4; col++) {
      const shade = 200 + ((row * 37 + col * 61) % 17);
      ctx.fillStyle = `rgb(${shade} ${shade - 6} ${shade - 16})`;
      ctx.fillRect(col * 256 + (row % 2) * 128 + 2, row * 128 + 2, 252, 124);
    }
  }
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.wrapS = texture.wrapT = RepeatWrapping;
  texture.anisotropy = 16;
  texture.repeat.setScalar(1 / 4.8);
  return texture;
}

/** Makes a material's own light follow nightfall. */
function atNight(material: MeshStandardMaterial, floor = 0) {
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, towerUniforms);
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nuniform float night;")
      .replace(
        "#include <emissivemap_fragment>",
        `#include <emissivemap_fragment>\ntotalEmissiveRadiance *= mix(${floor.toFixed(2)}, 1.0, night);`,
      );
  };
  material.customProgramCacheKey = () => `at-night:${floor}`;
  return material;
}

const WORLD_VARYINGS = [
  ["#include <common>", "#include <common>\nvarying vec3 vAt;\nvarying vec3 vOut;\nvarying vec3 vIn;\nvarying vec3 vScale;"],
  [
    "#include <begin_vertex>",
    `#include <begin_vertex>
    vAt = (modelMatrix * instanceMatrix * vec4(position, 1.0)).xyz;
    vOut = normal;
    vIn = position;
    vScale = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));`,
  ],
];
const WORLD_INPUTS = `#include <common>
  uniform float night;
  uniform vec2 towerSize;
  varying vec3 vAt;
  varying vec3 vOut;
  varying vec3 vIn;
  varying vec3 vScale;`;

export function worldAware(material: MeshStandardMaterial, key: string, body: string, functions = "") {
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, towerUniforms);
    for (const [from, to] of WORLD_VARYINGS) shader.vertexShader = shader.vertexShader.replace(from, to);
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", WORLD_INPUTS + functions)
      .replace("#include <emissivemap_fragment>", `#include <emissivemap_fragment>\n${body}`);
  };
  material.customProgramCacheKey = () => key;
  return material;
}

/** Neighbouring buildings: plain dark massing, with a few soft windows only far from the tower. */
const neighbours = () =>
  worldAware(
    new MeshStandardMaterial({ color: "#39414b", roughness: 0.62 }),
    "neighbours",
    `
    vec3 half_ = vScale * 0.5;
    vec3 inset = half_ - abs(vIn * vScale);
    bool wall = abs(vOut.y) < 0.5;
    float across = abs(vOut.x) > 0.5 ? inset.z : inset.x;
    // Roof edges catch the sky.
    float below = half_.y - vIn.y * vScale.y;
    float lip = wall ? 1.0 - smoothstep(0.0, 0.7, below) : 1.0 - smoothstep(0.0, 0.7, min(inset.x, inset.z));
    totalEmissiveRadiance += vec3(0.62, 0.74, 0.92) * lip * mix(0.05, 0.028, night);
    // Street glow keeps the massing slate instead of black after dark.
    totalEmissiveRadiance += vec3(0.008, 0.0095, 0.012) * night * (wall ? 1.0 : 1.5);
    if (wall) {
      // A trace of vertical relief, fading out before it can shimmer.
      float along = (abs(vOut.x) > 0.5 ? vAt.z : vAt.x) / 2.4;
      float fine = 1.0 - clamp(fwidth(along) * 3.0, 0.0, 1.0);
      diffuseColor.rgb *= 1.0 - 0.1 * fine * smoothstep(0.35, 0.5, abs(fract(along) - 0.5));
      float distant = smoothstep(210.0, 300.0, length(vAt.xz)) * smoothstep(18.0, 30.0, vScale.y);
      vec2 grid = vec2(along * 0.7, vAt.y / 3.6);
      vec2 cell = fract(grid) - 0.5;
      float soft = max(fwidth(grid.x), fwidth(grid.y));
      float pane = smoothstep(0.42 + soft, 0.2, abs(cell.x)) * smoothstep(0.4 + soft, 0.16, abs(cell.y));
      float on = step(0.93, cellHash(vec3(floor(grid), vOut.x * 3.0 + vOut.z * 7.0 + 9.0)));
      totalEmissiveRadiance += vec3(1.0, 0.66, 0.38) * pane * on * distant * night * 0.13 * step(1.0, across);
    }`,
    `
  float cellHash(vec3 p) {
    p = fract(p * vec3(0.1031, 0.1130, 0.0973));
    p += dot(p, p.yzx + 33.33);
    return fract((p.x + p.y) * p.z);
  }`,
  );

/**
 * Charcoal road that mirrors the lit tower and its own edge lights. Real reflections would need
 * the scene drawn twice, so the shader follows the mirrored view ray to a tower-sized glow.
 */
const asphalt = () =>
  worldAware(
    new MeshStandardMaterial({ color: "#2c2d30", roughness: 0.4 }),
    "asphalt",
    `
    vec3 seen = normalize(vAt - cameraPosition);
    vec3 bounce = vec3(seen.x, -seen.y, seen.z);
    float reach = max(-dot(vAt.xz, normalize(bounce.xz)), 0.0);
    float miss = length(vAt.xz + normalize(bounce.xz) * reach);
    float rise = bounce.y / max(length(bounce.xz), 1e-3) * reach;
    float hit = smoothstep(towerSize.y * 1.7, towerSize.y * 0.5, miss) * smoothstep(towerSize.x * 1.15, towerSize.x * 0.75, rise) * step(1.0, reach);
    float grazing = 0.04 + 0.96 * pow(1.0 - clamp(bounce.y, 0.0, 1.0), 4.0);
    float grain = 0.85 + 0.15 * sin(vAt.x * 7.3 + sin(vAt.z * 5.1) * 2.0) * sin(vAt.z * 6.7);
    totalEmissiveRadiance += vec3(1.0, 0.7, 0.42) * hit * grazing * grain * mix(0.05, 0.42, night);
    vec2 inset = (0.5 - abs(vIn.xz)) * vScale.xz;
    float kerb = min(inset.x, inset.y);
    totalEmissiveRadiance += vec3(1.0, 0.56, 0.24) * (exp(-kerb * 0.9) * 0.08 + 0.008) * night;`,
  );

function build() {
  const pool = radial([[0, "#ffffff"], [0.35, "#6b6b6b"], [1, "#000000"]]);
  return {
    paving: new MeshStandardMaterial({ map: paving(), roughness: 0.6 }),
    asphalt: asphalt(),
    ground: new MeshStandardMaterial({ color: "#a9a69c", roughness: 1 }),
    lawn: new MeshStandardMaterial({ color: "#77875a", roughness: 1 }),
    kerb: new MeshStandardMaterial({ color: "#ded8cd", roughness: 0.8 }),
    bronze: new MeshStandardMaterial({ color: "#3d3128", metalness: 0.6, roughness: 0.5 }),
    trunk: new MeshStandardMaterial({ color: "#6a5646", roughness: 1 }),
    crown: new MeshStandardMaterial({ color: "#66794b", roughness: 0.95 }),
    water: new MeshStandardMaterial({ color: "#1d3138", roughness: 0.06, metalness: 0.1 }),
    roadGlow: atNight(
      new MeshStandardMaterial({
        color: "#d8cdb9",
        emissive: new Color("#ff9d4a"),
        emissiveIntensity: GLOW_MIN * 0.75,
      }),
    ),
    dashes: new MeshStandardMaterial({ color: "#8d877e", roughness: 0.75 }),
    lamp: atNight(
      new MeshStandardMaterial({
        color: "#f3ece0",
        emissive: new Color("#ffc78a"),
        emissiveIntensity: GLOW_MIN * 1.6,
      }),
    ),
    /** Light spilled on the ground, painted because hundreds of real lights are too slow. */
    pool: new MeshBasicMaterial({
      color: "#ffb670",
      map: pool,
      blending: AdditiveBlending,
      transparent: true,
      depthWrite: false,
      opacity: 0,
      fog: false,
    }),
    neighbours: neighbours(),
  };
}

let shared: ReturnType<typeof build> | undefined;
export function siteMaterials() {
  if (!shared) {
    shared = build();
    Object.values(shared).forEach((material) => openable(material));
  }
  return shared;
}
