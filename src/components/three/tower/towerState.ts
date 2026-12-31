import { backdropUniforms } from "../DollhouseBackdrop";
import { lightsExcept } from "@/lib/materials/withoutLights";
import { DataTexture, NearestFilter, RGBAFormat, UnsignedByteType, Vector2, Vector4, AdditiveBlending, type Material } from "three";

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
  /** Parts above this height are cut away while a home is open. */
  openCut: { value: 1e6 },
  /** Parts above this height belong to the floors over the home. */
  openAbove: { value: 1e6 },
  /** 1 when inside: only the opened home's own facade is cut, and the rest stays whole. */
  openWalk: { value: 0 },
  /** The opened home's outline: x from, x to, z from, z to. */
  openBox: { value: new Vector4() },
  /** Brightens the view outside while the camera is indoors. */
  openGain: { value: 1 },
  /** Blends everything left into the dollhouse backdrop. */
  openVeil: { value: 0 },
  viewHeight: { value: 1 },
  ...backdropUniforms,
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

/** Sun and sky only. An opened home's lamps can't reach outdoors, but would cost every pixel there. */
const DAYLIGHT_ONLY = lightsExcept("POINT", "SPOT", "RECT_AREA");

/**
 * Lets a tower or site material take part in opening a home: the home's own facade is cut away
 * cleanly, and the rest can melt into the backdrop. Apply it last, after other patches. Without `cut` it
 * stays, for the skin that takes the place of what was cut.
 */
export function openable<M extends Material>(material: M, cut = true): M {
  const patch = material.onBeforeCompile;
  const key = material.customProgramCacheKey();
  const veil =
    material.blending === AdditiveBlending
      ? "gl_FragColor.rgb *= (1.0 - openVeil) * openGain;"
      : /* glsl */ `gl_FragColor.rgb = mix(gl_FragColor.rgb * openGain, mix(backdropBottom, backdropTop, smoothstep(0.0, 1.0, gl_FragCoord.y / viewHeight)), openVeil);`;
  material.onBeforeCompile = (shader, renderer) => {
    patch.call(material, shader, renderer);
    Object.assign(shader.uniforms, towerUniforms);
    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        `#include <common>
        uniform float openCut;
        uniform float openAbove;
        uniform float openWalk;
        uniform vec4 openBox;
        varying float vOpens;`,
      )
      .replace(
        "#include <project_vertex>",
        `#include <project_vertex>
        #ifdef USE_INSTANCING
          vec3 partAt = (modelMatrix * instanceMatrix[3]).xyz;
        #else
          vec3 partAt = (modelMatrix * vec4(transformed, 1.0)).xyz;
        #endif
        float partHeight = partAt.y;
        float ofHome = step(partHeight, openAbove) * step(openBox.x, partAt.x) * step(partAt.x, openBox.y)
          * step(openBox.z, partAt.z) * step(partAt.z, openBox.w);
        vOpens = ${cut ? "step(openCut, partHeight) * mix(1.0, ofHome, openWalk)" : "0.0"};`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
        uniform float openVeil;
        uniform float openGain;
        uniform float viewHeight;
        uniform vec3 backdropTop;
        uniform vec3 backdropBottom;
        varying float vOpens;`,
      )
      .replace(
        "#include <clipping_planes_fragment>",
        `#include <clipping_planes_fragment>
        // A shader that can discard stops the GPU skipping hidden pixels, so it is only compiled in
        // while a home is open, which is when its lamps are in the scene.
        #if NUM_POINT_LIGHTS > 0
          if (vOpens > 0.5) discard;
        #endif`,
      )
      .replace("#include <lights_fragment_begin>", DAYLIGHT_ONLY)
      .replace("#include <fog_fragment>", `#include <fog_fragment>\n${veil}`);
  };
  material.customProgramCacheKey = () => `openable:${cut}:${key}`;
  return material;
}

/**
 * While a home stands open, everything outdoors is backdrop (`walk` 0) or the view from inside it
 * (`walk` 1). The home's own piece of facade is always cut out, and what is above it stays out
 * until the camera is under the ceiling.
 */
export function setOpening(home: boolean, walk: number, level: number, floorHeight: number, viewHeight: number) {
  const u = towerUniforms;
  u.openCut.value = home ? level - 0.1 : 1e6;
  u.openAbove.value = home ? level + floorHeight - 0.5 : 1e6;
  u.openWalk.value = walk > 0.95 ? 1 : 0;
  u.openVeil.value = home ? 1 - walk : 0;
  u.viewHeight.value = viewHeight;
}
