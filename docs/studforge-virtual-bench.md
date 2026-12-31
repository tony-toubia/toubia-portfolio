# StudForge Virtual Test Bench

Open **Build → Virtual Test Bench** on localhost or a Vercel preview. The preview endpoint checks Vercel's environment. A query string cannot switch on the public site. The worker does its analysis in the browser. It never submits models, uses a paid API, records physical results, updates inventory, or overwrites the original model.

## Try the pilot

Append one of these paths to the test deployment.

- `/studforge/index.html?idea=giraffe&o=eyJmYXN0ZW5lcnMiOjJ9&bench=compare` opens the hanging plate comparison. Flip, rotate and switch between the original and proposed plates. Use **Show in place** for context.
- `/studforge/index.html?idea=red%20dragon&o=eyJmYXN0ZW5lcnMiOjJ9&bench=joints` tests one generated moving group at a time. The slider uses the existing swept-clearance limits and moves the selected members around their actual pivot.
- `/studforge/index.html?ref=10240-1&bench=frames` opens Red Five's frame. Inspect two fasteners through the same pair of parts, then select a pair of shafts meeting inside a coupler. **Connectors** shows part numbers, matched holes and reference lengths. **Fit checks** flags partial seats and likely shape mismatches.
- `/studforge/index.html?ref=75181-1&bench=connectors` opens the Y-wing. Use the selector to switch between the round, cross and mixed connector examples. Missing profile data disables comparisons while leaving the current measurements available.
- `/studforge/index.html?ref=4954-1&bench=mounts` opens Model Town House. Select **Separate parts** to see a pair of half pins between a Technic brick and a plate. Select a clip from the same list to see a bar seat. Try `10212-1` for the Imperial Shuttle and examples where only the hole end is known.

## Panel mounts and clips

