import { deliveryIssues } from '../../../public/studforge/js/checkout-core.mjs';

const conflict=()=>({status:409,body:{error:'The delivery changed. Refresh this test order.'}});

export async function recordDelivery(q,row,seller,input,services,active) {
    if (row.state!=='label' || !row.paid || !row.label || row.payout_status || row.accepted_at) return conflict();
    const {action}=input;
    let event, step, reason='', source='buyer';
    if (action==='testTransit' || action==='testDelivered') {
        if (!seller) return conflict();
        event=action==='testTransit'?'transit':'delivered';
        if (row.delivered_at || !!row.transit_at!==(event==='delivered')) return conflict();
        step=event==='transit'?'s.transit_at IS NULL':'s.transit_at IS NOT NULL AND s.delivered_at IS NULL';
        if (row.mode==='sandbox') {
            if (!JSON.parse(row.label).transaction) return conflict();
            // Only synthetic Shippo tracking numbers. A test label cannot get a real scan.
            try { await services.scan(event); }
            catch { return {status:503,body:{error:'Shippo could not confirm the sample scan. Please try again.'}}; }
            source='shippo';
        } else if (row.mode==='simulate') source='simulate';
        else return conflict();
    } else {
        if (seller || !row.delivered_at) return conflict();
        if (action==='testIssue') {
            if (row.issue_at || typeof input.reason!=='string' || !Object.hasOwn(deliveryIssues,input.reason)) return conflict();
            event='issue';
            reason=input.reason;
        } else if ((action==='testAcceptDelivery' && !row.issue_at) || (action==='testResolveIssue' && row.issue_at)) {
            event='accepted';
        } else return conflict();
        step='s.delivered_at IS NOT NULL AND s.issue_at IS '+(row.issue_at?'NOT NULL':'NULL');
    }
    // Recheck the step during the write. A stale acceptance cannot resolve
    // a newer issue, race a test close or overwrite another scan.
    const saved=await q(`INSERT OR IGNORE INTO sf_test_delivery_events(order_id,event,source,reason)
        SELECT id,?,?,? FROM sf_test_orders JOIN sf_test_delivery s ON s.order_id=sf_test_orders.id
        WHERE id=? AND mode=? AND state='label' AND paid IS NOT NULL AND label IS NOT NULL
          AND s.accepted_at IS NULL AND ${step} AND ${active}
          AND NOT EXISTS (SELECT 1 FROM sf_test_disbursements d WHERE d.order_id=sf_test_orders.id)
        RETURNING event`,event,source,reason,row.id,row.mode);
    return saved.length?null:conflict();
}
