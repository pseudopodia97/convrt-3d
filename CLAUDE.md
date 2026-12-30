@AGENTS.md

# convrt-3d

3D real-estate visualization: a public viewer (`/p/[slug]`, `/embed/[slug]`) and a project studio (`/studio`). Both read the same `ProjectConfig` (`src/types/project.ts`).

## Commands

- `npm run dev`: applies migrations, seeds the demo project if missing, starts Next.js
- `npm run typecheck`, `npm run lint`, `npm test`, `npm run build`: all must pass before a milestone is done
- `npm run db:reseed`: resets the demo project and **deletes its leads**
- `npm run assets`: re-downloads the CC0 assets listed in `scripts/fetch-assets.mjs`

## Layout

- `src/components/three`: R3F scene code. `src/components/hud`: DOM overlays. `src/components/studio`: editor UI.
- `src/lib/geometry`: pure functions with unit tests, no React.
- `src/lib/schema`: Zod schemas. Parse JSON columns and API input with these.
- `src/store`: zustand stores.
- `src/generated`: Prisma client. Generated, never edited.

## Coordinates

Plan geometry is in meters. Plan `[x, y]` maps to world `[x, 0, y]`; Y is up. `Opening.offset` runs from the wall's start to the opening's nearest edge. Furniture at `rotationY` 0 faces +Z.

## 3D rules

- Never call `setState` inside `useFrame`. Use refs or `useViewerStore.getState()`.
- `<Canvas>` lives in a `"use client"` module loaded with `next/dynamic` and `ssr: false`.
- Never render above 2x pixel ratio. `AdaptiveResolution` starts at 1.75 and steps down until the scene holds 60 fps. Use `InstancedMesh` for anything repeated. Share geometries and materials.
- Tone mapping happens only in `PostFX.tsx`, never on the renderer.
- Bloom: lit surfaces stay at or below 1.0 in HDR; glowing materials start at 4. That gap keeps walls from blooming.
- Transmission glass is for close-ups only; each use re-renders the scene.
- Use local HDRIs, never drei's `preset=`, which loads from a third-party CDN.
- `customExteriorGlbUrl` and `customInteriorGlbUrl` replace the procedural mesh when set.

## Version pins

- `three` stays below 0.188 until `postprocessing` supports it.
- `prisma`, `@prisma/client` and the SQLite adapter must share one version. Prisma 8 has no matching client or SQLite adapter yet.
- drei nests an older `three-mesh-bvh`; never pass BVHs between it and `three-bvh-csg`.

## Data

`cacheComponents` is on: database reads call `connection()` first and sit inside `<Suspense>`.

There is no login. `/studio` and write APIs must not be deployed publicly, and leads have no public read endpoint.
