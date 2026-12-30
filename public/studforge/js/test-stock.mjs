// A separate review step keeps the order receipt and private practice balances distinct.
export function stockView({btn,esc,trade,itemLabel}) {
    let stock,limit;
    function render(receipt) {
        const {applied,kind,selling,changes,short,unavailable}=stock;
        const back=btn('testStockBack','Back to receipt');
        if (unavailable) return `<section class="mk-desk"><h3>Test inventory unavailable</h3>
            <p>This receipt has no saved stock allocation. Try a new test order.</p>${back}</section>`;
        const kit=kind==='kit';
        const unit=kit?'copy':'pieces';
        const info=receipt.contents;
        const verb=selling?'Remove from':'Add to';
        return `<section class="mk-desk">
            <h3>${esc(receipt.title)}</h3>
            <strong role="status">${applied?'Applied to your test inventory':verb+' your test inventory?'}</strong>
            <small>Only your practice counts change. Your collection, the other member’s counts and the payment stay the same.</small>
            ${kit?`<p>One kit · ${info.owned} of ${info.units} pieces · ${esc(info.condition)}
                ${info.lines.length?' · Listed omissions kept with this kit':''}</p>`:''}
            <b>${applied?'Current count':'Current → After update'}</b>
            ${changes.slice(0,limit).map(({part,grade,before,after},i)=>`<div class="stock-row">
                ${kit?'Kit':part && itemLabel?itemLabel(part):esc(part||'Parts')}
                <span class="mk-cost">${before}${applied?'':after<0?' · Short by '+(-after):' → '+after} ${unit}
                ${kit?'':`<small>${selling?'Lot '+(i+1)+' · ':''}${esc(grade||'')}</small>`}</span></div>`).join('')}
            ${changes.length>limit?btn('testStockMore','Show more lots'):''}
            ${short?'<p role="alert">Another test order used this stock. Undo that update from its receipt first. No changes made.</p>':''}
            <div class="stock-actions">
            ${short?'':applied?btn('testStockUndo','Undo test update'):btn('testStockApply','Apply to test inventory','','stock-primary')}
            ${btn('testStockView','Refresh counts')}${back}</div>
        </section>`;
    }
    async function act(action,id) {
        if (action==='testStockBack') {stock=null;return;}
        if (action==='testStockMore') {limit+=30;return;}
        if (action==='testStockView') {
            stock=(await trade(action,{id})).stock;
            limit=30;
            return;
        }
        if (!stock || stock.unavailable || stock.short || action!==(stock.applied?'testStockUndo':'testStockApply')) return;
        stock=(await trade(action,{id,revision:stock.revision,confirm:true})).stock;
    }
    return {act,render,active:()=>!!stock,clear:()=>{stock=null;}};
}
