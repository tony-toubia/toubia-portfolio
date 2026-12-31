# StudForge collections

Collections and marketplace pilot · [Product roadmap](studforge-roadmap.md)

## What to try

Open **Collection** in the library or **Parts → Physical collection** in a 3D model. Search for a set number such as 21318. Check the edition, name and inventory version before adding it. Different numbered sets can have the same name.

- **Grid** shows pictures, color swatches, IDs and quantities. Choose **List** for smaller rows. Use the color menu to sort through a pile of a single shade. The number beside each color is the total required in the selected version. You can combine a color with a search or the missing-items filter. Minifigures have their own filter.
- Tap the set image on a detail page to enlarge it. Tap an item photo to inspect its print and adjust the count. **Save & next** saves that line and advances through the filtered items, including those beyond **Show more**. **Skip** leaves the stored count alone. In a missing-items draft, **Apply & next** changes the draft only. **Add partial set** saves the copy.
- **Check color** or **Check ID** flags a reference image that uses another color, an alternate catalog code or a shared picture. Use the listed color, part ID and print to match your piece. Unavailable images leave the labels and count controls usable.
- Tap a part image in **Parts** or **Collection** to inspect the model. Drag to rotate, pinch or scroll to zoom, and use **Flip** to check the underside. In Collection, read the note below the part name before identifying a piece. **Base shape only** means decoration or mold details may be missing. **Short section only** shows a sample so you can inspect the weave or tube ends. Use the listed length and compare markings with **Show catalog photo**. The checklist keeps the catalog photo for these variants when available. Inspecting a shape never changes a part number, color or count.
- **Catalog photos** loads images directly from Rebrickable. Its CDN receives the requested public image paths and ordinary connection details. StudForge omits the page referrer. Counts, locations, sale flags and backups stay outside image requests. Clear this checkbox to stop external image requests. Available local 3D thumbnails still appear. Photo and layout preferences stay in this browser.
- **Compare versions** shows the exact item lines where two inventories differ. Match prints, molds, colors and figures to the physical copy. Tree House has 18 differing lines across two versions with the same required total.
- **List missing items** is for known partial sets. For example, choose Central Perk, search for Chandler and mark the figure missing. Review the draft, then **Add partial set** to record 1,048 owned and one missing. Every other required item is assumed owned. Leave an incomplete count in Start counting if you still need to verify other pieces.
- **Start counting** starts at zero. Enter the quantity you found on each line, or tap **All**. **Finish count** confirms that the rest are missing. Changing a count reopens a partial checklist. **I own all** records a separate, self-reported full copy.
- Use **Manage copy** for location, condition, another copy, a private sale flag, removal or parting out. Removing drops the record. Parting out moves just the assigned items to loose stock. Unmark a sale copy before changing its counts. A partial set needs a finished count and at least one item to be flagged.
- **Loose parts** tracks exact part and color, or one whole figure, by condition and bin. For sale is a subset of that quantity. Use **Duplicates** to find multiples across bins. Two copies of the same set have independent checklists.
- **Move from loose** (or the individual line control) actually removes the assigned quantity from loose stock. New copies only accept new items. A used copy can take either condition. Once assigned, pieces inherit the copy’s condition and location, including when parted out. Check the new copy's location after building from loose.
- **Return items to a bin** in Manage copy moves part of a set back into loose inventory. It preserves the completed or unfinished review state. Entering a lower checklist quantity is a count correction and does not create loose stock. Open any loose lot to move some or all of its unflagged pieces to another bin. Sale quantities stay in the original bin.
- **Undo** reverses the last saved change, including a transfer or import, while the collection dialog is open. The prior snapshot is held in memory for that session only. Closing the dialog or switching accounts ends that undo opportunity. The undo itself checks the saved revision, so a later edit from another tab wins.
- **Missing CSV** is the full shortfall after counting. **Still needed CSV** subtracts currently available loose stock. Use Move first to commit that stock to this copy. Looking at several checklists never reserves it.
- **Shopping list** combines confirmed shortages from the copies you select. It starts with all incomplete, reviewed copies off the sale list. It uses each available loose piece once across the entire selection. New copies have priority for new stock. Used copies take used stock first. Ties follow collection order. Review the proposed bins and destinations, then confirm the move to apply the entire pick list in one save. Recalculate after another tab makes changes.
- **Export all shortages** exports the remaining items for the entire selection, including lines hidden by search or filters. It keeps new-only and either-condition requirements separate. Its `MinimumCondition` column distinguishes a shopping list from a loose inventory import. Previewing and exporting leave all stock unchanged. Individual copies' missing CSVs are independent, so use the combined list for multi-set purchases.
- **What can I build?** considers each candidate independently, scores exact matches across inventories, and shows the closest version per set. Build from loose transfers the matching free stock into a new used copy in a single save. The result can be incomplete.
- **Import & export** offers a full JSON backup and a loose-only CSV. A JSON restore replaces the selected collection after preview and confirmation. CSV adds quantities, including on repeated imports. Keep missing lists separate from owned stock. Back up before clearing site data, moving browsers or moving to a new domain. Browser storage is specific to that origin and profile.

