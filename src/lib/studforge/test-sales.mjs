// Group test orders by UTC payment month. Include action items after the hold expires,
// and older test sales which predate the optional itemized receipt.
const source=`FROM sf_test_orders t
    JOIN sf_accounts b ON b.id=t.buyer JOIN sf_accounts s ON s.id=t.seller`;
const scope=`WHERE t.seller=? AND t.mode=? AND b.origin=? AND s.origin=? AND t.paid IS NOT NULL`;
const period="strftime('%Y-%m',t.paid,'unixepoch')";
const validMonth=value=>typeof value==='string' && /^20\d{2}-(0[1-9]|1[0-2])$/.test(value);

function followUp(r,mode) {
    if (r.reversed) return 'reversed';
    if (r.refund==='failed') return 'refundFailed';
    if (r.refund==='pending' || r.refund==='requested') return 'refundPending';
    if (r.postage==='review') return 'labelReview';
    if (['checking','queued','requested'].includes(r.postage)) return 'labelPending';
    if (r.bank==='canceled' || r.bank==='failed') return 'payoutFailed';
    if (r.refund==='succeeded' || r.bank==='paid') return null;
    if (r.bank) return 'payoutPending';
    if (r.openCase) return 'case';
    if (r.deliveryProblem) return 'shipping';
    if (r.expired) return 'expired';
    if (r.state==='issuing' || r.state==='review') return 'checkLabel';
    if (r.state==='paid') return 'label';
    if (r.state==='closed') return mode==='sandbox'?'closedUnpaid':null;
    if (r.accepted && mode==='sandbox') return 'payoutReady';
    return null;
}

function sale(row,mode) {
    const {id,kind,title,paid,items,shipping,total,commission,processing,proceeds,bank,refund,postage}=row;
    const returned=refund==='succeeded'?row.refundAmount:0;
    const paidOut=bank==='paid'?row.bankAmount:0;
    const chargeFee=mode==='sandbox' && row.charged===total?row.fee:null;
    // Never recompute a promised transfer from an updated card fee. The
    // difference is for review, not an instruction to collect more money.
    const variance=chargeFee===null?null:chargeFee-processing;
    const needsCheck=mode==='sandbox' && (chargeFee===null || (returned>0 && row.bookedRefund!==-returned) ||
        (paidOut>0 && (row.bookedTransfer!==-paidOut || row.bookedPayout!==-paidOut)));
    const action=followUp(row,mode);
    const flag=action || (needsCheck?'verify':variance?'variance':null);
    return {id,kind,title,paid,items,shipping,total,commission,processing,proceeds,
        bank,refund,postage,returned,paidOut,chargeFee,variance,needsCheck,flag,accepted:!!row.accepted};
}

export async function salesStatement(q,owner,origin,mode,month) {
    if (!['sandbox','simulate'].includes(mode) || !owner || (month!==undefined && !validMonth(month)))
        return {status:400,body:{error:'Select a test sales month.'}};
    const scopeArgs=[owner,mode,origin,origin];
    const periods=await q(`SELECT DISTINCT ${period} AS month ${source} ${scope} ORDER BY month DESC`,...scopeArgs);
    const months=periods.map(p=>p.month).filter(validMonth);
    month??=months[0];
    if (!month || !months.includes(month)) return {status:200,body:{months,month,rows:[]}};
    // Each join is one-to-one. A payout and a transfer are the same money
    // moving through two accounts and never two seller payments.
    const rows=await q(`SELECT t.id,t.kind,t.paid,t.state,p.title,
        json_extract(t.quote,'$.items') AS items,json_extract(t.quote,'$.shipping') AS shipping,
        json_extract(t.quote,'$.total') AS total,json_extract(t.quote,'$.processing') AS processing,
        json_extract(t.quote,'$.commission') AS commission,json_extract(t.quote,'$.proceeds') AS proceeds,
        EXISTS(SELECT 1 FROM sf_test_recovery WHERE order_id=t.id) OR
        EXISTS(SELECT 1 FROM sf_test_activity f WHERE f.order_id=t.id AND f.kind IN
            ('recovery','transferReturn','refundReturn','bankReturn','withdrawal','dispute')) AS reversed,
        d.status AS bank,d.amount AS bankAmount,r.status AS refund,r.amount AS refundAmount,r.postage,
        c.order_id IS NOT NULL AND c.decision IS NULL AS openCase,m.order_id IS NOT NULL AS accepted,
        sh.status IN ('failure','returned') AND e.delivered_at IS NULL AS deliveryProblem,
        t.state<>'closed' AND t.deadline<=unixepoch() AS expired,
        ch.amount AS charged,ch.fee,rf.amount AS bookedRefund,tr.amount AS bookedTransfer,po.amount AS bookedPayout
        ${source}
        LEFT JOIN sf_test_receipts p ON p.order_id=t.id
        LEFT JOIN sf_test_moves m ON m.order_id=t.id
        LEFT JOIN sf_test_cases c ON c.order_id=t.id
        LEFT JOIN sf_test_delivery e ON e.order_id=t.id
        LEFT JOIN sf_test_shipping sh ON sh.order_id=t.id
        LEFT JOIN sf_test_disbursements d ON d.order_id=t.id
        LEFT JOIN sf_test_refunds r ON r.order_id=t.id
        LEFT JOIN sf_test_finance ch ON ch.order_id=t.id AND ch.kind='charge'
        LEFT JOIN sf_test_finance rf ON rf.order_id=t.id AND rf.kind='refund'
        LEFT JOIN sf_test_finance tr ON tr.order_id=t.id AND tr.kind='transfer'
        LEFT JOIN sf_test_finance po ON po.order_id=t.id AND po.kind='payout'
        ${scope}
          AND t.paid>=unixepoch(?||'-01') AND t.paid<unixepoch(?||'-01','+1 month')
        ORDER BY t.paid DESC,t.id DESC`,...scopeArgs,month,month);
    return {status:200,body:{months,month,rows:rows.map(r=>sale(r,mode))}};
}
