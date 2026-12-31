"use client";

import { useFrame } from "@react-three/fiber";
import { easing } from "maath";
import { useMemo, useRef } from "react";
import { Object3D, type PointLight, type SpotLight } from "three";
import type { LightingPreset } from "@/lib/geometry/sunPosition";
import { polygonArea } from "@/lib/geometry/polygon";
import { largestBox } from "@/lib/interior/ceiling";
import { COUNTERS } from "@/lib/interior/furniture";
import { ceilingHeight } from "@/lib/interior/space";
import { useViewerStore } from "@/store/useViewerStore";
import type { FloorPlanTemplate, RoomDefinition, Vec3 } from "@/types/project";
import { interior } from "../interior";
import { CeilingPanel, UnderCabinetLight } from "../lighting/RoomLights";

/** Always this many, so every home shares one set of compiled materials. */
const LAMPS = 5;
const SPOTS = 2;
const LAMP: Record<LightingPreset, number> = { DAY: 1, GOLDEN_HOUR: 3.2, NIGHT: 5.5 };
const SPOT: Record<LightingPreset, number> = { DAY: 3, GOLDEN_HOUR: 9, NIGHT: 14 };
/** With the ceilings on, daylight no longer falls in from above, so lamps make up for it. */
const CEILING_LAMP: Record<LightingPreset, number> = { DAY: 4, GOLDEN_HOUR: 4, NIGHT: 5.5 };
const SHADOW_FRAMES = 4;

/** Middle of a room's label point, which is always inside it, even in an L-shaped room. */
const over = (room: RoomDefinition, y: number): Vec3 => [room.hotspotPosition[0], y, room.hotspotPosition[2]];

/**
 * A wide soft light over the kitchen and dining area, one warm lamp in each other main room, with shadows so its light stops at the walls, and a downlight
 * in bathrooms, whose cone is narrow enough not to need them.
 */
export function RoomLamps({ plan, furnished }: { plan: FloorPlanTemplate; furnished: boolean }) {
  const { main, baths, kitchen } = useMemo(() => {
    const indoor = plan.rooms.filter((r) => r.roomType !== "BALCONY");
    const kitchen = indoor.find((r) => r.roomType === "KITCHEN");
    const area = (r: RoomDefinition) => polygonArea(r.polygon);
    return {
      main: indoor.filter((r) => r.roomType !== "BATHROOM" && r !== kitchen).sort((a, b) => area(b) - area(a)).slice(0, LAMPS),
      baths: indoor.filter((r) => r.roomType === "BATHROOM").slice(0, SPOTS),
      kitchen: kitchen && largestBox(kitchen.polygon),
    };
  }, [plan]);
  const lamps = useRef<(PointLight | null)[]>([]);
  const spots = useRef<(SpotLight | null)[]>([]);
  const targets = useMemo(() => Array.from({ length: SPOTS }, () => new Object3D()), []);
  const lit = useRef(false);
  const drawn = useRef({ furnished, plan, frames: 0 });

  useFrame((_, delta) => {
    const { lightingPreset } = useViewerStore.getState();
    const dt = Math.min(delta, 0.1);
    const d = drawn.current;
    if (d.furnished !== furnished || d.plan !== plan) drawn.current = { furnished, plan, frames: 0 };
    const smooth = lit.current ? 0.4 : 0;
    lit.current = true;
    const redraw = d.frames < SHADOW_FRAMES;
    lamps.current.forEach((light, i) => {
      if (!light) return;
      easing.damp(light, "intensity", main[i] ? (interior.walk > 0.5 ? CEILING_LAMP : LAMP)[lightingPreset] : 0, smooth, dt);
      light.shadow.autoUpdate = false;
      if (redraw) light.shadow.needsUpdate = true;
    });
    spots.current.forEach((light, i) => {
      if (light) easing.damp(light, "intensity", baths[i] ? SPOT[lightingPreset] : 0, smooth, dt);
    });
    // Counted only while on screen: a hidden group's shadows are never drawn.
    if (redraw && lamps.current[0]?.parent?.parent?.parent?.visible) d.frames += 1;
  });

  const height = ceilingHeight(plan.walls);
  const counter = plan.furniture.find((f) => f.assetType in COUNTERS);
  const { left, tall } = COUNTERS[counter?.assetType ?? "kitchen-counter"];
  const middle = (left + tall) / 2;
  const turn = counter?.rotationY ?? 0;
  const strip: Vec3 = counter
    ? [
        counter.position[0] + middle * Math.cos(turn) - 0.08 * Math.sin(turn),
        1.44,
        counter.position[2] - middle * Math.sin(turn) - 0.08 * Math.cos(turn),
      ]
    : [0, -50, 0];
  return (
    <group>
      {Array.from({ length: LAMPS }, (_, i) => (
        <pointLight
          key={i}
          ref={(light) => void (lamps.current[i] = light)}
          position={main[i] ? over(main[i], height - 0.5) : [0, -50, 0]}
          color="#ffcf98"
          intensity={0}
          distance={8}
          decay={2}
          castShadow
          shadow-mapSize={[512, 512]}
          shadow-camera-near={0.2}
          shadow-bias={-0.004}
          shadow-normalBias={0.03}
          shadow-radius={4}
        />
      ))}
      {targets.map((target, i) => {
        const at = baths[i] ? over(baths[i], 0) : ([0, -50, 0] as Vec3);
        return (
          <group key={i} position={at}>
            <primitive object={target} />
            <spotLight
              ref={(light) => void (spots.current[i] = light)}
              target={target}
              position-y={height - 0.05}
              color="#ffe0b8"
              intensity={0}
              angle={0.46}
              penumbra={1}
              distance={5}
              decay={2}
            />
          </group>
        );
      })}
      <CeilingPanel
        size={kitchen ? [(kitchen[2] - kitchen[0]) * 0.6, (kitchen[3] - kitchen[1]) * 0.5] : [1, 1]}
        at={kitchen ? [(kitchen[0] + kitchen[2]) / 2, height - 0.08, (kitchen[1] + kitchen[3]) / 2] : [0, -50, 0]}
      />
      <UnderCabinetLight length={tall - left - 0.1} at={strip} turn={turn} />
    </group>
  );
}
