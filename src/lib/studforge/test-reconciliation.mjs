// Notifications can arrive twice, out of sequence, or after the hold ends.
// Read only an existing provider object. Never transfer funds or buy/void a
// label in this path. The existing D1 triggers handle notifications and holds.
const parties=`JOIN sf_accounts b ON b.id=t.buyer JOIN sf_accounts s ON s.id=t.seller
    WHERE b.origin=? AND s.origin=? AND t.mode='sandbox' AND t.paid IS NOT NULL AND t.id=?`;

async function payout(q,origin,services,id,owner,event) {
    const [record]=await q(`SELECT d.*,t.seller FROM sf_test_orders t
        JOIN sf_test_disbursements d ON d.order_id=t.id
        JOIN sf_test_sellers m ON m.seller=t.seller AND m.account=d.recipient
        ${parties} AND d.amount=json_extract(t.quote,'$.proceeds')
        AND d.recipient=json_extract(t.quote,'$.recipient')`,origin,origin,id);
    if (!record?.transfer) return false;
    if (event) {
        const obj=event.data.object;
        if (event.account!==record.recipient || obj.metadata.transfer!==record.transfer ||
            obj.amount!==record.amount || obj.currency!=='usd' || obj.livemode!==false ||
            obj.object!=='payout' || !obj.id?.startsWith('po_')) return false;
        // A delivery can beat the response from payout creation. Ask Stripe
        // to retry instead of allowing a notification to bind an unknown ID.
        if (!record.payout) throw Error('Awaiting payout reference');
        if (obj.id!==record.payout) return false;
    } else if (!record.payout || record.seller!==owner) return false;
    await services.refreshPayout(q,record);
    return true;
}

async function refund(q,origin,services,id,owner,event) {
    const [record]=await q(`SELECT r.*,t.buyer,t.seller FROM sf_test_orders t
        JOIN sf_test_refunds r ON r.order_id=t.id
        ${parties} AND r.amount=json_extract(t.quote,'$.total')`,origin,origin,id);
    if (!record?.charge) return false;
    let ref=record.refund;
    if (event) {
        const obj=event.data.object;
        if (obj.object!=='refund' || !obj.id?.startsWith('re_') || obj.charge!==record.charge ||
            obj.amount!==record.amount || obj.currency!=='usd' || (ref && obj.id!==ref) ||
            (obj.livemode!==undefined && obj.livemode!==false)) return false;
        // Recover a lost create response only after Stripe confirms the
        // existing refund and its charge, amount, currency and order metadata.
        ref=obj.id;
    } else if (owner!==record.buyer && owner!==record.seller) return false;
    if (!ref?.startsWith('re_')) return false;
    const current=await services.refund({...record,refund:ref});
    if (current.id!==ref) throw Error('Unconfirmed refund');
    if (current.status!==record.status || !record.refund) {
        // A failed refund can supersede an apparent success. Never let an
        // older pending response roll a completed refund back to processing.
        await q(`UPDATE sf_test_refunds SET status=?,refund=? WHERE order_id=? AND charge=?
            AND (refund IS NULL OR refund=?) AND (status IN ('requested','pending')
            OR (status='succeeded' AND ?='failed'))`,current.status,ref,id,record.charge,ref,current.status);
    }
    return true;
}

export async function checkPayment(q,origin,services,id,owner,kind) {
    if (services?.mode!=='sandbox' || !owner || typeof id!=='string') return false;
    if (kind==='payout') return payout(q,origin,services,id,owner);
    if (kind==='refund') return refund(q,origin,services,id,owner);
    return false;
}

export async function paymentEvent(q,origin,services,event,connect) {
    if (services?.mode!=='sandbox' || event?.livemode!==false) return false;
    const id=event.data?.object?.metadata?.order;
    if (typeof id!=='string' || !id) return false;
    if (connect && ['payout.updated','payout.paid','payout.failed','payout.canceled','payout.created'].includes(event.type))
        return payout(q,origin,services,id,null,event);
    if (!connect && !event.account && ['refund.created','refund.updated','refund.failed'].includes(event.type))
        return refund(q,origin,services,id,null,event);
    return false;
}
