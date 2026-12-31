# KC Gridiron crown mount

The builder supports the brick helmet (`v=0`), the resin head (`v=1`) and the same head wearing the slip-on shell (`v=2`). The shell and head are independent, inspectable custom parts. Only standard catalog parts contribute to the buying estimate. The number 15 panel stays with the resin options.

## Try the fit

1. Open KC Gridiron, select Mahomes, and choose **+ Shell**. Remove the shell or inspect it from below in Parts to see the key.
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

For new head sculpts, keep the neck origin and crown interface in `gridiron-head.js`. Leave space for the key through all hair layers, and rerun clearance tests before claiming compatibility. Only the Mahomes head has a 3D sculpt in the builder today. The other two figures on the homepage are still artwork.
