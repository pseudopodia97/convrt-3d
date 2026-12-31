"use client";

import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import { BufferAttribute, BufferGeometry, type Material, type Mesh, type MeshBasicMaterial } from "three";
import type { LevelParts } from "@/lib/geometry/villa";
import { usePbrMaterials } from "@/lib/materials/pbrPresets";
import type { Vec3, VillaStyle } from "@/types/project";
import { interior } from "../interior";
import { Instances } from "../tower/Instances";
import { siteMaterials } from "../tower/siteMaterials";
import { towerUniforms } from "../tower/towerState";
import { villaMaterials } from "./villaMaterials";

/** Four slopes meeting in a ridge along the longer side, with a flat underside. */
function hipRoof({ box: b, base, rise }: NonNullable<LevelParts["roof"]>) {
  const [w, d] = [b.x1 - b.x0, b.z1 - b.z0];
  const [cx, cz] = [(b.x0 + b.x1) / 2, (b.z0 + b.z1) / 2];
  const inset = Math.min(w, d) / 2;
  const top = base + rise;
  const [r0, r1] = w >= d ? [[b.x0 + inset, top, cz], [b.x1 - inset, top, cz]] : [[cx, top, b.z0 + inset], [cx, top, b.z1 - inset]];
  const [nw, ne, se, sw] = [[b.x0, base, b.z0], [b.x1, base, b.z0], [b.x1, base, b.z1], [b.x0, base, b.z1]];
  const faces = w >= d
    ? [sw, se, r1, sw, r1, r0, ne, nw, r0, ne, r0, r1, se, ne, r1, nw, sw, r0]
    : [se, ne, r0, se, r0, r1, nw, sw, r1, nw, r1, r0, sw, se, r1, ne, nw, r0];
  const g = new BufferGeometry();
  g.setAttribute("position", new BufferAttribute(new Float32Array([...faces, nw, ne, se, nw, se, sw].flat()), 3));
  g.computeVertexNormals();
  return g;
}

function Rail({ a, b, material }: { a: Vec3; b: Vec3; material: Material }) {
  const [dx, dy, dz] = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const flat = Math.hypot(dx, dz);
  return (
    <mesh position={[(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2]} rotation={[-Math.atan2(dy, flat), Math.atan2(dx, dz), 0, "YXZ"]} material={material} castShadow>
      <boxGeometry args={[0.045, 0.05, Math.hypot(flat, dy)]} />
    </mesh>
  );
}

/** What a level wears outside, and its stairs. */
export function LevelShell({ parts }: { parts: LevelParts }) {
  const v = villaMaterials();
  const m = usePbrMaterials();
  const { bronze } = siteMaterials();
  const panes = useRef<Mesh>(null);
  useFrame(() => {
    if (!panes.current) return;
    const material = panes.current.material as MeshBasicMaterial;
    material.opacity = towerUniforms.night.value * 0.42;
    panes.current.visible = material.opacity > 0.01 && !interior.open;
  });
  return (
    <>
      <Instances parts={parts.concrete} material={v.concrete} castShadow receiveShadow />
      <Instances parts={parts.stone} material={v.stone} castShadow receiveShadow />
      <Instances parts={parts.timber} material={v.timber} castShadow receiveShadow />
      <Instances parts={parts.bronze} material={bronze} castShadow />
      <Instances parts={parts.glass} material={m.glazing} renderOrder={3} />
      <Instances parts={parts.glow} material={v.glow} />
      <Instances parts={parts.panes} material={v.pane} meshRef={panes} renderOrder={2} />
      <Instances parts={parts.stair.treads} material={m.oakPanel} castShadow receiveShadow />
      <Instances parts={parts.stair.rods} material={m.bronze} castShadow />
      <Instances parts={parts.stair.glow} material={m.ledWarm} />
      <Instances parts={parts.stair.floor} material={m.stone} receiveShadow />
      {parts.stair.rails.map(([a, b]) => (
        <Rail key={a.join()} a={a} b={b} material={m.bronze} />
      ))}
    </>
  );
}

export function LevelRoof({ parts, style }: { parts: LevelParts; style: VillaStyle | undefined }) {
  const v = villaMaterials();
  const { ceiling } = usePbrMaterials();
  const { bronze } = siteMaterials();
  const pitched = useMemo(() => parts.roof && hipRoof(parts.roof), [parts]);
  useEffect(() => () => pitched?.dispose(), [pitched]);
  return (
    <>
      <Instances parts={parts.over.plaster} material={ceiling} />
      <Instances parts={parts.over.concrete} material={v.concrete} castShadow receiveShadow />
      <Instances parts={parts.over.timber} material={v.timber} castShadow receiveShadow />
      <Instances parts={parts.over.bronze} material={bronze} castShadow />
      {pitched && <mesh geometry={pitched} material={style === "TROPICAL_WOOD" ? v.shingle : v.tile} castShadow receiveShadow />}
    </>
  );
}
