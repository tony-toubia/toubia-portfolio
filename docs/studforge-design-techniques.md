# StudForge construction pilot

The pilot runs locally and on verified preview deployments. The server also requires a shape-aware client to request the new design format. Older clients and production keep the existing format. The [Virtual Test Bench notes](studforge-virtual-bench.md) describe the measurements and the LEGO reference pages. We use those observations as design and assembly rules. No model was trained and the designer receives no manual files or pages.

## Try it without an AI request

Open these paths under the preview origin. Both examples use hand-written inputs to the regular generator. They run locally without uploading a picture or calling the designer.

- [Survey lander](/studforge/index.html?example=lander&bench=mounts) opens Mounts. Choose **Separate parts**, **Show in place** or select a clip. Close the bench and open the assembly guide. Jump to **Seat half pins** and follow the next three steps. The model has 64 pieces and the guide has 23 steps.
- [Sunset ridge](/studforge/index.html?example=sunset&guide=chart) opens the first color region of a 607-piece landscape. Use the step menu to compare the backing, color field and relief. Toggle **Inspect in 3D** to check the layer heights.

For a live trial, use **AI designer**, request a vehicle with a contrasting front badge and two small fins, then choose **Generate AI previews**. This uses the existing paid designer and its access gate. The model can omit fittings. Check the labels on each card, including any notice about omitted details. An approved draft gets a separate detailing pass. If that pass blocks an approved connector, the user can explicitly build the checked draft.

## From an idea to physical pieces

The server filters up to four optional requests per concept and signs them with the sketch. Each request names a kind, a color and an existing grid location. Only StudForge supplies part numbers, transforms and links. The client checks the geometry is available and reserves the locations before tiling. It checks the resulting connected body, both support sites, the approach from the front and the fitted endpoints after tiling. If any requested fit fails, it regenerates the original standard draft from scratch. Local saves retain the bounded requests and reload the meshes.

- **Facing tiles** use a 32000 brick with two round holes, two 4274 half pins and one 3069b tile. The visible studs must both meet the back of the tile. The pin and facing steps follow the body. The blue 4274 is in the current mesh library. The red 89678 seen on the Falcon remains a separate part.
- **Clip details** use a 60478 bar plate and a 63868 clip plate. The guide attaches each clip after the body. Check jaw fit and motion with real parts before treating a clip as a hinge.
- **Artwork** uses one numbered palette for the entire build. The 16 × 16 regions are reading aids on continuous backing. Each part is assigned once by its top-left stud, even if its outline extends into the next region. The guide checks support, layer order and inventory for 32 × 32 and 48 × 48 artwork in tile, stud and relief styles.

This first pass covers front-facing trim with a clear approach. It does not certify clutch strength, tolerance, motion, real color availability or load-bearing use. The contact graph links inserts to the host for support bookkeeping. Use the Mounts view to inspect the actual seating geometry. The next extension is to size axle and bearing pairs for a supported frame, check insertion before enclosing it, and compare a small physical build against the bench.

## Verification

Run `npm run studforge:test` and `node_modules/.bin/tsc --noEmit --incremental false`. The tests use simulated designer responses. They cover preview gating, signed reservations, approved-draft fallback, missing geometry, a one-stud support, blocked insertion, duplicate requests, existing construction profiles, inventory and all six artwork variants. The examples above provide an interactive check of the viewer, guide, local reload and tray.