The [75375 inventory](https://v2.bricklink.com/en-us/catalog/set/75375-1/inventory) lists eight red 89678 half pins plus a spare. In [LEGO step 107](https://assets.prod.dbix.i.lego.com/pdf/75375/6509377.pdf#page=70) two pins enter adjacent holes from opposite sides. The facing subassembly goes on in [step 117](https://assets.prod.dbix.i.lego.com/pdf/75375/6509377.pdf#page=74). A different strip has a clip on its end. [Step 110](https://assets.prod.dbix.i.lego.com/pdf/75375/6509377.pdf#page=72) sets up the handle and [step 125](https://assets.prod.dbix.i.lego.com/pdf/75375/6509377.pdf#page=77) folds the strip into place. An assembly motion during construction does not establish a working hinge on the finished model.

- Stud-ended 4274 and 89678 pins have separate round and stud ends. Trace the shaft into one unoccupied, full-width round hole and check the outward stud against an aligned grid on a supported brick, plate or tile. An unresolved stud does not mean the kit is missing a part. Color never determines fit.
- For clips, match the grip center and axis to an exposed span of round bar, allowing room for the jaw width. Ignore overlapping jaws, competing bars and handle uprights. Display all matched clips on a bar together. A single double-clip part contributes two grip sites.
- The 251 imported models yielded 1,259 matched grip sites and 455 half-pin seats. In 105 seats both ends matched, across 60 facing pieces. The comparison profile uses the existing 217 eligible models only. There, 40 of 50 matched faces had two pins, 9 had one and 1 had three. Of 673 matched bar parts in 79 eligible kits, 472 had one clip and 176 had two. Repeated modules count individually. These are observations on supported shapes and can undercount other fasteners. The importer refreshes both distributions with the engineering profile.
- **Separate parts** is a schematic view along the pin axis. It does not verify insertion clearance through the full build. Check a real face against its pins and test a free clip beside a braced one before defining load or travel limits.

## Technic research and sizing

The UCS Millennium Falcon 75192 is a useful design reference. It is absent from this 251-kit community library. Its [official instruction listing](https://www.lego.com/en-us/service/building-instructions/75192) and [published inventory](https://v2.bricklink.com/en-us/catalog/set/75192-1/inventory?break-sets=true) cover a range of connectors. For instance, the inventory lists eight black 6L cross axles and seven black 12L axles. [The Brick Fan's build account](https://www.thebrickfan.com/lego-star-wars-ucs-millennium-falcon-75192-review/) describes a Technic frame and three pins per landing gear assembly. That example describes one module interface. It cannot be compared directly with counts between two individual parts. No Falcon placements have been inferred from its inventory.

[LEGO's Technic guide](https://www.lego.com/en-gb/service/help-topics/article/tips-for-building-with-lego-technic-elements) describes lengths in studs and the need to leave room for moving parts. A straight axle estimate sums part widths, specified gaps and half bushes. For two plain axles inserted into opposite ends of a 2L joiner, reserve the coupler's full 2 studs and one stud of engagement per axle. With 2 studs needed outside on one side and 3 on the other, a 3L and a 4L axle fit nominally. Check clearance, end retention and room for the coupler separately. The tool cannot decide required fastener count from weight.

The importer rebuilds [the comparison data](../public/studforge/data/technic.json) through `buildEngineering`. It uses the existing licensing, attribution and missing-parts filter. Of 251 models, 217 qualify and contain 5,494 recognized shafts. The browser uses the same [geometry checks](../public/studforge/js/technic-bench.mjs) on individual kits, including excluded kits. All 251 models were inspected. 142 contain a recognized shaft and 105 have at least one classified connection.

- Only listed LDraw part frames are accepted. Project each compatible hole onto the transformed shaft axis. Test alignment within 0.035 studs, parallelism, engagement depth and the pin or cross section at that position. A cross socket couples an axle to a part. A round bore alone is insufficient evidence of rotation. No locks, friction values, hinge controls or motion limits are inferred from prevalence.
- Spaced fasteners pass through the same two parts on different parallel axes. Among 1,127 such part pairs in 45 eligible kits, 842 use two fasteners and 192 use three. Counts include repeated modules. A connector can brace more than one pair.
- 163 opposite-end couplers were observed in 23 eligible kits. Restricting to pairs of plain axles gives 128 examples. The 2L + 2L combination appeared 33 times and 3L + 4L appeared 13 times.
- For the 14 unbraced axles with two receivers including a keyed and a round receiver, 3L and 4L appeared five times each across a nine-kit sample. For round bearings alone, the two-receiver sample had 31 examples in 22 kits and 4L appeared eight times. These counts are conditional observations, subject to incomplete recognition and repeated sections.
- Each shaft contributes to one comparison group, prioritizing braces, then couplers. If fewer than ten examples or three kits match the role and receiver count, the bench tries the broader role with the same thresholds. Gear meshing, flexible axles, angular alignment of cross profiles, simultaneous movement and pull-out strength remain unverified. Check the actual connections in 3D.

[UCS instructions, steps 147–149](https://assets.prod.dbix.i.lego.com/pdf/75192/6564023.pdf#page=107) show a 7L shaft and a separate assembly joining a 6L and a 3L shaft, within a six-copy support build. Keep each side's insertion depth and bush space separate when comparing alternatives.

## Flat artwork and relief plan

The [reference index](studforge-reference-books.json) records official editions and selected PDF pages for study. The two Falcons, four art books and two athlete booklets stay outside the ten indexed kit guides, importer measurements and AI prompts. No manuals are shipped. Run `node scripts/studforge/manual-restore.mjs --restore --reference` to fetch the eight specific editions locally or `--verify --reference` to check cached copies offline. The default commands still operate only on kit guides.

1. **Chart the visible surface.** Use [Disney's Mickey Mouse p. 23](https://assets.prod.dbix.i.lego.com/pdf/31202/6352027.pdf#page=23) and [World Map p. 23](https://assets.prod.dbix.i.lego.com/pdf/31203/6372756.pdf#page=23) as examples for a single numbered palette, a marked top edge, and 16×16 regions with a locator. Show the outline of each actual multi-stud tile. A chart cell represents a location, so counting colored cells as pieces would inflate the shopping list.
2. **Separate chart sections from physical panels.** The current `brick-art.js` builds a continuous bonded backing and batches by height. Keep each tile in one step even across chart boundaries. If future panels are independently buildable, check for a clear pin approach, turn them over as needed and show the reverse joins before closing the frame. Compare [The Beatles p. 22](https://assets.prod.dbix.i.lego.com/pdf/31198/6350377.pdf#page=22) and [p. 127](https://assets.prod.dbix.i.lego.com/pdf/31198/6350377.pdf#page=127).
3. **Use separate relief steps.** [The Great Wave p. 17](https://assets.prod.dbix.i.lego.com/pdf/31208/6480160.pdf#page=17), [p. 130](https://assets.prod.dbix.i.lego.com/pdf/31208/6480160.pdf#page=130) and [p. 182](https://assets.prod.dbix.i.lego.com/pdf/31208/6480160.pdf#page=182) illustrate the flat field, raised details and frame. Check each overlay for support before covering its attachment. Verify the finished color map, seam continuity, orientation and exact parts count at both 32×32 and 48×48. Keep wall mounting outside the tabletop stability test.

## Athlete display study

[LEGO 43015](https://www.lego.com/en-us/service/building-instructions/43015) has two alternate builds, each with its own 148-page booklet. Treat each as an independent sequence. The following are observations for new designs. They do not describe a freely articulated mechanism.

| Design decision | Upright pose | Running pose |
| --- | --- | --- |
| Start with the load path | [p. 9](https://assets.prod.dbix.i.lego.com/pdf/43015/6644675.pdf#page=9) and [p. 13](https://assets.prod.dbix.i.lego.com/pdf/43015/6644675.pdf#page=13) anchor an upright beam inside the leg. | [p. 8](https://assets.prod.dbix.i.lego.com/pdf/43015/6644676.pdf#page=8) and [p. 12](https://assets.prod.dbix.i.lego.com/pdf/43015/6644676.pdf#page=12) change the beam angle at the foundation. |
| Leave room for the free leg | [p. 55](https://assets.prod.dbix.i.lego.com/pdf/43015/6644675.pdf#page=55) brings the second leg in from the side. | [p. 54](https://assets.prod.dbix.i.lego.com/pdf/43015/6644676.pdf#page=54) attaches the lifted leg to the hip before the torso. |
| Dress the frame in modules | [p. 67](https://assets.prod.dbix.i.lego.com/pdf/43015/6644675.pdf#page=67) mounts the jersey. The arms and head follow. | [p. 65](https://assets.prod.dbix.i.lego.com/pdf/43015/6644676.pdf#page=65) sets the torso lean before two asymmetric arm assemblies. |
| Attach scenery independently | [p. 113](https://assets.prod.dbix.i.lego.com/pdf/43015/6644675.pdf#page=113) locates the rear display mounts. | [p. 140](https://assets.prod.dbix.i.lego.com/pdf/43015/6644676.pdf#page=140) fits the backdrop behind the runner. |

For future movable players, preserve joint travel through the full sweep and test torsion at the foundation. Check the fit of any removable display before seating the face panels. The [sketch patterns](studforge-design-quality.md#athlete-display-studies) use stock stud connections and require separate physical evaluation.

## Generated designs

- **Handling** removes a single stud connection in the contact graph. Grounded pieces share a virtual base. A detached branch of at least two regular pieces is shown when it hangs or has an offset load. Centered stacks are counted separately. A second run uses the first highest piece of up to six fully mapped groups as a hypothetical grip and looks for a hanging load. Alternate possible contacts can mask weak points.
- **Balance** treats connected regular pieces as rigid, estimates weight by occupied plate cells and checks the projected center against the actual convex footprint on the floor. Rotate the model toward the nearest edge using the tilt slider. The equivalent constant sideways acceleration in g is the tangent of the angle. Sliding, vibration, inertia during impact and individual clutch forces remain untested. A separate specialty estimate varies nonrectangular volume weights between 100% and 50% and assumes rigid attachment above regular feet. These are scenarios, not bounds on physical behavior. Inspect the selected group because small scenery and the main structure may be independent.
- The assembly rehearsal uses the active guide module and its own floor. Large models sample up to 400 intermediate steps, with a smaller sample beyond 300 pieces. At most 5,000 generated pieces can be analyzed. The most sensitive measured step can be inspected separately.
- **Compare** tests longer plates in matching three-plate hanging runs on static builds up to 800 parts. It checks occupied cells, new support flags, single-stud dependencies, group counts and estimated tilt before offering a preview. Additional plastic can change appearance, weight and price. Changes are temporary and are never applied to an existing kit.
- **Joints** uses the existing generated motion evaluator. Reference kits use their separate connector study. No part of the bench unlocks or changes an existing joint.

Run `npm run studforge:engineering -- --check`, `node scripts/studforge/compare-designs.mjs --bench` and `npm run studforge:test` after restoring the assets as described in [ASSETS.md](../scripts/studforge/ASSETS.md).

The 102 generated examples had 17,381 parts and 5,189 intermediate steps. At least one group was eligible for strict tilt screening in 2,882 steps. Only 410 steps had full coverage. Finished builds had 1,338 pieces covered by strict tilt calculations and 1,641 more in the separate specialty estimate. Six variants received hanging-plate proposals. The simulation has no calibrated physical success rate.

## Next validation

Build small reference fixtures before spending time on a full set. Compare one and two studs of overlap, a free round bearing and a keyed axle, and a two-pin brace against one pin on the same parts. Repeat under different orientations and document actual slips, resistance and pull-off forces. Hold out separate assemblies to evaluate predictions. Keep simulator output separate from human build notes until the prediction errors are understood.
