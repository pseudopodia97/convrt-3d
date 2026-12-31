import { AdditiveBlending, Color, MeshBasicMaterial, MeshStandardMaterial } from "three";
import { GLOW_MIN } from "@/lib/materials/pbrPresets";
import { openable, towerUniforms } from "../tower/towerState";

const HASH = `
  float villaHash(vec2 p) {
    p = fract(p * vec2(0.1031, 0.1130));
    p += dot(p, p.yx + 33.33);
    return fract((p.x + p.y) * p.x);
  }`;

/** Draws a pattern in meters from where each part stands, so parts of any size match up. */
function patterned(material: MeshStandardMaterial, key: string, body: string) {
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, { night: towerUniforms.night, time: villaTime });
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vAt;\nvarying vec3 vOut;")
      .replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
        #ifdef USE_INSTANCING
          vAt = (modelMatrix * instanceMatrix * vec4(position, 1.0)).xyz;
          vOut = normalize(mat3(instanceMatrix) * normal);
        #else
          vAt = (modelMatrix * vec4(position, 1.0)).xyz;
          vOut = normal;
        #endif`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>\nuniform float night;\nuniform float time;\nvarying vec3 vAt;\nvarying vec3 vOut;\n${HASH}`)
      .replace("#include <emissivemap_fragment>", `#include <emissivemap_fragment>\nfloat side = abs(vOut.x) > 0.5 ? vAt.z : vAt.x;\n${body}`);
  };
  material.customProgramCacheKey = () => `villa:${key}`;
  return material;
}

/** Seconds, for the pool. */
export const villaTime = { value: 0 };

