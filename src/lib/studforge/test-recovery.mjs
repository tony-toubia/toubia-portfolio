import { readCharge, checkPayout, checkTransfer } from './test-payouts.mjs';

const blocked=()=>({status:409,body:{error:'Recovery requires an assigned finance case, a failed or canceled bank payout and a verified full Stripe test refund.'}});
const verify=valid=>{if (!valid) throw Error('Unverified test transfer');};

// Only for an external full refund of an already transferred test charge.
// A failed bank deposit alone does not cancel the debt to the seller.
export async function recover(q,stripe,owner,origin,{ticket,revision,confirm,amount}) {
    if (!stripe || typeof ticket!=='string' || confirm!==true || !Number.isSafeInteger(revision) ||
        !Number.isSafeInteger(amount) || amount<=0) return blocked();
    const eligible=`FROM sf_test_support h JOIN sf_test_orders t ON t.id=h.order_id
        JOIN sf_test_disbursements d ON d.order_id=t.id JOIN sf_test_sellers v ON v.seller=t.seller AND v.account=d.recipient
        JOIN sf_accounts b ON b.id=t.buyer JOIN sf_accounts s ON s.id=t.seller JOIN sf_accounts a ON a.id=h.assigned
        JOIN sf_test_reviewers u ON u.owner=a.id JOIN sf_test_finance_readers f ON f.owner=a.id
        WHERE h.category='balance' AND h.closed IS NULL AND h.assigned=? AND h.id=? AND h.revision=?
          AND a.origin=? AND b.origin=a.origin AND s.origin=a.origin AND a.id NOT IN (t.seller,t.buyer)
          AND t.mode='sandbox' AND t.paid IS NOT NULL AND d.amount=? AND d.status IN ('failed','canceled')
          AND d.transfer IS NOT NULL AND d.payout IS NOT NULL`;
    const args=[owner,ticket,revision,origin,amount];
    const [r]=await q(`SELECT t.id,t.kind,t.quote,t.session,json_extract(t.quote,'$.items') AS cents,d.* ${eligible}`,...args);
    if (!r) return blocked();
    try {
        const quote=JSON.parse(r.quote);
        const charge=await readCharge(stripe,r,quote,true);
        if (charge.id!==r.charge || charge.amount_refunded!==quote.total || r.recipient!==quote.recipient ||
            quote.proceeds!==amount || !r.payout.startsWith('po_') || !r.transfer.startsWith('tr_')) return blocked();
        const refunds=await stripe.refunds.list({charge:charge.id,limit:100});
        if (refunds.has_more!==false || !refunds.data.some(x=>x.charge===charge.id && x.livemode!==true &&
            x.id?.startsWith('re_') && x.status==='succeeded' && x.currency==='usd' && x.amount===quote.total)) return blocked();
        const ctx={stripeAccount:r.recipient};
        const payout=await stripe.payouts.retrieve(r.payout,{},ctx);
        checkPayout(payout,r);
        verify(payout.status===r.status);
        const transfer=await stripe.transfers.retrieve(r.transfer);
        const [prior]=await q('SELECT * FROM sf_test_recovery WHERE order_id=?',r.id);
        if (prior && (prior.confirmed || prior.ticket!==ticket || prior.operator!==owner)) return blocked();
        let result;
        if (prior && transfer.reversed===true && transfer.amount_reversed===amount) {
            // Lost provider response. Confirm the exact original operation only.
            checkTransfer(transfer,r,'reversed');
            result=transfer.reversals?.data?.find(x=>x.metadata?.ticket===ticket);
        } else {
            checkTransfer(transfer,r);
            const balance=await stripe.balance.retrieve({},ctx);
            verify(balance.livemode===false && balance.available.some(x=>x.currency==='usd' && x.amount>=amount));
            if (!prior) {
                const claimed=await q(`INSERT OR IGNORE INTO sf_test_recovery(order_id,ticket,operator,amount)
                    SELECT t.id,h.id,h.assigned,d.amount ${eligible} RETURNING order_id`,...args);
                if (!claimed.length) return blocked();
            } else if (prior.started<Math.floor(Date.now()/1000)-23*3600) return blocked();
            result=await stripe.transfers.createReversal(r.transfer,{amount,metadata:{ticket,order:r.id}},
                {idempotencyKey:'sf-test-recover-'+r.id});
        }
        verify(result?.object==='transfer_reversal' && result.id?.startsWith('trr_') && result.transfer===r.transfer &&
            result.amount===amount && result.currency==='usd' && result.livemode!==true &&
            result.metadata?.order===r.id && result.metadata.ticket===ticket);
        const changed=await q(`UPDATE sf_test_recovery SET reversal=?,confirmed=unixepoch()
            WHERE order_id=? AND ticket=? AND reversal IS NULL RETURNING amount`,result.id,r.id,ticket);
        return changed.length?{status:200,body:{recovered:amount}}:blocked();
    } catch {
        return {status:503,body:{error:'Recovery unconfirmed. Review the original test refund, seller balance and transfer before retrying this case.'}};
    }
}
