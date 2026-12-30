# StudForge product roadmap

[Private collections](studforge-collections.md), [marketplace drafts](studforge-collections.md#marketplace-drafts) and a [protected D1 pilot](studforge-collections.md#cloudflare-d1-pilot) are implemented. Public commerce remains a proposal. No partners, fees or launch dates have been agreed.

**Promise** — Find out what you own, what you can build, and what it would take to finish a set. Start with people rebuilding incomplete sets. Give collectors, families and local shops a reason to use the tool before buyers and sellers arrive.

## Phase 1 · Private collections

- Make Collection accessible from the unified library and from a model. Support multiple copies, condition, location, inventory versions, exact loose parts, minifigures, confirmed shortages, sale flags, duplicates, backups and build suggestions.
- Tested with sample data for both Tree House inventories, Central Perk missing one figure, and bins shared by multiple sets. Verify with physical samples next. Measure count corrections and time to a usable missing list. A seller's percentage complete must never hide which pieces are missing.
- Keep device storage available alongside optional cloud accounts. Test passkey sign-in, multi-device access and backup recovery on the devices people use while sorting.
- Before adding transactions, validate catalog licenses and commercial use, implement export/deletion and privacy support, and measure first set added, completed counts, missing lists saved and return visits. Collect minimal aggregate data with consent.

## Marketplace Sprint 1 · Private drafts

The Marketplace tab supports previewing and saving offers and requests on the same device. A draft captures the selected copy, loose lot, named bin, missing list, whole kit or exact part. Drafts are separate from member listings.

## Marketplace Sprint 2 · Protected pilot

- Optional passkey accounts and private, revision-checked inventory use Cloudflare D1 with separate databases for the protected preview and invite-only production pilot. Users can copy local inventory into an empty cloud account. Existing device data stays intact.
- Members can publish a counted complete or partial set or a quantity from one loose lot for 30 days. The server checks the sale flag, catalog, stock and owner. Other members can hold an offer for 15 minutes. Active listings lock their inventory source. No money or goods change hands.
- Next, test physical passkeys and recovery, review free-tier usage, harden abuse controls and privacy, and design deletion and moderation. Then extend the same inventory guarantees to mixed bins, public bounties, fill suggestions, seller responses and accepted allocations. Keep checkout out until the transaction design below is validated.

## Marketplace Sprint 3 · Bounty board and private matches

- Members can explicitly post a whole kit, exact part or figure, or selected lines from reviewed shortages to the protected preview. A requester can close a post. The board expires it at the deadline or after 30 days.
- Match available loose stock or a complete kit locally. Show exact fill, remaining quantities and the private bin list. The same check on partial listings helps buyers assess whether they could finish a kit. Counts are independent estimates for each request.
- A private match alone creates no obligation or stock transfer.

## Marketplace Sprint 4 · Private offers and reservations

- A supplier can review exact matches and quote a total with delivery. The requester can accept an offer, reserve that bundle for up to 24 hours or decline it. Either party can end a reservation. See the [collection guide](studforge-collections.md) for pilot and migration instructions.
- Pilot one active offer per bounty. Check how often partial fills need multiple suppliers before adding split orders. No payment or transfer happens on acceptance.

## Marketplace Sprint 5 · Negotiation and fulfillment

- In preview, members can counter the total and allowed delivery method, review earlier terms and see who needs to respond. A reservation gains a fulfillment timeline with supplier packing, shipping or pickup and requester confirmation. See the [collection guide](studforge-collections.md#sprint-5-private-negotiation-and-fulfillment).
- Before wider access, prioritize private coordination, abuse reporting, dispute handling, recovery, stock reconciliation and a privacy review. Test partial-fill follow-up, a reviewed receipt-to-bin flow and notifications before adding fees. See the [experience review](studforge-ux-review.md).

## Marketplace Sprint 6 · US test checkout

- [Run the checkout demo](studforge-checkout.md) or use two private test accounts. New quotes are for items only. The seller selects a parcel and reviews proceeds, the buyer approves the total, and the paid test order unlocks the seller’s QR and print options. No production checkout or stock deduction.

## Marketplace Sprint 7 · Delivery review in test mode

- The local demo and protected preview show simulated transit and delivery, buyer review of the agreed items, an issue hold with retained history, and buyer approval before any new seller payout. No real shipping or stock movement. See the [delivery walkthrough](studforge-checkout.md#test-delivery-and-review).
- The test pilot supports pre-scan cancellations, full payment refunds, unused label refunds, independent review, in-app notifications and a paired inventory journal for listings and accepted bounty offers. The local demo has a dedicated reviewer. See the [resolution walkthrough](studforge-checkout.md#cancellations-disputes-and-test-inventory).

## Marketplace Sprint 8 · Test readiness

- [Payment reconciliation](studforge-checkout.md#sprint-8--test-payment-reconciliation). Signed Stripe events and manual receipt checks can refresh existing test refunds and bank payouts, including a late failure after closure. Seller estimates and payout details stay private. A failure needs review and cannot start a second payment.
- The isolated receiver verifies signed test events and queues updates for the next authenticated order check. Both the platform refund and the connected account payout destinations received signed test updates. The test preview remains protected.
- The test pilot adds seller reminders and receipt balance checks, validation of fixed US addresses, test tracking lookups, shipping exceptions, and private dispute photos with automatic expiry. See the [test walkthrough](studforge-checkout.md#tracking-evidence-and-balances).
- Before a paid pilot, enable and verify Shippo signing, reconcile monthly statements, review taxes and seller requirements, establish support and moderation policies, and test recovery, privacy and abuse controls. Real payments, postage and permanent stock changes need a separate launch decision.

## Marketplace Sprint 9 · Seller operations in test mode

A seller should be able to explain a month of test orders, identify problems and get help before a paid pilot.

- **Implemented** — [Monthly test sales](studforge-checkout.md#sprint-9--my-test-sales) for listings and bounties, payment details, a full-month CSV and a **Needs attention** filter. Track quotes, buyer refunds, checked processing fees and bank payouts separately.
- **Implemented in test mode** — [Monthly Stripe activity, reversal handling and support](studforge-operations.md). Verified buyer feedback, seller standards, independent enforcement and appeals are available in the pilot. Platform access and recovery require separate finance enrollment.
- **Before a paid pilot** — Approve eligibility, claim deadlines, hold duration, appeals, refunds, return costs and a loss reserve. The [proposed buyer protection terms](studforge-operations.md#proposed-protection-before-taking-real-money) are planning assumptions.
- **Exit test** — Work through a month spanning a refund in the next period, a failed bank payout, missing fee data and a disputed delivery. A seller and an authorized support reviewer should each be able to explain the discrepancy, resolve the test case once and leave a trace. Never initiate a payment from a report.

## Marketplace Sprint 10 · Test membership and safety

- [Recovery, moderation and privacy controls](studforge-members.md) are implemented for the test checkout environment. Members can register backup passkeys, revoke lost keys, sign out other sessions and report listings, bounties or received offers. Ordinary members can also save a single-use recovery code. Independent staff can review and hide reported posts, pause new deals and handle appeals.
- Remaining before broader access includes physical-device validation, out-of-band security notices, staff enrollment and training, handling coordinated abuse, and policy review for retention and account deletion.

## Marketplace Sprint 11 · Fulfillment and inventory in test mode

- [Test receipt inventory](studforge-checkout.md#review-test-inventory) lets both members review, apply and undo their own practice counts. Tests cover incomplete kits, multi-lot offers, repeat taps, refunds and competing claims. Shipping checks reject stale and ambiguous parcel scans at the point of use.
- [Test returns and shipping](studforge-returns.md) now cover private US presets, buyer requests before acceptance, seller review, return labels, separate tracking and full refunds. Optional stock updates run independently on successful exchanges. The receiver handles both directions. Verification with Shippo-issued signatures still needs account activation and a portal sample. Real addresses, payments and postage stay disabled.

## Proposed path to a small US pilot

The sprint count is a planning estimate. The last milestone is a go/no-go review with separate approval required to move real money or mail a parcel.

| Sprint | Outcome | Verification before a paid pilot |
| --- | --- | --- |
| 10 | Safer membership and support | Complete the [physical-device checklist](studforge-members.md#physical-device-acceptance-check) and review the remaining privacy controls. |
| 11 | Fulfillment and inventory | Verify the signed Shippo test notification and rehearse the return on separate devices. Review privacy, retention and expired holds before any use of real addresses. |
| 12 | Pilot rehearsal and business review | Exercise the full workflow with a small invite-only group in test mode. Review seller eligibility, tax handling, pricing, catalog rights, dispute policy, monitoring, security and rollback with the appropriate advisers. |

Provider setup and business reviews can extend this schedule. Multi-seller fulfillment, a public launch, camera counting and shop subscriptions remain separate growth work.

## Construction and physical testing

The [engineering pilot](studforge-engineering.md) covers local pattern extraction during import, selected LEGO booklet links, design checks, a local support model and opt-in notes about real builds. Check completed prototypes with real pieces before using these observations to recommend designs for purchase. Keep practice inventory, build notes and seller listings separate.

## Camera-assisted counting · Photo pilot

[Photo review](studforge-photo-inventory.md) covers loose stock and an individual kit checklist in test mode. Start with 5–15 pieces. A local image processor suggests common shapes and colors, with explicit review and one reversible save. Verify on physical devices before expanding. Video remains a proposal.

### Next steps

Compare loose and kit-specific counting. [Brickit](https://apps.apple.com/us/app/brickit-your-brick-collection/id1477221636) illustrates the spread-and-scan interaction. For StudForge the test is whether reviewing suggestions beats manual entry without losing exact part, print, color or figure identity.

1. Start with 10–20 loose pieces separated on a matte, contrasting background under diffuse light. Show a top-down framing guide and allow a second view for ambiguous molds. Keep images local and transient. Evaluate on-device detection and matching first. Any future hosted model comparison would require a separate opt-in before uploading a photo.
2. Mark each detected piece once. Rank candidates from the selected catalog inventory, allow unknowns and flag overlapping pieces. Compare a general vision model with a specialist part matcher on the same labeled trays. Include distractors, look-alike colors, printed tiles, nearly identical molds and figures. A plausible render alone cannot establish an exact match.
3. Show crops, candidate catalog photos and quantities. Confirm, correct, skip or retake before changing anything. Guard against repeated shots, counts exceeding a requirement and double counting a whole figure and its components. Save accepted rows together with undo. Never automatically create or update a listing or bounty.
4. Measure exact ID and color precision, missed and duplicate pieces, corrections, time per accepted item, latency and memory on real phones and tablets. Compare against manual counting on the same trays. Expand to unknown mixed bins only if review saves time and protects accuracy.

### Loose pieces and guided video

Extend **My collection → Loose parts → Scan pieces** to offer two goals. **Check a kit** narrows matches to the selected inventory. **Catalog loose parts** creates draft lots for a chosen bin. Keep an “unknown” tray for later identification. An absent piece in a photo never proves a kit is missing it.

Show this checklist before capture and keep a sample tray visible in the guide.

- Spread 10–20 pieces in one layer with a stud or two of clear space around each. Separate stacks and keep fingers and other objects out of frame.
- Use a plain matte surface that contrasts with the pieces. Use a darker sheet for white parts. Use bright indirect daylight or a diffused lamp. Turn off flash and avoid glare, colored lighting and hard shadows.
- Keep the whole tray within the border. Start directly overhead with studs or prints visible. Hold still until focus locks. Prompt for a closer shot of any blurry, clipped, touching or reflective pieces.
- For a 3–5 second video, keep the pieces stationary and tilt slowly toward one side while keeping the entire tray in frame. Start with the sharpest overhead frame. Match each crop across the other frames for additional evidence. Never sum frame counts. If tracking breaks or pieces move, request a retake or manual review.

Give each object a numbered outline. Pair the photo crop with catalog images, part number, print and color candidates. Offer **Confirm**, **Change**, **Skip** and **Reshoot**. Display a final count by piece and color, a destination bin and one reversible save. Make camera use optional, support a photo upload, process frames locally by default and discard raw media after review. Test video against a single photo for precision, duplicate rate, battery use and review time before making it a default.

## Phase 2 · Listings and matching

1. Allow adults to publish a specific physical copy, loose lot or mixed bin. Begin with complete and incomplete sets. Create an explicit preview and publish step, with photos, exact shortages, condition, box, manuals, stickers, figure status, asking price and US shipping. Keep bins, personal details and the rest of the collection private.
2. Show a buyer how much they can fill from their own uncommitted stock. Compare asking price plus estimated replacement and shipping costs with complete examples. Require dated price sources, uncertainty and a breakdown. For restorers, estimate net resale proceeds after purchase, replacements, labor, fees and shipping. Check the mapping before displaying 3D owned, missing and for-sale overlays.
3. Offer a wanted board with quotes, counteroffers and platform checkout with domestic shipping. A seller dashboard can show demand near the shop, matching stock, saved searches, alerts and suggested bundles. Pair a mixed bin with builds it can unlock. Mark approximate inventories clearly.
4. Pilot in Kansas City with a proposed three shops, 50 collectors and 100 requests. Potential interview leads include [KC Brick Store](https://kcbrickstore.com/faq/) and [The Sorted Brick](https://thesortedbrick.com/pages/services). No outreach has occurred. Manually observe response time, offers per request, exact fill rate, successful handoffs, repeat buyers, seller time and shipping overhead. Review economics before payments.

### Required transaction design

Keep private collections separate from published inventory. Add server-managed item, lot, copy and allocation records keyed by owner plus stable ID. Migrate and reconcile existing snapshots once. Use one authoritative write path before accepting claims. Require exact IDs and inventory fingerprints, authenticated ownership, server-side validation and an immutable listing snapshot. Model explicit reservations, expiry, cancellation, accepted substitutions and fulfillment. Check available quantity and reserve in a single database transaction with unique request IDs. Concurrent claims must never exceed stock. Test competing buyers, stale edits, retries, part-outs, refunds and partial shipments. Never publish or reserve based on the private sale flag alone.

## Phase 3 · Bounties

- Turn a reviewed missing list into **Complete my set**, **Find this part** or **Source a custom pack**. Let the requester choose quantity, exact or explicitly allowed substitutions, condition, budget, deadline, shipping and minimum fill. Require explicit selection of the requested lines and quantities. Avoid automatically deducting stock that is only being considered for another build.
- Let suppliers see a match against free stock, quote an item price before shipping and propose alternatives. Start with a single supplier. Later split into lots when extra shipping still makes sense. Match by delivered cost, accuracy, availability and response time.
- Add a mobile pick/pack list, proof photos, receipts, tracking, item-by-item acceptance and dispute handling. Show verified completions, accuracy, fill rate, timeliness and reviews before experimenting with hunter ranks or claim limits. Keep exact locations private. See [the early workflow draft](studforge-bounties-spec.md) for ideas.

## Phase 4 · Payments and growth experiments

- Before taking money, resolve adult account eligibility, prohibited goods, trademark and catalog rights, seller identity, refunds, taxes, fraud controls, dispute coverage, support costs, privacy and safety. Verify Stripe Connect and shipping labels in test mode. [Stripe manual payouts](https://docs.stripe.com/connect/manual-payouts) do not provide escrow. Design payment timing and responsibilities with the provider and qualified advisers before promising any protection.
- Treat 5–7% marketplace fees and 10–12% bounty fees as test ranges. Track contribution per completed order after processing, shipping support, refunds and staff time. Bundle low-value parts where shipping would dominate. Keep basic collection tracking free. Test optional $5.99/month collector features and $49–99/month shop tools only with evidence of repeat value.
- Later experiments include camera-assisted bin counting with manual confirmation, BrickLink XML with verified identifier mappings, incomplete-set recognition, purchase suggestions ranked by newly unlocked builds, collection value history, shop imports and storefronts, creator instructions and licensed custom kits.
