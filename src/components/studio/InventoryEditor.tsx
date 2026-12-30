"use client";

import { Plus, X } from "lucide-react";
import { useDeferredValue, useMemo, useState, useTransition, type FormEvent } from "react";
import { saveInventory } from "@/app/studio/actions";
import { STATUS } from "@/components/hud/unitLabels";
import { TowerStage } from "@/components/three/tower/TowerStage";
import type { TowerProject } from "@/lib/geometry/towerLayout";
import {
  assignPlans,
  changePrices,
  committedChanges,
  floorGroups,
  inventorySchema,
  MAX_HOMES_PER_FLOOR,
  MAX_PRICE,
  nextSuffix,
  signature,
  sortUnits,
  suffixOf,
  type FloorGroup,
  type Slot,
} from "@/lib/studio/inventory";
import { unfinished } from "@/lib/studio/plan";
import { plotWarning } from "@/lib/studio/plot";
import { compassFacing, formatPrice } from "@/lib/units/filterUnits";
import type { Facing, UnitInstance, UnitStatus } from "@/types/project";
import { EditorHeader, SaveBar, type SaveMessage } from "./EditorChrome";

const STATUSES: UnitStatus[] = ["AVAILABLE", "HOLD", "SOLD"];
const FACINGS: Facing[] = ["NORTH", "EAST", "SOUTH", "WEST"];
const DOT: Record<UnitStatus, string> = { AVAILABLE: "bg-emerald-400", HOLD: "bg-amber-400", SOLD: "bg-rose-400" };

const small = "rounded-full border border-line px-4 py-2 text-ivory transition-colors hover:border-gold/60 disabled:opacity-50";
const homes = (n: number) => `${n} ${n === 1 ? "home" : "homes"}`;
const floorRange = ({ from, to }: FloorGroup) => (from === to ? `Floor ${from}` : `Floors ${from} to ${to}`);

