// The receipt journal is independent of these opt-in, reversible practice balances.
const conflict=()=>({status:409,body:{error:'Test inventory changed or is unavailable. Refresh the receipt and review the quantities again.'}});
const scope=(join='')=>`FROM sf_test_orders t JOIN sf_test_receipts r ON r.order_id=t.id
    JOIN sf_test_moves m ON m.order_id=t.id AND m.units=r.units
    JOIN sf_accounts b ON b.id=t.buyer JOIN sf_accounts s ON s.id=t.seller
    ${join}
    WHERE t.id=? AND t.mode=? AND b.origin=? AND s.origin=? AND ? IN (t.buyer,t.seller)
    AND t.paid IS NOT NULL AND t.state IN ('label','closed')
    AND NOT EXISTS(SELECT 1 FROM sf_test_refunds f WHERE f.order_id=t.id)`;
const version=`COALESCE((SELECT MAX(previous)+1 FROM sf_test_stock_log WHERE owner=? AND mode=?),0)`;

async function plan(q,owner,origin,mode,id) {
    // Read version and balances in one snapshot, even when two tabs are open.
    const lines=await q(`SELECT p.part,p.grade,p.current_qty,p.amount,t.seller=? AS selling,r.units,json_extract(r.contents,'$.kind') AS kind,
        ${version} AS revision,(SELECT command FROM sf_test_stock_log
          WHERE order_id=t.id AND owner=? ORDER BY seq DESC LIMIT 1) AS last
        ${scope(`LEFT JOIN sf_test_stock_preview p
            ON p.order_id=t.id AND p.mode=t.mode AND p.owner=? AND p.order_id=?`)} ORDER BY p.part,p.grade,p.sku`,
        owner,owner,mode,owner,owner,id,id,mode,origin,origin,owner);
    const [order]=lines;
    if (!order) return;
    const {revision,last,kind,units}=order, selling=!!order.selling, applied=last==='apply';
    const expected=(selling?-1:1)*(kind==='kit'?1:units);
    // Older receipts don't preserve the supplier lots. Never infer them from a later collection.
    if (lines.reduce((n,l)=>n+l.amount,0)!==expected) return {unavailable:true};
    const changes=lines.map(({part,grade,current_qty,amount})=>({
        part,grade,before:current_qty,after:current_qty+(applied?-amount:amount),
    }));
    return {revision,applied,kind,selling,changes,short:changes.some(l=>l.after<0)};
}

export async function testStock(q,owner,origin,mode,{action,id,confirm,revision}) {
    if (typeof id!=='string' || !['testStockView','testStockApply','testStockUndo'].includes(action)) return conflict();
    const read=()=>plan(q,owner,origin,mode,id);
    const current=await read();
    if (!current) return conflict();
    const ok=stock=>({status:200,body:{stock}});
    if (action==='testStockView') return ok(current);
    if (current.unavailable || confirm!==true || !Number.isSafeInteger(revision) || revision<0) return conflict();
    const command=action==='testStockApply'?'apply':'undo';
    // Unique (owner, mode, previous) binds retries to exactly one order and intent.
    // A fresh change must still have the previewed version when its trigger posts all lines.
    if (current.revision===revision && !current.short && current.applied===(command==='undo')) {
        await q(`INSERT INTO sf_test_stock_log(owner,mode,order_id,command,previous)
            SELECT ?,t.mode,t.id,?,CAST(? AS INTEGER) ${scope()}
            AND ${version}=CAST(? AS INTEGER)`,
            owner,command,revision,id,mode,origin,origin,owner,owner,mode,revision);
    }
    const [written]=await q(`SELECT 1 FROM sf_test_stock_log WHERE owner=? AND mode=? AND previous=?
        AND order_id=? AND command=?`,owner,mode,revision,id,command);
    if (!written) return conflict();
    const stock=await read();
    return stock?ok(stock):conflict();
}
