# StudForge Sprint 6 · US test checkout

## Try a sale on this PC

Run `npm run studforge:checkout-demo` on Node 22.17+ with dependencies installed. Open [the local demo](http://127.0.0.1:4346/). The server listens on loopback, runs the marketplace order code against disposable SQLite, and never reads provider keys. The role switch is exclusive to the demo. Closing the process discards the data.

1. As **Seller**, select the set box, confirm packaging and contents, and optionally request counter printing. Get the quote, review proceeds and choose **Send test quote**.
2. Switch to **Buyer**. Check the total and simulate payment.
3. Switch to **Seller**. Create the sample label. Enlarge the demonstration code or use **Print sample / save PDF**. The code contains only a warning. Neither output has postage.
4. Choose **End test & release stock**. Start another reservation to try the other label option.

## Marketplace with two test accounts

Use a dedicated nonproduction D1 database with the [passkey setup](studforge-collections.md#cloudflare-d1-pilot). Apply the migrations through `0004_fulfillment.sql`, then `db/studforge/d1/0005_test_checkout.sql` and `db/studforge/d1/0006_test_payouts.sql` in order. Both simulation and provider tests require these two migrations. Apply them only on test D1. Use separate browser profiles for seller and buyer. Set the server variable `STUDFORGE_CHECKOUT=simulate` for the same sample flow. The exact D1 origin must be an HTTPS Vercel preview or HTTP localhost with a port. Leaving checkout unset disables all order endpoints. Production is blocked.

- Post a fresh listing or bounty. Prices and counters are for items only, in USD. Review and save old drafts again. Older delivered totals, pickup offers and prior holds cannot enter checkout. Withdraw or close and repost. Earlier shipped orders retain their receipt history.
- Reserve a listing, or negotiate and accept an offer. Open **Marketplace → Test orders** in each account. Only the two members can see an order. The seller selects one of three weight and dimension presets, confirms the sealed parcel and selects the label option. The buyer waits for seller approval.
- All test routes use a fixed San Francisco, CA to Dallas, TX pair. No member addresses are collected or sent. Refresh after changing roles. Only the seller sees the label links. The active list shows the first 100 holds by deadline. Individual listings and offers also open their associated order.
- A listing hold lasts 15 minutes in simulation and 60 minutes in the provider sandbox. Bounties keep their 24-hour cap and deadline. A quote expires within 40 minutes. Open Stripe promptly so the session has at least 30 minutes remaining. A seller can change a parcel before checkout starts. The buyer must approve a new total.
- A paid test order keeps the stock reserved for seven days or until either party ends the test. Creating a label leaves both inventories intact. Test orders have no physical dispatch, refunds or automated inventory receipt. Abandoned reservations expire. Active orders disappear from the list on expiry or release.

## External sandbox verification

Use the same Stripe sandbox for Connect and Checkout. If seller creation returns `invalid_fields` on `dashboard`, `defaults` and `configuration.recipient`, check Connect activation in that sandbox and inspect the failed `POST /v2/core/accounts` in Stripe Workbench. Listing accounts or creating a Checkout Session alone does not establish that Connect can onboard a seller. Keep all secrets server-side. Never add them to source, chat, logs or a browser bundle.

| Variable | Test setting |
| --- | --- |
| STUDFORGE_CHECKOUT | `sandbox` |
| STUDFORGE_STRIPE_TEST_KEY | Dedicated Stripe sandbox key. Use restricted access with Write on Checkout Sessions, Accounts v2, Account Links and Transfers for the platform. Under Connect permissions, allow Balance Read and Payouts Write for the seller account. |
| STUDFORGE_STRIPE_TEST_WEBHOOK | Optional sandbox endpoint signing secret. Omit on protected previews. |
| STUDFORGE_SHIPPO_TEST_KEY | [Shippo test token](https://docs.goshippo.com/guides/testing) for a test account with USPS rates |

On a protected preview, return to **Marketplace → Test orders**, then open or refresh the order. The server retrieves the [Checkout Session](https://docs.stripe.com/api/checkout/sessions/retrieve) directly from Stripe using the session ID already linked to that order. Both members can trigger this check. Only a matching paid test session can advance the order. This path requires only the two test API keys. With no webhook secret, the webhook endpoint is disabled.

If a signed endpoint is available, point the Stripe sandbox event destination at `/api/studforge/test-webhook` on the configured host for `checkout.session.completed` and `checkout.session.async_payment_succeeded`. A protected preview needs a provider-accessible webhook route or a local test forwarder. Keep the rest of the preview protected. Verify that a bad signature fails and genuine deliveries reach the handler. No success redirect, client flag or unverified event authorizes fulfillment.

The seller uses **Check Stripe test seller setup** with test information. The app creates a US [Connect recipient](https://docs.stripe.com/connect/marketplace/tasks/create) with an Express dashboard and a synthetic contact address. Return to the order to recheck activation. StudForge creates a platform Checkout Session and associates the order with a transfer group for [separate transfers](https://docs.stripe.com/connect/charges#separate-charges-transfers). The server checks direct Stripe responses or [signed notifications](https://docs.stripe.com/webhooks/signature), the session, recipient, amount, currency and current reservation. Late payment on a released order never takes stock from a subsequent buyer. Handling these exceptions financially is future work.

The Shippo adapter selects an eligible USPS Ground Advantage or Priority Mail test rate and requests [counter printing](https://docs.goshippo.com/shipments/qr-code) only with seller opt-in. Both addresses include fictional phone numbers and example.com emails because USPS can return rates but reject the label without them. Request the [printable PDF](https://docs.goshippo.com/shipments/shipping-label-sizes) and optional counter code in one transaction. If no QR is provided, offer that PDF. **Refresh label links** retrieves the same transaction. For an uncertain response, the seller can refresh the order. StudForge checks [Shippo transactions](https://docs.goshippo.com/api-reference/transactions/list-all-shipping-labels) for a unique test transaction matching both the order metadata and rate. A successful result restores the original files. If Shippo explicitly rejected it and issued no label, code or tracking number, the seller may request one replacement at the same service and price. Refresh alone never buys a label. Ambiguous matches, changed pricing or a second rejection require manual review. A test code is never valid at a counter. Verify actual carrier eligibility, staffed locations and printing with a separately approved shipment before launch.

## Verify a seller payout in test mode

1. In Stripe's hosted test onboarding, use the fictional US individual and test bank from [Stripe's Connect testing guide](https://docs.stripe.com/connect/testing?accounts-namespace=v2). Reopen the order and check setup. Use a [test card that makes funds immediately available](https://docs.stripe.com/testing#available-balance) at Checkout for a same-session payout test.
2. After payment, create the test label. As the seller, select **Run test payout** and confirm. This explicitly tests the transfer and bank payout. Label creation alone never sends funds. The button is absent from local simulation and the buyer's view.
3. The server rechecks the paid charge, reservation, seller, US account and active transfer and payout capabilities. It sends only the quoted proceeds to the connected seller, using the original charge. Once sufficient USD funds are available it requests one standard [bank payout](https://docs.stripe.com/connect/manage-connected-account-payouts) from that account. Automatic payout schedules are unchanged.
4. **Check payout status** reads the existing Stripe records. **Resume test payout** continues an interrupted or unfunded attempt. The database keeps one record per order and charge, with separate stable request keys for transfer and payout. After 23 hours an incomplete request needs manual review. Never create another transfer to resolve a missing response.
5. Confirm Stripe reports **paid**, repeat the status check, and verify a single charge, transfer and payout. **End test & release stock** is unavailable while a payout is in progress. Failed and canceled payouts require review in Stripe. Ending a test leaves its audit records intact.

The protected preview test used a $25 listing and $12.49 USPS Ground Advantage. The buyer paid $37.49 in test mode. Deducting $1.50 commission and $1.39 estimated processing from the item price gave a $22.11 transfer and a $22.11 test bank payout. Stripe reported paid. Shippo returned both a PDF and a readable QR code. No funds or mail moved outside test mode. This flow exercises the providers. A live release policy must separately account for fulfillment, returns and disputes.

## Fee assumptions and follow-up

Use whole cents. Test commission is 6% for listings and 10% for bounties on items only. The buyer pays shipping with zero simulated tax. Model card costs at 2.9% of the buyer total plus $0.30. Show seller proceeds and a separate one-sale illustration including a $2 monthly active seller cost and a $0.25 plus 0.25% bank payout estimate. The example $25 listing with $5 sample postage yields $30 buyer total, $22.33 before recurring and payout costs, and $20.03 for a one-sale month. Block quotes with nonpositive single-sale proceeds. Monthly and payout costs are illustrative and excluded from the test transfer. Confirm actual [payment](https://stripe.com/pricing) and [Connect](https://stripe.com/connect/pricing) terms before a paid pilot.

Sprint 7 covers address validation and privacy, carrier acceptance and tracking, reconciliation, evidence, cancellations, label refunds, disputes, notifications and reviewed inventory receipt. Before Sprint 8, add signed event handling for payout changes, review Stripe’s notification banner for seller action items, and address seller obligations, tax, actual costs grouped by seller and payout period, support and moderation, security review, cleanup of test records, and explicit approval for real money and postage. Text filters cannot prevent all contact sharing, especially in photos.
