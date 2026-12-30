"use client";

import { useMemo } from "react";
import { MeshStandardMaterial, Object3D, type SpotLight } from "three";
import { usePbrMaterials } from "@/lib/materials/pbrPresets";
import { abstractPainting, colourTexture, minimalPainting } from "@/lib/materials/proceduralTextures";
import type { Vec3 } from "@/types/project";
import { usePresetLight, type PresetLevels } from "../lighting/usePresetLight";
import { Box } from "../millwork/primitives";

const LAMP: PresetLevels = {
  DAY: { intensity: 0.7 },
  GOLDEN_HOUR: { intensity: 1.2 },
  NIGHT: { intensity: 1.6 },
};

interface FramedArtProps {
  width: number;
  height: number;
  /** Centre of the artwork, on the wall surface. */
  at: Vec3;
  /** Rotation about Y. At 0 the art faces +Z. */
  turn?: number;
  /** Adds the real picture light. Leave it off where many lights are already on. */
  lit?: boolean;
  /** A quiet geometric piece instead of the painted landscape. */
  minimal?: boolean;
}

/** Framed canvas with a brass picture light that grazes down the wall behind it. */
export function FramedArt({ width, height, at, turn = 0, lit = true, minimal = false }: FramedArtProps) {
  const { bronze, brass, ledWarm, warmWash } = usePbrMaterials();
  const print = useMemo(() => {
    const paint = colourTexture((minimal ? minimalPainting : abstractPainting)(width / height));
    return new MeshStandardMaterial({
      map: paint,
      // Thick paint and the canvas weave drawn into it both catch the picture light.
      bumpMap: paint,
      bumpScale: 2.5,
      roughness: 0.8,
    });
  }, [width, height, minimal]);
  const light = usePresetLight<SpotLight>(LAMP);
  const target = useMemo(() => new Object3D(), []);
  const lamp = height / 2 + 0.09;
  return (
    <group position={at} rotation-y={turn}>
      <Box size={[width + 0.05, height + 0.05, 0.03]} at={[0, 0, 0.015]} material={bronze} />
      <mesh material={print} position-z={0.032} receiveShadow>
        <planeGeometry args={[width, height]} />
      </mesh>
      <Box size={[0.02, 0.02, 0.14]} at={[0, lamp, 0.07]} material={brass} />
      <Box size={[width * 0.45, 0.022, 0.03]} at={[0, lamp, 0.14]} material={brass} />
      <Box size={[width * 0.43, 0.004, 0.018]} at={[0, lamp - 0.013, 0.14]} material={ledWarm} />
      {/* Its pool of light, painted where no real lamp is used. */}
      {!lit && (
        <mesh material={warmWash} position={[0, lamp - height * 0.45, 0.036]} rotation-z={Math.PI} renderOrder={1}>
          <planeGeometry args={[width * 0.9, height * 0.9]} />
        </mesh>
      )}
      <primitive object={target} position={[0, -height, 0.02]} />
      {lit && <spotLight
        ref={light}
        target={target}
        position={[0, lamp + 0.12, 0.34]}
        color="#ffdfb0"
        intensity={0}
        angle={1.15}
        penumbra={1}
        distance={5}
        decay={2}
        castShadow
        shadow-mapSize={[1024, 1024]}
        shadow-camera-near={0.03}
        shadow-bias={-0.001}
        shadow-normalBias={0.004}
      />}
    </group>
  );
}
