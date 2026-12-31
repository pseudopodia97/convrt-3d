"use client";

import { useThree } from "@react-three/fiber";
import { useEffect } from "react";
import {
  DepthTexture,
  FloatType,
  HalfFloatType,
  Matrix4,
  Mesh,
  OrthographicCamera,
  PerspectiveCamera,
  PlaneGeometry,
  Scene,
  ShaderMaterial,
  WebGLRenderTarget,
  type WebGLRenderer,
} from "three";
import { homeToWorld, type HomePlace } from "@/lib/geometry/homePlacement";
import { standIn, type WalkGrid } from "@/lib/geometry/walkGrid";
import { useViewerStore } from "@/store/useViewerStore";
import type { FloorPlanTemplate } from "@/types/project";
import { interior } from "../interior";
import { EYE } from "./Walker";

const WIDTH = 192;
const HEIGHT = 128;
/** Milliseconds the camera must rest before a picture is taken, so it never costs a moving frame. */
const REST = 350;
/** Time for a change of light or finish to settle. */
const SETTLE = 1600;

const pause = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** Develops a raw picture with the same tone and grade as PostFX, which only covers the screen. */
function developer(exposure: number) {
  const material = new ShaderMaterial({
    depthTest: false,
    uniforms: { raw: { value: null }, toneMappingExposure: { value: exposure } },
    vertexShader: /* glsl */ `
      varying vec2 at;
      void main() {
        at = uv;
        gl_Position = vec4(position.xy, 0.0, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      #define saturate(a) clamp(a, 0.0, 1.0)
      #include <tonemapping_pars_fragment>
      uniform sampler2D raw;
      varying vec2 at;
      void main() {
        vec3 c = sRGBTransferOETF(vec4(AgXToneMapping(texture2D(raw, at).rgb), 1.0)).rgb;
        c = saturate((c + 0.03 - 0.5) / (1.0 - 0.14) + 0.5);
        c += (c - (c.r + c.g + c.b) / 3.0) * 0.11;
        gl_FragColor = vec4(saturate(c), 1.0);
      }`,
  });
  const scene = new Scene();
  scene.add(new Mesh(new PlaneGeometry(2, 2), material));
  return { scene, material, camera: new OrthographicCamera() };
}

async function toImage(gl: WebGLRenderer, target: WebGLRenderTarget) {
  const pixels = new Uint8Array(WIDTH * HEIGHT * 4);
  await gl.readRenderTargetPixelsAsync(target, 0, 0, WIDTH, HEIGHT, pixels);
  const image = new ImageData(WIDTH, HEIGHT);
  // WebGL reads rows from the bottom up.
  for (let y = 0; y < HEIGHT; y++) {
    image.data.set(pixels.subarray(y * WIDTH * 4, (y + 1) * WIDTH * 4), (HEIGHT - 1 - y) * WIDTH * 4);
  }
  const canvas = document.createElement("canvas");
  canvas.width = WIDTH;
  canvas.height = HEIGHT;
  canvas.getContext("2d")?.putImageData(image, 0, 0);
  return canvas.toDataURL("image/jpeg", 0.85);
}

/**
 * Photographs each room of the open home for the room list, one at a time while the camera rests.
 * Takes them again when the light, finish or furniture changes.
 */
export function RoomThumbnails({ plan, place, grid }: { plan: FloorPlanTemplate; place: HomePlace; grid: WalkGrid }) {
  const get = useThree((s) => s.get);
  const light = useViewerStore((s) => s.lightingPreset);
  const finish = useViewerStore((s) => s.finishPreset);
  const furnished = useViewerStore((s) => s.showFurniture);

  useEffect(() => {
    let stopped = false;
    const { gl, scene } = get();
    // Same format as the live view's buffer, or the driver rebuilds every shader and the page freezes.
    // Drawn at twice the size, then halved for smooth edges.
    const raw = new WebGLRenderTarget(WIDTH * 2, HEIGHT * 2, {
      type: HalfFloatType,
      depthTexture: new DepthTexture(WIDTH * 2, HEIGHT * 2, FloatType),
    });
    const developed = new WebGLRenderTarget(WIDTH, HEIGHT);
    const lab = developer(gl.toneMappingExposure);
    lab.material.uniforms.raw.value = raw.texture;
    const camera = new PerspectiveCamera(62, WIDTH / HEIGHT, 0.08, 2600);

    const shoot = (roomId: string) => {
      const { at, lookAt } = standIn(plan, grid, roomId);
      camera.position.set(...homeToWorld(place, [at[0], EYE, at[1]]));
      camera.lookAt(...homeToWorld(place, lookAt));
      const before = { target: gl.getRenderTarget(), clear: gl.autoClear, shadows: gl.shadowMap.autoUpdate };
      gl.autoClear = true;
      gl.shadowMap.autoUpdate = false;
      try {
        gl.setRenderTarget(raw);
        gl.render(scene, camera);
        gl.setRenderTarget(developed);
        gl.render(lab.scene, lab.camera);
      } finally {
        gl.setRenderTarget(before.target);
        gl.autoClear = before.clear;
        gl.shadowMap.autoUpdate = before.shadows;
      }
    };

    /** Waits until the visitor stands still inside, with the ceilings on. */
    const stillness = async () => {
      const seen = new Matrix4();
      for (let rested = 0; rested < REST && !stopped; ) {
        await pause(50);
        const live = get().camera.matrixWorld;
        const inside = interior.indoors && interior.walk === 1 && !useViewerStore.getState().isTransitioning;
        rested = inside && !document.hidden && seen.equals(live) ? rested + 50 : 0;
        seen.copy(live);
      }
    };

    const run = async () => {
      await pause(SETTLE);
      for (const room of plan.rooms) {
        await stillness();
        if (stopped) return;
        shoot(room.id);
        const image = await toImage(gl, developed);
        if (stopped) return;
        useViewerStore.getState().setRoomImage(room.id, image);
      }
    };
    const done = run()
      .catch((error) => console.warn("Room pictures not taken.", error))
      .finally(() => {
        raw.depthTexture?.dispose();
        raw.dispose();
        developed.dispose();
        lab.material.dispose();
      });
    return () => {
      stopped = true;
      void done;
    };
  }, [get, plan, place, grid, light, finish, furnished]);

  return null;
}
