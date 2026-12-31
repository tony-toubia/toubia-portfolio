# StudForge construction pilot

The pilot runs locally and on verified preview deployments. The server also requires a shape-aware client to request the new design format. Older clients and production keep the existing format. The [Virtual Test Bench notes](studforge-virtual-bench.md) describe the measurements and the LEGO reference pages. We use those observations as design and assembly rules. No model was trained and the designer receives no manual files or pages.

## Try it without an AI request

Open these paths under the preview origin. These examples use hand-written inputs to the regular generator. They run locally without uploading a picture or calling the designer.

- [Survey lander](/studforge/index.html?example=lander&bench=mounts) opens Mounts. Choose **Separate parts**, **Show in place** or select a clip. Close the bench and open the assembly guide. Jump to **Seat half pins** and follow the next three steps. The model has 64 pieces and the guide has 23 steps.
- [Sunset ridge](/studforge/index.html?example=sunset&guide=chart) opens the first color region of a 607-piece landscape. Use the step menu to compare the backing, color field and relief. Toggle **Inspect in 3D** to check the layer heights.
- [Workshop gearbox](/studforge/index.html?example=gearbox&bench=drive) opens the drive cutaway. Move the slider and switch between **Cutaway**, **Frame** and **Full build**. Close the bench to drag the red crank in the viewer. On a touch screen, enable **Joints** first. Compare the three depths in the Drive tab. Each one opens a local example.
- [Gear workshop](/studforge/index.html?example=gears&bench=gears) opens the rear gears. Press **Play** and switch between **Teeth**, **Linkage** and **Full build**. Select **1:1 · Idler** to add a middle gear. Close the bench to drag the crank or jump to **Mesh the next gear** in the guide.

For a live trial, use **AI designer**, request a vehicle with a contrasting front badge and two small fins, then choose **Generate AI previews**. This uses the existing paid designer and its access gate. The model can omit fittings. Check the labels on each card, including any notice about omitted details. An approved draft gets a separate detailing pass. If that pass blocks an approved connector, the user can explicitly build the checked draft.

## From an idea to physical pieces

The server filters up to four optional requests per concept and signs them with the sketch. Each request names a kind, a color and an existing grid location. Only StudForge supplies part numbers, transforms and links. The client checks the geometry is available and reserves the locations before tiling. It checks the resulting connected body, both support sites, the approach from the front and the fitted endpoints after tiling. If any requested fit fails, it regenerates the original standard draft from scratch. Local saves retain the bounded requests and reload the meshes.

- **Facing tiles** use a 32000 brick with two round holes, two 4274 half pins and one 3069b tile. The visible studs must both meet the back of the tile. The pin and facing steps follow the body. The blue 4274 is in the current mesh library. The red 89678 seen on the Falcon remains a separate part.
- **Clip details** use a 60478 bar plate and a 63868 clip plate. The guide attaches each clip after the body. Check jaw fit and motion with real parts before treating a clip as a hinge.
- **Artwork** uses one numbered palette for the entire build. The 16 × 16 regions are reading aids on continuous backing. Each part is assigned once by its top-left stud, even if its outline extends into the next region. The guide checks support, layer order and inventory for 32 × 32 and 48 × 48 artwork in tile, stud and relief styles.

Use the Mounts view to inspect trim. Clutch strength, tolerances, real color availability and load-bearing use still need physical checks.

## Supported cross axle

Custom 3D can request one front-to-back hand drive in place of the optional trim. The preview client must explicitly support drives. The signed request gives a position, frame depth and crank color. StudForge supplies the geometry, stock length, end positions and moving group. The sample uses the same path as a designer response. It contains one gear on the shaft. For a second shaft, use the separate gear train below.

The bottom plate needs a supported corner at each end of both rails. Two 3701 Technic bricks carry the shaft through their middle round holes. Two rails leave the center open. A cap bridges the seams and leaves the insertion path clear at both ends. The assembly guide shows these courses, then the axle, bushes, gear and crank. The gear step turns the view to the rear.

| Frame depth | Nominal span | Cross axle | Example pieces |
| --- | --- | --- | --- |
| 4 studs | 7.6 studs | 8L · 3707 | 38 |
| 6 studs | 9.6 studs | 10L · 3737 | 45 |
| 8 studs | 11.6 studs | 12L · 3708 | 49 |

The span includes the frame, two 3713 bushes, the 1-stud 4019 gear, the half-stud 6632 crank arm and 0.05 stud of nominal clearance beside each bearing. The clearance is a pilot assumption. The axle is offset a quarter stud toward the thicker rear gear. The calculation leaves 0.2 stud of nominal projection at either end. **Axle sizing** opens with these measurements. Changing the calculator leaves the design untouched.

For this specific family the checker measures all six seats, checks the keyed poses and screens the full swept volume and end access against stud-grid envelopes. It conservatively rejects other moving or irregular inserts. If fitting fails, the builder discards every frame change. If later details block an approved drive, keep the original draft with a separate click. Only the shaft contacts both bearings. The gear, crank and bushes attach to that shaft and turn with it. The structural and balance tools still omit unsupported load estimates for special parts.

Before expanding the mechanism, assemble one frame and compare insertion, end play and rubbing through a full turn against the bench. Check the cap for flex and make sure the bushes do not clamp the bearings. Record any disagreement at the relevant guide step.

## Meshing gears and linked motion

Use the local [Gear workshop](/studforge/index.html?example=gears&bench=gears) to compare the four options. Each sample uses the preview builder. The designer can request one `gears` seat instead of trim or a single crank when the preview client opts into both drives and gears. The signed fields are `kind,x,y,z,depth,color,train`. The train name selects a preset. The client derives the actual parts, positions, phases and rotation factors. Arbitrary transforms, members and ratio claims are discarded.

| Preset | Input to output | Turn ratio (input to output) | Output after one positive turn |
| --- | --- | --- | --- |
| reduction | 8 → 24 | 3:1 | −120° |
| speedup | 24 → 8 | 1:3 | −1080° |
| equal | 16 → 16 | 1:1 | −360° |
| idler | 8 → 24 → 8 | 1:1 | +360° |

The 6×6 frame has two 3894 bearing bricks. Count holes from the left while facing the crank. Pairs use holes 2 and 4. The idler version uses holes 1, 3 and 5. The 12L input has three front bushes to put the crank clear of the 10L output and pointer. The optional 10L idler has no front arm. Fit the rear gears one at a time, then the pointer before the crank. In the rear view the input is on the right.

The supported spur gears are 3647, 4019 and 3648b. Their nominal pitch radii are tooth count divided by 16 studs. Verify the common plane, parallel axes, pitch distance, and tooth-to-gap phase before calculating a factor for each joint. Each contact multiplies the previous speed by the negative driver-to-follower tooth count ratio. The phase offset applies to the entire keyed shaft. The solver follows only the declared external gear path. It does not infer working transmissions on imported models.

The bench checks full-turn clearance around the arms and static body, plus shaft seating and access. Its idealized rotation does not measure backlash, torque, plastic flex, friction, available colors or actual tooth contact under load. Try a physical build before relying on any of these behaviors. The first hardware check should cover retention and rubbing through three crank turns, especially the center shaft and the long crank passing the pointer.

## Verification

Run `npm run studforge:test` and `node_modules/.bin/tsc --noEmit --incremental false`. The tests use simulated designer responses. They cover preview gating, signed reservations, approved-draft fallback, missing geometry, a one-stud support, blocked insertion, duplicate requests, existing construction profiles, inventory and all six artwork variants. The examples above provide an interactive check of the viewer, guide, local reload and tray.
