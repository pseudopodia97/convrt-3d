"use client";

import { ContactShadows, useGLTF } from "@react-three/drei";
import { useFrame } from "@react-three/fiber";
import { Component, Suspense, useEffect, useMemo, useRef, type ReactNode } from "react";
import { Mesh, type BufferGeometry, type Group, type Material } from "three";
import { fitOpenings, onWall, type HomePlace } from "@/lib/geometry/homePlacement";
import type { WalkGrid } from "@/lib/geometry/walkGrid";
import { buildCeilings } from "@/lib/interior/ceiling";
import { addFurniture, MODELS } from "@/lib/interior/furniture";
import { Kit, type MaterialName } from "@/lib/interior/kit";
import { buildShell } from "@/lib/interior/shell";
import { preloadPbrTextures, usePbrMaterials, type PbrMaterials } from "@/lib/materials/pbrPresets";
import { useViewerStore, type FinishPreset } from "@/store/useViewerStore";
import type { FacadeStyle, FloorPlanTemplate, FurnitureItem, RoomDefinition, Wall, WallAccent } from "@/types/project";
import { FramedArt } from "../decor/FramedArt";
import { interior } from "../interior";
import { SlatWall } from "../millwork/SlatWall";
import { DimensionLines, RoomHotspots } from "./RoomHotspots";
import { RoomLamps } from "./RoomLamps";
import { RoomMirrors } from "./RoomMirrors";
import { RoomThumbnails } from "./RoomThumbnails";
import { Walker } from "./Walker";

const DRACO = "/assets/draco/";
const modelUrl = (id: string) => `/assets/models/${id}/${id}.gltf`;
const FINISH: Record<FinishPreset, keyof PbrMaterials> = { MARBLE: "marble", OAK: "oak", STONE: "stone" };
const FLOOR = { MARBLE: "marble", OAK: "oak", STONE: "stone", TILE: "tile", DECK: "deck" } as const;
const NO_SHADOW = new Set<MaterialName>(["glazing", "ledWarm", "opalGlow", "warmWash", "sheer", "shade", "crystal"]);

/** See-through surfaces are drawn after solid ones, those nearest the walls first. */
const DRAW_ORDER: Partial<Record<MaterialName, number>> = { shade: 1, warmWash: 2, glazing: 3, crystal: 4, sheer: 5 };

/** Fetches everything a home needs. Called when a floor is opened, before a home is chosen. */
export function preloadHomes() {
  preloadPbrTextures();
  for (const { id } of Object.values(MODELS)) useGLTF.preload(modelUrl(id), DRACO);
}

/** The chosen finish covers the living areas. Bedrooms, bathrooms and balconies keep the plan's. */
function floorMaterial(room: RoomDefinition, finish: FinishPreset): keyof PbrMaterials {
  const main = room.roomType === "LIVING" || room.roomType === "KITCHEN" || room.roomType === "DINING";
  return main ? FINISH[finish] : FLOOR[room.floorMaterial];
}

function Merged({ parts }: { parts: { material: MaterialName; geometry: BufferGeometry }[] }) {
  const m = usePbrMaterials();
  return parts.map(({ material, geometry }) => (
    <mesh
      key={material}
      geometry={geometry}
      material={m[material]}
      castShadow={!NO_SHADOW.has(material) && material !== "moulding"}
      receiveShadow={!NO_SHADOW.has(material)}
      renderOrder={DRAW_ORDER[material] ?? 0}
    />
  ));
}

function Model({ item }: { item: FurnitureItem }) {
  const { id, turn = 0 } = MODELS[item.assetType];
  const { scene } = useGLTF(modelUrl(id), DRACO);
  const object = useMemo(() => {
    const copy = scene.clone(true);
    copy.traverse((o) => {
      if (!(o instanceof Mesh)) return;
      o.castShadow = o.receiveShadow = true;
      for (const material of [o.material].flat() as Material[]) Object.assign(material, { fog: false });
    });
    return copy;
  }, [scene]);
  return <primitive object={object} position={item.position} rotation-y={item.rotationY + turn} scale={item.scale} />;
}

function Accent({ wall, accent }: { wall: Wall; accent: WallAccent }) {
  const width = accent.to - accent.from;
  const left = accent.side === "LEFT" ? 1 : -1;
  const [x, z] = onWall(wall, (accent.from + accent.to) / 2, (left * wall.thickness) / 2);
  const [fx, fz] = onWall(wall, (accent.from + accent.to) / 2, left);
  const turn = Math.atan2(fx - x, fz - z);
  const slatted = accent.finish === "OAK_SLATS";
  const out = slatted ? 0.05 : 0.002;
  const large = width >= 2.8;
  return (
    <>
      {slatted && <SlatWall width={width} height={wall.height} at={[x, 0, z]} turn={turn} slatShadows={false} />}
      {accent.art && (
        <FramedArt
          width={large ? 1.9 : 1.4}
          height={large ? 1.2 : 0.95}
          at={[x + Math.sin(turn) * out, 1.62, z + Math.cos(turn) * out]}
          turn={turn}
          lit={false}
          minimal={large}
        />
      )}
    </>
  );
}

