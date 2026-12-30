import { fees } from '../../../public/studforge/js/checkout-core.mjs';

const statuses=['pending','in_transit','paid','failed','canceled'];
const unavailable=message=>({status:409,body:{error:message}});
const requireMatch=valid=>{ if (!valid) throw Error('Mismatched test record'); };
const readLedger=async(q,id)=>(await q('SELECT * FROM sf_test_disbursements WHERE order_id=?',id))[0];

export async function verifiedCharge(stripe,row,quote) {
    return (await readCharge(stripe,row,quote,false)).id;
}

export async function readCharge(stripe,row,quote,audit) {
    const expected=fees(row.kind,row.cents,quote.shipping);
    requireMatch(quote.currency==='usd' && quote.items===row.cents && quote.total===expected.total &&
        quote.proceeds===expected.proceeds && Number.isSafeInteger(quote.proceeds) && quote.proceeds>0 &&
        row.session?.startsWith('cs_test_'));
    const session=await stripe.checkout.sessions.retrieve(row.session,{expand:[audit?'payment_intent.latest_charge.balance_transaction':'payment_intent.latest_charge']});
    const intent=session.payment_intent, charge=intent?.latest_charge;
    requireMatch(session.id===row.session && session.livemode===false && session.mode==='payment' &&
        session.status==='complete' && session.payment_status==='paid' && session.currency==='usd' &&
        session.amount_total===quote.total && session.client_reference_id===row.id &&
        session.metadata?.order===row.id && session.metadata.recipient===quote.recipient);
    requireMatch(intent?.livemode===false && intent.status==='succeeded' && intent.currency==='usd' &&
        intent.amount_received===quote.total && intent.transfer_group==='sf-test-'+row.id &&
        charge?.livemode===false && charge.id?.startsWith('ch_') && charge.payment_intent===intent.id &&
        charge.paid && charge.captured && charge.amount_captured===quote.total && charge.currency==='usd' &&
        (charge.amount_refunded===0 || audit && charge.amount_refunded===quote.total) && charge.disputed===false);
    return charge;
}

export function checkTransfer(t,record,state='intact') {
    requireMatch(t?.livemode===false && t.id?.startsWith('tr_') && (!record.transfer || t.id===record.transfer) &&
        t.amount===record.amount && t.currency==='usd' && t.destination===record.recipient &&
        t.transfer_group==='sf-test-'+record.order_id && t.source_transaction===record.charge &&
        t.metadata?.order===record.order_id && Number.isSafeInteger(t.amount_reversed) &&
        t.amount_reversed>=0 && t.amount_reversed<=record.amount && t.reversed===(t.amount_reversed===record.amount) &&
        (state==='audit' || (state==='reversed'?t.reversed:t.amount_reversed===0)));
}

export function checkPayout(p,record) {
    requireMatch(p?.livemode===false && p.id?.startsWith('po_') && (!record.payout || p.id===record.payout) &&
        p.amount===record.amount && p.currency==='usd' && p.automatic===false && p.type==='bank_account' &&
        p.metadata?.order===record.order_id && p.metadata.transfer===record.transfer && statuses.includes(p.status));
}

// Both a signed notification and a manual refresh read the existing payout.
// Never use the status from the notification. Delivery order is not guaranteed.
export async function refreshPayout(q,stripe,record) {
    requireMatch(record.payout?.startsWith('po_') && record.recipient?.startsWith('acct_') && record.transfer);
    const payout=await stripe.payouts.retrieve(record.payout,{},{stripeAccount:record.recipient});
    checkPayout(payout,record);
    if (record.status===payout.status) return record;
    const next={
        pending:['in_transit','paid','failed','canceled'],
        in_transit:['paid','failed','canceled'],
        paid:['failed'],
    };
    // Recheck after a concurrent update. A bank failure can arrive after
    // payment or even after the order was closed. Never issue a replacement.
    for (let attempt=0;attempt<2;attempt++) {
        if (!next[record.status]?.includes(payout.status)) break;
        const [changed]=await q(`UPDATE sf_test_disbursements SET status=?
            WHERE order_id=? AND payout=? AND recipient=? AND status=? RETURNING *`,
            payout.status,record.order_id,record.payout,record.recipient,record.status);
        if (changed) return changed;
        record=await readLedger(q,record.order_id);
        checkPayout(payout,record);
    }
    return record;
}

const report=record=>({status:record.status,amount:record.amount,transferred:!!record.transfer,bankPayout:!!record.payout});

