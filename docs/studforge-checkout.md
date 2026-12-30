# StudForge Sprints 6–8 · US test checkout and delivery

## Try a sale on this PC

Run `npm run studforge:checkout-demo` on Node 22.17+ with dependencies installed. Open [the local demo](http://127.0.0.1:4346/). The server listens on loopback, runs the marketplace order code against disposable SQLite, and never reads provider keys. The role switch is exclusive to the demo. Closing the process discards the data.

1. As **Seller**, select the set box, confirm packaging and contents, and optionally request counter printing. Get the quote, review proceeds and choose **Send test quote**.
2. Switch to **Buyer**. Check the total and simulate payment.
3. Switch to **Seller**. Create the sample label. Enlarge the demonstration code or use **Print sample / save PDF**. The code contains only a warning. Neither output has postage.
4. As **Seller**, choose **Simulate carrier scan**, then **Simulate delivery**. Switch to **Buyer** and compare the displayed contents with the order.
5. Choose **I received the correct items** or **Report a problem**. For the second path, switch to the seller to see the hold. Return to the buyer, choose **Problem resolved · Accept items** and inspect **Delivery history**.
6. Choose **End test & release stock**. Start a fresh reservation to repeat the demo.

## Marketplace with two test accounts

Use a dedicated nonproduction D1 database with the [passkey setup](studforge-collections.md#cloudflare-d1-pilot). Apply the migrations through `0004_fulfillment.sql`, then `db/studforge/d1/0005_test_checkout.sql`, `db/studforge/d1/0006_test_payouts.sql`, `db/studforge/d1/0007_test_delivery.sql` and `db/studforge/d1/0008_test_resolution.sql` in order. Simulation and provider tests need all four test migrations. Apply them only on test D1. Use separate browser profiles for seller and buyer. Set the server variable `STUDFORGE_CHECKOUT=simulate` for the same sample flow. The exact D1 origin must be an HTTPS Vercel preview or HTTP localhost with a port. Leaving checkout unset disables all order endpoints. Production is blocked.

- Post a fresh listing or bounty. Prices and counters are for items only, in USD. Review and save old drafts again. Older delivered totals, pickup offers and prior holds cannot enter checkout. Withdraw or close and repost. Earlier shipped orders retain their receipt history.
- Reserve a listing, or negotiate and accept an offer. Open **Marketplace → Test orders** in each account. Only the two members can see an order. The seller selects one of three weight and dimension presets, confirms the sealed parcel and selects the label option. The buyer waits for seller approval.
- All test routes use a fixed San Francisco, CA to Dallas, TX pair. No member addresses are collected or sent. Refresh after changing roles. Only the seller sees the label links. The active list shows the first 100 holds by deadline. Individual listings and offers also open their associated order.
- A listing hold lasts 15 minutes in simulation and 60 minutes in the provider sandbox. Bounties keep their 24-hour cap and deadline. A quote expires within 40 minutes. Open Stripe promptly so the session has at least 30 minutes remaining. A seller can change a parcel before checkout starts. The buyer must approve a new total.
- A paid test order keeps the stock reserved for seven days or until the test ends. After the first scan, the buyer must review the order or a reviewer must decide a dispute. A pending refund or payout blocks early release. Creating a label leaves both real collections intact. Abandoned reservations expire. Active orders disappear from the list on expiry or release.

## External sandbox verification

Use the same Stripe sandbox for Connect and Checkout. If seller creation returns `invalid_fields` on `dashboard`, `defaults` and `configuration.recipient`, check Connect activation in that sandbox and inspect the failed `POST /v2/core/accounts` in Stripe Workbench. Listing accounts or creating a Checkout Session alone does not establish that Connect can onboard a seller. Keep all secrets server-side. Never add them to source, chat, logs or a browser bundle.

| Variable | Test setting |
| --- | --- |
| STUDFORGE_CHECKOUT | `sandbox` |
| STUDFORGE_STRIPE_TEST_KEY | Dedicated Stripe sandbox key. Use restricted access with Write on Checkout Sessions, Accounts v2, Account Links, Transfers and **Charges and Refunds** on the platform account. A key that can create Checkout Sessions may still lack the permission to refund a paid order. Under Connect permissions, allow Balance Read and Payouts Write for the seller account. |
| STUDFORGE_STRIPE_TEST_WEBHOOK | Use a signing secret for the provider-accessible test webhook. On the protected preview without a reachable endpoint, check Stripe directly. |
| STUDFORGE_STRIPE_TEST_CONNECT_WEBHOOK | Optional separate signing secret for the connected-account test payout destination. |
| STUDFORGE_SHIPPO_TEST_KEY | [Shippo test token](https://docs.goshippo.com/guides/testing) for a test account with USPS rates |

On a protected preview, return to **Marketplace → Test orders**, then open or refresh the order. The server retrieves the [Checkout Session](https://docs.stripe.com/api/checkout/sessions/retrieve) directly from Stripe using the session ID already linked to that order. Both members can trigger this check. Only a matching paid test session can advance the order. This path requires only the two test API keys. With no webhook secret, the webhook endpoint is disabled.

If a signed endpoint is available, point the Stripe sandbox event destination at `/api/studforge/test-webhook` on the configured host for `checkout.session.completed` and `checkout.session.async_payment_succeeded`. A protected preview needs a provider-accessible webhook route or a local test forwarder. Keep the rest of the preview protected. Verify that a bad signature fails and genuine deliveries reach the handler. No success redirect, client flag or unverified event authorizes fulfillment.

The seller uses **Check Stripe test seller setup** with test information. The app creates a US [Connect recipient](https://docs.stripe.com/connect/marketplace/tasks/create) with an Express dashboard and a synthetic contact address. Return to the order to recheck activation. StudForge creates a platform Checkout Session and associates the order with a transfer group for [separate transfers](https://docs.stripe.com/connect/charges#separate-charges-transfers). The server checks direct Stripe responses or [signed notifications](https://docs.stripe.com/webhooks/signature), the session, recipient, amount, currency and current reservation. Late payment on a released order never takes stock from a subsequent buyer. Handling these exceptions financially is future work.

The Shippo adapter selects an eligible USPS Ground Advantage or Priority Mail test rate and requests [counter printing](https://docs.goshippo.com/shipments/qr-code) only with seller opt-in. Both addresses include fictional phone numbers and example.com emails because USPS can return rates but reject the label without them. Request the [printable PDF](https://docs.goshippo.com/shipments/shipping-label-sizes) and optional counter code in one transaction. If no QR is provided, offer that PDF. **Refresh label links** retrieves the same transaction. For an uncertain response, the seller can refresh the order. StudForge checks [Shippo transactions](https://docs.goshippo.com/api-reference/transactions/list-all-shipping-labels) for a unique test transaction matching both the order metadata and rate. A successful result restores the original files. If Shippo explicitly rejected it and issued no label, code or tracking number, the seller may request one replacement at the same service and price. Refresh alone never buys a label. Ambiguous matches, changed pricing or a second rejection require manual review. A test code is never valid at a counter. Verify actual carrier eligibility, staffed locations and printing with a separately approved shipment before launch.

## Test delivery and review

- In both environments the seller advances two explicitly simulated milestones. The local demo writes sample events without a network call. The protected preview checks Shippo's [test tracking responses](https://docs.goshippo.com/tracking/tracking) for `SHIPPO_TRANSIT` and `SHIPPO_DELIVERED`. The sample numbers are unrelated to the USPS number printed on the label. No simulated event is evidence of an actual shipment.
- Both people see the timeline and local event times. Refresh after the other person acts. Only the seller receives signed label links. The review counts the agreed quantities and groups bounty allocations across bins. A partial listing shows the pieces already disclosed as missing.
- Only the buyer may accept after delivery, report missing, damaged, incorrect or undelivered goods, or resolve their own report. The report pauses payout until resolved. A stale acceptance cannot resolve a newer problem. Reports use fixed categories to keep personal details out of the timeline. Opening a report alone sends no money and files no card dispute.
- Buyer acceptance or an independent seller decision enables the seller's test payout button. This is a test rule. No payout runs on a scan, report, timeout or acceptance. Ending the exercise releases the reservation and preserves the order history in the test database.

## Cancellations, disputes and test inventory

- Before payment, **Cancel order** releases the exact reservation. For an open hosted session the server checks the test order and [expires the unpaid Stripe session](https://docs.stripe.com/api/checkout/sessions/expire) first. If payment wins the race, refresh and review the paid cancellation amount.
- Before a carrier scan either member can cancel for a [full test refund](https://docs.stripe.com/api/refunds/create), including shipping. After the scan a buyer can report a problem at delivery. The seller can refund the full test payment or either member can request independent review. The buyer may resolve their report before escalation. There are no partial settlements, post-payout reversals or external card disputes in this pilot.
- For unused labels, the system checks the buyer refund first and then requests the [Shippo label refund](https://docs.goshippo.com/api-reference/refunds/create-a-refund) separately. Shipped labels are never refunded. Use **Check refund** to resume a pending order. If Stripe reports a permissions error, check **Charges and Refunds → Write** on the platform test key. Resume the original order after correcting access. A lost Stripe response reuses the stored charge and same key for up to 23 hours. After that, or if a label response was lost, check the original provider records before taking any further action. A failed payment refund stays blocked for review.
- Try **Reviewer** in the local demo after escalating a report. In the protected preview a database operator must explicitly enroll a separate test account in `sf_test_reviewers` by its verified account ID. No app action grants this role. No buyer or seller can decide their own case. The review queue includes the agreed count, scan times, complaint category and total. Approving the seller makes the test payout available. Choosing a buyer refund blocks the seller transfer.
- **Marketplace → Test orders** contains in-app notifications and the latest receipts. Open the marketplace or refresh the order list for updates. Read state belongs to each account. No email, phone or push messages are sent.
- Receipt details show the original grouped allocation or kit count with declared omissions. Acceptance or an independent seller decision creates a single movement with opposite buyer and seller entries in `sf_test_inventory`. Refunds and cancellations leave no movement. The test journal never rewrites personal collection snapshots. The original hold releases on closing the exercise, a successful cancellation, or expiry.

## Sprint 8 · Test payment reconciliation

Open **Marketplace → Test orders → View receipt**. In simulation, complete one order and cancel a second paid order before the carrier scan. Compare buyer and seller views. A full refund includes shipping and leaves the buyer total at zero. The seller alone sees estimated commission, card processing and proceeds on a completed sale. The demo can also run on another loopback port via `STUDFORGE_DEMO_PORT`.

A protected test deployment works without inbound notifications. When a provider reference is saved, **Check payout status** on the seller receipt or **Check refund status** on either receipt reads the existing Stripe test record. These checks also work on closed receipts. A provider check never submits another payment or label. The separate **Check refund** action in order history can resume unfinished work, including a previously requested unused label refund.

### Optional signed test events

Use separate [Stripe event destinations](https://docs.stripe.com/connect/webhooks?accounts-namespace=v2) in test mode with v1 snapshot events. Leave secrets unset when no test endpoint is reachable. Keep the preview protected. The two destinations use distinct signing secrets and require the configured host.

| Source | URL path | Event types |
| --- | --- | --- |
| Platform | `/api/studforge/test-webhook` | `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `refund.created`, `refund.updated`, `refund.failed` |
| Connected accounts | `/api/studforge/test-webhook?connect=1` | `payout.created`, `payout.updated`, `payout.paid`, `payout.failed`, `payout.canceled` |

The handler verifies the raw [Stripe signature](https://docs.stripe.com/webhooks/signature) and requires the correct test account scope. For payouts and refunds it matches the order, account or charge, currency and amount, then reads the current record from Stripe. A lost refund response can be matched by its original charge and order metadata. Unrelated events are ignored. Invalid signatures return 400. Transient provider or database failures return 503 for retry. No event body is saved.

Use the seller receipt and notifications to review an unexpected [bank failure after a paid event](https://docs.stripe.com/api/events/types#event_types-payout.failed). Check the existing provider record. Never send replacement funds from a stale tab. In-app notices are unique by order and event. Repeated or delayed events cannot duplicate inventory entries. This first step tracks status and quoted estimates. It does not reconcile actual Stripe fees, balance transactions or monthly statements.

The tests use local SQLite and Stripe SDK fixture signatures. Provider delivery still needs an isolated endpoint with two signing secrets. No additional migration beyond 0008 is required.

## Verify a seller payout in test mode

1. In Stripe's hosted test onboarding, use the fictional US individual and test bank from [Stripe's Connect testing guide](https://docs.stripe.com/connect/testing?accounts-namespace=v2). Reopen the order and check setup. Use a [test card that makes funds immediately available](https://docs.stripe.com/testing#available-balance) at Checkout for a same-session payout test.
2. After payment, create the test label, simulate both scans and have the buyer accept the items. As the seller, select **Run test payout** and confirm. This explicitly tests the transfer and bank payout. Label creation alone never sends funds. The button is absent from local simulation and the buyer's view.
3. The server rechecks the paid charge, reservation, seller, US account and active transfer and payout capabilities. It sends only the quoted proceeds to the connected seller, using the original charge. Once sufficient USD funds are available it requests one standard [bank payout](https://docs.stripe.com/connect/manage-connected-account-payouts) from that account. Automatic payout schedules are unchanged.
4. **Check payout status** reads the existing Stripe records. **Resume test payout** continues an interrupted or unfunded attempt. The database keeps one record per order and charge, with separate stable request keys for transfer and payout. After 23 hours an incomplete request needs manual review. Never create another transfer to resolve a missing response.
5. Confirm Stripe reports **paid**, repeat the status check, and verify a single charge, transfer and payout. **End test & release stock** is unavailable while a payout is in progress. Failed and canceled payouts require review in Stripe. Ending a test leaves its audit records intact.

The original Sprint 6 preview test used a $25 listing and $12.49 USPS Ground Advantage. The buyer paid $37.49 in test mode. Deducting $1.50 commission and $1.39 estimated processing from the item price gave a $22.11 transfer and a $22.11 test bank payout. Stripe reported paid. Shippo returned both a PDF and a readable QR code. No funds or mail moved outside test mode. This flow exercises the providers. A live release policy must separately account for fulfillment, returns and disputes.

## Fee assumptions and follow-up

Use whole cents. Test commission is 6% for listings and 10% for bounties on items only. The buyer pays shipping with zero simulated tax. Model card costs at 2.9% of the buyer total plus $0.30. Show seller proceeds and a separate one-sale illustration including a $2 monthly active seller cost and a $0.25 plus 0.25% bank payout estimate. The example $25 listing with $5 sample postage yields $30 buyer total, $22.33 before recurring and payout costs, and $20.03 for a one-sale month. Block quotes with nonpositive single-sale proceeds. Monthly and payout costs are illustrative and excluded from the test transfer. Confirm actual [payment](https://stripe.com/pricing) and [Connect](https://stripe.com/connect/pricing) terms before a paid pilot.

Before any live rollout, add private address validation, authenticated carrier events, dispute evidence uploads, financial reconciliation and explicit opt-in collection updates. Before a paid pilot, verify the two test event destinations, review Stripe’s notification banner for seller action items, and address seller obligations, tax, actual costs grouped by seller and payout period, support and moderation, security review, cleanup of test records, and explicit approval for real money and postage. Text filters cannot prevent all contact sharing, especially in photos.