## Marketplace drafts

Open **Marketplace** from the library header or My collection. Drafts stay in this browser, including when signed in. Saving a draft shares nothing and does not reserve stock. A sale flag is independent of a draft. Other people using the same browser profile can access this data.

- **Create listing** uses a specific complete copy or a nonempty partial copy with a finished count. Check the version, included figures and missing lines. Add box, instructions, sticker status and a total asking price. You can also list a quantity from a loose lot or the complete contents of one named bin. Private bin names stay out of the preview. A cover photo is optional. The browser resizes it locally and stores the re-encoded JPEG with the draft.
- **Create bounty** can start with a kit number and version, an exact part and color, a whole figure, a reviewed incomplete copy or the selected copies in Shopping list. For missing items, review the quantities across all lines, including those outside the current search. Choose **All missing**, **Still needed** to subtract free loose stock once across the selection, or **Clear all** to enter a subset. Zero skips an item. New-only quantities stay separate. No move occurs. Set a total USD budget, delivery preference and optional deadline. For pieces, choose a minimum fill and whether to consider substitutions.
- **Preview** the details and **Save draft**. Open a saved draft to edit or delete it. A changed inventory source triggers a warning. Create a new draft from the updated stock. A conflicting edit in another tab blocks a stale save. Close and reopen the collection to reload.
- Device drafts use the separate `market-v1` key in the inventory database. Inventory backups, restores, account copies and undo exclude drafts and cover photos. They do not transfer to another device or domain. Clearing site data removes them.

## Inventory contract