// Only the seller on a paid, labeled sandbox order can initiate this.
// Reads never issue funds. All identifiers and amounts come from D1.
export async function payoutTest(q,row,stripe,start,active) {
    if (start && (await q(`SELECT 1 FROM sf_test_activity WHERE order_id=?
        AND kind IN ('recovery','transferReturn','refundReturn','bankReturn','withdrawal','dispute')
        UNION ALL SELECT 1 FROM sf_test_recovery WHERE order_id=? LIMIT 1`,row.id,row.id)).length)
        return unavailable('A reversal needs review. Check the original test payment in Support.');
    if (!stripe || row.mode!=='sandbox' || row.state!=='label' || !row.paid || !JSON.parse(row.label||'null')?.transaction)
        return unavailable('A paid Stripe test order with a confirmed test label is required.');
    const id=row.id, quote=JSON.parse(row.quote), recipient=quote.recipient;
    const [seller]=await q('SELECT account FROM sf_test_sellers WHERE seller=?',row.seller);
    if (!recipient?.startsWith('acct_') || seller?.account!==recipient) return unavailable('Verify the Stripe test seller.');
    const ctx={stripeAccount:recipient};
    const complete=record=>({status:200,body:{report:report(record)}});
    let stage='payment verification';
    try {
        let record=await readLedger(q,id);
        if (!start && !record) return unavailable('No test payout has started.');
        if (!record?.payout && start) {
            if (!record && (row.refund_status || (!row.accepted_at && row.decision!=='release') || !row.delivered_at))
                return unavailable('The buyer must review and accept the test delivery before payout.');
            const charge=await verifiedCharge(stripe,row,quote);
            stage='seller verification';
            const acct=await stripe.v2.core.accounts.retrieve(recipient,{include:['configuration.recipient','identity']});
            const caps=acct.configuration?.recipient?.capabilities?.stripe_balance;
            if (acct.livemode!==false || acct.id!==recipient || acct.identity?.country?.toLowerCase()!=='us' ||
                caps?.stripe_transfers?.status!=='active' || caps.payouts?.status!=='active')
                return unavailable('Finish Stripe test onboarding and enable transfers and payouts.');
            // One claim per order and charge. Stable Stripe keys handle races
            // and a lost response before either reference could be saved.
            await q(`INSERT OR IGNORE INTO sf_test_disbursements(order_id,recipient,charge,amount,status)
                SELECT id,?,?,CAST(? AS INTEGER),'initiated' FROM sf_test_orders WHERE id=?
                AND mode='sandbox' AND state='label' AND paid IS NOT NULL AND ${active}
                AND EXISTS (SELECT 1 FROM sf_test_delivery e WHERE e.order_id=sf_test_orders.id
                    AND e.delivered_at IS NOT NULL AND (e.accepted_at IS NOT NULL OR EXISTS
                          (SELECT 1 FROM sf_test_cases c WHERE c.order_id=e.order_id AND c.decision='release')))
                AND NOT EXISTS(SELECT 1 FROM sf_test_refunds WHERE order_id=sf_test_orders.id)`,
                recipient,charge,quote.proceeds,id);
            record=await readLedger(q,id);
            requireMatch(record?.charge===charge);
        }
        requireMatch(record?.recipient===recipient && record.amount===quote.proceeds);
        if (start && !record.payout && record.created<Math.floor(Date.now()/1000)-23*3600)
            return unavailable('Review the original sandbox transfer in Stripe before continuing.');
        stage='seller transfer';
        if (start && !record.transfer) {
            const transfer=await stripe.transfers.create({
                destination:recipient,currency:'usd',amount:record.amount,source_transaction:record.charge,
                transfer_group:'sf-test-'+id,metadata:{order:id},
            },{idempotencyKey:'sf-test-transfer-'+id});
            checkTransfer(transfer,record);
            await q(`UPDATE sf_test_disbursements SET transfer=?,status='transferred'
                WHERE order_id=? AND status='initiated'`,transfer.id,id);
            record=await readLedger(q,id);
            requireMatch(record.transfer===transfer.id);
        } else if (record.transfer) checkTransfer(await stripe.transfers.retrieve(record.transfer),record);
        if (start && !record.payout) {
            stage='connected balance';
            const balance=await stripe.balance.retrieve({},ctx);
            requireMatch(balance.livemode===false);
            if (!balance.available.some(b=>b.currency==='usd' && b.amount>=record.amount))
                return complete(record);
            stage='bank payout';
            const payout=await stripe.payouts.create({currency:'usd',amount:record.amount,method:'standard',
                metadata:{order:id,transfer:record.transfer}},{...ctx,idempotencyKey:'sf-test-payout-'+id});
            checkPayout(payout,record);
            await q(`UPDATE sf_test_disbursements SET payout=?,status=? WHERE order_id=?
                AND transfer=? AND payout IS NULL`,payout.id,payout.status,id,record.transfer);
            record=await readLedger(q,id);
            requireMatch(record.payout===payout.id);
        }
        if (record.payout) {
            stage='payout status';
            record=await refreshPayout(q,stripe,record);
        }
        return complete(record);
    } catch (err) {
        const allowed=['balance_insufficient','payouts_not_allowed','payouts_disabled','bank_account_unusable',
            'insufficient_funds','account_invalid','resource_missing','permission_denied','idempotency_key_in_use',
            'parameter_invalid_empty','parameter_unknown','transfers_not_allowed','account_country_invalid'];
        const reason=err?.statusCode===403?'check sandbox permissions':allowed.includes(err?.code)?err.code:
            err?.message==='Mismatched test record'?'unconfirmed record':'check the Stripe sandbox log';
        return {status:503,body:{error:`Stripe test ${stage} could not be confirmed (${reason}). Refresh before retrying.`}};
    }
}
