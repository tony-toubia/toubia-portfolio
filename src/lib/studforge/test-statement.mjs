// Provider reads only. Test checkout and refunds are never invoked by this module.
// "Posted" is Stripe's balance transaction creation time (UTC), not available_on.
const validMonth=m=>typeof m==='string' && /^20\d\d-(0[1-9]|1[0-2])$/.test(m);
const ok=body=>({status:200,body});
const idOf=v=>typeof v==='string'?v:v?.id;
const inPeriod=(at,start,end)=>at>=start && at<end;
const accountCosts=['stripe_fee','tax_fee','stripe_fx_fee'];
const corrections=['recovery','transferReturn','bankReturn','refundReturn','dispute','disputeReturn'];

export async function readMonth(stripe,account,start,end) {
    const options=account?{stripeAccount:account}:{};
    const rows=[],seen=new Set();
    let cursor;
    // Refuse a truncated statement, even if one of the later pages fails.
    for (let page=0;page<20;page++) {
        const params={created:{gte:start,lt:end},limit:100};
        if (cursor) params.starting_after=cursor;
        const batch=await stripe.balanceTransactions.list(params,options);
        if (!Array.isArray(batch?.data) || typeof batch.has_more!=='boolean' ||
            (batch.has_more && !batch.data.length)) throw Error('Invalid balance page');
        for (const b of batch.data) {
            if (b.object!=='balance_transaction' || b.livemode===true || b.source?.livemode===true ||
                !b.id?.startsWith('txn_') || seen.has(b.id) || b.currency!=='usd' ||
                ![b.created,b.available_on,b.amount,b.fee,b.net].every(Number.isSafeInteger) ||
                !inPeriod(b.created,start,end) || b.net!==b.amount-b.fee ||
                !['available','pending'].includes(b.status)) throw Error('Invalid test statement');
            seen.add(b.id);
            rows.push(b);
            cursor=b.id;
        }
        if (!batch.has_more) return rows;
    }
    throw Error('Statement too large');
}

// Fetch the minimum links missing from the basic statement. Expanding every
// balance source requires a broader permission and can expose unrelated data.
async function linkSources(services,balances,orders,refs,platform) {
    const bySource=new Map(balances.filter(b=>typeof b.source==='string').map(b=>[b.source,b]));
    const needsTransfers=balances.some(b=>typeof b.source==='string' &&
        (platform?b.type==='transfer_refund':['payment','payment_refund'].includes(b.type)));
    if (needsTransfers && services.transferLinks) {
        const transfers=orders.filter(o=>o.transfer && o.created && o.amount>0);
        // Keep provider calls bounded. Unresolved links remain visible as exceptions.
        for (let i=0;i<Math.min(transfers.length,60);i+=5) {
            await Promise.all(transfers.slice(i,Math.min(i+5,60)).map(async o=>{
                let links;
                try {links=await services.transferLinks(o);}
                catch {return;}
                const deposit=bySource.get(links.deposit);
                if (!platform && deposit?.type==='payment') deposit.source={source_transfer:o.transfer};
                for (const rev of links.reversals) {
                    const line=bySource.get(platform?rev.id:rev.destination_payment_refund);
                    if (!line || line.type!==(platform?'transfer_refund':'payment_refund') ||
                        rev.amount!==(platform?line.amount:-line.amount)) continue;
                    line.source={transfer:o.transfer,source_transfer:o.transfer};
                }
            }));
        }
    }
    if (platform && services.refundLink) {
        const external=balances.filter(b=>['refund','refund_failure'].includes(b.type) &&
            typeof b.source==='string' && b.source.startsWith('re_') && !refs.refund.has(b.source));
        for (const line of external.slice(0,12)) {
            try {line.source=await services.refundLink(line.source);}
            catch { /* Keep the original unmatched source. */ }
        }
    }
}

