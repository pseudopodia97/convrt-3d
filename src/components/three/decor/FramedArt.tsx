"use client";

import { useMemo } from "react";
import { CanvasTexture, MeshStandardMaterial, SRGBColorSpace } from "three";
import { usePbrMaterials } from "@/lib/materials/pbrPresets";
import type { Vec3 } from "@/types/project";
import { Box } from "../millwork/primitives";

/** Quiet abstract composition in the project palette. */
function artwork(aspect: number) {
  const canvas = document.createElement("canvas");
  canvas.width = 768;
  canvas.height = Math.round(768 / aspect);
  const ctx = canvas.getContext("2d")!;
  const { width: w, height: h } = canvas;
  ctx.fillStyle = "#efe9df";
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = "#4a667a";
  ctx.beginPath();
  ctx.ellipse(w * 0.4, h * 0.95, w * 0.34, h * 0.52, 0, Math.PI, 0);
  ctx.fill();
  ctx.fillStyle = "#c89f76";
  ctx.beginPath();
  ctx.ellipse(w * 0.68, h * 0.95, w * 0.24, h * 0.34, 0, Math.PI, 0);
  ctx.fill();
  ctx.fillStyle = "#d9b48c";
  ctx.beginPath();
  ctx.arc(w * 0.7, h * 0.3, Math.min(w, h) * 0.11, 0, Math.PI * 2);
  ctx.fill();
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

interface FramedArtProps {
  width: number;
  height: number;
  /** Centre of the artwork, on the wall surface. */
  at: Vec3;
  /** Rotation about Y. At 0 the art faces +Z. */
  turn?: number;
}

/** Framed print with a brass picture light above it. */
export function FramedArt({ width, height, at, turn = 0 }: FramedArtProps) {
  const { bronze, brass, ledWarm } = usePbrMaterials();
  const print = useMemo(
    () => new MeshStandardMaterial({ map: artwork(width / height), roughness: 0.9 }),
    [width, height],
  );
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
      <pointLight position={[0, lamp - 0.08, 0.2]} color="#ffd9ae" intensity={0.22} distance={1.6} />
    </group>
  );
}
