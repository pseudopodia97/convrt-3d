"use client";

import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef, type RefObject } from "react";
import {
  BackSide,
  BoxGeometry,
  CircleGeometry,
  Color,
  CylinderGeometry,
  Fog,
  PlaneGeometry,
  ShaderMaterial,
  type Mesh,
  type MeshBasicMaterial,
} from "three";
import type { Part } from "@/lib/geometry/facade";
import type { LightingPreset } from "@/lib/geometry/sunPosition";
import type { TowerLayout } from "@/lib/geometry/towerLayout";
import { seeded } from "@/lib/materials/proceduralTextures";
import { useViewerStore } from "@/store/useViewerStore";
import { clump } from "./foliage";
import { Instances } from "./Instances";
import { siteMaterials } from "./siteMaterials";
import { interior } from "../interior";
import { towerUniforms } from "./towerState";

const ROAD = 11;
const VERGE = 4;
const REACH = 520;

interface Haze {
  color: Color;
  /** Meters from clear to fully hazy. */
  depth: number;
  /** How much of the photographed sky the haze colour covers, even overhead. */
  cover: number;
}

/** The night photo has a brown, light-polluted sky, so most of it is covered with a deep blue. */
export const HAZE: Record<LightingPreset, Haze> = {
  DAY: { color: new Color("#c3d6e6"), depth: 620, cover: 0 },
  GOLDEN_HOUR: { color: new Color("#e0a47c"), depth: 560, cover: 0 },
  NIGHT: { color: new Color("#232a3a"), depth: 520, cover: 0.82 },
};

const trunkShape = new CylinderGeometry(0.35, 0.5, 1, 7);
const poleShape = new CylinderGeometry(0.5, 0.5, 1, 8);
const crownShapes = [clump(3, 6), clump(8, 7)];
const poolShape = new PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
const box = new BoxGeometry(1, 1, 1);

const part = (x: number, y: number, z: number, sx: number, sy: number, sz: number, angle = 0): Part => ({
  x, y, z, angle, sx, sy, sz, floor: 0,
});

/** Half-sizes of the plot, widened if the tower needs more room than the plot gives. */
export function plotSize(plotWidth: number, plotDepth: number, { bounds }: TowerLayout) {
  const margin = 9;
  return {
    hx: Math.max(plotWidth / 2, -bounds.x0 + margin, bounds.x1 + margin),
    hz: Math.max(plotDepth / 2, -bounds.z0 + margin, bounds.z1 + margin),
  };
}

