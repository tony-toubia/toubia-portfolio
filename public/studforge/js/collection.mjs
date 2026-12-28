import { addCopy, addLot, addLots, checkCollection, countItem, copyNeeds, discover, exportCSV, importCSV,
    inventoryCatalog, loosePool, needs, physicalSet, release, reviewCount, shortageCSV, transfer } from './collection-core.mjs';
import { accounts, conflict, deviceStorage, openCollection } from './collection-store.mjs';

const escape = value => String(value).replace(/[&<>"']/g, c => ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'}[c]));
const fmt = n => n.toLocaleString('en-US');
const total = rows => rows.reduce((s, row) => s + row.qty, 0);
const match = (value, query) => query.toLowerCase().trim().split(/\s+/).every(word => value.toLowerCase().includes(word));
const button = (act, text, arg = '', cls = '') => `<button type="button" class="${cls}" data-act="${act}" data-arg="${escape(arg)}">${text}</button>`;
const field = (label, name, value, max = 1000000, min = 0) =>
    `<label>${label}<input type="number" inputmode="numeric" required name="${name}" min="${min}" max="${max}" step="1" value="${value}"></label>`;
const binFields = (row = {}) => `<label>Location<input name="bin" maxlength="80" value="${escape(row.bin || '')}" placeholder="Shelf or bin"></label>
    <label>Condition<select name="condition"><option value="used">Used</option><option value="new" ${row.condition === 'new' ? 'selected' : ''}>New</option></select></label>`;
const meter = (have, units) => `<progress value="${have}" max="${units}" aria-label="${have} of ${units} counted"></progress>`;

async function dataset(name) {
    const res = await fetch('data/collection/' + name + '.json.gz?v=20261228');
    if (!res.ok) throw new Error('Catalog unavailable. Check your connection and try again.');
    const blob = await res.blob();
    // Some hosts set Content-Encoding and the browser already unpacks the file.
    const magic = new Uint8Array(await blob.slice(0,2).arrayBuffer());
    return magic[0] === 31 && magic[1] === 139
        ? new Response(blob.stream().pipeThrough(new DecompressionStream('gzip'))).json()
        : JSON.parse(await blob.text());
}
function download(filename, data) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([data], {type:filename.endsWith('.csv') ? 'text/csv;charset=utf-8' : 'application/json'}));
    a.download = filename;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}

