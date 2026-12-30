const conflict=()=>({status:409,body:{error:'This order changed. Refresh before continuing.'}});
const check=ok=>{ if (!ok) throw Error('Unconfirmed test refund'); };

export function refundServices(stripe,verifiedCharge) {
    return {
        async expire(row) {
            const session=await stripe.checkout.sessions.retrieve(row.session);
            const matches=s=>s.livemode===false && s.id===row.session && s.id.startsWith('cs_test_') &&
                s.client_reference_id===row.id && s.metadata?.order===row.id && s.payment_status==='unpaid';
            if (!matches(session)) return false;
            if (session.status==='expired') return true;
            if (session.status!=='open') return false;
            const ended=await stripe.checkout.sessions.expire(row.session,{}, {idempotencyKey:'sf-expire-'+row.id});
            return matches(ended) && ended.status==='expired';
        },
        verifiedCharge:row=>verifiedCharge(stripe,row,JSON.parse(row.quote)),
        async refund(rec) {
            const refund=rec.refund?await stripe.refunds.retrieve(rec.refund):
                await stripe.refunds.create({charge:rec.charge,amount:rec.amount,metadata:{order:rec.order_id}},
                    {idempotencyKey:'sf-test-refund-'+rec.order_id});
            // Stripe omits livemode on Refund objects. The test-only client and
            // verified Checkout charge establish the mode. Reject any conflicting flag.
            check(refund?.object==='refund' && (refund.livemode===undefined || refund.livemode===false) &&
                refund.id?.startsWith('re_') && refund.charge===rec.charge &&
                refund.currency==='usd' && refund.amount===rec.amount && refund.metadata?.order===rec.order_id &&
                (!rec.refund || rec.refund===refund.id));
            const status=refund.status==='succeeded'?'succeeded':['failed','canceled'].includes(refund.status)?'failed':'pending';
            return {id:refund.id,status};
        },
    };
}

const read=async(q,id)=>(await q('SELECT * FROM sf_test_refunds WHERE order_id=?',id))[0];
const finished=()=>({status:200,body:{closed:true}});

export async function cancelUnpaid(q,row,services,active) {
    if (!['estimate','quoted','open'].includes(row.state)) return conflict();
    if (row.state==='open' && (row.mode!=='sandbox' || !await services.expire(row)))
        return {status:409,body:{error:'Checkout may have completed. Refresh to confirm payment before canceling.'}};
    const result=await q(`UPDATE sf_test_orders SET state='closed' WHERE id=? AND state=? AND paid IS NULL
        AND ${active} RETURNING id`,row.id,row.state);
    return result.length?finished():conflict();
}

// Lock the order before contacting either provider. An unconfirmed response
// leaves the claim in place. A retry uses the same Stripe key and amount.
export async function requestRefund(q,row,seller,action,services,active) {
    const beforeScan=action==='testCancel';
    if (action!=='testRetryRefund') {
        if (row.refund_status || row.payout_status || row.accepted_at || !row.paid ||
            !(beforeScan ? !row.transit_at : seller && row.issue_at && !row.escalated)) return conflict();
        const result=await q(`INSERT OR IGNORE INTO sf_test_refunds(order_id,reason,amount,postage)
            SELECT id,?,json_extract(quote,'$.total'),CASE WHEN state='label' AND e.transit_at IS NULL
                THEN 'requested' ELSE 'none' END
            FROM sf_test_orders JOIN sf_test_delivery e ON e.order_id=sf_test_orders.id
            WHERE id=? AND state=? AND state IN ('paid','label') AND paid IS NOT NULL
              AND e.accepted_at IS NULL AND ${active}
              AND ${beforeScan?'e.transit_at IS NULL':`e.issue_at IS NOT NULL AND EXISTS
                  (SELECT 1 FROM sf_test_cases WHERE order_id=sf_test_orders.id AND escalated IS NULL AND decision IS NULL)`}
              AND NOT EXISTS(SELECT 1 FROM sf_test_disbursements WHERE order_id=sf_test_orders.id)
            RETURNING order_id`,beforeScan?'cancel':'issue',row.id,row.state);
        if (!result.length) return conflict();
    }
    return resumeRefund(q,row,services);
}

export async function resumeRefund(q,row,services) {
    let rec=await read(q,row.id);
    if (!rec || !row.paid || row.mode!==services.mode || rec.status==='failed') return conflict();
    if (services.mode==='simulate') {
        await q(`UPDATE sf_test_refunds SET status='succeeded',postage=CASE WHEN postage='none' THEN 'none'
            ELSE 'succeeded' END WHERE order_id=?`,row.id);
        return finished();
    }
    check(row.mode==='sandbox');
    try {
        if (!rec.charge) {
            const charge=await services.verifiedCharge(row);
            await q(`UPDATE sf_test_refunds SET charge=? WHERE order_id=? AND charge IS NULL`,charge,row.id);
            rec=await read(q,row.id);
            check(rec.charge===charge);
        }
        if (rec.status!=='succeeded') {
            if (!rec.refund && rec.started<Math.floor(Date.now()/1000)-23*3600)
                return {status:409,body:{error:'Check the original test refund in Stripe before continuing.'}};
            const refund=await services.refund(rec);
            await q(`UPDATE sf_test_refunds SET status=?, refund=? WHERE order_id=? AND status=?
                AND (refund IS NULL OR refund=?)`,refund.status,refund.id,row.id,rec.status,refund.id);
            rec=await read(q,row.id);
            if (rec.status!=='succeeded') return null;
        }
    } catch (err) {
        return {status:503,body:{error:err?.statusCode===403?'Check Stripe test key permissions for Charges and Refunds (Write). Payout stays blocked. Resume this refund after access is restored.':
            'Stripe could not confirm the test refund. Refresh the order before retrying.'}};
    }
    if (['requested','queued'].includes(rec.postage)) {
        // Shippo does not share Stripe's idempotency key. A lost POST must
        // go to manual review, never an automatic second refund.
        if (rec.postage==='requested') {
            const claim=await q(`UPDATE sf_test_refunds SET postage='checking' WHERE order_id=? AND postage='requested'
                RETURNING order_id`,row.id);
            if (!claim.length) return conflict();
        }
        try {
            const label=JSON.parse(row.label);
            const info=await services.voidLabel(label.transaction,rec.label_refund);
            await q(`UPDATE sf_test_refunds SET postage=?,label_refund=? WHERE order_id=?
                AND postage IN ('checking','queued')`,info.status,info.id,row.id);
        } catch {
            if (!rec.label_refund) await q(`UPDATE sf_test_refunds SET postage='review' WHERE order_id=? AND postage='checking'`,row.id);
        }
        rec=await read(q,row.id);
    }
    return ['none','succeeded','review'].includes(rec.postage)?finished():null;
}
