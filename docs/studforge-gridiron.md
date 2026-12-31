# KC Gridiron display and printable equipment

Choose **Brick kit** for the all-brick helmet and KC badge (`v=0`). On a phone or tablet, tap the yellow selector to choose a player. On a wider screen, use the player buttons. Changing players keeps the pose and helmet choice. All variants share the 11 joints and four presets. The chest, back, sleeve numbers, display board, nameplate, parts list and guide follow the selected player. Only catalog parts contribute to the buying estimate. Verify colors and availability before ordering.

The brick kit uses 1,099 catalog pieces including the field and support. The editable `kc-gridiron.mpd` has a separate field submodel and a helmet built from stock parts. Its 98 stages plus five module joins make 103 guide steps. The player versions substitute a sculpted head, two printed gloves and the laced football. A fifth custom part is the optional helmet. There are 97 guide steps with the bare head and 99 with the helmet. Piece counts include the complete stand.

| Version | Without helmet | With helmet |
| --- | ---: | ---: |
| Mahomes | 979 | 980 |
| Kelce | 981 | 982 |
| Walker | 967 | 968 |

| Player | Jersey | Bare head | With helmet | Head print |
| --- | --- | --- | --- | --- |
| Patrick Mahomes | 15 | `v=1` | `v=2` | `kc-head.stl` |
| Travis Kelce | 87 | `v=3` | `v=4` | `kc-kelce.stl` |
| Kenneth Walker III | 9 | `v=5` | `v=6` | `kc-walker.stl` |

All three use `kc-shell.stl` and `kc-fit.stl`. Keep the variant numbers stable for shared links. Jersey numbers follow the [Chiefs roster](https://www.chiefs.com/team/players-roster/).

## Display and uniform

The foundation is 36 × 24 studs. Bind the plate seams before adding the turf and sidelines. The scoreboard stands behind the left sideline. Its digits are individual tiles. A Technic column behind the legs connects to the waist and carries the figure through changes of stance. Keep the feet free. Support the waist by hand while moving the legs until load and stability are proven.

The chest uses colored tiles. For the other graphics, open **Joints → Print parts & labels** or **Print tile labels** in the brick kit. Download the SVG for the selected player, print at actual size on white label stock and measure the 50 mm reference. Cut each tile separately. The first four labels go across the black rail from left to right. Use the next six on the back in reading order, then the collar badge and two sleeve numbers. The label backgrounds approximate the brick colors. The pieces can be swapped independently.

## Try the fit

1. Open KC Gridiron, select a player, and choose **+ Helmet**. Remove the shell or inspect it from below in Parts to see the key.
2. Under **Joints → Print parts & labels**, download **Fit test**. Slice the STL in millimeters at 100%. Separate the two tabs at the thin web and try the key in the recess. The key should seat face to face without forcing it and resist twisting. Verify retention before printing the large parts.
3. Use the same material, process and orientation for the mating features where possible. Check for support remnants, resin shrinkage or first-layer expansion. The coupon is a starting point. The complete shell is heavier and the inside roof may print differently. The files are single-material geometry. The viewer adds color and decals.
4. Fit the head to the 2 × 4 neck plate. Hold the head while lowering the helmet with the facemask pointing toward the jersey number. The square can seat at quarter turns, so align it before pressing down. Turn the neck at its turntable.
5. The six studs on each glove fit the underside of the corresponding 2 × 3 wrist brick. Align the two sockets on the football with the two studs on the outside of the right palm. Check the fit before loading the wrist. The glove files are `kc-glove-left.stl` and `kc-glove-right.stl`. The textured ball and laces form one part in `kc-football.stl`.

## Design dimensions

All values below are in millimeters. The common origin is the underside of the neck plate socket. The crown uses a nominal [LDraw stud](https://library.ldraw.org/documentation/ldraw-file-format/ldraw-file-format-specification) and a custom rounded-square locating key.

| Feature | Dimension |
| --- | --- |
| Recess floor above origin | 70.32 |
| Recess width × depth | 8.96 × 2.56 |
| Center stud diameter × height | 4.80 × 1.60 |
| Distance from stud tip to rim | 0.96 |
| Key width | 8.48 |
| Key clearance per side | 0.24 |
| Socket diameter × depth | 4.96 × 1.92 |
| Socket radial clearance | 0.08 |

The printed parts target a slip fit. Retention, neck clutch, tolerance and balance still need physical testing. The small clearance allows some play. For a different printer, adjust the `bore` and `gap` parameters after measuring the coupon.

## Regenerate and verify

Use Node, Python, NumPy and manifold3d 3.3.2. From the repository root run `node scripts/studforge/gridiron-export.mjs`, `python scripts/studforge/gridiron-print.py`, then `node --test scripts/studforge/gridiron.test.mjs scripts/studforge/viewer-render.test.mjs`. The Python generator reads the actual sculpt primitives from Three.js, closes and fuses them, cuts the sockets, tests sample heights along the insertion path, checks a misaligned key and verifies paired edges after STL conversion. The viewer loads the actual shell, gloves and ball from their STLs. Their headers record how many final triangles belong to the faceguard, cuff or laces. Preserve the header and ordering when replacing a file. The generator checks the two-stud interface with the ball seated and offset. The joint tests use nominal bounds to check the field, limbs and equipment in sampled positions. These checks do not simulate friction, flex, mass or print tolerances. Bump the asset query versions on changes.

For new players, add a pair of variant numbers, a unique head part, finish, file and jersey pattern to `gridiron.js`. Keep the neck origin and crown interface in `gridiron-head.js`. Leave space for the key through all hair layers. Run the generator for all players and check the fit physically before promising retention. The homepage still uses its original artwork.
