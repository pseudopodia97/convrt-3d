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
import { useFrame } from "@react-three/fiber";
import { useRef } from "react";
import { ToneMappingMode } from "postprocessing";
import { HalfFloatType } from "three";
import { BLOOM_THRESHOLD } from "@/lib/materials/pbrPresets";
import { interior, SWAP } from "./interior";

const AO_INTENSITY = 2.2;
const ROOM_AO_RADIUS = 0.6;

/**
 * `aoRadius` is in meters: about 0.6 for interiors, several for a whole tower.
 * Tone mapping happens here, using the renderer's `toneMappingExposure`.
 */
export function PostFX({ aoRadius = 0.6 }: { aoRadius?: number }) {
  const ao = useRef<{ configuration: { aoRadius: number; intensity: number } }>(null);
  useFrame(() => {
    if (!ao.current) return;
    const { configuration } = ao.current;
    // Shading fades out around the swap, or it would outline the tower as it melts away.
    const intensity = AO_INTENSITY * Math.min(1, Math.max(0, Math.abs(interior.open - 0.85) * 8 - 0.4));
    const radius = interior.open > SWAP ? ROOM_AO_RADIUS : aoRadius;
    if (configuration.intensity !== intensity) configuration.intensity = intensity;
    if (configuration.aoRadius !== radius) configuration.aoRadius = radius;
  });
  return (
    <EffectComposer multisampling={0} frameBufferType={HalfFloatType}>
      <N8AO
        ref={ao as never}
        halfRes
        quality="medium"
        aoRadius={aoRadius}
        distanceFalloff={0.8}
        intensity={AO_INTENSITY}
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
