import { details, standards } from './test-trust.mjs?v=1';

const topics={payment:'Stuck payment',shipping:'Shipping or delivery',accuracy:'Incorrect listing or contents',
    refund:'Refund problem',balance:'Stripe balance or payout',expired:'Expired paid hold',appeal:'Seller appeal'};
const events={checkingRecovery:'Recovery requested',recovered:'Transfer recovered',opened:'Opened',claimed:'Claimed',returned:'Returned to queue',investigating:'Investigating',
    referred:'Referred for review',explained:'Explained',fixed:'Resolved',dismissed:'Unsubstantiated',
    warned:'Seller warned',suspended:'Selling suspended',terminated:'Selling terminated',
    overturned:'Restriction removed',upheld:'Decision upheld'};
const kinds={charge:'Card payment',transfer:'Transfer to seller',deposit:'Deposit from platform',
    payout:'Bank payout',refund:'Buyer refund',recovery:'Transfer reversed',withdrawal:'Deposit reversed',
    transferReturn:'Transfer returned',refundReturn:'Refund failed',bankReturn:'Bank payout returned',
    accountCost:'Account cost',dispute:'Stripe dispute',disputeReturn:'Dispute returned',unknown:'Other activity'};
const flags={external:'External refund · check seller transfer',unmatched:'No matching order',mismatch:'Amount differs',duplicate:'Possible duplicate',fee:'Fee differs from quote',
    missing:'Expected activity absent',unverified:'Charge needs verification',removed:'Previously matched entry missing',reversal:'Review reversal or dispute'};
const unavailable={simulation:'Simulated orders have no Stripe activity. Use My test sales to see sample totals.',
    notConnected:'Complete seller setup to see your Stripe test balance.',
    permissions:'Stripe denied balance access. Check test balance transaction read permissions for this account.',
    incomplete:'Could not verify a complete USD statement. Check test permissions, currency and date range, then retry.'};
const stamp=time=>new Date(time*1000).toISOString().slice(0,16).replace('T',' ');
const age=r=>{
    const minutes=Math.max(0,Math.floor(((r.closed||Date.now()/1000)-r.opened)/60));
    return minutes<60?minutes+' min':minutes<1440?Math.floor(minutes/60)+' hr':Math.floor(minutes/1440)+' d';
};
const shift=(month,n)=>new Date(Date.UTC(Number(month.slice(0,4)),Number(month.slice(5))-1+n,1)).toISOString().slice(0,7);

