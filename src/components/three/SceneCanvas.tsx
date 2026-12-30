"use client";

import { Canvas } from "@react-three/fiber";
import { useCallback, useState, type ReactNode } from "react";
import type { CameraPose } from "@/lib/geometry/cameraPath";
import type { ViewMode } from "@/store/useViewerStore";
import { AdaptiveResolution, START_DPR } from "./AdaptiveResolution";
import { CameraRig } from "./CameraRig";
import { PostFX } from "./PostFX";
import { SceneEnvironment } from "./SceneEnvironment";

interface SceneCanvasProps {
  children: ReactNode;
  initialPose: CameraPose;
  initialMode: ViewMode;
  aoRadius?: number;
  shadowRadius?: number;
}

export default function SceneCanvas({
  children,
  initialPose,
  initialMode,
  aoRadius,
  shadowRadius,
}: SceneCanvasProps) {
  const [maxDpr, setMaxDpr] = useState(START_DPR);
  const lower = useCallback((step: number) => setMaxDpr((dpr) => Math.max(1, dpr - step)), []);

  return (
    <Canvas
      dpr={[1, maxDpr]}
      shadows="percentage"
      // SMAA handles edges, and PostFX handles tone mapping.
      gl={{ antialias: false, powerPreference: "high-performance", stencil: false }}
      camera={{ fov: 42, near: 0.04, far: 600, position: initialPose.position }}
      onCreated={({ gl }) => {
        // Glass re-renders the scene behind it; half resolution isn't noticeable through glass.
        gl.transmissionResolutionScale = 0.5;
      }}
      fallback={<WebGLUnavailable />}
    >
      <AdaptiveResolution onLower={lower} />
      <SceneEnvironment shadowRadius={shadowRadius} />
      <CameraRig initialPose={initialPose} initialMode={initialMode} />
      {children}
      <PostFX aoRadius={aoRadius} />
    </Canvas>
  );
}

function WebGLUnavailable() {
  return <p>This 3D view needs WebGL 2.</p>;
}
