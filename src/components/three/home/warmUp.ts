import {
  HalfFloatType,
  Mesh,
  Texture,
  WebGLRenderTarget,
  type Camera,
  type Material,
  type Object3D,
  type Scene,
  type WebGLRenderer,
} from "three";

/** Longest stretch of preparation per frame, in milliseconds. */
const SLICE = 10;
/** Longest it may take in all. On a slow machine, opening late is worse than a stutter. */
const BUDGET = 4000;
const nextFrame = () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));

/**
 * Gets the GPU ready for a hidden home: compiles shaders for its extra lights, uploads textures,
 * and draws each material once, off screen. Drivers finish shaders only on first use, which would
 * otherwise freeze the flight in. Spread over frames, so the page stays responsive.
 */
export async function warmUp(gl: WebGLRenderer, scene: Scene, camera: Camera, stage: Object3D) {
  // The effects chain draws into a half-float target, and shaders differ by target type.
  const deadline = performance.now() + BUDGET;
  const target = new WebGLRenderTarget(4, 4, { type: HalfFloatType });
  const offScreen = <T>(work: () => T): T => {
    const before = gl.getRenderTarget();
    gl.setRenderTarget(target);
    const { fog } = scene;
    stage.visible = true;
    scene.fog = null; // As it will be once the home is open.
    try {
      return work();
    } finally {
      stage.visible = false;
      scene.fog = fog;
      gl.setRenderTarget(before);
    }
  };

  // three.js never settles this if a material goes away while it compiles.
  await Promise.race([
    offScreen(() => gl.compileAsync(scene, camera)),
    new Promise((resolve) => setTimeout(resolve, BUDGET)),
  ]);

  const meshes: Mesh[] = [];
  const samples = new Map<Material, Mesh>();
  scene.traverse((o) => {
    if (!(o instanceof Mesh)) return;
    meshes.push(o);
    for (const material of [o.material].flat() as Material[]) if (!samples.has(material)) samples.set(material, o);
  });

  const drawOnly = (mesh: Mesh) => {
    const shown = meshes.map((m) => m.visible);
    const { frustumCulled } = mesh;
    const { autoUpdate } = gl.shadowMap;
    for (const m of meshes) m.visible = m === mesh;
    mesh.frustumCulled = false;
    gl.shadowMap.autoUpdate = false;
    try {
      offScreen(() => gl.render(scene, camera));
    } finally {
      gl.shadowMap.autoUpdate = autoUpdate;
      mesh.frustumCulled = frustumCulled;
      meshes.forEach((m, i) => (m.visible = shown[i]));
    }
  };

  let started = performance.now();
  const breathe = async () => {
    if (performance.now() - started < SLICE) return;
    await nextFrame();
    started = performance.now();
  };
  for (const [material, mesh] of samples) {
    if (performance.now() > deadline) break;
    for (const value of Object.values(material)) {
      if (!(value instanceof Texture) || !value.image) continue;
      gl.initTexture(value);
      await breathe();
    }
    // Skips anything removed meanwhile, such as when the visitor has already gone back.
    if (stage.parent && mesh.parent) drawOnly(mesh);
    await breathe();
  }
  target.dispose();
}
