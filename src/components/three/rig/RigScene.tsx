"use client";

import { ContactShadows, RoundedBox, useGLTF } from "@react-three/drei";
import { Suspense, useMemo } from "react";
import { DataTexture, LinearFilter, Mesh, type Material } from "three";
import { RectAreaLightUniformsLib } from "three/examples/jsm/lights/RectAreaLightUniformsLib.js";
import { metricBox, metricFloor } from "@/lib/geometry/metricGeometry";
import { usePbrMaterials } from "@/lib/materials/pbrPresets";
import type { Vec3 } from "@/types/project";
import SceneCanvas from "../SceneCanvas";
import { RIG_OVERVIEW } from "./rigPoses";

RectAreaLightUniformsLib.init();

const WALL_H = 2.7;
const CAP_H = 0.03;

function Box({ size, at, material }: { size: Vec3; at: Vec3; material: Material }) {
  const [w, h, d] = size;
  const geometry = useMemo(() => metricBox(w, h, d), [w, h, d]);
  return <mesh geometry={geometry} material={material} position={at} castShadow receiveShadow />;
}

function Floor({ size, at, material }: { size: [number, number]; at: Vec3; material: Material }) {
  const [w, d] = size;
  const geometry = useMemo(() => metricFloor(w, d), [w, d]);
  return <mesh geometry={geometry} material={material} position={at} receiveShadow />;
}

/** A wall section standing on the floor, with the dark cap used for cutaway tops. */
function WallBox({ size: [w, d], at: [x, z], from = 0, to = WALL_H }: {
  size: [number, number];
  at: [number, number];
  from?: number;
  to?: number;
}) {
  const m = usePbrMaterials();
  return (
    <>
      <Box size={[w, to - from, d]} at={[x, (from + to) / 2, z]} material={m.plaster} />
      {to === WALL_H && (
        <Box size={[w + 0.01, CAP_H, d + 0.01]} at={[x, to + CAP_H / 2, z]} material={m.wallCap} />
      )}
    </>
  );
}

const modelUrl = (id: string) => `/assets/models/${id}/${id}.gltf`;

function Model({ id, at, turn = 0 }: { id: string; at: Vec3; turn?: number }) {
  const { scene } = useGLTF(modelUrl(id), "/assets/draco/");
  const object = useMemo(() => {
    const copy = scene.clone(true);
    copy.traverse((o) => {
      if (o instanceof Mesh) o.castShadow = o.receiveShadow = true;
    });
    return copy;
  }, [scene]);
  return <primitive object={object} position={at} rotation-y={turn} />;
}

/** Low modular sofa, 2.6 m wide, facing +Z. */
function Sofa({ at }: { at: Vec3 }) {
  const m = usePbrMaterials();
  const parts: { size: Vec3; at: Vec3; radius: number }[] = [
    { size: [2.6, 0.24, 0.98], at: [0, 0.2, 0], radius: 0.05 },
    { size: [2.6, 0.46, 0.2], at: [0, 0.5, -0.4], radius: 0.08 },
    { size: [0.2, 0.36, 0.98], at: [-1.2, 0.42, 0], radius: 0.07 },
    { size: [0.2, 0.36, 0.98], at: [1.2, 0.42, 0], radius: 0.07 },
    { size: [1.08, 0.2, 0.76], at: [-0.55, 0.41, 0.1], radius: 0.07 },
    { size: [1.08, 0.2, 0.76], at: [0.55, 0.41, 0.1], radius: 0.07 },
    { size: [1.04, 0.4, 0.2], at: [-0.55, 0.68, -0.22], radius: 0.09 },
    { size: [1.04, 0.4, 0.2], at: [0.55, 0.68, -0.22], radius: 0.09 },
  ];
  return (
    <group position={at}>
      {parts.map((p, i) => (
        <RoundedBox
          key={i}
          args={p.size}
          radius={p.radius}
          smoothness={5}
          position={p.at}
          rotation-x={i > 5 ? -0.16 : 0}
          material={m.linen}
          castShadow
          receiveShadow
        />
      ))}
      <Box size={[2.3, 0.08, 0.76]} at={[0, 0.04, 0]} material={m.wallCap} />
    </group>
  );
}

