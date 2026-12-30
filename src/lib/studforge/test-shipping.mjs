// Match a scan to the saved label, never to a number sent by a browser.
// Only a confirmed delivery can unlock the buyer's receipt confirmation.
export async function applyScan(q,origin,order,scan,mode='sandbox') {
    if (!['returned','failure','delivered','transit'].includes(scan?.status) ||
        !Number.isSafeInteger(scan.updated) || scan.updated>Date.now()+300000 || !scan.tracking) return false;
    // A recycled number can carry history from an older parcel. Recheck at
    // consumption time too, including for a direct carrier lookup or delayed inbox item.
    const rows=await q(`INSERT INTO sf_test_shipping(order_id,status,updated)
        SELECT t.id,?,CAST(? AS INTEGER) FROM sf_test_orders t
        JOIN sf_accounts b ON b.id=t.buyer JOIN sf_accounts a ON a.id=t.seller
        JOIN sf_test_holds h ON h.ref=t.ref AND h.kind=t.kind AND h.deadline=t.deadline
            AND h.buyer=t.buyer AND h.seller=t.seller
        JOIN sf_test_delivery d ON d.order_id=t.id
        WHERE t.id=? AND t.mode=? AND t.state='label' AND t.paid IS NOT NULL
          AND b.origin=? AND a.origin=? AND json_extract(t.label,'$.tracking')=?
          AND t.paid*1000<=CAST(? AS INTEGER)
          AND (t.mode='simulate' OR (
            length(json_extract(t.label,'$.transaction'))>0
            AND EXISTS (SELECT 1 FROM sf_test_notices n WHERE n.order_id=t.id AND n.event='label'
                AND n.created*1000<=CAST(? AS INTEGER))
            AND NOT EXISTS (SELECT 1 FROM sf_test_orders other
                WHERE other.mode=t.mode AND other.id<>t.id AND other.state='label'
                  AND json_extract(other.label,'$.tracking')=json_extract(t.label,'$.tracking'))
          ))
          AND d.delivered_at IS NULL AND d.accepted_at IS NULL
          AND NOT EXISTS (SELECT 1 FROM sf_test_cases WHERE order_id=t.id AND (escalated IS NOT NULL OR decision IS NOT NULL))
          AND NOT EXISTS (SELECT 1 FROM sf_test_refunds WHERE order_id=t.id)
          AND NOT EXISTS (SELECT 1 FROM sf_test_disbursements WHERE order_id=t.id)
        ON CONFLICT(order_id) DO UPDATE SET status=excluded.status,updated=excluded.updated
          WHERE excluded.updated>sf_test_shipping.updated AND sf_test_shipping.status NOT IN ('returned','delivered')
        RETURNING order_id`,scan.status,scan.updated,order,mode,origin,origin,scan.tracking,scan.updated,scan.updated);
    return rows.length>0;
}

export async function checkCarrier(q,row,origin,action,services) {
    const conflict={status:409,body:{error:'No newer tracking update for this test label. Refresh the order to check its status.'}};
    if (!row.label || row.state!=='label' || row.delivered_at || row.decision || row.escalated) return conflict;
    const {tracking,transaction}=JSON.parse(row.label);
    let scan;
    if (action==='testCarrier' && services.mode==='sandbox' && transaction) {
        try {scan=await services.tracking(tracking);}
        catch {return {status:503,body:{error:'No verified Shippo test scan available. Test labels may never receive carrier scans.'}};}
    } else if (services.mode==='simulate' && row.transit_at && ['testFailure','testReturn'].includes(action)) {
        scan={tracking,status:action==='testReturn'?'returned':'failure',updated:Date.now()};
    }
    if (!scan || !await applyScan(q,origin,row.id,scan,services.mode)) return conflict;
    return null;
}
