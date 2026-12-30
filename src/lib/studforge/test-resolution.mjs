import { ratingInfo } from './test-trust.mjs';
import { checkPayment } from './test-reconciliation.mjs';
import { resumeRefund } from './test-refunds.mjs';

const conflict=()=>({status:409,body:{error:'The test order changed or is unavailable. Refresh test orders.'}});
const scope=`JOIN sf_accounts a ON a.id=t.buyer JOIN sf_accounts b ON b.id=t.seller
    WHERE a.origin=? AND b.origin=? AND t.mode=? AND (t.buyer=? OR t.seller=?)`;
const reviewer=`EXISTS (SELECT 1 FROM sf_test_reviewers r JOIN sf_accounts a ON a.id=r.owner
    WHERE r.owner=? AND a.origin=? AND r.owner NOT IN (t.buyer,t.seller))`;
const cases=`FROM sf_test_cases c JOIN sf_test_orders t ON t.id=c.order_id
    JOIN sf_test_receipts p ON p.order_id=t.id JOIN sf_test_delivery e ON e.order_id=t.id
    JOIN sf_accounts a ON a.id=t.buyer JOIN sf_accounts b ON b.id=t.seller
    WHERE c.escalated IS NOT NULL AND c.decision IS NULL AND t.state='label'
    AND a.origin=? AND b.origin=? AND t.mode=? AND ${reviewer}`;
const ok=body=>({status:200,body});
export async function desk(q,owner,origin,mode) {
    const args=[origin,origin,mode,owner,owner];
    const notices=await q(`SELECT n.id,n.event,n.created,p.title,
        CASE WHEN t.seller=? THEN n.seller_read ELSE n.buyer_read END IS NULL AS unread
        FROM sf_test_notices n JOIN sf_test_orders t ON t.id=n.order_id
        LEFT JOIN sf_test_receipts p ON p.order_id=t.id ${scope}
        AND (t.seller=? OR (n.event NOT LIKE 'payout_%' AND NOT EXISTS(SELECT 1 FROM sf_test_support h
            WHERE h.order_id=n.order_id AND h.category IN ('balance','appeal') AND n.event LIKE 'help_'||h.id||'_%')))
        ORDER BY unread DESC,n.id DESC LIMIT 50`,owner,...args,owner);
    const history=await q(`SELECT t.id,p.title,p.units,i.delta,r.amount,r.status,r.postage,t.state,
        CASE WHEN i.delta IS NOT NULL AND EXISTS(SELECT 1 FROM sf_test_stock_opt a WHERE a.order_id=t.id AND a.owner=i.owner)
          THEN COALESCE((SELECT command FROM sf_test_stock_log g WHERE g.order_id=t.id AND g.owner=i.owner
            ORDER BY seq DESC LIMIT 1),'review') END AS auto_stock,
        CASE WHEN t.seller=? THEN d.status END AS bank_status,
        t.paid IS NOT NULL AS paid,t.deadline,c.decision,c.escalated,e.issue_reason,p.created
        FROM sf_test_orders t JOIN sf_test_receipts p ON p.order_id=t.id
        LEFT JOIN sf_test_inventory i ON i.order_id=t.id AND i.owner=?
        LEFT JOIN sf_test_disbursements d ON d.order_id=t.id
        LEFT JOIN sf_test_refunds r ON r.order_id=t.id
        LEFT JOIN sf_test_cases c ON c.order_id=t.id
        LEFT JOIN sf_test_delivery e ON e.order_id=t.id ${scope}
        AND (i.delta IS NOT NULL OR t.state IN ('closed','void') OR r.status IS NOT NULL OR t.deadline<=unixepoch())
        ORDER BY CASE WHEN r.status IN ('requested','pending','failed') OR r.postage IN ('requested','checking','queued','review')
            OR (t.seller=? AND d.status IN ('failed','canceled')) THEN 1 ELSE 0 END DESC,
            p.created DESC,p.rowid DESC LIMIT 40`,owner,owner,...args,owner);
    const reviews=await q(`SELECT t.id,p.title,p.units,c.opened,c.escalated,e.transit_at,e.delivered_at,
        (SELECT stage FROM sf_test_returns WHERE order_id=t.id) AS return_stage,
        e.issue_reason,json_extract(t.quote,'$.total') AS total ${cases}
        ORDER BY c.escalated LIMIT 40`,origin,origin,mode,owner,origin);
    for (const item of history) if (!item.bank_status) delete item.bank_status;
    return {notices,history,reviews};
}