function GeneratedHome({ plan, place, glassTower }: { plan: FloorPlanTemplate; place: HomePlace; glassTower: boolean }) {
  const m = usePbrMaterials();
  const finish = useViewerStore((s) => s.finishPreset);
  const furnished = useViewerStore((s) => s.showFurniture);
  const openings = useMemo(() => fitOpenings(plan, place, glassTower), [plan, place, glassTower]);
  const shell = useMemo(() => buildShell(plan, openings), [plan, openings]);
  // A panel gives way to a window, which only some of the homes sharing this plan have.
  const isFree = (wall: Wall, { from, to }: WallAccent) =>
    !openings.some((o) => o.wallId === wall.id && o.offset < to && o.offset + o.width > from);
  const furniture = useMemo(() => {
    const kit = new Kit();
    addFurniture(kit, plan.furniture, plan);
    return kit.build();
  }, [plan]);
  useEffect(
    () => () => {
      shell.walls.dispose();
      [...shell.floors, ...shell.parts, ...furniture].forEach(({ geometry }) => geometry.dispose());
    },
    [shell, furniture],
  );

  return (
    <>
      <mesh geometry={shell.walls} material={m.plaster} castShadow receiveShadow />
      <Merged parts={shell.parts} />
      {shell.floors.map(({ room, geometry }) => (
        <mesh key={room.id} geometry={geometry} material={m[floorMaterial(room, finish)]} receiveShadow />
      ))}
      <group visible={furnished}>
        <Merged parts={furniture} />
        <RoomMirrors plan={plan} />
        {plan.walls.flatMap((wall) =>
          (wall.accents ?? []).map((accent, i) => isFree(wall, accent) && <Accent key={`${wall.id}${i}`} wall={wall} accent={accent} />),
        )}
        {plan.furniture.map((item) => MODELS[item.assetType] && <Model key={item.id} item={item} />)}
      </group>
    </>
  );
}

/** Shows the generated home when an uploaded interior can't be loaded. */
class InteriorBoundary extends Component<{ fallback: ReactNode; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch(error: Error) {
    console.warn("Custom interior not loaded, showing the generated home.", error.message);
  }
  render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

/** An uploaded interior in meters, Y up, with its origin at the plan's origin. */
function CustomInterior({ url }: { url: string }) {
  const { scene } = useGLTF(url, DRACO);
  const object = useMemo(() => {
    const copy = scene.clone(true);
    copy.traverse((o) => {
      if (!(o instanceof Mesh)) return;
      o.castShadow = o.receiveShadow = true;
      for (const material of [o.material].flat() as Material[]) Object.assign(material, { fog: false });
    });
    return copy;
  }, [scene]);
  return <primitive object={object} />;
}

function Ready({ onReady }: { onReady: () => void }) {
  useEffect(onReady, [onReady]);
  return null;
}

/** Ceilings, with everything lifted away while the home is seen from above. */
function Ceilings({ plan }: { plan: FloorPlanTemplate }) {
  const roof = useRef<Group>(null);
  const parts = useMemo(() => buildCeilings(plan), [plan]);
  useEffect(() => () => parts.forEach(({ geometry }) => geometry.dispose()), [parts]);
  useFrame(() => {
    if (!roof.current) return;
    roof.current.visible = interior.walk > 0.02;
    roof.current.position.y = (1 - interior.walk) * 14;
  });
  return (
    <group ref={roof}>
      <Merged parts={parts} />
    </group>
  );
}

/** One furnished home in plan coordinates. Calls `onReady` once every texture and model is in. */
export function Home({ plan, place, grid, facade, onReady, level }: {
  plan: FloorPlanTemplate;
  place: HomePlace;
  grid: WalkGrid;
  facade: FacadeStyle;
  onReady: () => void;
  /** One of a villa's levels: only the one being visited reacts, and the villa lights them all itself. */
  level?: { active: boolean };
}) {
  const open = useViewerStore((s) => s.homeOpen) && level?.active !== false;
  const fromAbove = useViewerStore((s) => s.homeView === "PLAN");
  const sizes = useViewerStore((s) => s.showDimensions);
  const furnished = useViewerStore((s) => s.showFurniture);
  const [cx, cy] = place.planCentre;
  const generated = <GeneratedHome plan={plan} place={place} glassTower={facade !== "MODERN_CONCRETE"} />;
  // The width runs in front of any balcony, where nothing hides it.
  const front = Math.max(...plan.rooms.flatMap((r) => r.polygon.map((p) => p[1])));
  const bounds = { x0: cx - place.width / 2, x1: cx + place.width / 2, y0: cy - place.depth / 2, y1: cy + place.depth / 2 };
  return (
    <>
      {!level && <RoomLamps plan={plan} furnished={furnished} />}
      <Suspense fallback={null}>
        {plan.customInteriorGlbUrl ? (
          <InteriorBoundary fallback={generated}>
            <CustomInterior url={plan.customInteriorGlbUrl} />
          </InteriorBoundary>
        ) : (
          generated
        )}
        {!plan.customInteriorGlbUrl && <Ceilings plan={plan} />}
        {open && (
          <ContactShadows
            key={String(furnished)}
            position={[cx, 0.02, cy]}
            scale={[place.width, place.depth]}
            far={1.2}
            blur={1.6}
            opacity={0.5}
            color="#1a1612"
            resolution={1024}
            frames={1}
          />
        )}
        {open && fromAbove && sizes && <DimensionLines {...bounds} front={front} />}
        <Ready onReady={onReady} />
      </Suspense>
      {open && <Walker place={place} grid={grid} />}
      {open && <RoomThumbnails plan={plan} place={place} grid={grid} />}
      {open && fromAbove && <RoomHotspots plan={plan} />}
    </>
  );
}
