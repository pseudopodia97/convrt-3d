import { expect, test } from "vitest";
import { modelUrl } from "./project";

test("model links must be https or on this site", () => {
  for (const url of ["/models/tower.glb", "https://cdn.example.com/a.glb"]) {
    expect(modelUrl.safeParse(url).success).toBe(true);
  }
  for (const url of ["http://a.com/a.glb", "//a.com/a.glb", "/\\a.com/a.glb", "javascript:alert(1)", "data:,x", "a.glb", ""]) {
    expect(modelUrl.safeParse(url).success).toBe(false);
  }
});