/** Every home in the tower: which plan it has, what it costs and whether it is still for sale. */
export function InventoryEditor({ projectId, saved }: { projectId: string; saved: TowerProject }) {
  const [base, setBase] = useState(saved.units);
  const [units, setUnits] = useState(() => sortUnits(saved.units));
  const [chosen, setChosen] = useState<ReadonlySet<string>>(new Set());
  const [range, setRange] = useState<FloorGroup | null>(null);
  const [message, setMessage] = useState<SaveMessage>(null);
  const [pending, start] = useTransition();

  // Next.js keeps this page alive in the background. Start afresh if the homes changed meanwhile,
  // such as after a change in the number of floors.
  if (saved.units !== base) {
    setBase(saved.units);
    if (signature(saved.units) !== signature(base)) {
      setUnits(sortUnits(saved.units));
      setChosen(new Set());
      setRange(null);
    }
  }

  const floors = saved.site.towerFloors;
  const north = saved.location.northAngleDeg;
  const plans = useMemo(() => new Map(saved.homes.map((h) => [h.id, h])), [saved.homes]);
  const ready = useMemo(() => new Set(saved.plans.filter((p) => !unfinished(p)).map((p) => p.id)), [saved.plans]);
  const dirty = signature(units) !== signature(saved.units);
  const groups = floorGroups(units, floors);
  const picked = units.filter((u) => chosen.has(u.unitId));

  const edit = (next: UnitInstance[]) => {
    setUnits(next);
    setMessage(null);
    const left = new Set(next.map((u) => u.unitId));
    setChosen((before) => new Set([...before].filter((id) => left.has(id))));
  };
  const toggle = (ids: string[]) =>
    setChosen((before) => {
      const next = new Set(before);
      const all = ids.every((id) => next.has(id));
      for (const id of ids) if (all) next.delete(id); else next.add(id);
      return next;
    });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const parsed = inventorySchema.safeParse(units);
    if (!parsed.success) return setMessage({ error: true, text: parsed.error.issues[0].message });
    start(async () => {
      const result = await saveInventory(projectId, parsed.data).catch(() => ({
        error: "Not saved. Check that the server is running, then try again.",
      }));
      setMessage(result ? { error: true, text: result.error } : { error: false, text: "Saved" });
    });
  };

  // The 3D view only depends on where each plan goes, so prices don't rebuild it.
  const shape = useDeferredValue(JSON.stringify(units.map((u) => [u.unitId, u.floor, u.templateId, u.facing])));
  const preview = useMemo((): TowerProject => {
    const rows = JSON.parse(shape) as [string, number, string, Facing][];
    return {
      ...saved,
      units: rows.map(([unitId, floor, templateId, facing]) => ({
        unitId, floor, templateId, facing, status: "AVAILABLE", priceINR: 1,
      })),
    };
  }, [saved, shape]);
  const overhang = useMemo(() => plotWarning(preview), [preview]);

  return (
    <div className="flex h-full max-md:flex-col max-md:overflow-y-auto">
      <div className="flex min-h-0 flex-col border-line text-sm text-stone max-md:shrink-0 max-md:border-b md:w-96 md:shrink-0 md:border-r">
        <EditorHeader projectId={projectId} tab="inventory" dirty={dirty} />
        <div className="min-h-0 flex-1 overflow-y-auto p-6">
          <h1 className="sr-only">Inventory</h1>
          {picked.length > 0 ? (
            <Selection
              // Starts its fields afresh for each selection.
              key={[...chosen].join()}
              picked={picked}
              describe={(u) => `${plans.get(u.templateId)?.bhkLabel ?? ""}, floor ${u.floor}, ${compassFacing(u.facing, north)} facing`}
              onStatus={(status) => edit(units.map((u) => (chosen.has(u.unitId) ? { ...u, status } : u)))}
              onPrice={(priceINR) => edit(units.map((u) => (chosen.has(u.unitId) ? { ...u, priceINR } : u)))}
              onPercent={(percent) => edit(changePrices(units, chosen, percent))}
              onClear={() => setChosen(new Set())}
            />
          ) : range ? (
            <RangeForm
              initial={range}
              floors={floors}
              plans={saved.homes}
              ready={ready}
              north={north}
              onCancel={() => setRange(null)}
              onApply={(group) => {
                const next = assignPlans(units, saved.homes, group);
                const hit = committedChanges(units, next).length;
                if (hit && !window.confirm(`This removes or changes ${homes(hit)} already sold or on hold. Continue?`)) return;
                edit(next);
                setRange(null);
              }}
            />
          ) : (
            <>
              <h2 className="text-base text-ivory">Floor plans</h2>
              <p className="mt-1">Choose which homes go on which floors.</p>
              <ul className="mt-4 divide-y divide-line border-y border-line">
                {groups.map((g) => (
                  <li key={g.from} className="flex items-center justify-between gap-3 py-3">
                    <div>
                      <p className="text-ivory">{floorRange(g)}</p>
                      <p className="mt-0.5">
                        {[...Map.groupBy(g.slots, (s) => plans.get(s.templateId)?.bhkLabel ?? "Unknown plan")]
                          .map(([label, list]) => `${list.length} × ${label}`)
                          .join(", ") || "No homes"}
                      </p>
                    </div>
                    <button type="button" aria-label={`Change ${floorRange(g)}`} onClick={() => setRange(g)} className={small}>
                      Change
                    </button>
                  </li>
                ))}
              </ul>
              {overhang && <p role="status" className="mt-4 text-gold">{overhang}</p>}
              <h2 className="mt-8 text-base text-ivory">Prices and status</h2>
              <p className="mt-1">Select homes in the grid to change them. Select a floor or a column to pick them together.</p>
            </>
          )}
        </div>
        <form onSubmit={submit}>
          <SaveBar
            message={message}
            dirty={dirty}
            pending={pending}
            onDiscard={() => {
              edit(sortUnits(saved.units));
              setRange(null);
            }}
          />
        </form>
      </div>

      <Grid
        units={units}
        floors={floors}
        chosen={chosen}
        label={(u) => plans.get(u.templateId)?.bhkLabel ?? ""}
        onToggle={toggle}
      />

      <section aria-label="Live preview" className="relative w-[32%] shrink-0 border-l border-line max-xl:hidden">
        <TowerStage project={preview} preview />
      </section>
    </div>
  );
}

