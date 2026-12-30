"use client";

import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import { Box3, CubeCamera, HalfFloatType, Matrix4, PlaneGeometry, ShaderMaterial, Vector3, WebGLCubeRenderTarget, type Group, type PerspectiveCamera, type Scene, type WebGLRenderer } from "three";
import { MIRROR } from "@/lib/interior/bathroom";
import { ceilingHeight } from "@/lib/interior/space";
import { pointInPolygon } from "@/lib/geometry/polygon";
import { useViewerStore } from "@/store/useViewerStore";
import type { FloorPlanTemplate, FurnitureItem, RoomDefinition, Vec2 } from "@/types/project";
import { interior } from "../interior";

const SIZE = 512;
/** Seconds the camera must rest before a mirror takes its picture. */
const SETTLE = 0.5;
/** Seconds the lights take to change over. */
const RELIGHT = 2.5;

/**
 * Silvered glass showing a picture of its room, taken once from the middle. The picture is laid on
 * the room's own walls, so the reflection moves as it should without drawing the room again.
 */
function mirrorGlass(target: WebGLCubeRenderTarget, room: Box3, eye: Vector3) {
  return new ShaderMaterial({
    name: "mirrorGlass",
    uniforms: { picture: { value: target.texture }, low: { value: room.min }, high: { value: room.max }, eye: { value: eye }, taken: { value: 0 } },
    // Plan coordinates: the mesh stands inside the home's group, which `home` undoes.
    vertexShader: /* glsl */ `
      uniform mat4 home;
      varying vec3 at;
      varying vec3 from;
      varying vec3 facing;
      varying vec2 spot;
      void main() {
        mat4 inPlan = home * modelMatrix;
        at = (inPlan * vec4(position, 1.0)).xyz;
        from = (home * vec4(cameraPosition, 1.0)).xyz;
        facing = normalize(mat3(inPlan) * normal);
        spot = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform samplerCube picture;
      uniform vec3 low;
      uniform vec3 high;
      uniform vec3 eye;
      uniform float taken;
      varying vec3 at;
      varying vec3 from;
      varying vec3 facing;
      varying vec2 spot;
      void main() {
        vec3 ray = reflect(normalize(at - from), normalize(facing));
        vec3 walls = max((low - at) / ray, (high - at) / ray);
        vec3 seen = at + ray * min(min(walls.x, walls.y), walls.z) - eye;
        vec3 colour = mix(vec3(0.2), textureCube(picture, seen).rgb, taken) * vec3(0.93, 0.95, 0.94);
        vec2 rim = min(spot, 1.0 - spot) * vec2(${MIRROR.width.toFixed(2)}, ${MIRROR.height.toFixed(2)});
        // Bevelled edge
        colour *= mix(1.25, 1.0, smoothstep(0.010, 0.013, min(rim.x, rim.y)));
        gl_FragColor = vec4(min(colour, 1.0), 1.0);
      }`,
  });
}

interface Hung {
  item: FurnitureItem;
  glass: ShaderMaterial;
  camera: CubeCamera;
  target: WebGLCubeRenderTarget;
}

/** Draws one side of the picture of a mirror's room, squared up to the plan. */
function photograph(gl: WebGLRenderer, scene: Scene, { camera, target, glass }: Hung, home: Matrix4, side: number) {
  camera.position.copy(glass.uniforms.eye.value).applyMatrix4(home);
  camera.quaternion.setFromRotationMatrix(home);
  if (camera.coordinateSystem !== gl.coordinateSystem) {
    camera.coordinateSystem = gl.coordinateSystem;
    camera.updateCoordinateSystem();
  }
  camera.updateMatrixWorld();
  const before = { target: gl.getRenderTarget(), shadows: gl.shadowMap.autoUpdate };
  gl.shadowMap.autoUpdate = false;
  try {
    gl.setRenderTarget(target, side);
    gl.clear();
    gl.render(scene, camera.children[side] as PerspectiveCamera);
  } finally {
    gl.shadowMap.autoUpdate = before.shadows;
    gl.setRenderTarget(before.target);
  }
  if (side === 5) glass.uniforms.taken.value = 1;
}

/** The mirrors over a home's vanities. */
export function RoomMirrors({ plan }: { plan: FloorPlanTemplate }) {
  const group = useRef<Group>(null);
  const light = useViewerStore((s) => s.lightingPreset);
  const finish = useViewerStore((s) => s.finishPreset);
  const hour = useViewerStore((s) => s.sunHour);
  const plane = useMemo(() => new PlaneGeometry(MIRROR.width, MIRROR.height), []);
  const mirrors = useMemo(() => {
    const height = ceilingHeight(plan.walls);
    const roomOf = (p: Vec2): RoomDefinition | undefined => plan.rooms.find((r) => pointInPolygon(p, r.polygon));
    return plan.furniture.flatMap((item): Hung[] => {
      const room = item.assetType === "vanity" && roomOf([item.position[0], item.position[2]]);
      if (!room) return [];
      const [xs, ys] = [room.polygon.map((p) => p[0]), room.polygon.map((p) => p[1])];
      const box = new Box3(new Vector3(Math.min(...xs) + 0.07, 0, Math.min(...ys) + 0.07), new Vector3(Math.max(...xs) - 0.07, height, Math.max(...ys) - 0.07));
      const eye = box.getCenter(new Vector3()).setY(1.5);
      const target = new WebGLCubeRenderTarget(SIZE, { type: HalfFloatType });
      const camera = new CubeCamera(0.05, 60, target);
      const glass = mirrorGlass(target, box, eye);
      glass.uniforms.home = { value: new Matrix4() };
      return [{ item, glass, camera, target }];
    });
  }, [plan]);
  useEffect(
    () => () => {
      for (const { glass, target } of mirrors) {
        glass.dispose();
        target.dispose();
      }
      plane.dispose();
    },
    [mirrors, plane],
  );

  /** Pictures still to take: one side of one room's cube per frame. */
  const due = useRef({ next: 0, rested: 0, relight: 0 });
  useEffect(() => {
    due.current = { next: 0, rested: 0, relight: RELIGHT };
  }, [mirrors, light, hour, finish]);

  useFrame(({ gl, scene }, delta) => {
    const home = group.current?.parent;
    if (!home || !group.current) return;
    for (const { glass } of mirrors) glass.uniforms.home.value.copy(home.matrixWorld).invert();
    const d = due.current;
    d.relight -= delta;
    const mirror = mirrors[Math.floor(d.next / 6)];
    if (!mirror || interior.walk < 1 || !interior.open) return;
    // Never during a flight, where a slow frame shows.
    d.rested = useViewerStore.getState().isTransitioning ? 0 : d.rested + delta;
    if (d.rested < SETTLE || d.relight > 0) return;
    group.current.visible = false;
    try {
      photograph(gl, scene, mirror, home.matrixWorld, d.next % 6);
    } finally {
      group.current.visible = true;
    }
    d.next += 1;
  });

  return (
    <group ref={group}>
      {mirrors.map(({ item, glass }) => (
        <group key={item.id} position={item.position} rotation-y={item.rotationY}>
          <mesh geometry={plane} material={glass} position={[0, MIRROR.y, MIRROR.z]} />
        </group>
      ))}
    </group>
  );
}
