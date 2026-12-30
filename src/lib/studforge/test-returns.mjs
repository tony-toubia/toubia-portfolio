import { parcels } from '../../../public/studforge/js/checkout-core.mjs';
import { sampleAddress } from './test-providers.mjs';
import { resumeRefund } from './test-refunds.mjs';

const conflict=()=>({status:409,body:{error:'This test order changed. Refresh it before continuing.'}});
const unavailable=()=>({status:503,body:{error:'Shippo could not confirm this test return. Refresh and check the original request.'}});
const valid=`SELECT id FROM sf_test_orders t JOIN sf_test_cases c ON c.order_id=t.id
    JOIN sf_test_delivery e ON e.order_id=t.id
    WHERE t.id=? AND t.state='label' AND t.paid IS NOT NULL AND t.deadline>unixepoch()
      AND EXISTS(SELECT 1 FROM sf_test_holds h WHERE h.ref=t.ref AND h.kind=t.kind
          AND h.deadline=t.deadline AND h.seller=t.seller AND h.buyer=t.buyer)
      AND c.decision IS NULL AND c.escalated IS NULL AND e.delivered_at IS NOT NULL
      AND e.issue_reason IN ('wrong','missing','damaged') AND e.accepted_at IS NULL
      AND NOT EXISTS(SELECT 1 FROM sf_test_refunds WHERE order_id=t.id)
      AND NOT EXISTS(SELECT 1 FROM sf_test_disbursements WHERE order_id=t.id)`;

export async function routeFor(q,row,mode) {
    const places=JSON.parse(row.quote||'{}').places;
    if (row.id) return places||{sender:'default',buyer:'default'};
    const [route]=await q(`SELECT COALESCE((SELECT place FROM sf_test_routes WHERE owner=? AND mode=?),'default') AS sender,
        COALESCE((SELECT place FROM sf_test_routes WHERE owner=? AND mode=?),'default') AS buyer`,row.seller,mode,row.buyer,mode);
    return route;
}
export async function details(q,row,seller,mode,order) {
    if (order.state==='paused') return order;
    const places=await routeFor(q,row,mode);
    const place=seller?places.sender:places.buyer;
    const {street1,city,state,zip}=sampleAddress(seller,place);
    order.address={place,street1,city,state,zip};
    if (row.id && row.paid && !row.refund_status && !row.accepted_at && !row.decision && !row.issue_at) {
        order.autoStock=!!(await q('SELECT 1 FROM sf_test_stock_opt WHERE order_id=? AND owner=?',
            row.id,seller?row.seller:row.buyer)).length;
    }
    if (row.return_stage && !row.decision) {
        order.back={stage:row.return_stage};
        const label=JSON.parse(row.return_label||'null');
        if (label && !row.escalated) {
            order.back.tracking=label.tracking;
            if (!seller && row.return_stage==='label') order.back.pdf=label.pdf;
        }
    }
    return order;
}

export async function preference(q,row,seller,mode,input) {
    const owner=seller?row.seller:row.buyer;
    if (input.action==='testPlace') {
        if (row.id || !['default','studio'].includes(input.place)) return conflict();
        const result=await q(`INSERT INTO sf_test_routes(owner,mode,place)
            SELECT ?,?,? WHERE NOT EXISTS (SELECT 1 FROM sf_test_orders WHERE kind=? AND ref=? AND deadline=?
                AND state NOT IN ('void','closed'))
            ON CONFLICT(owner,mode) DO UPDATE SET place=excluded.place RETURNING place`,
            owner,mode,input.place,row.kind,row.ref,row.deadline);
        return result.length?null:conflict();
    }
    if (!row.paid || typeof input.enabled!=='boolean') return conflict();
    const allowed=`SELECT t.id FROM sf_test_orders t JOIN sf_test_delivery d ON d.order_id=t.id
        WHERE t.id=? AND t.state IN ('paid','label') AND t.deadline>unixepoch()
        AND d.accepted_at IS NULL AND d.issue_at IS NULL
        AND NOT EXISTS(SELECT 1 FROM sf_test_refunds WHERE order_id=t.id)`;
    const result=input.enabled?
        await q(`INSERT OR IGNORE INTO sf_test_stock_opt(owner,order_id) SELECT ?,id FROM (${allowed}) RETURNING order_id`,owner,row.id):
        await q(`DELETE FROM sf_test_stock_opt WHERE owner=? AND order_id IN (${allowed}) RETURNING order_id`,owner,row.id);
    return result.length?null:conflict();
}

