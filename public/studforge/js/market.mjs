import { clubMatches, readSurplus } from '../clubs/core.mjs';
import { compareLots } from './vault-match.mjs';
import { moderation } from './test-moderation.mjs?v=1';
import { reputation, standards } from './test-trust.mjs?v=2';
import { checkoutPanel } from './checkout.mjs?v=9';
import { countOwned, listable, snapshot, isCurrent, selling, options, requested, terms } from './market-core.mjs?v=6';
import { matchStock, demand, offerPicks } from './bounty-match.mjs?v=3';
const names = {copy:'Set',lot:'Loose lot',bin:'Mixed bin',gaps:'Missing pieces',kit:'Whole kit',piece:'Piece or figure'};
const today = () => {
    const now = new Date();
    return new Date(now.getTime() - now.getTimezoneOffset()*60000).toISOString().slice(0,10);
};
const money = cents => (cents/100).toLocaleString('en-US',{style:'currency',currency:'USD'});
const label = value => ({new:'New',used:'Used',any:'New or used'})[value];
const total = rows => rows.reduce((n,l)=>n+l.qty,0);
const items = n => n.toLocaleString('en-US')+(n===1?' item':' items');
const icons = {
    sell:'<path d="M3 3h9l9 9-9 9-9-9z"/><circle cx="8" cy="8" r="1.5"/>',
    want:'<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3"/><path d="M12 1v4m0 14v4M1 12h4m14 0h4"/>'
};
// Redraw to a bounded image, discarding camera metadata and the original file.
async function coverPhoto(file) {
    if (!file || file.size > 20000000 || !/^image\/(jpeg|png|webp)$/.test(file.type))
        throw new Error('Choose a JPG, PNG or WebP photo under 20 MB.');
    const image = await createImageBitmap(file);
    try {
        const scale = Math.min(1,1280/Math.max(image.width,image.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1,Math.round(image.width*scale));
        canvas.height = Math.max(1,Math.round(image.height*scale));
        canvas.getContext('2d').drawImage(image,0,0,canvas.width,canvas.height);
        const blob = await new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',.84));
        if (!blob) throw new Error('Unable to prepare this photo.');
        return blob;
    } finally { image.close(); }
}
export function marketplace({view,escape:esc,button,fmt,thumb,itemLabel,match,showPhotos,say,guarded,
    searchParts,findSets,stock,catalog,device,revision,owner,pilot,checkout=()=>'',trade,available=stock}) {
    let shopping=null, alertCount=0, clubFile=null;
    let offers=[], offerFolder, offerBounty, moreOffers, quote, selectedOffer;
    let board, stage, mode, draft, dirty, amounts, search, limit, tab, feed=[], more, publication;
    let requests=[], hasMoreRequests=false, requestFilter='all', pickLimit=30;
    const urls = [];
    const btn = (act,text,key='',cls='') => button('mk-'+act,text,key,cls);
    const tabs = (choices,active,act) => `<div class="mk-tabs">${Object.entries(choices).map(([k,title]) =>
        `<button type="button" data-act="mk-${act}" data-arg="${k}" aria-pressed="${active===k}">${title}</button>`).join('')}</div>`;
    const filter = (placeholder) => `<input type="search" data-market-search placeholder="${placeholder}" aria-label="${placeholder}" value="${esc(search)}" autocomplete="off">`;
    const back = () => btn('home','← Marketplace');
    const kind = () => draft.source.ref.kind;
    const listing = () => selling(kind());
    const heading = source => esc(source.ref.kind==='gaps' && source.sets?.length===1 ? 'Parts for '+source.title : source.title);
    const detail = s => {
        if (s.inventory) return `#${esc(s.cover)} · v${esc(s.version)} · ${items(s.units)}`;
        if (s.ref.kind==='bin') return items(s.units)+' · '+s.lines.length+(s.lines.length===1?' lot':' lots');
        if (s.ref.kind==='gaps') return s.sets ? fmt(s.units)+' missing · '+fmt(s.units-s.short)+' in bins' : items(s.units)+' requested';
        const item = catalog().item(s.cover);
        return esc(item.part)+' · '+esc(item.shade)+(item.color ? ' #'+esc(item.color) : '');
    };
    function cover(row) {
        if (!row.photo) return thumb(row.source.cover);
        if (typeof row.photo==='string') return `<span class="stock-photo mk-photo"><img src="${esc(row.photo)}" alt="Listing photo"></span>`;
        const url = URL.createObjectURL(row.photo);
        urls.push(url);
        return `<span class="stock-photo mk-photo"><img src="${url}" alt="Listing photo"></span>`;
    }
    function clear() {
        for (const url of urls.splice(0)) URL.revokeObjectURL(url);
    }
    function discard() { return !dirty || confirm('Discard your unsaved draft changes?'); }
    function start(ref) {
        const source = snapshot(ref.kind==='gaps'?available():stock(),catalog(),ref);
        const saved = ref.kind==='lot' ? stock().lots.find(l=>l.id===ref.id).sale : 0;
        draft = {id:crypto.randomUUID(),source,details:{quantity:saved || (ref.kind==='piece' && ref.qty) || 1},photo:null};
        if (ref.kind==='gaps') draft.details.amounts = source.lines.map(l=>l.short);
        edit();
    }
    function edit() {
        publication=null;
        stage='edit';
        amounts = draft.details.amounts?.slice();
        search=''; limit=40;
    }
    function home() {
        clubFile=null;
        shopping=null;
        alertCount=0;
        requestFilter='all';
        safety.reset();
        offers=[]; requests=[]; selectedOffer=null; quote=null; stage='home'; dirty=false; draft=null; amounts=null; tab='all'; search=''; limit=40;
    }
    async function open(ref) {
        board = await device().readDrafts(owner());
        home();
        if (checkout() && pilot() && owner()) {
            try { await panel.act('testOrders'); } catch { /* Keep browsing available during a test outage. */ }
        }
        if (ref) start(ref);
        else if (pilot() && owner()) {
            // Private, in-app alerts for the newest board page. No bin or
            // inventory identifiers leave this browser to calculate a match.
            try {
                const page=await trade('requests',{before:''});
                const free=available();
                alertCount=page.rows.filter(row=>!row.mine && !row.held && !row.pending &&
                    matchStock(free,row.source,row.details).meets).length;
            } catch { /* A board outage must not block drafts or orders. */ }
        }
    }
    async function persist(rows,message) {
        board = await device().writeDrafts(board.revision,rows,revision(),owner());
        home();
        render();
        say(message);
    }
    // Off by default. Earlier posts were shared with members only, and stay that way.
    const audience = what => `<label class="stock-flag"><input type="checkbox" id="mk-public">
        <span>Also show it on the public board<small>Anyone can see the ${what}, price and condition. Your name, photo and notes stay with members.</small></span></label>`;
    const details = () => {
        const {audience:_,...rest}=draft.details;
        return view.querySelector('#mk-public')?.checked ? {...rest,audience:'public'} : rest;
    };
    const publishable = () => owner() && pilot() && ['copy','lot'].includes(kind());
    function publishControls() {
        if (draft.details.priceBasis!=='items') return '<p>Edit this older draft and review the item price for US shipping before posting.</p>';
        if (owner() && pilot() && !listing()) {
            if (draft.details.deadline && draft.details.deadline<today()) return '';
            return `<section class="stock-progress"><h3>Post to the bounty board</h3>
                <p>Members see the requested items, title, budget, delivery and notes. Keep personal information out of your post. Bin names and other inventory stay private.</p>
                <p>Your request closes after 30 days or at the end of your deadline (UTC), whichever comes first. Close it sooner if you find the items. No payment or reservation is made.</p>
                ${audience('items you want')}
                ${btn('postRequest','Post bounty','','stock-primary')}</section>`;
        }
        if (!publishable()) return '';
        const ref=draft.source.ref, lot=ref.kind==='lot';
        const row=(lot ? stock().lots : stock().copies).find(r=>r.id===ref.id);
        if (!row || +row.sale < (draft.details.quantity || 1)) {
            return '<p>Set aside the quantity for sale in Loose parts or mark the copy for sale in Manage copy before publishing.</p>'+
                (lot ? button('editLot','Review loose lot',ref.id) : button('editCopy','Manage copy',ref.id));
        }
        return `<section class="stock-progress"><h3>Share with pilot members</h3>
            ${checkout()?standards(true):''}
            <p>The photo, notes, price and item details above will be visible for 30 days. Check for personal information. Your private bin and other inventory stay hidden.</p>
            <p>Publishing locks this inventory record until you withdraw it or it expires. One member can hold the whole offer for ${minutes()} minutes.</p>
            ${checkout()?panel.estimate('listing',draft.details.cents):''}
            ${audience('item')}
            ${btn('publish','Publish listing','','stock-primary')}</section>`;
    }
    async function browse(next = false) {
        const page = await trade('browse',{before:next ? feed.at(-1)?.id : ''});
        feed=next ? feed.concat(page.rows) : page.rows;
        more=page.more; stage='browse'; dirty=false; draft=null; limit=40;
    }
    async function shop(requirements) {
        shopping=requirements;
        await browse();
        render();
    }
    function listings() {
        const choices=shopping ? compareLots(feed,shopping) : [];
        const matches=new Map(choices.map(({row,count})=>[row.id,count]));
        const rows=shopping ? choices.map(c=>c.row) : feed;
        return `<div class="stock-actions">${back()}<h3>Member listings</h3>${btn('browse','Refresh')}</div>
            <p>Reserve a bundle for ${minutes()} minutes. The buyer pays US shipping separately.</p>
            ${shopping?`<div class="stock-progress"><h3>Matches for ${fmt(total(shopping))} pieces</h3>
                <p>Each option is an entire lot. Coverage is independent and can overlap. Prices exclude shipping.</p>
                ${btn('allLots','All listings')} ${btn('listBounty','Request these pieces')}</div>`:''}
            ${rows.length ? rows.map(row=>`<button type="button" class="mk-card stock-row" data-act="mk-detail" data-arg="${esc(row.id)}">
                ${cover(row)}<span class="mk-name"><small class="mk-selling">${row.mine?'Your listing':row.reserved?'Held for you':row.until_time?'On hold':names[row.source.ref.kind]} · ${esc(options.delivery[row.details.delivery])}</small>
                <strong>${heading(row.source)}</strong><small>${detail(row.source)} · ${label(row.source.condition)} · ${row.source.owned ? fmt(row.source.units-row.source.owned)+' missing' : '× '+fmt(row.details.quantity)}</small>${reputation(row.trust)}</span>
                ${shopping?`<span class="mk-fit meets">${fmt(matches.get(row.id))} matched</span>`:''}
                <span class="mk-cost">${money(row.details.cents)}<small>+ shipping</small></span></button>`).join('') :
                shopping?'<div class="stock-empty">No matching lots on the loaded pages. Try a bounty or check all listings.</div>':
                '<div class="stock-empty">No listings yet. Open a saved set or loose lot draft to publish the first one.</div>'}
            ${more?btn('next','Load more','','stock-more'):''}`;
    }
    function controls() {
        const expiry = stamp => esc(new Date(stamp*1000).toLocaleString());
        return `<section class="stock-progress"><h3>${draft.mine?'Your listing':draft.reserved?'Held for you':draft.until_time?'On hold':'Available'}</h3>
            ${reputation(draft.trust,true)}
            <p>${draft.until_time?'Hold ends '+expiry(draft.until_time):'Listing expires '+expiry(draft.expires)}</p>
            ${draft.details.priceBasis!=='items'?'<p>Older terms. Withdraw and repost to enable US checkout.</p>':''}
            <div class="stock-actions">${btn('browse','Refresh listings')}
            ${draft.details.priceBasis==='items' && checkout() && (draft.reserved || (draft.mine && draft.until_time))?
                btn('testListing','Open test order',draft.id,'stock-primary'):''}
            ${draft.reserved ? btn('release','Release hold') : draft.until_time ? '' :
                draft.mine ? btn('withdraw','Withdraw listing','','stock-danger') :
                !draft.trust?.restricted && draft.details.priceBasis==='items'?btn('reserve','Reserve for '+minutes()+' minutes','','stock-primary'):''}</div></section>`;
    }
    async function publish() {
        const terms=details();
        if (!publishable() || !confirm('Confirm you are an adult and publish the displayed offer to other members? Your photo and notes will be visible.')) return;
        let photo='';
        if (draft.photo) {
            const bitmap=await createImageBitmap(draft.photo);
            try {
                const canvas=document.createElement('canvas'), scale=Math.min(1,640/Math.max(bitmap.width,bitmap.height));
                canvas.width=Math.max(1,Math.round(bitmap.width*scale)); canvas.height=Math.max(1,Math.round(bitmap.height*scale));
                canvas.getContext('2d').drawImage(bitmap,0,0,canvas.width,canvas.height);
                photo=canvas.toDataURL('image/jpeg',0.8);
            } finally { bitmap.close(); }
        }
        // One id per publish attempt, including retries. A saved draft can be used
        // again after its previous listing has expired or been withdrawn.
        publication ??= crypto.randomUUID();
        await trade('publish',{id:publication,ref:draft.source.ref,revision:revision(),details:terms,photo,confirm:true});
        publication=null;
        await browse();
    }
    async function loadRequests(next=false) {
        const page=await trade('requests',{before:next?requests.at(-1)?.id:''});
        requests=next ? requests.concat(page.rows) : page.rows;
        hasMoreRequests=page.more;
        stage='board'; dirty=false; draft=null;
    }
    const when = seconds => esc(new Date(seconds*1000).toLocaleString());
    const minutes = () => checkout()==='sandbox'?60:15;
    const safety=moderation({trade,btn,esc,money,when});
    const panel=checkoutPanel({trade,btn,esc,money,when,thumb,itemLabel,mode:checkout});
    const offerLabel = row => {
        if (row.state==='pending') return row.held?'Another offer on hold':row.respond?
            (row.round?'Counteroffer · your turn':'Awaiting your reply'):'Awaiting reply';
        if (row.state==='accepted' && row.packed) return row.delivery==='ship'?'Packed':'Earlier agreement';
        if (row.state==='dispatched') return row.delivery==='ship'?'Shipped':'Handed over';
        return ({accepted:'Reserved',completed:'Completed',released:'Released',declined:'Declined',withdrawn:'Withdrawn',expired:'Hold expired'})[row.state];
    };
    const coverage = row => row.source.ref.kind==='kit'?'1 complete set':
        fmt(total(row.lines))+' of '+fmt(row.source.ref.kind==='piece'?row.details.quantity:row.source.units)+' requested';
    async function loadOffers(folder='all',bounty='',next=false) {
        const page=await trade('offers',{folder,bounty,before:next?offers.at(-1)?.id:''});
        offers=next?offers.concat(page.rows):page.rows;
        offerFolder=folder; offerBounty=bounty; moreOffers=page.more;
        stage='offers'; dirty=false; quote=null;
    }
    function inbox() {
        return `<div class="stock-actions">${back()}<h3>My offers</h3>${btn('refreshOffers','Refresh')}</div>
            ${offerBounty?`<div class="stock-actions">${btn('offers','All bounties')}${btn('requests','Bounty board')}</div>`:
                tabs({all:'All',reply:'Your turn',fulfillment:'Fulfillment',received:'Received',sent:'Sent'},offerFolder,'folder')}
            <p>Only you and the other member see offer terms. Shipping is quoted separately on new orders.</p>
            ${offers.map(row=>`<button type="button" class="stock-row mk-card" data-act="mk-offer" data-arg="${esc(row.id)}">
                ${cover(row)}<span class="mk-name"><small class="mk-wanted">${row.sent?'Sent':'Received'} · ${offerLabel(row)}</small>
                <strong>${heading(row.source)}</strong><small>${coverage(row)} · ${options.delivery[row.delivery]}</small>${row.sent?'':reputation(row.trust)}
                ${row.state==='accepted'?`<small>Until ${when(row.until_time)}</small>`:''}</span>
                <span class="mk-cost">${money(row.cents)}<small>Total</small></span></button>`).join('')||
                `<div class="stock-empty">No offers here yet. Open a bounty to see which items you can offer.</div>`}
            ${moreOffers?btn('nextOffers','Load more offers','','stock-more'):''}
            ${!offerBounty?btn('requests','Browse bounties →'):''}`;
    }
    function bountyControls() {
        return `<div class="stock-actions">
            ${draft.mine||draft.pending||draft.held?btn('bountyOffers',draft.mine?(draft.held?'View reservation':'Review offers · '+fmt(draft.pending)):'My offers',draft.id,'stock-primary'):''}
            ${draft.mine&&!draft.held?btn('closeRequest','Close bounty','','stock-danger'):''}</div>
            ${draft.held?`<p>Reserved until ${when(draft.held)}. Only one offer can be held at a time.</p>`:
                draft.pending&&!draft.mine?'<p>Open My offers to review the latest terms.</p>':''}
            <p>Bounty closes ${when(draft.expires)}.</p>`;
    }
    function offerForm() {
        const plan=matchStock(available(),draft.source,draft.details);
        return `<div class="stock-actions">${btn('backRequest','← Bounty')}<h3>Make an offer</h3></div>
            ${summary()}
            <form id="offer-form" class="stock-progress">
                <p>${kind()==='kit'?'One complete set':items(plan.found)+' available · '+fmt(plan.minimum)+' minimum'} · ${money(draft.details.cents)} budget</p>
                <div class="stock-fields">
                ${kind()==='piece'?`<label>Quantity<input name="quantity" type="number" inputmode="numeric" min="${plan.minimum}" max="${plan.found}" value="${quote?.quantity??plan.found}" required></label>`:''}
                <label>Item price before shipping (USD)<input name="price" type="number" min="0.01" max="9999999.99" step="0.01" inputmode="decimal" required placeholder="0.00" value="${quote?(quote.cents/100).toFixed(2):''}"></label>
                </div><p>US shipping is quoted separately after acceptance.</p>
                <p>Review the exact items before sending. Only acceptance reserves stock.</p>
                <button class="stock-primary">Review offer →</button>
            </form>`;
    }
    function prepareOffer(fields) {
        const plan=matchStock(available(),draft.source,draft.details);
        const quantity=kind()==='piece'?Number(fields.quantity):plan.found;
        if (!/^\d{1,7}(?:\.\d{1,2})?$/.test(fields.price)||Number(fields.price)<=0) throw Error('Enter a positive total in USD.');
        quote={id:crypto.randomUUID(),bounty:draft.id,revision:revision(),quantity,
            cents:Math.round(Number(fields.price)*100),delivery:'ship',priceBasis:'items',picks:offerPicks(draft.source,plan,quantity)};
        stage='reviewOffer';
    }
    function counterForm() {
        const row=selectedOffer;
        return `<div class="stock-actions">${btn('offer','← Offer',row.id)}<h3>Make a counteroffer</h3></div>
            <section class="stock-progress"><h3>${heading(row.source)}</h3>
            <p>${coverage(row)} · ${money(row.cents)} · ${options.delivery[row.delivery]}</p>
            <p>Only the item price changes. US shipping is quoted separately.</p></section>
            <form id="counter-form">
            <div class="stock-fields"><label>New total before shipping (USD)
            <input name="price" type="number" min="0.01" step="0.01" max="9999999.99" inputmode="decimal" required value="${(row.cents/100).toFixed(2)}"></label>
            </div>
            <p>Budget ${money(row.details.cents)} before shipping</p>
            <button class="stock-primary">Send counteroffer</button></form>`;
    }
    function negotiation(row) {
        if (!row.round) return '';
        return `<details class="stock-progress mk-negotiation"><summary>Previous terms · ${row.round}</summary>
            ${row.history.map(h=>`<div class="stock-row"><span>${!!row.sent===(h.round%2===1)?'You':'Other member'}
                <small>${when(h.round===1?row.created:row.history[h.round-2].changed)}</small></span>
                <span class="mk-cost">${money(h.cents)}<small>${options.delivery[h.delivery]}</small></span></div>`).join('')}
            </details>`;
    }
    function fulfillment(row) {
        const ship=row.delivery==='ship';
        if (row.state!=='accepted' && !row.dispatched) return '';
        if (row.details.priceBasis==='items') return `<section class="stock-progress"><h3>US shipping</h3>
            <p>Reserved until ${when(row.until_time)}. ${checkout()?'The seller confirms the packed parcel before checkout.':'Checkout is disabled here.'}</p>
            ${checkout()?btn('testOffer','Open test order',row.id,'stock-primary'):''}</section>`;
        if (!ship && !row.dispatched) return '<p>Previous agreement. Review or release this reservation. No payment was created.</p>';
        const phases=[['Reserved',row.accepted||true],[ship?'Packed':'Ready for pickup',row.packed],
            [ship?'Shipped':'Handed over',row.dispatched],['Received',row.received]];
        let next='';
        if (row.received) next=row.sent?'<p>The requester confirmed receipt. Your inventory was updated at handoff.</p>':
            '<p>Receipt confirmed. Add the items to your collection after checking them.</p>';
        else if (row.dispatched) next=row.sent?'<p>Waiting for the requester to confirm receipt.</p>':
            `<p>Check the items against the offer before confirming. This does not change your inventory.</p>${btn('receiveOffer','Confirm receipt','','stock-primary')}`;
        else if (!row.sent) next=`<p>Waiting for the supplier to ${row.packed?(ship?'ship the package':'hand over the items'):'prepare your items'}.</p>`;
        else if (!row.packed) next=`<p>Check the items below, then mark them ready. This holds them for seven days.</p>
            ${btn('packOffer','Mark packed','','stock-primary')}`;
        else next=`<form id="handoff-form">
            ${ship?`<div class="stock-fields"><label>Carrier (optional)<select name="carrier"><option value="">No tracking</option>
                ${['USPS','UPS','FedEx','DHL','Other'].map(name=>`<option>${name}</option>`).join('')}</select></label>
                <label>Tracking number<input name="tracking" autocomplete="off" maxlength="48" placeholder="Letters, digits or hyphens"></label></div>
                <p>Use both fields or leave both empty. Only the requester and supplier can see tracking.</p>`:''}
            <p>Confirm only after ${ship?'shipping':'handoff'}. This removes the listed items from your inventory and closes the bounty, including any unfilled portion.</p>
            <button class="stock-primary">${ship?'Confirm shipment':'Confirm handoff'}</button></form>`;
        return `<section class="stock-progress mk-fulfill"><h3>Fulfillment</h3>
            <ol>${phases.map(([name,time])=>`<li class="${time?'done':''}">${time?'✓ ':''}${name}
                <small>${time===true?'':time?when(time):'Pending'}</small></li>`).join('')}</ol>
            ${row.tracking?`<p>Tracking · ${esc(row.carrier)} <strong>${esc(row.tracking)}</strong></p>`:''}
            ${!row.dispatched?`<p class="mk-wanted">Reserved until ${when(row.until_time)}. Either member can release the hold before handoff.</p>`:''}
            ${next}</section>`;
    }
    function decision(row) {
        if (row.state==='accepted') return btn('releaseOffer','Release reservation','','stock-danger');
        if (row.state!=='pending') return '';
        if (!row.respond) return btn('withdrawOffer',row.round?'Withdraw counteroffer':'Withdraw offer','','stock-danger');
        if (row.trust?.restricted || row.details.priceBasis!=='items') return btn('declineOffer','Decline');
        return (row.held?'':btn('acceptOffer','Accept & reserve','','stock-primary')+
            (row.round<12?btn('counter','Counteroffer'):''))+btn('declineOffer','Decline');
    }
    async function updateOffer(action,fields) {
        const {id,round,cents,delivery}=selectedOffer;
        const ship=delivery==='ship';
        const message={
            acceptOffer:'Reserve these items at '+money(cents)+' before US shipping for up to 24 hours?',
            releaseOffer:'Release the reservation and make the items available again?',
            withdrawOffer:'Withdraw your latest terms and end this negotiation?',
            declineOffer:'Decline these terms and end this negotiation?',
            packOffer:'Confirm these items are ready and hold them for seven days?',
            dispatchOffer:`Confirm ${ship?'shipment':'handoff'}? This deducts ${coverage(selectedOffer)} from your inventory and closes the entire bounty. This cannot be undone.`,
            receiveOffer:'Confirm you received and checked the items? This completes the order without adding to your collection.',
        };
        let extra={};
        if (action==='counterOffer') {
            const {price}=fields, way='ship';
            if (!/^\d{1,7}(?:\.\d{1,2})?$/.test(price)||Number(price)<=0) throw Error('Enter a positive USD total.');
            const amount=Math.round(Number(price)*100);
            if (amount===cents) throw Error('Change the item price first.');
            extra={cents:amount,delivery:way};
            message.counterOffer=`Send ${money(amount)} before US shipping for the same items?`;
        }
        if (action==='dispatchOffer' && ship) {
            const {carrier,tracking}=fields;
            if (!!carrier!==!!tracking || (tracking && !/^[A-Za-z0-9-]{5,48}$/.test(tracking)))
                throw Error('Choose a carrier and enter 5–48 letters, digits or hyphens, or leave both fields empty.');
            extra={carrier,tracking};
        }
        if (!confirm(message[action])) return false;
        await trade(action,{id,round,confirm:true,priceBasis:'items',...extra});
        if (['acceptOffer','packOffer','dispatchOffer','receiveOffer','counterOffer'].includes(action)) {
            await loadOffers('all',selectedOffer.bounty);
            selectedOffer=offers.find(o=>o.id===id);
            if (selectedOffer) stage='offer';
        } else await loadOffers(offerFolder,offerBounty);
        return true;
    }
    function offerDetail() {
        const preview=stage==='reviewOffer';
        const row=preview?{...draft,...quote,lines:quote.picks,sent:true}:selectedOffer;
        const locations=row.sent?new Map([...stock().lots,...stock().copies].map(s=>[s.id,s.bin||'No bin'])):null;
        const pending=row.state==='pending';
        return `<div class="stock-actions">${preview?btn('editOffer','← Edit offer'):btn('backOffers','← My offers')}
                <h3>${preview?'Review your offer':offerLabel(row)}</h3></div>
            <section class="stock-progress mk-match">
                ${preview && checkout()?standards(true):reputation(row.trust,true)}
                <small>${preview?'PRIVATE PREVIEW':row.sent?'SENT OFFER':'RECEIVED OFFER'}</small>
                <div class="stock-lead">${cover(row)}<div><h3>${heading(row.source)}</h3><p>${detail(row.source)}</p></div></div>
                <dl class="mk-facts"><div><dt>${row.details.priceBasis?'Items before shipping':'Previous delivered total'}</dt><dd>${money(row.cents)}</dd></div>
                    <div><dt>Budget</dt><dd>${money(row.details.cents)}</dd></div>
                    <div><dt>Included</dt><dd>${coverage(row)}</dd></div>
                    <div><dt>Delivery</dt><dd>${options.delivery[row.delivery]}</dd></div></dl>
                ${(preview||pending) && row.source.ref.kind!=='kit' && total(row.lines)<(row.source.ref.kind==='piece'?row.details.quantity:row.source.units)?
                    '<p class="mk-alert">Partial offer. Review the remaining items before accepting.</p>':''}
                ${row.cents>row.details.cents?'<p class="mk-alert">This total exceeds the requested budget.</p>':''}
                ${row.details.notes?`<p class="mk-notes">Request · ${esc(row.details.notes)}</p>`:''}
            </section>
            ${!preview && checkout() && !row.sent?safety.pick('offer',row.id):''}
            ${preview?'':negotiation(row)+fulfillment(row)}
            <section class="stock-progress mk-match"><h3>Offered items</h3>
                ${row.sent?'<p>Only you can see bin locations.</p>':''}
                ${row.lines.slice(0,pickLimit).map(line=>`<div class="stock-row">${line.key?itemLabel(line.key):heading(row.source)}
                    <span class="mk-cost">${label(line.condition)} × ${fmt(line.qty)}
                    ${locations?`<small>${esc(locations.get(line.item)||'No longer in collection')}</small>`:''}</span></div>`).join('')}
                ${row.lines.length>pickLimit?btn('moreOfferLines','Show more items'):''}
            </section>
            ${preview||pending?`<p>Acceptance holds these items for 24 hours or until the bounty closes on ${when(row.expires)}, whichever comes first. One offer at a time, including partial fills.</p>`:''}
            ${pending && row.held?'<p>Another offer currently holds this bounty.</p>':''}
            ${row.details.priceBasis!=='items'?'<p>Earlier terms. Close and repost the request to get a new quote for US shipping.</p>':
                row.sent && checkout()?panel.estimate('offer',row.cents):'<p>The buyer reviews shipping before checkout. No real payments.</p>'}
            <div class="stock-actions">${preview?btn('sendOffer','Send private offer','','stock-primary'):decision(row)+btn('refreshOffers','Refresh offers')}</div>`;
    }
    function clubBoard(){
        const matches=clubMatches(requests,clubFile);
        return `<div class="stock-actions">${btn('clearClub','← Bounty board')}<h3>Club spares · test only</h3></div>
        <p>Adult review only. These matches use the local spare file, not your personal collection. Each is a separate possibility. The same brick can appear in more than one match. Recheck quantities and condition before setting anything aside.</p>
        <p>No offers, transfers, cash or kit credits. Close this view to clear the file.</p>
        ${matches.map(({row,plan})=>`<details class="stock-progress"><summary>${heading(row.source)} · ${fmt(plan.found)} of ${fmt(plan.total)} pieces · ${fmt(plan.minimum)} minimum</summary>
        <p>Closes ${when(row.expires)} · test budget ${money(row.details.cents)}</p>
        ${plan.picks.map(p=>`<div class="stock-row">${itemLabel(p.key)}<b>× ${fmt(p.qty)}</b></div>`).join('')}
        </details>`).join('')||'<p>No eligible matches on the pages checked. Only open loose-part requests that accept used pieces qualify.</p>'}
        <div class="stock-actions">${hasMoreRequests?btn('nextRequests','Check more requests'):''}${btn('refreshClub','Refresh matches')}</div>`;
    }
    function requestBoard() {
        if(clubFile && owner() && pilot() && checkout()==='sandbox')return clubBoard();
        const free=available();
        const cards=requests.map(row=>({row,plan:row.mine||row.held?null:matchStock(free,row.source,row.details)}))
            .sort((a,b)=>Number(!!b.plan?.meets)-Number(!!a.plan?.meets) ||
                (b.plan?.found||0)/(b.plan?.total||1)-(a.plan?.found||0)/(a.plan?.total||1))
            .filter(({row,plan})=>requestFilter==='all'||(requestFilter==='mine'?row.mine:plan?.meets));
        return `<div class="stock-actions">${back()}<h3>Bounty board</h3>${btn('offers','My offers')}${btn('requests','Refresh')}</div>
            ${owner()&&pilot()&&checkout()==='sandbox'?`<details class="stock-progress"><summary>Compare club spares</summary>
            <p>Adult leaders only. Choose the surplus file from Brick Club to compare used parts privately against the loaded test requests. No inventory changes or file uploads.</p>
            <label>Club spare parts<input type="file" accept=".txt,text/plain" id="club-file"></label></details>`:''}
            ${tabs({all:'All requests',matches:'I can fill',mine:'My requests'},requestFilter,'requestFilter')}
            <p>Open a match to make a private offer. Reserved items, sale stock and pieces in sets are excluded from loose matches.</p>
            ${cards.map(({row,plan})=>`<button type="button" class="stock-row mk-card" data-act="mk-request" data-arg="${esc(row.id)}">
                ${cover(row)}<span class="mk-name"><small class="mk-wanted">${row.mine?'Your request':row.held?'Reserved':'Open · '+names[row.source.ref.kind]} · ${esc(options.delivery[row.details.delivery])}</small>
                <strong>${heading(row.source)}</strong><small>${detail(row.source)}</small>
                ${row.held?'<span class="mk-fit meets">Reserved</span>':row.pending?'<span class="mk-fit meets">'+(row.mine?fmt(row.pending)+' pending':'Offer sent')+'</span>':''}
                ${plan?`<span class="mk-fit ${plan.meets?'meets':''}">${fmt(plan.found)} of ${fmt(plan.total)} available · ${plan.meets?'Meets minimum':fmt(plan.minimum)+' needed'}</span>`:''}</span>
                <span class="mk-cost">${money(row.details.cents)}<small>Budget</small></span></button>`).join('') ||
                '<div class="stock-empty">'+(requestFilter==='all'?'No active bounties. Post a saved request to get started.':'No matching requests on these pages.')+'</div>'}
            ${hasMoreRequests?btn('nextRequests','Load more requests','','stock-more'):''}`;
    }
    function matchPanel() {
        if (kind()==='lot'||kind()==='bin'||(listing()&&(stage!=='detail'||draft.mine))||draft.mine) return '';
        const plan=matchStock(available(),draft.source,draft.details);
        if (!plan.total) return '';
        const kit=kind()==='kit', left=plan.total-plan.found;
        const title=kit ? (plan.found?'Matching set in your collection':'No matching complete set') :
            fmt(plan.found)+' of '+fmt(plan.total)+' in your bins';
        return `<section class="stock-progress mk-match"><small>PRIVATE MATCH</small><h3>${title}</h3>
            <progress value="${plan.found}" max="${plan.total}" aria-label="Inventory coverage"></progress>
            <p>${kit?'Checks version, completeness and condition.':(left?items(left)+' still needed.':'All requested pieces available.')+' '+(draft.details.minimum?'Minimum fill is '+items(plan.minimum)+'.':'')}
            Reserved and for-sale items are excluded.</p>
            ${stage==='request' && draft.details.priceBasis==='items' && plan.meets && !draft.pending && !draft.held?btn('makeOffer','Make an offer','','stock-primary'):''}
            ${plan.picks.length?`<details><summary>Where to find them · ${fmt(plan.picks.length)} picks</summary>
                ${plan.picks.slice(0,pickLimit).map(p=>`<div class="stock-row">${kit?heading(draft.source):itemLabel(p.key)}
                <span class="mk-cost">${esc(p.bin||'No bin')}<small>${label(p.condition)} × ${fmt(p.qty)}</small></span></div>`).join('')}
                ${plan.picks.length>pickLimit?btn('morePicks','Show more picks'):''}</details>`:''}
            ${plan.remaining.length?`<details><summary>Still needed · ${items(left)}</summary>
                ${plan.remaining.slice(0,pickLimit).map(p=>`<div class="stock-row">${itemLabel(p.key)}<span class="mk-cost">× ${fmt(p.qty)}<small>${label(p.condition)}</small></span></div>`).join('')}
                ${plan.remaining.length>pickLimit?btn('moreNeeds','Show more missing pieces'):''}</details>`:''}
            </section>`;
    }
    function dashboard() {
        const count = board.stock.length;
        const action = (name,title,hint) => `<button class="mk-action mk-${name}" type="button" data-act="mk-${name}">
            <svg aria-hidden="true" width="30" height="30" viewBox="0 0 24 24" stroke="currentColor" fill="none" stroke-width="1.8" stroke-linejoin="round">${icons[name]}</svg>
            <span><b>${title}</b><small>${hint}</small></span><span aria-hidden="true">→</span></button>`;
        const member=pilot() && owner();
        return `${member ? `<section class="stock-progress">
            <h3>Find sets and missing pieces</h3>
            <div class="stock-actions">${btn('browse','Shop member listings','','stock-primary')}${btn('requests','Bounty board')}</div>
            ${alertCount?btn('alerts','You can fill '+fmt(alertCount)+' recent '+(alertCount===1?'bounty':'bounties')+' →'):''}
            <p>US shipping only. Keep contact and payment details private. No real payments or postage.</p>
            </section>
            <details class="stock-progress"><summary>My offers and orders${checkout()&&panel.unread()?' · '+panel.unread()+' unread':''}</summary>
            <div class="stock-actions">${btn('offers','My offers')}${btn('folder','Track fulfillment','fulfillment')}</div>
            ${checkout()?panel.notice()+'<div class="stock-actions">'+btn('testOrders','Test orders')+btn('testSales','My test sales')+btn('testOpsHelp','Support')+btn('safety','Safety')+'</div>'+standards():''}
            </details>` :
            `<section class="stock-progress mk-guest">
                <h3>Find sets and missing pieces</h3>
                <p>${pilot()?'Sign in to browse listings, post a request or make an offer.':'Member listings are unavailable here.'}</p>
                ${pilot()?button('account','Sign in to shop','','stock-primary'):''}
            </section>`}
            <h3>${count?'My drafts · '+count:'Start a private draft'}</h3>
            <p>Saved on this device until you choose to post.</p>
            <div class="mk-options">${action('want','Create a bounty','Request a set or parts')}${action('sell','Sell bricks','List a set, parts or a bin')}</div>
            ${count ? tabs({all:'All',sell:'Listings',want:'Bounties'},tab,'tab')+'<div id="mk-cards"></div>' : ''}`;
    }
    function cards() {
        const rows = board.stock.filter(d=>tab==='all' || selling(d.source.ref.kind)===(tab==='sell'));
        return limited(rows, row => {
            const s = row.source, sell = selling(s.ref.kind);
            const status = !isCurrent(s.ref.kind==='gaps'?available():stock(),catalog(),s) ? 'Check inventory' :
                row.details.deadline && row.details.deadline<today() ? 'Past deadline' : '';
            const count = s.ref.kind==='gaps' ? total(requested(s,row.details.amounts)) : row.details.quantity;
            return `<button type="button" class="mk-card stock-row" data-act="mk-open" data-arg="${esc(row.id)}">
                ${cover(row)}<span class="mk-name"><small class="${sell?'mk-selling':'mk-wanted'}">${sell?'Listing':'Bounty'} · ${names[s.ref.kind]}</small>
                <strong>${heading(s)}</strong><small>${detail(s)}</small>
                ${status ? '<b class="mk-alert">'+status+'</b>' : ''}</span>
                <span class="mk-cost">${money(row.details.cents)}<small>${count ? '× '+fmt(count) : s.owned ? fmt(s.units-s.owned)+' missing' : 'Total'}</small></span></button>`;
        }, 'No drafts in this category.');
    }
    function limited(rows,row,empty) {
        return rows.length ? rows.slice(0,limit).map(row).join('')+
            (rows.length>limit ? btn('more','Show more · '+fmt(rows.length-limit)+' left','','stock-more') : '') :
            `<div class="stock-empty">${empty}</div>`;
    }
    function picker() {
        const sell = selling(mode);
        return `<div class="stock-actions">${back()}<h3>${sell?'Create listing':'Create bounty'}</h3></div>
            ${tabs(sell ? {copy:'My sets',lot:'Loose parts',bin:'Mixed bins'} : {gaps:'Missing pieces',kit:'Whole kit',piece:'Piece or figure'},mode,'mode')}
            ${mode==='gaps' ? '<p>Pick a counted set or combine shortages from several sets in your shopping list.</p>'+button('shopping','Shopping list →') : ''}
            ${mode==='copy' ? '<p>Choose a complete set or an incomplete copy with a finished count.</p>' : ''}
            ${mode==='bin' ? '<p>Include every loose lot in one named bin. Its name stays private.</p>' : ''}
            ${filter(({kit:'Set number or name',piece:'Try 3001 red or a figure name',lot:'Part, color or bin',bin:'Search bins'})[mode] || 'Search sets')}
            <div id="mk-results"></div>`;
    }
    function results() {
        const cat = catalog();
        const pick = (key,visual,title,caption) => `<button type="button" class="stock-row mk-card" data-act="mk-choose" data-arg="${esc(key)}">
            ${visual}<span class="mk-name"><strong>${esc(title)}</strong><small>${esc(caption)}</small></span><span aria-hidden="true">→</span></button>`;
        if (mode==='kit') return limited(findSets(search),([n,[name,year,versions]]) =>
            pick(versions[0].id,thumb(n),name,'#'+n+' · '+year+' · '+versions.length+' inventory version'+(versions.length===1?'':'s')),'No kits found.');
        const byKey = (key,id,info='') => {
            const x = cat.item(key);
            return pick(id,thumb(key),x.name,x.part+' · '+x.shade+(x.color?' #'+x.color:'')+info);
        };
        if (mode==='piece') return search.trim() ? limited(searchParts(search),k=>byKey(k,k),'No exact matches. Try a part number.') : '<p>Search by part number, description, color or minifigure.</p>';
        if (mode==='bin') {
            const bins = new Map();
            for (const l of stock().lots) {
                if (!l.bin.trim() || !match(l.bin,search)) continue;
                if (!bins.has(l.bin)) bins.set(l.bin,{...l,qty:0});
                bins.get(l.bin).qty+=l.qty;
            }
            return limited([...bins.values()],l=>pick(l.id,thumb(l.key),l.bin,items(l.qty)),'No matching named bins. '+button('loose','Loose parts'));
        }
        if (mode==='lot') return limited(stock().lots.filter(l=>{
            const x=cat.item(l.key);
            return match([x.name,x.part,x.shade,x.color,l.bin].join(' '),search);
        }),l=>byKey(l.key,l.id,' · '+label(l.condition)+' × '+fmt(l.qty)+' · '+(l.bin || 'No bin')+(l.sale?' · '+l.sale+' for sale':'')),
            'No matching loose parts. '+button('loose','Loose parts'));
        return limited(stock().copies.filter(c=>{
            const v=cat.manifest(c.inventory);
            return match([c.number,v.name,c.bin].join(' '),search) &&
                (mode==='copy'?listable(c,v):c.reviewed && !c.sale && countOwned(c)<v.units);
        }),c=>{
            const v=cat.manifest(c.inventory);
            return pick(c.id,thumb(c.number),v.name,`#${c.number} · v${v.version} · ${label(c.condition)} · ${fmt(v.units-countOwned(c))} missing · ${c.bin || 'Copy '+c.id.slice(0,4)}${c.sale?' · For sale':''}`);
        },'No matching copies. Finish counting a set or change your search. '+button('sets','My sets'));
    }
    function summary() {
        const s=draft.source;
        const figures = s.figures ? ` · ${s.included}/${s.figures} figures included` : '';
        return `<div class="stock-lead">${cover(draft)}<div><small class="${listing()?'mk-selling':'mk-wanted'}">${listing()?'Listing':'Bounty'} · ${names[kind()]}</small>
            <h3>${heading(s)}</h3><small>${detail(s)}</small>
            ${s.condition?'<p>'+label(s.condition)+'</p>':''}
            ${s.owned ? `<progress value="${s.owned}" max="${s.units}" aria-label="Set completeness"></progress><p>${Math.floor(100*s.owned/s.units)}% complete · ${fmt(s.owned)} counted · ${fmt(s.units-s.owned)} missing${figures}</p>` : ''}</div></div>`;
    }
    function lineTable(rows, title) {
        return rows.length ? `<details class="stock-progress mk-table"><summary>${title} · ${items(total(rows))}</summary><div id="mk-lines"></div></details>` : '';
    }
    function readLines() {
        const s=draft.source;
        const rows=kind()==='gaps'?demand(s,draft.details):s.lines;
        return limited(rows,l=>`<div class="stock-row">${itemLabel(l.key)}<span class="mk-cost">× ${fmt(l.qty)}
            ${l.condition ? '<small>'+label(l.condition)+'</small>':''}</span></div>`,'');
    }
    function choices() {
        const s=draft.source;
        return `<section class="stock-progress"><div class="stock-actions"><h3 id="mk-total" role="status"></h3></div>
            <p>${s.ref.parts?'Verify the quantities against your current Vault before posting. ':''}Zero skips a line. Totals and buttons include every line, even when filtered. Loose stock stays in your bins.</p>
            <div class="stock-actions">${btn('all','All missing · '+fmt(s.units))}
            ${s.short<s.units ? btn('short','Still needed · '+fmt(s.short)) : ''}${btn('none','Clear all')}</div>
            ${filter('Filter by part, figure or color')}<div id="mk-amounts" role="region" aria-label="Requested items" tabindex="0"></div></section>`;
    }
    function lines() {
        const rows=draft.source.lines.map((line,i)=>({...line,i})).filter(l=>{
            const x=catalog().item(l.key);
            return match([x.name,x.part,x.shade,x.color].join(' '),search);
        });
        return limited(rows,({key,condition,qty,short,i})=>{
            const x=catalog().item(key);
            return `<div class="stock-row">${itemLabel(key)}
                <span class="mk-amount"><small>${label(condition)}${qty>short?' · '+fmt(qty-short)+' in bins':''}</small>
                <label class="stock-counter"><input type="number" inputmode="numeric" required min="0" max="${qty}" data-amount="${i}"
                value="${amounts[i] ?? ''}" aria-label="Request ${esc(x.name)} ${esc(x.shade)} ${label(condition)}"> / ${fmt(qty)}</label></span></div>`;
        },'No matching items. Other selections are kept.');
    }
    function updateTotal() {
        const node=view.querySelector('#mk-total');
        if (!node) return;
        const qty=amounts.reduce((a,b)=>a+(b || 0),0);
        const n=amounts.filter(Boolean).length;
        const invalid=amounts.findIndex(q=>q===null);
        node.textContent=invalid<0 ? fmt(qty)+' requested · '+fmt(n)+(n===1?' line':' lines')
            : 'Check quantity for '+catalog().item(draft.source.lines[invalid].key).part;
    }
    function editor() {
        const s=draft.source, d=draft.details, type=kind();
        const select=(name,title) => `<label>${title}<select name="${name}">${Object.entries(options[name]).map(([k,v])=>
            `<option value="${k}" ${d[name]===k?'selected':''}>${v}</option>`).join('')}</select></label>`;
        const versions = type==='kit' ? catalog().manifest(s.inventory).versions : [];
        return `<div class="stock-actions">${back()}<h3>${listing()?'Listing details':'Bounty details'}</h3></div>
            ${summary()}
            <form id="market-form">
            ${versions.length>1 ? `<label>Inventory version<select data-kit-version>${versions.map(v=>
                `<option value="${v.id}" ${v.id===s.inventory?'selected':''}>v${v.version} · ${fmt(v.units)} items · ID ${v.id}</option>`).join('')}</select></label>` : ''}
            <div class="stock-fields"><label>${listing()?'Asking price':'Total budget'} (USD)
                <input name="price" type="number" min="0.01" max="9999999.99" step="0.01" inputmode="decimal" placeholder="0.00" required value="${d.cents ? (d.cents/100).toFixed(2):''}"></label>
                ${['lot','piece'].includes(type)?`<label>Quantity${type==='lot'?' · '+fmt(s.units)+' owned':''}<input type="number" name="quantity" min="1" max="${s.units || 1000000}" required inputmode="numeric" value="${d.quantity}"></label>`:''}
                ${type==='copy'?select('box','Original box')+select('manual','Instructions')+select('stickers','Stickers'):''}
                ${['kit','piece'].includes(type)?select('condition','Condition'):''}
                ${!listing()? `<label>Deadline (optional)<input type="date" name="deadline" min="${today()}" value="${esc(d.deadline || '')}"></label>`:''}
                ${type==='piece'||type==='gaps'?select('substitutes','Substitutions')+`<label>Minimum fill (%)<input type="number" name="minimum" min="1" max="100" required inputmode="numeric" value="${d.minimum || 100}"></label>`:''}
                <input type="hidden" name="delivery" value="ship"><input type="hidden" name="priceBasis" value="items">
                <p>US shipping only. Enter the price of the items. The seller quotes shipping separately.</p>
            </div>
            ${type==='kit'?'<p>Request one complete set, including all required figures.</p>':''}
            <label>Notes (optional)<textarea name="notes" maxlength="500" rows="2" placeholder="Condition details or special requests. Leave out contact details.">${esc(d.notes || '')}</textarea></label>
            ${listing()? `<div class="stock-actions"><label>${draft.photo?'Replace':'Add'} cover photo (optional)<input type="file" data-cover accept="image/jpeg,image/png,image/webp"></label>
                ${draft.photo?btn('remove-photo','Remove photo'):''}</div>`:''}
            <p>Drafts stay in this browser. Nothing is published or reserved.</p>
            <button class="stock-primary">Preview ${listing()?'listing':'bounty'} →</button>
            </form>`;
    }
    function preview(form) {
        const data=Object.fromEntries(new FormData(form));
        draft.details=terms(draft.source,data,amounts,today());
        stage='preview'; limit=40;
        render();
    }
    function review() {
        const s=draft.source, d=draft.details, saved=stage==='saved', bounty=stage==='request', live=stage==='detail'||bounty;
        const current=live || isCurrent(kind()==='gaps'?available():stock(),catalog(),s);
        const lines=kind()==='gaps'?demand(s,d):s.lines;
        const detailRow=(label,value)=>`<div><dt>${label}</dt><dd>${esc(value)}</dd></div>`;
        return `<div class="stock-actions">${bounty?btn('backBoard','← Bounty board'):live?btn('browse','← Listings'):back()}<h3>${bounty?'Member bounty':live?'Member listing':saved?'Saved draft':'Preview'}</h3></div>
            ${!current ? '<p class="mk-alert">Your inventory changed. This snapshot is out of date. Create a fresh draft from your collection.</p>' : ''}
            ${d.deadline && d.deadline<today()?'<p class="mk-alert">The deadline has passed. Edit the draft to change it.</p>':''}
            <div class="stock-progress">${summary()}
            <dl class="mk-facts">
                ${detailRow(listing()?'Asking price':'Budget',money(d.cents))}
                ${d.quantity?detailRow('Quantity',fmt(d.quantity)):''}
                ${kind()==='kit'?detailRow('Requested','One complete set'):''}
                ${kind()==='gaps'?detailRow('Requested',items(total(lines))):''}
                ${Object.entries({condition:'Condition',box:'Box',manual:'Instructions',stickers:'Stickers',delivery:'Delivery',substitutes:'Substitutions'})
                    .map(([k,name])=>d[k]?detailRow(name,options[k][d[k]]):'').join('')}
                ${!d.priceBasis?'<div><dt>Previous terms</dt><dd>New quote required</dd></div>':''}
                ${d.minimum?detailRow('Minimum fill',d.minimum+'%'):''}
                ${d.deadline?detailRow('Deadline',d.deadline):''}
            </dl>${d.notes?`<p class="mk-notes">${esc(d.notes)}</p>`:''}</div>
            ${lines ? lineTable(lines,({gaps:'Requested pieces',copy:'Missing from this copy',bin:'Included lots'})[kind()]) : ''}
            ${live && checkout() && !draft.mine?safety.pick(bounty?'bounty':'listing',draft.id):''}
            ${current?matchPanel():''}
            ${bounty?bountyControls() : live ? controls() : `<p>Private to this browser. Saving doesn’t change your inventory.</p>
            <div class="stock-actions">${current ? btn('edit','Edit details') : ''}
            ${saved ? btn('delete','Delete draft','','stock-danger') : current ? btn('save','Save draft','','stock-primary') : ''}</div>${saved && current ? publishControls() : ''}`}`;
    }
    function populate() {
        const target=view.querySelector('#mk-results,#mk-cards,#mk-lines,#mk-amounts');
        if (!target || (target.id==='mk-lines' && !target.closest('details').open)) return;
        if (target.id==='mk-cards') clear();
        target.innerHTML=({'mk-results':results,'mk-cards':cards,'mk-lines':readLines,'mk-amounts':lines})[target.id]();
        showPhotos(target);
        updateTotal();
    }
    function render() {
        clear();
        say();
        view.setAttribute?.('data-stage',stage);
        view.innerHTML=({safety:safety.render,orders:panel.list,checkout:panel.detail,home:dashboard,pick:picker,edit:editor,preview:review,saved:review,browse:listings,detail:review,board:requestBoard,request:review,offers:inbox,offer:offerDetail,counter:counterForm,makeOffer:offerForm,reviewOffer:offerDetail})[stage]();
        const spareInput=view.querySelector('#club-file');
        if(spareInput)spareInput.onchange=()=>guarded(async()=>{
            const file=spareInput.files[0];
            if(!file)return;
            spareInput.value='';
            if(file.size>3500000)throw Error('Choose a club file under 3.5 MB.');
            const text=await file.text();
            if(!spareInput.isConnected || !owner() || !pilot() || checkout()!=='sandbox')return;
            clubFile=readSurplus(text,catalog());
            render();
        });
        const form = view.querySelector('#market-form');
        if (form) {
            if (kind()==='gaps') form.insertAdjacentHTML('afterbegin',choices());
            else if (draft.source.lines) form.insertAdjacentHTML('afterbegin',lineTable(draft.source.lines,kind()==='copy'?'Missing from this copy':'Included lots'));
            form.oninput = e => {
                if (e.target.hasAttribute('data-market-search') || e.target.hasAttribute('data-cover')) return;
                dirty=true;
                if (e.target.hasAttribute('data-amount')) {
                    amounts[Number(e.target.dataset.amount)]=e.target.validity.valid ? e.target.valueAsNumber : null;
                    updateTotal();
                }
            };
            const version=form.querySelector('[data-kit-version]');
            if (version) version.onchange=()=>{
                draft.source=snapshot(stock(),catalog(),{kind:'kit',id:version.value});
                view.querySelector('.stock-lead').outerHTML=summary();
                showPhotos(view.querySelector('.stock-lead'));
                dirty=true;
            };
            const photo=form.querySelector('[data-cover]');
            if (photo) photo.onchange=()=>guarded(async()=>{
                if (!photo.files[0]) return;
                try { changePhoto(await coverPhoto(photo.files[0])); }
                finally { photo.value=''; }
            });
        }
        const input=view.querySelector('[data-market-search]');
        if (input) input.oninput=()=>{
            search=input.value; limit=40; populate();
            const rows=view.querySelector('#mk-amounts');
            if (rows) rows.scrollTop=0;
        };
        const table=view.querySelector('.mk-table');
        if (table) table.ontoggle=()=>{ if (table.open && table.isConnected) populate(); };
        showPhotos(view);
        populate();
        view.scrollTop=0;
    }
    function changePhoto(blob) {
        draft.photo=blob;
        dirty=true;
        clear();
        view.querySelector('.stock-lead').outerHTML=summary();
        showPhotos(view.querySelector('.stock-lead'));
        const input=view.querySelector('[data-cover]');
        input.parentNode.firstChild.textContent=(blob?'Replace':'Add')+' cover photo (optional)';
        view.querySelector('[data-act="mk-remove-photo"]')?.remove();
        if (blob) input.parentNode.insertAdjacentHTML('afterend',btn('remove-photo','Remove photo'));
        say(blob?'Cover photo ready. Save the draft to keep it.':'Photo removed from this draft.');
    }
    async function act(action,key) {
        if (checkout() && action.startsWith('safety')) {
            const next=await safety.act(action,key,stage);
            if (next) { stage=next; render(); }
            return;
        }
        if (checkout() && (action.startsWith('test') || action==='openTest' || action==='zoomQR')) {
            const next=await panel.act(action,key);
            if (next) { stage=next; render(); }
            return;
        }
        if (!['morePicks','moreNeeds','moreOfferLines'].includes(action)) pickLimit=30;
        switch (action) {
            case 'home': if (!discard()) return; home(); break;
            case 'allLots': shopping=null; break;
            case 'listBounty': start({kind:'gaps',parts:shopping}); break;
            case 'alerts': requestFilter='matches'; await loadRequests(); break;
            case 'browse': await browse(); break;
            case 'next': await browse(true); break;
            case 'detail': draft=feed.find(row=>row.id===key); stage='detail'; limit=40; break;
            case 'publish': await publish(); break;
            case 'offers': await loadOffers(); break;
            case 'folder': await loadOffers(key); break;
            case 'bountyOffers': await loadOffers('all',key); break;
            case 'refreshOffers': await loadOffers(offerFolder,offerBounty); break;
            case 'nextOffers': await loadOffers(offerFolder,offerBounty,true); break;
            case 'offer': selectedOffer=offers.find(o=>o.id===key); stage='offer'; break;
            case 'backOffers': stage='offers'; break;
            case 'backRequest': stage='request'; quote=null; break;
            case 'makeOffer': quote=null; stage='makeOffer'; break;
            case 'editOffer': stage='makeOffer'; break;
            case 'reviewOffer': prepareOffer(key); break;
            case 'moreOfferLines': {
                const pos=view.scrollTop;
                pickLimit+=60; render(); view.scrollTop=pos; return;
            }
            case 'sendOffer':
                if (!confirm('Confirm you are an adult and send these items and terms to the requester? Your bins stay private.')) return;
                await trade(action,{...quote,confirm:true});
                await loadOffers('sent'); break;
            case 'counter': stage='counter'; break;
            case 'counterOffer':
            case 'packOffer':
            case 'dispatchOffer':
            case 'receiveOffer':
            case 'acceptOffer':
            case 'declineOffer':
            case 'withdrawOffer':
            case 'releaseOffer':
                if (!await updateOffer(action,key)) return;
                break;
            case 'clearClub': clubFile=null; break;
            case 'refreshClub': await loadRequests(); break;
            case 'requests': clubFile=null; requestFilter='all'; await loadRequests(); break;
            case 'nextRequests': await loadRequests(true); break;
            case 'backBoard': stage='board'; break;
            case 'requestFilter': requestFilter=key; break;
            case 'request': draft=requests.find(row=>row.id===key); stage='request'; limit=40; break;
            case 'morePicks':
            case 'moreNeeds': {
                const index=action==='morePicks'?0:1;
                const pos=view.scrollTop;
                pickLimit+=60; render();
                const sections=view.querySelectorAll('.mk-match details');
                const section=sections[index]||sections[0];
                if(section) section.open=true;
                view.scrollTop=pos;
                return;
            }
            case 'postRequest':
                if (!confirm('Confirm you are an adult and post these requested items, budget and notes to pilot members?')) return;
                publication ??= crypto.randomUUID();
                await trade('postRequest',{id:publication,ref:draft.source.ref,revision:revision(),details:details(),confirm:true});
                publication=null; requestFilter='mine'; await loadRequests(); break;
            case 'closeRequest':
                if (!confirm('Close this bounty and remove all of its offers? Saved drafts stay on your device.')) return;
                await trade('closeRequest',{id:draft.id}); await loadRequests(); break;
            case 'withdraw':
            case 'release':
            case 'reserve': {
                if (action==='withdraw' && !confirm('Withdraw this offer? The inventory stays marked for sale.')) return;
                if (action==='reserve' && !confirm('Confirm you are an adult and hold this offer for '+minutes()+' minutes? No payment is taken.')) return;
                const result=await trade(action,{id:draft.id,until:draft.until_time});
                if (action==='reserve') {
                    draft={...draft,reserved:1,until_time:result.hold_until};
                } else await browse();
                break;
            }
            case 'tab': tab=key; limit=40; break;
            case 'sell':
            case 'want':
            case 'mode':
                mode=action==='mode'?key:action==='sell'?'copy':stock().copies.length?'gaps':'kit';
                stage='pick'; limit=40; search=''; break;
            case 'choose':
                start(mode==='gaps'?{kind:mode,ids:[key]}:mode==='piece'?{kind:mode,key}:{kind:mode,id:key});
                break;
            case 'more': limit+=80; populate(); return;
            case 'all':
            case 'none':
            case 'short':
                amounts=draft.source.lines.map(l=>action==='all'?l.qty:action==='short'?l.short:0);
                dirty=true; populate(); return;
            case 'remove-photo': changePhoto(null); return;
            case 'open':
                publication=null;
                draft=structuredClone(board.stock.find(d=>d.id===key));
                stage='saved'; limit=40; break;
            case 'edit': edit(); break;
            case 'delete':
                if (!confirm('Delete this draft from this device? Your inventory and any published listing stay unchanged.')) return;
                return persist(board.stock.filter(d=>d.id!==draft.id),'Draft deleted.');
            case 'save':
                if (!isCurrent(kind()==='gaps'?available():stock(),catalog(),draft.source)) throw new Error('Inventory changed. Reopen your collection.');
                return persist([draft,...board.stock.filter(d=>d.id!==draft.id)],'Draft saved on this device.');
        }
        render();
        if (action==='publish' && stage==='browse') say('Listing published. Open it here to manage or withdraw it.');
        if (['publish','postRequest','sendOffer','reserve'].includes(action)) globalThis.studForge?.track?.('offer_or_order_started',{kind:action});
        if (action==='receiveOffer') globalThis.studForge?.track?.('order_completed');
        if (action==='release') say('Hold released.');
        if (action==='postRequest') say('Posted to the bounty board.');
        if (action==='closeRequest') say('Bounty closed.');
        if (action==='sendOffer') say('Private offer sent. Stock stays available until acceptance.');
        if (action==='acceptOffer') say('Offer accepted. Items reserved.');
        if (action==='counterOffer') say('Counteroffer sent.');
        if (action==='packOffer') say('Ready for handoff. Stock reserved for seven days.');
        if (action==='dispatchOffer') say('Handoff recorded. Your collection has been updated.');
        if (action==='receiveOffer') say('Receipt confirmed.');
        if (action==='releaseOffer') say('Reservation released.');
        if (action==='declineOffer') say('Offer declined.');
        if (action==='withdrawOffer') say('Offer withdrawn.');
        if (action==='withdraw') say('Listing withdrawn. Your inventory is still marked for sale.');
    }
    /** Open one post by id. Posts load newest first, so an older one may take a few pages. */
    async function find(action,id) {
        const rows=()=>action==='detail'?feed:requests, last=()=>action==='detail'?more:hasMoreRequests;
        for (let page=0;page<6 && !rows().some(r=>r.id===id) && last();page++) await (action==='detail'?browse(true):loadRequests(true));
        if (!rows().some(r=>r.id===id)) { render(); return false; }
        await act(action,id);
        return true;
    }
    return {open,shop,render,act,find,discard,clear:()=>{clubFile=null;clear();safety.reset();},preview};
}
