# StudForge Virtual Test Bench

Open **Build → Virtual Test Bench** on localhost or a Vercel preview. The preview endpoint checks Vercel's environment. A query string cannot switch on the public site. The worker does its analysis in the browser. It never submits models, uses a paid API, records physical results, updates inventory, or overwrites the original model.

## Try the pilot

Append one of these paths to the test deployment.

- `/studforge/index.html?idea=giraffe&o=eyJmYXN0ZW5lcnMiOjJ9&bench=compare` opens the hanging plate comparison. Flip, rotate and switch between the original and proposed plates. Use **Show in place** for context.
- `/studforge/index.html?idea=red%20dragon&o=eyJmYXN0ZW5lcnMiOjJ9&bench=joints` tests one generated moving group at a time. The slider uses the existing swept-clearance limits and moves the selected members around their actual pivot.
- `/studforge/index.html?ref=10240-1&bench=frames` opens Red Five's frame. Inspect two fasteners through the same pair of parts, then select a pair of shafts meeting inside a coupler. **Connectors** shows part numbers, matched holes and reference lengths. **Fit checks** flags partial seats and likely shape mismatches.
- `/studforge/index.html?ref=75181-1&bench=connectors` opens the Y-wing. Use the selector to switch between the round, cross and mixed connector examples. Missing profile data disables comparisons while leaving the current measurements available.

## Technic research and sizing

The UCS Millennium Falcon 75192 is a useful design reference. It is absent from this 251-kit community library. Its [official instruction listing](https://www.lego.com/en-us/service/building-instructions/75192) and [published inventory](https://v2.bricklink.com/en-us/catalog/set/75192-1/inventory?break-sets=true) cover a range of connectors. For instance, the inventory lists eight black 6L cross axles and seven black 12L axles. [The Brick Fan's build account](https://www.thebrickfan.com/lego-star-wars-ucs-millennium-falcon-75192-review/) describes a Technic frame and three pins per landing gear assembly. That example describes one module interface. It cannot be compared directly with counts between two individual parts. No Falcon placements have been inferred from its inventory.

[LEGO's Technic guide](https://www.lego.com/en-gb/service/help-topics/article/tips-for-building-with-lego-technic-elements) describes lengths in studs and the need to leave room for moving parts. A straight axle estimate sums part widths, specified gaps and half bushes. For two plain axles inserted into opposite ends of a 2L joiner, reserve the coupler's full 2 studs and one stud of engagement per axle. With 2 studs needed outside on one side and 3 on the other, a 3L and a 4L axle fit nominally. Check clearance, end retention and room for the coupler separately. The tool cannot decide required fastener count from weight.

The importer rebuilds [the comparison data](../public/studforge/data/technic.json) through `buildEngineering`. It uses the existing licensing, attribution and missing-parts filter. Of 251 models, 217 qualify and contain 5,494 recognized shafts. The browser uses the same [geometry checks](../public/studforge/js/technic-bench.mjs) on individual kits, including excluded kits. All 251 models were inspected. 142 contain a recognized shaft and 105 have at least one classified connection.

- Only listed LDraw part frames are accepted. Project each compatible hole onto the transformed shaft axis. Test alignment within 0.035 studs, parallelism, engagement depth and the pin or cross section at that position. A cross socket couples an axle to a part. A round bore alone is insufficient evidence of rotation. No locks, friction values, hinge controls or motion limits are inferred from prevalence.
- Spaced fasteners pass through the same two parts on different parallel axes. Among 1,127 such part pairs in 45 eligible kits, 842 use two fasteners and 192 use three. Counts include repeated modules. A connector can brace more than one pair.
- 163 opposite-end couplers were observed in 23 eligible kits. Restricting to pairs of plain axles gives 128 examples. The 2L + 2L combination appeared 33 times and 3L + 4L appeared 13 times.
- For the 14 unbraced axles with two receivers including a keyed and a round receiver, 3L and 4L appeared five times each across a nine-kit sample. For round bearings alone, the two-receiver sample had 31 examples in 22 kits and 4L appeared eight times. These counts are conditional observations, subject to incomplete recognition and repeated sections.
- Each shaft contributes to one comparison group, prioritizing braces, then couplers. If fewer than ten examples or three kits match the role and receiver count, the bench tries the broader role with the same thresholds. Gear meshing, flexible axles, angular alignment of cross profiles, simultaneous movement and pull-out strength remain unverified. Check the actual connections in 3D.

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