function match(b,side,refs) {
    const {type,source,amount}=b;
    const ref=idOf(source);
    const lookup=(name,key)=>key && refs[name].get(key);
    if (accountCosts.includes(type)) return {kind:'accountCost',valid:true};
    let kind='unknown',row,expected;
    if (side==='platform') {
        if (type==='charge') {
            row=lookup('charge',ref); kind='charge'; expected=row?.total;
        } else if (type==='refund' || type==='refund_failure') {
            row=lookup('refund',ref);
            if (!row && ref?.startsWith('re_') && source?.currency==='usd') {
                const order=lookup('charge',idOf(source.charge));
                if (order && !order.refund && source.amount===order.total)
                    row={...order,refundAmount:order.total,external:true};
            }
            kind=type==='refund'?'refund':'refundReturn';
            expected=kind==='refund'?-row?.refundAmount:row?.refundAmount;
        } else if (type==='transfer') {
            row=lookup('transfer',ref); kind='transfer'; expected=-row?.amount;
        } else if (['transfer_refund','transfer_cancel','transfer_failure'].includes(type)) {
            row=lookup('transfer',idOf(source?.transfer) || ref);
            kind=type==='transfer_refund'?'recovery':'transferReturn';
            if (amount>0 && amount<=row?.amount) expected=amount;
        } else if (type==='adjustment' && source?.object==='dispute') {
            row=lookup('charge',idOf(source.charge)); kind=amount<0?'dispute':'disputeReturn';
            if (Math.abs(amount)<=row?.total) expected=amount;
        }
    } else if (['payout','payout_cancel','payout_failure'].includes(type)) {
        row=lookup('payout',ref); kind=type==='payout'?'payout':'bankReturn';
        expected=kind==='payout'?-row?.amount:row?.amount;
    } else if (type==='payment') {
        row=lookup('transfer',idOf(source?.source_transfer)); kind='deposit'; expected=row?.amount;
    } else if (type==='payment_refund') {
        row=lookup('transfer',idOf(source?.source_transfer)); kind='withdrawal';
        if (amount<0 && -amount<=row?.amount) expected=amount;
    }
    return {kind,row,valid:!!row && expected===amount};
}

