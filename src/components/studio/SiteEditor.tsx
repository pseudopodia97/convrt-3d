"use client";

import Link from "next/link";
import { useDeferredValue, useMemo, useState, useTransition, type FormEvent } from "react";
import { saveSettings } from "@/app/studio/actions";
import { LightingControls } from "@/components/hud/LightingControls";
import { TowerStage } from "@/components/three/tower/TowerStage";
import { VillaStage } from "@/components/three/villa/VillaStage";
import type { TowerProject } from "@/lib/geometry/towerLayout";
import { resizeUnits, settingsSchema, type Settings } from "@/lib/studio/settings";
import { floorHeightFor } from "@/lib/studio/plan";
import { plotWarning } from "@/lib/studio/plot";
import { useViewerStore } from "@/store/useViewerStore";
import type { FacadeStyle, VillaStyle } from "@/types/project";
import { EditorHeader, SaveBar, type SaveMessage } from "./EditorChrome";

const STYLES: { id: FacadeStyle; label: string }[] = [
  { id: "GLASS", label: "Glass" },
  { id: "MODERN_CONCRETE", label: "Concrete" },
  { id: "TERRACE", label: "Terrace" },
];

const VILLA_STYLES: { id: VillaStyle; label: string }[] = [
  { id: "MODERN_CANTILEVER", label: "Modern" },
  { id: "TROPICAL_WOOD", label: "Tropical" },
  { id: "HERITAGE_TILE", label: "Heritage" },
];
const FEATURES = [
  { id: "hasPool", label: "Swimming pool" },
  { id: "hasDecking", label: "Timber decking" },
  { id: "hasGarage", label: "Covered parking" },
  { id: "hasGarden", label: "Garden and trees" },
] as const;

/** Choosing one fills in the coordinates, which place the sun. */
const CITIES: Record<string, [lat: number, lng: number]> = {
  Ahmedabad: [23.0225, 72.5714],
  Bengaluru: [12.9716, 77.5946],
  Chennai: [13.0827, 80.2707],
  Delhi: [28.6139, 77.209],
  Dubai: [25.2048, 55.2708],
  Goa: [15.4909, 73.8278],
  Gurugram: [28.4595, 77.0266],
  Hyderabad: [17.385, 78.4867],
  Kolkata: [22.5726, 88.3639],
  Mumbai: [19.076, 72.8777],
  Noida: [28.5355, 77.391],
  Pune: [18.5204, 73.8567],
};

/** Numbers stay as typed, so a field can be cleared and retyped. */
const toDraft = ({ name, location: l, site: s }: Pick<TowerProject, "name" | "location" | "site">) => ({
  name,
  city: l.city,
  lat: String(l.lat),
  lng: String(l.lng),
  north: ((l.northAngleDeg % 360) + 360) % 360,
  plotWidthM: String(s.plotWidthM),
  plotDepthM: String(s.plotDepthM),
  towerFloors: String(s.towerFloors),
  floorHeightM: String(s.floorHeightM),
  facadeStyle: s.facadeStyle,
  villaStyle: s.villaStyle,
  hasPool: s.hasPool,
  hasGarage: s.hasGarage,
  hasDecking: s.hasDecking,
  hasGarden: s.hasGarden,
  boundaryWallHeight: s.boundaryWallHeight === undefined ? undefined : String(s.boundaryWallHeight),
});
type Draft = ReturnType<typeof toDraft>;

const number = (text: string) => (text.trim() === "" ? NaN : Number(text));
const read = (d: Draft) =>
  settingsSchema.safeParse({
    name: d.name,
    location: { city: d.city, lat: number(d.lat), lng: number(d.lng), northAngleDeg: d.north },
    site: {
      plotWidthM: number(d.plotWidthM),
      plotDepthM: number(d.plotDepthM),
      towerFloors: number(d.towerFloors),
      floorHeightM: number(d.floorHeightM),
      facadeStyle: d.facadeStyle,
      villaStyle: d.villaStyle,
      hasPool: d.hasPool,
      hasGarage: d.hasGarage,
      hasDecking: d.hasDecking,
      hasGarden: d.hasGarden,
      boundaryWallHeight: d.boundaryWallHeight === undefined ? undefined : number(d.boundaryWallHeight),
    },
  });

