# StudForge assembly order

## What ships in the model data

The audit covers the 231 community kits at 7a8551e8. It excludes starters and personal builds. Run `npm run studforge:audit-steps` for summary counts, `npm run studforge:audit-steps -- access` for the flagged kits, or `node scripts/studforge/audit-steps.mjs 21318-1 10297-1 10251-1` for examples. These checks only read tracked model files and the part manifest.

| Source | Kits | How order is assigned |
| --- | ---: | --- |
| Newer community imports with multiple source groups | 114 | [Converter](../scripts/studforge/convert-model.mjs) uses the Three.js LDraw loader's step counter during traversal. It flattens nested models. |
| Older imports with multiple groups | 92 | [Legacy converter](../scripts/ldraw/omr-convert.mjs) expands first instances before the parent placement. Repeats enter the parent group. For groups larger than 14 physical pieces, it sorts by bottom or center height and aims for batches of eight. 46 of these kits have more displayed steps than source groups. |
| Newer single-group imports | 23 | Part origin height rounded to a plate increment. A rotated part’s origin can be far from its lowest point. |
| Older single-group imports | 2 | Ferry 311-1 and Helicopter 30181-1 get the legacy height splitting treatment. They are now labeled as inspection layers too. |

[Generated grid models](../public/studforge/js/forge-grid.js) normally use the bottom plate level. Grid connectivity and support repairs apply to the assembled result. They do not establish a feasible insertion path for each step.

[Viewer](../public/studforge/js/viewer.js) condenses the distinct layer values into consecutive display numbers. The [steps panel and booklet](../public/studforge/js/instructions.js) reveal those same pieces in their final positions. A step can show the most common submodel name, but there is no separate action to attach a finished module. The [progress panel](../public/studforge/js/library-progress.js) links to the official instructions. There is no verified mapping between those pages and the viewer.

## What to investigate first