export function operations({trade,btn,esc,money}) {
    let page='',queue,report,order,stars,detail,topic,focus,limit=20,onlyChecks=false;
    const clear=()=>{page='';queue=report=order=stars=detail=topic=focus=null;limit=20;onlyChecks=false;};
    const back=()=>btn('testOrders','← Orders');
    const buttons=body=>`<div class="stock-actions">${body}</div>`;
    const title=r=>esc(r.title||'Test order')+' · '+esc(r.id.slice(0,8));
    const selected=flag=>flag?'stock-primary':'';
    const summary=rating=>rating?.stars?`<p class="mk-score">★ ${rating.stars} / 5 · ${details[rating.detail]} · Verified buyer</p>`:
        rating?.eligible?btn('testOpsReview','★ Review seller','','stock-primary'):'';
    function rating() {
        return `<section class="mk-desk">${back()}<h3>Review this seller</h3><b>${title(order)}</b>
            <p>How closely did the kit or pieces match the listing?</p>
            ${buttons([1,2,3,4,5].map(n=>btn('testOpsStars',n+' ★',n,selected(stars===n))).join(''))}
            <p>${stars?['','Very poor','Poor','Fair','Good','Excellent'][stars]:'1 is very poor. 5 is excellent.'}</p>
            ${buttons(Object.entries(details).map(([key,name])=>btn('testOpsDetail',name,key,selected(detail===key))).join(''))}
            <p>One review per test order. Your score and order detail count toward this seller’s public test totals. Your name stays private.</p>
            ${stars && detail?btn('testOpsRate','Submit verified review','','stock-primary'):''}
            <p>Need a refund? Report the issue on the order before accepting. Leaving feedback does not open a dispute.</p>
            ${standards()}</section>`;
    }
    function ticket(r,i) {
        const update=(key,label,danger=false)=>btn('testOpsUpdate',label,i+'-'+key,danger?'stock-danger':'');
        const decide=r.category==='appeal'?update('upheld','Uphold')+update('overturned','Overturn'):
            update('fixed','Resolved')+update('explained','Explained')+update('dismissed','Unsubstantiated');
        return `<details class="mk-desk" ${r.ticket===focus?'open':''}>
            <summary>${topics[r.category]} · ${r.closed?events[r.event]:r.mine?'Assigned to me':r.assigned?'Assigned':'Unassigned'} · ${age(r)}</summary>
            <p><b>${title(r)}</b><br>Opened by ${r.byBuyer?'buyer':r.bySeller?'seller':'support'} · ${stamp(r.opened)} UTC</p>
            <p>Order ${esc(r.state)}${r.shipping?' · Shipping '+esc(r.shipping):''}${r.refund?' · Refund '+esc(r.refund):''}${r.bank?' · Bank '+esc(r.bank):''}</p>
            ${r.stars?summary(r):''}
            ${r.issue_reason?`<p>${details[r.issue_reason]} · ${r.decision?esc(r.decision):r.escalated?'Independent review requested':'Buyer report open'}</p>`:''}
            ${r.finding?'<p>Appeal of “'+events[r.finding]+'”</p>':''}
            <ol class="mk-history">${r.history.map(entry=>`<li>${events[entry.event]}${entry.mine?' · You':''} <small>${stamp(entry.at)} UTC</small></li>`).join('')}</ol>
            ${r.canAppeal?btn('testOpsAppeal','Request independent appeal',i):''}
            ${!r.closed && r.staff && r.mine && r.recoverable?
                '<p>Only after a full external test refund and a failed or canceled bank payout. Stripe must verify both. This does not issue a refund.</p>'+
                btn('testOpsRecover',(r.checking?'Check recovery · ':'Reverse test transfer · ')+money(r.recoverable),i,'stock-danger'):''}
            ${!r.closed && !r.checking && r.staff?(!r.assigned?update('claimed','Claim case'):r.mine?
                buttons(update('investigating','Investigate')+update('referred','Record referral')+update('returned','Return to queue'))+
                '<h4>Close case</h4>'+buttons(decide)+(r.eligible?`<p>Only for a substantiated seller violation. Confirm responsibility and severity first.</p>
                ${buttons(update('warned','Warn')+update('suspended','Suspend',true)+update('terminated','Terminate selling',true))}`:''):''):''}
        </details>`;
    }
    function inbox() {
        const {rows,flags}=queue;
        return `<section class="mk-desk">${buttons(back()+btn('testOpsHelp','Refresh'))}
            <h3>Support · ${rows.filter(r=>!r.closed).length} open</h3>
            <p>For help, open an order or receipt and choose Get help. Support tracks problems. It cannot change payments, release inventory or decide disputes.</p>
            ${flags.length?`<h4>Needs attention</h4>${flags.map((r,i)=>`<div class="mk-update">
                <b>${title(r)}</b><small>${topics[r.category]} · ${age({opened:r.since})} since payment, opening or expiry</small>
                ${btn('testOpsFlag','Open case',i)}</div>`).join('')}`:''}
            ${rows.length?rows.map(ticket).join(''):'<p>No support cases yet.</p>'}${standards()}</section>`;
    }
    function month() {
        const r=report,platform=r.side==='platform',current=new Date().toISOString().slice(0,7);
        const lines=[...r.exceptions,...r.rows].filter(l=>!onlyChecks || l.flag);
        return `<section class="mk-desk mk-sales">${buttons(back()+btn('testOpsRefresh','Refresh'))}
            <h3>${platform?'Platform':'Seller'} · Stripe test activity</h3>
            ${r.staff?btn('testOpsSwitch',platform?'My connected account':'Platform account'):''}
            <div class="mk-month">${r.month==='2000-01'?'':btn('testOpsPrev','← Earlier')}<b>${r.month}</b>
                ${r.month<current?btn('testOpsNext','Later →'):'<small>Current</small>'}</div>
            ${r.unavailable?'<p>'+unavailable[r.unavailable]+'</p>':`
            <p>Posted in UTC, including pending funds. Net is the change in this account only. Do not add platform transfers and seller payouts together.</p>
            <div class="mk-sales-numbers"><div>Order fees<b>${money(r.fees)}</b></div><div>Account costs<b>${money(r.accountCosts)}</b></div>
                <div>${platform?'Transfers recovered':'Bank returns'}<b>${money(platform?r.recovered:r.returned)}</b></div>
                <div>Net activity<b>${money(r.net)}</b></div></div>
            ${buttons(btn('testOpsFilter','All entries','all',selected(!onlyChecks))+btn('testOpsFilter','Check · '+r.checks,'checks',selected(onlyChecks)))}
            <small>Check exceptions against the original order and adjacent months. A bank return credits the seller balance. Only a verified transfer reversal shows platform recovery.</small>
            ${lines.slice(0,limit).map((l,i)=>`<div class="mk-update"><b>${kinds[l.kind]}${l.id?' · '+title(l):''}</b>
                ${l.posted?`<small>${stamp(l.posted)} · Available ${stamp(l.available)} UTC</small>
                    <span>${money(l.amount)} · Fee ${money(l.fee)} · Net ${money(l.net)}</span>`:''}
                ${l.flag?`<strong class="mk-score">${flags[l.flag]}</strong>`:''}
                ${l.id && l.flag?btn('testOpsBalanceCase','Get help',i):''}</div>`).join('')||'<p>No entries in this view.</p>'}
            ${lines.length>limit?btn('testOpsMore','Show more'):''}`}</section>`;
    }
    function render() {
        if (page==='rating') return rating();
        if (page==='saved') return `<section class="mk-desk"><h3>Review recorded</h3>${summary({stars,detail})}${back()}</section>`;
        if (page==='help') return inbox();
        if (page==='month') return month();
        return `<section class="mk-desk">${back()}<h3>Get help · ${title(order)}</h3>
            <p>Choose the closest reason. For a delivery dispute, report the issue from the order before accepting the items. Opening support does not pause deadlines or request a refund.</p>
            ${buttons(Object.entries(topics).filter(([k])=>k!=='appeal' && (k!=='balance'||order.seller))
                .map(([k,v])=>btn('testOpsTopic',v,k,selected(topic===k))).join(''))}
            ${topic?btn('testOpsOpen','Open support case','','stock-primary'):''}${btn('testOpsHelp','View existing cases')}</section>`;
    }
    async function act(action,key,source) {
        if (action==='testOpsReview' || action==='testOpsContact') {
            clear();order=source;page=action==='testOpsReview'?'rating':'contact';
        } else if (action==='testOpsStars') stars=Number(key);
        else if (action==='testOpsDetail') detail=key;
        else if (action==='testOpsTopic') topic=key;
        else if (action==='testOpsRate') {
            if (!confirm('Submit this one-time test review? It cannot be edited.')) return;
            await trade(action,{id:order.id,stars,detail,confirm:true});page='saved';
        } else if (action==='testOpsFilter') {onlyChecks=key==='checks';limit=20;}
        else if (action==='testOpsMore') limit+=20;
        else if (['testOpsMonth','testOpsPrev','testOpsNext','testOpsSwitch','testOpsRefresh'].includes(action)) {
            const first=action==='testOpsMonth';
            const side=first?'seller':action==='testOpsSwitch'?(report.side==='seller'?'platform':'seller'):report.side;
            const month=first?key||undefined:shift(report.month,action==='testOpsPrev'?-1:action==='testOpsNext'?1:0);
            report=await trade('testOpsMonth',{side,month});page='month';limit=20;onlyChecks=false;
        } else {
            if (['testOpsOpen','testOpsFlag','testOpsBalanceCase'].includes(action)) {
                const issue=action==='testOpsFlag'?queue.flags[key]:action==='testOpsBalanceCase'?
                    [...report.exceptions,...report.rows].filter(l=>!onlyChecks || l.flag)[key]:order;
                if (!confirm('Open a private support case for this test order?')) return;
                focus=(await trade('testOpsOpen',{id:issue.id,category:action==='testOpsBalanceCase'?'balance':issue.category||topic,confirm:true})).ticket;
            } else if (action==='testOpsRecover') {
                const r=queue.rows[key];
                if (!confirm('Verify the full Stripe test refund and reverse '+money(r.recoverable)+' of the original seller transfer? This cannot be undone.')) return;
                await trade(action,{ticket:r.ticket,revision:r.revision,amount:r.recoverable,confirm:true});
                focus=r.ticket;
            } else if (action==='testOpsUpdate' || action==='testOpsAppeal') {
                const [index,event]=String(key).split('-'),r=queue.rows[index];
                if (!confirm(action==='testOpsAppeal'?'Send this decision to another reviewer?':
                    'Record “'+events[event]+'” for '+r.id.slice(0,8)+'? This stays in the case history.')) return;
                const result=await trade(action,{event,ticket:r.ticket,revision:r.revision,confirm:true});
                focus=result.ticket||r.ticket;
            }
            queue=await trade('testOpsHelp',{});page='help';
        }
        return 'orders';
    }
    return {act,clear,render,summary,active:()=>!!page};
}
