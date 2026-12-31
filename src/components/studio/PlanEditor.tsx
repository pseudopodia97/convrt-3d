"use client";

import { AppWindow, BrickWall, DoorOpen, MousePointer2, Redo2, SquareDashed, Undo2 } from "lucide-react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore, useTransition, type FormEvent } from "react";
import { savePlan } from "@/app/studio/actions";
import { LightingControls } from "@/components/hud/LightingControls";
import { HomePreview } from "@/components/three/home/HomePreview";
import { autoFurnish } from "@/lib/studio/autoFurnish";
import { advice, areaSqFt, PARAPET, planSchema, ROOM_HEIGHT, roomHeight, toTemplate, unfinished, unfinishedLevel, type PlanDraft } from "@/lib/studio/plan";
import { GRID, nudge, remove } from "@/lib/studio/planGeometry";
import { openImage, storedSize, uploadImage } from "@/lib/studio/uploadImage";
import { useStudioStore, type Tool } from "@/store/useStudioStore";
import type { FacadeStyle, ProjectLocation, RoomType, Vec2, VillaLevel } from "@/types/project";
import { EditorHeader, SaveBar, type SaveMessage } from "./EditorChrome";
import { button, NumberField, PlanInspector, ROOM_TYPES, rotateItem, Section, TYPE_NAME } from "./PlanInspector";

const FloorPlanCanvas2D = dynamic(() => import("./FloorPlanCanvas2D"), { ssr: false });

const TOOLS: { id: Tool; label: string; Icon: typeof Undo2; key: string }[] = [
  { id: "select", label: "Select", Icon: MousePointer2, key: "v" },
  { id: "wall", label: "Wall", Icon: BrickWall, key: "w" },
  { id: "door", label: "Door", Icon: DoorOpen, key: "d" },
  { id: "window", label: "Window", Icon: AppWindow, key: "n" },
  { id: "room", label: "Room", Icon: SquareDashed, key: "r" },
];
const HINT: Record<Tool, string> = {
  select: "Click something to change it. Drag empty floor to move round the plan.",
  wall: "Click where a wall starts, then each corner. Press Enter or Esc to finish. Hold Shift for straight lines.",
  door: "Click a wall to add a door. Balcony doors become sliding glass.",
  window: "Click a wall to add a window.",
  room: "Click round the corners of a room, then click the first one again.",
  scale: "Click both ends of something on the image whose length you know.",
  image: "Drag the image until it lines up with the drawing.",
};
/** Assumed width of a new image until its scale is set, in meters. */
const FIRST_WIDTH = 14;

const canonical = (p: PlanDraft) => JSON.stringify(planSchema.safeParse(p).data ?? p);

async function upload(file: File) {
  const image = await openImage(file);
  const size = storedSize(image);
  return { url: await uploadImage(image, size), width: size.width };
}

const WIDE = "(min-width: 1280px)";
const subscribeWide = (done: () => void) => {
  const query = window.matchMedia(WIDE);
  query.addEventListener("change", done);
  return () => query.removeEventListener("change", done);
};
/** Whether there is room for the drawing and the 3D view side by side. */
const useWide = () => useSyncExternalStore(subscribeWide, () => window.matchMedia(WIDE).matches, () => true);

interface PlanEditorProps {
  projectId: string;
  planId: string;
  /** The plan as stored. */
  stored: PlanDraft;
  /** Number of homes that use this plan. */
  homes: number;
  /** The villa's levels, if the plan belongs to a villa. */
  levels?: VillaLevel[];
  facade: FacadeStyle;
  location: ProjectLocation;
}

export function PlanEditor(props: PlanEditorProps) {
  const { planId, stored } = props;
  const openId = useStudioStore((s) => s.id);
  useEffect(() => {
    const { id, saved, open } = useStudioStore.getState();
    // After a save the same plan comes back from the server. Opening it again would lose the undo steps.
    if (id !== planId || canonical(saved) !== canonical(stored)) open(planId, stored);
  }, [planId, stored]);
  // Next.js hides this page on leaving it, so the next visit has to start from the stored plan.
  useEffect(() => () => useStudioStore.getState().close(), []);
  if (openId !== planId) return <p role="status" className="p-6 text-stone">Opening the plan…</p>;
  return <Editor {...props} />;
}