function plan(hx: number, hz: number, layout: TowerLayout) {
  const random = seeded(29);
  const rx = hx + VERGE + ROAD / 2;
  const rz = hz + VERGE + ROAD / 2;
  const { bounds } = layout;

  // Four roads round the plot, running on into the haze.
  const roads = [
    part(0, 0.03, -rz, REACH * 2, 0.02, ROAD),
    part(0, 0.03, rz, REACH * 2, 0.02, ROAD),
    part(-rx, 0.035, 0, ROAD, 0.02, REACH * 2),
    part(rx, 0.035, 0, ROAD, 0.02, REACH * 2),
  ];
  const glow: Part[] = [];
  const dashes: Part[] = [];
  for (const side of [-1, 1]) {
    for (const edge of [-1, 1]) {
      const at = edge * (ROAD / 2 - 0.35);
      // Broken at the crossings.
      const innerX = rx - ROAD / 2;
      const innerZ = rz - ROAD / 2;
      glow.push(part(0, 0.07, side * rz + at, innerX * 2, 0.05, 0.14));
      glow.push(part(side * rx + at, 0.07, 0, 0.14, 0.05, innerZ * 2));
      for (const far of [-1, 1]) {
        const runX = REACH - rx - ROAD / 2;
        const runZ = REACH - rz - ROAD / 2;
        glow.push(part(far * (rx + ROAD / 2 + runX / 2), 0.07, side * rz + at, runX, 0.05, 0.14));
        glow.push(part(side * rx + at, 0.07, far * (rz + ROAD / 2 + runZ / 2), 0.14, 0.05, runZ));
      }
    }
    for (let d = -240; d <= 240; d += 7) {
      if (Math.abs(Math.abs(d) - rx) > ROAD * 0.7) dashes.push(part(d, 0.055, side * rz, 3, 0.02, 0.13));
      if (Math.abs(Math.abs(d) - rz) > ROAD * 0.7) dashes.push(part(side * rx, 0.055, d, 0.13, 0.02, 3));
    }
  }

  // Trees line the plot edge and the far pavements, leaving the entrance on the south side open.
  const trunks: Part[] = [];
  const crowns: Part[][] = [[], []];
  const tree = (x: number, z: number, scale: number) => {
    const h = 2.6 * scale;
    trunks.push(part(x, h / 2, z, 0.4 * scale, h, 0.4 * scale));
    const size = (4.6 + random() * 1.4) * scale;
    crowns[random() > 0.5 ? 1 : 0].push(
      part(x, h + size * 0.3, z, size, size * (0.85 + random() * 0.3), size, random() * 6),
    );
  };
  const line = (count: number, place: (t: number) => [number, number], keep = () => true as boolean) => {
    for (let i = 0; i < count; i++) {
      const [x, z] = place((i + 0.5) / count);
      if (keep()) tree(x + (random() - 0.5), z + (random() - 0.5), 0.85 + random() * 0.4);
    }
  };
  const perX = Math.round((hx * 2) / 7.5);
  const perZ = Math.round((hz * 2) / 7.5);
  line(perX, (t) => [(t - 0.5) * hx * 2, -hz + 2.2]);
  line(perZ, (t) => [-hx + 2.2, (t - 0.5) * hz * 2]);
  line(perZ, (t) => [hx - 2.2, (t - 0.5) * hz * 2]);
  for (const side of [-1, 1]) {
    line(Math.round(perX * 0.32), (t) => [side * (hx * 0.36 + t * hx * 0.6), hz - 2.2]);
    line(16, (t) => [(t - 0.5) * 300, side * (rz + ROAD / 2 + 2.5)], () => random() > 0.25);
    line(16, (t) => [side * (rx + ROAD / 2 + 2.5), (t - 0.5) * 300], () => random() > 0.25);
  }

  // Lamps along the plot edge and both sides of the entrance walk.
  const spots: [number, number][] = [];
  for (let x = -hx + 6; x <= hx - 6; x += 12) spots.push([x, -hz - 1.2], [x, hz + 1.2]);
  for (let z = -hz + 6; z <= hz - 6; z += 12) spots.push([-hx - 1.2, z], [hx + 1.2, z]);
  const poles = spots.map(([x, z]) => part(x, 2.3, z, 0.12, 4.6, 0.12));
  const heads = spots.map(([x, z]) => part(x, 4.65, z, 0.42, 0.14, 0.42));
  const bollards: Part[] = [];
  const front = bounds.z1 + 2;
  for (let z = front; z < hz - 1; z += 2.6) {
    for (const x of [-5.4, 5.4]) bollards.push(part(x, 0.55, z, 0.16, 0.9, 0.16));
  }
  const pools = [
    ...spots.map(([x, z]) => part(x, 0.12, z, 13, 1, 13)),
    ...bollards.map((b) => part(b.x, 0.125, b.z, 3.6, 1, 3.6)),
    part(0, 0.115, 0, (bounds.x1 - bounds.x0) * 1.55, 1, (bounds.z1 - bounds.z0) * 1.55),
  ];

  // City blocks on a street grid, lower beside the tower and never taller than it.
  const buildings: Part[] = [];
  const blockX = 2 * rx;
  const blockZ = 2 * rz;
  for (let i = -4; i <= 4; i++) {
    for (let j = -4; j <= 4; j++) {
      if (i === 0 && j === 0) continue;
      for (const [u, v] of [[-0.24, -0.23], [0.24, -0.23], [-0.24, 0.23], [0.24, 0.23]]) {
        if (random() < 0.16) continue;
        const w = blockX * (0.24 + random() * 0.14);
        const d = blockZ * (0.24 + random() * 0.12);
        const [x, z] = [(i + u) * blockX, (j + v) * blockZ];
        // Low enough inside the camera's orbit to keep the plaza in view, rising beyond it.
        const beyond = Math.max(0, Math.hypot(x, z) - layout.height * 1.7);
        const tallest = Math.min(layout.height * 0.6, beyond * 0.32);
        const h = 5 + random() ** 1.5 * 6 + (0.25 + random() ** 1.7 * 0.75) * tallest;
        buildings.push(part(x, h / 2, z, w, h, d));
        // A set-back top on the taller ones breaks up the box shapes.
        if (h > 9 && beyond > 0 && h <= 30 && random() > 0.4) {
          const [shiftX, shiftZ] = [(random() - 0.5) * w * 0.3, (random() - 0.5) * d * 0.3];
          buildings.push(part(x + shiftX, h + 1.6, z + shiftZ, w * 0.55, 3.2, d * 0.6));
        }
        if (h > 30) buildings.push(part(x, h + 2.5, z, w * 0.6, 5, d * 0.6));
      }
    }
  }
  return { roads, glow, dashes, trunks, crowns, poles, heads, bollards, pools, buildings, front };
}

