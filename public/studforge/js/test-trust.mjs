export const details={matched:'As listed',missing:'Missing pieces',wrong:'Wrong items',
    condition:'Condition differed',damaged:'Damaged',not_received:'Never arrived'};

export function standards(open=false) {
    return `<details class="mk-desk mk-standards" ${open?'open':''}>
        <summary>Seller standards &amp; buyer protection</summary>
        <p><b>Count before listing.</b> Describe the exact set, variant, colors and condition. List every known omission, substitution and damaged part, including figures, stickers, box and instructions. Mark incomplete kits as partial. Use accurate photos. Ship what you offered with tracking.</p>
        <p><b>Something wrong?</b> Compare the shipment with the order before accepting. Report the problem in Test orders, add a photo without personal details and request independent review if needed. Acceptance ends the delivery dispute window. Use Support for later concerns.</p>
        <p><b>Verified buyers can rate once.</b> All ratings count, including negative ratings and reviews after a shipped order is refunded. Never offer rewards or make a refund conditional on changing a review. A rating alone does not request a refund.</p>
        <p><b>We may warn, suspend or terminate selling privileges</b> for substantiated complaints about missing, incorrect, damaged or misrepresented items, especially serious or repeated violations. A low rating alone never triggers a ban. Open Support to appeal to a different reviewer. Existing orders still need attention.</p>
        <p>Test only. Approved disputes can refund the test order. No real payments, reimbursement or postage. Test ratings stay in this pilot.</p>
    </details>`;
}

export function reputation(trust,full=false) {
    if (!trust) return '';
    const {reviews,restricted}=trust;
    const count=reviews.reduce((n,r)=>n+r.n,0);
    const mean=count?reviews.reduce((n,r)=>n+r.n*r.stars,0)/count:0;
    const badge=`<small class="mk-score">${restricted?'Selling disabled · ':''}${count?
        '★ '+mean.toFixed(1)+' / 5 · '+count+' verified test review'+(count===1?'':'s'):'No verified test reviews yet'}</small>`;
    if (!count || !full) return badge;
    const groups=Object.entries(details).map(([key,label])=>{
        const n=reviews.reduce((n,r)=>n+(r.detail===key?r.n:0),0);
        return n?`<div><dt>${label}</dt><dd>${n}</dd></div>`:'';
    });
    return `<details class="mk-desk" open><summary>${badge}</summary>
        <dl class="mk-bill">${groups.join('')}</dl>
        <small>${[5,4,3,2,1].map(stars=>stars+'★ × '+reviews.reduce((n,r)=>n+(r.stars===stars?r.n:0),0)).join(' · ')}</small>
        </details>`;
}
