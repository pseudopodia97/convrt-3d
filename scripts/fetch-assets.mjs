// Downloads the pinned CC0 assets from Poly Haven into public/assets.
// Files whose MD5 already matches are skipped, so this is safe to re-run.
import { createHash } from "node:crypto";
import { copyFile, mkdir, readFile, readdir, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = path.join(ROOT, "public/assets");
const HEADERS = { "User-Agent": "asset-fetcher/1.0" };
const BUDGET_MB = 60;

const HDRIS = { wide_street_01: "2k", belfast_sunset_puresky: "2k", shanghai_bund: "2k" };
const TEXTURES = {
  marble_01: "2k",
  herringbone_parquet: "2k",
  concrete_wall_001: "2k",
  painted_plaster_wall: "1k",
  rough_linen: "1k",
  wood_floor_deck: "1k",
};
const MODELS = [
  "sofa_02",
  "sofa_03",
  "modern_arm_chair_01",
  "dining_chair_02",
  "modern_coffee_table_01",
  "potted_plant_01",
];

const md5 = (buf) => createHash("md5").update(buf).digest("hex");

async function files(id) {
  const res = await fetch(`https://api.polyhaven.com/files/${id}`, { headers: HEADERS });
  if (!res.ok) throw new Error(`${id}: file list returned ${res.status}`);
  return res.json();
}

async function download({ url, md5: expected }, dest) {
  const existing = await readFile(dest).catch(() => null);
  if (existing && md5(existing) === expected) return "kept";
  const res = await fetch(url, { headers: HEADERS });
  if (!res.ok) throw new Error(`${url} returned ${res.status}`);
  const buf = Buffer.from(await res.arrayBuffer());
  if (md5(buf) !== expected) throw new Error(`${url}: checksum mismatch`);
  await mkdir(path.dirname(dest), { recursive: true });
  await writeFile(dest, buf);
  return "saved";
}

async function sizeOf(dir) {
  let total = 0;
  for (const entry of await readdir(dir, { withFileTypes: true, recursive: true })) {
    if (entry.isFile()) total += (await stat(path.join(entry.parentPath, entry.name))).size;
  }
  return total;
}

const jobs = [
  ...Object.entries(HDRIS).map(async ([id, res]) =>
    download((await files(id)).hdri[res].hdr, path.join(OUT, "hdri", `${id}.hdr`)),
  ),
  ...Object.entries(TEXTURES).map(async ([id, res]) => {
    const f = await files(id);
    const maps = { diff: f.Diffuse, nor: f.nor_gl, arm: f.arm };
    return Promise.all(
      Object.entries(maps).map(([name, map]) =>
        download(map[res].jpg, path.join(OUT, "textures", id, `${name}.jpg`)),
      ),
    );
  }),
  ...MODELS.map(async (id) => {
    const { gltf } = (await files(id)).gltf["1k"];
    const dir = path.join(OUT, "models", id);
    return Promise.all([
      download(gltf, path.join(dir, `${id}.gltf`)),
      ...Object.entries(gltf.include).map(([rel, file]) => download(file, path.join(dir, rel))),
    ]);
  }),
];

const results = (await Promise.all(jobs)).flat(2);

// Self-hosted Draco decoder for customer-supplied .glb files.
const draco = path.join(ROOT, "node_modules/three/examples/jsm/libs/draco/gltf");
await mkdir(path.join(OUT, "draco"), { recursive: true });
for (const name of await readdir(draco)) {
  await copyFile(path.join(draco, name), path.join(OUT, "draco", name));
}

const link = (id) => `- [${id}](https://polyhaven.com/a/${id})`;
await writeFile(
  path.join(OUT, "CREDITS.md"),
  `# Asset credits

All HDRIs, textures and models are from [Poly Haven](https://polyhaven.com), released under
[CC0](https://polyhaven.com/license). The Draco decoder is from three.js / Google (Apache-2.0).

## HDRIs
${Object.keys(HDRIS).map(link).join("\n")}

## Textures
${Object.keys(TEXTURES).map(link).join("\n")}

## Models
${MODELS.map(link).join("\n")}
`,
);

const mb = (await sizeOf(OUT)) / 1e6;
console.log(
  `${results.filter((r) => r === "saved").length} saved, ${results.filter((r) => r === "kept").length} unchanged, ${mb.toFixed(1)} MB total`,
);
if (mb > BUDGET_MB) throw new Error(`Assets exceed the ${BUDGET_MB} MB budget`);
