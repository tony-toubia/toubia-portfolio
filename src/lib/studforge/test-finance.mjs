import { readCharge, checkPayout, checkTransfer } from './test-payouts.mjs';

function verify(condition) {
    if (!condition) throw Error('Unmatched test balance record');
}

// Stripe signs debits as negative. The connected bank payout and the platform
// transfer belong to different accounts and must never be added together.
function entry(kind,obj,amount) {
    const b=obj.balance_transaction;
    verify(b?.id?.startsWith('txn_') && b.source===obj.id && b.currency==='usd' &&
        b.amount===amount && [b.fee,b.net,b.amount,b.available_on].every(Number.isSafeInteger) &&
        b.net===b.amount-b.fee && b.available_on>0 && ['pending','available'].includes(b.status));
    return {kind,amount,fee:b.fee,net:b.net,available:b.available_on};
}

export async function reconcileFees(q,stripe,row) {
    const quote=JSON.parse(row.quote);
    const charge=await readCharge(stripe,row,quote,true);
    const lines=[entry('charge',charge,quote.total)];
    const [d]=await q('SELECT * FROM sf_test_disbursements WHERE order_id=?',row.id);
    const [r]=await q('SELECT * FROM sf_test_refunds WHERE order_id=?',row.id);
    const options={expand:['balance_transaction']};
    verify(!d || !r);
    if (r?.refund || charge.amount_refunded) {
        verify(r?.charge===charge.id && r.refund?.startsWith('re_') && r.amount===quote.total);
        const refund=await stripe.refunds.retrieve(r.refund,options);
        verify(refund?.id===r.refund && refund.object==='refund' && (refund.livemode??false)===false &&
            refund.charge===charge.id && refund.metadata?.order===row.id && refund.currency==='usd' &&
            refund.amount===quote.total && refund.status==='succeeded' && charge.amount_refunded===quote.total);
        lines.push(entry('refund',refund,-r.amount));
    }
    if (d?.transfer) {
        verify(d.charge===charge.id && d.amount===quote.proceeds && d.recipient===quote.recipient &&
            d.transfer.startsWith('tr_'));
        const transfer=await stripe.transfers.retrieve(d.transfer,options);
        checkTransfer(transfer,d);
        lines.push(entry('transfer',transfer,-d.amount));
        if (d.payout) {
            verify(d.payout.startsWith('po_'));
            const payout=await stripe.payouts.retrieve(d.payout,options,{stripeAccount:d.recipient});
            checkPayout(payout,d);
            verify(!['failed','canceled'].includes(payout.status));
            lines.push(entry('payout',payout,-d.amount));
        }
    }
    await q('INSERT OR IGNORE INTO sf_test_charges(order_id,charge) VALUES(?,?)',row.id,charge.id);
    await q(`INSERT OR REPLACE INTO sf_test_finance(order_id,kind,amount,fee,net,available)
        SELECT ?,json_extract(value,'$.kind'),json_extract(value,'$.amount'),json_extract(value,'$.fee'),
        json_extract(value,'$.net'),json_extract(value,'$.available') FROM json_each(?)`,row.id,JSON.stringify(lines));
}