function Grid({ units, floors, chosen, label, onToggle }: {
  units: UnitInstance[];
  floors: number;
  chosen: ReadonlySet<string>;
  label: (u: UnitInstance) => string;
  onToggle: (ids: string[]) => void;
}) {
  const columns = [...new Set(units.map(suffixOf))].sort((a, b) => a.localeCompare(b, "en", { numeric: true }));
  const byFloor = Map.groupBy(units, (u) => u.floor);
  const head = "rounded-lg px-2 py-1.5 text-stone transition-colors hover:bg-ivory/8 hover:text-ivory";
  return (
    <section aria-label="Homes" className="flex min-w-0 flex-1 flex-col text-sm max-md:flex-none">
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 px-6 pt-6 pb-4">
        <ul className="flex flex-wrap gap-x-5 gap-y-1">
          {STATUSES.map((s) => (
            <li key={s} className="flex items-center gap-2 text-stone">
              <span aria-hidden className={`size-2 rounded-full ${DOT[s]}`} />
              {STATUS[s].label}
              <span className="text-ivory tabular-nums">{units.filter((u) => u.status === s).length}</span>
            </li>
          ))}
        </ul>
        <button type="button" onClick={() => onToggle(units.map((u) => u.unitId))} className="text-stone transition-colors hover:text-ivory">
          {chosen.size === units.length && units.length > 0 ? "Clear selection" : "Select all"}
        </button>
      </div>
      <div className="min-h-0 flex-1 overflow-auto px-6 pb-6">
        <table className="w-full border-separate border-spacing-1">
          <thead className="sticky top-0 z-10 bg-ink">
            <tr>
              <th scope="col" className="w-16 text-left font-normal text-stone">Floor</th>
              {columns.map((c) => (
                <th key={c} scope="col" className="font-normal">
                  <button
                    type="button"
                    aria-label={`Select every home numbered ${c}`}
                    onClick={() => onToggle(units.filter((u) => suffixOf(u) === c).map((u) => u.unitId))}
                    className={`${head} w-full`}
                  >
                    {c}
                  </button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {Array.from({ length: floors }, (_, i) => floors - i).map((floor) => {
              const row = byFloor.get(floor) ?? [];
              return (
                <tr key={floor}>
                  <th scope="row" className="font-normal">
                    <button
                      type="button"
                      disabled={row.length === 0}
                      aria-label={`Select floor ${floor}`}
                      onClick={() => onToggle(row.map((u) => u.unitId))}
                      className={`${head} w-full text-left tabular-nums`}
                    >
                      {floor}
                    </button>
                  </th>
                  {columns.map((c) => {
                    const u = row.find((r) => suffixOf(r) === c);
                    if (!u) return <td key={c} />;
                    return (
                      <td key={c} className="p-0">
                        <button
                          type="button"
                          aria-pressed={chosen.has(u.unitId)}
                          onClick={() => onToggle([u.unitId])}
                          className="block w-full min-w-26 rounded-lg border border-line px-3 py-2 text-left transition-colors hover:border-gold/60 aria-pressed:border-gold aria-pressed:bg-gold/15"
                        >
                          <span className="flex items-center justify-between gap-2 text-ivory tabular-nums">
                            {u.unitId}
                            <span aria-hidden className={`size-2 rounded-full ${DOT[u.status]}`} />
                            <span className="sr-only">{STATUS[u.status].label}</span>
                          </span>
                          <span className="mt-0.5 block whitespace-nowrap text-xs text-stone tabular-nums">
                            {label(u)}, {formatPrice(u.priceINR)}
                          </span>
                        </button>
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function Selection({ picked, describe, onStatus, onPrice, onPercent, onClear }: {
  picked: UnitInstance[];
  describe: (u: UnitInstance) => string;
  onStatus: (status: UnitStatus) => void;
  onPrice: (price: number) => void;
  onPercent: (percent: number) => void;
  onClear: () => void;
}) {
  const one = picked.length === 1 ? picked[0] : null;
  const committed = picked.filter((u) => u.status !== "AVAILABLE").length;
  const prices = picked.map((u) => u.priceINR);
  const [low, high] = [Math.min(...prices), Math.max(...prices)];
  const [price, setPrice] = useState(low === high ? String(low) : "");
  const [percent, setPercent] = useState("");
  const rupees = Number(price);
  const priceOk = Number.isInteger(rupees) && rupees >= 1 && rupees <= MAX_PRICE;
  const change = Number(percent);
  const percentOk = percent.trim() !== "" && change !== 0 && change >= -90 && change <= 500;

  return (
    <>
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="font-display text-2xl text-ivory">{one ? `Home ${one.unitId}` : homes(picked.length)}</h2>
          <p className="mt-1">
            {one ? describe(one) : low === high ? `All ${formatPrice(low)}` : `${formatPrice(low)} to ${formatPrice(high)}`}
          </p>
        </div>
        <button type="button" onClick={onClear} className="py-1 transition-colors hover:text-ivory">Clear</button>
      </div>

      {!one && committed > 0 && (
        <p role="status" className="mt-3 text-gold">Includes {homes(committed)} sold or on hold.</p>
      )}

      <h3 className="mt-6">Status</h3>
      <div className="mt-2 grid grid-cols-3 gap-1 rounded-xl border border-line p-1">
        {STATUSES.map((s) => (
          <button
            key={s}
            type="button"
            aria-pressed={picked.every((u) => u.status === s)}
            onClick={() => onStatus(s)}
            className="flex items-center justify-center gap-2 rounded-lg py-2 transition-colors hover:text-ivory aria-pressed:bg-ivory/12 aria-pressed:text-ivory"
          >
            <span aria-hidden className={`size-2 rounded-full ${DOT[s]}`} />
            {STATUS[s].label}
          </button>
        ))}
      </div>

      <form
        className="mt-6"
        onSubmit={(e) => {
          e.preventDefault();
          if (priceOk) onPrice(rupees);
        }}
      >
        <label>
          Price in rupees
          <input
            type="number"
            min={1}
            max={MAX_PRICE}
            step={1}
            value={price}
            placeholder="Different prices"
            onChange={(e) => setPrice(e.target.value)}
            className="field"
          />
        </label>
        <div className="mt-2 flex items-center justify-between gap-3">
          <span>{price && (priceOk ? formatPrice(rupees) : "Enter a price up to ₹200 Cr")}</span>
          <button type="submit" disabled={!priceOk || (low === high && rupees === low)} className={small}>Set price</button>
        </div>
      </form>

      <form
        className="mt-6"
        onSubmit={(e) => {
          e.preventDefault();
          if (!percentOk) return;
          onPercent(change);
          setPercent("");
          if (one) setPrice("");
        }}
      >
        <label>
          Raise or lower by (%)
          <input
            type="number"
            min={-90}
            max={500}
            step="any"
            value={percent}
            placeholder="5, or -5 to lower"
            onChange={(e) => setPercent(e.target.value)}
            className="field"
          />
        </label>
        <div className="mt-2 flex justify-end">
          <button type="submit" disabled={!percentOk} className={small}>Change by percent</button>
        </div>
      </form>
    </>
  );
}

function RangeForm({ initial, floors, plans, ready, north, onApply, onCancel }: {
  initial: FloorGroup;
  floors: number;
  plans: TowerProject["homes"];
  /** Ids of the plans complete enough to give to homes. */
  ready: Set<string>;
  north: number;
  onApply: (group: FloorGroup) => void;
  onCancel: () => void;
}) {
  const [from, setFrom] = useState(String(initial.from));
  const [to, setTo] = useState(String(initial.to));
  const [slots, setSlots] = useState<Slot[]>(initial.slots);
  const group = { from: Number(from), to: Number(to), slots };
  const ok = [group.from, group.to].every((n) => Number.isInteger(n) && n >= 1 && n <= floors) && group.from <= group.to;
  const change = (suffix: string, values: Partial<Slot>) =>
    setSlots(slots.map((s) => (s.suffix === suffix ? { ...s, ...values } : s)));

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (ok) onApply(group);
      }}
    >
      <h2 className="font-display text-2xl text-ivory">Homes on these floors</h2>
      <div className="mt-4 grid grid-cols-2 gap-3">
        <label>
          From floor
          <input type="number" required min={1} max={floors} value={from} onChange={(e) => setFrom(e.target.value)} className="field" />
        </label>
        <label>
          To floor
          <input type="number" required min={1} max={floors} value={to} onChange={(e) => setTo(e.target.value)} className="field" />
        </label>
      </div>
      <ul className="mt-5 flex flex-col gap-3">
        {slots.map((s) => (
          <li key={s.suffix} className="flex items-center gap-2">
            <span className="w-6 shrink-0 text-ivory tabular-nums">{s.suffix}</span>
            <select
              aria-label={`Floor plan for ${s.suffix}`}
              value={s.templateId}
              onChange={(e) => change(s.suffix, { templateId: e.target.value })}
              className="field mt-0! min-w-0 flex-1 text-sm!"
            >
              {plans.map((p) => (
                <option key={p.id} value={p.id} disabled={!ready.has(p.id)}>
                  {p.bhkLabel}, {p.name}{!ready.has(p.id) && " (unfinished)"}
                </option>
              ))}
            </select>
            <select
              aria-label={`Side for ${s.suffix}`}
              value={s.facing}
              onChange={(e) => change(s.suffix, { facing: e.target.value as Facing })}
              className="field mt-0! w-28! shrink-0 text-sm!"
            >
              {FACINGS.map((f) => <option key={f} value={f}>{compassFacing(f, north)}</option>)}
            </select>
            <button
              type="button"
              aria-label={`Remove ${s.suffix}`}
              onClick={() => setSlots(slots.filter((o) => o !== s))}
              className="-mr-2 rounded-lg p-2 transition-colors hover:bg-ivory/10 hover:text-ivory"
            >
              <X size={16} strokeWidth={1.5} aria-hidden />
            </button>
          </li>
        ))}
      </ul>
      {slots.length === 0 && <p>No homes. These floors will look like the ones below them.</p>}
      <button
        type="button"
        disabled={slots.length >= MAX_HOMES_PER_FLOOR || ready.size === 0}
        onClick={() => {
          const count = (f: Facing) => slots.filter((s) => s.facing === f).length;
          const facing = FACINGS.reduce((best, f) => (count(f) < count(best) ? f : best));
          const suffix = nextSuffix(slots);
          setSlots([...slots, { suffix, templateId: plans.find((p) => ready.has(p.id))!.id, facing }].sort((a, b) => a.suffix.localeCompare(b.suffix, "en", { numeric: true })));
        }}
        className={`${small} mt-4 inline-flex items-center gap-2`}
      >
        <Plus size={16} strokeWidth={1.5} aria-hidden />
        Add home
      </button>
      <p className="mt-5 text-xs">
        Homes that change plan get the price of the nearest home like them, so check their prices afterwards.
      </p>
      <div className="mt-4 flex justify-end gap-2">
        <button type="button" onClick={onCancel} className={small}>Cancel</button>
        <button type="submit" disabled={!ok} className="champagne px-5 py-2">
          {ok ? `Apply to ${floorRange(group).toLowerCase()}` : `Choose floors 1 to ${floors}`}
        </button>
      </div>
    </form>
  );
}
