"use client";

import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import { BoxGeometry, BufferAttribute, BufferGeometry, CylinderGeometry, Fog, PlaneGeometry, type Group, type Mesh, type MeshBasicMaterial } from "three";
import type { Part } from "@/lib/geometry/facade";
import { isGarden, type Estate } from "@/lib/geometry/villa";
import { seeded } from "@/lib/materials/proceduralTextures";
import { useViewerStore } from "@/store/useViewerStore";
import type { ProjectSite } from "@/types/project";
import { interior } from "../interior";
import { clump } from "../tower/foliage";
import { Instances } from "../tower/Instances";
import { HAZE, HazeDome } from "../tower/SiteContext";
import { siteMaterials } from "../tower/siteMaterials";
import { towerUniforms } from "../tower/towerState";
import { villaMaterials, villaTime } from "./villaMaterials";

const trunkShape = new CylinderGeometry(0.35, 0.5, 1, 8);
const poleShape = new CylinderGeometry(0.5, 0.5, 1, 12);
const crownShapes = [clump(3, 6), clump(8, 7)];
const poolOfLight = new PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
const LAWN = -0.12;

/** One palm crown about a unit across: drooping fronds round a point. */
const palmShape = (() => {
  const points: number[] = [];
  const FRONDS = 13;
  for (let f = 0; f < FRONDS; f++) {
    const turn = (f / FRONDS) * Math.PI * 2 + (f % 3) * 0.13;
    const lift = 0.42 + (f % 4) * 0.13;
    const at = (t: number, side: number) => {
      const out = t * (0.95 - (f % 2) * 0.12);
      const width = Math.sin(Math.min(1, t * 1.15 + 0.08) * Math.PI) * 0.085 * side;
      return [Math.cos(turn) * out - Math.sin(turn) * width, lift * t * 1.5 - t * t * (lift + 0.55) - Math.abs(width) * 0.55, Math.sin(turn) * out + Math.cos(turn) * width];
    };
    for (let i = 0; i < 7; i++) {
      const [a, b] = [i / 7, (i + 1) / 7];
      for (const side of [-1, 1]) points.push(...at(a, 0), ...at(b, 0), ...at(a, side), ...at(b, 0), ...at(b, side), ...at(a, side));
    }
  }
  const g = new BufferGeometry();
  g.setAttribute("position", new BufferAttribute(new Float32Array(points), 3));
  g.computeVertexNormals();
  return g;
})();

const part = (x: number, y: number, z: number, sx: number, sy: number, sz: number, angle = 0): Part => ({ x, y, z, angle, sx, sy, sz, floor: 0 });

