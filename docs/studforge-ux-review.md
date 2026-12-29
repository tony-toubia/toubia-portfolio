# StudForge experience review

## Lead with the kit, then help people finish it

Keep the library open. A collector should be able to find a kit, inspect a part, follow the steps and count a bag before an account becomes relevant. The most promising repeat visit is someone coming back to finish an incomplete set. Let them move from a verified missing piece to a specific request without transcribing an element number or losing the selected inventory version.

This review combines a signed-out production walkthrough, desktop and phone-size local checks with simulated members, protected preview tests with two disposable passkey accounts, and two authorized AI build attempts. It is a product assessment. Conversion, comprehension and retention still need measurement with real collectors.

## What a visitor sees

The signed-out production page opened on a dark library with a resume option, search, labels, favorites and build cards. The reviewed catalog had 251 community sets and 16 starter ideas. The old Forge prompt and library search both looked like places to type a kit name. A photo mosaic had its own menu item, while generating a freestanding sculpture required discovering a second choice within the preview dialog. The home shortcut could also bypass the design review and open an unrelated local model.

The preview gives those tasks distinct entry points. The title and one-line guest explanation establish what works immediately. A separate account action identifies the current storage mode. On a phone the creation choices stack above search. The first row remains visible on a 375 × 810 screen, though popular themes and the first kit images should be tested against a more compact layout.

| Goal | Where to start | Access and outcome |
| --- | --- | --- |
| Find a kit by name, theme or number | Search existing kits | Guest. Filter the library and open a specific model with its credits and steps. |
| Explore a familiar idea | Local builder → Preview | Guest. Try “red dragon” to compare built-in constructions. No AI spend. An unmatched idea offers a deliberate next action. |
| Make brick art from a photo | From a photo → Make a mosaic | Guest. The browser samples colors for tiled or raised art. Selecting a file alone sends no image to OpenAI. |
| Design something new | AI designer → Generate AI previews, or From a photo → Design 3D from photo | Separate designer password. The prompt and chosen reference go to OpenAI. Pick a draft, then build it. A single view leaves hidden geometry to interpretation. |
| Count a set or loose pieces | Collection | Guest counts stay on the device. Invited members can copy into an empty cloud collection and sync inventory with a passkey. Signing out returns to the separate device collection. |
| Finish a partial set | Review shortages → Create bounty | Guests can prepare a private draft. Members review exact quantities, condition and total budget before posting. |
| Find work as a supplier | Marketplace → Bounty board → I can fill | Members see matches against available inventory. They pick from their own bins and review the exact quote. The requester cannot see bin names. |
| Respond and follow through | Marketplace → My offers → Your turn, then Track fulfillment | Members negotiate a total and permitted delivery method, reserve, pack, record handoff and confirm receipt. |

## Account and adoption decisions

- **Keep the guest path useful.** Let people open the full catalog, rotate pieces, explore assembly steps, save locally, count items, export backups and draft a request. Withhold public posting, answering, reservations, tracking and cloud sync until sign-in. Do not expose the private member board to anonymous visitors. A clearly labeled example bounty could teach the flow without revealing member data.
- **Use one account story.** A signed-in person sees “Cloud inventory” and can return from marketplace sign-in to the marketplace. The device copy stays separate. Designs and draft storage are browser-local, even when inventory syncs. Show storage scope at save and offer a reviewed transfer for guest drafts. Passkey recovery and device loss need a clear path before public enrollment.
- **Keep AI access separate during the pilot.** The password unlocks billable generation. A passkey authenticates a collector. Eventually use a member entitlement, quotas and a clear cost or credit allowance before generation. A shared password and instance-local throttling are insufficient for an open launch.
- **Make the first win visible.** After the first count, show “You have 36 of 40” with four exact missing pieces, then “Check my loose parts” and “Request the rest.” Treat unknown counts separately from confirmed missing items. A marketplace listing should disclose the cost and uncertainty of completing the set, alongside percentage complete.

## Build quality and navigation

Keep Library, Collection and Marketplace as persistent destinations. Inside a kit, prioritize Continue building, Inspect parts and Count this set. Keep rendering controls under View. Use a clear breadcrumb back to search results, retain scroll and label filters, and offer a focused count mode for physical sorting. Large inventories deserve a persistent next uncounted part, undo and a tactile 3D inspector. Keep source-authored instructions distinct from reconstructed layers and inferred assembly groups.

The live Highlands test produced a 247-piece accepted draft and a 309-piece detailed interpretation. The red sweater, white H and walking pose read clearly. The beak and folded wings are blocky, and a lower plate is conspicuous. Connection checks caught a different draft whose assembly shifted. They cannot judge likeness or certify physical clutch strength. Add a turntable beside the original reference, a way to request a targeted revision such as “shorten the beak,” and a checked-draft option before spending on finishing. Offer front and side references for asymmetrical models later. For a school logo where fidelity matters most, recommend the mosaic.

## Marketplace priorities before wider release

1. **Coordinate safely.** The current timeline records member actions. Tracking numbers are private and manually entered. Payments, addresses, disputes and carrier verification remain outside the app. Start with known adult participants who can coordinate independently. Design reporting, blocking, recovery and private handoff arrangements before recruiting strangers. [BrickLink’s order statuses](https://www.bricklink.com/help.asp?helpID=41&q=status) are useful for distinguishing preparation, shipping and receipt.
2. **Keep the count trustworthy.** An accepted offer reserves the exact pieces. Confirming handoff deducts them once and closes the bounty. Receipt currently leaves entry to the requester. Next, propose a reviewed allocation into the intended copy or loose bin with discrepancy handling and duplicate prevention. Offer to carry forward the unfilled lines on a partial shipment.
3. **Make follow-up obvious.** Surface pending replies and expiring holds on the library home. Add opt-in reminders and a short activity history. Check whether people understand the initial 24-hour hold, seven-day preparation window and separate 15-minute listing hold. Avoid introducing another inbox.
4. **Validate demand locally.** Run the first cohort around one community. Ask collectors to count a real partial set, list a duplicate, request three pieces and confirm a pickup. Measure time to first useful count, correction rate, share of requests receiving a qualifying offer, accepted offers reaching receipt, and unresolved partial fills. Track aggregate events without photos, prompt text, tracking numbers, bin labels or contact information. Test willingness to pay only after repeat successful matches.

## Release checks

Use [collection and migration notes](studforge-collections.md) and [designer setup](studforge-concepts.md). Before a production merge, apply the fulfillment migration to production D1 and configure a separate restricted production OpenAI key. Check guest use with AI disabled, a passkey session on the real hostname, local backups after sign-out and a staged order with two consenting members. Preview credentials and passkeys stay scoped to preview.
