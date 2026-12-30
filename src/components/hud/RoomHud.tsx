"use client";

import { ArrowLeft, LayoutPanelTop, Rotate3d } from "lucide-react";
import { useEffect } from "react";
import type { TowerProject } from "@/lib/geometry/towerLayout";
import { useViewerStore } from "@/store/useViewerStore";
import type { RoomDefinition } from "@/types/project";

function useHome(project: TowerProject) {
  const unitId = useViewerStore((s) => s.selectedUnitId);
  const unit = project.units.find((u) => u.unitId === unitId);
  const plan = project.plans.find((p) => p.id === unit?.templateId);
  return unit && plan ? { unit, plan } : null;
}

const pill =
  "glass flex items-center gap-2 rounded-full px-4 py-2 text-sm transition-colors hover:border-gold/60 aria-pressed:border-gold aria-pressed:text-gold disabled:opacity-50";

/** Says where the visitor is standing, and offers ways to look round and get out. */
export function RoomHud({ project }: { project: TowerProject }) {
  const home = useHome(project);
  const open = useViewerStore((s) => s.homeOpen);
  const roomIn = useViewerStore((s) => s.roomIn);
  const turning = useViewerStore((s) => s.turning);
  const { leaveHome, setHomeView, setTurning } = useViewerStore.getState();

  useEffect(() => {
    const back = (e: KeyboardEvent) => {
      const s = useViewerStore.getState();
      if (e.key === "Escape" && !s.booking) s.leaveHome();
    };
    window.addEventListener("keydown", back);
    return () => window.removeEventListener("keydown", back);
  }, []);

  if (!home) return null;
  const { unit, plan } = home;
  const room = plan.rooms.find((r) => r.id === roomIn);
  return (
    <section aria-label={`Inside home ${unit.unitId}`} className="flex max-w-full flex-col gap-3">
      <div className="[text-shadow:0_1px_14px_rgb(0_0_0/0.65)]">
        <p className="text-sm text-ivory/90">
          Floor {unit.floor} • Home {unit.unitId}
        </p>
        <h2 aria-live="polite" className="font-display text-3xl leading-tight sm:text-5xl short:text-3xl">
          {room?.name ?? (open ? plan.name : "Opening the home…")}
        </h2>
        {open && (
          <p className="mt-1 text-sm text-ivory/90 short:hidden">
            <span className="pointer-coarse:hidden">Drag to look around. Click the floor, scroll, or use W A S D to walk.</span>
            <span className="hidden pointer-coarse:inline">Drag to look around. Tap the floor to walk.</span>
          </p>
        )}
      </div>
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={leaveHome} className={pill}>
          <ArrowLeft size={16} strokeWidth={1.5} aria-hidden />
          Back to Tower
        </button>
        <button type="button" disabled={!open} onClick={() => setHomeView("PLAN")} className={pill}>
          <LayoutPanelTop size={16} strokeWidth={1.5} aria-hidden />
          Floor Plan
        </button>
        <button type="button" disabled={!open} aria-pressed={turning} onClick={() => setTurning(!turning)} className={pill}>
          <Rotate3d size={16} strokeWidth={1.5} aria-hidden />
          Look around in 360°
        </button>
      </div>
    </section>
  );
}

/** Every room in the home. Choosing one walks there. */
export function RoomList({ project }: { project: TowerProject }) {
  const home = useHome(project);
  const open = useViewerStore((s) => s.homeOpen);
  const roomIn = useViewerStore((s) => s.roomIn);
  const images = useViewerStore((s) => s.roomImages);
  if (!home || !open) return null;
  // The stored picture shows until one is taken with the visitor's own light and finish.
  const pictureOf = (room: RoomDefinition) => images[room.id] ?? room.thumbnailDataUrl;
  return (
    <nav
      aria-label="Rooms"
      className="glass pointer-events-auto max-h-full self-end overflow-y-auto rounded-2xl p-2 max-sm:mb-auto max-sm:flex max-sm:max-w-full max-sm:shrink-0 max-sm:overflow-x-auto"
    >
      {home.plan.rooms.map((room) => (
        <button
          key={room.id}
          type="button"
          aria-current={roomIn === room.id ? "location" : undefined}
          onClick={() => useViewerStore.getState().setActiveRoom(room.id)}
          className="flex w-full items-center gap-3 rounded-xl p-1 pr-4 text-left text-sm whitespace-nowrap text-stone transition-colors hover:text-ivory aria-[current]:bg-ivory/12 aria-[current]:text-ivory max-sm:w-auto"
        >
          <span
            aria-hidden
            className="h-10 w-15 shrink-0 rounded-lg bg-ivory/8 bg-cover bg-center"
            style={pictureOf(room) ? { backgroundImage: `url(${pictureOf(room)})` } : undefined}
          />
          {room.name}
        </button>
      ))}
    </nav>
  );
}
