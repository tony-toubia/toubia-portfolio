# Loose parts photo pilot

Open **My Brick Vault → Loose parts → Scan pieces** on the protected test preview. The shortcut is `/studforge/index.html?inventory=scan`. The collection server must report a passkey test checkout mode, or device-only storage must be active on a verified test host with no account service configured. A query string alone cannot enable scanning. Guests use the preview's device storage and signed-in testers use their preview collection. Use disposable inventory.

## Test a tray

1. Place 5–15 plain bricks, plates or tiles on a flat matte sheet. Use a dark sheet for light parts. Keep a clean border and avoid overlaps. Pieces can touch. Leave a gap between similar colors when practical. Face the studs up and include a familiar part to calibrate size.
2. Use bright indirect light, avoid flash and frame the sheet from directly above. Take a photo or choose a saved image. Use a JPG or PNG if your browser cannot decode a phone photo. The pilot accepts images up to 25 MB and 52 megapixels.
3. Compare the rotated outlines with the tray. Tap a piece, set its known size if possible and compare the crop to the catalog. Confirm a suggestion or search by part ID, name and color. Height is hard to see from above. Inspect the side or underside yourself for look-alike parts.
4. Skip shadows and false detections. For a merged pair, choose **Split pair** and tap the two centers. Use **Undo split** before confirming. Mark missed centers by hand. Retake the photo if more than 60 pieces are present. Check for missed pieces before saving. You can go back from the summary.
5. Review counts, choose a bin and condition, then add the entire batch. No new stock is marked for sale. Use **Undo** before the next edit to reverse the batch. Repeat imports from identical decoded pixels are blocked for this collection while the page remains open. A retake or reload can bypass that check.

## Check a physical kit

On a test checklist, **Scan into kit** limits suggestions and searches to individual parts still needed by that copy and inventory version. Start with uncounted pieces. Count figures manually. Extra items can be skipped. Each confirmation reduces the remaining matches. Check the destination and summary before saving. The edit only increases confirmed counts for this copy. It never declares unseen parts missing, changes loose stock or updates a reserved or listed copy. Undo is available until the next edit.

## Scope and validation

- A local image processor estimates background from the four corners, groups neighboring similar colors, tests narrow joins between offset rectangles, looks for repeating studs on strips, fits rotated rectangles and ranks catalog candidates by size, outline and color. It does not infer exact prints, mold variants, transparency, minifigures or complex shapes. The complete parts catalog is searchable in loose mode. Video is future work.
- The scanner keeps a resized frame in memory and drops it when leaving review. A temporary fingerprint guards duplicate saves. No original photo, image crop, file name or fingerprint is sent to the collection service. The existing catalog image setting still governs remote catalog photos. Saving writes standard inventory records through the usual revision check.
- Automated checks in `scripts/studforge/loose-photo.test.mjs` use controlled shapes and the real catalog. Physical testing should cover separate light and dark trays, a rotated tray, shadows, clipped and touching pieces, similar colors, unsupported molds, manual corrections, canceling the camera, duplicate saves and undo. Measure exact ID and color, missed items, duplicates and time per confirmed item against manual counting on the same tray.


- A local Chrome test on the supplied crowded tray went from 10 outlines to 51. Each detected center matched a different manually marked visible center within roughly one stud. The isolated yellow strip ranked 3010 in Yellow first, with 3710 as another possibility. This photo informed development. It is not a held-out test of identification accuracy. The original photo and annotations are excluded from the repository.
