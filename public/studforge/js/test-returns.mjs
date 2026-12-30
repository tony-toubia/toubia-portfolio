const stages={requested:'Return requested',approved:'Return approved',issuing:'Checking return label',
    label:'Return label ready',transit:'Return in transit',delivered:'Return delivered',received:'Return checked in',
    failure:'Return delivery problem',returned:'Return sent back to buyer'};
export const returnTitle=stage=>stages[stage]||'Test return';

export function fulfillment({btn,esc,money,mode}) {
    function preferences(row) {
        const a=row.address;
        if (!a || row.refund || row.delivery?.accepted || row.decision) return '';
        const editable=row.state==='reserved';
        const own=`<details class="mk-shipping"><summary>Your test ${row.seller?'sender':'delivery'} address</summary>
            <p>${esc(a.street1)} · ${esc(a.city)}, ${esc(a.state)} ${esc(a.zip)}</p>
            <small>Preset US examples only. ${editable?'Changing this also updates your default for future quotes.':'This route is locked to the quote.'}
            Shipping labels include both sample addresses.</small>
            ${editable?btn('testPlace',a.place==='studio'?'Use standard address':'Use studio address',a.place==='studio'?'default':'studio'):''}</details>`;
        if (typeof row.autoStock!=='boolean') return own;
        return own+`<div class="mk-shipping"><b>Practice inventory · ${row.autoStock?'Automatic':'Manual'}</b>
            <p>After acceptance or a seller ruling, ${row.seller?'deduct this order from':'add this order to'} your test counts.
            Refunds skip the update. Your collection stays unchanged.</p>
            ${btn('testStockOpt',row.autoStock?'Switch to manual':'Update automatically for this order',row.autoStock?'off':'on')}</div>`;
    }
    function returns(row) {
        const back=row.back, seller=row.seller;
        if (!back) return '';
        const {stage,tracking,pdf}=back;
        const primary=(action,label)=>btn(action,label,'','stock-primary');
        let body='';
        if (row.escalated) body='Paused for independent review.';
        else if (stage==='requested') body=seller?
            primary('testApproveReturn','Approve return')+btn('testRefund','Refund without return'):
            'The seller can approve your return or refund you without one.';
        else if (stage==='approved') body=seller?'Waiting for the buyer to prepare the return.':
            '<p>Use the original packaging and dimensions. Print a sample USPS return label. Do not mail anything.</p>'+
            primary('testReturnLabel','Create test return label');
        else if (stage==='issuing') body=seller?'Checking the original label.':
            'Check the original request before continuing.'+btn('testReturnCheck','Check original label');
        else if (stage==='label') body=seller?'Waiting for the buyer’s test drop-off.':
            (pdf?`<a href="${esc(pdf)}" target="_blank" rel="noreferrer">Open return PDF ↗</a>`+
            btn('testReturnRefresh','Refresh PDF link'):mode()==='simulate'?btn('testPrintReturn','Print return sample'):'')+
            primary('testReturnTransit','Simulate return drop-off');
        else if (stage==='transit') body=seller?primary('testReturnDelivery','Simulate return delivery'):'On the way back to the seller.';
        else if (stage==='delivered') body=seller?
            '<p>Check the returned contents before approving the full refund.</p>'+
            primary('testReturnReceived','Confirm return & refund '+money(row.quote.total)):'The seller needs to check the contents.';
        else body='Check the carrier status or request independent review.';
        const check=!row.escalated && mode()==='sandbox' && ['label','transit','failure'].includes(stage);
        return `<div class="mk-shipping"><h3>${returnTitle(stage)}</h3>
            <small>Full order · Seller payout on hold · Test only</small>
            ${tracking?`<p>Return tracking · ${esc(tracking)}</p>`:''}
            <div class="stock-actions">${body}${check?btn('testReturnCarrier','Check return tracking'):''}</div></div>`;
    }
    return {preferences,returns};
}
