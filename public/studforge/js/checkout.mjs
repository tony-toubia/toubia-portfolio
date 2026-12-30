import { fulfillment, returnTitle } from './test-returns.mjs?v=1';
import { testDesk } from './test-desk.mjs?v=7';
import { parcels, fees, deliveryIssues } from './checkout-core.mjs?v=2';

export function checkoutPanel({trade,btn,esc,money,when,thumb,itemLabel,mode}) {
    const shippingTools=fulfillment({btn,esc,money,mode});
    const desk=testDesk({btn,esc,when,money,trade,itemLabel,mode});
    let rows=[], row, limit=30;
    const names={reserved:'Needs shipping quote',estimate:'Review seller proceeds',quoted:'Ready for checkout',open:'Checkout started · Open to check payment',paid:'Test payment confirmed',
        issuing:'Checking label status',review:'Review label',label:'Test label ready',paused:'Test paused'};
    const notice=()=>`<div class="mk-test-banner"><strong>${mode()==='simulate'?'Simulation':'Sandbox'} · US only</strong>
        <span>Test data only. No money moves. Do not mail anything.</span></div>`;
    const cost=(name,value,strong=false)=>`<div class="${strong?'mk-net':''}"><dt>${name}</dt><dd>${money(value)}</dd></div>`;
    function estimate(kind,cents) {
        const f=fees(kind,cents,parcels.mailer.sample);
        return `<p>Buyer pays shipping separately. With $5 sample shipping, the seller keeps ${money(f.proceeds)} after
            ${f.percent}% commission and estimated card fees. Monthly and payout costs may reduce this to ${money(f.singleSale)}
            for a single sale.${f.singleSale<1?' Bundle more items to cover costs.':''}</p>`;
    }
    function reminder(r) {
        if (!r.seller || r.state==='paused') return '';
        if (r.refund) return r.refund.status==='failed'?'Review the refund in Stripe':'Check refund progress';
        if (r.delivery?.issue && !r.decision) return r.escalated?'Add a case photo if needed':'Respond to the buyer’s report';
        if (r.delivery?.exception) return 'Check the shipping problem';
        if (['failed','canceled'].includes(r.disbursement?.status)) return 'Review the original payout in Stripe';
        if (mode()==='sandbox' && (r.delivery?.accepted || r.decision==='release') && !r.disbursement) return 'Ready for test payout';
        return {reserved:'Prepare a shipping quote',estimate:'Approve or revise shipping',paid:'Create the label',
            review:'Check label status',issuing:'Check label status'}[r.state]||'';
    }
    function list() {
        if (desk.showingSales()) return notice()+desk.render();
        return `<div class="stock-actions">${btn('home','← Marketplace')}<h3>Test orders</h3>${btn('testOrders','Refresh')}${desk.showingReceipt()?'':btn('testSales','My test sales')+btn('testOpsHelp','Support')+(mode()==='sandbox'?btn('testOpsMonth','Stripe activity'):'')}</div>
            ${notice()}${desk.showingReceipt()?'':rows.length?rows.map((r,i)=>`<button type="button" data-act="mk-openTest" data-arg="${i}" class="stock-row mk-card">
                ${thumb(r.cover)}<span class="mk-name"><small class="mk-selling">${r.seller?'Selling':'Buying'} · ${statusName(r)}</small>
                <strong>${esc(r.title)}</strong>${reminder(r)?'<small class="mk-selling">'+reminder(r)+'</small>':''}<small>${r.kind==='offer'?'Bounty':'Listing'} · Hold ends ${when(r.deadline)}</small></span>
                <span class="mk-cost">${money(r.quote?.total??r.cents)}<small>${r.quote?'With shipping':'Items'}</small></span></button>`).join(''):
            `<p>Reserve a listing or accept a bounty offer to try checkout.</p><div class="stock-actions">${btn('browse','Member listings')}${btn('offers','My offers')}</div>`}${desk.render()}`;
    }
    const size=p=>`${p.length} × ${p.width} × ${p.height} in · ${p.weight} oz`;
    function packages() {
        return `${mode()==='sandbox'?`<p>Use only test information in Stripe. After onboarding, return here to quote.</p>
            ${btn('testSetup','Check Stripe test seller setup')}`:''}
            <form id="test-parcel" class="mk-package"><h3>Choose a sealed parcel</h3>
            <p>US test route · Preset addresses only</p>
            ${Object.entries(parcels).map(([key,p])=>`<label><input type="radio" name="parcel" value="${key}" required>
                <span><b>${p.title}</b><small>${size(p)}</small></span>${mode()==='simulate'?`<strong>${money(p.sample)}</strong>`:''}</label>`).join('')}
            <label><input type="checkbox" name="packed" required>Weight and dimensions include all packaging.</label>
            <label><input type="checkbox" name="unrestricted" required>Only ordinary pieces. No batteries or restricted contents.</label>
            <label><input type="checkbox" name="qr">Request a QR code for printing at a USPS counter if available. A printable label is included.</label>
            <button class="stock-primary">Get test shipping quote →</button></form>`;
    }
    function summary(q) {
        const parcel=parcels[q.parcel];
        return `<p>${parcel.title} · ${size(parcel)}<br>US domestic test shipment<br><small>${q.route==='verified'?'Shippo checked both test addresses':'Sample US route'} · No personal addresses</small></p>
            <dl class="mk-bill">${cost('Items',q.items)}${cost(esc(q.service),q.shipping)}${cost('Tax · test only',q.tax)}
                ${cost('Buyer total',q.total,true)}</dl>
            ${row.seller?`<h3>Your estimate</h3><dl class="mk-bill">${cost('Item price',q.items)}
                ${cost('StudForge · '+q.percent+'%',-q.commission)}${cost('Card processing',-q.processing)}
                ${cost('Before monthly and payout costs',q.proceeds,true)}</dl>
                <details><summary>One sale this month · ${money(q.singleSale)}</summary>
                <p>This assumes ${money(q.monthly)} once per active payout month and ${money(q.payout)} for one bank payout. Grouping payments spreads the cost. No real money moves.</p></details>`:''}`;
    }
    function shipping() {
        if (!row.seller) return row.state==='label'?'':'<p>Waiting for the seller to prepare a test label.</p>';
        if (row.state==='paid') return `${row.quote.requoted?'<p>Shippo rejected the first attempt. The shipping price is unchanged. You can request a new test label.</p>':''}<p>Prepare the sealed parcel. ${row.quote.qr?'We’ll request counter printing and a printable label together.':'You chose to print at home.'}</p>
            ${btn('testLabel','Create test label','','stock-primary')}`;
        if (row.state==='review' || row.state==='issuing') return '<p>Refresh to check the original Shippo transaction. Another label request is blocked until its status is confirmed.</p>';
        const {qr,pdf}=row.label;
        return `<div class="mk-shipping"><h3>Test label · no postage</h3>
            ${qr?`<p>Print at drop-off · In a real shipment, bring a sealed parcel to a staffed USPS Label Broker counter. The clerk scans your screen and prints the label. Keep your receipt.</p>
                ${pdf?`<a href="${esc(qr)}" rel="noreferrer" target="_blank">Open counter QR code ↗</a>`:''}
                ${!pdf || !/\.pdf(?:\?|$)/i.test(qr)?`<button data-act="mk-zoomQR" class="mk-qr" aria-label="Enlarge test QR code"><img src="${esc(qr)}" referrerpolicy="no-referrer" alt="Test QR code. Do not mail."></button>`:''}
                <small>${pdf?'Test code':'Sample QR · contains a demo warning only'}</small>
                <a href="https://tools.usps.com/locations/home.htm" target="_blank" rel="noreferrer">Find a USPS Label Broker location</a>`:
            row.quote.qr?'<p>Counter QR unavailable for this label. Print the same label at home or ask the pilot administrator for help.</p>':''}
            ${pdf?`<a class="stock-primary" href="${esc(pdf)}" target="_blank" rel="noreferrer">Print at home · Test PDF ↗</a>${btn('testLinks','Refresh label links')}`:
                btn('testPrint','Print sample / save PDF','','stock-primary')}
            </div>`;
    }
    function statusName(r) {
        if (r.refund) return 'Refund · '+esc(r.refund.status);
        if (r.decision==='release') return 'Reviewed · Seller release';
        if (r.escalated) return 'Independent review';
        if (r.return_stage) return returnTitle(r.return_stage);
        if (r.state!=='label' || !r.delivery) return names[r.state];
        const d=r.delivery;
        if (r.disbursement) return 'Test payout · '+esc(r.disbursement.status.replace('_',' '));
        if (d.accepted) return 'Buyer accepted';
        if (d.issue) return 'Problem reported';
        if (d.exception) return d.exception==='returned'?'Returned to sender':'Delivery problem';
        if (d.delivered) return r.seller?'Waiting for buyer review':'Delivered · Review items';
        return d.transit?'In transit':'Label ready · Awaiting scan';
    }
    function reviewContents() {
        const info=row.inspection;
        if (!info) return '';
        const kit=info.kind==='kit';
        const headline=kit?`${info.owned} of ${info.units} pieces · ${esc(info.condition)}`:
            `${info.units} ${info.units===1?'piece':'pieces'} in this order`;
        const rows=info.lines.slice(0,limit).map(({key,qty,condition})=>`<div class="stock-row">
            ${itemLabel?itemLabel(key):esc(key)}<span class="mk-cost">× ${qty}${condition?`<small>${esc(condition)}</small>`:''}</span></div>`).join('');
        return `<div class="mk-review"><strong>${headline}</strong>
            ${kit?`<p>${info.lines.length?'The seller listed these pieces as missing.':'Listed as complete.'}</p>`:''}
            ${rows}${limit<info.lines.length?btn('testMoreLines','Show more pieces'):''}</div>`;
    }
    function deliveryPanel() {
        const d=row.delivery;
        if (row.state!=='label' || !d || (row.disbursement && !d.accepted)) return '';
        const issue=d.issue && !d.accepted && row.decision!=='release';
        const stops=[['Label ready',true],['In transit',d.transit],['Delivered',d.delivered],
            [issue?'On hold':row.decision==='release'?'Reviewed':'Accepted',d.accepted||row.decision==='release']];
        const progress=stops.map(([title,at],i)=>`<li class="${at?'done':i===3 && issue?'hold':''}">
            <span aria-hidden="true">${at?'✓':i===3 && issue?'!':i+1}</span>${title}</li>`).join('');
        const log=[['Carrier scan',d.transit],['Delivery scan',d.delivered],
            ['Reported · '+(deliveryIssues[d.reason]||''),d.issue],[d.issue?'Resolved by buyer':'Buyer accepted',d.accepted]];
        const history=log.filter(([,at])=>at).map(([name,at])=>`<div><dt>${esc(name)}</dt><dd>${when(at)}</dd></div>`).join('');
        let action='';
        if (row.decision==='release') action='<p>The reviewer approved release to the seller. The transfer is recorded in test inventory.</p>';
        else if (d.accepted) action='<p>The buyer accepted the order. Check test inventory for the receipt.</p>';
        else if (issue) action=`<p><strong>${esc(deliveryIssues[d.reason])}</strong> · ${row.escalated?'Independent review requested. The order remains on hold.':'The order is on hold. No refund has been issued.'}</p>
            ${shippingTools.returns(row)}
            ${btn('testEvidence','Case photos')}
            ${row.escalated?'':`<div class="stock-actions">
                ${row.back?'':row.seller?btn('testRefund','Refund buyer · '+money(row.quote.total),'','stock-danger'):
                d.delivered?(d.reason!=='not_received'?btn('testRequestReturn','Request a return','','stock-primary'):'')+
                btn('testResolveIssue','Problem resolved · Accept items'):''}
                ${btn('testEscalate','Request independent review')}</div>`}`;
        else if (d.delivered) action=row.seller?'<p>The buyer needs to check the contents and confirm receipt.</p>':
            `<p>Check the kit or pieces against the order before accepting. Acceptance completes your review${mode()==='sandbox'?' and allows the seller to start a test payout':''}.</p>
             ${btn('testAcceptDelivery','I received the correct items','','stock-primary')}
             <details><summary>Report a problem</summary><div class="stock-actions">
             ${Object.entries(deliveryIssues).map(([key,label])=>btn('testIssue',label,key)).join('')}</div></details>`;
        else if (d.exception) action=`<p>${d.exception==='returned'?'Returned to sender.':'Delivery failed.'} Seller payment stays on hold.</p>
            ${row.seller?'':btn('testIssue','Report item not received','not_received','stock-primary')}`;
        else action=`<p>${d.transit?'The test parcel is on its way.':'Waiting for a carrier scan. Creating a label alone does not confirm shipment.'}</p>`;
        if (!d.delivered && !row.escalated && d.exception!=='returned') {
            if (mode()==='sandbox') action+=btn('testCarrier','Check Shippo tracking');
            if (row.seller) {
                action+=d.transit?btn('testDelivered','Simulate delivery'):btn('testTransit','Simulate carrier scan');
                if (mode()==='simulate' && d.transit && !d.exception)
                    action+=`<details><summary>Try a shipping problem</summary><div class="stock-actions">${btn('testFailure','Delivery failed')}${btn('testReturn','Returned to sender')}</div></details>`;
            }
        }
        return `<section class="mk-delivery"><h3>Test delivery</h3>
            <small>${mode()==='sandbox'?'Shippo test events':'Simulated scans'} · No parcel will be mailed</small>
            <ol aria-label="Shipment progress">${progress}</ol>
            <small>Test tracking · ${esc(row.label.tracking||'Unavailable')}</small>
            ${d.delivered && !d.accepted?reviewContents():''}
            ${action}
            ${history?`<details><summary>Delivery history</summary><dl class="mk-bill">${history}</dl></details>`:''}</section>`;
    }
    function payoutPanel() {
        if (mode()!=='sandbox' || !row.seller || row.state!=='label') return '';
        const status=row.disbursement?.status;
        if (!status && !row.delivery?.accepted && row.decision!=='release') return '';
        const descriptions={
            initiated:'The transfer has not been confirmed. Resume to check the original request.',
            transferred:'Transferred to the seller’s Stripe balance. Retry when the funds are available to send to the test bank.',
            pending:'Transferred to the seller. Stripe is preparing the bank payout.',
            in_transit:'The test bank payout is in transit.',
            paid:'Stripe confirmed the test bank payout.',
            failed:'The test bank payout failed. Review it in Stripe.',
            canceled:'The test bank payout was canceled. Review it in Stripe.',
        };
        const amount=money(row.disbursement?.amount??row.quote.proceeds);
        return `<div class="mk-shipping"><h3>Test payout · ${amount}</h3>
            <p>${descriptions[status]||'Transfer the item price minus the listed commission and estimated processing cost to your Stripe test account, then pay your test bank. Monthly and payout costs are examples only.'}</p>
            ${!status||['initiated','transferred'].includes(status)?btn('testPayout',status?'Resume test payout':'Run test payout','','stock-primary'):''}
            ${status?btn('testFunds','Check payout status'):''}</div>`;
    }
    function cancelPanel() {
        if (row.refund) {
            const {status,postage}=row.refund;
            return `<section class="mk-desk"><h3>Test refund · ${money(row.quote.total)}</h3>
                <p>${status==='failed'?'The refund failed. Check the original Stripe transaction.':status==='succeeded'?
                postage==='requested'?'Buyer refunded. Resume to request the unused label refund.':'Buyer refunded. Waiting for the unused label refund.':'The refund has not been confirmed yet. Shipping and seller payment are blocked.'}</p>
                ${postage==='checking'?'<small>Checking original label request. Do not resubmit it.</small>':''}
                ${status==='failed'?'':btn('testRetryRefund','Check or resume refund')}</section>`;
        }
        if (['reserved','estimate','quoted','open'].includes(row.state))
            return btn('testCancel','Cancel order','','stock-danger');
        if (row.state==='paid' || row.state==='label' && !row.delivery?.transit && !row.disbursement)
            return btn('testCancel','Cancel & refund '+money(row.quote.total),'','stock-danger');
        return '';
    }
    function detail() {
        const {state,quote,seller}=row;
        const before=['quoted','open'].includes(state);
        const refresh=before && quote.expires<=Date.now()/1000+(mode()==='sandbox' && state==='quoted'?1830:0);
        const end=!row.releaseBlocked && (mode()==='simulate'
            ? row.delivery?.accepted || row.decision==='release' || state==='review'
            : row.canClose);
        return `<div class="stock-actions">${desk.showingSales()?btn('testSalesRefresh','← Back to month'):btn('testOrders','← Test orders')}${btn('testRefresh','Refresh')}</div>
            ${notice()}<section class="stock-progress mk-checkout">
            <small class="mk-selling">${seller?'SELLING':'BUYING'} · ${statusName(row)}</small>
            <div class="stock-lead">${thumb(row.cover)}<h3>${esc(row.title)}</h3></div>
            ${deliveryPanel()}
            ${shippingTools.preferences(row)}
            ${quote?summary(quote):`<p>Items · ${money(row.cents)} plus US shipping</p>`}
            ${row.refund?'':state==='paused'?'<p>Switch back to the original test environment.</p>':
            state==='reserved'?seller?packages():'<p>The seller will confirm the sealed parcel and shipping cost. Refresh to see your total.</p>':
            state==='estimate'?`<p>Review your fees before the buyer can pay. Quote expires ${when(quote.expires)}.</p>
                <div class="stock-actions">${btn('testApprove','Send test quote','','stock-primary')}${btn('testRequote','Change parcel')}</div>`:
            refresh?`<p>Checkout window closed. The seller can request a fresh quote if the reservation allows enough time.</p>
                ${seller?btn('testRequote','Get a new quote'):''}`:
            before?`<p>${state==='open'?'Refresh here to check payment directly with Stripe. ':''}${mode()==='sandbox' && state==='quoted'?'Open Stripe by '+when(quote.expires-1830)+'. ':''}Quote expires ${when(quote.expires)}. ${seller?'Waiting for the buyer.':'Review the total before continuing.'}</p>
                ${seller?(state==='quoted'?btn('testRequote','Change parcel'):''):
                btn('testPay',(mode()==='simulate'?'Simulate payment':'Open Stripe test checkout')+' · '+money(quote.total),'','stock-primary')}`:row.back?'':shipping()}
            ${row.id && ['open','label','issuing','paid','review'].includes(state)?
                '<div class="stock-actions">'+(!seller && (row.delivery?.delivered || row.refund)?btn('testOpsReviewReceipt','★ Seller review'):'')+
                    btn('testOpsContact','Get help')+'</div>':''}
            ${cancelPanel()}
            ${payoutPanel()}
            ${row.releaseBlocked && !seller && !row.refund && (row.delivery?.accepted||row.decision==='release')?'<p>The test is still processing. Refresh later to release the stock.</p>':''}
            <p>Reserved until ${esc(new Date(row.deadline*1000).toLocaleString())}.</p>
            ${end?btn('testEnd','End test & release stock','','stock-danger'):''}</section>`;
    }
    function sample(back=false) {
        if (!row?.label || mode()!=='simulate' || (back?row.seller || row.back?.stage!=='label':!row.seller)) return;
        const w=window.open('','_blank');
        if (!w) throw Error('Allow a print window for this sample.');
        w.opener=null;
        const doc=w.document;
        doc.title='StudForge • SAMPLE • NO POSTAGE';
        doc.body.innerHTML=`<main style="font:18px system-ui;border:4px solid;padding:24px;max-width:4in">
            <b>STUDFORGE / SAMPLE ONLY</b><h1>DO NOT MAIL</h1><hr>
            <h2>${back?'Return to seller':'Ship to buyer'} · US test route</h2>
            <p>${size(parcels[row.quote.parcel])}</p><hr><strong>NO POSTAGE · ${esc(back?row.back.tracking:row.label.tracking)}</strong></main>`;
        w.print();
    }
    async function act(action,key) {
        if ((action.startsWith('testStock') && action!=='testStockOpt') || action.startsWith('testOps') || action.startsWith('testSales') || ['testSale','testEvidence','testReviewEvidence','testPhoto','testRemovePhoto','testFees','testRuleRefund','testRuleRelease','testReconcile','testReceipt','testReceiptMore','testRead','testResume'].includes(action)) {
            const page=await desk.act(action,key,row?.id,row);
            return page==='refresh'?act('testOrders'):page;
        }
        if (action==='testMoreLines') { limit+=30; return 'checkout'; }
        if (action==='testOrders') {
            const data=await trade(action,{});
            rows=data.rows;
            desk.load(data);
            return 'orders';
        }
        if (action==='zoomQR' && row?.seller && row.label?.qr) {
            const dialog=document.createElement('dialog');
            dialog.className='mk-code-dialog';
            dialog.innerHTML=`<form method="dialog"><strong>Test only · DO NOT MAIL</strong>
                <img src="${esc(row.label.qr)}" referrerpolicy="no-referrer" alt="Sample code">
                <button>Close</button></form>`;
            dialog.onclose=()=>dialog.remove();
            document.body.append(dialog);
            dialog.showModal();
            return;
        }
        if (action==='testPrintReturn') { sample(true); return; }
        if (action==='testRequestReturn' && !confirm('Request a full test return? The order stays on hold until a refund or independent review.')) return;
        if (action==='testApproveReturn' && !confirm('Approve the full return and let the buyer generate a test shipping label?')) return;
        if (action==='testReturnReceived' && !confirm('Confirm the contents and issue a full '+money(row.quote.total)+' test refund?')) return;
        if (action==='testPrint') { sample(); return; }
        if (action==='testCancel' && !confirm(['paid','label'].includes(row.state)?
            'Cancel and refund the full test payment including shipping? Any unused label will be submitted for refund.':
            'Cancel this unpaid order and release its reservation?')) return;
        if (action==='testEscalate' && !confirm('Send the issue and order history to a separate test reviewer? Only the reviewer can decide it after this.')) return;
        if (action==='testRefund' && !confirm('Resolve this issue with a full '+money(row.quote.total)+' test refund?')) return;
        if (action==='testIssue' && (!Object.hasOwn(deliveryIssues,key) || !confirm('Report “'+deliveryIssues[key]+'” and hold this order for review?'))) return;
        if (['testAcceptDelivery','testResolveIssue'].includes(action) &&
            !confirm((mode()==='sandbox'?'Accept these items and allow the test payout?':'Accept these test items?')+' You cannot reopen this review.')) return;
        if (action==='testEnd' && !confirm('End this test and release the reserved stock? Neither inventory will change.')) return;
        if (action==='testPayout' && !confirm('Send '+money(row.quote.proceeds)+' through Stripe to the seller’s test bank? This uses sandbox funds only.')) return;
        if (action==='testSetup' && !confirm('Set up or check your Stripe sandbox account? Use only Stripe test information.')) return;
        const target=action==='openTest'?rows[Number(key)]:action==='testListing'?{kind:'listing',ref:key}:
            action==='testOffer'?{kind:'offer',ref:key}:row;
        const {kind,ref,deadline,id}=target;
        const fields={kind,ref,deadline,id,confirm:true};
        if (action==='testQuote') Object.assign(fields,{country:'US',parcel:key.parcel,packed:!!key.packed,unrestricted:!!key.unrestricted,qr:!!key.qr});
        if (action==='testPlace') fields.place=key;
        if (action==='testStockOpt') fields.enabled=key==='on';
        if (action==='testIssue') fields.reason=key;
        if (action==='testPay') fields.total=row.quote.total;
        const response=await trade(['openTest','testRefresh','testListing','testOffer'].includes(action)?'testOrder':action,fields);
        if (response.url) { location.assign(response.url); return; }
        if (response.ready) { alert('Stripe test seller ready. Confirm the parcel to continue.'); return; }
        if (response.closed) return act('testOrders');
        if (row?.id!==response.order?.id) limit=30;
        row=response.order;
        return 'checkout';
    }
    return {act,list,detail,estimate,notice,unread:desk.count};
}
