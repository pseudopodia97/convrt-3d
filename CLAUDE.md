@AGENTS.md

# convrt-3d

3D real-estate visualization: a public viewer (`/p/[slug]`, `/embed/[slug]`) and a project studio (`/studio`). Both read the same `ProjectConfig` (`src/types/project.ts`).

## Commands

- `npm run dev`: starts the local database, applies migrations, seeds the demo project in a new database, starts Next.js
- `npm run typecheck`, `npm run lint`, `npm test`, `npm run build`: all must pass before a milestone is done
- `npm run db:reseed`: resets both demo projects (Skyline Residences, Serenity Villa) and **deletes their leads**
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
- Never render above 2x pixel ratio. `AdaptiveResolution` starts at 1.75 (1.375 in rooms) and moves up or down to hold 60 fps, only while the camera is still. Use `InstancedMesh` for anything repeated. Share geometries and materials.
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
- **Check:** `/dev/tower?style=TERRACE&floors=60&light=NIGHT&model=/path.glb&interior=/path.glb`. All parameters are optional.

## Home (dollhouse)

- `HomeStage` opens a home at its real position in the tower. The camera zooms in, then `interior.open` flips in one frame and the home replaces the tower. `dissolve` fades a still of the last frame over the top. Never make opening wait for an animation: on a slow machine it left visitors stuck. Wrap every new tower or site material in `openable`.
- Leaving from a room goes out through the balcony door and turns to face the tower; the home closes on landing. Leaving the plan uses `dissolve`.
- `cladHome` wraps an opened home in the tower's own facade, around its real windows, so it matches its neighbours from outside. `interior.close` switches light, shadows and haze from the tower to the home.
- `warmUp` compiles and draws each material off screen before the flight. Without it the first entry freezes for about 2 s.
- Two ways in, both through `enterHome`: a unit row, or a double click on a floor (`homeToOpen` picks the home). A row opens the plan from above. A double click flies in through the balcony door to eye level, with the home standing in the tower from the start and no fade. Any flight is brought to rest with `hold` first, because building a home stalls the page for a moment.
- `CameraRig` sets the controls per view: drag turns, right-drag or Shift-drag moves within `panArea`, scroll closes in on the pointer. A press or scroll takes over from any flight round the tower.
- Test clicks with hovering, a few pixels of wobble and 100 to 500 ms gaps. Instant scripted clicks hide real problems.
- `lib/geometry/framing.ts` places the camera by the space the inspector leaves clear. Change `PANEL` there if the inspector's width changes.
- `short:` is a Tailwind variant for screens under 560 px high, where open panels replace the control bars.
- `lib/interior/shell.ts` turns a plan into walls (three-bvh-csg), floors (earcut), doors, windows and balconies. `fitOpenings` first walls up windows that face a neighbour, and makes panes full height on glass towers.
- `lib/interior/furniture.ts` is the catalog. Pieces are drawn with `Kit`, which merges everything into one mesh per material. Add new `assetType`s there or in `MODELS`.
- Anything that hangs from or reaches the ceiling takes its height from `space.height` or `ceilingOver`, never from a number: wall height differs per plan. A tower's slab takes 0.4 m, so walls must stay under the floor height minus 0.4.
- `lib/interior/wallDetail.ts` dresses each wall face by the room that sees it: panel mouldings, bathroom tiles, painted corner shade, skirting, sockets, curtains, blinds. `lib/interior/dressing.ts` has the small things (vases, books, place settings).
- `Kit.soft` and `Kit.drape` make cushions and cloth. Shapes are cached by their arguments, so reuse sizes and seeds. Count triangles when adding any: a home should stay near 170,000 of its own.
- `RoomMirrors` photographs each bathroom once, while the camera rests, and again after the light changes.
- `npm run assets` also thins out heavy models (`scripts/simplify-models.mjs`). Add new ones there if they pass about 10,000 triangles.
- `RoomLamps` always mounts five lamps, two downlights and two area lights, used or not, so every home shares the same shaders.
- `Wall.accents` puts oak slats, and optionally art, on part of a wall face.
- Fog is pushed out of reach in the plan and indoors. Don't set `scene.fog` to null: it recompiles every material. Interior materials also have `fog: false`.

## Walking inside

