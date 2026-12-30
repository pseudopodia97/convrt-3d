"use client";

import { useFrame } from "@react-three/fiber";
import { ContactShadows, RoundedBox, useGLTF } from "@react-three/drei";
import { Suspense, useEffect, useMemo, useRef } from "react";
import { DataTexture, LinearFilter, Mesh } from "three";
import { usePbrMaterials } from "@/lib/materials/pbrPresets";
import { useViewerStore } from "@/store/useViewerStore";
import type { Vec3 } from "@/types/project";
import { FramedArt } from "../decor/FramedArt";
import { PendantCluster } from "../decor/PendantCluster";
import { Pillow } from "../decor/Pillow";
import { Rug } from "../decor/Rug";
import { CoveLights, WindowPortal } from "../lighting/RoomLights";
import { FramedWindow } from "../millwork/FramedWindow";
import { Box, Floor } from "../millwork/primitives";
import { SlatWall } from "../millwork/SlatWall";
import { TrayCeiling } from "../millwork/TrayCeiling";
import SceneCanvas from "../SceneCanvas";
import { LIVING, RIG_OVERVIEW } from "./rigPoses";

const WALL_H = 2.7;
const CAP_H = 0.03;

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
      {from === 0 && (
        <Box size={[w + 0.024, 0.1, d + 0.024]} at={[x, 0.05, z]} material={m.trim} />
      )}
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
      <Pillow size={[0.5, 0.48, 0.2]} at={[-0.88, 0.73, 0.0]} rotation={[-0.3, 0.32, 0.1]} material={m.slate} />
      <Pillow size={[0.44, 0.42, 0.17]} at={[-0.58, 0.7, 0.1]} rotation={[-0.36, 0.12, -0.12]} material={m.boucle} seed={2} />
      <Pillow size={[0.5, 0.48, 0.2]} at={[0.88, 0.73, 0.0]} rotation={[-0.3, -0.34, -0.14]} material={m.slate} seed={4} />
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
  // The dollhouse floats on its blue backdrop, so the ground shows only in the other views.
  const ground = useRef<Mesh>(null);
  useFrame(() => {
    if (ground.current) ground.current.visible = useViewerStore.getState().viewMode !== "DOLLHOUSE";
  });
  return (
    <mesh ref={ground} rotation-x={-Math.PI / 2} position-y={-0.11} receiveShadow visible={false}>
      <planeGeometry args={[44, 44]} />
      <meshStandardMaterial color="#a39c92" roughness={0.9} alphaMap={alpha} transparent />
    </mesh>
  );
}

function Room() {
  const m = usePbrMaterials();
  const spheres = [m.marble, m.slate, m.oak, m.stone, m.brass, m.frostedGlass, m.clearGlass];

  return (
    <group>
      <FadingGround />
      <Box size={[10.4, 0.1, 6.4]} at={[0, -0.056, 0]} material={m.wallCap} />
      <Floor size={[6.5, 6]} at={[-1.75, 0, 0]} material={m.stone} />
      <Floor size={[3.5, 6]} at={[3.25, 0, 0]} material={m.oak} />

      {/* Back and right walls */}
      <WallBox size={[10.4, 0.2]} at={[0, -3.1]} />
      <WallBox size={[0.2, 6]} at={[5.1, 0]} />
      {/* Left wall with a large window */}
      {/* Runs into the back wall, so no sun slips through the corner. */}
      <WallBox size={[0.2, 1.38]} at={[-5.1, -2.49]} />
      <WallBox size={[0.2, 1.2]} at={[-5.1, 2.4]} />
      <WallBox size={[0.2, 3.6]} at={[-5.1, 0]} to={0.4} />
      <WallBox size={[0.2, 3.6]} at={[-5.1, 0]} from={2.4} />
      <FramedWindow width={3.6} height={2} at={[-5.1, 1.4, 0]} turn={Math.PI / 2} panes={3} />
      {/* Divider with a 1 m doorway centred on z = 1 */}
      <WallBox size={[0.12, 3.5]} at={[1.5, -1.25]} />
      <WallBox size={[0.12, 1.5]} at={[1.5, 2.25]} />
      <WallBox size={[0.12, 1]} at={[1.5, 1]} from={2.1} />

      <TrayCeiling size={[6.44, 6]} at={[-1.78, 0]} />
      <TrayCeiling size={[3.44, 6]} at={[3.28, 0]} />
      <WindowPortal size={[3.5, 1.9]} at={[-5.22, 1.4, 0]} turn={-Math.PI / 2} />
      <CoveLights size={[6.44, 6]} at={[-1.78, 0]} />

      <SlatWall width={3.6} height={2.7} at={[-1.9, 0, -3]} />
      <FramedArt width={1.3} height={0.85} at={[-1.9, 1.72, -2.95]} />
      <PendantCluster at={[-1.9, 2.7, -0.8]} />
      <PendantCluster at={[3.1, 2.7, 0.4]} />

      <Rug size={[3.6, 2.6]} at={[-1.9, -0.9]} />
      <Sofa at={[-1.9, 0, -2.3]} />
      <Model id="coffee_table_round_01" at={[-1.9, 0.015, -0.8]} />
      <Model id="mid_century_lounge_chair" at={[-4, 0, -0.6]} turn={Math.PI / 2.4} />
      <Model id="modern_wooden_cabinet" at={[1.18, 0, -1.4]} turn={-Math.PI / 2} />
      <Model id="potted_plant_01" at={[0.8, 0, -2.6]} />

      <Box size={[0.5, 0.8, 4.2]} at={[4.6, 0.4, -0.6]} material={m.plaster} />
      {spheres.map((material, i) => (
        <mesh
          key={material.name}
          material={material}
          position={[4.6, 1.05, -2.42 + i * 0.61]}
          castShadow
          receiveShadow
        >
          <sphereGeometry args={[0.25, 64, 32]} />
        </mesh>
      ))}

      <ContactShadows
        // Just above the rug, and no wider than the rooms, or it would darken the air outside.
        position={[0, 0.017, 0]}
        scale={[10, 6]}
        far={2.5}
        blur={2.2}
        opacity={0.55}
        color="#1a1612"
        resolution={1024}
        frames={1}
      />
    </group>
  );
}

/** Turned so the afternoon sun comes through the window towards the sofa. */
const RIG_SITE = { lat: 19.076, northAngleDeg: -10 };

export interface RigSceneProps {
  children?: React.ReactNode;
  startInside?: boolean;
}

export default function RigScene({ children, startInside = false }: RigSceneProps) {
  useEffect(() => useViewerStore.getState().setSite(RIG_SITE), []);
  return (
    <SceneCanvas
      initialPose={startInside ? LIVING : RIG_OVERVIEW}
      initialMode={startInside ? "ROOM" : "DOLLHOUSE"}
      shadowRadius={8}
    >
      <Suspense fallback={null}>
        <Room />
      </Suspense>
      {children}
    </SceneCanvas>
  );
}
