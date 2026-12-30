"use client";

import { useFrame } from "@react-three/fiber";
import { useMemo, useRef } from "react";
import { CanvasTexture, Color, MeshStandardMaterial, SRGBColorSpace, type Group } from "three";
import { usePbrMaterials } from "@/lib/materials/pbrPresets";
import { Box } from "./primitives";

interface TrayCeilingProps {
  size: [width: number, depth: number];
  /** Room centre in plan. */
  at: [x: number, z: number];
  /** Underside of the lower ceiling. */
  height?: number;
  border?: number;
  recess?: number;
}

const SLAB = 0.04;
const STRIP = 0.018;

/** Light grazing inwards from the cove, painted instead of lit: four more area lights are too slow. */
function coveWash() {
  const size = 256;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext("2d")!;
  const image = ctx.createImageData(size, size);
  for (let i = 0; i < size * size; i++) {
    const x = i % size;
    const y = Math.floor(i / size);
    const edge = Math.min(x, y, size - 1 - x, size - 1 - y) / (size / 2);
    const v = 255 * (0.12 + 0.88 * Math.exp(-edge * 5));
    image.data.set([v, v, v, 255], i * 4);
  }
  ctx.putImageData(image, 0, 0);
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  return texture;
}

/**
 * Recessed ceiling with a continuous LED cove. It exists only while the camera is below it, so
 * the dollhouse stays open from above, and inside a room the sun enters only through windows.
 */
export function TrayCeiling({ size, at, height = 2.7, border = 0.5, recess = 0.16 }: TrayCeilingProps) {
  const m = usePbrMaterials();
  const group = useRef<Group>(null);
  const [w, d] = size;
  const innerW = w - border * 2;
  const innerD = d - border * 2;
  const top = height + recess;

  const trayMaterial = useMemo(
    () =>
      new MeshStandardMaterial({
        color: m.plaster.color,
        roughness: 1,
        emissive: new Color("#ffd3a1"),
        emissiveMap: coveWash(),
        emissiveIntensity: 0.55,
      }),
    [m],
  );

  useFrame(({ camera }) => {
    if (group.current) group.current.visible = camera.position.y < height;
  });

  // Two millimeters below the wall tops, so the surfaces never flicker against each other.
  const lower = height + SLAB / 2 - 0.002;
  const strip = height + SLAB + STRIP / 2;
  return (
    <group ref={group} position={[at[0], 0, at[1]]} visible={false}>
      {[-1, 1].map((side) => (
        <group key={side}>
          <Box
            size={[w, SLAB, border]}
            at={[0, lower, (side * (d - border)) / 2]}
            material={m.plaster}
          />
          <Box
            size={[border, SLAB, innerD]}
            at={[(side * (w - border)) / 2, lower, 0]}
            material={m.plaster}
          />
          <Box
            size={[innerW, STRIP, STRIP]}
            at={[0, strip, (side * (innerD - STRIP)) / 2]}
            material={m.ledWarm}
          />
          <Box
            size={[STRIP, STRIP, innerD]}
            at={[(side * (innerW - STRIP)) / 2, strip, 0]}
            material={m.ledWarm}
          />
          <Box
            size={[innerW + 0.08, recess, 0.04]}
            at={[0, height + recess / 2, side * (innerD / 2 + 0.02)]}
            material={m.plaster}
          />
          <Box
            size={[0.04, recess, innerD]}
            at={[side * (innerW / 2 + 0.02), height + recess / 2, 0]}
            material={m.plaster}
          />
        </group>
      ))}
      <mesh position={[0, top, 0]} rotation-x={Math.PI / 2} material={trayMaterial} receiveShadow>
        <planeGeometry args={[innerW, innerD]} />
      </mesh>
      {/* Blocks the sun above the tray; its underside is hidden by the plane. */}
      <Box size={[w, SLAB, d]} at={[0, top + SLAB, 0]} material={m.plaster} />
    </group>
  );
}
