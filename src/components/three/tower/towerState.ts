import { DataTexture, NearestFilter, RGBAFormat, UnsignedByteType, Vector2, type Material } from "three";

/** Covers the tallest tower the schema allows, plus index 0 for the lobby and roof. */
const MAX_FLOORS = 128;

/** One texel per floor. Red: matches the filters. Green: highlight. Blue: a filter is on. */
const data = new Uint8Array(MAX_FLOORS * 4).fill(255);
for (let i = 0; i < MAX_FLOORS; i++) data[i * 4 + 1] = data[i * 4 + 2] = 0;
const floors = new DataTexture(data, MAX_FLOORS, 1, RGBAFormat, UnsignedByteType);
floors.minFilter = floors.magFilter = NearestFilter;
floors.needsUpdate = true;

/** Uniforms shared by every tower material, so one write per frame drives them all. */
export const towerUniforms = {
  floorState: { value: floors },
  /** 0 in daylight, 1 at night. */
  night: { value: 0 },
  /** Height, and distance from the axis to the facade, for reflections on the ground. */
  towerSize: { value: new Vector2(98, 17) },
};

const current = {
  match: new Float32Array(MAX_FLOORS).fill(1),
  glow: new Float32Array(MAX_FLOORS),
};

export interface FloorTargets {
  /** Null when no filter is on. */
  matching: Set<number> | null;
  hovered: number | null;
  selected: number | null;
}

/** Eases every floor towards its wanted look. Call once per frame. */
export function stepFloors({ matching, hovered, selected }: FloorTargets, delta: number) {
  const ease = 1 - Math.exp(-delta * 9);
  let changed = false;
  const filtering = matching ? 255 : 0;
  for (let i = 0; i < MAX_FLOORS; i++) {
    const match = i === 0 || !matching || matching.has(i) ? 1 : 0;
    const glow = i === 0 ? 0 : i === hovered ? 1 : i === selected ? 0.7 : 0;
    current.match[i] += (match - current.match[i]) * ease;
    current.glow[i] += (glow - current.glow[i]) * ease;
    const m = Math.round(current.match[i] * 255);
    const g = Math.round(current.glow[i] * 255);
    if (data[i * 4] !== m || data[i * 4 + 1] !== g || data[i * 4 + 2] !== filtering) {
      data[i * 4] = m;
      data[i * 4 + 1] = g;
      data[i * 4 + 2] = filtering;
      changed = true;
    }
  }
  if (changed) floors.needsUpdate = true;
}

export function stepNight(target: number, delta: number) {
  towerUniforms.night.value += (target - towerUniforms.night.value) * (1 - Math.exp(-delta * 3.5));
}

/**
 * Lets a standard material read its floor's state. `emissive` is GLSL added where the material
 * sums its own light; it can use `floorGlow`, `night`, `vLocal` (-0.5 to 0.5 across the box),
 * `vSize` in meters and `vFace` (the box's own normal).
 */
export function floorAware<M extends Material>(material: M, emissive = "", declarations = ""): M {
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, towerUniforms);
    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        /* glsl */ `#include <common>
        attribute float floorIndex;
        attribute vec4 paneInfo;
        varying float vFloor;
        varying vec4 vPane;
        varying vec3 vLocal;
        varying vec3 vSize;
        varying vec3 vFace;
        varying vec3 vEye;`,
      )
      .replace(
        "#include <begin_vertex>",
        /* glsl */ `#include <begin_vertex>
        vFloor = floorIndex;
        vPane = paneInfo;
        vLocal = position;
        vFace = normal;
        mat3 turn = mat3(instanceMatrix);
        vSize = vec3(length(turn[0]), length(turn[1]), length(turn[2]));
        vec3 worldAt = (modelMatrix * instanceMatrix * vec4(position, 1.0)).xyz;
        vec3 ray = worldAt - cameraPosition;
        vEye = vec3(
          dot(ray, turn[0]) / vSize.x,
          dot(ray, turn[1]) / vSize.y,
          dot(ray, turn[2]) / vSize.z
        );`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        /* glsl */ `#include <common>
        uniform sampler2D floorState;
        uniform float night;
        varying float vFloor;
        varying vec4 vPane;
        varying vec3 vLocal;
        varying vec3 vSize;
        varying vec3 vFace;
        varying vec3 vEye;
        ${declarations}`,
      )
      .replace(
        "#include <emissivemap_fragment>",
        /* glsl */ `#include <emissivemap_fragment>
        vec4 floorTexel = texelFetch(floorState, ivec2(int(vFloor + 0.5), 0), 0);
        float floorGlow = floorTexel.g;
        ${emissive}`,
      )
      .replace(
        "#include <opaque_fragment>",
        /* glsl */ `
        // Floors outside the filter fade towards a quiet grey-blue.
        vec3 quiet = vec3(dot(outgoingLight, vec3(0.2126, 0.7152, 0.0722))) * vec3(0.26, 0.29, 0.34);
        outgoingLight = mix(quiet, outgoingLight, floorTexel.r);
        #include <opaque_fragment>`,
      );
  };
  material.customProgramCacheKey = () => `floor-aware:${emissive}${declarations}`;
  return material;
}