function layOut(e: Estate, site: ProjectSite) {
  const random = seeded(71);
  const { hx, hz, pool, drive, path, canopy, walls } = e;
  const wallHeight = site.boundaryWallHeight ?? 2;
  const boundary: Part[] = [];
  const caps: Part[] = [];
  const gate: Part[] = [];
  if (wallHeight > 0) {
    const run = (x0: number, z0: number, x1: number, z1: number) => {
      const [sx, sz] = [Math.max(0.24, x1 - x0), Math.max(0.24, z1 - z0)];
      boundary.push(part((x0 + x1) / 2, LAWN + wallHeight / 2, (z0 + z1) / 2, sx, wallHeight, sz));
      caps.push(part((x0 + x1) / 2, LAWN + wallHeight + 0.04, (z0 + z1) / 2, sx + 0.1, 0.08, sz + 0.1));
    };
    run(-hx, hz, hx, hz);
    run(-hx, -hz, -hx, hz);
    run(hx, -hz, hx, hz);
    run(-hx, -hz, drive.x0 - 0.3, -hz);
    if (hx - drive.x1 > 0.5) run(drive.x1 + 0.3, -hz, hx, -hz);
    // The gate stands slid open behind the wall, so the drive shows.
    for (let x = 0; x < 3.9; x += 0.13) gate.push(part(drive.x0 - 0.5 - x, LAWN + wallHeight / 2, -hz + 0.3, 0.07, wallHeight - 0.15, 0.05));
  }

  const coping: Part[] = [];
  const decking: Part[] = [];
  if (pool) {
    const [w, d] = [pool.x1 - pool.x0, pool.z1 - pool.z0];
    const [cx, cz] = [(pool.x0 + pool.x1) / 2, (pool.z0 + pool.z1) / 2];
    for (const s of [-1, 1]) {
      coping.push(part(cx, -0.04, cz + s * (d / 2 + 0.15), w + 0.6, 0.12, 0.3), part(cx + s * (w / 2 + 0.15), -0.04, cz, 0.3, 0.12, d));
      if (site.hasDecking) decking.push(part(cx + s * (w / 2 + 0.95), -0.06, cz, 1.3, 0.1, d + 0.6));
    }
    if (site.hasDecking) decking.push(part(cx, -0.06, pool.z0 - 0.6, w + 3.2, 0.1, 0.62));
  } else if (site.hasDecking) {
    const front = Math.max(walls.z1, ...e.outdoor.map((b) => b.z1));
    if (hz - front > 3) decking.push(part((walls.x0 + walls.x1) / 2, -0.06, front + 1.2, walls.x1 - walls.x0, 0.1, 2.4));
  }

  const trunks: Part[] = [];
  const farTrunks: Part[] = [];
  const palmTrunks: Part[] = [];
  const crowns: Part[][] = [[], []];
  const farCrowns: Part[] = [];
  const palms: Part[] = [];
  const hedges: Part[] = [];
  const shrubs: Part[] = [];
  const planters: Part[] = [];
  const tree = (x: number, z: number, scale: number, far = false) => {
    const h = 2.1 * scale;
    (far ? farTrunks : trunks).push(part(x, LAWN + h / 2, z, 0.26 * scale, h, 0.26 * scale));
    const size = (3.1 + random()) * scale;
    (far ? farCrowns : crowns[random() > 0.5 ? 1 : 0]).push(part(x, LAWN + h + size * 0.3, z, size, size * (0.8 + random() * 0.3), size, random() * 6));
  };
  const palm = (x: number, z: number, scale: number) => {
    const h = 5.2 * scale;
    palmTrunks.push(part(x, LAWN + h / 2, z, 0.24 * scale, h, 0.24 * scale));
    palms.push(part(x, LAWN + h, z, 2.5 * scale, 2.3 * scale, 2.5 * scale, random() * 6));
  };
  if (site.hasGarden) {
    for (let x = -hx + 1.6; x <= hx - 1.6; x += 3.4) {
      for (const z of [-hz + 1.7, hz - 1.5]) {
        if (!isGarden(e, x, z, 0.8)) continue;
        // Kept low in front of the pool, where the house is seen from.
        if (z > 0 && Math.abs(x) < hx * 0.55) continue;
        if (z > 0) palm(x, z, 0.85 + random() * 0.35);
        else tree(x, z, 0.95 + random() * 0.4);
      }
    }
    for (let z = -hz + 4.6; z <= hz - 4; z += 3.6) {
      for (const x of [-hx + 1.7, hx - 1.7]) if (isGarden(e, x, z, 0.8)) (random() > 0.45 ? tree : palm)(x, z, 0.85 + random() * 0.4);
    }
    // Low planting along the walls of the plot and the house.
    for (let x = -hx + 0.7; x <= hx - 0.7; x += 0.95) for (const z of [-hz + 0.65, hz - 0.65]) if (isGarden(e, x, z, 0)) shrubs.push(part(x, LAWN + 0.3, z, 1.1, 0.75 + random() * 0.4, 0.9, random() * 6));
    for (let z = -hz + 1.4; z <= hz - 1.4; z += 0.95) for (const x of [-hx + 0.65, hx - 0.65]) if (isGarden(e, x, z, 0)) shrubs.push(part(x, LAWN + 0.3, z, 0.9, 0.75 + random() * 0.4, 1.1, random() * 6));
    for (const x of [walls.x0 - 0.85, walls.x1 + 0.85]) {
      const [z0, z1] = [walls.z0 + 5, walls.z1 - 0.4];
      planters.push(part(x, 0.08, (z0 + z1) / 2, 0.6, 0.42, z1 - z0));
      for (let z = z0 + 0.35; z < z1 - 0.2; z += 0.55) hedges.push(part(x, 0.5, z, 0.7, 0.65 + random() * 0.25, 0.72, random() * 6));
    }
  }

  // Stepping stones from the drive round to the garden, and lights beside them.
  const paving: Part[] = [];
  const lamps: Part[] = [];
  const lampAt = (x: number, z: number) => lamps.push(part(x, LAWN + 0.32, z, 0.09, 0.62, 0.09));
  const pathX = walls.x0 - 2.4;
  if (pathX > -hx + 2.6) {
    for (let z = walls.z0 - 1.6; z < walls.z1 + 5; z += 0.85) paving.push(part(pathX + Math.sin(z * 0.5) * 0.18, LAWN + 0.03, z, 1.1, 0.06, 0.6));
    for (let z = walls.z0 - 1; z < walls.z1 + 5; z += 2.6) lampAt(pathX - 0.95, z);
    for (let x = pathX + 1; x < drive.x0 - 0.4; x += 0.85) if (isGarden(e, x, walls.z0 - 1.6, -0.2)) paving.push(part(x, LAWN + 0.03, walls.z0 - 1.6, 0.6, 0.06, 1.1));
  }
  for (let z = drive.z0 + 1.2; z < drive.z1; z += 2.6) for (const x of [drive.x0 - 0.35, drive.x1 + 0.35]) if (Math.abs(x) < hx - 0.4) lampAt(x, z);
  if (pool) for (const s of [-1, 1]) for (let x = pool.x0; x <= pool.x1 + 0.1; x += (pool.x1 - pool.x0) / 3) if (s > 0) lampAt(x, pool.z1 + 0.75);
  const pools = [
    ...lamps.map((l) => part(l.x, LAWN + 0.075, l.z, 3, 1, 3)),
    part((walls.x0 + walls.x1) / 2, LAWN + 0.09, walls.z1 + 1, (walls.x1 - walls.x0) * 1.1, 1, 9),
    part((drive.x0 + drive.x1) / 2, 0.02, drive.z1, 7, 1, 7),
  ];

  const canopies: Part[] = [];
  const posts: Part[] = [];
  if (canopy) {
    const [cx, cz] = [(canopy.x0 + canopy.x1) / 2, (canopy.z0 + canopy.z1) / 2];
    canopies.push(part(cx, 2.75, cz, canopy.x1 - canopy.x0, 0.22, canopy.z1 - canopy.z0));
    for (const x of [canopy.x0 + 0.2, canopy.x1 - 0.2]) for (const z of [canopy.z0 + 0.2, canopy.z1 - 0.2]) posts.push(part(x, 1.3, z, 0.12, 2.7, 0.12));
  }

  // The lane outside, then low neighbours and trees lost in the haze.
  const lane = [part(0, LAWN + 0.0, -hz - 6, 700, 0.04, 6), part(path.x0 + 2.3, LAWN + 0.01, -hz - 1.5, 4.6, 0.04, 3.2)];
  const houses: Part[] = [];
  for (let i = 0; i < 46; i++) {
    const turn = random() * Math.PI * 2;
    const out = 60 + random() * 150;
    const [x, z] = [Math.cos(turn) * out, Math.sin(turn) * out];
    // Open towards the view from the pool.
    if (z > 20 && Math.abs(x) < z * 0.8) continue;
    if (Math.abs(z + hz + 6) < 14) continue;
    const h = 4 + random() * 5;
    houses.push(part(x, h / 2 - 0.2, z, 9 + random() * 7, h, 8 + random() * 7, random() * 0.5));
  }
  for (let i = 0; i < 210; i++) {
    const turn = random() * Math.PI * 2;
    const out = Math.hypot(hx, hz) + 9 + random() ** 1.4 * 170;
    const [x, z] = [Math.cos(turn) * out, Math.sin(turn) * out];
    if (Math.abs(z + hz + 6) < 6) continue;
    tree(x, z, 1.2 + random() * 1.5, true);
  }
  return { boundary, caps, gate, coping, decking, trunks, palmTrunks, crowns, palms, hedges, shrubs, planters, paving, lamps, pools, canopies, posts, lane, houses, farTrunks, farCrowns };
}

