import { randomUUID } from 'node:crypto';

const ok=body=>({status:200,body});
const unavailable=()=>({status:409,body:{error:'Case changed or unavailable. Refresh support.'}});
const scope=`JOIN sf_accounts b ON b.id=t.buyer JOIN sf_accounts s ON s.id=t.seller
    WHERE b.origin=? AND s.origin=? AND t.mode=?`;
const independent=`EXISTS(SELECT 1 FROM sf_test_reviewers u JOIN sf_accounts x ON x.id=u.owner
    WHERE u.owner=? AND x.origin=b.origin AND u.owner NOT IN (t.seller,t.buyer))`;
const context=`LEFT JOIN sf_test_receipts p ON p.order_id=t.id
    LEFT JOIN sf_test_cases c ON c.order_id=t.id LEFT JOIN sf_test_delivery e ON e.order_id=t.id
    LEFT JOIN sf_test_refunds r ON r.order_id=t.id LEFT JOIN sf_test_disbursements d ON d.order_id=t.id
    LEFT JOIN sf_test_shipping sh ON sh.order_id=t.id LEFT JOIN sf_test_ratings v ON v.order_id=t.id`;
const reversal=`EXISTS(SELECT 1 FROM sf_test_activity f WHERE f.order_id=t.id
    AND f.kind IN ('withdrawal','recovery','bankReturn','refundReturn','transferReturn','dispute'))`;
const finding=`c.reviewer IS NOT NULL AND c.decision='refund' AND e.issue_reason IN ('missing','wrong','damaged') AND r.status='succeeded'`;
const categories=['payment','refund','shipping','expired','accuracy','balance'];
const enforcement=['warned','suspended','terminated'];

