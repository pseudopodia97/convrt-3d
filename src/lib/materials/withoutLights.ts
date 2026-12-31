import { ShaderChunk, type Material } from "three";

type Kind = "POINT" | "SPOT" | "RECT_AREA";

/** The standard lighting code with some kinds of light left out. */
export const lightsExcept = (...kinds: Kind[]) =>
  kinds.reduce(
    (chunk, kind) => chunk.replaceAll(`( NUM_${kind}_LIGHTS > 0 )`, "( 0 > 1 )"),
    ShaderChunk.lights_fragment_begin,
  );

/** Makes a material ignore some kinds of light: they neither show on it nor cost anything. */
export function withoutLights<M extends Material>(material: M, ...kinds: Kind[]): M {
  const chunk = lightsExcept(...kinds);
  material.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace("#include <lights_fragment_begin>", chunk);
  };
  material.customProgramCacheKey = () => `without:${kinds.join()}`;
  return material;
}
