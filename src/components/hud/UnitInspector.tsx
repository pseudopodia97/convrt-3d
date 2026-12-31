"use client";

import { ArrowLeft } from "lucide-react";
import { useEffect, type ReactNode } from "react";
import { roomSize } from "@/lib/geometry/roomSize";
import type { TowerProject } from "@/lib/geometry/towerLayout";
import { compassFacing, formatPrice } from "@/lib/units/filterUnits";
import { useViewerStore, type FinishPreset } from "@/store/useViewerStore";
import { useOpenHome } from "./openHome";
import { STATUS } from "./unitLabels";

const FINISHES: { value: FinishPreset; label: string; swatch: string }[] = [
  { value: "MARBLE", label: "Italian Marble", swatch: "#efece6" },
  { value: "OAK", label: "Warm Oak", swatch: "#c89f76" },
  { value: "STONE", label: "Matte Stone", swatch: "#cfc8bb" },
];
const area = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 0 });
const option =
  "flex-1 rounded-lg px-2 py-2 text-sm text-stone transition-colors hover:text-ivory aria-pressed:bg-ivory/12 aria-pressed:text-ivory";

/** Details and options for the home being viewed. */
export function UnitInspector({ project, children }: { project: TowerProject; children?: ReactNode }) {
  const home = useOpenHome(project);
  const unitId = useViewerStore((s) => s.selectedUnitId);
  const open = useViewerStore((s) => s.homeOpen);
  const finish = useViewerStore((s) => s.finishPreset);
  const furnished = useViewerStore((s) => s.showFurniture);
  const sizes = useViewerStore((s) => s.showDimensions);
  const { leaveHome, setHomeView, setFinish, setShowFurniture, setShowDimensions, setBooking } =
    useViewerStore.getState();

  useEffect(() => {
    if (!unitId) return;
    const back = (e: KeyboardEvent) => {
      const s = useViewerStore.getState();
      if (e.key === "Escape" && !s.booking) s.leaveHome();
    };
    window.addEventListener("keydown", back);
    return () => window.removeEventListener("keydown", back);
  }, [unitId]);

  if (!home) return null;
  const { unit, plan, level } = home;
  const status = STATUS[unit.status];
  return (
    <section
      aria-label={level ? project.name : `Home ${unit.unitId}`}
      className="glass pointer-events-auto flex max-h-[46dvh] w-full flex-col rounded-2xl sm:fixed sm:right-4 sm:top-36 sm:max-h-[calc(100dvh-15.5rem)] sm:w-[340px] sm:max-w-[90vw] min-[50rem]:top-20 min-[50rem]:max-h-[calc(100dvh-11.5rem)] lg:max-h-[calc(100dvh-6rem)] short:top-20 short:max-h-[calc(100dvh-6rem)] short:overflow-y-auto"
    >
      <div className="border-b border-line p-4 sm:p-5">
        <button
          type="button"
          onClick={leaveHome}
          className="-ml-1 flex items-center gap-1.5 rounded-lg px-1 text-sm text-stone transition-colors hover:text-ivory"
        >
          <ArrowLeft size={16} strokeWidth={1.5} aria-hidden />
          {level ? "Whole Villa" : "Back to Tower"}
        </button>
        <div className="mt-3 flex items-end justify-between gap-3">
          <h2 className="font-display text-2xl leading-tight sm:text-3xl">{level ? project.name : `Home ${unit.unitId}`}</h2>
          <p className="text-lg tabular-nums">{formatPrice(unit.priceINR)}</p>
        </div>
        <div className="mt-1 flex justify-between gap-3 text-sm text-stone">
          <p>
            {level ? plan.bhkLabel : `${plan.name}, ${plan.bhkLabel}`}
          </p>
          <p className={status.tone}>{status.label}</p>
        </div>
        <p className="mt-1 text-sm text-stone">
          {level?.name ?? `Floor ${unit.floor}`}, {area.format(plan.areaSqFt)} sq ft, {compassFacing(unit.facing, project.location.northAngleDeg)} facing
        </p>
      </div>

      <div className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto p-4 sm:p-5 short:flex-none short:overflow-visible">
        {!open && (
          <p role="status" className="text-sm text-gold">
            Opening the home…
          </p>
        )}
        {children}
        <div role="group" aria-label="Floor finish">
          <p className="mb-2 text-sm text-stone">Living area finish</p>
          <div className="grid grid-cols-3 gap-2">
            {FINISHES.map((f) => (
              <button
                key={f.value}
                type="button"
                aria-pressed={finish === f.value}
                onClick={() => setFinish(f.value)}
                className="rounded-xl border border-line p-2 text-left text-xs text-stone transition-colors hover:text-ivory aria-pressed:border-gold aria-pressed:text-ivory"
              >
                <span className="mb-2 block h-7 rounded-md" style={{ background: f.swatch }} />
                {f.label}
              </button>
            ))}
          </div>
        </div>
        <div className="flex rounded-xl border border-line p-1" role="group" aria-label="Interior">
          <button type="button" aria-pressed={furnished} onClick={() => setShowFurniture(true)} className={option}>
            Furnished
          </button>
          <button type="button" aria-pressed={!furnished} onClick={() => setShowFurniture(false)} className={option}>
            Bare shell
          </button>
        </div>
        <label className="flex items-center justify-between gap-3 text-sm">
          Show dimensions
          <input
            type="checkbox"
            checked={sizes}
            onChange={(e) => setShowDimensions(e.target.checked)}
            className="size-5 accent-gold"
          />
        </label>
        <div>
          <p className="mb-1 text-sm text-stone">Step into a room</p>
          <ul className="divide-y divide-line">
            {plan.rooms.map((room) => (
              <li key={room.id}>
                <button
                  type="button"
                  disabled={!open}
                  onClick={() => setHomeView("WALK", room.id)}
                  className="flex w-full items-baseline justify-between gap-3 py-2.5 text-left text-sm transition-colors hover:text-gold"
                >
                  {room.name}
                  <span className="text-stone tabular-nums">{roomSize(room.polygon).label}</span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      </div>
      <div className="flex gap-2 border-t border-line p-4">
        <button
          type="button"
          disabled={!open}
          onClick={() => setHomeView("WALK")}
          className="flex-1 rounded-full border border-line py-3 text-sm transition-colors hover:border-gold/60 disabled:opacity-50"
        >
          Walk inside
        </button>
        <button
          type="button"
          onClick={() => setBooking({ unitId: unit.unitId })}
          className="champagne flex-1 justify-center py-3"
        >
          {unit.status === "AVAILABLE" ? "Book Now" : "Ask about this home"}
        </button>
      </div>
    </section>
  );
}