function init() {
    const sf = window.studForge;
    const launcher = document.getElementById('btn-collection');
    const modal = document.createElement('dialog');
    modal.id = 'collection';
    modal.setAttribute('aria-labelledby', 'stock-title');
    modal.innerHTML = `<header><div><small id="stock-source"></small><h2 id="stock-title">My collection</h2></div>
        <div class="stock-actions"><button type="button" id="stock-login" data-act="account" hidden>Sign in</button>
        <button type="button" data-act="close" aria-label="Close collection" class="stock-close">×</button></div></header>
        <nav aria-label="Collection"></nav><div id="stock-msg" role="status"></div>
        <div id="stock-view"></div><footer>Inventory from <a href="https://rebrickable.com/downloads/" target="_blank" rel="noopener">Rebrickable ↗</a>
        <span id="stock-date"></span> · Counts are self-reported. Sale flags stay private.</footer>`;
    document.body.append(modal);
    const view = modal.querySelector('#stock-view'), nav = modal.querySelector('nav'), msg = modal.querySelector('#stock-msg');
    const panel = sf.registerPanel({id:'collection', title:'PHYSICAL COLLECTION', group:'parts', order:10});
    const tabs = { sets:'My sets', loose:'Loose parts', builds:'What can I build?', backup:'Import & export' };
    const api = accounts(), login = modal.querySelector('#stock-login');
    let db, catalog, loader, device, cloud, email, busy = false, pending, owned = new Set();
    const previews = new Map();
    let page, query, limit, filter, selected, results, previous, itemIndex;
    const stock = () => db.stock;
    const current = () => db?.stock.copies.find(c => c.id === selected);
    const info = number => catalog.index.sets[number];
    const vOf = copy => catalog.manifest(copy.inventory);
    const thumb = number => previews.has(number)
        ? `<img loading="lazy" src="thumbnails/${escape(previews.get(number))}.png?v=20261013b" alt="">`
        : `<span class="stock-number">#${escape(number.split('-')[0])}</span>`;
    const headline = (v, text = '') => `<div class="stock-lead">${thumb(v.number)}<div><small>#${v.number} · ${v.year} · Inventory v${v.version}</small>
        <h3>${escape(v.name)}</h3>${text}</div></div>`;
    function itemLabel(key) {
        const {name, part, shade, hex, color} = catalog.item(key);
        return `<span class="stock-item">${hex ? `<i style="background:${/^#[\da-f]{6}$/i.test(hex) ? hex : 'transparent'}"></i>` : '<i class="stock-figure">♟</i>'}
            <span><strong>${escape(name)}</strong><small>${escape(part)} · ${escape(shade)}${color ? ' #' + escape(color) : ''}</small></span></span>`;
    }
    function say(text = '', error = false) {
        msg.textContent = text;
        msg.classList.toggle('stock-error', error);
    }
    function refresh() {
        const numbers = new Set(stock().copies.map(c => c.number));
        const changed = numbers.size !== owned.size || [...numbers].some(k => !owned.has(k));
        owned = numbers;
        if (changed) sf.emit('library:change');
        results = null;
        paintPanel();
    }
    function paintPanel() {
        const id = sf.model?.reference?.setId;
        panel.body.innerHTML = `<p class="sfref-hint">${id ? 'Count the physical set separately from this 3D model. Inventories can differ.' : 'Track exact parts by number and color. Rough price estimates stay separate.'}</p>
            <button type="button" class="action-btn secondary">${!id ? 'MY COLLECTION' : owned.has(physicalSet(id)) ? 'CHECK MY SET' : 'ADD TO COLLECTION'}</button>`;
        panel.body.querySelector('button').onclick = () => open(id);
    }

    async function reconnect(session) {
        login.hidden = !session.configured;
        login.textContent = session.owner ? 'Account' : 'Sign in';
        cloud = session.owner ? {storage:api.storage(session.owner),email:session.email} : null;
        pending = email = null;
        db = undefined;
        db = await openCollection(cloud?.storage || device, catalog);
        refresh();
    }
    async function open(id) {
        if (modal.open || busy) return;
        modal.showModal();
        view.innerHTML = '<p class="stock-empty">Opening your collection…</p>';
        nav.innerHTML = '';
        say();
        try {
            login.hidden = true;
            modal.querySelector('#stock-source').textContent = '';
            if (!loader) loader = Promise.all([dataset('catalog'), dataset('manifests'), window.FORGE.omr.list().catch(() => [])]).then(([index, data, models]) => {
                catalog = inventoryCatalog(index, data);
                for (const model of models) {
                    const number = physicalSet(model.id);
                    if (!previews.has(number) || model.id === number) previews.set(number, model.id);
                }
                modal.querySelector('#stock-date').textContent = ' · ' + index.date;
            }).catch(err => { loader = null; throw err; });
            const [session] = await Promise.all([api.status().catch(() => ({error:'Cloud unavailable. Showing device inventory only.'})), loader]);
            await reconnect(session);
            const number = physicalSet(id);
            const copies = stock().copies.filter(c => c.number === number);
            if (copies.length === 1) go('check', copies[0].id);
            else if (copies.length) go('sets', '', number);
            else if (number && info(number)) go('add', info(number)[2][0].id);
            else go('sets');
            if (session.error) say(session.error,true);
        } catch (e) {
            recovery(e);
        }
    }
    function recovery(error) {
        login.hidden = true;
        nav.innerHTML = '';
        say(error.message, true);
        view.innerHTML = `<div class="stock-empty">Your records haven’t been changed. Close and try again.
            ${button('recover','Download saved data')} ${cloud ? button('logout','Sign out') : ''}</div>`;
    }
    function go(next, key = '', search = '') {
        previous = page;
        page = next;
        selected = key;
        query = search;
        limit = 60;
        filter = 'all';
        say();
        paint();
        view.scrollTop = 0;
    }
    const searchBox = placeholder => `<input type="search" id="stock-search" value="${escape(query)}" placeholder="${placeholder}" aria-label="${placeholder}" autocomplete="off">`;
    function toolbar(placeholder, filters = {}) {
        return `<div class="stock-toolbar">${searchBox(placeholder)}${Object.keys(filters).length ?
            `<select aria-label="Filter inventory" id="stock-filter">${Object.entries(filters).map(([k,label]) => `<option value="${k}" ${filter === k ? 'selected' : ''}>${label}</option>`).join('')}</select>` : ''}</div><div id="stock-list"></div>`;
    }
    function list(items, render, empty, grid = false) {
        if (!items.length) return `<div class="stock-empty">${empty}</div>`;
        return `<div class="${grid ? 'stock-grid' : 'stock-rows'}">${items.slice(0,limit).map(render).join('')}</div>` +
            (items.length > limit ? button('more',`Show more · ${fmt(items.length - limit)} left`,'','stock-more') : '');
    }
    function sets() {
        return `<div class="stock-actions"><h3>${fmt(stock().copies.length)} set ${stock().copies.length===1?'copy':'copies'}</h3>${button('find','+ Add set','','stock-primary')}</div>`
          + (stock().copies.length ? toolbar('Search sets', {all:'All sets', open:'Counting', gaps:'Missing items', dup:'Duplicates', sale:'For sale'}) :
            `<div class="stock-empty"><h3>Which set do you own?</h3><p>Search ${fmt(Object.keys(catalog.index.sets).length)} sets. Count from zero or record a full copy.</p>
            ${searchBox('Try 21318 or Tree House')}</div><div id="stock-list"></div>`);
    }
    function searchSets() {
        const needle = query.trim().replace(/^#/, '');
        const hits = Object.entries(catalog.index.sets).filter(([n, [name]]) => needle ? match(n + ' ' + name, needle) : previews.has(n));
        const rank = n => n === needle || n === needle + '-1' ? 0 : n.startsWith(needle) && needle ? 1 : previews.has(n) ? 2 : 3;
        hits.sort(([a],[b]) => rank(a) - rank(b));
        return list(hits, ([n,[name,year,versions]]) => `<button class="stock-tile" data-act="add" data-arg="${versions[0].id}">
            ${thumb(n)}<small>#${n} · ${year}</small><strong>${escape(name)}</strong><span>${fmt(versions[0].units)} items${versions.length > 1 ? ' · ' + versions.length + ' versions' : ''}</span></button>`,
            'No reconciled inventory found. Try another set number or record your loose pieces.', true);
    }
    function copyList() {
        const copies = new Map();
        for (const c of stock().copies) copies.set(c.number, (copies.get(c.number) || 0) + 1);
        const cards = stock().copies.map(c => ({c, v:vOf(c), count:Object.values(c.have).reduce((a,b)=>a+b,0)}))
            .filter(({c,v,count}) => match(c.number + ' ' + v.name + ' ' + c.bin,query) &&
                (filter === 'all' || (filter === 'dup' && copies.get(c.number) > 1) || (filter === 'sale' && c.sale) ||
                    (count < v.units && filter === (c.reviewed ? 'gaps' : 'open'))));
        return list(cards, ({c,v,count}) => `<button class="stock-tile" data-act="check" data-arg="${c.id}">${thumb(c.number)}
            <small>#${c.number} · v${v.version}${c.sale ? ' · For sale' : ''}</small><strong>${escape(v.name)}</strong>
            <span>${escape(c.bin) || c.condition}${copies.get(c.number)>1 ? ' · Copy ' + c.id.slice(0,4) : ''}</span>
            ${meter(count,v.units)}<span>${count<v.units ? fmt(v.units-count) + (c.reviewed ? ' missing' : ' left to count') : 'All items counted'}</span></button>`,
            'No matching sets.', true);
    }
    function detail(v) {
        const gaps = needs(v, {}, loosePool(stock()));
        const already = stock().copies.filter(c => c.number === v.number).length;
        return `<div class="stock-actions">${button('back','← Back')}${previews.has(v.number) ? button('show','View 3D model',v.number) : ''}</div>
            ${headline(v, `<p>${fmt(v.units)} items · ${fmt(v.spares)} optional spares excluded</p>`)}
            <p>Each complete minifigure counts as one item. Color and printed variants must match exactly.</p>
            ${v.versions.length > 1 ? `<label>Choose your inventory version<select id="stock-version">${v.versions.map(a => `<option value="${a.id}" ${v.id===a.id?'selected':''}>Version ${a.version} · ${fmt(a.units)} items · ${a.spares} spares · ID ${a.id}</option>`).join('')}</select></label>` : ''}
            ${gaps.available ? `<div class="stock-progress"><h3>${fmt(gaps.available)} available loose · ${fmt(gaps.short)} still needed</h3>
            <p>Move these items out of your loose stock into a new used copy. Anything left can be counted later.</p>
            ${button('assemble',gaps.short ? 'Start with loose pieces' : 'Build from loose pieces','','stock-primary')}</div>` : ''}
            <form id="stock-add"><h3>Record a separate physical copy</h3><div class="stock-fields">${binFields()}</div>
            ${already ? `<p>You have ${already} of this set. This creates a separate physical copy.</p>` : ''}
            <div class="stock-actions"><button class="stock-primary" value="count">Start counting</button><button value="full">I own all ${fmt(v.units)} items</button></div></form>
            <h3>Required items</h3>
            ${toolbar('Search items', {all:'All items',short:'Still needed',covered:'Available loose'})}`;
    }
    function checklist(copy) {
        const v = vOf(copy), gap = copyNeeds(stock(),catalog,copy);
        const done = v.units - gap.uncounted;
        return `<div class="stock-actions">${button('sets','← My sets')}${previews.has(v.number) ? button('show','View 3D model',v.number) : ''}</div>
            ${headline(v, `<p>${escape(copy.bin || 'No location')} · ${copy.condition}${copy.sale ? ' · For sale' : ''}</p>`)}
            <div class="stock-progress"><h3>${fmt(done)} / ${fmt(v.units)} counted</h3>${meter(done,v.units)}
            <p>${!gap.uncounted ? 'Complete' : copy.reviewed ? fmt(gap.uncounted)+' missing · '+fmt(gap.available)+' available loose · '+fmt(gap.short)+' still needed'
                : fmt(gap.uncounted)+' left to count · '+fmt(gap.available)+' available loose'}</p></div>
            <div class="stock-actions">${gap.available && !copy.sale ? button('move', 'Move from loose (' + fmt(gap.available) + ')','','stock-primary') : ''}
            ${gap.uncounted && !copy.sale ? button('review',copy.reviewed ? 'Reopen count' : 'Finish count') : ''}
            ${gap.uncounted && copy.reviewed ? button('missing','Missing CSV') : ''}${copy.reviewed && gap.short && gap.available ? button('short','Still needed CSV') : ''}
            ${button('editCopy','Manage copy')}</div>
            <p>${copy.sale ? 'Unmark this copy in Manage copy before changing counts.' : 'Count pieces in this set only. Figures count as one. Optional spares are excluded.'}</p>
            ${toolbar('Search items',{all:'All items',gaps:copy.reviewed?'Missing':'Left to count',covered:'Available loose',...(copy.reviewed?{short:'Still needed'}:{}),figures:'Minifigures'})}`;
    }
    function matchesKey(key, value = '') {
        const x = catalog.item(key);
        return match([x.part,x.name,x.shade,x.color,value].join(' '), query);
    }
    function countLines(copy) {
        const v = copy ? vOf(copy) : catalog.manifest(selected);
        const gap = copy ? copyNeeds(stock(),catalog,copy) : needs(v, {}, loosePool(stock()));
        const rows = Object.entries(v.requirements).filter(([k]) => matchesKey(k) &&
            (filter === 'all' || (filter === 'figures' ? k.startsWith('f:') : (filter === 'gaps' ? gap.missing : filter === 'short' ? gap.stillNeed : gap.covered)[k])));
        return list(rows, ([k,q]) => {
            const have = copy?.have[k] || 0;
            return `<div class="stock-row">${itemLabel(k)}<div class="stock-end">
            ${gap.covered[k] ? (copy && !copy.sale ? button('move','Use '+gap.covered[k]+' loose',k,'stock-use') : `<small>${gap.covered[k]} loose</small>`) : ''}
                ${copy?.sale ? `<span>${have} / ${q}</span>` : copy ? `<label class="stock-counter"><input type="number" inputmode="numeric" min="0" max="${q}" value="${have}" required data-count="${k}" aria-label="Count ${escape(catalog.item(k).name)} ${escape(catalog.item(k).shade)}"> / ${q}</label>
                    <button type="button" data-act="toggle" data-arg="${k}" aria-label="${have===q?'Clear':'Count all'} ${escape(k)}" aria-pressed="${have===q}">${have===q?'✓':'All'}</button>`
                    : `<span>× ${q} · ${gap.stillNeed[k] || 0} needed</span>`}
                </div></div>`;
        }, 'No items match this filter.');
    }

    function loose() {
        const lots = stock().lots;
        return `<div class="stock-actions"><h3>${fmt(total(lots))} loose · ${fmt(lots.reduce((s,l) => s + l.sale,0))} for sale</h3>
            ${button('pick','+ Add parts','','stock-primary')}</div>
            ${lots.length ? toolbar('Search parts',{all:'All stock',dup:'Duplicates',sale:'For sale',free:'Free to build'}) :
            `<div class="stock-empty"><h3>Start a parts bin</h3><p>Look up a part number or import a list of loose pieces. Keep assembled sets separate.</p>${button('backup','Import CSV')}</div>`}`;
    }
    function looseList() {
        const sums = new Map();
        for (const {key,qty} of stock().lots) sums.set(key,(sums.get(key)||0)+qty);
        const rows = stock().lots.filter(l => matchesKey(l.key, l.bin) && (filter === 'all' || (filter === 'dup' && sums.get(l.key)>1)
            || (filter === 'sale' && l.sale) || (filter === 'free' && l.qty>l.sale)));
        return list(rows, l => `<button class="stock-row" data-act="editLot" data-arg="${l.id}">${itemLabel(l.key)}
            <span class="stock-meta"><strong>× ${fmt(l.qty)}${l.sale ? ' · ' + fmt(l.sale) + ' for sale' : ''}</strong><small>${escape(l.bin || 'No bin')} · ${l.condition}</small></span></button>`,
            'No matching loose parts.');
    }
    function pick() {
        if (!query.trim()) return '<div class="stock-empty">Try “3001 red”, “plate 1 x 2” or a figure name.</div>';
        const first = [], other = [];
        const terms = query.trim().toLowerCase().split(/\s+/);
        itemIndex ||= catalog.index.keys.map(k => {
            const x = catalog.item(k);
            return [x.part,x.name,x.shade,x.color].join(' ').toLowerCase();
        });
        for (let i = 0; i < itemIndex.length; i++) {
            const text = itemIndex[i];
            if (!terms.every(term => text.includes(term))) continue;
            (text.startsWith(terms[0] + ' ') ? first : other).push(catalog.index.keys[i]);
        }
        return list(first.concat(other), k => `<button class="stock-row" data-act="newLot" data-arg="${k}">${itemLabel(k)}<span>+ Add</span></button>`,
            'No exact catalog option found. Try a different Rebrickable ID or color.');
    }
    function editLot() {
        const l = page === 'editLot' ? stock().lots.find(row => row.id === selected) : null;
        return `${button('loose','← Loose parts')}<form id="stock-lot">${itemLabel(l?.key || selected)}
            <div class="stock-fields">${field('Quantity','qty',l?.qty || 1,1000000,1)}${field('For sale','sale',l?.sale || 0)}${binFields(l || {})}</div>
            <p>For sale is part of the quantity above. It stays out of build suggestions. Nothing is listed publicly.</p>
            <div class="stock-actions"><button class="stock-primary">${l ? 'Save changes' : 'Add to loose parts'}</button>${l ? button('removeLot','Remove lot','','stock-danger') : ''}</div></form>`;
    }
    function editCopy(copy) {
        return `${button('check','← Checklist',copy.id)}${headline(vOf(copy))}
            <form id="stock-copy"><div class="stock-fields">${binFields(copy)}</div>
            ${(copy.reviewed || !copyNeeds(stock(),catalog,copy).uncounted) && Object.keys(copy.have).length ?
                `<label class="stock-flag"><input type="checkbox" name="sale" ${copy.sale?'checked':''}> Mark this copy for sale privately</label>` :
                '<p>Finish counting a nonempty copy before marking it for sale.</p>'}
            <button class="stock-primary">Save changes</button></form>
            <div class="stock-actions">${button('add','Add another copy',copy.inventory)}
            ${!copy.sale ? button('release','Part out into loose stock') : ''}
            ${button('removeCopy','Remove copy','','stock-danger')}</div>`;
    }
    function buildList() {
        results ||= discover(stock(),catalog);
        const hits = results.filter(({v,score}) => match(v.number+' '+v.name,query) &&
            (filter === 'all' || (filter === 'full' && score===1) || (filter === '3d' && previews.has(v.number))));
        return list(hits, ({v,have}) => `<button class="stock-tile" data-act="add" data-arg="${v.id}">
            ${thumb(v.number)}<small>#${v.number} · v${v.version}${previews.has(v.number)?' · 3D':''}</small>
            <strong>${escape(v.name)}</strong>${meter(have,v.units)}
            <span>${have===v.units?'Ready to build':fmt(have)+' / '+fmt(v.units)+' · '+fmt(v.units-have)+' short'}</span></button>`,
            'No matches yet. Add exact loose parts or change the filter.',true);
    }
    function account() {
        if (cloud) return `<h3>Cloud collection</h3><small>${escape(cloud.email)}</small>
            <p>Changes save to this account. Signing out switches back to the separate collection on this device.</p>
            ${db.revision === 0 ? '<p>Your account is empty. You can copy this device’s sets and parts once. The original stays here.</p>' +
                button('copyDevice','Copy device collection','','stock-primary') : ''}
            <div class="stock-actions">${button('backup','Import & export')}${button('logout','Sign out')}</div>`;
        return `<h3>Save your collection across devices</h3>
            <p>Sign in or create a free account by email. Your device collection stays here until you choose to copy it.</p>
            <form id="stock-account">${email ? `<small>Enter the code sent to ${escape(email)}</small>
                <label>Email code<input required autocomplete="one-time-code" inputmode="numeric" pattern="[0-9]{6,10}" name="code"></label>` :
                '<label>Email address<input required type="email" name="email" autocomplete="email" maxlength="254"></label>'}
            <div class="stock-actions"><button class="stock-primary">${email ? 'Verify code' : 'Send code'}</button>
            ${email ? button('resetEmail','Use another email') : ''}</div></form>`;
    }
    async function switchAccount(session) {
        try {
            await reconnect(session);
            go(cloud && !db.revision ? 'account' : 'sets');
        } catch (err) { recovery(err); }
    }
    function backup() {
        return `<h3>Keep a copy</h3><p>Back up all sets, locations, counts and sale flags. The loose CSV includes only unassigned stock.</p>
            <div class="stock-actions">${button('export','Download backup','','stock-primary') }${button('csv','Export loose CSV')}</div>
            <h3>Import inventory</h3>
            <p>Use a StudForge JSON backup to restore a collection, or add loose stock from a CSV with Rebrickable identifiers. Preview before saving.</p>
            <code>Part,Color,Quantity<br>3001,4,10</code>
            <p>Include only physical stock. Wanted lists, LDraw exports and loose estimates use different identifiers.</p>
            <label>Choose a .csv or .json file<input type="file" id="stock-file" accept=".csv,.json"></label><div id="stock-preview"></div>`;
    }
    async function preview(file) {
        pending = null;
        const area = view.querySelector('#stock-preview');
        area.innerHTML = '';
        if (!file) return;
        if (file.size > 4 * 1024 * 1024) throw new Error('Choose a file under 4 MB.');
        const text = await file.text();
        if (!area.isConnected || view.querySelector('#stock-file')?.files[0] !== file) return;
        const restore = /\.json$/i.test(file.name);
        let next;
        if (restore) next = checkCollection(JSON.parse(text), catalog);
        else {
            const rows = importCSV(text,catalog);
            next = structuredClone(stock());
            addLots(next,rows);
            checkCollection(next,catalog);
        }
        pending = next;
        area.innerHTML = `<h3>${restore ? 'Replace this collection?' : 'Add ' + fmt(total(next.lots) - total(stock().lots)) + ' loose items?'}</h3>
            <p>After import · ${next.copies.length} sets · ${fmt(total(next.lots))} loose items. ${restore ? 'Download a backup before replacing.' : 'Repeated imports add quantities again.'}</p>
            ${button('commit', restore?'Replace collection':'Add loose items','','stock-primary')}`;
    }
    function paintList() {
        const container = view.querySelector('#stock-list');
        if (!container) return;
        const render = { sets:stock().copies.length ? copyList : searchSets, find:searchSets, loose:looseList, pick,
            add:() => countLines(), check:() => countLines(current()), builds:buildList };
        container.innerHTML = render[page]();
    }
    function paint() {
        modal.querySelector('#stock-source').textContent = db.label;
        const active = {check:'sets', add:'sets', editCopy:'sets', find:'sets', editLot:'loose', newLot:'loose', pick:'loose'}[page] || page;
        nav.innerHTML = Object.entries(tabs).map(([k,label]) => button(k,label,'',active===k?'active':'')).join('');
        const screens = { sets, loose, backup, account, editCopy:() => editCopy(current()), editLot, newLot:editLot,
            find:() => button('sets','← My sets') + '<h3>Add a set</h3>' + toolbar('Set number or name'),
            pick:() => button('loose','← Loose parts') + '<h3>Find a part or figure</h3>' + toolbar('Rebrickable ID, part name or color'),
            add:() => detail(catalog.manifest(selected)), check:() => checklist(current()),
            builds:() => '<h3>Build from your bins</h3><p>Each match uses the same free loose stock independently. Sets and items for sale stay untouched.</p>'
                + toolbar('Find a set',{all:'Closest matches',full:'Ready to build','3d':'With 3D models'}),
        };
        view.innerHTML = screens[page]();
        paintList();
        if (page === 'pick' || page === 'find') view.querySelector('#stock-search').focus();
    }
    async function save(change, next, key) {
        say('Saving…');
        try { await db.edit(change); }
        catch (error) {
            if (page === 'check') paintList();
            throw error;
        }
        refresh();
        if (next) go(next, typeof key === 'function' ? key() : key);
        else {
            const scroll = view.scrollTop;
            paint();
            view.scrollTop = scroll;
        }
        say('Saved · ' + db.label);
    }
    async function guarded(fn) {
        if (busy) return;
        busy = true;
        say();
        try { await fn(); }
        catch (err) { say(err.message, true); }
        finally { busy = false; }
    }
    function setCount(key, qty) {
        if (filter === 'short') filter = 'gaps';
        return save(draft => countItem(draft,catalog,selected,key,qty));
    }
    async function act(action, key) {
        const copy = current();
        switch (action) {
            case 'close': modal.close(); break;
            case 'resetEmail': email = null; paint(); break;
            case 'logout': await switchAccount(await api.signOut()); break;
            case 'copyDevice': {
                if (!cloud || db.revision) throw conflict();
                const source = (await device.read()).stock;
                checkCollection(source, catalog);
                if (!source.copies.length && !source.lots.length) throw new Error('There are no records on this device.');
                if (confirm(`Copy ${source.copies.length} sets and ${fmt(total(source.lots))} loose items into your empty account?`)) {
                    await save(d => Object.assign(d,source),'sets');
                }
                break;
            }
            case 'more': limit += 100; paintList(); break;
            case 'show': modal.close(); await sf.reference.load(previews.get(key)); break;
            case 'back': go(['find','builds','editCopy'].includes(previous) ? previous : 'sets', previous === 'editCopy' ? lastCopy : ''); break;
            case 'assemble': {
                const version = catalog.manifest(selected);
                let id;
                await save(d => {
                    id = addCopy(d,version).id;
                    transfer(d,catalog,id);
                },'check',() => id);
                break;
            }
            case 'move': await save(d => transfer(d,catalog,selected,key)); break;
            case 'review':
                if (copy.reviewed || confirm('Mark all remaining uncounted items as missing? You can reopen the count at any time.')) {
                    filter = 'all';
                    await save(d => reviewCount(d,selected,!copy.reviewed));
                }
                break;
            case 'toggle': {
                const q = vOf(copy).requirements[key];
                await setCount(key, copy.have[key] === q ? 0 : q);
                break;
            }
            case 'removeCopy':
                if (confirm('Remove this copy and its counts? No loose pieces will be added.')) await save(d => { d.copies = d.copies.filter(c => c.id !== selected); }, 'sets');
                break;
            case 'release':
                if (confirm('Remove this set and transfer its counted items to loose stock?')) await save(d => release(d,selected),'loose');
                break;
            case 'removeLot':
                if (confirm('Remove all stock in this lot?')) await save(d => { d.lots = d.lots.filter(l => l.id !== selected); },'loose');
                break;
            case 'missing':
            case 'short': {
                download(copy.number + '-' + action + '.csv', shortageCSV(stock(),catalog,copy,action === 'short'));
                break;
            }
            case 'csv': download('studforge-loose.csv',exportCSV(stock().lots)); break;
            case 'export': download('studforge-collection.json',JSON.stringify(stock())); break;
            case 'recover': download('studforge-recovery.json',JSON.stringify((await (cloud?.storage || device).read()).stock)); break;
            case 'commit':
                if (pending && confirm('Apply this import to your collection?')) {
                    await save(d => Object.assign(d,pending),'sets');
                    pending = null;
                }
                break;
            default:
                if (action === 'add' && page === 'editCopy') lastCopy = selected;
                go(action,action === 'editCopy' ? selected : key);
        }
    }
    let lastCopy;
    modal.addEventListener('keydown', e => {
        e.stopPropagation();
        if (e.key === 'Enter' && e.target.dataset.count) e.target.blur();
    });
    modal.addEventListener('click', e => {
        const target = e.target.closest('[data-act]');
        if (target) guarded(() => act(target.dataset.act,target.dataset.arg));
    });
    modal.addEventListener('close', () => { pending = email = null; });
    view.addEventListener('input', e => {
        if (e.target.id === 'stock-search') { query = e.target.value; limit = 60; paintList(); }
    });
    view.addEventListener('change', e => {
        const t = e.target;
        if (t.id === 'stock-version') { selected = t.value; paint(); }
        if (t.id === 'stock-filter') { filter = t.value; limit = 60; paintList(); }
        if (t.id === 'stock-file') guarded(() => preview(t.files[0]));
        if (t.dataset.count) {
            if (!t.checkValidity()) { say('Enter a whole count from 0 to ' + t.max + '.',true); paintList(); }
            else guarded(() => setCount(t.dataset.count, t.valueAsNumber));
        }
    });
    view.addEventListener('submit', e => {
        e.preventDefault();
        const form = e.target;
        const f = Object.fromEntries(new FormData(form));
        const bin = f.bin?.trim(), condition = f.condition;
        guarded(async () => {
            if (form.id === 'stock-account') {
                const address = email || f.email.trim();
                const result = await api.signIn(address,f.code);
                if (result.sent) { email = address; paint(); }
                else if (result.owner) await switchAccount({...result,email:address});
                else throw new Error('Could not sign in. Please try again.');
            }
            if (form.id === 'stock-add') {
                let id;
                await save(d => { id = addCopy(d, catalog.manifest(selected), e.submitter?.value === 'full', bin, condition).id; },'check',() => id);
            }
            if (form.id === 'stock-copy') await save(d => {
                Object.assign(d.copies.find(c => c.id===selected), { bin, condition, sale:f.sale==='on' });
            }, 'check',selected);
            if (form.id === 'stock-lot') await save(d => {
                const row = { qty:Number(f.qty), sale:Number(f.sale), bin, condition };
                if (page === 'editLot') Object.assign(d.lots.find(l => l.id===selected),row);
                else addLot(d, { ...row, key:selected });
            },'loose');
        });
    });
    sf.collection = { open, owns:id => owned.has(physicalSet(id)) };
    launcher.onclick = () => open();
    sf.on('model', paintPanel);
    paintPanel();
    // Restore the library badges without downloading the catalog on initial load.
    device = deviceStorage();
    api.status().then(session => session.owner ? api.storage(session.owner).read() : device.read())
    .then(({stock:s}) => {
        if (!db && Array.isArray(s?.copies)) {
            owned = new Set(s.copies.map(c => c.number));
            if (owned.size) sf.emit('library:change');
        }
    }).catch(() => { /* Show a storage error if the collector opens the dialog. */ });
}
if (window.studForge) init();
else document.addEventListener('studforge:ready', init, {once:true});