- `homeView` is `PLAN` or `WALK`. `interior.walk` runs 0 to 1 with it: at 1 only the home's own facade is cut away, ceilings are on, and the city stays in view.
- `lib/geometry/walkGrid.ts` works out where a visitor can stand from walls, open doors and furniture. All movement goes through it. Add a `FOOTPRINT` for every new furniture type that stands on the floor. `interior.test.ts` checks that the drawn piece fits it.
- `Walker` handles clicks, keys and the wheel. Choosing a room raises `roomPicks`; `roomIn` is where the visitor actually stands.
- `RoomThumbnails` photographs each room for the list while the camera rests. It repeats the tone and grade of `PostFX`, so change both together.
- `openable` materials ignore indoor lamps, or every city pixel would pay for them.
- `lib/interior/ceiling.ts` draws all ceilings. They ignore room lamps (`withoutLights`), which would burn white spots into them. `TrayCeiling` is used only by `/dev/rig`.

## Villa

- `Project.archetype` is `HIGH_RISE_TOWER` or `LUXURY_VILLA`. A villa has one unit, `VILLA`, so price, booking and leads work as for a home. `selectedFloor` counts its levels from 1.
- `levels` lists the floors from the ground up. Each is an ordinary floor plan; all share one coordinate frame, so plans must line up on the drawing sheet. `stair` on a level leads to the next one. Without it visitors fade between levels.
- `lib/geometry/villa.ts` places levels, slabs and stairs (`levelParts`, `climb`) and the plot (`planEstate`). `components/three/villa/` draws them.
- `openAir` on a `BALCONY` room means ground level: no railing or ceiling. Roof terraces are levels with only `BALCONY` rooms and low walls.
- The section view moves one clipping plane that is always there; changing the number of planes recompiles every material. Lamps are mounted for the active level only.
- Check levels with `unfinishedLevel`, not `unfinished`. `saveVilla` saves levels and price; `saveInventory` is for towers.

## Studio

- `/studio` lists projects; `/studio/[projectId]` edits the site and tower, and `/inventory` under it edits homes. `EditorChrome` holds the shared tabs, save bar and unsaved-changes warning.
- `/inventory?build=<planId>` opens the form that fills the whole tower: floors, homes of each plan per floor, price per sq ft. `?build=tower` starts from the homes there are. `fillTower` keeps the number and side of homes that stay.
- Deleting a plan that homes use needs a replacement plan (`swapPlan`). New projects start empty or with the demo's plans.
- `lib/studio/inventory.ts` has the rules for floor ranges and prices. A home keeps its number for good, because visit requests refer to it.
- Saving goes through the server actions in `app/studio/actions.ts`. Start every action with `currentUser()` and return `SIGNED_OUT` without one, so unsaved work stays on the page. Pages start with `requireStudio()`, which redirects to `/login`.
- `/studio/[projectId]/plans` lists floor plans and `/plans/[planId]` edits one. `useStudioStore` holds the plan with undo: pass `edit` a step name to join a drag or typing into one step.
- `lib/studio/planGeometry.ts` has the drawing rules (snapping, moving walls with what meets them, fitting doors) and `plan.ts` the limits and checks. `unfinished` blocks a plan from being used by homes; `advice` only warns.
- `lib/studio/autoFurnish.ts` places furniture by `FOOTPRINT`, back to a wall, clear of doors and windows, and rejects anything that blocks a way through. Keep footprints accurate.
- Rooms get their label and camera from `roomViews` whenever their outline changes. Plans with the entrance at the top (lowest y) and the balcony at the bottom fit the tower.
- `FloorPlanCanvas2D` does its own hit testing with `hitTest`; Konva only draws. Traced images live in the `PlanImage` table, are served only by the studio, and are pruned a day after nothing uses them.
- `PlanFromImage` makes a plan from an image without calling any AI itself: the user pastes `readingPrompt` and the image into an AI chat, and the reply back. `planReading.ts` holds the prompt, reads the reply and turns it into a plan (scale, straight walls, turn, furniture). Change the prompt and `readingSchema` together.
- `balconyRails` decides where a balcony has a railing, for both the 3D model and walking.
- `HomePreview` shows one home without a tower. Raise `interior.version` when a home changes in place, or its sun shadows go stale.
- Floors must be `floorHeightFor(plans)` high or more. Saving settings and plans both check it.
- `lib/studio/settings.ts` holds the form's limits and the rules for adding and removing homes, shared by the live preview and the save.
- `unit.facing` is the side of the building. Show it to people with `compassFacing`, which allows for the project's north.
- `Project.publishedAt` is null for a draft. Public pages read projects through `getPublicProject`, which hides drafts (unless the studio is open) and plans no home uses. Bookings are refused for drafts.
- `/studio/[projectId]/publish` publishes, gives the link and embed code, and has `RoomThumbnails` photograph one home of each plan. Pictures are stored on the plan's rooms as small JPEGs. `savePlan` drops them when the plan looks different.
- `/embed/[slug]` is the only page other websites may frame (`next.config.ts`). `EmbedGuard` leaves scrolling to the host page until the visitor clicks.
- Next.js keeps the previous page mounted but hidden, so close dialogs before navigating away, and reset drafts when saved data changes underneath them.

