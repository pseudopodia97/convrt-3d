"use client";

import {
  Bloom,
  BrightnessContrast,
  EffectComposer,
  HueSaturation,
  N8AO,
  SMAA,
  ToneMapping,
} from "@react-three/postprocessing";
import { ToneMappingMode } from "postprocessing";
import { HalfFloatType } from "three";
import { BLOOM_THRESHOLD } from "@/lib/materials/pbrPresets";

/**
 * `aoRadius` is in meters: about 0.8 for interiors, several for a whole tower.
 * Tone mapping happens here, using the renderer's `toneMappingExposure`.
 */
export function PostFX({ aoRadius = 0.8 }: { aoRadius?: number }) {
  return (
    <EffectComposer multisampling={0} frameBufferType={HalfFloatType}>
      <N8AO
        halfRes
        quality="medium"
        aoRadius={aoRadius}
        distanceFalloff={0.8}
        intensity={1.4}
        color="#3b3530"
      />
      <Bloom
        mipmapBlur
        luminanceThreshold={BLOOM_THRESHOLD}
        luminanceSmoothing={0.1}
        intensity={0.35}
        radius={0.7}
      />
      <ToneMapping mode={ToneMappingMode.AGX} />
      {/* AgX is deliberately flat; this restores clean whites and a little colour. */}
      <BrightnessContrast brightness={0.03} contrast={0.14} />
      <HueSaturation saturation={0.1} />
      <SMAA />
    </EffectComposer>
  );
}