async function label(q,row,services,action) {
    const original=JSON.parse(row.quote), metadata='return-'+row.id;
    let quote=JSON.parse(row.return_quote||'null'), result;
    try {
        if (action==='testReturnLabel' && row.return_stage==='approved') {
            const rate=await services.rate(parcels[original.parcel],false,original.places,true);
            quote={rate:rate.id,service:rate.service,shipping:rate.shipping,qr:false};
            const claim=await q(`UPDATE sf_test_returns SET stage='issuing',quote=?,started=unixepoch()
                WHERE stage='approved' AND order_id IN (${valid}) RETURNING started`,JSON.stringify(quote),row.id);
            if (!claim.length) return conflict();
            result=await services.label(metadata,quote);
        } else if (action==='testReturnCheck' && row.return_stage==='issuing' && services.recover) {
            result=await services.recover(metadata,quote,row.return_started);
            // Only a confirmed provider error with no label or tracking permits a retry.
            if (result===null) {
                await q(`UPDATE sf_test_returns SET stage='approved',quote=NULL,started=NULL
                    WHERE stage='issuing' AND quote=? AND order_id IN (${valid})`,row.return_quote,row.id);
                return null;
            }
        } else if (action==='testReturnRefresh' && row.return_stage==='label' && services.mode==='sandbox') {
            const saved=JSON.parse(row.return_label);
            if (!saved.transaction) return conflict();
            result=await services.label(metadata,quote,saved.transaction);
            if (result.tracking!==saved.tracking) return conflict();
        } else return conflict();
    } catch {return unavailable();}
    if (!result?.tracking || services.mode==='sandbox' && (!result.transaction || !result.pdf)) return unavailable();
    const saved=await q(`UPDATE sf_test_returns SET stage='label',issued=coalesce(issued,unixepoch()),label=?
        WHERE stage=? AND quote=? AND order_id IN (${valid}) RETURNING order_id`,
        JSON.stringify(result),action==='testReturnRefresh'?'label':'issuing',JSON.stringify(quote),row.id);
    return saved.length?null:conflict();
}

export async function returnScan(q,origin,id,scan,mode='sandbox',sample=false) {
    if (!['transit','delivered','failure','returned'].includes(scan?.status) || !scan.tracking ||
        !Number.isSafeInteger(scan.updated) || scan.updated>Date.now()+300000) return false;
    const result=await q(`UPDATE sf_test_returns SET stage=?,scanned=CAST(? AS INTEGER)
        WHERE order_id IN (${valid}) AND stage IN ('label','transit','failure')
        AND issued*1000<=CAST(? AS INTEGER) AND (scanned IS NULL OR scanned<CAST(? AS INTEGER))
        AND json_extract(label,'$.tracking')=?
        AND EXISTS (SELECT 1 FROM sf_test_orders t JOIN sf_accounts b ON b.id=t.buyer JOIN sf_accounts s ON s.id=t.seller
            WHERE t.id=sf_test_returns.order_id AND t.mode=? AND b.origin=? AND s.origin=?)
        AND (?='sample' OR (length(json_extract(label,'$.transaction'))>0 AND
            (SELECT COUNT(*) FROM sf_test_parcels WHERE tracking=?)=1)) RETURNING order_id`,
        scan.status,scan.updated,id,scan.updated,scan.updated,scan.tracking,mode,origin,origin,sample?'sample':'carrier',scan.tracking);
    return !!result.length;
}

export async function merchandiseReturn(q,row,seller,origin,action,services) {
    if (!row.id || row.escalated || row.decision || !row.issue_at || !row.delivered_at ||
        row.issue_reason==='not_received' || row.payout_status || row.accepted_at) return conflict();
    const stage=row.return_stage;
    if (action==='testRequestReturn' && !seller && !stage) {
        const result=await q(`INSERT OR IGNORE INTO sf_test_returns(order_id,stage)
            SELECT id,'requested' FROM (${valid}) RETURNING order_id`,row.id);
        return result.length?null:conflict();
    }
    if (action==='testApproveReturn' && seller && stage==='requested') {
        const result=await q(`UPDATE sf_test_returns SET stage='approved',approved=unixepoch()
            WHERE stage='requested' AND order_id IN (${valid}) RETURNING order_id`,row.id);
        return result.length?null:conflict();
    }
    if (!seller && ['testReturnLabel','testReturnCheck','testReturnRefresh'].includes(action))
        return label(q,row,services,action);
    if (seller && action==='testReturnReceived' && stage==='delivered') {
        const result=await q(`UPDATE sf_test_returns SET stage='received',received=unixepoch()
            WHERE stage='delivered' AND order_id IN (${valid}) RETURNING order_id`,row.id);
        return result.length?resumeRefund(q,row,services):conflict();
    }
    if (!['label','transit','failure'].includes(stage)) return conflict();
    const {tracking,transaction}=JSON.parse(row.return_label);
    const direct=action==='testReturnCarrier' && services.mode==='sandbox' && transaction;
    let scan;
    try {
        if (direct) scan=await services.tracking(tracking);
        else {
            const status=action==='testReturnTransit' && !seller && stage==='label'?'transit':
                action==='testReturnDelivery' && seller && stage==='transit'?'delivered':'';
            if (!status) return conflict();
            if (services.mode==='sandbox') await services.scan(status);
            scan={tracking,status,updated:Math.max(Date.now(),(row.return_scanned||0)+1)};
        }
    } catch {return unavailable();}
    return await returnScan(q,origin,row.id,scan,services.mode,!direct)?null:conflict();
}