/** The plot with its pool, garden and drive, and the hazy surroundings. */
export function VillaEstate({ estate: e, site }: { estate: Estate; site: ProjectSite }) {
  const [m, v] = [siteMaterials(), villaMaterials()];
  const p = useMemo(() => layOut(e, site), [e, site]);
  const fog = useRef(new Fog("#c3d6e6", 60, 700));
  const pools = useRef<Mesh>(null);
  const surroundings = useRef<Group>(null);
  const driveway = useMemo(() => {
    const g = new BoxGeometry(e.drive.x1 - e.drive.x0, 0.1, e.drive.z1 - e.drive.z0);
    const { uv, position } = g.attributes;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, position.getX(i), position.getZ(i));
    return g;
  }, [e]);
  useEffect(() => () => driveway.dispose(), [driveway]);

  useFrame(({ scene, camera }, delta) => {
    villaTime.value += Math.min(delta, 0.1);
    const { color, depth } = HAZE[useViewerStore.getState().lightingPreset];
    const haze = fog.current;
    if (scene.fog !== haze) scene.fog = haze;
    haze.color.lerp(color, 1 - Math.exp(-Math.min(delta, 0.1) * 3.5));
    // Out of reach in the plan, since removing it recompiles every material.
    haze.near = interior.open && interior.walk < 0.5 ? 1e6 : Math.hypot(camera.position.x, camera.position.z) + 30;
    haze.far = haze.near + depth * 0.5;
    // Seen from above, the plot stands alone like a model.
    if (surroundings.current) surroundings.current.visible = !interior.open || interior.walk > 0.5;
    if (!pools.current) return;
    const material = pools.current.material as MeshBasicMaterial;
    material.opacity = towerUniforms.night.value * 0.3;
    pools.current.visible = material.opacity > 0.003;
  });

  return (
    <>
      <mesh material={m.lawn} position={[0, LAWN - 0.25, 0]} receiveShadow>
        <boxGeometry args={[e.hx * 2 + 0.3, 0.5, e.hz * 2 + 0.3]} />
      </mesh>
      <mesh geometry={driveway} material={m.paving} position={[(e.drive.x0 + e.drive.x1) / 2, -0.07, (e.drive.z0 + e.drive.z1) / 2]} receiveShadow />
      {e.pool && (
        <mesh material={v.water} position={[(e.pool.x0 + e.pool.x1) / 2, -0.07, (e.pool.z0 + e.pool.z1) / 2]} rotation-x={-Math.PI / 2} receiveShadow>
          <planeGeometry args={[e.pool.x1 - e.pool.x0, e.pool.z1 - e.pool.z0]} />
        </mesh>
      )}
      <Instances parts={p.boundary} material={v.concrete} castShadow receiveShadow />
      <Instances parts={p.caps} material={v.stone} castShadow receiveShadow />
      <Instances parts={p.gate} material={v.timber} castShadow receiveShadow />
      <Instances parts={p.coping} material={v.concrete} receiveShadow />
      <Instances parts={p.decking} material={v.decking} receiveShadow />
      <Instances parts={p.paving} material={v.concrete} receiveShadow />
      <Instances parts={p.planters} material={v.concrete} castShadow receiveShadow />
      <Instances parts={p.hedges} shape={crownShapes[0]} material={v.hedge} castShadow receiveShadow />
      <Instances parts={p.shrubs} shape={crownShapes[1]} material={v.hedge} castShadow receiveShadow />
      <Instances parts={p.palms} shape={palmShape} material={v.leaf} castShadow receiveShadow />
      <Instances parts={p.palmTrunks} shape={trunkShape} material={m.trunk} castShadow />
      <Instances parts={p.canopies} material={v.concrete} castShadow receiveShadow />
      <Instances parts={p.posts} material={m.bronze} castShadow />
      <Instances parts={p.lamps} shape={poleShape} material={m.lamp} />
      <Instances parts={p.trunks} shape={trunkShape} material={m.trunk} castShadow />
      <Instances parts={p.crowns[0]} shape={crownShapes[0]} material={m.crown} castShadow receiveShadow />
      <Instances parts={p.crowns[1]} shape={crownShapes[1]} material={m.crown} castShadow receiveShadow />
      <Instances parts={p.pools} shape={poolOfLight} material={m.pool} renderOrder={1} meshRef={pools} />

      <group ref={surroundings}>
      <HazeDome fog={fog} />
      <mesh material={m.lawn} rotation-x={-Math.PI / 2} position-y={LAWN - 0.06} receiveShadow>
        <circleGeometry args={[2200, 96]} />
      </mesh>
      <Instances parts={p.lane} material={m.asphalt} receiveShadow />
      <Instances parts={p.houses} material={v.concrete} />
      <Instances parts={p.farTrunks} shape={trunkShape} material={m.trunk} />
      <Instances parts={p.farCrowns} shape={crownShapes[1]} material={m.crown} />
      </group>
    </>
  );
}
