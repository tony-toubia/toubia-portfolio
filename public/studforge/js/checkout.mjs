import { parcels, fees } from './checkout-core.mjs?v=1';

export function checkoutPanel({trade,btn,esc,money,when,thumb,mode}) {
    let rows=[], row;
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
    function list() {
        return `<div class="stock-actions">${btn('home','← Marketplace')}<h3>Test orders</h3>${btn('testOrders','Refresh')}</div>
            ${notice()}${rows.length?rows.map((r,i)=>`<button type="button" data-act="mk-openTest" data-arg="${i}" class="stock-row mk-card">
                ${thumb(r.cover)}<span class="mk-name"><small class="mk-selling">${r.seller?'Selling':'Buying'} · ${names[r.state]}</small>
                <strong>${esc(r.title)}</strong><small>${r.kind==='offer'?'Bounty':'Listing'} · Hold ends ${when(r.deadline)}</small></span>
                <span class="mk-cost">${money(r.quote?.total??r.cents)}<small>${r.quote?'With shipping':'Items'}</small></span></button>`).join(''):
            `<p>Reserve a listing or accept a bounty offer to try checkout.</p><div class="stock-actions">${btn('browse','Member listings')}${btn('offers','My offers')}</div>`}`;
    }
    const size=p=>`${p.length} × ${p.width} × ${p.height} in · ${p.weight} oz`;
    function packages() {
        return `${mode()==='sandbox'?`<p>Use only test information in Stripe. After onboarding, return here to quote.</p>
            ${btn('testSetup','Check Stripe test seller setup')}`:''}
            <form id="test-parcel" class="mk-package"><h3>Choose a sealed parcel</h3>
            <p>US test route · San Francisco, CA → Dallas, TX</p>
            ${Object.entries(parcels).map(([key,p])=>`<label><input type="radio" name="parcel" value="${key}" required>
                <span><b>${p.title}</b><small>${size(p)}</small></span>${mode()==='simulate'?`<strong>${money(p.sample)}</strong>`:''}</label>`).join('')}
            <label><input type="checkbox" name="packed" required>Weight and dimensions include all packaging.</label>
            <label><input type="checkbox" name="unrestricted" required>Only ordinary pieces. No batteries or restricted contents.</label>
            <label><input type="checkbox" name="qr">Request a QR code for printing at a USPS counter if available. A printable label is included.</label>
            <button class="stock-primary">Get test shipping quote →</button></form>`;
    }
    function summary(q) {
        const parcel=parcels[q.parcel];
        return `<p>${parcel.title} · ${size(parcel)}<br>San Francisco, CA → Dallas, TX</p>
            <dl class="mk-bill">${cost('Items',q.items)}${cost(esc(q.service),q.shipping)}${cost('Tax · test only',q.tax)}
                ${cost('Buyer total',q.total,true)}</dl>
            ${row.seller?`<h3>Your estimate</h3><dl class="mk-bill">${cost('Item price',q.items)}
                ${cost('StudForge · '+q.percent+'%',-q.commission)}${cost('Card processing',-q.processing)}
                ${cost('Before monthly and payout costs',q.proceeds,true)}</dl>
                <details><summary>One sale this month · ${money(q.singleSale)}</summary>
                <p>This assumes ${money(q.monthly)} once per active payout month and ${money(q.payout)} for one bank payout. Grouping payments spreads the cost. No real money moves.</p></details>`:''}`;
    }
    function shipping() {
        if (!row.seller) return `<p>${row.state==='label'?'Your seller has a test label. A label alone does not confirm shipment.':'Waiting for the seller to prepare a test label.'}</p>`;
        if (row.state==='paid') return `${row.quote.requoted?'<p>Shippo rejected the first attempt. The shipping price is unchanged. You can request a new test label.</p>':''}<p>Prepare the sealed parcel. ${row.quote.qr?'We’ll request counter printing and a printable label together.':'You chose to print at home.'}</p>
            ${btn('testLabel','Create test label','','stock-primary')}`;
        if (row.state==='review' || row.state==='issuing') return '<p>Refresh to check the original Shippo transaction. Another label request is blocked until its status is confirmed.</p>';
        const {qr,pdf,tracking}=row.label;
        return `<div class="mk-shipping"><h3>Test label · no postage</h3>
            ${qr?`<p>Print at drop-off · In a real shipment, bring a sealed parcel to a staffed USPS Label Broker counter. The clerk scans your screen and prints the label. Keep your receipt.</p>
                ${pdf?`<a href="${esc(qr)}" rel="noreferrer" target="_blank">Open counter QR code ↗</a>`:''}
                ${!pdf || !/\.pdf(?:\?|$)/i.test(qr)?`<button data-act="mk-zoomQR" class="mk-qr" aria-label="Enlarge test QR code"><img src="${esc(qr)}" referrerpolicy="no-referrer" alt="Test QR code. Do not mail."></button>`:''}
                <small>${pdf?'Test code':'Sample QR · contains a demo warning only'}</small>
                <a href="https://tools.usps.com/locations/home.htm" target="_blank" rel="noreferrer">Find a USPS Label Broker location</a>`:
            row.quote.qr?'<p>Counter QR unavailable for this label. Print the same label at home or ask the pilot administrator for help.</p>':''}
            ${pdf?`<a class="stock-primary" href="${esc(pdf)}" target="_blank" rel="noreferrer">Print at home · Test PDF ↗</a>${btn('testLinks','Refresh label links')}`:
                btn('testPrint','Print sample / save PDF','','stock-primary')}
            <small>${esc(tracking)} · No carrier acceptance</small></div>`;
    }
    function payoutPanel() {
        if (mode()!=='sandbox' || !row.seller || row.state!=='label') return '';
        const status=row.disbursement?.status;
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
    function detail() {
        const {state,quote,seller}=row;
        const before=['quoted','open'].includes(state);
        const refresh=before && quote.expires<=Date.now()/1000+(mode()==='sandbox' && state==='quoted'?1830:0);
        const end=['paid','review','label'].includes(state) && !row.releaseBlocked;
        return `<div class="stock-actions">${btn('testOrders','← Test orders')}${btn('testRefresh','Refresh')}</div>
            ${notice()}<section class="stock-progress mk-checkout">
            <small class="mk-selling">${seller?'SELLING':'BUYING'} · ${names[state]}</small>
            <div class="stock-lead">${thumb(row.cover)}<h3>${esc(row.title)}</h3></div>
            ${quote?summary(quote):`<p>Items · ${money(row.cents)} plus US shipping</p>`}
            ${state==='paused'?'<p>Switch back to the original test environment.</p>':
            state==='reserved'?seller?packages():'<p>The seller will confirm the sealed parcel and shipping cost. Refresh to see your total.</p>':
            state==='estimate'?`<p>Review your fees before the buyer can pay. Quote expires ${when(quote.expires)}.</p>
                <div class="stock-actions">${btn('testApprove','Send test quote','','stock-primary')}${btn('testRequote','Change parcel')}</div>`:
            refresh?`<p>Checkout window closed. The seller can request a fresh quote if the reservation allows enough time.</p>
                ${seller?btn('testRequote','Get a new quote'):''}`:
            before?`<p>${state==='open'?'Refresh here to check payment directly with Stripe. ':''}${mode()==='sandbox' && state==='quoted'?'Open Stripe by '+when(quote.expires-1830)+'. ':''}Quote expires ${when(quote.expires)}. ${seller?'Waiting for the buyer.':'Review the total before continuing.'}</p>
                ${seller?(state==='quoted'?btn('testRequote','Change parcel'):''):
                btn('testPay',(mode()==='simulate'?'Simulate payment':'Open Stripe test checkout')+' · '+money(quote.total),'','stock-primary')}`:shipping()}
            ${payoutPanel()}
            ${row.releaseBlocked && !seller?'<p>The test is still processing. Refresh later to release the stock.</p>':''}
            <p>Reserved until ${esc(new Date(row.deadline*1000).toLocaleString())}.</p>
            ${end?btn('testEnd','End test & release stock','','stock-danger'):''}</section>`;
    }
    function sample() {
        if (!row?.seller || !row.label || mode()!=='simulate') return;
        const w=window.open('','_blank');
        if (!w) throw Error('Allow a print window for this sample.');
        w.opener=null;
        const doc=w.document;
        doc.title='StudForge • SAMPLE • NO POSTAGE';
        doc.body.innerHTML=`<main style="font:18px system-ui;border:4px solid;padding:24px;max-width:4in">
            <b>STUDFORGE / SAMPLE ONLY</b><h1>DO NOT MAIL</h1><hr>
            <p>From · San Francisco, CA 94117</p><h2>To · Dallas, TX 75202</h2>
            <p>${size(parcels[row.quote.parcel])}</p><hr><strong>NO POSTAGE · ${esc(row.label.tracking)}</strong></main>`;
        w.print();
    }
    async function act(action,key) {
        if (action==='testOrders') {
            rows=(await trade(action,{})).rows;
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
        if (action==='testPrint') { sample(); return; }
        if (action==='testEnd' && !confirm('End this test and release the reserved stock? Neither inventory will change.')) return;
        if (action==='testPayout' && !confirm('Send '+money(row.quote.proceeds)+' through Stripe to the seller’s test bank? This uses sandbox funds only.')) return;
        if (action==='testSetup' && !confirm('Set up or check your Stripe sandbox account? Use only Stripe test information.')) return;
        const target=action==='openTest'?rows[Number(key)]:action==='testListing'?{kind:'listing',ref:key}:
            action==='testOffer'?{kind:'offer',ref:key}:row;
        const {kind,ref,deadline,id}=target;
        const fields={kind,ref,deadline,id,confirm:true};
        if (action==='testQuote') Object.assign(fields,{country:'US',parcel:key.parcel,packed:!!key.packed,unrestricted:!!key.unrestricted,qr:!!key.qr});
        if (action==='testPay') fields.total=row.quote.total;
        const response=await trade(['openTest','testRefresh','testListing','testOffer'].includes(action)?'testOrder':action,fields);
        if (response.url) { location.assign(response.url); return; }
        if (response.ready) { alert('Stripe test seller ready. Confirm the parcel to continue.'); return; }
        if (response.closed) return act('testOrders');
        row=response.order;
        return 'checkout';
    }
    return {act,list,detail,estimate,notice};
}