## Visual direction

Bright, airy luxury interiors with real contrast: fixtures and the sun light the room, never flat ambient. Keep hemisphere light at 0.45 by day and 0.25 at night.

- **Tone:** AgX at exposure 1.1 plus a light grade, all in `PostFX.tsx`. `DollhouseBackdrop` has one gradient per time of day, solved for that exact chain, so solve them again if it changes.
- **Palette:** alabaster walls `#f3efe8`, light oak `#c89f76`, honed limestone floors `#ebe7e0`, slate-blue accents `#4a667a`, dark bronze frames, brass fittings. Use `pbrPresets.ts`; don't add one-off colours.
- **Sun:** Day is 16:00 and Golden Hour 17:12, so both light west-facing windows.
- **Check:** `/dev/rig/compare` shows all three presets live.
- **Built, reuse these:** `millwork/` (`TrayCeiling`, `SlatWall`, `FramedWindow` with its city view), `decor/` (`PendantCluster`, `FramedArt`, `Rug`, `Pillow`), `lighting/` (`WindowPortal`, `CoveLights`), `DollhouseBackdrop`.

## Version pins

- `three` stays below 0.188 until `postprocessing` supports it.
- `prisma`, `@prisma/client` and `@prisma/adapter-pg` must share one version, 7.x.
- drei nests an older `three-mesh-bvh`; never pass BVHs between it and `three-bvh-csg`.

## Data

Postgres. Without `DATABASE_URL`, `scripts/local-db.mjs` runs the project's own server in `.postgres/` on port 5544. It needs Postgres installed (`brew install postgresql@18`) and stays on until `npm run db:stop`. Tests make and drop their own databases there.

On Vercel, `vercel-build` applies migrations in production deployments only, and nothing seeds the demo. Request bodies there stop at 4.5 MB. JSON columns are `jsonb`, which reorders keys: parse rows with the Zod schemas before comparing them as text.

`cacheComponents` is on: database reads call `connection()` first and sit inside `<Suspense>`.

`lib/studio/access.ts` holds the login: a random token in an http-only cookie, its hash in `Session`, 30 days. Every studio query must filter by the user's `organizationId`; a project id alone is never enough. Drafts in the viewer open only for their own organization. Passwords are hashed in `password.ts`.

On a new installation `/login` creates the first account in development only. In production, run `npm run studio:account -- someone@example.com`. After that, `/studio/team` adds and removes people and makes one-time password links (`passwordLink.ts`, only the hash is stored). All accounts share the default organization.

Leads are buyers' personal details. They are read only through `listRequests`, for `/studio/[projectId]/requests`. `POST /api/leads` is the only public write apart from the login pages. Leads allow 10 requests per address in 10 minutes, counted in the `RateLimit` table. `GET /api/projects` lists published projects without buyers' details; its `POST` needs a login.

Set `SITE_URL` to the public address, for example `https://homes.example`, so links and embed codes use it. Without it they use the address in the browser.

Set `RESEND_API_KEY`, `EMAIL_FROM` and `SITE_URL` to turn on email (`lib/email.ts`): visit request alerts, password links, "Forgot your password?". Links in emails use `SITE_URL` only, never the address of the request.

Set `LEAD_WEBHOOK_URL` to pass each new lead on, for example to a CRM. It carries buyers' personal details, so use an `https:` address you trust. Without it nothing is sent.
