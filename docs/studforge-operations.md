# StudForge test marketplace operations

Everything here is limited to test mode. Use fictional US orders. No monetary guarantee, real seller assessment or real postage is offered. Never import these test ratings into a live marketplace.

## Review a seller

In **Marketplace → Test orders**, choose **Seller review** after delivery, or **View receipt → Review seller** after a completed order. A shipped, refunded order can also qualify. One verified buyer can submit one score and a structured description of the outcome. A canceled order that never shipped does not qualify. The average, sample size, rating distribution and reported outcomes include every eligible review, positive or negative. Look for them on listings and incoming bounty offers before reserving.

**Report discrepancies before accepting.** Compare the physical items with the order, including disclosed omissions. Use the delivery issue workflow, add a photo without personal details if useful, and request independent review if needed. Acceptance ends that dispute window. A rating or support ticket cannot pause a deadline or issue a refund. A seller refund or a decision for the buyer returns the full test payment including shipping. Keep help available after acceptance for investigation.

## Seller standards and appeals

- Count by part, color, variant and condition before listing. State what is included, including minifigures, accessories, stickers, instructions and packaging. Mark partial sets clearly and itemize omissions, substitutions, wear and damage. Use genuine parts and accurate photos. Honor the agreed contents and tracked shipping.
- Prohibit fake reviews, retaliation, compensation for favorable ratings and conditioning a refund on withdrawing criticism. See the [FTC guide for review platforms](https://www.ftc.gov/business-guidance/resources/featuring-online-customer-reviews-guide-platforms).
- We may warn, suspend or terminate selling privileges for substantiated incomplete, incorrect, damaged or misleading sales. Check evidence, disclosed omissions, shipping damage and responsibility. A missing piece in a kit sold with that omission disclosed is not grounds for discipline. Consider severity, intent, repeat conduct and efforts to fix the problem. Never penalize from a star threshold.
- In this pilot an enforcement decision requires an independent refund ruling for missing, wrong or damaged contents, a successful refund and an assigned accuracy case. Use **Support → Claim case**. Verify the original report and ruling before confirming a sanction. A warning leaves selling enabled. Suspension and termination block new listings, offers, counters, reservations and checkout. They do not erase purchases, release paid holds, cancel an already issued payment link, or change funds. Existing orders remain the seller's responsibility.
- A seller can request one independent appeal per finding. A different reviewer can uphold or overturn that finding. Other restrictions stand. The test suspension remains until overturned. Before live use, add notice and evidence submission, a reinstatement policy, and time limits for suspensions and appeals. Review retention, moderation and terms with qualified advisers.

## Support desk

Open **Get help** from an order or receipt, or open **Support** for the problem queue. Check stuck checkout, expired paid holds, shipping exceptions, refunds, listing issues and failed payouts. Investigate existing provider records before acting. Releasing a case to the queue lets another reviewer claim it. Case history records the original reason, participants' roles, assignment changes, time and outcome. Account IDs stay server-side. Case owners can document an investigation, referral, explanation or resolution. A referral records the handoff and does not contact anyone automatically. Escalate delivery disputes separately from the original order. Resolve the underlying issue before closing support. A remaining payment or shipping discrepancy can still surface after closure.

Use the local demo's Buyer, Seller, Reviewer and Appeals roles to rehearse. In the preview, enroll verified test operators separately in D1. Use two independent accounts in `sf_test_reviewers` for casework and appeals. Reserve `sf_test_finance_readers` for platform statement access. Having both roles also enables the narrowly scoped transfer recovery below. Do not grant roles automatically to order participants or from a browser request. Test staff cannot decide their own purchases or sales.

## Monthly close

1. Open **Test orders** for notification processing, refresh outstanding receipts, then open **My test sales**. Export the sales CSV. Later changes restate the original sale month. Use the receipt fee check to compare the original processing estimate with actual test fees.
2. Open **Stripe activity** for the connected account. Authorized finance staff can switch to the platform. Select the same UTC month, then check adjacent months. Refresh reads the [Stripe balance transactions](https://docs.stripe.com/api/balance_transactions/list) posted that month, including pending entries. The [available date](https://docs.stripe.com/api/balance_transactions/object) is separate. This is an on-demand activity statement. It does not certify a bank deposit, calculate a closing balance or automatically close a period.
3. Separate order fees from account charges. A transfer moves money between accounts. A bank payout moves it out of the seller account. A bank return puts it back in the seller balance. Count only verified transfer reversals as platform recovery. No charges, transfers, reversals, refunds or payouts can be initiated from the report.
4. Investigate unmatched, missing, previously seen, duplicate, fee and amount discrepancies. A new order can show a timing gap until the adjacent period is refreshed. The first check can verify up to 12 historical charge links per run. Refresh for additional orders. The pilot rejects incomplete or non-USD pages and months over 2,000 entries. A denied read is not a zero balance. Match only exact references or verified Checkout sessions. Never assign an unknown debit to a seller based solely on its amount. Inspect unidentified lines in Stripe. For known orders, open a balance case and record follow-up.
5. Rehearse a December payment refunded in January, a failed payout, a missing fee, disputed delivery, duplicate retries and a partial external reversal. Run `npm run studforge:test` for the regression fixtures.

## Transfer recovery

An assigned independent finance reviewer can use **Support → Balance case → Reverse test transfer** only in the Stripe test environment. Require the original charge fully refunded externally, a single successful full refund, a failed or canceled bank payout confirmed by Stripe, a matching untouched transfer, and sufficient connected balance. Never reverse merely because a bank deposit failed. Never issue another seller payment after an uncertain result.

The [reversal](https://docs.stripe.com/api/transfer_reversals/create) applies to the original seller transfer, never to the full buyer payment. A pending claim locks the ticket. Retry the same case to confirm the exact prior reversal. Automatic resubmission stops after 23 hours and an uncertain outcome requires manual provider review. Record the resolution after confirmation and refresh both statements. Partial and external reversals are for reconciliation only. A successful bank payout, unavailable seller balance, unresolved dispute or unverified refund requires separate investigation. No automatic debit, replacement payout or new buyer refund is attempted.

## Proposed protection before taking real money

With [separate charges and transfers](https://docs.stripe.com/connect/separate-charges-and-transfers), refunds and [disputes](https://docs.stripe.com/connect/disputes) can debit the platform. A refund does not reverse a transfer automatically. Recovery can fail. Budget for the gap before promising coverage.

Proposed starting point for a US pilot, subject to review and approval:

- Cover non-delivery, materially incomplete or incorrect contents and undisclosed damage. Exclude disclosed omissions and buyer preference changes. Keep verified reviews independent of claim outcomes.
- Give buyers seven calendar days after confirmed delivery to check the pieces. Provide a separate non-delivery route when the promised arrival date passes. Set a seller response target of two business days. Pause release during a timely claim and preserve evidence until appeals close. The current seven-day test reservation starts at payment and is **not** this proposed inspection window.
- Offer an agreed replacement or refund for a verified shortage, and a prepaid tracked return plus a full refund including standard shipping for material misrepresentation. Define exceptions, return deadlines, high-value order limits and who pays return postage. The test flow currently supports full refunds only.
- Limit early seller volume, review unusually costly or repeated claims, maintain a platform loss reserve, and measure unrecovered refunds, disputes, fees and shipping by seller cohort. Decide caps and reserves from observed results. Confirm actual payout controls, taxes, dispute rights, seller terms, insurance and legal requirements before any live launch.
