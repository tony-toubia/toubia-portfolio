import { returnTitle } from './test-returns.mjs?v=1';
import { stockView } from './test-stock.mjs?v=1';
import { operations } from './test-operations.mjs?v=1';
import { salesView } from './test-sales.mjs?v=2';
import { deliveryIssues } from './checkout-core.mjs?v=2';

const events={
    payout_recovery_review:'Checking transfer recovery',payout_recovered:'Test seller transfer recovered',
    return_requested:'Buyer requested a return',return_approved:'Return approved',return_label:'Return label ready',
    return_transit:'Return in transit',return_delivered:'Return delivered',return_received:'Seller received the return',
    return_failure:'Return delivery failed',return_returned:'Return sent back to buyer',
    rated:'Verified buyer review recorded',
    quoted:'Quote ready',paid:'Payment confirmed',label:'Shipping label created',review:'Label needs review',
    closed:'Reservation released',cancelled:'Order canceled',void:'Quote withdrawn',transit:'Carrier scan',
    delivered:'Delivery scan',issue:'Buyer reported a problem',accepted:'Buyer accepted the items',
    escalated:'Sent to independent review',decision_release:'Reviewer approved seller release',
    decision_refund:'Refund approved',refund_requested:'Refund requested',refund_pending:'Refund processing',
    refund_succeeded:'Buyer refunded',refund_failed:'Refund needs review',label_succeeded:'Unused label refunded',
    label_review:'Label refund needs review',payout_paid:'Test payout paid',payout_failed:'Test payout failed',
    failure:'Delivery failed',returned:'Returned to sender',
    payout_canceled:'Test payout canceled',
};
function outcome(r,money) {
    if (r.status) return events['refund_'+r.status]+' · '+money(r.amount);
    if (r.delta) return (r.delta>0?'+':'−')+Math.abs(r.delta).toLocaleString()+' pieces · Order receipt';
    if (r.state==='void') return 'Quote withdrawn';
    if (r.state==='closed') return r.paid?'Test ended':'Canceled';
    return r.paid?'Test payment received':'Hold expired';
}
export function testDesk({btn,esc,when,money,trade,itemLabel,mode}) {
    const stock=stockView({btn,esc,trade,itemLabel});
    const ops=operations({trade,btn,esc,money});
    const sales=salesView({btn,esc,money,trade,mode});
    let evidence,caseId;
    async function choosePhoto() {
        const picker=document.createElement('input');
        picker.type='file';
        picker.accept='image/jpeg,image/png,image/webp';
        const file=await new Promise(resolve=>{
            picker.onchange=()=>resolve(picker.files[0]);
            picker.oncancel=()=>resolve();
            picker.click();
        });
        if (!file) return;
        if (file.size>20000000 || !['image/jpeg','image/png','image/webp'].includes(file.type))
            throw Error('Select a JPG, PNG or WebP under 20 MB.');
        const image=await createImageBitmap(file);
        try {
            const canvas=document.createElement('canvas');
            const ratio=Math.min(1,720/Math.max(image.width,image.height));
            canvas.width=Math.max(1,Math.round(image.width*ratio));
            canvas.height=Math.max(1,Math.round(image.height*ratio));
            canvas.getContext('2d').drawImage(image,0,0,canvas.width,canvas.height);
            return canvas.toDataURL('image/jpeg',.8);
        } finally {image.close();}
    }
    function photos() {
        const items=evidence.photos;
        return `<section class="mk-desk"><h3>${evidence.member?'Your case photo':'Case photos'}</h3>
            <p>${evidence.member?'Only you and an independent reviewer after escalation can see your photo. Use test pieces only. Keep faces, names, labels and contact details out of the image.':'Private test evidence. A party may replace or remove their photo during review.'}</p>
            ${items.map(p=>`<figure><img style="width:100%;height:auto" src="${esc(p.photo)}" alt="${esc(p.role)} test evidence">
                <figcaption>${esc(p.role)} · Expires ${when(p.expires)}</figcaption></figure>`).join('')||'<p>No photos submitted.</p>'}
            <small>Photos expire after seven days or when the case closes, whichever comes first.</small>
            <div class="stock-actions">${evidence.member?btn('testPhoto',items.length?'Replace photo':'Add test photo','','stock-primary'):''}
            ${evidence.member&&items.length?btn('testRemovePhoto','Remove photo'):''}
            ${btn('testOrders','Back to orders')}</div></section>`;
    }
    let openOrders=new Map();
    let notices=[],history=[],reviews=[],receipt,receiptId,limit=30,checked=false;
    const bankLabel={
        initiated:'Transfer started',transferred:'Transferred to seller',pending:'Bank payout pending',
        in_transit:'Bank payout in transit',paid:'Bank payout paid',failed:'Bank payout failed',canceled:'Bank payout canceled',
    };
    function finance(r,line) {
        if (!r.finance) return '';
        const labels={charge:'Card payment',refund:'Buyer refund',transfer:'Seller transfer',payout:'Seller bank payout'};
        const payment=r.finance.find(f=>f.kind==='charge');
        return `<details class="mk-desk" ${payment?'open':''}><summary>Stripe test balances</summary>
            ${payment?`<small>Last checked ${when(payment.checked)} · USD. Seller bank payouts are separate from the platform balance.</small>
            <dl class="mk-bill">${line('Card fee vs. estimate',payment.fee-r.bill.seller.processing)}</dl>
            ${r.finance.map(f=>`<h4>${labels[f.kind]} · ${f.kind==='payout'?'Seller':'Platform'}</h4>
                <dl class="mk-bill">${line('Amount',f.amount)}${line('Stripe fee',f.fee)}${line('Net',f.net,true)}</dl>
                <small>Balance date · ${when(f.available)}</small>`).join('')}`:
            '<p>Compare the original estimate with Stripe’s test transactions. Monthly fees are excluded.</p>'}
            ${btn('testFees','Check test fees & balances')}</details>`;
    }
    function bill(r) {
        if (!r.bill) return '';
        const {items,shipping,total,seller,bank}=r.bill;
        const line=(title,n,emphasis=false)=>`<div class="${emphasis?'mk-net':''}"><dt>${title}</dt><dd>${money(n)}</dd></div>`;
        const refund=r.status==='succeeded';
        const fees=seller&&!r.status?
            line('Commission',-seller.commission)+line('Estimated card fee',-seller.processing)+line('Estimated proceeds',seller.proceeds,true):'';
        const issue=['failed','canceled'].includes(bank?.status) || r.status==='failed';
        return `<section class="mk-shipping"><h3>Test payment</h3>
            <dl class="mk-bill">${line('Items',items)}${line('US shipping',shipping)}${line('Buyer paid',total,true)}
            ${refund?line('Refund including shipping',-r.amount)+line('Buyer total',total-r.amount,true):''}
            ${fees}${bank?line(bankLabel[bank.status],bank.amount):''}</dl>
            ${issue?'<p role="status">Needs review in Stripe. Check the original test transaction before taking any further action.</p>':''}
            ${r.status==='succeeded' && r.postage==='requested'?'<p>Choose Check refund in Test orders to request the unused label refund.</p>':''}
            ${finance(r,line)}
            ${r.check?btn('testReconcile','Check '+r.check+' status'):''}
            ${checked?'<small role="status">Checked against Stripe test records.</small>':''}</section>`;
    }
    function load(data) {
        openOrders=new Map((data.rows||[]).flatMap((r,i)=>r.seller && r.id && r.state!=='paused'?[[r.id,i]]:[]));
        notices=data.notices||[];
        history=data.history||[];
        reviews=data.reviews||[];
        receipt=null;
        evidence=caseId=null;
        sales.clear();
        ops.clear();
        stock.clear();
    }
    const count=()=>notices.filter(n=>n.unread).length;
    function render() {
        if (ops.active()) return ops.render();
        if (evidence) return photos();
        if (receipt) {
            if (stock.active()) return stock.render(receipt);
            const r=receipt, info=r.contents;
            return `<section class="mk-desk"><h3>${esc(r.title)}</h3>
                <strong>${outcome(r,money)}</strong>
                <div class="stock-actions">${ops.summary(r.rating)}${r.bill?btn('testOpsContact','Get help'):''}</div>
                ${r.delta && info?btn('testStockView','Review test inventory','','stock-primary'):''}
                ${bill(r)}
                ${r.issue_reason?`<p>${esc(deliveryIssues[r.issue_reason])} · ${r.decision==='release'?'Seller release approved':r.decision==='accepted'?'Resolved by buyer':r.decision==='refund'?'Refund approved':'In review'}</p>`:''}
                ${r.return_stage?`<p>${returnTitle(r.return_stage)} · ${r.status?'No inventory transfer':'See the case decision'}</p>`:''}
                ${r.postage==='review'?'<p>Check the original label refund with Shippo. Do not create a second request.</p>':''}
                ${r.postage==='succeeded'?'<p>Unused label refund confirmed.</p>':''}
                ${info?`<p>${info.kind==='kit'?`${info.owned} of ${info.units} · ${esc(info.condition)}${info.lines.length?' · Listed omissions':' · Complete'}`:`${info.units} pieces agreed`}</p>
                ${info.lines.slice(0,limit).map(l=>`<div class="stock-row">${itemLabel?itemLabel(l.key):esc(l.key)}<span class="mk-cost">× ${l.qty} ${esc(l.condition||'')}</span></div>`).join('')}
                ${info.lines.length>limit?btn('testReceiptMore','Show more pieces'):''}
                <small>Test inventory only. Your collection is unchanged.</small>`:'<p>This payment predates itemized receipts.</p>'}
                ${sales.active() && openOrders.has(receiptId)?btn('openTest','Open active order',openOrders.get(receiptId),'stock-primary'):''}
                ${sales.active()?btn('testSalesRefresh','← Back to month'):btn('testOrders','Back to orders')}</section>`;
        }
        if (sales.active()) return sales.render();
        const unread=count();
        return `${reviews.map((r,i)=>`<section class="mk-desk"><h3>Independent review · ${esc(r.title)}</h3>
            <b>${esc(deliveryIssues[r.issue_reason])} · ${r.units} pieces · ${money(r.total)}</b>
            <dl class="mk-bill"><div><dt>Carrier scan</dt><dd>${when(r.transit_at)}</dd></div>
            <div><dt>Delivered</dt><dd>${r.delivered_at?when(r.delivered_at):'No delivery scan'}</dd></div>
            <div><dt>Problem reported</dt><dd>${when(r.opened)}</dd></div></dl>
            ${r.return_stage?`<p>${returnTitle(r.return_stage)} · ${r.return_stage==='requested'?'Review the request before deciding.':'Approved returns block seller release.'}</p>`:''}
            <small>Decisions are final for this test order. Releasing the seller records the inventory transfer.</small>
            <div class="stock-actions">${btn('testReviewEvidence','View case photos',i)}${btn('testRuleRefund','Refund buyer',i)}${r.delivered_at && (!r.return_stage || r.return_stage==='requested')?btn('testRuleRelease','Approve seller release',i):''}</div></section>`).join('')}
            ${notices.length?`<details class="mk-desk"><summary>Notifications · ${unread?unread+' unread':'Up to date'}</summary>
            ${unread?btn('testRead','Mark read'):''}
            ${notices.map(n=>`<div class="mk-update"><span>${n.unread?'● ':''}${esc(events[n.event]||(n.event.startsWith('help_')?'Support case updated':'Order updated'))}</span>
            <small>${esc(n.title||'Test order')} · ${when(n.created)}</small></div>`).join('')}</details>`:''}
            ${history.length?`<details class="mk-desk" open><summary>Test inventory &amp; receipts</summary>
            <p>Test entries only. Your collection is unchanged.</p>
            ${history.map((r,i)=>`<div class="mk-update"><b>${esc(r.title)}</b><span>${outcome(r,money)}</span>
                ${r.auto_stock?'<small>'+({apply:'Practice stock updated',undo:'Practice update undone',review:'Stock conflict · Review your receipt'})[r.auto_stock]+'</small>':''}
                ${r.bank_status?'<small>'+bankLabel[r.bank_status]+'</small>':''}
                <small>${when(r.created)}${r.postage==='review'?' · Label needs review':''}</small>
                <div class="stock-actions">${btn('testReceipt','View receipt',i)}
                ${['requested','pending'].includes(r.status)||['requested','checking','queued'].includes(r.postage)?btn('testResume','Check refund',i):''}</div></div>`).join('')}</details>`:''}`;
    }
    async function act(action,key,orderId,source) {
        if (action.startsWith('testStock') && receipt?.delta && receiptId) {
            await stock.act(action,receiptId);
            return 'orders';
        }
        if (action==='testOpsReviewReceipt') {
            receipt=(await trade('testReceipt',{id:orderId})).receipt;
            receiptId=orderId;
            if (receipt.rating?.eligible) return ops.act('testOpsReview',key,source);
            return 'orders';
        }
        if (action.startsWith('testOps')) return ops.act(action,key,receipt?
            {id:receiptId,title:receipt.title,seller:!!receipt.bill?.seller}:source);
        if (action.startsWith('testSales')) {
            const next=await sales.act(action,key);
            receipt=receiptId=null;
            return next;
        }
        if (action==='testEvidence' || action==='testReviewEvidence') {
            caseId=action==='testEvidence'?orderId:reviews[key].id;
            evidence=await trade('testEvidence',{id:caseId});
            return 'orders';
        }
        if (action==='testPhoto' || action==='testRemovePhoto') {
            if (!evidence?.member || !caseId) return;
            const photo=action==='testPhoto'?await choosePhoto():undefined;
            if (action==='testPhoto' && !photo) return;
            if (!confirm(photo?'Submit this test item photo for private review? Confirm it contains no personal details.':'Remove your case photo?')) return;
            evidence=await trade(action,{id:caseId,photo,confirm:true});
            return 'orders';
        }
        if (action==='testFees' && receipt?.finance && receiptId) {
            receipt=(await trade(action,{id:receiptId})).receipt;
            return 'orders';
        }
        if (action==='testReceiptMore') { limit+=30; return 'orders'; }
        if (action==='testRead') {
            await trade(action,{through:Math.max(...notices.map(n=>n.id))});
        } else if (action==='testReceipt' || action==='testSale') {
            const selected=action==='testSale'?sales.id(key):history[key].id;
            if (!selected) return;
            receipt=(await trade('testReceipt',{id:selected})).receipt;
            receiptId=selected;
            checked=false;
            limit=30;
            return 'orders';
        } else if (action==='testReconcile') {
            if (!receipt?.check || !receiptId) return;
            checked=false;
            receipt=(await trade(action,{id:receiptId,kind:receipt.check})).receipt;
            checked=true;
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
    return {load,render,act,count,showingSales:()=>sales.active() || ops.active(),showingReceipt:()=>ops.active() || !!receipt || !!evidence || sales.active()};
}