function build() {
  return {
    concrete: patterned(
      new MeshStandardMaterial({ color: "#c9c4ba", roughness: 0.82 }),
      "concrete",
      `float cloud = sin(vAt.x * 1.7 + sin(vAt.z * 1.3)) * sin(vAt.z * 1.9 + vAt.y * 2.1);
       diffuseColor.rgb *= 0.97 + 0.03 * cloud;
       // Joints between the boards it was cast in.
       float board = abs(fract(side / 2.4) - 0.5);
       diffuseColor.rgb *= abs(vOut.y) < 0.5 ? 1.0 - 0.18 * smoothstep(0.496, 0.499, board) : 1.0;`,
    ),
    stone: patterned(
      new MeshStandardMaterial({ color: "#b3a48e", roughness: 0.9 }),
      "stone",
      `float course = vAt.y / 0.19;
       float along = side / 0.62 + villaHash(vec2(floor(course), 3.0)) * 7.0;
       vec2 cell = vec2(fract(along), fract(course));
       float tone = villaHash(vec2(floor(along) + 17.0, floor(course) + 5.0));
       float fine = 1.0 - clamp(max(fwidth(along), fwidth(course)) * 1.6, 0.0, 1.0);
       diffuseColor.rgb *= mix(1.0, 0.72 + 0.46 * tone, fine);
       float joint = max(smoothstep(0.44, 0.5, abs(cell.y - 0.5)), smoothstep(0.475, 0.5, abs(cell.x - 0.5)));
       diffuseColor.rgb *= 1.0 - 0.55 * joint * fine;`,
    ),
    timber: patterned(
      new MeshStandardMaterial({ color: "#a5713f", roughness: 0.62 }),
      "timber",
      `diffuseColor.rgb *= 0.88 + 0.2 * villaHash(vec2(floor(side / 0.125), 2.0));`,
    ),
    decking: patterned(
      new MeshStandardMaterial({ color: "#a98055", roughness: 0.7 }),
      "decking",
      `float plank = vAt.z / 0.14;
       float sharp = 1.0 - clamp(fwidth(plank) * 1.5, 0.0, 1.0);
       diffuseColor.rgb *= mix(1.0, 0.86 + 0.24 * villaHash(vec2(floor(plank), 1.0)), sharp);
       diffuseColor.rgb *= 1.0 - 0.6 * smoothstep(0.45, 0.5, abs(fract(plank) - 0.5)) * sharp;`,
    ),
    tile: patterned(
      new MeshStandardMaterial({ color: "#a8583a", roughness: 0.8 }),
      "tile",
      `float row = vAt.y / 0.13;
       float across = (abs(vOut.x) > abs(vOut.z) ? vAt.z : vAt.x) / 0.24;
       float sharp = 1.0 - clamp(max(fwidth(row), fwidth(across)) * 1.3, 0.0, 1.0);
       diffuseColor.rgb *= mix(1.0, 0.8 + 0.35 * villaHash(vec2(floor(across), floor(row))), sharp);
       diffuseColor.rgb *= 1.0 - 0.5 * smoothstep(0.7, 1.0, fract(row)) * sharp;
       diffuseColor.rgb *= 0.82 + 0.18 * sin(fract(across) * 3.1416);`,
    ),
    shingle: patterned(
      new MeshStandardMaterial({ color: "#6b5440", roughness: 0.9 }),
      "shingle",
      `float row = vAt.y / 0.11;
       float across = (abs(vOut.x) > abs(vOut.z) ? vAt.z : vAt.x) / 0.18 + floor(row) * 0.5;
       float sharp = 1.0 - clamp(max(fwidth(row), fwidth(across)) * 1.3, 0.0, 1.0);
       diffuseColor.rgb *= mix(1.0, 0.72 + 0.5 * villaHash(vec2(floor(across), floor(row))), sharp);
       diffuseColor.rgb *= 1.0 - 0.5 * smoothstep(0.75, 1.0, fract(row)) * sharp;`,
    ),
    /** Moving ripples bend its reflections, over a pale floor crossed by light. */
    water: patterned(
      new MeshStandardMaterial({ color: "#2f8f9a", roughness: 0.05, metalness: 0.05 }),
      "water",
      `vec2 w = vAt.xz;
       vec2 slope = vec2(
         cos(w.x * 3.1 + time * 1.1 + sin(w.y * 2.3 + time * 0.7)) + 0.6 * cos(w.x * 6.7 - w.y * 4.1 + time * 1.7),
         cos(w.y * 3.7 - time * 0.9 + sin(w.x * 1.9 - time * 0.6)) + 0.6 * cos(w.y * 7.3 + w.x * 3.3 - time * 1.5));
       normal = normalize((viewMatrix * vec4(normalize(vec3(slope.x * 0.028, 1.0, slope.y * 0.028)), 0.0)).xyz);
       vec2 q = w * 1.9 + slope * 0.16;
       float web = pow(1.0 - abs(sin(q.x + sin(q.y * 1.3 + time * 0.5)) * sin(q.y + sin(q.x * 1.1 - time * 0.4))), 6.0);
       diffuseColor.rgb += vec3(0.10, 0.16, 0.15) * web;
       // Lit from under the surface after dark.
       totalEmissiveRadiance += vec3(0.05, 0.42, 0.5) * (0.55 + 0.9 * web) * night;`,
    ),
    glow: new MeshStandardMaterial({ color: "#f3e3cc", emissive: new Color("#ffb46b"), emissiveIntensity: GLOW_MIN }),
    hedge: new MeshStandardMaterial({ color: "#4f6a3a", roughness: 1 }),
    leaf: new MeshStandardMaterial({ color: "#5e8347", roughness: 0.75, side: 2 }),
    /** Lamplight in windows seen from the garden. Faded by hand. */
    pane: new MeshBasicMaterial({ color: "#ffad62", blending: AdditiveBlending, transparent: true, depthWrite: false, opacity: 0, fog: false }),
  };
}

let shared: ReturnType<typeof build> | undefined;
export function villaMaterials() {
  if (!shared) {
    shared = build();
    Object.values(shared).forEach((material) => openable(material));
  }
  return shared;
}
