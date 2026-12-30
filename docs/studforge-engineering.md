# StudForge construction pilot

## Try the guide

Open **Tree House 21318 → Build → Open assembly guide**. In **Jump to assembly**, choose **LEGO p. 150 · Step 247**, then press **Next**. The view turns over for the underside connection. Follow the step link to [page 150 of the LEGO booklet](https://assets.prod.dbix.i.lego.com/pdf/21318/6294836.pdf#page=150). Some phone PDF viewers ignore page anchors, so the link also shows the page number. Try [Taj Mahal, step 67](https://assets.prod.dbix.i.lego.com/pdf/10256/6226649.pdf#page=50) for a tower with a central axle.

## The ten official manuals

These links come from LEGO's US instruction pages. All 14 booklets opened locally and total 2,108 pages. The last column lists pages containing at least one reviewed action, in book one for multi-book sets. Only those individual actions have a numbered link in the app. The original LEGO instructions remain available for every kit.

| Set and LEGO instruction page | Direct PDFs | Total pages | Pages sampled in guide |
| --- | --- | ---: | --- |
| [10214 Tower Bridge](https://www.lego.com/en-us/service/building-instructions/10214) | [Book 1](https://assets.prod.dbix.i.lego.com/pdf/10214/6146168.pdf) · [Book 2](https://assets.prod.dbix.i.lego.com/pdf/10214/6145769.pdf) · [Book 3](https://assets.prod.dbix.i.lego.com/pdf/10214/6145771.pdf) | 168 | [2–3](https://assets.prod.dbix.i.lego.com/pdf/10214/6146168.pdf#page=2) |
| [10240 Red Five X-wing Starfighter™](https://www.lego.com/en-us/service/building-instructions/10240) | [Book 1](https://assets.prod.dbix.i.lego.com/pdf/10240/6052406.pdf) · [Book 2](https://assets.prod.dbix.i.lego.com/pdf/10240/6052407.pdf) · [Book 3](https://assets.prod.dbix.i.lego.com/pdf/10240/6052408.pdf) | 172 | [5–6](https://assets.prod.dbix.i.lego.com/pdf/10240/6052406.pdf#page=5) |
| [10251 Brick Bank](https://www.lego.com/en-us/service/building-instructions/10251) | [Book 1](https://assets.prod.dbix.i.lego.com/pdf/10251/6150497.pdf) | 172 | Different grouping |
| [10252 Volkswagen Beetle](https://www.lego.com/en-us/service/building-instructions/10252) | [Book 1](https://assets.prod.dbix.i.lego.com/pdf/10252/6208510.pdf) | 132 | [3–4](https://assets.prod.dbix.i.lego.com/pdf/10252/6208510.pdf#page=3) |
| [10256 Taj Mahal](https://www.lego.com/en-us/service/building-instructions/10256) | [Book 1](https://assets.prod.dbix.i.lego.com/pdf/10256/6226649.pdf) | 184 | [50–54](https://assets.prod.dbix.i.lego.com/pdf/10256/6226649.pdf#page=50) |
| [10297 Boutique Hotel](https://www.lego.com/en-us/service/building-instructions/10297) | [Book 1](https://assets.prod.dbix.i.lego.com/pdf/10297/6442574.pdf) | 296 | [7](https://assets.prod.dbix.i.lego.com/pdf/10297/6442574.pdf#page=7) |
| [21309 LEGO® NASA Apollo Saturn V](https://www.lego.com/en-us/service/building-instructions/21309) | [Book 1](https://assets.prod.dbix.i.lego.com/pdf/21309/6207578.pdf) | 200 | [29–30](https://assets.prod.dbix.i.lego.com/pdf/21309/6207578.pdf#page=29) |
| [21318 Tree House](https://www.lego.com/en-us/service/building-instructions/21318) | [Book 1](https://assets.prod.dbix.i.lego.com/pdf/21318/6294836.pdf) | 436 | [19–20, 149–150](https://assets.prod.dbix.i.lego.com/pdf/21318/6294836.pdf#page=19) |
| [75948 Hogwarts™ Clock Tower](https://www.lego.com/en-us/service/building-instructions/75948) | [Book 1](https://assets.prod.dbix.i.lego.com/pdf/75948/6282798.pdf) | 176 | [7](https://assets.prod.dbix.i.lego.com/pdf/75948/6282798.pdf#page=7) |
| [75969 Hogwarts™ Astronomy Tower](https://www.lego.com/en-us/service/building-instructions/75969) | [Book 1](https://assets.prod.dbix.i.lego.com/pdf/75969/6325886.pdf) | 172 | [7–8](https://assets.prod.dbix.i.lego.com/pdf/75969/6325886.pdf#page=7) |

The [edition index](studforge-manuals.json) records each source URL, size, SHA-256, page count and heading size. The PDFs, extracted data and comparison images stay in an ignored local cache. No PDF pages, text or diagrams go into prompts, training, source control or the asset bucket. Check usage rights before any expansion to commercial training or redistribution.

## What the six phases do today

1. **Measure construction during import.** The [offline analyzer](../scripts/studforge/engineering.mjs) reads installed community models and [assembly guides](studforge-instructions.md). The initial [audit](studforge-engineering.json) covers all 251 kits and 190,069 inventory pieces. It found 48,236 simple upright rectangles, 47,087 plausible pairs of touching pieces and 9,854 pieces spanning multiple supports. It also counts 7,826 module joins, 1,357 repeated groups and 597 recognized pairs from the motion controls. Of 60,732 guide actions, 15,491 use estimated order. Files with estimated steps still contribute geometry. Never treat those steps as observed assembly order.
2. **Compare with printed instructions.** The pilot links 59 guide actions in nine kits to individually reviewed LEGO steps. Several actions can share a printed step, as on Saturn V. Brick Bank's first step groups the base with other pieces, while the guide starts with just the base. Its estimated sequence stays unlinked. A review-only matcher proposed 726 actions in eight kits using unique runs of four consecutive printed numbers with matching quantities per part and color group. Of these, 31 overlap the reviewed actions. Quantity alone can match unrelated pieces. The remaining suggestions stay private.
3. **Check designs.** The existing concept checks now catch a common failure where an otherwise unattached rectangular part rests on a smooth tile. The designer sees the failure during repair. This has deliberately limited coverage. Unknown shapes, side connections, insertion paths, flex, full joint travel, stress and tipping still need separate checks.
4. **Improve new builds.** Both design stages use [measured support examples](../src/lib/studforge/omr-examples.ts) for applicable subjects. A subject needs four models with recognized contacts and 100 supported placements. Small samples fall back to the pooled observations. For architecture, plan a useful hollow interior, ties and a roof that can be added last. [Wall tiling](../public/studforge/js/bond.js) can redistribute seams in supported single-stud-wide runs, corners and stepped curves without changing the occupied space or color. Version 2 compares the complete stack of aligned upright footprints and keeps the old arrangement unless the count improves. Saved blueprints preserve their layout version, including those with no version. This cannot add a functioning interior to every prompt.
5. **Test a local prediction model.** A small frequency model predicts one, two or three-plus supports from footprint and coverage. It trained on 185 models with 32 held out across five subject families. On 3,362 held-out placements, average log loss improved from 0.6619 to 0.5215, but first-choice accuracy fell from 75.88% to 75.16%. Keep it experimental. It does not decide whether a design is safe or buildable. No language model was fine-tuned. The first useful next target is ranking alternative joins against physically verified outcomes.
6. **Record physical feedback.** For an original 3D build, open **Build → Physical build notes**. Save a success or problem at the current playback step. Revisit, delete or export the results on that device. They use an arrangement fingerprint, step count and result codes. They stay separate from inventory and guide bookmarks. There is no automatic upload or training.

## Checking the physical connections in new ideas

For a generated 3D design choose **Build → Open assembly guide**. The [guide planner](../public/studforge/js/custom-guide.mjs) runs locally. It uses the placement grid for catalog parts, including explicit links and inserts. The [contact check](../public/studforge/js/build-contacts.js) distinguishes studs from smooth tiles and the inclined part of a rotated slope. An entire disconnected stack can be loose even if the top piece has a connection. Unknown contacts, decorative offsets and linked parts are excluded from automatic substitutions.

Versions 1 and 2 of the fastener check can change a known loose support to a studded plate with matching footprint and color. A 1×1 cheese slope can become two 1×1 plates, changing the silhouette and adding one part while preserving the height. The parts list includes these substitutions. Saved recipes and old share links without a version keep the prior behavior. Imported sets and mosaics bypass the repair pass.

The [regression sample](../scripts/studforge/concept-persistence.test.mjs) covers 34 local prompts at variants 0–2. With the local knowledge and construction profiles loaded, 24 of the 102 examples had 55 flagged smooth contacts. The same check found zero after substitutions. The first ordering pass asked the builder to hold parts by hand at 141 steps. Pairing hanging parts with a supported plate or inserting from below reduced this to 57. These are counts of detected issues and flagged guide steps. They do not establish the strength, fit or stability of the finished builds.

## Support review, joints and design comparison

Open a generated 3D design and expand **Build → Build checks**. **Review flagged steps** jumps to the first flagged placement. Gold marks parts to inspect. **Next check** cycles through the affected steps without replacing the normal guide bookmark. The ordinary guide still highlights the full group of pieces. Use **Joints** on a finished build to test the available motion. In **Preview ideas**, compare the support prompts and previous build results shown below each candidate.

### Support screening

New recipes use `fasteners:2`. Versions 0 and 1 keep the earlier placements. Imported kit profiles and mosaics have their own paths. The [screen](../public/studforge/js/structure.js) propagates occupied volume from known upright parts down through recognized studs, dividing it equally across contacts. A single stud carrying eight or more plate cells is flagged. For longer partial supports the screen tests the estimated load center against the convex hull of the bearing cells. A similar whole-group balance check covers fully known grounded groups only. A window pillar can be flagged even with lateral bracing, and unknown contacts can hide a problem. These thresholds are heuristics. The calculation omits plastic density, the part's internal shape, clutch, transferred moments, and dynamic force.

Up to 2,500 pieces, try merging adjacent painted rectangles along each axis and shifting a seam to span another stud. An alternative has to improve aligned seams or support flags without increasing any tracked risk count or the number of disconnected groups. The pass leaves holes, color and explicit placements intact. Independent changes in the vehicle builder reserve more space for tread, which can change scenery and the width of a road.

### Moving parts

The [mechanics check](../public/studforge/js/mechanics.js) attaches moving members when the generator creates a hinge, then verifies the bearing links after anchoring. A row of lid bearings shares one axis. Each supported 3937 hinge or forward-facing wing swivel gets a rotation check at rest and every half degree out to the first obstruction or travel cap. Body boxes use separating axes with a 0.015-unit tolerance. The result rounds inward to whole degrees. The swivel has a viewer-specific joint shape to line up its two halves on the grid. Wheels and tires use the pin axis and a full-turn circular envelope. An extra fixed link prevents motion. Only one generated control moves at once. Wheels on the same control spin together. Imported motions remain on their existing paths.

This does not check the exact meshes, stud tips, every axle or hinge type, combinations of simultaneous poses, gear ratios, load under motion, or the fit of physical swivel components. Keep a real parts test on the release checklist.

### Choosing among alternatives

The [local comparison](../public/studforge/js/design-ranking.mjs) orders ready designs and accepted AI drafts after their usual checks. A blocked mechanism, loose group or balance warning has the strongest effect. Negative physical results for the exact design lower its priority even if other steps succeeded. Within each group the score considers the fraction of flagged supports, parts spanning more than one support and matches to the five most common contact pairs. Subjects require five kits with contacts and at least 100 supported pieces, otherwise the comparison uses the combined profile. This is the existing importer-generated engineering profile. When it is unavailable the local checks still work.

Guide notes use the layout and guide revision. Playback notes use the layout key. Entries are read locally at comparison time. Deleting a result removes its effect. No additional AI requests, training, account changes or feedback uploads are involved. A suggested build is a relative pick among the displayed options. It can have support warnings.

### Repeatable test sample

Run `node scripts/studforge/compare-designs.mjs` to compare 34 prompts at three variants with both local profiles loaded. Both sides use the same vehicle and joint fixes. Only reinforcement changes. In the test run it changed 34 of 102 builds, reducing parts from 17,629 to 17,381, aligned seam positions from 9,549 to 8,667 and flagged support or balance locations from 1,319 to 1,302. The script checks the color of every occupied cell, rejects overlaps and checks each risk count per model. Across these examples 27 designs exposed 123 moving groups, counting wheels individually. This is an internal regression sample. No real builds were performed.

## Wall comparison

The reproducible test in [concept persistence](../scripts/studforge/concept-persistence.test.mjs) builds 168 sizes in two shapes, rectangular and oval. Each shape has hollow walls 12 plates high. The test counts adjacent stud positions where a joint between parts lines up with another joint directly above it. Every occupied position and color must be preserved. The original arrangement wins a tie.

The new layout reduced stacked joint positions in 210 of 336 builds. The rest kept the original layout. Total aligned positions fell from 6,192 to 4,097 with 29,046 pieces across the sample, up from 28,996. In the local O2 Arena example, aligned positions fell from 501 to 480 and the piece count rose from 858 to 861. These are geometric comparisons. A physical assembly test is still needed to tell how much strength, if any, is gained.

## Repeat the checks

From the repository root, run `npm run studforge:engineering` to regenerate the audit and [design profile](../public/studforge/data/engineering.json). Backfills that import kits and guide rebuilds do this automatically. Verify with `npm run studforge:engineering -- --check` and `npm run studforge:test`. The importer needs no PDFs, Python, paid model calls or new network services for this phase.

The profile accepts entries with named authors, a source URL, a CC BY 2.0 or 4.0 listing and no recorded missing Parts flag. The first pass included 217 kits, of which 202 had recognized supports. See the [model index](../public/studforge/data/omr/index.json) for authors, source links and licenses by kit ID. This filter is a provenance check. Models can still have omissions. It is separate from the [inventory statistics](studforge-knowledge.md) and [earlier construction comparison](studforge-construction.md).

A support requires a matching horizontal stud center and surface height in model coordinates rounded to 0.01 stud. Tilted, mirrored or ambiguous surfaces, renderer-only segments and smooth tile tops do not establish a support. A pattern such as `Plate 1x4 AABB` indicates two studs over one support and two over another. A dot signals missing evidence, which can include unsupported shapes. No match does not establish that a piece floats.

Manual review is optional and independent of importing.

1. Run `npm run studforge:manuals -- --verify` to verify local editions. On a new machine, `npm run studforge:manuals -- --restore` explicitly fetches only missing files from the listed LEGO host, up to 1.08 GB for the pilot. A changed checksum stops the process.
2. With Python 3.11+ and PyMuPDF available locally, run `python scripts/studforge/manual-index.py`. It checks all files and writes `candidate-pages.json` and `review-only.csv` under `scripts/studforge/.cache/manuals/`. These editions yielded 1,770 pages with possible step headings. Heading detection is specific to these formats.
3. Compare part IDs, quantities, colors, attachment points and module context to the illustrated step. Inspect repeated builds, number resets and camera turns. Add only confirmed matches to [manual-links.mjs](../public/studforge/js/manual-links.mjs). Source indexes start at zero before display condensation. Printed steps and PDF pages start at one. A guide revision change disables old links. Recheck the matching booklet if LEGO changes an edition.
4. Before relying on new rules, assemble the same design with real pieces. Compare an unchanged build and a revised build on stability, part count, accessible connections, interior space and the first step that cannot be completed. Record both successes and failures. Keep evaluation examples separate from future training and repeat the comparison on unseen kit families.
