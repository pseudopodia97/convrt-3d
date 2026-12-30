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
import { towerUniforms } from "./towerState";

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

/** Neighbouring buildings: plain blocks by day, sparse lit windows at night. */
function neighbours() {
  const material = new MeshStandardMaterial({ color: "#bdbfc0", roughness: 0.95 });
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, towerUniforms);
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vAt;\nvarying vec3 vOut;")
      .replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
        vAt = (modelMatrix * instanceMatrix * vec4(position, 1.0)).xyz;
        vOut = normal;`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
        uniform float night;
        varying vec3 vAt;
        varying vec3 vOut;
        float cellHash(vec3 p) {
          p = fract(p * vec3(0.1031, 0.1130, 0.0973));
          p += dot(p, p.yzx + 33.33);
          return fract((p.x + p.y) * p.z);
        }`,
      )
      .replace(
        "#include <emissivemap_fragment>",
        `#include <emissivemap_fragment>
        if (abs(vOut.y) < 0.5) {
          vec2 grid = vec2((abs(vOut.x) > 0.5 ? vAt.z : vAt.x) / 3.4, vAt.y / 3.3);
          vec2 inCell = fract(grid);
          // Windows blend into an even tone before they get smaller than a pixel.
          float blur = clamp(max(fwidth(grid.x), fwidth(grid.y)) * 1.6, 0.0, 1.0);
          float pane = step(0.18, inCell.x) * step(inCell.x, 0.82) * step(0.3, inCell.y) * step(inCell.y, 0.8);
          float on = step(0.7, cellHash(vec3(floor(grid), vOut.x * 3.0 + vOut.z * 7.0 + 9.0)));
          diffuseColor.rgb *= 1.0 - 0.2 * mix(pane, 0.32, blur);
          totalEmissiveRadiance += vec3(1.0, 0.68, 0.38) * mix(pane * on, 0.1, blur) * night * 0.34;
        }`,
      );
  };
  return material;
}

function build() {
  const pool = radial([[0, "#ffffff"], [0.35, "#6b6b6b"], [1, "#000000"]]);
  return {
    paving: new MeshStandardMaterial({ map: paving(), roughness: 0.6 }),
    asphalt: new MeshStandardMaterial({ color: "#4b4c50", roughness: 0.82 }),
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
    dashes: new MeshStandardMaterial({ color: "#d9d6cf", roughness: 0.8 }),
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
export const siteMaterials = () => (shared ??= build());
