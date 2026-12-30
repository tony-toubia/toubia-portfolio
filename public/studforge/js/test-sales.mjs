const actions={
    reversed:'Review reversed Stripe activity',
    refundFailed:'Review failed refund in Stripe',refundPending:'Check refund status',
    labelReview:'Review label refund in Shippo',labelPending:'Check label refund',
    payoutFailed:'Review original bank payout',payoutPending:'Check payout status',
    case:'Review buyer report',shipping:'Check delivery problem',expired:'Paid hold expired',
    checkLabel:'Check original label',label:'Prepare shipping label',closedUnpaid:'Closed without payout',
    payoutReady:'Ready for test payout',verify:'Check Stripe balances',variance:'Compare card fees',
};
const iso=seconds=>new Date(seconds*1000).toISOString();
const monthLabel=month=>new Date(month+'-01T00:00:00Z').toLocaleDateString('en-US',{month:'long',year:'numeric',timeZone:'UTC'});
const title=r=>r.title || 'Earlier test payment';
const paidLabel=r=>r.refund?'Refund · '+r.refund:r.bank?'Payout · '+r.bank.replace('_',' '):r.accepted?'Accepted':'Payment received';

export function salesSummary(rows) {
    const sum={paid:0,shipping:0,items:0,returned:0,commission:0,proceeds:0,estimated:0,
        paidOut:0,verified:0,variance:0,chargeFee:0,following:0};
    for (const r of rows) {
        sum.paid+=r.total;
        sum.shipping+=r.shipping;
        sum.items+=r.items;
        sum.returned+=r.returned;
        sum.paidOut+=r.paidOut;
        if (r.flag) sum.following++;
        if (r.chargeFee!==null) {
            sum.verified++;
            sum.chargeFee+=r.chargeFee;
            sum.variance+=r.variance;
        }
        // The original quote is a projection. A pending refund is excluded
        // until resolved and the original processing fee may still exist.
        if (!r.refund) {
            sum.commission+=r.commission;
            sum.estimated+=r.processing;
            sum.proceeds+=r.proceeds;
        }
    }
    return sum;
}

export function salesCSV(rows) {
    const safe=text=>{
        const flat=String(text).replace(/[\u0000-\u001f]+/g,' ');
        const value=/^\s*[=+@-]/.test(flat)?"'"+flat:flat;
        return '"'+value.replaceAll('"','""')+'"';
    };
    const usd=amount=>amount==null?'':(amount/100).toFixed(2);
    const header='Test order,Paid UTC,Source,Item,Items USD,Shipping USD,Buyer paid USD,Refunded USD,Original commission USD,Original card estimate USD,Original seller proceeds USD,Checked card fee USD,Fee difference USD,Bank paid USD,Refund status,Payout status,Follow up';
    return [header,...rows.map(r=>[safe(r.id),iso(r.paid),r.kind==='offer'?'Bounty':'Listing',safe(title(r)),
        ...[r.items,r.shipping,r.total,r.returned,r.commission,r.processing,r.proceeds,r.chargeFee,r.variance,r.paidOut].map(usd),
        safe(r.refund||''),safe(r.bank||''),safe(actions[r.flag]||'')].join(','))].join('\r\n')+'\r\n';
}

