# StudForge Parts Lab

The entry point is `/studforge/parts-lab` on the portfolio host. The story links to the lab and the builder has a Parts Lab menu item. Static HTML keeps the dashboard and receipt pages separate from the portfolio analytics tags.

The local interpreter previews arches, brackets, trays, stands and curved connectors in Three.js. Choose Custom for a description-only request. Unrecognized designs without a selected shape also go to manual review. The existing quote JSON carries either kind of brief. Keep reviewer and receipt code in sync with the designer when deploying.

Try `/studforge/parts-lab?shape=Curve` for the neck adapter. Rise is measured between the two collars and excludes projecting tips. A nominal 4.8 mm peg and 5 mm socket illustrate the interface. Check dimensions against the actual torso, head, material and printer, then test fit a sample before fabrication. The concept preview does not certify fit, strength or printability.

## Operations

- Apply `db/studforge/d1/0016_parts_lab.sql` after the account schema. No extra secrets, upload bucket, worker or second account service are required. The API sits under `/api/studforge/collection/parts` to reuse the scoped passkey session.
- The reviewer table starts empty. Grant only a verified account by its exact owner ID in the appropriate D1 database. Account registration, developer access and the AI password grant no dashboard rights. Removing the reviewer row revokes access on the next request.
- Open `/studforge/parts-lab/admin` on the configured origin. Verify the design, sizing, rights and intended use before publishing a quote or declining it. Publishing immediately updates the customer's status page. Prices are USD totals inclusive of shipping. Enter the lead time in days.
- Contact the requester manually when needed. Copy the sharing link at decision time or replace it later. Replacement invalidates the previous staff-generated link. The customer's original receipt remains valid. Keep receipt URLs private. Their random tokens are in the fragment, sent in request bodies only, and hashed at rest. Customer views exclude email, history and internal identifiers.
- No automatic email, payment, fulfillment or production release runs here. Acceptance records a decision only. A customer can withdraw. A revision check prevents stale acceptance or staff updates. This implementation is separate from marketplace test checkout.
- Data includes contact email, design, use, customer notes, decisions, timestamps and a keyed network digest for submission limits. There is no automated purge. Handle deletion requests in D1 using the verified reference and contact. Review retention before growing the pilot.
- Reverting the application removes the public endpoints and UI. Leave the two additive tables intact to preserve submissions.

## Checks

Run `node --test scripts/studforge/parts-lab.test.mjs` for the geometry, validation, idempotency, review permissions, receipt links and quote state transitions. Use a disposable database for full customer and reviewer tests. Never copy a live receipt, admin key, customer details or production database token into test fixtures.