/** Carries the haze up into the sky, so the city dissolves into it with no hard horizon. */
export function HazeDome({ fog }: { fog: RefObject<Fog> }) {
  const mesh = useRef<Mesh>(null);
  const material = useMemo(
    () =>
      new ShaderMaterial({
        side: BackSide,
        transparent: true,
        depthWrite: false,
        uniforms: { haze: { value: new Color("#c3d6e6") }, openVeil: towerUniforms.openVeil, cover: { value: 0 } },
        vertexShader: /* glsl */ `
          varying vec3 dir;
          void main() {
            dir = position;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }`,
        fragmentShader: /* glsl */ `
          uniform vec3 haze;
          uniform float openVeil;
          uniform float cover;
          varying vec3 dir;
          void main() {
            float up = normalize(dir).y;
            float low = exp(-max(up, 0.0) * 11.0);
            // Covered skies darken towards the top.
            vec3 colour = haze * mix(1.0, mix(0.4, 1.0, low), step(0.01, cover));
            gl_FragColor = vec4(colour, max(low * 0.97, cover) * (1.0 - openVeil));
          }`,
      }),
    [],
  );
  useEffect(() => () => material.dispose(), [material]);
  useFrame(({ camera }, delta) => {
    if (!mesh.current) return;
    mesh.current.position.copy(camera.position);
    const { haze, cover } = (mesh.current.material as ShaderMaterial).uniforms;
    haze.value.copy(fog.current.color);
    const wanted = HAZE[useViewerStore.getState().lightingPreset].cover;
    cover.value += (wanted - cover.value) * (1 - Math.exp(-Math.min(delta, 0.1) * 3.5));
  });
  return (
    <mesh ref={mesh} material={material} renderOrder={-10} frustumCulled={false}>
      <sphereGeometry args={[2300, 48, 32]} />
    </mesh>
  );
}

