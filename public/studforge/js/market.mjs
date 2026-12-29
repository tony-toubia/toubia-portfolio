import { countOwned, listable, snapshot, isCurrent, selling, options, requested, terms } from './market-core.mjs?v=1';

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
    searchParts,findSets,stock,catalog,device,revision}) {
    let board, stage, mode, draft, dirty, amounts, search, limit, tab;
    const urls = [];
    const btn = (act,text,key='',cls='') => button('mk-'+act,text,key,cls);
    const tabs = (choices,active,act) => `<div class="mk-tabs">${Object.entries(choices).map(([k,title]) =>
        `<button type="button" data-act="mk-${act}" data-arg="${k}" aria-pressed="${active===k}">${title}</button>`).join('')}</div>`;
    const filter = (placeholder) => `<input type="search" data-market-search placeholder="${placeholder}" aria-label="${placeholder}" value="${esc(search)}" autocomplete="off">`;
    const back = () => btn('home','← My drafts');
    const kind = () => draft.source.ref.kind;
    const listing = () => selling(kind());
    const heading = source => esc(source.ref.kind==='gaps' && source.sets.length===1 ? 'Parts for '+source.title : source.title);
    const detail = s => {
        if (s.inventory) return `#${esc(s.cover)} · v${esc(s.version)} · ${items(s.units)}`;
        if (s.ref.kind==='bin') return items(s.units)+' · '+s.lines.length+(s.lines.length===1?' lot':' lots');
        if (s.ref.kind==='gaps') return fmt(s.units)+' missing · '+fmt(s.units-s.short)+' in bins';
        const item = catalog().item(s.cover);
        return esc(item.part)+' · '+esc(item.shade)+(item.color ? ' #'+esc(item.color) : '');
    };
    function cover(row) {
        if (!row.photo) return thumb(row.source.cover);
        const url = URL.createObjectURL(row.photo);
        urls.push(url);
        return `<span class="stock-photo mk-photo"><img src="${url}" alt="Listing photo"></span>`;
    }
    function clear() {
        for (const url of urls.splice(0)) URL.revokeObjectURL(url);
    }
    function discard() { return !dirty || confirm('Discard your unsaved draft changes?'); }
    function start(ref) {
        const source = snapshot(stock(),catalog(),ref);
        const saved = ref.kind==='lot' ? stock().lots.find(l=>l.id===ref.id).sale : 0;
        draft = {id:crypto.randomUUID(),source,details:{quantity:saved || 1},photo:null};
        if (ref.kind==='gaps') draft.details.amounts = source.lines.map(l=>l.qty);
        edit();
    }
    function edit() {
        stage='edit';
        amounts = draft.details.amounts?.slice();
        search=''; limit=40;
    }
    function home() {
        stage='home'; dirty=false; draft=null; amounts=null; tab='all'; search=''; limit=40;
    }
    async function open(ref) {
        board = await device().readDrafts();
        home();
        if (ref) start(ref);
    }
    async function persist(rows,message) {
        board = await device().writeDrafts(board.revision,rows,revision());
        home();
        render();
        say(message);
    }
    function dashboard() {
        const count = board.stock.length;
        const action = (name,title,hint) => `<button class="mk-action mk-${name}" type="button" data-act="mk-${name}">
            <svg aria-hidden="true" width="30" height="30" viewBox="0 0 24 24" stroke="currentColor" fill="none" stroke-width="1.8" stroke-linejoin="round">${icons[name]}</svg>
            <span><b>${title}</b><small>${hint}</small></span><span aria-hidden="true">→</span></button>`;
        return `<div class="mk-intro"><strong>Private drafts</strong> Saved in this browser. Nothing is posted, reserved or deducted.</div>
            <div class="mk-options">${action('sell','Create listing','Sell a set, loose pieces or a bin')}${action('want','Create bounty','Find a kit, part or missing pieces')}</div>
            <div class="stock-actions"><h3>My drafts · ${count}</h3>${count ? tabs({all:'All',sell:'Listings',want:'Bounties'},tab,'tab') : ''}</div>
            ${count ? '<div id="mk-cards"></div>' :
                `<div class="stock-empty"><h3>Start with your collection</h3><p>Turn a finished count into a listing or choose missing pieces for a bounty. You can also look up a whole kit or part without owning it.</p>
                ${button('sets','My sets')} ${button('loose','Loose parts')}</div>`}`;
    }
    function cards() {
        const rows = board.stock.filter(d=>tab==='all' || selling(d.source.ref.kind)===(tab==='sell'));
        return limited(rows, row => {
            const s = row.source, sell = selling(s.ref.kind);
            const status = !isCurrent(stock(),catalog(),s) ? 'Check inventory' :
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
            ${s.owned ? `<p>${fmt(s.owned)} counted · ${fmt(s.units-s.owned)} missing${figures}</p>` : ''}</div></div>`;
    }
    function lineTable(rows, title) {
        return rows.length ? `<details class="stock-progress mk-table"><summary>${title} · ${items(total(rows))}</summary><div id="mk-lines"></div></details>` : '';
    }
    function readLines() {
        const s=draft.source;
        const rows=kind()==='gaps'?requested(s,draft.details.amounts):s.lines;
        return limited(rows,l=>`<div class="stock-row">${itemLabel(l.key)}<span class="mk-cost">× ${fmt(l.qty)}
            ${l.condition ? '<small>'+label(l.condition)+'</small>':''}</span></div>`,'');
    }
    function choices() {
        const s=draft.source;
        return `<section class="stock-progress"><div class="stock-actions"><h3 id="mk-total" role="status"></h3></div>
            <p>Zero skips a line. Totals and buttons include every line, even when filtered. Loose stock stays in your bins.</p>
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
                ${select('delivery','Delivery')}
                <label>Area (optional)<input name="area" maxlength="60" placeholder="City or region only" value="${esc(d.area || '')}"></label>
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
        const s=draft.source, d=draft.details, saved=stage==='saved';
        const current=isCurrent(stock(),catalog(),s);
        const lines=kind()==='gaps'?requested(s,d.amounts):s.lines;
        const detailRow=(label,value)=>`<div><dt>${label}</dt><dd>${esc(value)}</dd></div>`;
        return `<div class="stock-actions">${back()}<h3>${saved?'Saved draft':'Preview'}</h3></div>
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
                ${d.area?detailRow('Area',d.area):''}
                ${d.minimum?detailRow('Minimum fill',d.minimum+'%'):''}
                ${d.deadline?detailRow('Deadline',d.deadline):''}
            </dl>${d.notes?`<p class="mk-notes">${esc(d.notes)}</p>`:''}</div>
            ${lines ? lineTable(lines,({gaps:'Requested pieces',copy:'Missing from this copy',bin:'Included lots'})[kind()]) : ''}
            <p>Private to this browser. Saving doesn’t change your inventory.</p>
            <div class="stock-actions">${current ? btn('edit','Edit details') : ''}
            ${saved ? btn('delete','Delete draft','','stock-danger') : current ? btn('save','Save draft','','stock-primary') : ''}</div>`;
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
        view.innerHTML=({home:dashboard,pick:picker,edit:editor,preview:review,saved:review})[stage]();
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
        switch (action) {
            case 'home': if (!discard()) return; home(); break;
            case 'tab': tab=key; limit=40; break;
            case 'sell':
            case 'want':
            case 'mode':
                mode=action==='mode'?key:action==='sell'?'copy':'gaps';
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
                draft=structuredClone(board.stock.find(d=>d.id===key));
                stage='saved'; limit=40; break;
            case 'edit': edit(); break;
            case 'delete':
                if (!confirm('Delete this draft from this device? Your collection stays unchanged.')) return;
                return persist(board.stock.filter(d=>d.id!==draft.id),'Draft deleted.');
            case 'save':
                if (!isCurrent(stock(),catalog(),draft.source)) throw new Error('Inventory changed. Reopen your collection.');
                return persist([draft,...board.stock.filter(d=>d.id!==draft.id)],'Draft saved on this device.');
        }
        render();
    }
    return {open,render,act,discard,clear,preview};
}