// The inbox includes paid holds even after the reservation disappears from checkout.
// A support update never changes inventory, money, or the independent delivery ruling.
export async function support(q,owner,origin,mode,input) {
    const {action,id,ticket,revision,category,event,confirm}=input;
    const args=[origin,origin,mode];
    if (action==='testOpsHelp') {
        const rows=await q(`SELECT h.id AS ticket,h.order_id AS id,p.title,h.opened,h.updated,h.category,h.closed,h.event,h.revision,
            h.assigned IS NOT NULL AS assigned,h.assigned=? AS mine,t.seller=? AS seller,t.buyer=? AS buyer,
            (h.reporter=t.seller) AS bySeller,(h.reporter=t.buyer) AS byBuyer,
            h.parent IS NULL OR parent.assigned<>? AS independent,
            h.category='accuracy' AND (${finding}) AND NOT EXISTS(SELECT 1 FROM sf_test_support prior
                WHERE prior.order_id=h.order_id AND prior.event IN ('warned','suspended','terminated')) AS eligible,
            h.event IN ('warned','suspended','terminated') AND t.seller=?
                AND NOT EXISTS(SELECT 1 FROM sf_test_support a WHERE a.parent=h.id) AS canAppeal,
            CASE WHEN h.category='balance' AND t.mode='sandbox' AND d.status IN ('failed','canceled')
                AND h.assigned=? AND EXISTS(SELECT 1 FROM sf_test_finance_readers WHERE owner=h.assigned)
                AND NOT EXISTS (SELECT 1 FROM sf_test_recovery WHERE order_id=t.id AND confirmed IS NOT NULL)
                THEN d.amount END AS recoverable,
            EXISTS(SELECT 1 FROM sf_test_recovery WHERE ticket=h.id AND confirmed IS NULL) AS checking,
            parent.event AS finding,t.state,e.issue_reason,c.decision,c.escalated,r.status AS refund,sh.status AS shipping,
            CASE WHEN t.buyer<>? THEN d.status END AS bank,v.stars,v.detail,
            (SELECT json_group_array(json_object('event',l.event,'at',l.recorded,'mine',l.actor=?))
                FROM (SELECT * FROM sf_test_support_log WHERE ticket=h.id ORDER BY recorded,rowid) l) AS history
            FROM sf_test_support h JOIN sf_test_orders t ON t.id=h.order_id
            LEFT JOIN sf_test_support parent ON parent.id=h.parent ${context} ${scope}
            AND (h.category NOT IN ('balance','appeal') OR t.buyer<>?) AND (? IN (t.buyer,t.seller) OR ${independent})
            ORDER BY h.closed IS NOT NULL,CASE WHEN h.closed IS NULL THEN h.opened END,h.updated DESC,h.id`,
            owner,owner,owner,owner,owner,owner,owner,owner,...args,owner,owner,owner);
        for (const row of rows) {
            row.history=JSON.parse(row.history);
            if (row.buyer && row.category==='accuracy') {
                const privateFinding=v=>enforcement.includes(v)?'fixed':v;
                row.event=privateFinding(row.event);
                for (const item of row.history) item.event=privateFinding(item.event);
                delete row.eligible;
            }
            row.staff=!row.seller && !row.buyer && !!row.independent;
        }
        const attention=await q(`WITH flags AS (
            SELECT t.id,p.title,t.created,t.paid,t.deadline,t.state,
              t.seller=? AS seller,t.buyer=? AS buyer,
              (t.paid IS NOT NULL AND t.state NOT IN ('closed','void') AND t.deadline<=unixepoch()) AS expired,
              (t.state='open' AND (t.deadline<=unixepoch() OR t.created<=unixepoch()-3600)) AS payment,
              (r.status IN ('requested','pending','failed') OR r.postage IN ('review','queued','checking','requested')) AS refund,
              (t.state IN ('issuing','review') OR sh.status IN ('failure','returned') OR
                (e.issue_at IS NOT NULL AND c.decision IS NULL)) AS shipping,
              (e.issue_reason IN ('missing','wrong','damaged') OR v.detail IN ('wrong','missing','condition','damaged')) AS accuracy,
              (d.status IN ('failed','canceled') OR ${reversal}) AS balance
            FROM sf_test_orders t ${context} ${scope} AND (? IN (t.seller,t.buyer) OR ${independent}))
            SELECT * FROM flags WHERE expired OR payment OR refund OR shipping OR accuracy OR (balance AND NOT buyer)
            ORDER BY created`,owner,owner,...args,owner,owner);
        const flags=[];
        for (const r of attention) for (const reason of categories) {
            if (!r[reason] || (r.buyer && reason==='balance')) continue;
            if (rows.some(h=>h.id===r.id && h.category===reason && (!h.closed || reason==='accuracy'))) continue;
            flags.push({id:r.id,title:r.title,category:reason,since:reason==='expired'?r.deadline:r.paid||r.created});
        }
        return ok({rows,flags});
    }
    if (confirm!==true) return unavailable();
    if (action==='testOpsOpen' && typeof id==='string' && categories.includes(category)) {
        const created=await q(`INSERT OR IGNORE INTO sf_test_support(id,order_id,category,reporter,actor)
            SELECT ?,t.id,?,?,? FROM sf_test_orders t ${scope} AND t.id=?
            AND ((? IN (t.buyer,t.seller) AND (?<>'balance' OR t.seller=?)) OR ${independent})
            AND (t.paid IS NOT NULL OR t.state='open')
            AND (?<>'accuracy' OR t.paid IS NOT NULL) RETURNING id`,
            randomUUID(),category,owner,owner,...args,id,owner,category,owner,owner,category);
        return created.length?ok({ticket:created[0].id}):unavailable();
    }
    if (typeof ticket!=='string') return unavailable();
    if (action==='testOpsAppeal') {
        const result=await q(`INSERT OR IGNORE INTO sf_test_support(id,order_id,category,reporter,actor,parent)
            SELECT ?,t.id,'appeal',?,?,h.id FROM sf_test_support h JOIN sf_test_orders t ON t.id=h.order_id
            ${scope} AND h.id=? AND t.seller=? AND h.event IN ('warned','suspended','terminated') RETURNING id`,
            randomUUID(),owner,owner,...args,ticket,owner);
        return result.length?ok({ticket:result[0].id}):unavailable();
    }
    if (action!=='testOpsUpdate' || !Number.isSafeInteger(revision) || revision<0 ||
        !['claimed','returned','investigating','referred','explained','fixed','dismissed','upheld','overturned',...enforcement].includes(event))
        return unavailable();
    const claim=event==='claimed', leave=event==='returned';
    const close=!['claimed','returned','investigating','referred'].includes(event);
    const eligibility=enforcement.includes(event)?
        `h.category='accuracy' AND ${finding} AND NOT EXISTS (SELECT 1 FROM sf_test_support prior
            WHERE prior.order_id=h.order_id AND prior.event IN ('warned','suspended','terminated'))`:
        ['upheld','overturned'].includes(event)?"h.category='appeal'":close?"h.category<>'appeal'":'1';
    const result=await q(`UPDATE sf_test_support SET updated=unixepoch(),actor=?,revision=revision+1,event=?,
        assigned=${leave?'NULL':'?'},closed=${close?'unixepoch()':'NULL'}
        WHERE id=? AND revision=? AND closed IS NULL AND ${claim?'assigned IS NULL':'assigned=?'}
        AND id IN (SELECT h.id FROM sf_test_support h JOIN sf_test_orders t ON t.id=h.order_id
            LEFT JOIN sf_test_support parent ON parent.id=h.parent ${context} ${scope}
            AND ${independent} AND (h.parent IS NULL OR parent.assigned<>?) AND ${eligibility}) RETURNING id`,
        owner,event,...(leave?[]:[owner]),ticket,revision,...(claim?[]:[owner]),...args,owner,owner);
    return result.length?ok({updated:true}):unavailable();
}
