"use client";

import { useGLTF } from "@react-three/drei";
import { Component, Suspense, useLayoutEffect, useMemo, type ReactNode } from "react";
import { AdditiveBlending, Mesh, MeshStandardMaterial, type Material } from "three";
import type { Part } from "@/lib/geometry/facade";
import { floorLevel, pointOn, type TowerLayout } from "@/lib/geometry/towerLayout";
import { Instances } from "./Instances";
import { floorAware, openable } from "./towerState";

const DRACO = "/assets/draco/";

/** Shows the generated tower when the uploaded model can't be loaded. */
class ModelBoundary extends Component<{ fallback: ReactNode; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch(error: Error) {
    console.warn("Custom tower model not loaded, showing the generated tower.", error.message);
  }
  render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

let highlight: MeshStandardMaterial | undefined;
/** An uploaded model knows nothing about floors, so light is added over it instead. */
const highlightMaterial = () =>
  (highlight ??= openable(floorAware(
    new MeshStandardMaterial({
      color: "#000000",
      roughness: 1,
      envMapIntensity: 0,
      transparent: true,
      blending: AdditiveBlending,
      depthWrite: false,
      fog: false,
    }),
    `totalEmissiveRadiance += vec3(1.0, 0.44, 0.10) * (floorGlow * 3.0 + floorTexel.b * floorTexel.r * 0.35);`,
  )));

function FloorBands({ layout }: { layout: TowerLayout }) {
  const parts = useMemo(
    () =>
      layout.plateOfFloor.flatMap((index, i) =>
        layout.plates[index].edges.map((e): Part => {
          const [x, z] = pointOn(e, e.length / 2, 0.3);
          const y = floorLevel(layout, i + 1) - 0.2;
          return { x, y, z, angle: e.angle, sx: e.length + 0.6, sy: 0.4, sz: 0.1, floor: i + 1 };
        }),
      ),
    [layout],
  );
  return <Instances parts={parts} material={highlightMaterial()} renderOrder={3} />;
}

function Model({ url }: { url: string }) {
  const { scene } = useGLTF(url, DRACO);
  useLayoutEffect(() => {
    scene.traverse((o) => {
      if (!(o instanceof Mesh)) return;
      o.castShadow = o.receiveShadow = true;
      for (const material of [o.material].flat() as Material[]) {
        if (material.userData.openable) continue;
        material.userData.openable = true;
        openable(material);
      }
    });
  }, [scene]);
  return <primitive object={scene} />;
}

interface CustomExteriorProps {
  /** A GLB in meters, Y up, standing on y = 0 with the lift core at the origin. */
  url: string;
  layout: TowerLayout;
  fallback: ReactNode;
}

export function CustomExterior({ url, layout, fallback }: CustomExteriorProps) {
  return (
    <ModelBoundary fallback={fallback}>
      <Suspense fallback={null}>
        <Model url={url} />
        <FloorBands layout={layout} />
      </Suspense>
    </ModelBoundary>
  );
}
