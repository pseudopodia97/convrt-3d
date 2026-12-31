"use client";

import { Canvas } from "@react-three/fiber";
import { useState, type ReactNode } from "react";
import type { CameraPose } from "@/lib/geometry/cameraPath";
import type { ViewMode } from "@/store/useViewerStore";
import { AdaptiveResolution, START_DPR } from "./AdaptiveResolution";
import { CameraRig, type OrbitLimits } from "./CameraRig";
import { DollhouseBackdrop } from "./DollhouseBackdrop";
import { PostFX } from "./PostFX";
import { SceneEnvironment } from "./SceneEnvironment";

/** DollhouseBackdrop's colours are solved for this value. */
const EXPOSURE = 1.1;

interface SceneCanvasProps {
  children: ReactNode;
  initialPose: CameraPose;
  initialMode: ViewMode;
  aoRadius?: number;
  shadowRadius?: number;
  /** Height the sun shadows are centred on. */
  shadowCenterY?: number;
  towerOrbit?: OrbitLimits;
}

export default function SceneCanvas({
  children,
  initialPose,
  initialMode,
  aoRadius,
  shadowRadius,
  shadowCenterY,
  towerOrbit,
}: SceneCanvasProps) {
  const [maxDpr, setMaxDpr] = useState(START_DPR);

  return (
    <Canvas
      dpr={Math.min(maxDpr, window.devicePixelRatio)}
      shadows="percentage"
      // SMAA handles edges, and PostFX handles tone mapping.
      gl={{ antialias: false, powerPreference: "high-performance", stencil: false }}
      camera={{ fov: 42, near: 0.04, far: 2600, position: initialPose.position }}
      onCreated={({ gl }) => {
        // Glass re-renders the scene behind it; low resolution isn't noticeable through glass.
        gl.transmissionResolutionScale = 0.35;
        gl.toneMappingExposure = EXPOSURE;
      }}
      fallback={<WebGLUnavailable />}
    >
      <AdaptiveResolution onChange={setMaxDpr} />
      <SceneEnvironment shadowRadius={shadowRadius} shadowCenterY={shadowCenterY} />
      <DollhouseBackdrop />
      <CameraRig initialPose={initialPose} initialMode={initialMode} towerOrbit={towerOrbit} />
      {children}
      <PostFX aoRadius={aoRadius} />
    </Canvas>
  );
}

function WebGLUnavailable() {
  return <p>This 3D view needs WebGL 2.</p>;
}