export async function deskAction(q,owner,origin,input,services) {
    const {action,id}=input;
    const {mode}=services;
    const args=[origin,origin,mode,owner,owner];
    if (action==='testRead') {
        if (!Number.isSafeInteger(input.through) || input.through<1) return conflict();
        await q(`UPDATE sf_test_notices SET
            buyer_read=CASE WHEN order_id IN (SELECT id FROM sf_test_orders WHERE buyer=?) THEN 1 ELSE buyer_read END,
            seller_read=CASE WHEN order_id IN (SELECT id FROM sf_test_orders WHERE seller=?) THEN 1 ELSE seller_read END
            WHERE id<=CAST(? AS INTEGER) AND order_id IN (SELECT t.id FROM sf_test_orders t ${scope})`,
            owner,owner,input.through,...args);
        return ok({refresh:true});
    }
    if (typeof id!=='string') return conflict();
    if (action==='testFees') {
        if (mode!=='sandbox' || !services.reconcileFees) return conflict();
        const [row]=await q(`SELECT t.*,json_extract(t.quote,'$.items') AS cents FROM sf_test_orders t
            ${scope} AND t.id=? AND t.seller=? AND t.paid IS NOT NULL`,...args,id,owner);
        if (!row) return conflict();
        try {await services.reconcileFees(q,row);}
        catch {return {status:503,body:{error:'No verified test balance update. Check Stripe permissions and whether the transactions have settled.'}};}
    }
    if (action==='testRuleRefund' || action==='testRuleRelease') {
        if (input.confirm!==true) return conflict();
        const result=await q(`UPDATE sf_test_cases SET reviewer=?,decision=?,decided=unixepoch()
            WHERE order_id=? AND order_id IN (SELECT t.id ${cases}
              AND (?='testRuleRefund' OR (e.delivered_at IS NOT NULL AND NOT EXISTS
                  (SELECT 1 FROM sf_test_returns WHERE order_id=t.id AND stage<>'requested')))
              AND NOT EXISTS(SELECT 1 FROM sf_test_disbursements WHERE order_id=t.id)
              AND NOT EXISTS(SELECT 1 FROM sf_test_refunds WHERE order_id=t.id))
            RETURNING decision`,owner,action==='testRuleRefund'?'refund':'release',id,origin,origin,mode,owner,origin,action);
        if (!result.length) return conflict();
        if (action==='testRuleRefund') {
            const [row]=await q(`SELECT *,json_extract(quote,'$.items') AS cents FROM sf_test_orders WHERE id=?`,id);
            const refund=await resumeRefund(q,row,services);
            if (refund?.status>299) return refund;
        }
        return ok({refresh:true});
    }
    if (action==='testResume' && input.confirm===true) {
        const [row]=await q(`SELECT t.*,json_extract(t.quote,'$.items') AS cents FROM sf_test_orders t JOIN sf_test_refunds r ON r.order_id=t.id
            ${scope} AND t.id=? AND t.state IN ('paid','label')`,...args,id);
        if (!row) return conflict();
        const result=await resumeRefund(q,row,services);
        return result?.status>299?result:ok({refresh:true});
    }
    if (action==='testReconcile') {
        try {
            if (!await checkPayment(q,origin,services,id,owner,input.kind)) return conflict();
        } catch {
            return {status:503,body:{error:'Could not verify the latest Stripe test status. Check again shortly.'}};
        }
    }
    if (['testReceipt','testReconcile','testFees'].includes(action)) {
        const [data]=await q(`SELECT p.contents,p.units,p.title,t.state,t.paid,i.delta,r.amount,r.postage,r.status,
            (SELECT stage FROM sf_test_returns WHERE order_id=t.id) AS return_stage,
            c.decision,e.issue_reason,e.transit_at,e.delivered_at,e.accepted_at,c.decided,
            t.quote,t.seller,d.status AS bank_status,d.amount AS bank_amount,
            d.payout IS NOT NULL AS has_payout,r.refund IS NOT NULL AS has_refund
            FROM sf_test_orders t LEFT JOIN sf_test_receipts p ON p.order_id=t.id
            LEFT JOIN sf_test_inventory i ON i.order_id=t.id AND i.owner=?
            LEFT JOIN sf_test_disbursements d ON d.order_id=t.id
            LEFT JOIN sf_test_refunds r ON r.order_id=t.id LEFT JOIN sf_test_cases c ON c.order_id=t.id
            LEFT JOIN sf_test_delivery e ON e.order_id=t.id ${scope} AND t.id=?
            AND (p.order_id IS NOT NULL OR (t.paid IS NOT NULL AND t.seller=?))`,owner,...args,id,owner);
        if (!data) return conflict();
        const {quote,seller,bank_status,bank_amount,has_payout,has_refund,...receipt}=data;
        if (data.contents) receipt.contents=JSON.parse(data.contents);
        else receipt.title='Test payment · No itemized receipt';
        if (data.paid) {
            const {items,shipping,total,commission,processing,proceeds}=JSON.parse(quote);
            receipt.bill={items,shipping,total};
            if (seller===owner) {
                receipt.bill.seller={commission,processing,proceeds};
                if (bank_status) receipt.bill.bank={status:bank_status,amount:bank_amount};
                if (mode==='sandbox') {
                    receipt.finance=await q(`SELECT kind,amount,fee,net,available,checked FROM sf_test_finance
                        WHERE order_id=? ORDER BY kind`,id);
                }
                if (mode==='sandbox' && has_payout) receipt.check='payout';
            }
            if (mode==='sandbox' && has_refund) receipt.check='refund';
        }
        const rating=await ratingInfo(q,owner,origin,mode,id);
        if (rating) receipt.rating=rating;
        return ok({receipt});
    }
    return conflict();
}

export async function escalate(q,row,active) {
    if (!row.issue_at || row.accepted_at || row.refund_status) return conflict();
    const saved=await q(`UPDATE sf_test_cases SET escalated=unixepoch()
        WHERE order_id=? AND escalated IS NULL AND decision IS NULL
        AND EXISTS(SELECT 1 FROM sf_test_orders WHERE id=sf_test_cases.order_id AND state='label' AND ${active})
        AND NOT EXISTS(SELECT 1 FROM sf_test_refunds WHERE order_id=sf_test_cases.order_id)
        RETURNING order_id`,row.id);
    return saved.length?null:conflict();
}
