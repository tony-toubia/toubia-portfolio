import { deliveryIssues } from './checkout-core.mjs?v=2';

const events={
    quoted:'Quote ready',paid:'Payment confirmed',label:'Shipping label created',review:'Label needs review',
    closed:'Reservation released',cancelled:'Order canceled',void:'Quote withdrawn',transit:'Carrier scan',
    delivered:'Delivery scan',issue:'Buyer reported a problem',accepted:'Buyer accepted the items',
    escalated:'Sent to independent review',decision_release:'Reviewer approved seller release',
    decision_refund:'Refund approved',refund_requested:'Refund requested',refund_pending:'Refund processing',
    refund_succeeded:'Buyer refunded',refund_failed:'Refund needs review',label_succeeded:'Unused label refunded',
    label_review:'Label refund needs review',payout_paid:'Test payout paid',payout_failed:'Test payout failed',
    payout_canceled:'Test payout canceled',
};
function outcome(r,money) {
    if (r.status) return events['refund_'+r.status]+' · '+money(r.amount);
    if (r.delta) return (r.delta>0?'+':'−')+Math.abs(r.delta).toLocaleString()+' pieces · Test inventory';
    if (r.state==='void') return 'Quote withdrawn';
    if (r.state==='closed') return r.paid?'Test ended':'Canceled';
    return 'Hold expired';
}
export function testDesk({btn,esc,when,money,trade,itemLabel}) {
    let notices=[],history=[],reviews=[],receipt,limit=30;
    function load(data) {
        notices=data.notices||[];
        history=data.history||[];
        reviews=data.reviews||[];
        receipt=null;
    }
    const count=()=>notices.filter(n=>n.unread).length;
    function render() {
        if (receipt) {
            const r=receipt, info=r.contents;
            return `<section class="mk-desk"><h3>${esc(r.title)}</h3>
                <strong>${outcome(r,money)}</strong>
                ${r.issue_reason?`<p>${esc(deliveryIssues[r.issue_reason])} · ${r.decision==='release'?'Seller release approved':r.decision==='accepted'?'Resolved by buyer':r.decision==='refund'?'Refund approved':'In review'}</p>`:''}
                ${r.postage==='review'?'<p>Check the original label refund with Shippo. Do not create a second request.</p>':''}
                ${r.postage==='succeeded'?'<p>Unused label refund confirmed.</p>':''}
                <p>${info.kind==='kit'?`${info.owned} of ${info.units} · ${esc(info.condition)}${info.lines.length?' · Listed omissions':' · Complete'}`:`${info.units} pieces agreed`}</p>
                ${info.lines.slice(0,limit).map(l=>`<div class="stock-row">${itemLabel?itemLabel(l.key):esc(l.key)}<span class="mk-cost">× ${l.qty} ${esc(l.condition||'')}</span></div>`).join('')}
                ${info.lines.length>limit?btn('testReceiptMore','Show more pieces'):''}
                <small>Test inventory only. Your collection is unchanged.</small>${btn('testOrders','Back to orders')}</section>`;
        }
        const unread=count();
        return `${reviews.map((r,i)=>`<section class="mk-desk"><h3>Independent review · ${esc(r.title)}</h3>
            <b>${esc(deliveryIssues[r.issue_reason])} · ${r.units} pieces · ${money(r.total)}</b>
            <dl class="mk-bill"><div><dt>Carrier scan</dt><dd>${when(r.transit_at)}</dd></div>
            <div><dt>Delivered</dt><dd>${when(r.delivered_at)}</dd></div>
            <div><dt>Problem reported</dt><dd>${when(r.opened)}</dd></div></dl>
            <small>Decisions are final for this test order. Releasing the seller records the inventory transfer.</small>
            <div class="stock-actions">${btn('testRuleRefund','Refund buyer',i)}${btn('testRuleRelease','Approve seller release',i)}</div></section>`).join('')}
            ${notices.length?`<details class="mk-desk"><summary>Notifications · ${unread?unread+' unread':'Up to date'}</summary>
            ${unread?btn('testRead','Mark read'):''}
            ${notices.map(n=>`<div class="mk-update"><span>${n.unread?'● ':''}${esc(events[n.event]||'Order updated')}</span>
            <small>${esc(n.title||'Test order')} · ${when(n.created)}</small></div>`).join('')}</details>`:''}
            ${history.length?`<details class="mk-desk" open><summary>Test inventory &amp; receipts</summary>
            <p>Test entries only. Your collection is unchanged.</p>
            ${history.map((r,i)=>`<div class="mk-update"><b>${esc(r.title)}</b><span>${outcome(r,money)}</span>
                <small>${when(r.created)}${r.postage==='review'?' · Label needs review':''}</small>
                <div class="stock-actions">${btn('testReceipt','View receipt',i)}
                ${['requested','pending'].includes(r.status)||['checking','queued'].includes(r.postage)?btn('testResume','Check refund',i):''}</div></div>`).join('')}</details>`:''}`;
    }
    async function act(action,key) {
        if (action==='testReceiptMore') { limit+=30; return 'orders'; }
        if (action==='testRead') {
            await trade(action,{through:Math.max(...notices.map(n=>n.id))});
        } else if (action==='testReceipt') {
            receipt=(await trade(action,{id:history[key].id})).receipt;
            limit=30;
            return 'orders';
        } else if (action==='testResume') {
            if (!confirm('Check or resume this test refund using the original order?')) return;
            await trade(action,{id:history[key].id,confirm:true});
        } else {
            const r=reviews[key];
            if (!confirm(action==='testRuleRefund'?`Refund ${money(r.total)} to the test buyer? This decision is final.`:
                'Approve the test seller and record the inventory transfer? This decision is final.')) return;
            await trade(action,{id:r.id,confirm:true});
        }
        return 'refresh';
    }
    return {load,render,act,count,showingReceipt:()=>!!receipt};
}
