"use client";

import { Line } from "@react-three/drei";
import { useFrame } from "@react-three/fiber";
import { useMemo, useRef } from "react";
import { CanvasTexture, Color, SRGBColorSpace, type Mesh } from "three";
import { sunPosition } from "@/lib/geometry/sunPosition";
import { useViewerStore } from "@/store/useViewerStore";
import type { Vec3 } from "@/types/project";

const GOLD = new Color("#c8a56a").multiplyScalar(1.4);
const DIRECTIONS = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];

const BADGE_TINT = new Color(1.1, 1.1, 1.1);
const SUN = new Color("#ffcf87").multiplyScalar(3);

const badges = new Map<string, CanvasTexture>();
/** A lettered disc drawn in the scene, so the tower hides the ones behind it. */
function badge(label: string) {
  let texture = badges.get(label);
  if (texture) return texture;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 128;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#1c1814";
  ctx.beginPath();
  ctx.arc(64, 64, 58, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = "#c8a56a";
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.fillStyle = "#f4efe6";
  ctx.font = `${label.length === 1 ? 68 : 50}px Georgia, serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(label, 64, 68);
  texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  badges.set(label, texture);
  return texture;
}

/** Compass ring on the plaza and the sun's arc above it, for judging light and Vastu. */
export function SunPath({ radius }: { radius: number }) {
  const show = useViewerStore((s) => s.showSunPath || s.sunInUse);
  const site = useViewerStore((s) => s.site);
  const sun = useRef<Mesh>(null);

  const { ring, arc, ticks } = useMemo(() => {
    const north = (site.northAngleDeg * Math.PI) / 180;
    const around = (bearing: number, r: number): Vec3 => [
      Math.sin(bearing + north) * r,
      0.4,
      -Math.cos(bearing + north) * r,
    ];
    return {
      ring: Array.from({ length: 129 }, (_, i) => around((i / 128) * Math.PI * 2, radius)),
      ticks: DIRECTIONS.map((label, i) => ({
        label,
        from: around((i / 8) * Math.PI * 2, radius),
        to: around((i / 8) * Math.PI * 2, radius + (i % 2 ? 1.5 : 3)),
        at: around((i / 8) * Math.PI * 2, radius + 6),
      })),
      arc: Array.from({ length: 97 }, (_, i) => sunPosition({ ...site, hour: 6 + (i / 96) * 12 }).direction)
        .filter(([, y]) => y >= 0)
        .map(([x, y, z]): Vec3 => [x * radius, y * radius + 0.4, z * radius]),
    };
  }, [radius, site]);

  useFrame(() => {
    if (!sun.current) return;
    const state = useViewerStore.getState();
    const [x, y, z] = sunPosition({ ...state.site, hour: state.sunHour }).direction;
    sun.current.position.set(x * radius, y * radius + 0.4, z * radius);
    sun.current.visible = y > -0.02;
  });

  if (!show) return null;
  return (
    <group>
      <Line points={ring} color={GOLD} lineWidth={1.5} transparent opacity={0.8} />
      <Line points={arc} color={GOLD} lineWidth={2} dashed dashSize={2} gapSize={1.4} />
      {ticks.map(({ label, from, to, at }) => (
        <group key={label}>
          <Line points={[from, to]} color={GOLD} lineWidth={label.length === 1 ? 2.5 : 1.5} />
          <sprite position={[at[0], label.length === 1 ? 3.2 : 2.4, at[2]]} scale={label.length === 1 ? 6 : 4.2}>
            <spriteMaterial map={badge(label)} color={BADGE_TINT} fog={false} depthWrite={false} />
          </sprite>
        </group>
      ))}
      <mesh ref={sun}>
        <sphereGeometry args={[2.2, 32, 16]} />
        <meshBasicMaterial color={SUN} fog={false} />
      </mesh>
    </group>
  );
}
