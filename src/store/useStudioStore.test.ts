import { beforeEach, expect, it } from "vitest";
import { flagshipProject } from "@/lib/seed/flagshipProject";
import { toDraft } from "@/lib/studio/plan";
import { useStudioStore } from "./useStudioStore";

const s = () => useStudioStore.getState();
const plan = toDraft(flagshipProject.floorPlanTemplates[0]);
beforeEach(() => s().open("a", plan));

it("undoes and redoes, back to the saved plan itself", () => {
  s().edit({ name: "One" });
  s().edit({ name: "Two" });
  s().undo();
  expect(s().plan.name).toBe("One");
  s().redo();
  expect(s().plan.name).toBe("Two");
  s().undo();
  s().undo();
  s().undo();
  expect(s().plan).toBe(s().saved);
  s().edit({ name: "Three" });
  expect(s().future).toEqual([]);
});

it("joins one drag into a single step", () => {
  for (const name of ["a", "ab", "abc"]) s().edit({ name }, "typing");
  s().endStep();
  s().edit({ name: "abcd" }, "typing");
  expect(s().past.length).toBe(2);
  s().undo();
  expect(s().plan.name).toBe("abc");
});

it("drops the selection when its wall goes", () => {
  s().select({ kind: "wall", id: "n" });
  s().edit({ walls: plan.walls.filter((w) => w.id !== "n") });
  expect(s().selection).toBeNull();
});