function Editor({ projectId, planId, homes, levels, facade, location }: PlanEditorProps) {
  const plan = useStudioStore((s) => s.plan);
  const saved = useStudioStore((s) => s.saved);
  const tool = useStudioStore((s) => s.tool);
  const selection = useStudioStore((s) => s.selection);
  const canUndo = useStudioStore((s) => s.past.length > 0);
  const canRedo = useStudioStore((s) => s.future.length > 0);
  const { edit, undo, redo, setTool, select, markSaved, discard } = useStudioStore.getState();
  const dirty = plan !== saved;

  const [message, setMessage] = useState<SaveMessage>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const [uploading, setUploading] = useState(false);
  const [roomType, setRoomType] = useState<RoomType>("LIVING");
  const [thickness, setThickness] = useState(0.2);
  const [opacity, setOpacity] = useState(0.5);
  const [measured, setMeasured] = useState<number | null>(null);
  const [pane, setPane] = useState<"plan" | "3d">("plan");
  const wide = useWide();
  const picker = useRef<HTMLInputElement>(null);

  const [seen, setSeen] = useState({ plan, tool });
  if (seen.plan !== plan || seen.tool !== tool) {
    setSeen({ plan, tool });
    setProblem(null);
    if (seen.plan !== plan && plan !== saved) setMessage(null);
    if (seen.tool !== tool) setMeasured(null);
  }

  // The 3D view follows once the drawing rests, because rebuilding a home takes a moment.
  const [settled, setSettled] = useState(plan);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(plan), 350);
    return () => clearTimeout(timer);
  }, [plan]);
  const { walls, openings, rooms, furniture } = settled;
  const preview = useMemo(
    () => toTemplate(planId, { name: "", bhkLabel: "", scalePixelsPerMeter: 1, walls, openings, rooms, furniture }),
    [planId, walls, openings, rooms, furniture],
  );
  const missing = (levels ? unfinishedLevel : unfinished)(preview);
  const notes = useMemo(() => advice(preview), [preview]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).closest?.("input, select, textarea, dialog")) return;
      const s = useStudioStore.getState();
      if (e.metaKey || e.ctrlKey) {
        if (e.key.toLowerCase() !== "z" && e.key.toLowerCase() !== "y") return;
        e.preventDefault();
        if (e.shiftKey || e.key.toLowerCase() === "y") s.redo();
        else s.undo();
        return;
      }
      if (e.altKey) return;
      if (s.selection && (e.key === "Delete" || e.key === "Backspace")) {
        e.preventDefault();
        return s.edit(remove(s.plan, s.selection));
      }
      const arrow = ({ ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] } as Record<string, Vec2>)[e.key];
      if (s.selection && arrow && s.selection.kind !== "room") {
        e.preventDefault();
        const by = GRID * (e.shiftKey ? 10 : 1);
        return s.edit(nudge(s.plan, s.selection, [arrow[0] * by, arrow[1] * by]), `arrows ${s.selection.id}`);
      }
      if (e.key.toLowerCase() === "r" && s.selection?.kind === "item") return rotateItem(s.selection.id);
      const chosen = TOOLS.find((t) => t.key === e.key.toLowerCase());
      if (chosen) s.setTool(chosen.id);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const pickImage = async (file: File | undefined) => {
    if (!file) return;
    setUploading(true);
    setProblem(null);
    try {
      const { url, width } = await upload(file);
      const { plan: now } = useStudioStore.getState();
      const xs = now.walls.flatMap((w) => [w.start[0], w.end[0]]);
      edit({ sourceImageUrl: url, scalePixelsPerMeter: width / (xs.length ? Math.max(3, Math.max(...xs) - Math.min(...xs)) : FIRST_WIDTH) });
      setTool("scale");
    } catch (error) {
      setProblem((error as Error).message);
    } finally {
      setUploading(false);
      if (picker.current) picker.current.value = "";
    }
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const parsed = planSchema.safeParse(plan);
    if (!parsed.success) return setMessage({ error: true, text: parsed.error.issues[0].message });
    start(async () => {
      const result = await savePlan(planId, parsed.data).catch(() => ({ error: "Not saved. Check that the server is running, then try again." }));
      if (!result) markSaved(plan);
      setMessage(result ? { error: true, text: result.error } : { error: false, text: "Saved" });
    });
  };

  const height = roomHeight(plan);
  return (
    <div className="flex h-full flex-col md:flex-row-reverse">
      <div className="flex h-[56dvh] shrink-0 md:h-full md:min-w-0 md:flex-1">
        {(wide || pane === "plan") && (
          <section aria-label="Drawing" className="relative min-w-0 flex-1">
            <FloorPlanCanvas2D
              roomType={roomType}
              thickness={thickness}
              height={height}
              imageOpacity={opacity}
              onMeasure={setMeasured}
              onProblem={setProblem}
            />
            <div className="pointer-events-none absolute top-3 right-3 left-3 flex flex-col items-center gap-2 text-sm">
              <div role="toolbar" aria-label="Drawing tools" className="pointer-events-auto flex max-w-full flex-wrap justify-center gap-1 rounded-2xl bg-ink/90 p-1.5 text-stone max-xl:mr-28">
                {TOOLS.map(({ id, label, Icon, key }) => (
                  <button
                    key={id}
                    type="button"
                    aria-pressed={tool === id}
                    title={`${label} (${key.toUpperCase()})`}
                    onClick={() => setTool(id)}
                    className="flex items-center gap-2 rounded-xl px-3 py-2 transition-colors hover:text-ivory aria-pressed:bg-ivory/14 aria-pressed:text-ivory"
                  >
                    <Icon size={16} strokeWidth={1.5} aria-hidden />
                    <span className="max-lg:sr-only">{label}</span>
                  </button>
                ))}
                <span aria-hidden className="mx-1 w-px bg-line" />
                {([["Undo", Undo2, undo, canUndo], ["Redo", Redo2, redo, canRedo]] as const).map(([label, Icon, act, can]) => (
                  <button key={label} type="button" aria-label={label} title={label} disabled={!can} onClick={act} className="rounded-xl px-2.5 py-2 transition-colors enabled:hover:text-ivory disabled:opacity-40">
                    <Icon size={16} strokeWidth={1.5} aria-hidden />
                  </button>
                ))}
              </div>
              {tool === "wall" && (
                <div role="group" aria-label="Wall thickness" className="pointer-events-auto flex gap-1 rounded-xl bg-ink/90 p-1 text-stone">
                  {([["Outer, 20 cm", 0.2], ["Inner, 12 cm", 0.12]] as const).map(([label, t]) => (
                    <button key={t} type="button" aria-pressed={thickness === t} onClick={() => setThickness(t)} className="rounded-lg px-3 py-1.5 transition-colors hover:text-ivory aria-pressed:bg-ivory/14 aria-pressed:text-ivory">
                      {label}
                    </button>
                  ))}
                </div>
              )}
              {tool === "room" && (
                <select aria-label="Type of room" value={roomType} onChange={(e) => setRoomType(e.target.value as RoomType)} className="field pointer-events-auto mt-0! w-auto! bg-ink/90! text-sm!">
                  {ROOM_TYPES.map((t) => <option key={t} value={t}>{TYPE_NAME[t]}</option>)}
                </select>
              )}
              <p role={problem ? "alert" : undefined} className={`max-w-md rounded-lg px-3 py-1.5 text-center text-xs ${problem ? "bg-[#8c3528] text-ivory" : "bg-[#f1ece2]/90 text-[#5d554a]"}`}>
                {problem ?? HINT[tool]}
              </p>
            </div>
          </section>
        )}
        {(wide || pane === "3d") && (
          <section aria-label="Live 3D view" className="relative min-w-0 border-line max-xl:flex-1 xl:w-[40%] xl:border-l">
            {missing ? (
              <div className="grid h-full place-items-center p-8 text-center text-stone">
                <p className="max-w-60">The 3D view appears here as you draw. {missing}.</p>
              </div>
            ) : (
              <HomePreview plan={preview} facade={facade} />
            )}
            <div className="absolute right-3 bottom-3 left-3 flex justify-end">
              {!missing && <LightingControls site={location} />}
            </div>
          </section>
        )}
        {!wide && (
          <div role="group" aria-label="View" className="fixed top-3 right-3 z-10 flex gap-1 rounded-xl bg-ink/90 p-1 text-sm text-stone">
            {([["plan", "Plan"], ["3d", "3D"]] as const).map(([id, label]) => (
              <button key={id} type="button" aria-pressed={pane === id} onClick={() => setPane(id)} className="rounded-lg px-3 py-1.5 aria-pressed:bg-ivory/14 aria-pressed:text-ivory">
                {label}
              </button>
            ))}
          </div>
        )}
      </div>

      <form noValidate onSubmit={submit} className="flex min-h-0 flex-1 flex-col border-line text-sm text-stone max-md:border-t md:w-96 md:flex-none md:border-r">
        <EditorHeader projectId={projectId} villa={levels !== undefined} tab="plans" dirty={dirty} />
        {!!levels?.length && (
          <nav aria-label="Levels" className="flex gap-1 overflow-x-auto px-6 pt-4 text-sm whitespace-nowrap">
            {levels.map((l) => (
              <Link
                key={l.levelIndex}
                href={`/studio/${projectId}/plans/${l.templateId}`}
                aria-current={l.templateId === planId ? "page" : undefined}
                onNavigate={(e) => {
                  if (dirty && !window.confirm("Leave without saving your changes?")) e.preventDefault();
                }}
                className="rounded-lg px-3 py-1.5 text-stone transition-colors hover:text-ivory aria-[current]:bg-ivory/12 aria-[current]:text-ivory"
              >
                {l.name}
              </Link>
            ))}
          </nav>
        )}
        <div className="flex min-h-0 flex-1 flex-col gap-6 overflow-y-auto p-6">
          <h1 className="sr-only">Edit floor plan</h1>
          {tool === "scale" && plan.sourceImageUrl && (
            <ScaleForm
              key={measured}
              measured={measured}
              onCancel={() => setTool("select")}
              onSet={(meters) => {
                edit({ scalePixelsPerMeter: Math.round(((plan.scalePixelsPerMeter * measured!) / meters) * 100) / 100 });
                setTool(plan.walls.length ? "image" : "wall");
              }}
            />
          )}
          <PlanInspector onProblem={setProblem} />
          <div className="flex flex-col gap-4 border-t border-line pt-6 first-of-type:border-0 first-of-type:pt-0">
            <label>
              Plan name
              <input value={plan.name} maxLength={60} onChange={(e) => edit({ name: e.target.value }, "name")} className="field" />
            </label>
            <div className="grid grid-cols-2 gap-3">
              <label>
                Size
                <input value={plan.bhkLabel} maxLength={20} placeholder="3 BHK" onChange={(e) => edit({ bhkLabel: e.target.value }, "size")} className="field" />
              </label>
              <NumberField
                label="Room height (m)"
                value={height}
                min={levels && plan.rooms.every((r) => r.roomType === "BALCONY") ? PARAPET : ROOM_HEIGHT.min}
                max={ROOM_HEIGHT.max}
                step={0.1}
                onChange={(h) => edit({ walls: plan.walls.map((w) => ({ ...w, height: h })) }, "height")}
              />
            </div>
            <p className="tabular-nums">
              {areaSqFt(plan.rooms).toLocaleString("en-IN")} sq ft, {levels ? (homes === 0 ? "not used as a level yet" : "used in the villa") : homes === 0 ? "not used by any home yet" : `used by ${homes} ${homes === 1 ? "home" : "homes"}`}
            </p>
            {!missing && homes === 0 && (
              <Link
                href={`/studio/${projectId}/inventory${levels ? "" : `?build=${planId}`}`}
                onNavigate={(e) => {
                  if (dirty && !window.confirm("Leave without saving your changes?")) e.preventDefault();
                }}
                className="champagne self-start px-5 py-2.5"
              >
                {levels ? "Use as a level" : "Use in tower"}
              </Link>
            )}
          </div>

          <Section title="Image to trace">
            <input ref={picker} type="file" accept="image/png,image/jpeg,image/webp" aria-label="Floor plan image" className="sr-only" tabIndex={-1} onChange={(e) => void pickImage(e.target.files?.[0])} />
            {plan.sourceImageUrl && (
              <label>
                <span className="flex justify-between">Strength <span className="text-ivory tabular-nums">{Math.round(opacity * 100)}%</span></span>
                <input type="range" min={0} max={1} step={0.05} value={opacity} onChange={(e) => setOpacity(Number(e.target.value))} className="mt-2 block h-5 w-full accent-gold" />
              </label>
            )}
            <div className="flex flex-wrap gap-2">
              <button type="button" disabled={uploading} onClick={() => picker.current?.click()} className={button}>
                {uploading ? "Uploading…" : plan.sourceImageUrl ? "Replace" : "Upload an image"}
              </button>
              {plan.sourceImageUrl && (
                <>
                  <button type="button" aria-pressed={tool === "scale"} onClick={() => setTool("scale")} className={button}>Set scale</button>
                  <button type="button" aria-pressed={tool === "image"} onClick={() => setTool("image")} className={button}>Move</button>
                  <button type="button" onClick={() => edit({ sourceImageUrl: undefined })} className={button}>Remove</button>
                </>
              )}
            </div>
            {!plan.sourceImageUrl && <p className="text-xs">Only you see it. Visitors never do.</p>}
          </Section>

          <Section title="Furniture">
            <div className="flex flex-wrap gap-2">
              <button type="button" disabled={!plan.rooms.length} onClick={() => edit({ furniture: autoFurnish(plan) })} className={button}>Auto-furnish</button>
              <button type="button" disabled={!plan.furniture.length} onClick={() => edit({ furniture: [] })} className={button}>Clear</button>
            </div>
            <p className="text-xs">Auto-furnish replaces all the furniture in the plan. You can undo it.</p>
          </Section>

          {plan.rooms.length > 0 && (
            <Section title="Rooms">
              <ul className="flex flex-wrap gap-2">
                {plan.rooms.map((r) => (
                  <li key={r.id}>
                    <button
                      type="button"
                      aria-pressed={selection?.id === r.id}
                      onClick={() => {
                        setTool("select");
                        select({ kind: "room", id: r.id });
                      }}
                      className={`${button} aria-pressed:border-gold`}
                    >
                      {r.name || "Unnamed"}
                    </button>
                  </li>
                ))}
              </ul>
            </Section>
          )}

          {(missing || notes.length > 0) && (
            <Section title={missing ? "Before it can be used" : "Worth checking"}>
              <ul className="flex list-disc flex-col gap-2 pl-4">
                {(missing ? [`${missing}.`] : notes).map((n) => <li key={n}>{n}</li>)}
              </ul>
            </Section>
          )}
        </div>
        <SaveBar message={message} dirty={dirty} pending={pending} onDiscard={() => {
          discard();
          setMessage(null);
        }} />
      </form>
    </div>
  );
}

/** Asks for the real length of the line drawn on the image. */
function ScaleForm({ measured, onSet, onCancel }: { measured: number | null; onSet: (meters: number) => void; onCancel: () => void }) {
  const [text, setText] = useState("");
  const meters = Number(text);
  const ok = measured !== null && meters >= 0.3 && meters <= 100;
  return (
    <section className="flex flex-col gap-4">
      <h2 className="text-base text-ivory">Set the scale</h2>
      {measured === null ? (
        <p>Click both ends of something whose length you know, such as an outer wall. Longer is more accurate.</p>
      ) : (
        <label>
          Its real length (m)
          <input
            type="number"
            autoFocus
            min={0.3}
            max={100}
            step="any"
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key !== "Enter") return;
              e.preventDefault();
              if (ok) onSet(meters);
            }}
            className="field"
          />
          <span className="mt-1 block text-xs">One foot is 0.305 m.</span>
        </label>
      )}
      <div className="flex gap-2">
        {measured !== null && <button type="button" disabled={!ok} onClick={() => onSet(meters)} className={button}>Set scale</button>}
        <button type="button" onClick={onCancel} className={button}>Skip</button>
      </div>
    </section>
  );
}
