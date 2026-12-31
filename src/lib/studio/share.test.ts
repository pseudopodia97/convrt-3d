import { expect, it } from "vitest";
import { embedCode, isLocal } from "./share";

it("writes embed code that a project's name can't break out of", () => {
  const code = embedCode("https://homes.example", "sky", 'Sky "One" <script>');
  expect(code).toContain('src="https://homes.example/embed/sky"');
  expect(code).toContain('title="Sky &quot;One&quot; &lt;script&gt; in 3D"');
});

it("knows which addresses others can't open", () => {
  for (const o of ["http://localhost:3000", "http://192.168.1.4:3000", "http://127.0.0.1", "http://172.20.0.2"]) expect(isLocal(o)).toBe(true);
  for (const o of ["https://homes.example", "https://172.example.com", "http://11.0.0.1"]) expect(isLocal(o)).toBe(false);
});