/** Plaza, streets and neighbourhood. Kept pale and hazy so the tower stays the subject. */
export function SiteContext({ layout, plotWidth, plotDepth }: {
  layout: TowerLayout;
  plotWidth: number;
  plotDepth: number;
}) {
  const m = siteMaterials();
  const { hx, hz } = plotSize(plotWidth, plotDepth, layout);
  const p = useMemo(() => plan(hx, hz, layout), [hx, hz, layout]);
  const pools = useRef<Mesh>(null);
  const plaza = useMemo(() => {
    const g = new BoxGeometry(hx * 2, 0.2, hz * 2);
    const { uv, position } = g.attributes;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, position.getX(i), position.getZ(i));
    return g;
  }, [hx, hz]);
  const pondShape = useMemo(() => new CircleGeometry(4.2, 64).rotateX(-Math.PI / 2), []);
  const range = useRef(620);
  const fog = useRef(new Fog("#c3d6e6", 200, 820));

  useEffect(() => {
    return () => {
      plaza.dispose();
      pondShape.dispose();
    };
  }, [plaza, pondShape]);

  useEffect(() => {
    const { x0, x1, z0, z1 } = layout.bounds;
    towerUniforms.towerSize.value.set(layout.height, (x1 - x0 + z1 - z0) / 4);
  }, [layout]);

  useFrame(({ scene, camera }, delta) => {
    const { color, depth } = HAZE[useViewerStore.getState().lightingPreset];
    const ease = 1 - Math.exp(-Math.min(delta, 0.1) * 3.5);
    // Set here because this sits inside a group, and only the scene itself can hold fog.
    const haze = fog.current;
    if (scene.fog !== haze) scene.fog = haze;
    haze.color.lerp(color, ease);
    // Haze starts just behind the tower, so the tower itself always stays crisp.
    range.current += (depth - range.current) * ease;
    // In a home there is none. Moved out of reach, since removing it recompiles every material.
    haze.near = interior.close ? 1e6 : Math.hypot(camera.position.x, camera.position.z) + 25;
    haze.far = haze.near + range.current;
    if (pools.current) {
      const material = pools.current.material as MeshBasicMaterial;
      material.opacity = towerUniforms.night.value * 0.3;
      pools.current.visible = material.opacity > 0.003;
    }
  });

  const pond = hz - 7.5;
  return (
    <>
      <HazeDome fog={fog} />
      <mesh material={m.ground} rotation-x={-Math.PI / 2} position-y={-0.02} receiveShadow>
        <circleGeometry args={[2200, 96]} />
      </mesh>
      <mesh material={m.kerb} position-y={0.02} receiveShadow>
        <boxGeometry args={[(hx + VERGE) * 2, 0.12, (hz + VERGE) * 2]} />
      </mesh>
      <mesh geometry={plaza} material={m.paving} position-y={0} receiveShadow />

      {/* Lawns either side of the entrance walk */}
      {[-1, 1].map((side) => (
        <mesh key={side} material={m.lawn} position={[side * hx * 0.68, 0.14, hz - 4.5]} receiveShadow>
          <boxGeometry args={[hx * 0.6, 0.12, 7]} />
        </mesh>
      ))}

      {/* Entrance canopy, and a reflecting pool on the way to it */}
      <mesh material={m.bronze} position={[0, 4.3, p.front - 1.2]} castShadow receiveShadow>
        <boxGeometry args={[11, 0.28, 6.4]} />
      </mesh>
      <mesh material={m.lamp} position={[0, 4.14, p.front - 1.2]}>
        <boxGeometry args={[10, 0.03, 0.12]} />
      </mesh>
      {[-5, 5].map((x) => (
        <mesh key={x} material={m.bronze} position={[x, 2.1, p.front + 1.6]} castShadow>
          <boxGeometry args={[0.16, 4.2, 0.16]} />
        </mesh>
      ))}
      <mesh geometry={pondShape} material={m.water} position={[0, 0.2, pond]} receiveShadow />
      <mesh material={m.kerb} position={[0, 0.16, pond]} rotation-x={-Math.PI / 2} receiveShadow castShadow>
        <torusGeometry args={[4.35, 0.18, 8, 72]} />
      </mesh>
      <mesh material={m.roadGlow} position={[0, 0.17, pond]} rotation-x={-Math.PI / 2}>
        <torusGeometry args={[4.62, 0.035, 6, 72]} />
      </mesh>

      <Instances parts={p.roads} shape={box} material={m.asphalt} receiveShadow />
      <Instances parts={p.glow} shape={box} material={m.roadGlow} />
      <Instances parts={p.dashes} shape={box} material={m.dashes} />
      <Instances parts={p.trunks} shape={trunkShape} material={m.trunk} castShadow />
      <Instances parts={p.crowns[0]} shape={crownShapes[0]} material={m.crown} castShadow receiveShadow />
      <Instances parts={p.crowns[1]} shape={crownShapes[1]} material={m.crown} castShadow receiveShadow />
      <Instances parts={p.poles} shape={poleShape} material={m.bronze} castShadow />
      <Instances parts={p.heads} shape={poleShape} material={m.lamp} />
      <Instances parts={p.bollards} shape={box} material={m.lamp} />
      <Instances parts={p.buildings} shape={box} material={m.neighbours} castShadow receiveShadow />
      <group>
        <Instances parts={p.pools} shape={poolShape} material={m.pool} renderOrder={1} meshRef={pools} />
      </group>
    </>
  );
}