export async function statement(q,owner,origin,services,{month,side='seller'}) {
    month??=new Date().toISOString().slice(0,7);
    const {mode}=services;
    if (!validMonth(month) || !['seller','platform'].includes(side))
        return {status:400,body:{error:'Choose a valid UTC month and account.'}};
    const start=Date.parse(month+'-01T00:00:00Z')/1000;
    const end=Date.UTC(Number(month.slice(0,4)),Number(month.slice(5)),1)/1000;
    const [role]=await q(`SELECT f.owner IS NOT NULL AS staff,s.account FROM sf_accounts a
        LEFT JOIN sf_test_finance_readers f ON f.owner=a.id LEFT JOIN sf_test_sellers s ON s.seller=a.id
        WHERE a.id=? AND a.origin=?`,owner,origin);
    const platform=side==='platform';
    if (!role || (platform && !role.staff))
        return {status:403,body:{error:'Platform test statements require finance access.'}};
    const base={month,side,staff:!!role.staff,rows:[],exceptions:[]};
    if (mode!=='sandbox' || (!platform && !role.account?.startsWith('acct_')))
        return ok({...base,unavailable:mode==='simulate'?'simulation':'notConnected'});
    const scope=`JOIN sf_accounts b ON b.id=t.buyer JOIN sf_accounts s ON s.id=t.seller
        WHERE t.paid IS NOT NULL AND t.mode='sandbox' AND b.origin=? AND s.origin=?
        ${platform?'':"AND t.seller=? AND json_extract(t.quote,'$.recipient')=?"}`;
    const args=platform?[origin,origin]:[origin,origin,owner,role.account];
    const orders=await q(`SELECT t.id,t.kind,t.session,t.quote,json_extract(t.quote,'$.items') AS cents,t.paid,p.title,json_extract(t.quote,'$.total') AS total,
        json_extract(t.quote,'$.processing') AS estimate,coalesce(d.charge,r.charge,x.charge) AS charge,
        r.refund,r.amount AS refundAmount,r.started,r.status AS refundState,d.transfer,d.payout,
        d.status,d.amount,d.created,d.recipient FROM sf_test_orders t LEFT JOIN sf_test_receipts p ON p.order_id=t.id
        LEFT JOIN sf_test_disbursements d ON d.order_id=t.id LEFT JOIN sf_test_refunds r ON r.order_id=t.id
        LEFT JOIN sf_test_charges x ON x.order_id=t.id ${scope} ORDER BY d.created DESC`,...args);
    // Legacy sales may lack a transfer/refund reference. Check the original
    // Checkout Session. Neither metadata nor a matching amount alone is proof.
    if (platform) for (const row of orders.filter(o=>!o.charge && inPeriod(o.paid,start,end)).slice(0,12)) {
        try {row.charge=await services.statementCharge(row);}
        catch {continue;} // explicit unverified entry below
        await q('INSERT OR IGNORE INTO sf_test_charges(order_id,charge) VALUES(?,?)',row.id,row.charge);
    }
    const refs=Object.fromEntries(['charge','refund','transfer','payout'].map(k=>[k,
        new Map(orders.filter(o=>o[k]).map(o=>[o[k],o]))]));
    let balances;
    try {balances=await services.readMonth(platform?null:role.account,start,end);}
    catch (e) {
        return ok({...base,unavailable:e?.statusCode===403?'permissions':'incomplete'});
    }
    await linkSources(services,balances,orders,refs,platform);
    const entries=[],counts=new Map();
    const rows=balances.map(b=>{
        const {kind,row,valid}=match(b,side,refs);
        const line={kind,amount:b.amount,fee:b.fee,net:b.net,posted:b.created,available:b.available_on,status:b.status};
        if (row) Object.assign(line,{id:row.id,title:row.title});
        if (!valid) line.flag=row?'mismatch':'unmatched';
        else if (row) {
            entries.push({txn:b.id,order:row.id,kind,amount:b.amount,fee:b.fee,posted:b.created,available:b.available_on});
            const key=row.id+kind;
            counts.set(key,(counts.get(key)||0)+1);
            if (row.external) line.flag='external';
            else if (corrections.includes(kind) || kind==='withdrawal') line.flag='reversal';
            else if (kind==='charge' && row.estimate!==b.fee) line.flag='fee';
        }
        return line;
    });
    for (const line of rows) if (!line.flag && line.id && counts.get(line.id+line.kind)>1) line.flag='duplicate';

    // Preserve only exact matches. Replay never adds another recovery. Previously
    // posted entries are evidence for identifying gaps on a later refresh.
    const prior=await q(`SELECT f.* FROM sf_test_activity f JOIN sf_test_orders t ON t.id=f.order_id
        ${scope} AND f.side=?`,...args,side);
    const exceptions=[];
    for (const o of orders) {
        const expected=platform?[['charge',o.paid],['refund',o.refund && o.started],['transfer',o.transfer && o.created]]:
            [['payout',o.payout && o.created],['deposit',o.transfer && o.created]];
        for (const [kind,at] of expected) {
            if (!at || counts.has(o.id+kind) || prior.some(p=>p.order_id===o.id && p.kind===kind)) continue;
            if (inPeriod(at,start,end)) exceptions.push({id:o.id,title:o.title,kind,flag:o[kind] || kind==='deposit'?'missing':'unverified'});
        }
    }
    for (const p of prior) if (inPeriod(p.posted,start,end) && !entries.some(e=>e.txn===p.txn))
        exceptions.push({id:p.order_id,kind:p.kind,flag:'removed'});
    if (entries.length) await q(`INSERT OR IGNORE INTO sf_test_activity(txn,order_id,side,kind,amount,fee,posted,available)
        SELECT value->>'txn',value->>'order',?,value->>'kind',value->>'amount',value->>'fee',value->>'posted',value->>'available'
        FROM json_each(?)`,side,JSON.stringify(entries));
    const sum=select=>rows.reduce((n,line)=>n+select(line),0);
    return ok({...base,rows,exceptions,net:sum(l=>l.net),accountCosts:sum(l=>l.kind==='accountCost'?-l.net:0),
        fees:sum(l=>l.id?l.fee:0),recovered:sum(l=>l.kind==='recovery' && l.flag==='reversal'?l.amount:0),
        returned:sum(l=>l.kind==='bankReturn' && l.flag==='reversal'?l.amount:0),
        checks:exceptions.length+rows.filter(l=>l.flag).length});
}