export function salesView({btn,esc,money,trade,mode}) {
    let data,follow=false,limit=12;
    const line=(name,amount)=>`<div><dt>${name}</dt><dd>${money(amount)}</dd></div>`;
    const rows=()=>follow?data.rows.filter(r=>r.flag):data.rows;
    async function open(month,keep=false) {
        data=await trade('testSales',month?{month}:{});
        if (!keep) { follow=false; limit=12; }
    }
    function render() {
        const {month,months}=data;
        const back=btn('testOrders','← Orders');
        if (!data.rows.length) return `<section class="mk-desk"><h3>My test sales</h3>
            <p>No paid sales for this period. Completed test checkouts will appear here.</p>
            <div class="stock-actions">${back}${btn('testSales','Latest month')}</div></section>`;
        const pos=months.indexOf(month),sum=salesSummary(data.rows),sales=rows();
        const simulation=mode()==='simulate';
        return `<section class="mk-desk mk-sales">
            <div class="stock-actions">${back}<h3>My test sales</h3>${btn('testSalesRefresh','Refresh sales')}
                ${simulation?'':btn('testOpsMonth','Stripe activity',month)}</div>
            <div class="mk-month">${pos<months.length-1?btn('testSalesMonth','‹ Earlier',pos+1):'<span></span>'}
                <strong>${monthLabel(month)}</strong>${pos>0?btn('testSalesMonth','Later ›',pos-1):'<span></span>'}</div>
            <small>Grouped by payment date in UTC. Refunds and payouts update the original month.</small>
            <div class="mk-sales-numbers">
                <div>Buyer payments<b>${money(sum.paid)}</b></div>
                <div>Refunded<b>${money(sum.returned)}</b></div>
                <div>${simulation?'Quoted proceeds':'Bank paid'}<b>${money(simulation?sum.proceeds:sum.paidOut)}</b></div>
            </div>
            <details><summary>Fees &amp; totals</summary>
                <dl class="mk-bill">${line('Item sales',sum.items)}${line('Shipping collected',sum.shipping)}
                ${line('Buyer payments after refunds',sum.paid-sum.returned)}</dl>
                <h4>Quotes without refund requests</h4>
                <dl class="mk-bill">${line('StudForge commission',sum.commission)}${line('Estimated processing',sum.estimated)}
                ${line('Quoted seller proceeds',sum.proceeds)}</dl>
                <small>Original estimates exclude monthly and bank fees. A quote does not confirm payment to your bank.</small>
                ${simulation?'<p>Simulated orders have no bank payouts.</p>':`<h4>Card fees checked · ${sum.verified} of ${data.rows.length}</h4>
                    ${sum.verified?`<dl class="mk-bill">${line('Checked card fees',sum.chargeFee)}
                    ${line('Difference from estimates',sum.variance)}</dl>`:''}
                    <small>Only checked charges count here, including refunded orders. Open a payment to check its latest balances.</small>`}
            </details>
            <div class="stock-actions">${btn('testSalesFilter','All · '+data.rows.length,'all',follow?'':'stock-primary')}
                ${btn('testSalesFilter','Needs attention · '+sum.following,'follow',follow?'stock-primary':'')}
                ${btn('testSalesCSV','Download month CSV')}</div>
            ${sales.slice(0,limit).map((r,i)=>`<button type="button" class="mk-sale" data-act="mk-testSale" data-arg="${i}">
                <span><small>${iso(r.paid).slice(5,10)} · ${r.kind==='offer'?'Bounty':'Listing'} · ${esc(paidLabel(r))}</small>
                <b>${esc(title(r))}</b>${r.flag?`<strong>${actions[r.flag]}</strong>`:''}
                ${!r.title?'<small>Itemized receipt unavailable</small>':''}</span>
                <span>${money(r.total)}<small>View payment ›</small></span></button>`).join('')||'<p>No orders need attention this month.</p>'}
            ${sales.length>limit?btn('testSalesMore','Show more orders'):''}
            <small>Test data only. Download includes all ${data.rows.length} orders for the month.</small>
        </section>`;
    }
    async function act(action,key) {
        if (action==='testSales') await open();
        else if (action==='testSalesMonth') await open(data.months[key]);
        else if (action==='testSalesRefresh') await open(data.month,true);
        else if (action==='testSalesFilter') {follow=key==='follow'; limit=12;}
        else if (action==='testSalesMore') limit+=12;
        else if (action==='testSalesCSV') {
            const url=URL.createObjectURL(new Blob([salesCSV(data.rows)],{type:'text/csv;charset=utf-8'}));
            const a=document.createElement('a');
            a.href=url;
            a.download='studforge-test-sales-'+data.month+'.csv';
            a.click();
            setTimeout(()=>URL.revokeObjectURL(url),1000);
            return;
        }
        return 'orders';
    }
    return {render,act,id:key=>rows()[key]?.id,active:()=>!!data,clear:()=>{data=null;}};
}
