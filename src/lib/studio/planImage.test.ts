import { expect, it } from "vitest";
import { imageType } from "./planImage";

const bytes = (s: string) => Uint8Array.from(s, (c) => c.charCodeAt(0));

it("tells images apart by their contents, and refuses the rest", () => {
  expect(imageType(bytes("\x89PNG\r\n\x1a\n...."))).toBe("image/png");
  expect(imageType(bytes("\xff\xd8\xff\xe0"))).toBe("image/jpeg");
  expect(imageType(bytes("RIFF0000WEBPVP8 "))).toBe("image/webp");
  for (const s of ["", "<svg onload=alert(1)>", "%PDF-1.7", "RIFF0000WAVE"]) expect(imageType(bytes(s))).toBeNull();
});
