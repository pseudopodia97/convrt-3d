"use client";

import { Bloom, EffectComposer, N8AO, SMAA, ToneMapping } from "@react-three/postprocessing";
import { ToneMappingMode } from "postprocessing";
import { HalfFloatType } from "three";
import { BLOOM_THRESHOLD } from "@/lib/materials/pbrPresets";

/** `aoRadius` is in meters: about 0.6 for interiors, several for a whole tower. */
export function PostFX({ aoRadius = 0.6 }: { aoRadius?: number }) {
  return (
    <EffectComposer multisampling={0} frameBufferType={HalfFloatType}>
      <N8AO halfRes quality="medium" aoRadius={aoRadius} distanceFalloff={0.6} intensity={2.4} />
      <Bloom
        mipmapBlur
        luminanceThreshold={BLOOM_THRESHOLD}
        luminanceSmoothing={0.4}
        intensity={0.7}
        radius={0.72}
      />
      <ToneMapping mode={ToneMappingMode.ACES_FILMIC} />
      <SMAA />
    </EffectComposer>
  );
}