/** Ground that fades out with distance, so no edge or horizon line shows. */
function FadingGround() {
  const alpha = useMemo(() => {
    const size = 256;
    const data = new Uint8Array(size * size * 4);
    for (let i = 0; i < size * size; i++) {
      const x = ((i % size) / size) * 2 - 1;
      const y = (Math.floor(i / size) / size) * 2 - 1;
      const t = Math.min(1, Math.max(0, (Math.hypot(x, y) - 0.25) / 0.7));
      data.fill(Math.round(255 * (1 - t * t * (3 - 2 * t))), i * 4, i * 4 + 4);
    }
    const texture = new DataTexture(data, size, size);
    texture.magFilter = texture.minFilter = LinearFilter;
    texture.needsUpdate = true;
    return texture;
  }, []);
  return (
    <mesh rotation-x={-Math.PI / 2} position-y={-0.11} receiveShadow>
      <planeGeometry args={[44, 44]} />
      <meshStandardMaterial color="#77716a" roughness={0.9} alphaMap={alpha} transparent />
    </mesh>
  );
}

function Room() {
  const m = usePbrMaterials();
  const spheres = [m.marble, m.oak, m.stone, m.brass, m.frostedGlass, m.clearGlass];

  return (
    <group>
      <FadingGround />
      <Box size={[10.4, 0.1, 6.4]} at={[0, -0.056, 0]} material={m.wallCap} />
      <Floor size={[6.5, 6]} at={[-1.75, 0, 0]} material={m.marble} />
      <Floor size={[3.5, 6]} at={[3.25, 0, 0]} material={m.oak} />

      {/* Back and right walls */}
      <WallBox size={[10.4, 0.2]} at={[0, -3.1]} />
      <WallBox size={[0.2, 6]} at={[5.1, 0]} />
      {/* Left wall with a large window */}
      <WallBox size={[0.2, 1.2]} at={[-5.1, -2.4]} />
      <WallBox size={[0.2, 1.2]} at={[-5.1, 2.4]} />
      <WallBox size={[0.2, 3.6]} at={[-5.1, 0]} to={0.4} />
      <WallBox size={[0.2, 3.6]} at={[-5.1, 0]} from={2.4} />
      <Box size={[0.02, 2, 3.6]} at={[-5.1, 1.4, 0]} material={m.glazing} />
      {/* Divider with a 1 m doorway centred on z = 1 */}
      <WallBox size={[0.12, 3.5]} at={[1.5, -1.25]} />
      <WallBox size={[0.12, 1.5]} at={[1.5, 2.25]} />
      <WallBox size={[0.12, 1]} at={[1.5, 1]} from={2.1} />

      {/* Cove strip and the light it would throw */}
      <Box size={[5.6, 0.03, 0.03]} at={[-1.8, 2.45, -2.96]} material={m.ledWarm} />
      <rectAreaLight args={["#ffb46b", 5, 5.6, 0.12]} position={[-1.8, 2.4, -2.7]} rotation-x={-0.5} />
      {/* Broad ceiling glow: a point light would show as a hot dot in the marble */}
      <rectAreaLight args={["#ffcfa0", 2.4, 3, 2]} position={[-1.9, 2.65, 0]} rotation-x={-Math.PI / 2} />
      <pointLight position={[3.3, 2.2, -0.5]} color="#ffcfa0" intensity={4} distance={8} />

      <Floor size={[3.6, 2.6]} at={[-1.9, 0.012, -0.9]} material={m.linen} />
      <Sofa at={[-1.9, 0, -2.3]} />
      <Model id="coffee_table_round_01" at={[-1.9, 0.012, -0.8]} />
      <Model id="mid_century_lounge_chair" at={[-4, 0, -0.6]} turn={Math.PI / 2.4} />
      <Model id="modern_wooden_cabinet" at={[1.18, 0, -1.4]} turn={-Math.PI / 2} />
      <Model id="potted_plant_01" at={[0.8, 0, -2.6]} />

      <Box size={[0.5, 0.8, 4.2]} at={[4.6, 0.4, -0.6]} material={m.plaster} />
      {spheres.map((material, i) => (
        <mesh
          key={material.name}
          material={material}
          position={[4.6, 1.05, -2.3 + i * 0.68]}
          castShadow
          receiveShadow
        >
          <sphereGeometry args={[0.25, 64, 32]} />
        </mesh>
      ))}

      <ContactShadows
        position={[0, 0.016, 0]}
        scale={[10, 6]}
        far={0.5}
        blur={1.6}
        opacity={0.55}
        resolution={1024}
        frames={1}
      />
    </group>
  );
}

export default function RigScene({ children }: { children?: React.ReactNode }) {
  return (
    <SceneCanvas initialPose={RIG_OVERVIEW} initialMode="DOLLHOUSE">
      <Suspense fallback={null}>
        <Room />
      </Suspense>
      {children}
    </SceneCanvas>
  );
}
