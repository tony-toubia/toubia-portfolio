# KC Gridiron crown mount

Choose **Brick kit** for the all-brick helmet and KC badge (`v=0`). On a phone or tablet, tap the yellow selector to choose a player. On a wider screen, use the player buttons. Changing players keeps the pose and helmet choice. The chest tiles, printed head, parts list and guide follow the selected player. The helmet and head are independent, inspectable custom parts. Only catalog parts contribute to the buying estimate.

| Player | Jersey | Bare head | With helmet | Head print |
| --- | --- | --- | --- | --- |
| Patrick Mahomes | 15 | `v=1` | `v=2` | `kc-head.stl` |
| Travis Kelce | 87 | `v=3` | `v=4` | `kc-kelce.stl` |
| Kenneth Walker III | 9 | `v=5` | `v=6` | `kc-walker.stl` |

All three use `kc-shell.stl` and `kc-fit.stl`. Keep the variant numbers stable for shared links. Jersey numbers follow the [Chiefs roster](https://www.chiefs.com/team/players-roster/).

## Try the fit

1. Open KC Gridiron, select a player, and choose **+ Helmet**. Remove the shell or inspect it from below in Parts to see the key.
2. Under **Joints → Print the head & helmet**, download **Fit test**. Slice the STL in millimeters at 100%. Separate the two tabs at the thin web and try the key in the recess. The key should seat face to face without forcing it and resist twisting. Verify retention before printing the large parts.
3. Use the same material, process and orientation for the mating features where possible. Check for support remnants, resin shrinkage or first-layer expansion. The coupon is a starting point. The complete shell is heavier and the inside roof may print differently. The files are single-material geometry. The viewer adds color and decals.
4. Fit the head to the 2 × 4 neck plate. Hold the head while lowering the helmet with the facemask pointing toward the jersey number. The square can seat at quarter turns, so align it before pressing down. Turn the neck at its turntable.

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

Use Node, Python, NumPy and manifold3d 3.3.2. From the repository root run `python scripts/studforge/gridiron-print.py`, then `node --test scripts/studforge/gridiron.test.mjs scripts/studforge/viewer-render.test.mjs`. The Python generator reads the actual sculpt primitives from Three.js, closes and fuses them, cuts the sockets, tests sample heights along the insertion path, checks a misaligned key and verifies paired edges after STL conversion. The shell in the viewer uses the actual STL, with the faceguard triangle count stored in its header. Preserve the header and ordering when replacing that file. Bump the asset query versions on changes.

For new players, add a pair of variant numbers, a unique head part, finish, file and jersey pattern to `gridiron.js`. Keep the neck origin and crown interface in `gridiron-head.js`. Leave space for the key through all hair layers. Run the generator for all players and check the fit physically before promising retention. The homepage still uses its original artwork.
