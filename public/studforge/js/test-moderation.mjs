const reasons={misleading:'Wrong or incomplete description',counterfeit:'Suspected counterfeit',
    contact:'Off-platform payment or contact',abuse:'Abusive behavior',spam:'Spam or repeated posting',privacy:'Personal information'};
const outcomes={hidden:'Hidden',paused:'Hidden · 7-day pause',dismissed:'No action',reviewed:'Reviewed',
    upheld:'Decision upheld',restored:'Restriction removed'};
const labels={listing:'Listing',bounty:'Bounty',offer:'Offer'};

export function moderation({trade,btn,esc,money,when}) {
    let target,reason,rows=[],selected,post,focus;
    const reset=()=>{target=reason=selected=post=focus=null;rows=[];};
    const pick=(kind,id)=>btn('safetyReport','Report '+kind,kind+'-'+id);
    const actions=html=>'<div class="stock-actions">'+html+'</div>';
    const title=r=>labels[r.kind]+' · '+reasons[r.reason];
    const state=r=>outcomes[r.appeal_result]||(r.appealed?'Appeal pending':outcomes[r.outcome])||
        (r.claimed?'Under review':'Submitted');
    function item(r,i) {
        const claim=!r.outcome && !r.claimed,appeal=r.appealed && !r.appeal_result;
        const inspect=r.affected || r.staff && ((!r.outcome && r.assigned) || (appeal && r.appeals));
        return `<section class="mk-desk"><small>${r.mine?'Your report':r.affected?'Your post':'Independent review'} · ${when(r.opened)}</small>
            <h4>${esc(title(r))}</h4><strong>${state(r)}</strong>
            ${r.decided?'<small> · '+when(r.reviewed||r.decided)+'</small>':''}
            ${r.affected && r.outcome==='paused' && r.appeal_result!=='restored'?
                '<p>Posting, reserving and negotiating paused until '+when(r.decided+604800)+'. You can still manage existing orders.</p>':''}
            ${actions((r.staff && claim?btn('safetyClaim','Claim report',i):'')+
                (r.staff && appeal && !r.taken && r.independent?btn('safetyTake','Claim appeal',i):'')+
                (inspect?btn('safetyInspect','View reported item',i):'')+
                (r.affected && !r.appealed?btn('safetyAppeal','Request independent appeal',i):''))}
            ${focus===r.id && post?`<div class="mk-update"><b>${esc(post.title||labels[r.kind])}</b>
                ${post.cents?'<p>'+money(post.cents)+' · '+esc(post.delivery||'')+'</p>':'<p>Item no longer available.</p>'}
                ${post.notes?'<p>'+esc(post.notes)+'</p>':''}
                ${post.photo?`<img class="mk-safety-photo" src="${esc(post.photo)}" alt="Reported listing">`:''}
                ${r.staff && !r.outcome?'<p>Check the evidence first. A pause blocks new deals for seven days. Existing orders and reviews stay intact.</p>'+
                    actions(btn('safetyDecide','No action',i+'-dismissed')+btn('safetyDecide','Hide item',i+'-hidden')+
                    btn('safetyDecide','Hide & pause member',i+'-paused','stock-danger')):''}
                ${r.staff && appeal?actions(btn('safetyRule','Uphold',i+'-upheld')+btn('safetyRule','Overturn',i+'-restored')):''}
            </div>`:''}</section>`;
    }
    function render() {
        if (target) return `<section class="mk-desk"><h3>Report ${target.kind}</h3>
            <p>Choose a reason to flag this member’s post. The member won’t see who reported it. For a refund, report the delivery problem on your order before accepting.</p>
            ${actions(Object.entries(reasons).map(([id,label])=>btn('safetyReason',label,id,reason===id?'stock-primary':'')).join(''))}
            ${actions(btn('safetyBack','Cancel')+(reason?btn('safetySend','Submit report','','stock-primary'):''))}</section>`;
        return `${actions(btn('home','← Marketplace')+btn('safety','Refresh'))}
            <h3>Marketplace safety</h3>
            <p>Report a listing, bounty or received offer from its detail page. See your reports and any decisions affecting you here. Only an independent reviewer can decide a report.</p>
            ${rows.map(item).join('')||'<p>No reports or decisions to show.</p>'}
            <details class="mk-desk"><summary>What stays private?</summary>
            <p>Reports use fixed reasons. Reviewers can inspect the reported post or offer price after claiming a case. They cannot see your private inventory, passkeys or shipping details here.</p>
            <p>Test sign-in and reporting limits expire automatically. Closed reports with no action or an overturned decision are cleared after 90 days. Active restrictions, orders and unresolved cases stay on file. Export your inventory in Account.</p></details>`;
    }
    async function act(action,key,stage) {
        if (action==='safetyBack') {const previous=selected;reset();return previous;}
        if (action==='safetyReport') {
            reset();selected=stage;
            target={kind:key.split('-')[0],id:key.slice(key.indexOf('-')+1)};
        } else if (action==='safetyReason') reason=key;
        else if (action==='safetyInspect') {
            post=await trade('testSafetyInspect',{id:rows[key].id});
            focus=rows[key].id;
        } else {
            if (action==='safetySend') await trade('testSafetyReport',{...target,reason,confirm:true});
            else if (action!=='safety') {
                const [i,outcome]=String(key).split('-');
                if (outcome && !confirm('Record “'+outcomes[outcome]+'” for this report?')) return;
                await trade('testS'+action.slice(1),{id:rows[i].id,outcome,confirm:true});
            }
            reset();
            rows=(await trade('testSafety',{})).reports;
        }
        return 'safety';
    }
    return {render,act,pick,reset};
}