The catalog uses [Rebrickable bulk data](https://rebrickable.com/downloads/) exclusively. Never turn rendered geometry, generated models, free text, estimated prices or LDraw color codes into physical inventory. The displayed snapshot date is the local import date. Review applicable source terms, attribution, branding and commercial redistribution rights before a public commercial launch.

The initial snapshot covers **18,422** numbered sets, **19,839** versions and **89,237** distinct part/color or figure keys. All 251 bundled 3D references resolve to 250 physical set numbers. Alternate model 4917-1-bird belongs to 4917-1.

The kit Parts lists cover 3,440 distinct piece IDs and 190,069 placements with local geometry, including procedural baseplates. The separate Collection check counts required individual pieces in each supported retail inventory version once. It excludes 16,626 whole-figure keys, optional spares and generated cable segments. The audit includes sticker sheets and parts with unspecified colors. Use the [piece coverage command](../scripts/studforge/README.md#single-piece-inspection) to refresh the figures and export missing combinations as JSON and CSV.

Opening Collection loads a compressed model index. Visible thumbnails and inspection requests fetch just the relevant geometry. The browser shares concurrent pack requests and caches up to five decoded packs. The [piece credits](../public/studforge/data/collection/credits.md) include source and license indexes.

| Inventory scope | Matched part/color pairs | Labeled shape or sample | No 3D | Pieces with a 3D view by quantity |
| --- | ---: | ---: | ---: | ---: |
| Latest inventories for the 250 library sets | 8,351 | 102 | 189 | 186,462 of 186,718 |
| All 19,839 catalog inventories | 41,245 | 9,703 | 21,663 | 4,817,957 of 4,886,857 |

Of 35,969 distinct physical part IDs, 16,979 lack geometry in all colors. Eight additional IDs have both supported and unsupported colors. The 21,663 missing combinations include 4,563 sticker sheets, of which 126 occur in the latest library inventories. The library has 60 other part IDs without a preview. The [community preview report](../scripts/studforge/README.md#community-previews) tracks the 144 newly supported IDs separately so their limitations stay visible. These are catalog snapshot totals, independent of any user's saved collection. A model match is an identifier and geometry check. It does not certify every physical manufacturing detail.

The image index has paths for **17,936** sets, **69,376** part/color combinations and **15,363** whole figures. All required items in 16,889 inventory versions have an image path. These totals measure catalog coverage. Individual URLs may become unavailable. Image paths are keyed independently of inventory fingerprints, so changing a photo never modifies a saved copy. Only the displayed cards request images. The viewer falls back from resized images to originals, then to a local set preview or text.

The generator accepts direct, numeric retail inventories with resolvable identifiers. It excludes bundles, unknown colors, nonpositive lines and count mismatches. 334 candidate versions failed validation in this snapshot. Required piece quantities plus the component counts of the figures must equal the source set total. Optional spares are excluded. Count an intact figure once and never also count its components. Central Perk 21319-1 has 1,049 checklist items including seven whole figures, plus 40 optional spares. Tree House 21318-1 has two supported versions with 3,025 items each and different requirements. A matching total alone cannot identify a version.

- The `studforge-collection/1` document stores copies and loose lots with stable IDs. A copy pins the set number, inventory ID and fingerprint of sorted item/quantity pairs. Bin and condition are private. The optional `reviewed` flag distinguishes confirmed shortages from uncounted items.
- Opaque identifiers `p:3001:0` and `f:fig-006447` use the Rebrickable namespace. Preserve case, printed variants and color 0 (black). Color 9999 is its own catalog value. No wildcard colors, conversions or substitutions are inferred. The loose search covers items that occur in at least one supported required inventory.
- Each assigned quantity is positive and bounded by its exact requirement. Loose quantities are whole numbers from 1 to 1,000,000 with sale between zero and quantity. Availability equals loose quantity minus sale quantity. There is no second editable total. A copy never contributes to loose availability. The owner can correct self-reported counts, which are not evidence of ownership.
- A write clones the current document, applies a change, validates all counts and IDs, commits against the expected revision, then updates the view. Stale writes fail. Reopen before retrying. A corrupted record or incompatible inventory blocks editing and offers a recovery download. Preserve earlier versions and provide a user-reviewed migration when refreshing the data.
- Limits are 2,500 copies, 25,000 lots and 3,500,000 bytes of compact UTF-8 JSON. Import files are capped at 4 MiB. Rebrickable-style CSV accepts `Part,Color,Quantity` or `part_num,color_id,quantity`. Figures use their fig- ID and a blank color. StudForge loose CSV adds `Condition,Sale,Location`. The entire import fails on any invalid row. JSON preserves stable IDs. CSV groups by key, condition and location.
- Sale flags are private. Only a separate, confirmed publishing action creates a member listing. A listing locks its source record until withdrawn or expired. Transfers and payments are outside the pilot.

## Development and verification

Run `npm ci` with Node 22+, then `npm run dev` and visit `/studforge`. The device implementation uses IndexedDB and needs no account configuration. Use HTTPS or localhost for secure browser APIs. The collection loads the catalog and manifests on first open. When photos are enabled, it requests the optional `images.json.gz` separately and checks the catalog revision. Static previews also work without the optional account API.

To regenerate in a review branch, put `sets`, `parts`, `colors`, `inventories`, `inventory_parts`, `inventory_minifigs`, `inventory_sets` and `minifigs` bulk CSVs with the `.csv.gz` extension in `.cache/studforge-inventory`. Keep all three generated files together, check the coverage report and update the dataset cache key in `collection.mjs`. Compare retained IDs and fingerprints against the previous snapshot before replacing it.

```powershell
python scripts/studforge/collection-catalog.py .cache/studforge-inventory 2026-12-28
npm run studforge:test
npm run build
```

The Node suite checks all manifests, the library mapping, version comparison, known shortages, quantity conservation, condition and sale exclusions, multi-set allocation, undo, CSV/JSON validation, concurrency and the Next account route with a simulated auth provider. Run `psql -X -v ON_ERROR_STOP=1 -f scripts/studforge/collection-db-test.sql` against a fresh disposable PostgreSQL database with role creation rights. It creates test-only auth objects, exercises real policies, checks two owners and revision enforcement, then rolls back. Do not run the test harness against a hosted project.

## Cloudflare D1 pilot

Use the stable address for the environment. Production signups require a one-time invitation. Production and preview have separate accounts, passkeys, data and browser storage. To bring an existing collection across, export a JSON backup at its original address and review the import at the destination. Use sample data while testing.

1. Open **My collection → Sign in** in a current browser. Enter your invitation code if prompted and choose **Create a passkey**. Save the passkey with a synced manager. Sign in with that passkey on another device at the same address. The device lock stays on your device. Production has no email recovery or second credential. The [test membership preview](studforge-members.md) supports spare passkeys and one-use offline recovery for ordinary accounts. Keep a separate backup.
2. Start with an empty cloud collection or choose **Copy device collection** once before the first save. Only stock is copied. Sign out to switch back. There is no automatic merge between local data, accounts or origins.
3. Mark a counted copy or a loose quantity for sale. Save and reopen its listing draft. Check the photo, notes and shortages, then choose **Publish listing** and confirm. Anyone with a signed-in account on this hostname can see those details for 30 days. Keep names, addresses and contact details out of the photo and text. Other stock, private bins and account IDs are excluded.
4. Use **Marketplace → Browse member listings** in a second account to place or release a 15-minute hold on the entire offer. Refresh to see other members' changes. A seller can withdraw when there is no current hold. Deleting a local draft does not withdraw a listing. After withdrawal, adjust the sale flag separately. Mixed bins remain private drafts. Test checkout is optional on an isolated test database.

### Sprint 3 bounty board

- On the protected preview, sign in, save a bounty, reopen it and choose **Post bounty**. Review the exact items, terms and notes before confirming. A missing-list post exposes only the selected quantities and a title. Other entries, bin details and the source copy IDs stay private. No money is collected. Close a fulfilled or outdated request under **Bounty board → My requests**. Edits to a local draft cannot change a posted request.
- A post lasts up to 30 days, ending sooner if its deadline passes at midnight UTC after the selected date. Change a post by closing it and posting again. The server checks the collection revision and prevents duplicate active requests with the same inventory details.
- **I can fill** filters the pages loaded so far by minimum fill. Exact part and color IDs or whole figures are required. New-only lines use new stock first. Flexible lines use remaining used stock before new stock. Matches exclude for-sale quantities and pieces inside owned kits. Whole-kit requests check a complete, unlisted copy of the requested inventory version and condition. Each match uses your last loaded inventory independently. Reopen your collection after making changes on another device.
- Review saved bounties and incomplete listings for a private list of bin picks and remaining gaps. A match moves no stock. Reserved quantities stay out of new matches.
- Apply `db/studforge/d1/0002_bounties.sql` before enabling Sprint 3. Test with two accounts and verify that closing a post removes it from the board. Only the requester can close a post. Expired rows are pruned when the next post is created.

### Sprint 4 private offers and reservations

- In **Marketplace → Bounty board → I can fill**, open a request and choose **Make an offer**. Enter the item price in USD. New requests use US shipping with a separate quote. Check each quantity, condition and private bin before sending. Single-part requests allow smaller quantities down to the stated minimum. Missing lists offer all matching pieces up to the requested counts. Kit offers cover one exact complete copy.
- **My offers** has Received, Sent and Reserved views. Refresh to pick up changes from another member. Requesters can accept or decline. Suppliers can withdraw a pending offer and send a revised one. One pending offer is allowed per supplier per bounty. Only the two members can see its terms. The requester sees combined item totals by part, color and condition. Bin names and stock IDs stay private.
- **Accept & reserve** checks the offered sources again. One offer can hold the bounty at a time, including a partial fill. Other offers remain pending. The hold ends after 24 hours or at bounty expiry, whichever comes first. Either member can release it. A released or expired offer cannot be accepted again. Closing a bounty removes its offers and is blocked during an active reservation.
- Held pieces still belong to the supplier and remain in their counts. Build suggestions, pick lists and new matches skip held units. The server rejects conflicting changes even from older tabs or backup restores. Refresh My offers or reopen the collection after another member makes changes. No payment, address sharing, substitution or transfer is included.
- Before deploying the new server, apply `db/studforge/d1/0003_offers.sql` to the target D1 database after `0002_bounties.sql`. Verify two separate accounts can send, review, accept and release an offer. Check that the supplier cannot remove held stock or accept their own offer. To roll back the app, release active holds first and keep the additive schema in place.

### Sprint 5 private negotiation and fulfillment

Open **Marketplace → My offers → Your turn** to see incoming proposals and replies. Open **Previous terms** for the history. The person receiving the current terms can accept, counter or decline. The last sender can withdraw. Each of up to 12 counters can change the item price. A different quantity, item or condition needs a new offer. An old tab cannot accept a price it has never shown.

The following describes earlier shipping agreements. New reservations use [Sprint 6 test checkout](studforge-checkout.md) when enabled. Old pickup holds can be reviewed or released.

| Action | Who | Inventory and timing |
| --- | --- | --- |
| Accept & reserve | Recipient of the latest terms | One accepted offer per bounty. Reserve for up to 24 hours, capped by bounty expiry. |
| Mark packed | Supplier | Holds the same stock for seven days from this step, even past the public deadline. Either member can release before handoff. |
| Confirm shipment or handoff | Supplier | Deducts the exact pieces or copy once and closes the whole bounty. A partial fill needs a new bounty for the remainder. A listing that locks the same lot must be withdrawn first. |
| Confirm receipt | Requester | Check the items before confirming. Add them to the correct copy or bin manually to prevent double counting. |

The supplier may enter a carrier and tracking number together for shipping. Only the two participants see this information. The timeline records what members confirmed. It does not query carriers. No checkout, shipping addresses, contact exchange or dispute resolution is included. The private history is visible for 90 days from handoff or receipt. Expired rows are eligible for cleanup on subsequent bounty creation, so this is a visibility period, not a scheduled deletion guarantee.

Apply `db/studforge/d1/0004_fulfillment.sql` after `0003_offers.sql` in each target database before deploying this server. Active old holds keep their deadlines and have an unknown acceptance time. Verify two accounts can negotiate, reject stale terms, pack, dispatch once and confirm receipt. Check the supplier revision, private tracking and unaffected bins. Keep the additive schema on rollback. Reconcile any active or handed-off offers first. Older clients cannot finish these orders.

Apply `db/studforge/d1/0015_handoff_arrays.sql` to databases using `0004_fulfillment.sql`. It replaces the dispatch trigger so SQLite preserves the copies and lots as JSON arrays when stock changes hands. It leaves existing rows unchanged and can run without the optional test checkout migrations.

### Sprint 6 US test checkout

See the [test checkout guide](studforge-checkout.md) for a local role-switching demo, the optional test database migration, seller fee examples, and provider sandbox setup. New offers and counters exclude shipping. Review old drafts before posting. No production payments or real labels are enabled.

### Operator notes

- Apply `db/studforge/d1/0001_market.sql` and `db/studforge/d1/0001_invites.sql` to a dedicated D1 database for each environment. Configure server-side `STUDFORGE_D1_ACCOUNT_ID`, `STUDFORGE_D1_DATABASE_ID`, `STUDFORGE_D1_ORIGIN` (exact HTTPS origin without trailing slash) and sensitive `STUDFORGE_D1_TOKEN` separately in Production and on the protected preview branch. Use distinct tokens and databases. Use Account → D1 → Edit for the single account. The permission covers that account's D1 databases. Rotate before token expiry and redeploy. No Worker or R2 credentials are needed.
- For a production invite, generate a random 24-byte base64url code in a trusted local tool. Store only its SHA-256 hex digest in `sf_invites.token_hash`, with a fresh random UUID in `owner`, the exact production origin and a Unix expiration time. Give the code directly to its intended recipient. Never put it in a URL, issue or commit. The account creation trigger consumes the invitation atomically. Cancelling registration leaves the code usable until expiry.
- Keep preview protection enabled. WebAuthn credentials are bound to the hostname. A new public domain needs its own enrollment plan. Challenges last three minutes and are consumed once. Session cookies last up to 30 days. Signing out revokes the current session.
- The API validates inventory against the catalog and uses a revision-checked write. SQLite triggers maintain stock and prevent edits to listed copies or lots. A listing is a snapshot rebuilt by the server. Each inventory source has at most one active offer. A conditional write grants the hold. Expiry is checked on access. Cloud collections are capped at 1.8 MB. Device backups allow 3.5 MB.
- Monitor [D1 usage](https://developers.cloudflare.com/d1/platform/pricing/) and [limits](https://developers.cloudflare.com/d1/platform/limits/). Photos are resized and re-encoded. Production hides expired or withdrawn listings and retains them. Review [test membership and privacy controls](studforge-members.md) before any production rollout.
- Test with Node 22.13+ using `node --test scripts/studforge/market-d1.test.mjs scripts/studforge/collection-route.test.mjs`. The tests use local SQLite, disposable credentials and the real verifier.

## Alternative email account setup

The earlier Supabase adapter supports private inventory only. The D1 preview runs independently. Leave both providers unset for device-only mode.

1. Choose a dedicated StudForge Supabase project. Leave the environment variables empty for the local-only edition. Avoid sharing another product’s authentication tenant or keys.
2. Apply the reviewed migration under `db/studforge/supabase/migrations` to the dedicated project. Check database advisors and confirm two accounts cannot view or edit each other's rows. The project uses one owner-scoped JSONB row per collection, optimistic revisions, restricted column grants and row-level security.
3. Enable email OTP. Use the numeric `{{ .Token }}` in the email template and configure a sender. Review [passwordless email](https://supabase.com/docs/guides/auth/auth-email-passwordless), [SMTP](https://supabase.com/docs/guides/auth/auth-smtp), signup limits, abuse controls, deletion and privacy before public use.
4. Configure `STUDFORGE_SUPABASE_URL` and `STUDFORGE_SUPABASE_PUBLISHABLE_KEY` server-side. Use only the publishable key. The Next route scopes HttpOnly auth cookies to `/api/studforge/collection`. It validates the owner and inventory before saving. No service role is used. The designer password remains independent.
5. Test real email delivery, two devices, sign-out, concurrent edits and session refresh in a preview. Users may explicitly copy device stock to a never-saved account once. Sign-out returns to the independent device collection. There is no background merge.
6. For a dedicated hostname, attach the approved address to the portfolio deployment and set `STUDFORGE_HOST` to the bare hostname. The root then serves StudForge. Existing `/studforge` links remain available. Export local data before switching origins.
