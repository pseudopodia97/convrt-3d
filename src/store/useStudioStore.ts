import { create } from "zustand";
import type { PlanDraft } from "@/lib/studio/plan";
import type { Selection } from "@/lib/studio/planGeometry";

export type Tool = "select" | "wall" | "door" | "window" | "room" | "scale" | "image";

/** Steps kept for undo. Each shares everything it didn't change with the one before. */
const STEPS = 200;

interface StudioState {
  /** The floor plan being edited, or null when no editor is open. */
  id: string | null;
  plan: PlanDraft;
  /** The plan as last saved. The same object as `plan` when nothing has changed. */
  saved: PlanDraft;
  past: PlanDraft[];
  future: PlanDraft[];
  /** Names the change in progress, so a whole drag or a typed word is undone in one step. */
  step: string | null;
  tool: Tool;
  selection: Selection | null;

  open: (id: string, plan: PlanDraft) => void;
  close: () => void;
  /** Changes the plan. Changes in a row with the same `step` count as one. */
  edit: (change: Partial<PlanDraft>, step?: string) => void;
  /** Ends a run of joined changes. */
  endStep: () => void;
  undo: () => void;
  redo: () => void;
  markSaved: (plan: PlanDraft) => void;
  /** Goes back to the saved plan, as a step that can be undone. */
  discard: () => void;
  setTool: (tool: Tool) => void;
  select: (selection: Selection | null) => void;
}

const EMPTY: PlanDraft = { name: "", bhkLabel: "", scalePixelsPerMeter: 60, walls: [], openings: [], rooms: [], furniture: [] };

/** Clears a selection whose wall, door or room an undo has taken away. */
const stillThere = (plan: PlanDraft, s: Selection | null) => {
  if (!s) return null;
  const list = { wall: plan.walls, opening: plan.openings, room: plan.rooms, item: plan.furniture }[s.kind];
  return list.some((x) => x.id === s.id) ? s : null;
};

export const useStudioStore = create<StudioState>()((set) => ({
  id: null,
  plan: EMPTY,
  saved: EMPTY,
  past: [],
  future: [],
  step: null,
  tool: "select",
  selection: null,

  open: (id, plan) => set({ id, plan, saved: plan, past: [], future: [], step: null, tool: "select", selection: null }),
  close: () => set({ id: null }),
  edit: (change, step) =>
    set((s) => {
      const plan = { ...s.plan, ...change };
      const joined = step !== undefined && step === s.step;
      return {
        plan,
        past: joined ? s.past : [...s.past, s.plan].slice(-STEPS),
        future: [],
        step: step ?? null,
        selection: stillThere(plan, s.selection),
      };
    }),
  endStep: () => set({ step: null }),
  undo: () =>
    set((s) => {
      const plan = s.past.at(-1);
      if (!plan) return s;
      return { plan, past: s.past.slice(0, -1), future: [s.plan, ...s.future], step: null, selection: stillThere(plan, s.selection) };
    }),
  redo: () =>
    set((s) => {
      const [plan, ...future] = s.future;
      if (!plan) return s;
      return { plan, past: [...s.past, s.plan], future, step: null, selection: stillThere(plan, s.selection) };
    }),
  discard: () =>
    set((s) => ({ plan: s.saved, past: [...s.past, s.plan], future: [], step: null, selection: stillThere(s.saved, s.selection) })),
  markSaved: (saved) => set({ saved, step: null }),
  setTool: (tool) => set({ tool, ...(tool !== "select" && { selection: null }) }),
  select: (selection) => set({ selection }),
}));