/** The Site and Tower form beside a live view of the tower it describes. */
export function SiteEditor({ projectId, saved }: { projectId: string; saved: TowerProject }) {
  const [draft, setDraft] = useState(() => toDraft(saved));
  /** The last complete set of values, which the 3D view follows. */
  const [valid, setValid] = useState<Pick<Settings, "location" | "site">>(saved);
  const [message, setMessage] = useState<SaveMessage>(null);
  const [pending, start] = useTransition();
  const villa = saved.archetype === "LUXURY_VILLA";
  const { setSunInUse } = useViewerStore.getState();

  // Next.js keeps this page alive in the background. Start afresh if the project changed meanwhile,
  // such as its number of floors under Inventory.
  const [base, setBase] = useState(saved);
  if (saved !== base) {
    setBase(saved);
    if (JSON.stringify(toDraft(saved)) !== JSON.stringify(toDraft(base))) {
      setDraft(toDraft(saved));
      setValid(saved);
    }
  }

  const dirty = JSON.stringify(draft) !== JSON.stringify(toDraft(saved));

  const change = (values: Partial<Draft>) => {
    const next = { ...draft, ...values };
    setDraft(next);
    setMessage(null);
    const parsed = read(next);
    if (parsed.success) setValid(parsed.data);
  };

  const shown = useDeferredValue(valid);
  const preview = useMemo(
    (): TowerProject => ({
      ...saved,
      location: shown.location,
      site: { ...saved.site, ...shown.site },
      units: villa ? saved.units : resizeUnits(saved.units, saved.site.towerFloors, shown.site.towerFloors),
      levels: saved.levels.map((l) => ({ ...l, elevationM: l.levelIndex * shown.site.floorHeightM })),
    }),
    [saved, shown, villa],
  );
  const overhang = useMemo(() => (villa ? null : plotWarning(preview)), [preview, villa]);
  const lost = villa ? [] : saved.units.filter((u) => u.floor > number(draft.towerFloors));
  const lostSold = lost.filter((u) => u.status !== "AVAILABLE").length;

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const parsed = read(draft);
    if (!parsed.success) return setMessage({ error: true, text: parsed.error.issues[0].message });
    if (
      lost.length &&
      !window.confirm(
        `Saving removes ${lost.length} homes above floor ${draft.towerFloors}` +
          `${lostSold ? `, including ${lostSold} sold or on hold` : ""}. This can't be undone.`,
      )
    ) {
      return;
    }
    start(async () => {
      const result = await saveSettings(projectId, parsed.data).catch(() => ({
        error: "Not saved. Check that the server is running, then try again.",
      }));
      if (!result) setDraft(toDraft(parsed.data));
      setMessage(result ? { error: true, text: result.error } : { error: false, text: "Saved" });
    });
  };

  const text = (key: "lat" | "lng" | "plotWidthM" | "plotDepthM" | "towerFloors" | "floorHeightM" | "boundaryWallHeight", label: string, step: number | "any") => (
    <label>
      {label}
      <input type="number" required step={step} value={draft[key] ?? ""} onChange={(e) => change({ [key]: e.target.value })} className="field" />
    </label>
  );

  return (
    <div className="flex h-full flex-col md:flex-row-reverse">
      <section aria-label="Live preview" className="relative h-[42dvh] shrink-0 md:h-full md:min-w-0 md:flex-1">
        {villa ? <VillaStage project={preview} preview /> : <TowerStage project={preview} preview />}
        <div className="absolute right-3 bottom-3 left-3 flex justify-end">
          <LightingControls sunPath />
        </div>
      </section>
      <form
        noValidate
        onSubmit={submit}
        className="flex min-h-0 flex-1 flex-col border-line text-sm text-stone max-md:border-t md:w-96 md:flex-none md:border-r"
      >
        <EditorHeader projectId={projectId} villa={villa} tab="site" dirty={dirty} />
        <div className="min-h-0 flex-1 overflow-y-auto p-6">
          <h1 className="sr-only">{villa ? "Site and villa" : "Site and tower"}</h1>
          <div className="flex flex-col gap-4">
            <label>
              Project name
              <input value={draft.name} maxLength={80} onChange={(e) => change({ name: e.target.value })} className="field" />
            </label>
            <label>
              City
              <input
                list="cities"
                value={draft.city}
                maxLength={80}
                onChange={(e) => {
                  const at = Object.hasOwn(CITIES, e.target.value) ? CITIES[e.target.value] : null;
                  change({ city: e.target.value, ...(at && { lat: String(at[0]), lng: String(at[1]) }) });
                }}
                className="field"
              />
            </label>
            <datalist id="cities">{Object.keys(CITIES).map((c) => <option key={c} value={c} />)}</datalist>
            <div className="grid grid-cols-2 gap-3">
              {text("lat", "Latitude", "any")}
              {text("lng", "Longitude", "any")}
            </div>
            <label>
              <span className="flex justify-between">
                North direction <span className="text-ivory tabular-nums">{Math.round(draft.north)}°</span>
              </span>
              <input
                type="range"
                min={0}
                max={359}
                value={draft.north}
                aria-valuetext={`${Math.round(draft.north)} degrees`}
                onChange={(e) => change({ north: Number(e.target.value) })}
                onFocus={() => setSunInUse(true)}
                onBlur={() => setSunInUse(false)}
                className="mt-2 block h-5 w-full accent-gold"
              />
              <span className="mt-1 block text-xs">Turn until N on the compass ring matches your site plan.</span>
            </label>
          </div>

          <h2 className="mt-8 text-base text-ivory">Plot</h2>
          <div className="mt-3 grid grid-cols-2 gap-3">
            {text("plotWidthM", "Width (m)", "any")}
            {text("plotDepthM", "Depth (m)", "any")}
          </div>
          {overhang && <p role="status" className="mt-3 text-gold">{overhang}</p>}

          {villa && (
            <>
              <h2 className="mt-8 text-base text-ivory">Villa</h2>
              <fieldset className="mt-3">
                <legend>Style</legend>
                <div className="mt-2 grid grid-cols-3 gap-1 rounded-xl border border-line p-1">
                  {VILLA_STYLES.map(({ id, label }) => (
                    <label key={id} className="cursor-pointer rounded-lg py-2 text-center transition-colors hover:text-ivory has-checked:bg-ivory/12 has-checked:text-ivory has-focus-visible:outline-2 has-focus-visible:outline-gold">
                      <input type="radio" name="villa-style" checked={draft.villaStyle === id} onChange={() => change({ villaStyle: id })} className="sr-only" />
                      {label}
                    </label>
                  ))}
                </div>
              </fieldset>
              <div className="mt-4 grid grid-cols-2 gap-3">
                {text("floorHeightM", "Level height (m)", 0.1)}
                {text("boundaryWallHeight", "Boundary wall (m)", 0.1)}
              </div>
              <p className="mt-2 text-xs">Levels need a height of at least {floorHeightFor(saved.plans)} m, to fit the rooms and the slab. 0 leaves the plot open.</p>
              <fieldset className="mt-5 flex flex-col gap-3">
                <legend className="mb-3">On the plot</legend>
                {FEATURES.map(({ id, label }) => (
                  <label key={id} className="flex items-center justify-between gap-3 text-ivory">
                    {label}
                    <input type="checkbox" checked={!!draft[id]} onChange={(e) => change({ [id]: e.target.checked })} className="size-5 accent-gold" />
                  </label>
                ))}
              </fieldset>
              <p className="mt-5">
                {saved.levels.length} {saved.levels.length === 1 ? "level" : "levels"}. Change them under Levels and price.
              </p>
            </>
          )}
          {!villa && (<>
          <h2 className="mt-8 text-base text-ivory">Tower</h2>
          <div className="mt-3 grid grid-cols-2 gap-3">
            {text("towerFloors", "Floors", 1)}
            {text("floorHeightM", "Floor height (m)", 0.1)}
          </div>
          <p className="mt-3">
            <Link
              href={`/studio/${projectId}/inventory?build=tower`}
              onNavigate={(e) => {
                if (dirty && !window.confirm("Leave without saving your changes?")) e.preventDefault();
              }}
              className="text-ivory underline underline-offset-4"
            >
              Set homes per floor
            </Link>
          </p>
          <p className="mt-2 text-xs">Your floor plans need floors of at least {floorHeightFor(saved.plans)} m, to fit the rooms and the slab.</p>
          {lost.length > 0 && (
            <p role="status" className="mt-3 text-gold">
              Removes {lost.length} homes{lostSold > 0 && `, ${lostSold} of them sold or on hold`}.
            </p>
          )}
          {number(draft.towerFloors) > saved.site.towerFloors && (
            <p className="mt-3">New floors repeat the homes and prices of the highest one.</p>
          )}
          <fieldset className="mt-5">
            <legend>Facade</legend>
            <div className="mt-2 grid grid-cols-3 gap-1 rounded-xl border border-line p-1">
              {STYLES.map(({ id, label }) => (
                <label
                  key={id}
                  className="cursor-pointer rounded-lg py-2 text-center transition-colors hover:text-ivory has-checked:bg-ivory/12 has-checked:text-ivory has-focus-visible:outline-2 has-focus-visible:outline-gold"
                >
                  <input
                    type="radio"
                    name="facade"
                    checked={draft.facadeStyle === id}
                    onChange={() => change({ facadeStyle: id })}
                    className="sr-only"
                  />
                  {label}
                </label>
              ))}
            </div>
          </fieldset>
          </>)}
        </div>
        <SaveBar
          message={message}
          dirty={dirty}
          pending={pending}
          onDiscard={() => {
            setDraft(toDraft(saved));
            setValid(saved);
            setMessage(null);
          }}
        />
      </form>
    </div>
  );
}