* **Tree House 21318-1.** In the viewer, step 161 places a 2×6 plate (#3795). Step 283 puts a 2×8 (#3034) above it. Step 284 puts two 1×4 plates (#3710) between them. There is no straight vertical insertion path in the displayed state. The packed source `21318 - step245-335.ldr` groups steps 283–284 inside the same detached module. It can be turned over to add those plates, then attached to the tree later. The compact model only retains `main`. The same pattern recurs at step 397. Recovering that boundary is preferable to sorting the whole tree by height.
* **Boutique Hotel 10297-1.** Step 178 combines 14 separate instances of the same six-piece column. Teach one column, request 14 copies, then highlight their individual attachment points. Keep each floor separate until its interior is complete.
* **Brick Bank 10251-1.** Layer 2 contains 301 pieces. The source has one step group. Use the original manual for building while the model remains available for inspection.

Across all kits, 107 have a group with more than 14 inventory pieces, 124 mix submodel IDs within at least one step, and 11 have a step with only visual details. These categories overlap. Repetition, stickers or a deliberate module join can explain such groups.

The [access check](../scripts/studforge/step-access.mjs) flags 20 kits. It checks upright, grid-aligned, plain rectangular bricks and plates for previously placed neighbours immediately above **and** below the same stud. It rounds positions to 0.01 stud to tolerate transform noise. It ignores within-step ordering. Reviewers should check the playback for these kits. A builder may be able to assemble the same parts separately. It cannot detect blocked side insertion, stability, hand clearance, Technic constraints or arbitrary geometry.

### Official booklet spot checks

| Kit | Viewer | Main printed numbering observed |
| --- | ---: | --- |
| [Tree House](https://www.lego.com/en-us/service/building-instructions/21318) | 1,040 | 894 on PDF page 427, file 6294836 |
| [Boutique Hotel](https://www.lego.com/en-us/service/building-instructions/10297) | 329 | 442 on PDF page 285, then separate numbering, file 6442574 |
| [Volkswagen Beetle](https://www.lego.com/en-us/service/building-instructions/10252) | 389 | 211 on PDF page 123, file 6208510 |

These are main number labels in the specified editions. Local substeps and repeated builds can change totals. This comparison establishes a numbering mismatch only. It does not validate individual placements in the manuals.

## Assembly guide pilot

In the Build tab, choose **Open assembly guide** for the three kits below. The guide runs in a separate dialog. It saves a local position by kit and guide revision, leaving the standard timeline, checklist and printable booklet intact. A new guide revision starts fresh. Use the assembly menu to jump to a module. Switch off the amber placement highlight to see the actual colors or isolate the current addition.

| Kit | Pilot check |
| --- | --- |
| Tree House | Start at Cabin 1 and advance once. Turn the cabin over to fit the two 1×4 plates without the rest of the tree obstructing them. Repeat for Cabin 2. |
| Boutique Hotel | Choose Second-floor column ×14. Build one example using the illustrated six placements, repeat it for all 14 copies and advance to see the positions on the floor. The parts list totals 84 pieces. Joining consumes zero. |
| Brick Bank | Start at the baseplate and advance to a small central group. Jump to the vault door, first floor or roof to inspect those independently. Treat the sequence as estimated. |

Run `npm run studforge:guides` after restoring the local packed MPDs. Run `node --test scripts/studforge/assembly-guide.test.mjs` to compare the generated plans with the tracked JSON and check inventory and attachment boundaries. Serve `.mjs` as JavaScript for local testing.

The [source reader](../scripts/studforge/assembly-source.mjs) checks each occurrence against the compact model's part, inherited color and placement transform. The [compiler](../scripts/studforge/build-guides.mjs) preserves source groups, splits large additions into batches of up to eight and emits separate joins. Consecutive instances of the same leaf module can share a demonstration when resolved part and color sequences and handedness match. Renderer-only segments contribute no items to inventory.

The [ordering heuristic](../scripts/studforge/guide-order.mjs) considers unstepped modules with more than eight placements. It checks simple upright rectangular supports, then uses height, proximity and distance from the center. It approximates other contacts and nested modules. Source turns are retained as metadata. Underside cues come from rectangular overlap. No printed steps have been matched, and insertion paths, stability, captive parts and general connector clearance remain unverified. Review these cases before extending beyond the three pilots.

## Recommended delivery order

1. **Preserve assembly boundaries during import.** Capture file paths, occurrence IDs, source step ranges, local transforms and parent attachment transforms before flattening. Preserve both STEP and ROTSTEP boundaries and rotation directives. The current loader handles STEP. Four packed sources contain ROTSTEP, including 928-1. Keep a versioned plan beside the geometry. Reject mismatched mappings when leaf identity or final transforms differ.
2. **Show separate builds.** Start with Tree House. Show the active module by itself on a centered work surface. Support turn-over, repeat and attach actions. Show where to attach it on the parent with a highlighted target. A repeat or attach must never double count inventory. Use the same plan for viewer, checklist and booklet. Test the Hotel columns second.
3. **Use official references when available.** Keep the LEGO link visible. Record the manual edition, page, bag and printed step against reviewed assembly ranges. Allow several viewer steps for one printed step. Verify part and colour matches, transforms and connection order before marking a range matched. Do not infer a match from numbering or embed the original booklet in the app.
4. **Infer only missing or suspect order.** Pilot Brick Bank. Start each module on its stable foundation, chassis or spine. Use connector and support information to constrain the next placements. Require insertion clearance along each legal connector axis. Fit interior detail and captive axles before closing access. Consider reversing a collision-free disassembly for tricky modules, then validate support and stability in the forward direction. Use proximity to the current area and center-out order to choose among equally valid moves. Break large batches into small visible groups. Keep unverified ranges labeled for inspection.
5. **Protect existing progress.** The current checklist keys include the step number. Version the plan and map completed placements by stable occurrence ID. If a plan cannot be reconciled, keep the old plan available. Test that every piece is counted once, all completed placements match the source transforms, and old saves reopen correctly before switching defaults.
