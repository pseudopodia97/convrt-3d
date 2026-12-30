"use client";

import { Html } from "@react-three/drei";
import { formatLength, roomSize } from "@/lib/geometry/roomSize";
import { useViewerStore } from "@/store/useViewerStore";
import type { FloorPlanTemplate } from "@/types/project";
import { usePbrMaterials } from "@/lib/materials/pbrPresets";
import { Box } from "../millwork/primitives";

/** Room names floating over the cutaway. Choosing one moves the camera to that room. */
export function RoomHotspots({ plan }: { plan: FloorPlanTemplate }) {
  const active = useViewerStore((s) => s.activeRoomId);
  const sizes = useViewerStore((s) => s.showDimensions);
  const { setActiveRoom } = useViewerStore.getState();
  return plan.rooms.map((room) => (
    <Html key={room.id} position={room.hotspotPosition} center zIndexRange={[5, 1]}>
      <button
        type="button"
        aria-pressed={active === room.id}
        aria-label={room.name}
        onClick={() => setActiveRoom(active === room.id ? null : room.id)}
        className="group flex items-center gap-2 rounded-full border border-line bg-ink/70 p-1.5 text-xs whitespace-nowrap text-ivory transition-colors hover:border-gold/70 aria-pressed:border-gold sm:px-3"
      >
        <span aria-hidden className="size-2 rounded-full bg-gold" />
        <span className={active === room.id || sizes ? "" : "max-sm:hidden"}>
          <span className={active === room.id ? "" : "max-sm:hidden"}>{room.name}</span>
          {sizes && <span className="block text-stone tabular-nums">{roomSize(room.polygon).label}</span>}
        </span>
      </button>
    </Html>
  ));
}

const OFFSET = 0.75;
const LINE = 0.025;

/** Overall width and depth of the home, drawn along its open sides. */
export function DimensionLines({ x0, x1, y0, y1, front }: {
  x0: number;
  x1: number;
  y0: number;
  y1: number;
  /** Furthest edge on the balcony side. */
  front: number;
}) {
  const { opalGlow } = usePbrMaterials();
  const line = (length: number, at: [number, number], turn: number) => (
    <group position={[at[0], 0.02, at[1]]} rotation-y={turn}>
      <Box size={[length, LINE, LINE]} at={[0, 0, 0]} material={opalGlow} />
      {[-1, 1].map((side) => (
        <Box key={side} size={[LINE, LINE, 0.3]} at={[(side * length) / 2, 0, 0]} material={opalGlow} />
      ))}
      <Html center zIndexRange={[5, 1]} className="pointer-events-none">
        <span className="rounded-md bg-ink/80 px-2 py-1 text-xs whitespace-nowrap text-ivory tabular-nums">
          {formatLength(length)}
        </span>
      </Html>
    </group>
  );
  return (
    <>
      {line(x1 - x0, [(x0 + x1) / 2, front + OFFSET], 0)}
      {line(y1 - y0, [x1 + OFFSET, (y0 + y1) / 2], Math.PI / 2)}
    </>
  );
}
