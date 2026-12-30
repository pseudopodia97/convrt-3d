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
- Never render above 2x pixel ratio. `AdaptiveResolution` starts at 1.75 and moves up or down to hold 60 fps. Use `InstancedMesh` for anything repeated. Share geometries and materials.
- Tone mapping happens only in `PostFX.tsx`, never on the renderer.
- Bloom starts at 1.15. Keep lit surfaces at or below about 1.0 in HDR and glowing materials at 3 or above, so only light fittings get a halo.
- `RectAreaLight` is expensive (about 1.5 ms each on an M4). Budget per visible room: one `WindowPortal` and one `CoveLights` (two runs).
- Fade lights with `usePresetLight`; never mount, unmount or hide them. Changing the light count recompiles every material.
- three.js ignores a bump map when a normal map is set.
- Transmission glass is for close-ups only; each use re-renders the scene.
- Use local HDRIs, never drei's `preset=`, which loads from a third-party CDN.
- Anything mounted under `<Canvas>` with overlapping instances must call `e.stopPropagation()` first in its pointer handlers, or the farthest hit wins.
- `customExteriorGlbUrl` and `customInteriorGlbUrl` replace the procedural mesh when set.

## Tower

- `lib/geometry/towerLayout.ts` places each floor's homes as a pinwheel round a 9 m lift core, balcony side outwards. `facade.ts` turns that into parts, and `Instances` draws each kind of part in one call.
- Every part carries its floor number. `towerState.ts` holds one texel per floor (filter match, highlight), written once per frame. Wrap new tower materials in `floorAware` so they dim and glow with the rest.
- `SceneEnvironment` has separate `OUTDOOR_*` levels for the tower view. Rooms don't use them.
- Haze starts just behind the tower, so the tower itself is never foggy.
- A custom exterior model must be in meters, Y up, standing on y = 0 with the lift core at the origin.
- **Check:** `/dev/tower?style=TERRACE&floors=60&light=NIGHT&model=/path.glb`. All parameters are optional.

## Visual direction

Bright, airy luxury interiors with real contrast: fixtures and the sun light the room, never flat ambient. Keep hemisphere light at 0.45 by day and 0.25 at night.

- **Tone:** AgX at exposure 1.1 plus a light grade, all in `PostFX.tsx`. `DollhouseBackdrop` colours are solved for that exact chain, so solve them again if it changes.
- **Palette:** alabaster walls `#f4f1ec`, light oak `#c89f76`, honed limestone floors `#ebe7e0`, slate-blue accents `#4a667a`, dark bronze frames, brass fittings. Use `pbrPresets.ts`; don't add one-off colours.
- **Sun:** Day is 16:00 and Golden Hour 17:12, so both light west-facing windows.
- **Check:** `/dev/rig/compare` shows all three presets live.
- **Built, reuse these:** `millwork/` (`TrayCeiling`, `SlatWall`, `FramedWindow` with its city view), `decor/` (`PendantCluster`, `FramedArt`, `Rug`, `Pillow`), `lighting/` (`WindowPortal`, `CoveLights`), `DollhouseBackdrop`.

Still to build, by milestone:

- **M3 dollhouse:** an "Enter home" action in `FloorPanel`; `TrayCeiling`, baseboards and framed windows generated from the floor plan; an accent-wall field in the schema, with oak slats behind the primary bed and the living art wall; pendant cluster over dining, linear pendant over the island, wall-to-wall upholstered headboard with a linear backlight, glowing bedside lamps, art with picture lights, rugs and plants in the seed.
- **M4 walkthrough HUD:** bottom-left "Floor • Unit" eyebrow, large serif room title, "Look around in 360°" and "Back to Floor Plan" pills; top-right champagne "Book a site visit"; right-side vertical room thumbnails.

## Version pins

- `three` stays below 0.188 until `postprocessing` supports it.
- `prisma`, `@prisma/client` and the SQLite adapter must share one version. Prisma 8 has no matching client or SQLite adapter yet.
- drei nests an older `three-mesh-bvh`; never pass BVHs between it and `three-bvh-csg`.

## Data

`cacheComponents` is on: database reads call `connection()` first and sit inside `<Suspense>`.

There is no login. `/studio` and write APIs must not be deployed publicly, and leads have no public read endpoint.
