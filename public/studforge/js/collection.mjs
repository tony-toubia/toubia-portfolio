import {readBoard,coverNeeds,fillBounties,gapLine} from './public-board.mjs?v=1';
import { matchBuild, vaultPalette } from './vault-match.mjs';
import { membership } from './test-members.mjs?v=1';
import { addCopy, addLot, addLots, checkCollection, countItem, copyNeeds, discover, exportCSV, importCSV,
    inventoryCatalog, loosePool, needs, physicalSet, release, reviewCount, shortageCSV, transfer,
    addPartial, compareVersions, fillSelected, moveBin, returnToBin, shoppingCSV, shoppingList } from './collection-core.mjs?v=3';
import { accounts, conflict, deviceStorage, openCollection } from './collection-store.mjs?v=8';
import { marketplace } from './market.mjs?v=20';
import { forPlanning } from './bounty-match.mjs?v=3';
import { listable } from './market-core.mjs?v=6';
import { imageLookup, inventoryColors } from './collection-images.mjs?v=1';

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
function preference(key, value) {
    try {
        if (value !== undefined) localStorage.setItem('studforge.collection.' + key, value);
        return localStorage.getItem('studforge.collection.' + key);
    } catch { return null; } // Storage may be disabled. Preferences are optional.
}

async function dataset(name) {
    if (name.startsWith('pieces/') && window.StudForgeAssets)
        return window.StudForgeAssets.piece(name.slice(7),()=>localDataset(name));
    return localDataset(name);
}
async function localDataset(name) {
    const version = name === 'pieces' ? '20261228-2' : '20261228';
    const res = await fetch('data/collection/' + name + '.json.gz?v=' + version);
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
        <nav aria-label="Collection"></nav><div id="stock-status"><div id="stock-msg" role="status"></div>
        <button type="button" hidden data-act="undo" id="stock-undo">↶ Undo</button></div>
        <div id="stock-view"></div><footer><span><a href="models/ATTRIBUTION.md" target="_blank" rel="noopener">LDraw credits</a> · <a href="data/collection/credits.md" target="_blank" rel="noopener">Piece credits</a> · Inventory & photos via <a href="https://rebrickable.com/downloads/" target="_blank" rel="noopener">Rebrickable ↗</a>
        <span id="stock-date"></span></span>
        <label title="Allow photos from Rebrickable. Studio renders work with this off."><input id="stock-photos" type="checkbox"> Catalog photos</label></footer>
        <dialog id="stock-inspect" aria-labelledby="stock-photo-name"></dialog>`;
    document.body.append(modal);
    // /studforge/vault shows the Vault as a page of its own, not a window over the kits.
    const wholePage = new URLSearchParams(location.search).get('page')==='vault';
    modal.classList.toggle('whole-page',wholePage);
    if (wholePage) modal.querySelector('[data-act=close]').setAttribute('aria-label','Close Vault and see kits');
    const view = modal.querySelector('#stock-view'), nav = modal.querySelector('nav'), msg = modal.querySelector('#stock-msg');
    const panel = sf.registerPanel({id:'collection', title:'Your bricks', group:'parts', order:10});
    const compactTabs = {overview:'Vault', sets:'Sets', loose:'Parts', market:'Market', builds:'Builds', backup:'Files'};
    const tabs = { overview:'Vault', sets:'My sets', loose:'Loose parts', market:'Marketplace', builds:'What can I build?', backup:'Import & export' };
    const api = accounts(), login = modal.querySelector('#stock-login');
    const membershipPanel=membership({api,view,button,escape});
    let testMember=false, canScan=false, scanner, lastPhoto;
    const photoHistory=new Map();
    const undo = modal.querySelector('#stock-undo');
    const inspect = modal.querySelector('#stock-inspect'), photos = modal.querySelector('#stock-photos');
    photos.checked = preference('photos') !== 'off';
    let layout = preference('layout') === 'list' ? 'list' : 'grid';
    let color = '', lookup, loadingPhotos, inspectKeys, inspectAt, inspectionRows, inspectionChanged;
    const broken = new Set();
    let db, catalog, loader, device, cloud, provider, inviteOnly, email, busy = false, pending, owned = new Set();
    const previews = new Map();
    let page, query, limit, filter, selected, results, previous, itemIndex;
    let partial, otherVersion, returnKey, chosen, plan, pickLimit;
    const stock = () => db.stock;
    const available = (data=stock()) => forPlanning(data,db.reserved);
    const held = id => db.reserved.reduce((n,r)=>n+(r.item===id && r.until_time*1000>Date.now()?r.qty:0),0);
    const current = () => db?.stock.copies.find(c => c.id === selected);
    const info = number => catalog.index.sets[number];
    const vOf = copy => catalog.manifest(copy.inventory);
    const openShortages = () => stock().copies.filter(c => c.reviewed && !c.sale && copyTotal(c) < vOf(c).units);
    const copyTotal = c => Object.values(c.have).reduce((a,b)=>a+b,0);
    const copyName = c => `${escape(vOf(c).name)} · #${c.number} · ${c.bin ? escape(c.bin) + ' · ' : ''}Copy ${c.id.slice(0,4)}`;
    const headline = (v, text = '') => `<div class="stock-lead">${photo(v.number,true)}<div><small>#${v.number} · ${v.year} · Inventory v${v.version}</small>
        <h3>${escape(v.name)}</h3>${text}</div></div>`;
    const thumb = key => photo(key,false);
    const market = marketplace({view, escape, button, fmt, thumb, itemLabel, match, showPhotos, say, guarded,
        searchParts, findSets, stock, catalog:()=>catalog, device:()=>device, revision:()=>db.revision,
        owner:()=>cloud?.owner, pilot:()=>provider==='passkey',checkout:()=>cloud?.checkout,
        available, trade:async(action,fields)=>{
            const result=await api.market(cloud.owner,action,fields);
            if (action==='dispatchOffer') {
                // The server already deducted this handoff. Reset undo and all
                // derived views to the new collection revision before proceeding.
                db=await openCollection(cloud.storage,catalog);
                refresh();
            }
            if (result.reserved) {
                db.reserved=result.reserved;
                results=null;
                paintPanel();
                sf.buy?.refresh();
            }
            return result;
        }});
    function photo(key, zoom = true) {
        const name = key.includes(':') ? catalog.item(key).part : '#' + key;
        const attr = `class="stock-photo" data-image="${escape(key)}"`;
        return zoom ? `<button type="button" ${attr} data-act="inspect" data-arg="${escape(key)}" aria-label="Inspect ${escape(name)}"></button>`
            : `<span ${attr} aria-hidden="true"></span>`;
    }
    // Local studio images work independently of the third-party photo preference.
    const renders = new WeakMap();
    function photoContent(node) {
        const key = node.dataset.image, large = inspect.contains(node);
        if (key.startsWith('p:') && sf.pieceImages && !renders.has(node)) {
            renders.set(node, null);
            node.textContent = '…';
            const show = preview => {
                if (!node.isConnected) return;
                renders.set(node, preview || false);
                photoContent(node);
            };
            const item = catalog.item(key);
            if (large) {
                node.removeAttribute('aria-hidden');
                sf.pieceImages.inspect(node, {item}).then(ok => {
                    if (!node.isConnected) return;
                    if (ok) show(node.firstElementChild);
                    else sf.pieceImages.collectionImage(node, item, true, show);
                });
            } else sf.pieceImages.collectionImage(node, item, false, show);
            return;
        }
        if (renders.get(node) === null) return;
        const render = renders.get(node);
        const interactive = render instanceof HTMLElement;
        if (large) {
            const toggle = inspect.querySelector('[data-step="photo"]');
            const image = photos.checked && lookup?.(key);
            toggle.hidden = !(render && [image?.src,image?.thumb].some(url => url && !broken.has(url)));
            if (toggle.hidden) delete node.dataset.catalog;
            toggle.textContent = node.dataset.catalog ? (interactive ? 'Show 3D view' : 'Show studio render') : 'Show catalog photo';
        }
        if (render && !node.dataset.catalog) {
            if (large) inspect.querySelector('#stock-caution').textContent = sf.pieceImages.previewNote(catalog.item(key));
            if (interactive) {
                node.removeAttribute('title');
                if (node.firstElementChild !== render) {
                    node.replaceChildren(render);
                    sf.pieceImages.inspector.invalidate();
                }
                return;
            }
            node.title = large ? 'Studio render' : 'Inspect in 3D';
            const img = document.createElement('img');
            img.className = 'stock-render';
            img.alt = '';
            img.src = render;
            node.replaceChildren(img);
            return;
        }
        catalogPhoto(node);
    }
    function catalogPhoto(node) {
        const key = node.dataset.image, large = inspect.contains(node);
        const image = photos.checked && lookup?.(key);
        const path = previews.has(key) ? `thumbnails/${previews.get(key)}.png?v=20261228` : null;
        const local = path && !broken.has(path) ? window.StudForgeAssets?.thumbnail(path) || path : null;
        const src = (large ? [image?.src,image?.thumb,local] : [image?.thumb,image?.src,local]).find(url => url && !broken.has(url));
        node.classList.toggle('stock-local', !!src && src === local);
        const warn = src && image?.caution;
        if (large) inspect.querySelector('#stock-caution').textContent = warn || '';
        node.title = warn || (src && node.matches('button') ? 'Enlarge image' : '');
        if (node.matches('button')) {
            const label = key.includes(':') ? catalog.item(key).part : '#' + key;
            node.setAttribute('aria-label', 'Inspect ' + label + (warn ? '. ' + warn : ''));
        }
        if (src) {
            node.innerHTML = `<img alt="" ${large?'':'loading="lazy"'} decoding="async" referrerpolicy="no-referrer" src="${escape(src)}">
                ${warn && !large ? `<b>${warn.includes('different color')?'Check color':'Check ID'}</b>` : ''}`;
        } else if (!large && key.startsWith('p:') && sf.pieceImages?.shapeOnly(catalog.item(key))) {
            node.textContent = '3D shape';
            node.title = sf.pieceImages.previewNote(catalog.item(key));
        } else {
            node.textContent = key.includes(':') ? (photos.checked ? (loadingPhotos && !lookup ? '…' : 'No photo') : 'Photos off') : '#' + key.split('-')[0];
        }
    }
    function showPhotos(root = modal) {
        sf.pieceImages?.prune();
        for (const node of root.querySelectorAll('[data-image]')) photoContent(node);
    }
    function loadPhotos() {
        if (!photos.checked || lookup || loadingPhotos) return;
        loadingPhotos = dataset('images').then(data => {
            lookup = imageLookup(catalog.index,data);
        }).catch(() => { /* The checklist works independently of the image file. */ })
            .finally(() => { loadingPhotos = null; showPhotos(); });
    }
    modal.addEventListener('error', e => {
        const img = e.target;
        if (img.matches?.('[data-image] > img')) {
            if (img.classList.contains('stock-render')) renders.set(img.parentElement, false);
            else broken.add(img.getAttribute('src'));
            photoContent(img.parentElement);
        }
    },true);
    photos.addEventListener('change', () => {
        preference('photos',photos.checked?'on':'off');
        broken.clear();
        loadPhotos();
        showPhotos();
    });
    function itemText(key) {
        const {name, part, shade, hex, color} = catalog.item(key);
        const swatch = hex ? `<i style="background:${/^#[\da-f]{6}$/i.test(hex) ? hex : 'transparent'}"></i>` : '';
        return `<span class="stock-caption"><strong>${escape(name)}</strong><small>${escape(part)}</small>
            <span class="stock-shade">${swatch}${escape(shade)}${color ? ' #' + escape(color) : ''}</span></span>`;
    }
    function itemLabel(key) {
        return `<span class="stock-item">${photo(key)}${itemText(key)}</span>`;
    }
    // Keep a snapshot of the filtered order. Completing a line can remove it
    // from the underlying list, and the next line may be beyond "Show more".
    function openInspection(key, fromList) {
        inspectionChanged = false;
        inspectKeys = fromList && inspectionRows?.includes(key) ? inspectionRows.slice() : [key];
        inspectAt = inspectKeys.indexOf(key);
        renderInspection();
        inspect.showModal();
    }
    function renderInspection() {
        sf.pieceImages?.closeInspection();
        const key = inspectKeys[inspectAt], item = key.includes(':');
        const copy = current(), v = copy ? vOf(copy) : ['add','partial'].includes(page) ? catalog.manifest(selected) : null;
        const required = item && v?.requirements[key];
        const missing = page === 'partial';
        const editable = required && (missing || (page === 'check' && !copy.sale && !held(copy.id) && filter !== 'return'));
        const qty = missing ? partial.missing[key] || 0 : copy?.have[key] || 0;
        const more = inspectAt + 1 < inspectKeys.length;
        inspect.innerHTML = `<div class="stock-actions">
            <h3 id="stock-photo-name">${item ? 'Inspect item' : 'Inspect set'}${inspectKeys.length > 1 ? ` · ${inspectAt + 1} / ${inspectKeys.length}` : ''}</h3>
            <button type="button" class="stock-close" data-step="close" aria-label="Close image">×</button></div>
            ${thumb(key)}
            <button type="button" data-step="photo" hidden>Show catalog photo</button>
            ${item ? itemText(key) : `<h3>${escape(info(key)[0])}</h3><small>#${escape(key)} · ${info(key)[1]}</small>`}
            <p id="stock-caution"></p>
            ${editable ? `<div class="stock-adjust"><span>${missing ? 'Missing' : 'Counted'}</span>
                <button type="button" data-step="less" aria-label="Decrease quantity">−</button>
                <input aria-label="${missing ? 'Missing' : 'Counted'} quantity" type="number" inputmode="numeric" min="0" max="${required}" required value="${qty}"> / ${required}
                <button type="button" data-step="more" aria-label="Increase quantity">+</button>
                <button type="button" data-step="all">All</button></div>` :
                required ? `<p>${copy ? qty + ' counted · ' : ''}${required} required</p>` : ''}
            <p role="alert"></p>
            <div class="stock-actions">
                ${inspectAt ? '<button type="button" data-step="prev">← Prev</button>' : ''}
                ${more ? `<button type="button" data-step="next">${editable?'Skip':'Next'} →</button>` : ''}
                ${editable ? `<button type="button" class="stock-primary" data-step="commit">${missing ? 'Apply' : 'Save'}${more ? ' & next →' : ' & close'}</button>` : ''}
            </div>`;
        showPhotos(inspect);
        inspect.scrollTop = 0;
        if (inspect.open) inspect.querySelector('.stock-close').focus({preventScroll:true});
    }
    function discardInspection() {
        const t = inspect.querySelector('input');
        return !busy && (!t || t.value === t.defaultValue || confirm('Discard this quantity change?'));
    }
    inspect.addEventListener('cancel', e => {
        if (!discardInspection()) e.preventDefault();
        e.stopPropagation();
    });
    inspect.addEventListener('close', () => {
        sf.pieceImages?.closeInspection();
        inspect.replaceChildren();
        const key = inspectKeys[inspectAt];
        // Defer expensive list work while stepping through a large set. Each
        // saved count is already persisted even if the tab is closed mid-pass.
        const reveal = inspectAt >= limit;
        if (reveal) limit = inspectAt + 60;
        if (inspectionChanged && page === 'check') repaint();
        else if (inspectionChanged || reveal) paintList();
        const target = [...view.querySelectorAll('button[data-image]')].find(node=>node.dataset.image===key);
        if (target && (!view.contains(document.activeElement) || inspectKeys.length > 1)) {
            target.focus({preventScroll:true});
            target.scrollIntoView({block:'nearest'});
        }
        inspectKeys = null;
    });
    inspect.addEventListener('click', async e => {
        e.stopPropagation();
        const step = e.target.closest('[data-step]')?.dataset.step;
        if (busy || !step) return;
        if (step === 'photo') {
            const node = inspect.querySelector('[data-image]');
            if (node.dataset.catalog) delete node.dataset.catalog;
            else node.dataset.catalog = '1';
            photoContent(node);
            return;
        }
        const input = inspect.querySelector('input');
        if (step === 'commit') {
            if (!input.reportValidity()) return;
            const key = inspectKeys[inspectAt], n = input.valueAsNumber;
            if (n !== Number(input.defaultValue)) {
                busy = true;
                input.disabled = true;
                try {
                    if (page === 'partial') changeGap(key,n);
                    else await setCount(key,n);
                    inspectionChanged = true;
                } catch (error) {
                    inspect.querySelector('[role=alert]').textContent = error.message;
                    say(error.message,true);
                    return;
                } finally { busy = false; input.disabled = false; }
            }
            if (inspectAt + 1 === inspectKeys.length) { inspect.close(); return; }
        } else if (['less','more','all'].includes(step)) {
            if (step === 'all') input.value = input.max;
            else if (step === 'less') input.stepDown();
            else input.stepUp();
            return;
        } else if (!discardInspection()) return;
        if (step === 'close') { inspect.close(); return; }
        inspectAt += step === 'prev' ? -1 : 1;
        renderInspection();
    });
    function say(text = '', error = false) {
        msg.textContent = text;
        msg.classList.toggle('stock-error', error);
    }
    function refresh() {
        document.getElementById('exit-mask').click();
        const numbers = new Set(stock().copies.map(c => c.number));
        const changed = numbers.size !== owned.size || [...numbers].some(k => !owned.has(k));
        owned = numbers;
        if (changed) sf.emit('library:change');
        results = null;
        paintPanel();
        sf.buy?.refresh();
        if (db) {
            document.getElementById('my-gaps').textContent = openShortages().length ?
                fmt(openShortages().length)+' sets with verified gaps' : 'Find nearly complete sets';
        }
    }
    const design = () => sf.isHome ? null : sf.model;
    let restoredPool;
    const pool = () => db ? loosePool(available()) : restoredPool;
    const compare = model => (db || restoredPool) && model && model.kind!=='reference'
        ? matchBuild(model,pool(),catalog,sf.buy.unitPrice) : null;
    const useVault = document.getElementById('use-vault');
    function preferVault(enabled) {
        useVault.setAttribute('aria-pressed',String(enabled));
        useVault.textContent = enabled ? 'Using my bricks' : 'Use my bricks';
        sf.preferVault = enabled;
    }
    useVault.onclick = () => {
        if (sf.preferVault) preferVault(false);
        else open(null,'choose');
    };
    function paintPanel() {
        const id = sf.model?.reference?.setId;
        const plan = compare(sf.model);
        panel.body.innerHTML = `<p class="sfref-hint">${id ? 'Count the physical set separately from this 3D model. Inventories can differ.' :
            plan ? fmt(plan.have)+' of '+fmt(plan.count)+' matched to available loose bricks.' : 'Compare this design with your available loose bricks.'}</p>
            <button type="button" class="action-btn secondary">Do I have this?</button>`;
        const check = document.getElementById('check-kit');
        check.onclick = panel.body.querySelector('button').onclick = () => open(id,id?false:'match');
        const mine = id ? owned.has(physicalSet(id)) : plan?.have>0;
        check.classList.toggle('owned',!!mine);
        check.textContent = !mine ? 'Do I have this?' : id ? 'In your Vault' :
            plan.have===plan.count ? 'You have it all' : 'You own '+Math.min(99,Math.max(1,Math.round(100*plan.have/plan.count)))+'%';
    }
    const dollars = cents => '$'+(cents/100).toFixed(cents%100?2:0);
    const shadeOf = key => { const {part,shade}=catalog.item(key); return {part,shade}; };
    const looseTotal = () => [...loosePool(available()).values()].reduce((a,b)=>a+b,0);
    /** Kits closest to finished from loose bricks. `release` also counts one set as if it were taken apart. */
    function closest(count,release) {
        const source = release ? {...available(),lots:[...available().lots,...Object.entries(release.requirements)
            .map(([key,qty])=>({key,qty,sale:0,condition:'used',bin:''}))]} : available();
        return discover(source,catalog).filter(r=>r.v.number!==release?.number && r.v.units>=20 && r.have<r.v.units && r.score>=.1)
            .sort((a,b)=>previews.has(b.v.number)-previews.has(a.v.number) || b.score-a.score).slice(0,count);
    }
    const closeCards = rows => `<div class="stock-grid close-kits">${rows.map(({v,have})=>`<button type="button" class="stock-tile" data-act="add" data-arg="${escape(v.id)}">
        ${photo(v.number,false)}<strong>${escape(v.name)}</strong>${meter(have,v.units)}<span>${fmt(v.units-have)} of ${fmt(v.units)} pieces to go</span></button>`).join('')}</div>`;
    function overview() {
        const free = looseTotal(), copies = stock().copies.length, model = design(), gaps = openShortages().length;
        const add = canScan ? button('scanNow','Scan loose bricks') : button('pick','Add loose bricks');
        if (!free && !copies) return `<section class="stock-progress vault-start vault-empty">
            <h3>Name one set you own.</h3>
            <p>Start with the one you know best. We fill in every piece for you.</p>
            <div class="stock-actions">${button('find','Find my set','','stock-primary')}${add}</div>
            ${model ? `<div class="stock-actions">${button('match','Check '+escape(model.name))}</div>` : ''}
        </section>`;
        const pieces = free+stock().copies.reduce((n,c)=>n+copyTotal(c),0);
        const near = free ? closest(3) : [];
        return `<div class="vault-bento">
            <section class="tile total"><b>${fmt(pieces)}</b><span>pieces in your Vault</span>
                <small>${fmt(free)} loose and ready to use</small>${add}</section>
            <section class="tile"><b>${fmt(copies)}</b><span>${copies===1?'set':'sets'} you own</span>${button('find','Add a set','','stock-primary')}</section>
            ${gaps ? `<section class="tile"><b>${fmt(gaps)}</b><span>${gaps===1?'set':'sets'} missing pieces</span>${button('shortages','See what’s missing')}</section>` : ''}
            <section class="tile near"><h3>${near.length ? 'You’re closest to these.' : 'See what your bricks can build.'}</h3>
                ${near.length ? closeCards(near)+button('builds','See every match') :
                '<p>Only loose bricks count toward another build. Scan some, or take a set apart and move its pieces to a bin.</p>'}</section>
            <section class="tile wanted" id="vault-wanted" hidden></section>
            ${model && !model.reference?.setId ? `<section class="tile"><h3>${escape(model.name)}</h3>${button('match','Do I have this?')}</section>` : ''}
        </div>
        <details><summary>How matching works</summary>
            <p>Only loose bricks count toward another build. Move pieces from a set back to a bin to reuse them. Sale stock and holds stay separate.</p>
        </details>`;
    }
    /** Open bounties these loose bricks could fill. */
    async function paintWanted() {
        const spot = view.querySelector('#vault-wanted');
        if (!spot || !looseTotal()) return;
        const board = await readBoard();
        if (!spot.isConnected) return;
        const found = fillBounties(board.bounties,[...loosePool(available())].map(([key,qty])=>({...shadeOf(key),qty})));
        if (!found.pieces) return;
        spot.hidden = false;
        spot.innerHTML = `<h3>You have ${found.pieces===1?'a piece':fmt(found.pieces)+' pieces'} someone wants.</h3>
            <p>Open bounties offer ${dollars(found.cents)} for ${found.pieces===1?'it':'them'}. Shipping is quoted separately.</p>
            ${found.bounties.slice(0,3).map(b=>`<a class="wanted-row" href="/studforge/marketplace/bounty/${encodeURIComponent(b.id)}" target="_top">${escape(b.source.item.shade+' '+b.source.item.name)}<b>${dollars(b.cents)}</b></a>`).join('')}`;
    }
    /** After a set goes in: what it added, and what it gets you closer to. */
    function reward() {
        const v = catalog.manifest(selected), near = closest(3,v);
        return `<section class="stock-progress vault-reward"><strong aria-hidden="true">+${fmt(v.units)}</strong>
            <h3>You added ${fmt(v.units)} pieces.</h3>
            <p>${near.length ? 'Take '+escape(v.name)+' apart one day and you’re closest to these three.' : escape(v.name)+' is in your Vault.'}</p></section>
            ${near.length ? closeCards(near) : ''}
            <div class="stock-actions">${button('find','Add another set','','stock-primary')}${button('overview','See my Vault')}</div>`;
    }
    const canTrade = () => !cloud || provider==='passkey';
    function matchScreen() {
        const model = design();
        if (model?.reference?.setId) return overview();
        const result = compare(model);
        if (!result) return overview();
        const {have,count,missing,unknown,rows,estimate} = result;
        const percent = count ? Math.min(have===count ? 100 : 99, Math.max(1,Math.round(100*have/count))) : 0;
        const missingRows = rows.filter(row=>row.key && row.qty>row.have);
        const unresolved = rows.filter(row=>!row.key);
        const countFirst = !stock().lots.length && missing.size > 0;
        const near = have && percent<70 ? closest(3) : [];
        sf.track?.('gap_viewed',{owned:have?percent:0});
        return `<section class="vault-meter">
            ${have ? `<strong style="--percent:${percent}%">${percent}%</strong>` : ''}
            <div><small>${escape(model.name)}</small><h3>${gapLine(have,count,unknown?0:estimate)}</h3>
            <p>${have ? fmt(have)+' of '+fmt(count)+' pieces are in your loose bricks.' : fmt(count)+' pieces. Add what you own first, so you only buy what’s missing.'}${unknown?' '+fmt(unknown)+' need a check by hand.':''}</p></div>
        </section>
        <div class="stock-actions">${countFirst ? button('find','Add a set I own','','stock-primary') : ''}${button(canScan?'scanNow':'pick',canScan?'Scan bricks':'Add loose bricks')}
            ${missing.size && have ? button('showGaps','Show what’s missing in 3D') : !missing.size ? button('showGaps','Build it','','stock-primary') : ''}</div>
        ${unknown?`<details class="stock-progress"><summary>${fmt(unknown)} pieces to check by hand</summary>
            <p>These are left out of requests and prices. Check the mold and color yourself.</p>
            ${unresolved.map(r=>`<p>#${escape(r.part)} · ${escape(r.color)} × ${fmt(r.qty)}</p>`).join('')}</details>`:''}
        ${missingRows.length?`<section class="get-pieces"><h3>Get the ${have?'other ':''}${fmt(missing.size)} ${missing.size===1?'piece':'pieces'}</h3>
            <div id="board-match" class="board-match" hidden></div>
            <div class="stock-progress"><h4>BrickLink</h4><p>About $${estimate.toFixed(2)} for the pieces. That’s an estimate. Sellers add shipping.</p>
                <div class="stock-actions">${button('brickLink','Buy these on BrickLink','',countFirst?'':'stock-primary')}${button('exportBuild','Download list')}</div></div>
            ${canTrade()?`<div class="stock-progress"><h4>Ask other builders</h4><p>Post one request for everything you’re missing. You set the price.</p>
                <div class="stock-actions">${button('wantBuild','Start a bounty')}${cloud && provider==='passkey'?button('shopBuild','Check member listings'):''}</div></div>`:''}
            <details class="stock-progress"><summary>See all ${fmt(missingRows.length)} missing ${missingRows.length===1?'part':'parts'}</summary>
            ${list(missingRows,r=>`<div class="stock-row">${itemLabel(r.key)}
                <span class="stock-meta">${fmt(r.have)} of ${fmt(r.qty)}</span>
                ${canTrade()?button('requestLine','Find '+fmt(r.qty-r.have),r.key):''}</div>`,'')}</details></section>`:''}
        ${near.length?`<section class="get-pieces"><h3>You’re closer to these three.</h3>${closeCards(near)}</section>`:''}`;
    }
    async function paintBoardMatch() {
        const spot = view.querySelector('#board-match'), result = spot && compare(design());
        if (!result) return;
        const board = await readBoard();
        if (!spot.isConnected) return;
        const found = coverNeeds(board.listings,result.requirements.map(r=>({...shadeOf(r.key),qty:r.qty})));
        if (!found.pieces) return;
        spot.hidden = false;
        spot.innerHTML = `<h4>On StudForge now</h4><p>${found.listings.length===1?'One listing has':found.listings.length+' listings cover'} ${fmt(found.pieces)} of your ${fmt(result.missing.size)} pieces.
            ${dollars(found.cents)} before shipping.</p>
            ${found.listings.slice(0,4).map(l=>`<a class="wanted-row" href="/studforge/marketplace/listing/${encodeURIComponent(l.id)}" target="_top">${fmt(l.quantity||1)} × ${escape(l.source.item.shade+' '+l.source.item.name)}<b>${dollars(l.cents)}</b></a>`).join('')}`;
    }
    function chooseScreen() {
        const free=[...loosePool(available()).values()].reduce((n,v)=>n+v,0);
        return `<h3>Design with your own bricks</h3>
            <p>${fmt(free)} loose pieces available. We rank structurally similar drafts by the pieces you have. AI previews can use your available palette. Only color names are shared with the AI alongside your design request. Exact counts and bins stay private.</p>
            <p>Check each draft for extras. Final detailing can change the parts list.</p>
            <div class="stock-actions">${free?button('prefer','Prefer my bricks','','stock-primary'):''}
            ${button('pick','Add parts')}${button('backup','Import a list')}</div>`;
    }

    function accessLabel(session) {
        const entry=document.getElementById('home-account');
        if (!entry) return;
        entry.hidden=!session.configured;
        entry.textContent=session.owner?'My account':'Sign in';
        document.getElementById('home-access').textContent=session.owner?
            'Signed in · Cloud inventory and member offers. Saved designs stay in this browser.':
            'Guest · Browse, build and count on this device. Sign in for sync and trading.';
    }
    async function reconnect(session) {
        restoredPool = null;
        if ((cloud?.owner || null) !== (session.owner || null)) preferVault(false);
        accessLabel(session);
        undo.hidden = true;
        login.hidden = !session.configured;
        login.textContent = session.owner ? 'Account' : 'Sign in';
        membershipPanel.reset();
        scanner?.clear();
        scanner=null;lastPhoto=null;
        // Recognition stays on-device. Existing collection checks govern saves.
        canScan=!session.error && !!globalThis.crypto?.subtle && typeof Image==='function';
        testMember=session.provider==='passkey' && !!session.checkout;
        provider = session.provider;
        inviteOnly = session.inviteOnly;
        cloud = session.owner ? {owner:session.owner,checkout:session.checkout,storage:api.storage(session.owner),email:session.email} : null;
        pending = email = null;
        db = undefined;
        db = await openCollection(cloud?.storage || device, catalog);
        refresh();
    }
    function loadCatalog() {
        if (!loader) loader = Promise.all([dataset('catalog'), dataset('manifests'), window.FORGE.omr.list().catch(() => []),
            dataset('pieces').catch(() => null)]).then(([index, data, models, pieces]) => {
            catalog = inventoryCatalog(index, data);
            sf.pieceImages?.setCollectionModels(pieces, index.revision, dataset);
            for (const model of models) {
                const number = physicalSet(model.id);
                if (!previews.has(number) || model.id === number) previews.set(number, model.id);
            }
            modal.querySelector('#stock-date').textContent = ' · ' + index.date;
        }).catch(err => { loader = null; throw err; });
        return loader;
    }
    /** Addresses the public pages link to, such as ?market=browse&listing=ID. */
    async function visit(to) {
        if (!to.market) return go(to.page);
        if (cloud && provider!=='passkey') return enterMarket();
        if (to.market==='want' && to.want) { go('pick','',to.want); say('Choose the part, then “Find more” to start a bounty.'); return; }
        await enterMarket();
        if (['sell','want'].includes(to.market)) return market.act(to.market,'');
        if (!cloud) { say('Sign in to reply to a post or hold an item.'); return; }
        await market.act(to.market==='browse'?'browse':'requests','');
        if (to.id && !await market.find(to.market==='browse'?'detail':'request',to.id)) say('That post is no longer open.');
    }
    async function open(id, toMarket = false) {
        if (modal.open || busy) return;
        modal.showModal();
        undo.hidden = true;
        view.innerHTML = '<p class="stock-empty">Opening your collection…</p>';
        nav.innerHTML = '';
        say();
        try {
            previous=undefined; page=undefined;
            login.hidden = true;
            modal.querySelector('#stock-source').textContent = '';
            const [session] = await Promise.all([api.status().catch(() => ({error:'Cloud unavailable. Showing device inventory only.'})), loadCatalog()]);
            broken.clear();
            loadPhotos();
            await reconnect(session);
            const number = physicalSet(id);
            const copies = stock().copies.filter(c => c.number === number);
            if (!modal.open) return;
            if (toMarket?.page || toMarket?.market) await visit(toMarket);
            else if (toMarket==='match') go('match');
            else if (toMarket==='choose') go('choose');
            else if (toMarket==='builds') go('builds');
            else if (toMarket==='shortages') go(openShortages().length?'shopping':'builds','almost');
            else if (typeof toMarket?.search==='string' && toMarket.search) go('pick','',toMarket.search);
            else if (toMarket==='scan') {
                go('loose');
                if (canScan) await guarded(startScan);
            } else if (toMarket==='account' && session.configured) go('account');
            else if (toMarket && (!cloud || provider==='passkey')) await enterMarket();
            else if (copies.length === 1) go('check', copies[0].id);
            else if (copies.length) go('sets', '', number);
            else if (number && info(number)) go('add', info(number)[2][0].id);
            else go('overview');
            if (session.error) say(session.error,true);
        } catch (e) {
            recovery(e);
        }
    }
    async function enterMarket(ref) {
        if (cloud && provider!=='passkey') throw new Error('Marketplace drafts are available only in your device collection.');
        await market.open(ref);
        go('market');
    }
    function recovery(error) {
        login.hidden = true;
        nav.innerHTML = '';
        say(error.message, true);
        view.innerHTML = `<div class="stock-empty">Your records haven’t been changed. Close and try again.
            ${button('recover','Download saved data')} ${cloud ? button('logout','Sign out') : ''}</div>`;
    }
    function go(next, key = '', search = '') {
        if (page==='scan' && next!=='scan') scanner?.clear();
        if (next!=='account') membershipPanel.reset();
        if (page === 'market' && next !== 'market') market.clear();
        if (next === 'shopping') {
            chosen = new Set(openShortages().map(c=>c.id));
            pickLimit = 60;
        }
        const backFromPartial = page === 'partial' && next === 'add' ? partial : null;
        if (next !== 'partial') partial = null;
        if (next !== 'add') otherVersion = null;
        previous = page;
        page = next;
        selected = key;
        query = search;
        limit = 60;
        filter = next==='builds' && key==='almost' ? 'almost' : 'all';
        color = '';
        inspectionRows = null;
        say();
        paint();
        if (backFromPartial) {
            view.querySelector('[name=bin]').value = backFromPartial.bin;
            view.querySelector('[name=condition]').value = backFromPartial.condition;
        }
        view.scrollTop = 0;
    }
    const searchBox = placeholder => `<input type="search" id="stock-search" value="${escape(query)}" placeholder="${placeholder}" aria-label="${placeholder}" autocomplete="off">`;
    function toolbar(placeholder, filters = {}, version) {
        const tools = version ? `<select aria-label="Filter by color" id="stock-color"><option value="">All colors</option>
            ${inventoryColors(catalog,version).map(c => `<option value="${escape(c.color)}" ${color===c.color?'selected':''}>${escape(c.shade)} · ${fmt(c.units)}</option>`).join('')}</select>
            <div class="stock-layout" role="group" aria-label="Checklist view">
            ${['grid','list'].map(mode=>`<button type="button" data-act="layout" data-arg="${mode}" aria-pressed="${layout===mode}">${mode==='list'?'List':'Grid'}</button>`).join('')}</div>` : '';
        return `<div class="stock-toolbar">${searchBox(placeholder)}${Object.keys(filters).length ?
            `<select aria-label="Filter inventory" id="stock-filter">${Object.entries(filters).map(([k,label]) => `<option value="${k}" ${filter === k ? 'selected' : ''}>${label}</option>`).join('')}</select>` : ''}${tools}</div><div id="stock-list"></div>`;
    }
    function list(items, render, empty, grid = false) {
        if (!items.length) return `<div class="stock-empty">${empty}</div>`;
        return `<div class="${grid ? 'stock-grid' : 'stock-rows'}">${items.slice(0,limit).map(render).join('')}</div>` +
            (items.length > limit ? button('more',`Show more · ${fmt(items.length - limit)} left`,'','stock-more') : '');
    }
    function sets() {
        const shortages = openShortages();
        return `<div class="stock-actions"><h3>${fmt(stock().copies.length)} set ${stock().copies.length===1?'copy':'copies'}</h3>
            ${button('find','+ Add set','','stock-primary')}</div>
            ${shortages.length ? `<div class="stock-progress stock-actions"><div><h3>Finish your builds</h3>
            <p>${shortages.length} ${shortages.length===1?'copy has':'copies have'} confirmed gaps</p></div>
            ${button('shopping','Shopping list →','','stock-primary')}</div>` : ''}`
          + (stock().copies.length ? toolbar('Search sets', {all:'All sets', open:'Counting', gaps:'Missing items', dup:'Duplicates', sale:'For sale'}) :
            `<div class="stock-empty"><h3>Which set do you own?</h3><p>Search ${fmt(Object.keys(catalog.index.sets).length)} sets. Count from zero or record a full copy.</p>
            ${searchBox('Try 21318 or Tree House')}</div><div id="stock-list"></div>`);
    }
    function findSets(value) {
        const needle = value.trim().replace(/^#/, '');
        const hits = Object.entries(catalog.index.sets).filter(([n, [name]]) => needle ? match(n + ' ' + name, needle) : previews.has(n));
        const rank = n => n === needle || n === needle + '-1' ? 0 : n.startsWith(needle) && needle ? 1 : previews.has(n) ? 2 : 3;
        hits.sort(([a],[b]) => rank(a) - rank(b));
        return hits;
    }
    function searchSets() {
        return list(findSets(query), ([n,[name,year,versions]]) => `<button class="stock-tile" data-act="add" data-arg="${versions[0].id}">
            ${thumb(n)}<small>#${n} · ${year}</small><strong>${escape(name)}</strong><span>${fmt(versions[0].units)} items${versions.length > 1 ? ' · ' + versions.length + ' versions' : ''}</span></button>`,
            'No reconciled inventory found. Try another set number or record your loose pieces.', true);
    }
    function copyList() {
        const copies = new Map();
        for (const c of stock().copies) copies.set(c.number, (copies.get(c.number) || 0) + 1);
        const cards = stock().copies.map(c => ({c, v:vOf(c), count:copyTotal(c)}))
            .filter(({c,v,count}) => match(c.number + ' ' + v.name + ' ' + c.bin,query) &&
                (filter === 'all' || (filter === 'dup' && copies.get(c.number) > 1) || (filter === 'sale' && c.sale) ||
                    (count < v.units && filter === (c.reviewed ? 'gaps' : 'open'))));
        return list(cards, ({c,v,count}) => `<button class="stock-tile" data-act="check" data-arg="${c.id}">${thumb(c.number)}
            <small>#${c.number} · v${v.version}${held(c.id)?' · Reserved':''}${c.sale ? ' · For sale' : ''}</small><strong>${escape(v.name)}</strong>
            <span>${escape(c.bin) || c.condition}${copies.get(c.number)>1 ? ' · Copy ' + c.id.slice(0,4) : ''}</span>
            ${meter(count,v.units)}<span>${count<v.units ? fmt(v.units-count) + (c.reviewed ? ' missing' : ' left to count') : 'All items counted'}</span></button>`,
            'No matching sets.', true);
    }
    function versionPicker(v) {
        if (v.versions.length < 2) return '';
        const others = v.versions.filter(a => a.id !== v.id);
        const alt = catalog.manifest(others.find(a=>a.id===otherVersion)?.id || others[0].id);
        const diff = compareVersions(v,alt);
        return `<div class="stock-versions"><label>Choose your inventory<select id="stock-version">${v.versions.map(a =>
            `<option value="${a.id}" ${v.id===a.id?'selected':''}>Version ${a.version} · ${fmt(a.units)} items · ${a.spares} spares · ID ${a.id}</option>`).join('')}</select></label>
            <details id="stock-diff"><summary>Compare versions · ${diff.length} differing lines</summary>
            ${others.length > 1 ? `<label>Compare with<select id="stock-other">${others.map(a =>
                `<option value="${a.id}" ${alt.id===a.id?'selected':''}>Version ${a.version} · ID ${a.id}</option>`).join('')}</select></label>` : ''}
            <p>Match a distinctive print, mold or figure to your set. Required quantities only.</p>
            <div class="stock-compare"><strong>Item</strong><strong>v${v.version} ✓</strong><strong>v${alt.version}</strong></div>
            ${diff.map(({key,a,b}) => `<div class="stock-compare">${itemLabel(key)}<b>${a || '–'}</b><span>${b || '–'}</span></div>`).join('') ||
            '<p>Required items are identical. Optional spares may differ.</p>'}
            </details></div>`;
    }
    function detail(v) {
        const gaps = needs(v, {}, loosePool(available()));
        const already = stock().copies.filter(c => c.number === v.number).length;
        return `<div class="stock-actions">${button('back','← Back')}${previews.has(v.number) ? button('show','View 3D model',v.number) : ''}
            ${(!cloud || provider==='passkey') ? button('wantKit','Find this kit',v.id) : ''}</div>
            ${headline(v, `<p>${fmt(v.units)} items · ${fmt(v.spares)} optional spares excluded</p>`)}
            <p>Each complete minifigure counts as one item. Color and printed variants must match exactly.</p>
            ${versionPicker(v)}
            ${gaps.available ? `<div class="stock-progress"><h3>${fmt(gaps.available)} available loose · ${fmt(gaps.short)} still needed</h3>
            <p>Move these items out of your loose stock into a new used copy. Anything left can be counted later.</p>
            ${button('assemble',gaps.short ? 'Start with loose pieces' : 'Build from loose pieces','','stock-primary')}</div>` : ''}
            <form id="stock-add"><h3>${already ? 'Do you own another one?' : 'Do you own this one?'}</h3>
            ${already ? `<p>You already have ${already}. This adds a separate copy.</p>` : ''}
            <div class="stock-actions"><button class="stock-primary" value="full">Yes, it’s complete</button><button value="partial">Some pieces are missing</button>
            <button value="count">I’ll count it</button></div>
            <details><summary>Bin and condition</summary><div class="stock-fields">${binFields()}</div></details></form>
            <h3>Required items</h3>
            ${toolbar('Search items', {all:'All items',short:'Still needed',covered:'Available loose',figures:'Minifigures'},v)}`;
    }
    function partialView() {
        const v = catalog.manifest(selected);
        return `<div class="stock-actions">${button('add','← Back to set',selected)}</div>${headline(v)}
            <h3>What’s missing?</h3><p>Enter only missing pieces or figures. All other required items will be recorded as owned.
            This draft stays unsaved until you add the copy.</p>
            <div id="stock-draft" class="stock-progress"></div>
            ${toolbar('Search items',{all:'All items',selected:'Missing only',figures:'Minifigures'},v)}`;
    }
    function draftSummary() {
        const v = catalog.manifest(selected);
        const n = Object.values(partial.missing).reduce((a,b)=>a+b,0);
        const area = view.querySelector('#stock-draft');
        area.innerHTML = `<div class="stock-actions"><h3>${fmt(n)} missing · ${fmt(v.units-n)} owned</h3>
            <button type="button" class="stock-primary" data-act="savePartial" ${!n || n>=v.units ? 'disabled':''}>Add partial set</button></div>
            ${n ? `<small>${escape(partial.bin || 'No location')} · ${partial.condition} · ${Object.keys(partial.missing).length} ${Object.keys(partial.missing).length === 1?'line':'lines'} marked</small>` : ''}`;
    }
    function partialLines() {
        draftSummary();
        const rows = Object.entries(catalog.manifest(selected).requirements).filter(([key]) => matchesKey(key) &&
            (filter === 'all' || (filter === 'selected' ? partial.missing[key] : key.startsWith('f:'))));
        inspectionRows = rows.map(([key])=>key);
        return list(rows, ([key,q]) => {
            const n = partial.missing[key] || 0;
            return `<div class="stock-row">${itemLabel(key)}<div class="stock-end">
                <label class="stock-counter"><input type="number" min="0" max="${q}" required inputmode="numeric" data-gap="${key}" value="${n}"
                aria-label="Missing ${escape(catalog.item(key).name)} ${escape(catalog.item(key).shade)}"> / ${q}</label>
                ${button('toggleGap', n===q?'Clear':'All',key,n===q?'stock-marked':'')}</div></div>`;
        }, 'No matching items. Try a different search or filter.');
    }
    function changeGap(key,qty) {
        if (qty) partial.missing[key] = qty;
        else delete partial.missing[key];
        draftSummary();
    }
    function pickRows() {
        const byId = new Map(stock().copies.map(c=>[c.id,c]));
        return plan.picks.slice(0,pickLimit).map(p =>
            `<div class="stock-row">${itemLabel(p.key)}<span class="stock-meta"><b>${p.qty} × ${escape(p.bin || 'No bin')} · ${p.condition}</b>
                <small>→ ${copyName(byId.get(p.copyId))}</small></span></div>`).join('') +
            (plan.picks.length > pickLimit ? button('morePicks','Show more picks · '+fmt(plan.picks.length-pickLimit)+' left','','stock-more') :
                `<div class="stock-actions" id="stock-fill">${button('reviewFill','Move picked items into sets','','stock-primary')}</div>`);
    }
    function shopping() {
        const copies = openShortages();
        plan = shoppingList(available(),catalog,chosen);
        const selectedAll = chosen.size === copies.length;
        return `<div class="stock-actions">${button('sets','← My sets')}<h3>Shopping list</h3></div>
            <details class="stock-progress" id="stock-selection"><summary>${chosen.size} of ${copies.length} copies selected · Change</summary>
            <p>Includes finished counts with missing items. Copies marked for sale stay separate.</p>
            ${button(selectedAll?'selectNone':'selectAll',selectedAll?'Clear selection':'Select all')}
            ${copies.map(c=>`<label class="stock-flag"><input type="checkbox" data-choose="${c.id}" ${chosen.has(c.id)?'checked':''}>
                <span>${copyName(c)}<small>${c.condition} · ${vOf(c).units-copyTotal(c)} missing</small></span></label>`).join('')}</details>
            ${!chosen.size ? '<p>Select one or more copies to see the combined list.</p>' :
            `<div class="stock-stats"><div><b>${fmt(plan.missing)}</b>Missing</div><div><b>${fmt(plan.available)}</b>In bins</div>
                <div><b>${fmt(plan.short)}</b>Still needed</div></div>
            <p>Each loose piece counts once. New sets get first pick of new parts. Used sets can use either condition. Sale stock stays out.</p>
            ${plan.available ? `<details class="stock-progress"><summary>Pick ${fmt(plan.available)} from your bins</summary>
                <p>Check the bins below. Moving these items updates the selected sets and deducts the quantities from loose stock.</p>
                <div id="stock-picks">${pickRows()}</div></details>` : ''}
            <div class="stock-actions"><h3>${plan.short ? 'Still needed' : 'Everything is in your bins'}</h3>
                ${plan.short ? button('shoppingCSV','Export all shortages') : ''}
                ${(!cloud || provider==='passkey') ? button('wantList','Create bounty','','stock-primary') : ''}</div>
            ${plan.short ? toolbar('Search list',{all:'All shortages',new:'New only',figures:'Minifigures'}) : ''}`}`;
    }
    function shoppingLines() {
        const lines = plan.items.filter(l => (l.newOnly || l.either) && matchesKey(l.key)
            && (filter === 'all' || (filter === 'new' ? l.newOnly : l.key.startsWith('f:'))));
        return list(lines,l=>`<div class="stock-row">${itemLabel(l.key)}<span class="stock-meta">
            ${l.newOnly ? `<strong>${fmt(l.newOnly)} new only</strong>`:''}
            ${l.either && filter!=='new' ? `<strong>${fmt(l.either)} any condition</strong>`:''}
            ${l.available ? `<small>${fmt(l.available)} covered by bins</small>`:''}</span></div>`, 'No matching shortages.');
    }
    function confirmPicks(show) {
        const area = view.querySelector('#stock-fill');
        area.innerHTML = show ? `<p>Remove ${fmt(plan.available)} from loose stock and assign them to these copies?</p>
            ${button('fill','Confirm move','','stock-primary')}${button('cancelFill','Cancel')}` :
            button('reviewFill','Move picked items into sets','','stock-primary');
        area.querySelector('button').focus({preventScroll:true});
        area.scrollIntoView({block:'nearest'});
    }
    function checklist(copy) {
        const v = vOf(copy), gap = copyNeeds(available(),catalog,copy);
        const done = v.units - gap.uncounted;
        return `<div class="stock-actions">${button('sets','← My sets')}${previews.has(v.number) ? button('show','View 3D model',v.number) : ''}</div>
            ${headline(v, `<p>${escape(copy.bin || 'No location')} · ${copy.condition}${held(copy.id)?' · Reserved':''}${copy.sale ? ' · For sale' : ''}</p>`)}
            <div class="stock-progress"><h3>${fmt(done)} / ${fmt(v.units)} counted</h3>${meter(done,v.units)}
            <p>${!gap.uncounted ? 'Complete' : copy.reviewed ? fmt(gap.uncounted)+' missing · '+fmt(gap.available)+' available loose · '+fmt(gap.short)+' still needed'
                : fmt(gap.uncounted)+' left to count · '+fmt(gap.available)+' available loose'}</p></div>
            <div class="stock-actions">${gap.available && !copy.sale ? button('move', 'Move from loose (' + fmt(gap.available) + ')','','stock-primary') : ''}
            ${canScan && !copy.sale && !held(copy.id) && Object.keys(gap.missing).some(k=>k.startsWith('p:')) ? button('startScan','Scan into kit','','stock-primary') : ''}
            ${gap.uncounted && !copy.sale ? button('review',copy.reviewed ? 'Reopen count' : 'Finish count') : ''}
            ${gap.uncounted && copy.reviewed ? button('missing','Missing CSV') : ''}${copy.reviewed && gap.short && gap.available ? button('short','Still needed CSV') : ''}
            ${gap.uncounted && copy.reviewed && !copy.sale ? button('shopping','Shopping list') : ''}
            ${held(copy.id)?button('reservedOffers','View reservation'):button('editCopy','Manage copy')}
            ${(!cloud || provider==='passkey') && !held(copy.id) && listable(copy,v) ? button('sellCopy','Create listing',copy.id) : ''}
            ${(!cloud || provider==='passkey') && gap.uncounted && copy.reviewed && !copy.sale ? button('wantGaps','Create bounty',copy.id,'stock-primary') : ''}</div>
            <p>${held(copy.id)?'This set is reserved. Release the hold before changing its contents.':copy.sale ? 'Unmark this copy in Manage copy before changing counts.' : 'Tap a photo to count one item at a time. Figures count as one. Optional spares are excluded.'}</p>
            ${toolbar('Search items',{all:'All items',gaps:copy.reviewed?'Missing':'Left to count',covered:'Available loose',...(copy.reviewed?{short:'Still needed'}:{}),figures:'Minifigures',...(!copy.sale && !held(copy.id) && done ? {return:'Return to bin'}:{})},v)}`;
    }
    function matchesKey(key, value = '') {
        const x = catalog.item(key);
        return (!color || color === x.color) && match([x.part,x.name,x.shade,x.color,value].join(' '), query);
    }
    function countLines(copy) {
        const v = copy ? vOf(copy) : catalog.manifest(selected);
        const gap = copy ? copyNeeds(available(),catalog,copy) : needs(v, {}, loosePool(available()));
        const rows = Object.entries(v.requirements).filter(([k]) => matchesKey(k) &&
            (filter === 'all' || (filter === 'figures' ? k.startsWith('f:') : filter === 'return' ? copy.have[k] : (filter === 'gaps' ? gap.missing : filter === 'short' ? gap.stillNeed : gap.covered)[k])));
        inspectionRows = rows.map(([k])=>k);
        return list(rows, ([k,q]) => {
            const have = copy?.have[k] || 0;
            if (filter === 'return') return `<div class="stock-row">${itemLabel(k)}${button('returnItem','Return to bin · '+have,k)}</div>`;
            return `<div class="stock-row">${itemLabel(k)}<div class="stock-end">
            ${gap.covered[k] ? (copy && !copy.sale ? button('move','Use '+gap.covered[k]+' loose',k,'stock-use') : `<small>${gap.covered[k]} loose</small>`) : ''}
                ${copy?.sale || (copy && held(copy.id)) ? `<span>${have} / ${q}</span>` : copy ? `<label class="stock-counter"><input type="number" inputmode="numeric" min="0" max="${q}" value="${have}" required data-count="${k}" aria-label="Count ${escape(catalog.item(k).name)} ${escape(catalog.item(k).shade)}"> / ${q}</label>
                    <button type="button" data-act="toggle" data-arg="${k}" aria-label="${have===q?'Clear':'Count all'} ${escape(k)}" aria-pressed="${have===q}">${have===q?'✓':'All'}</button>`
                    : `<span>× ${q} · ${gap.stillNeed[k] || 0} needed</span>`}
                </div></div>`;
        }, 'No items match this filter.');
    }

    async function startScan() {
        if(!canScan || !['loose','check'].includes(page)) return;
        const origin=page;
        const {loosePhoto,kitScan,countScan}=await import('./loose-photo.mjs?v=7');
        if (!modal.open || page!==origin) return;
        const kit=origin==='check'?kitScan(catalog,current()):null;
        if(kit && held(kit.id)) throw Error('This set is reserved.');
        const owner=cloud?.owner||'device';
        if(!photoHistory.has(owner)) photoHistory.set(owner,new Set());
        scanner=loosePhoto({view,button,escape,itemLabel,searchParts,showPhotos,catalog,binFields,
            label:db.label,say,saved:photoHistory.get(owner),kit,
            save:async (rows,stamp)=>{
                if(kit) await save(draft=>{
                    if(held(kit.id)) throw Error('This set is reserved.');
                    countScan(draft,catalog,kit,rows,countItem);
                },'check',kit.id);
                else await save(draft=>addLots(draft,rows),'loose');
                lastPhoto={owner,stamp,revision:db.revision};
                say(fmt(total(rows))+' pieces saved · '+db.label);
                if (!kit) {
                    const matched=compare(design());
                    const message = matched ? fmt(matched.have)+' of '+fmt(matched.count)+' matched for '+escape(design().name) : '';
                    const batch = document.createElement('div');
                    batch.className='stock-progress';
                    batch.innerHTML = '<h3>Batch saved</h3><p>'+message+'</p><div class="stock-actions">'+
                        (matched ? button('match','Check build') : '')+button('builds','What can I build?')+'</div>';
                    view.prepend(batch);
                }
            }});
        go('scan');
    }
    function loose() {
        const lots = stock().lots;
        return `<div class="stock-actions"><h3>${fmt(total(lots))} loose · ${fmt(lots.reduce((s,l) => s + l.sale,0))} for sale</h3>
            ${canScan?button('startScan','Scan pieces','','stock-primary'):''}
            ${button('pick','+ Add parts','',canScan?'':'stock-primary')}</div>
            ${lots.length ? toolbar('Search parts',{all:'All stock',dup:'Duplicates',sale:'For sale',free:'Free to build'}) :
            `<div class="stock-empty"><h3>Start a parts bin</h3><p>Look up a part number or import a list of loose pieces. Keep assembled sets separate.</p>${button('backup','Import CSV')}</div>`}`;
    }
    function looseList() {
        const sums = new Map();
        for (const {key,qty} of stock().lots) sums.set(key,(sums.get(key)||0)+qty);
        const rows = stock().lots.filter(l => matchesKey(l.key, l.bin) && (filter === 'all' || (filter === 'dup' && sums.get(l.key)>1)
            || (filter === 'sale' && l.sale) || (filter === 'free' && l.qty>l.sale+held(l.id))));
        return list(rows, l => `<div class="stock-row">${photo(l.key)}<button class="stock-open" data-act="editLot" data-arg="${l.id}">${itemText(l.key)}
            <span class="stock-meta"><strong>× ${fmt(l.qty)}${held(l.id)?' · '+fmt(held(l.id))+' reserved':''}${l.sale ? ' · ' + fmt(l.sale) + ' for sale' : ''}</strong><small>${escape(l.bin || 'No bin')} · ${l.condition}</small></span></button></div>`,
            'No matching loose parts.');
    }
    function searchParts(value) {
        const first = [], other = [];
        const terms = value.trim().toLowerCase().split(/\s+/);
        itemIndex ||= catalog.index.keys.map(k => {
            const x = catalog.item(k);
            return [x.part,x.name,x.shade,x.color].join(' ').toLowerCase();
        });
        for (let i = 0; i < itemIndex.length; i++) {
            const text = itemIndex[i];
            if (!terms.every(term => text.includes(term))) continue;
            (text.startsWith(terms[0] + ' ') ? first : other).push(catalog.index.keys[i]);
        }
        return first.concat(other);
    }
    function pick() {
        if (!query.trim()) return '<div class="stock-empty">Try “3001 red”, “plate 1 x 2” or a figure name.</div>';
        return list(searchParts(query), k => `<div class="stock-row">${itemLabel(k)}${button('newLot','+ Add',k)}</div>`,
            'No exact catalog option found. Try a different Rebrickable ID or color.');
    }
    function editLot() {
        const l = page === 'editLot' ? stock().lots.find(row => row.id === selected) : null;
        return `<div class="stock-actions">${button('loose','← Loose parts')}
            ${(!cloud || provider==='passkey') && l ? button('sellLot','Create listing',l.id) : ''}
            ${(!cloud || provider==='passkey') ? button('wantPiece','Find more',l?.key || selected) : ''}</div><form id="stock-lot">${itemLabel(l?.key || selected)}
            <div class="stock-fields">${field('Quantity','qty',l?.qty || 1,1000000,1)}${field('For sale','sale',l?.sale || 0)}${binFields(l || {})}</div>
            ${l && held(l.id)?'<p class="mk-wanted">'+fmt(held(l.id))+' reserved for a bounty. See My offers to manage the hold.</p>':''}
            <p>For sale is part of the quantity above. It stays out of build suggestions. Nothing is listed publicly.</p>
            <div class="stock-actions"><button class="stock-primary">${l ? 'Save changes' : 'Add to loose parts'}</button>${l && !held(l.id) ? button('removeLot','Remove lot','','stock-danger') : ''}</div></form>
            ${l && held(l.id)?button('reservedOffers','View reservations'):''}
            ${l && l.qty>l.sale+held(l.id) ? moveForm(l.qty-l.sale-held(l.id),l.bin) : ''}`;
    }
    function moveForm(max,from) {
        const bins = [...new Set(stock().lots.map(l=>l.bin).filter(b=>b && b!==from))];
        return `<form id="stock-move"><h3>${page==='returnItem'?'Return to loose parts':'Move to another bin'}</h3>
            <p>${fmt(max)} available${from ? ' from '+escape(from):''}. Moving parts keeps the collection total unchanged.</p>
            <div class="stock-fields">${field('Move quantity','qty',1,max,1)}
            <label>Destination bin<input name="bin" list="stock-bins" maxlength="80" required placeholder="Shelf or bin"></label>
            <datalist id="stock-bins">${bins.map(b=>`<option value="${escape(b)}"></option>`).join('')}</datalist></div>
            <button class="stock-primary">Move items</button></form>`;
    }
    function editCopy(copy) {
        return `${button('check','← Checklist',copy.id)}${headline(vOf(copy))}
            <form id="stock-copy"><div class="stock-fields">${binFields(copy)}</div>
            ${(copy.reviewed || !copyNeeds(stock(),catalog,copy).uncounted) && Object.keys(copy.have).length ?
                `<label class="stock-flag"><input type="checkbox" name="sale" ${copy.sale?'checked':''}> Mark this copy for sale privately</label>` :
                '<p>Finish counting a nonempty copy before marking it for sale.</p>'}
            <button class="stock-primary">Save changes</button></form>
            <div class="stock-actions">${button('add','Add another copy',copy.inventory)}
            ${!copy.sale && copyTotal(copy) ? button('returns','Return items to a bin') : ''}
            ${!copy.sale ? button('release','Part out into loose stock') : ''}
            ${button('removeCopy','Remove copy','','stock-danger')}</div>`;
    }
    function buildList() {
        results ||= discover(available(),catalog);
        const hits = results.filter(({v,score,have}) => match(v.number+' '+v.name,query) &&
            (filter === 'all' || (filter === 'full' && score===1) || (filter==='almost' && v.units>have && v.units-have<=10) || (filter === '3d' && previews.has(v.number))));
        return list(hits, ({v,have}) => `<button class="stock-tile" data-act="add" data-arg="${v.id}">
            ${thumb(v.number)}<small>#${v.number} · v${v.version}${previews.has(v.number)?' · 3D':''}</small>
            <strong>${escape(v.name)}</strong>${meter(have,v.units)}
            <span>${have===v.units?'Ready to build':fmt(have)+' / '+fmt(v.units)+' · '+fmt(v.units-have)+' short'}</span></button>`,
            'No matches yet. Add exact loose parts or change the filter.',true);
    }
    function account() {
        if (cloud) return `<h3>Cloud collection</h3><small>${escape(cloud.email || 'Collector '+cloud.owner.slice(0,8))}</small>
            ${testMember?membershipPanel.render(cloud.owner):''}
            ${provider==='passkey'?'<p>Keep your passkey and a backup. This pilot does not support email recovery. Marketplace drafts stay in this browser for this account.</p>':''}
            <p>Changes save to this account. Signing out switches back to the separate collection on this device.</p>
            ${db.revision === 0 ? '<p>Your account is empty. You can copy this device’s sets and parts once. The original stays here.</p>' +
                button('copyDevice','Copy device collection','','stock-primary') : ''}
            <div class="stock-actions">${button('backup','Import & export')}${button('logout','Sign out')}</div>`;
        if (provider==='passkey') return `<h3>Take your collection with you</h3>
            <p>Sign in with your passkey to sync inventory, post bounties and make offers. Your local collection stays on this device until you choose to copy it. AI design uses a separate password.</p>
            <div class="stock-actions">${button('passkeyLogin','Sign in with a passkey','','stock-primary')}</div>
            ${testMember?membershipPanel.render(null):''}
            ${inviteOnly?'<h3>Invited to the pilot?</h3><label>One-time invitation code<input id="stock-invite" type="password" maxlength="32" autocomplete="off" spellcheck="false"></label>':''}
            <div class="stock-actions">${button('passkeyCreate','Create a passkey')}</div>
            <p>New here? Create a passkey and save it in a synced password manager. This pilot has no email recovery. Keep a backup of your collection.</p>`;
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
            if (cloud && provider==='passkey' && previous==='market') {
                await enterMarket();
                if (!db.revision) say('Your cloud collection is empty. Open Account to copy your device inventory.');
            } else go(cloud && !db.revision ? 'account' : 'sets');
        } catch (err) { recovery(err); }
    }
    function backup() {
        return `<h3>Keep a copy</h3><p>Back up all sets, locations, counts and sale flags. The loose CSV includes only unassigned stock. Marketplace drafts and photos stay separate on this device.</p>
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
        const render = { sets:stock().copies.length ? copyList : searchSets, find:searchSets, loose:looseList, pick, partial:partialLines, shopping:shoppingLines,
            add:() => countLines(), check:() => countLines(current()), builds:buildList };
        container.innerHTML = render[page]();
        container.classList.toggle('stock-visual', !!inspectionRows && layout === 'grid');
        showPhotos(container);
    }
    function paint() {
        modal.querySelector('#stock-source').textContent = db.label;
        undo.hidden = !db.canUndo || page === 'scan' || page === 'partial' || page === 'market';
        modal.dataset.page=page;
        modal.querySelector('#stock-title').textContent = page === 'market' ? 'Marketplace' : page === 'match' ? 'Do I have this?' : 'My Vault';
        const active = {scan:'loose',reward:'overview',check:'sets', add:'sets', partial:'sets', shopping:'sets',returnItem:'sets',editCopy:'sets', find:'sets', editLot:'loose', newLot:'loose', pick:'loose'}[page] || page;
        nav.innerHTML = Object.entries(tabs).filter(([k])=>k!=='market'||!cloud||provider==='passkey').map(([k,label]) =>
            button(k,`<span class="full-tab">${label}</span><span class="short-tab">${compactTabs[k]}</span>`,'',active===k?'active':'')).join('');
        for (const tab of nav.querySelectorAll('button')) {
            tab.title=tabs[tab.dataset.act];
            if (tab.dataset.act===active) tab.setAttribute('aria-current','page');
        }
        const selectedTab=nav.querySelector('.active');
        if (selectedTab && nav.scrollWidth>nav.clientWidth) {
            nav.scrollLeft=selectedTab.offsetLeft-(nav.clientWidth-selectedTab.offsetWidth)/2;
        }
        if (page === 'market') return market.render();
        delete view.dataset.stage;
        const screens = { overview, reward, match:matchScreen, choose:chooseScreen, sets, loose, scan:()=>scanner.render(), backup, account, shopping, partial:partialView, editCopy:() => editCopy(current()), editLot, newLot:editLot,
            returnItem:() => button('check','← Checklist',selected) + headline(vOf(current())) + itemLabel(returnKey) + moveForm(current().have[returnKey],current().bin),
            find:() => button('sets','← My sets') + '<h3>Add a set</h3>' + toolbar('Set number or name'),
            pick:() => button('loose','← Loose parts') + '<h3>Find a part or figure</h3>' + toolbar('Rebrickable ID, part name or color'),
            add:() => detail(catalog.manifest(selected)), check:() => checklist(current()),
            builds:() => '<h3>Build from your bins</h3><p>Each match uses the same free loose stock independently. Sets and items for sale stay untouched.</p>'
                + toolbar('Find a set',{all:'Closest matches',full:'Ready to build',almost:'1–10 pieces short','3d':'With 3D models'}),
        };
        view.innerHTML = screens[page]();
        showPhotos(view);
        paintList();
        if (page==='scan') scanner.mounted();
        if (page==='match') paintBoardMatch();
        if (page==='overview') paintWanted();
        if (page === 'pick' || page === 'find') view.querySelector('#stock-search').focus();
    }
    function repaint() {
        const scroll = view.scrollTop;
        paint();
        view.scrollTop = scroll;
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
        else if (!inspect.open) repaint();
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
        if (action==='startScan') return startScan();
        if (page==='scan') {
            if(action.startsWith('scan-')) return scanner.act(action.slice(5),key);
            if(!scanner.discard()) return;
        }
        if (page==='account' && testMember && action.startsWith('member')) {
            const outcome=await membershipPanel.act(action,key,cloud?.owner);
            if (!modal.open) {membershipPanel.reset();return;}
            if (outcome==='logout') return switchAccount(await api.status());
            paint();
            return;
        }
        if (page === 'market' && action.startsWith('mk-')) return market.act(action.slice(3),key);
        if (page === 'market' && !market.discard()) return;
        if (['sellLot','wantPiece'].includes(action) && [...view.querySelectorAll('#stock-lot input,#stock-lot select')].some(t =>
            t.tagName==='SELECT' ? t.value!==(stock().lots.find(l=>l.id===selected)?.condition || 'used') : t.value!==t.defaultValue
        ) && !confirm('Use saved inventory and discard your unsaved lot changes?')) return;
        if (page === 'partial' && partial && Object.keys(partial.missing).length &&
            ['overview','add','sets','loose','market','builds','backup','account','close'].includes(action) &&
            !confirm('Discard this unsaved missing list?')) return;
        switch (action) {
            case 'shortages': return go(openShortages().length?'shopping':'builds','almost');
            case 'overview': return go('overview');
            case 'scanNow': go('loose'); return startScan();
            case 'prefer': preferVault(true); modal.close(); document.getElementById('home-prompt').focus(); return;
            case 'match': {
                const id=design()?.reference?.setId;
                if (!id) return go('match');
                const number=physicalSet(id);
                const copy=stock().copies.find(c=>c.number===number);
                if (copy) return go('check',copy.id);
                if (info(number)) return go('add',info(number)[2][0].id);
                return go('find','',number);
            }
            case 'showGaps': {
                modal.close();
                const result=compare(sf.model);
                if (!result) return;
                if (sf.viewer.partsTray) sf.studio?.setTray(false);
                sf.stopPlay();
                sf.goStep(sf.viewer.maxLayer);
                if (result.missing.size) {
                    sf.setExplode(.6);
                    sf.viewer.missingMask=result.missing;
                    document.getElementById('exit-mask').hidden=false;
                }
                return;
            }
            case 'brickLink': {
                sf.track?.('get_pieces_clicked',{to:'bricklink'});
                const xml=sf.wantedList(compare(design()).missing);
                // Open the page inside the click. Browsers block it after a wait.
                window.open('https://www.bricklink.com/v2/wanted/upload.page','_blank','noopener');
                try {
                    await navigator.clipboard.writeText(xml);
                    say('List copied. On BrickLink, choose “Upload BrickLink XML format” and paste it.');
                } catch {
                    download('studforge-bricklink.xml',xml);
                    say('List downloaded. Open it and paste the text into BrickLink’s XML upload box.');
                }
                return;
            }
            case 'exportBuild': {
                sf.track?.('get_pieces_clicked',{to:'list'});
                const rows=compare(design()).requirements;
                const lines=rows.map(r=>[...r.key.split(':').slice(1),r.qty].join(','));
                return download('studforge-needed.csv',['Part,Color,Quantity',...lines].join('\r\n'));
            }
            case 'requestLine': {
                const line=compare(design()).requirements.find(r=>r.key===key);
                if (!line) throw conflict();
                return enterMarket({kind:'piece',key,qty:line.qty});
            }
            case 'shopBuild':
            case 'wantBuild': {
                const {requirements}=compare(design());
                if (!requirements.length) throw conflict();
                sf.track?.('get_pieces_clicked',{to:action==='shopBuild'?'listings':'bounty'});
                if (action==='shopBuild') {
                    await enterMarket();
                    return market.shop(requirements);
                }
                return enterMarket({kind:'gaps',parts:requirements});
            }
            case 'market': return enterMarket();
            case 'reservedOffers': await enterMarket(); return market.act('folder','reserved');
            case 'sellCopy': return enterMarket({kind:'copy',id:key});
            case 'sellLot': return enterMarket({kind:'lot',id:key});
            case 'wantKit': return enterMarket({kind:'kit',id:key});
            case 'wantPiece': return enterMarket({kind:'piece',key});
            case 'wantGaps': return enterMarket({kind:'gaps',ids:[key]});
            case 'wantList': return enterMarket({kind:'gaps',ids:[...chosen]});
            case 'close': modal.close(); break;
            case 'layout':
                layout = key;
                preference('layout', layout);
                for (const b of view.querySelectorAll('[data-act=layout]')) b.setAttribute('aria-pressed',b.dataset.arg===layout);
                view.querySelector('#stock-list').classList.toggle('stock-visual', layout==='grid');
                break;
            case 'undo': {
                const undoPhoto=lastPhoto?.revision===db.revision?lastPhoto:null;
                await db.undo();
                if(undoPhoto) photoHistory.get(undoPhoto.owner)?.delete(undoPhoto.stamp);
                lastPhoto=null;
                pending = null;
                refresh();
                if (page === 'check' && current()) go('check',selected);
                else go(page === 'loose' ? 'loose' : 'sets');
                say('Last change undone · ' + db.label);
                break;
            }
            case 'returns': go('check',selected); filter = 'return'; paintList(); break;
            case 'returnItem': returnKey = key; go('returnItem',selected); break;
            case 'selectAll':
            case 'selectNone':
                chosen = new Set(action === 'selectAll' ? openShortages().map(c=>c.id) : []);
                updateSelection();
                break;
            case 'morePicks':
                pickLimit += 100;
                view.querySelector('#stock-picks').innerHTML = pickRows();
                showPhotos(view.querySelector('#stock-picks'));
                break;
            case 'reviewFill': confirmPicks(true); break;
            case 'cancelFill': confirmPicks(false); break;
            case 'fill': {
                const n = plan.available;
                const ids = new Set(chosen);
                await save(d => fillSelected(d,catalog,ids,available(d)),'sets');
                say(`Moved ${fmt(n)} ${n===1?'item':'items'} from loose stock`);
                break;
            }
            case 'shoppingCSV': download('studforge-shopping.csv',shoppingCSV(plan)); break;
            case 'toggleGap': {
                const required = catalog.manifest(selected).requirements[key];
                changeGap(key,partial.missing[key] === required ? 0 : required);
                paintList();
                break;
            }
            case 'savePartial': {
                const invalid = view.querySelector('[data-gap]:invalid');
                if (invalid) { invalid.reportValidity(); return; }
                const v = catalog.manifest(selected);
                let id;
                await save(d => { id = addPartial(d,v,partial.missing,partial.bin,partial.condition).id; },'check',()=>id);
                break;
            }
            case 'passkeyLogin':
            case 'passkeyCreate':
                return switchAccount(action==='passkeyCreate'
                    ? await api.passkey('register',view.querySelector('#stock-invite')?.value.trim())
                    : await api.passkey('login'));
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
            case 'more': limit += 100; if(page==='match') repaint(); else paintList(); break;
            case 'show': modal.close(); await sf.reference.load(previews.get(key)); break;
            case 'back': go(['find','builds','editCopy'].includes(previous) ? previous : 'sets', previous === 'editCopy' ? lastCopy : ''); break;
            case 'assemble': {
                const version = catalog.manifest(selected);
                let id;
                await save(d => {
                    id = addCopy(d,version).id;
                    transfer(d,catalog,id,undefined,available(d));
                },'check',() => id);
                break;
            }
            case 'move': await save(d => transfer(d,catalog,selected,key,available(d))); break;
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
                download(copy.number + '-' + action + '.csv', shortageCSV(available(),catalog,copy,action === 'short'));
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
                go(action,action === 'editCopy' ? key || selected : key);
        }
    }
    let lastCopy;
    function updateSelection() {
        const scroll = view.scrollTop;
        pickLimit = 60;
        paint();
        view.querySelector('#stock-selection').open = true;
        view.scrollTop = scroll;
    }
    modal.addEventListener('cancel', e => {
        if (busy || (page==='scan' && !scanner.discard()) || (page==='market' && !market.discard()) || (page==='partial' && partial && Object.keys(partial.missing).length && !confirm('Discard this unsaved missing list?'))) e.preventDefault();
    });
    modal.addEventListener('keydown', e => {
        e.stopPropagation();
        if (e.key === 'Enter' && (e.target.dataset.count || e.target.dataset.gap)) e.target.blur();
    });
    modal.addEventListener('click', e => {
        if(page==='scan' && e.target.id==='scan-tray' && scanner.marking())
            return guarded(()=>scanner.mark(e));
        const target = e.target.closest('[data-act]');
        if (target?.dataset.act === 'inspect') {
            if (!busy) openInspection(target.dataset.arg, !!target.closest('#stock-list'));
        } else if (target) guarded(() => act(target.dataset.act,target.dataset.arg));
    });
    modal.addEventListener('close', () => { if (wholePage) { window.top.location.href='/studforge/app'; return; } scanner?.clear(); membershipPanel.reset(); if(page==='account' || page==='market' || page==='scan') view.replaceChildren(); pending = email = partial = chosen = plan = null; market.clear(); });
    view.addEventListener('input', e => {
        if(page==='scan') return scanner.input(e.target);
        if (e.target.id === 'stock-search') { query = e.target.value; limit = 60; paintList(); }
        const t = e.target;
        if (t.dataset.gap) {
            if (!t.checkValidity()) {
                say('Enter a whole count from 0 to ' + t.max + '.',true);
                view.querySelector('[data-act="savePartial"]').disabled = true;
                return;
            }
            say();
            changeGap(t.dataset.gap,t.valueAsNumber);
            const b = t.closest('.stock-end').querySelector('button');
            b.textContent = t.valueAsNumber===Number(t.max)?'Clear':'All';
            b.classList.toggle('stock-marked', t.valueAsNumber===Number(t.max));
        }
    });
    view.addEventListener('change', e => {
        const t = e.target;
        if (page==='scan') {
            if(t.id==='scan-camera'||t.id==='scan-file') {
                const file=t.files[0];
                t.value='';
                return guarded(()=>scanner.load(file));
            }
            if(t.id==='scan-scale') return guarded(()=>scanner.act('scale',t.value));
            if(t.name==='condition'||t.name==='bin') scanner.input(t);
            return;
        }
        if (t.id === 'stock-version' || t.id === 'stock-other') {
            const expanded = view.querySelector('#stock-diff')?.open;
            const bin = view.querySelector('[name=bin]').value, condition = view.querySelector('[name=condition]').value;
            if (t.id==='stock-version') { otherVersion = selected; selected = t.value; color = ''; }
            else otherVersion = t.value;
            paint();
            view.querySelector('[name=bin]').value = bin;
            view.querySelector('[name=condition]').value = condition;
            if (expanded) view.querySelector('#stock-diff').open = true;
        }
        if (t.dataset.choose) {
            if (t.checked) chosen.add(t.dataset.choose);
            else chosen.delete(t.dataset.choose);
            updateSelection();
        }
        if (t.dataset.gap && !t.checkValidity()) {
            say('Invalid count. Restored the last valid quantity.',true);
            t.value = partial.missing[t.dataset.gap] || 0;
            draftSummary();
        }
        if (t.id === 'stock-filter' || t.id === 'stock-color') {
            const byColor = t.id === 'stock-color';
            if (byColor) color = t.value;
            else filter = t.value;
            if (color && filter === 'figures') {
                if (byColor) view.querySelector('#stock-filter').value = filter = 'all';
                else view.querySelector('#stock-color').value = color = '';
            }
            limit = 60;
            paintList();
        }
        if (t.id === 'stock-file') guarded(() => preview(t.files[0]));
        if (t.dataset.count) {
            if (!t.checkValidity()) { say('Enter a whole count from 0 to ' + t.max + '.',true); paintList(); }
            else guarded(() => setCount(t.dataset.count, t.valueAsNumber));
        }
    });
    view.addEventListener('submit', e => {
        e.preventDefault();
        const form = e.target;
        if (form.id==='handoff-form' || form.id==='counter-form') return guarded(() =>
            market.act(form.id==='handoff-form'?'dispatchOffer':'counterOffer',Object.fromEntries(new FormData(form))));
        if (form.id === 'test-parcel') return guarded(() => market.act('testQuote',Object.fromEntries(new FormData(form))));
        if (form.id === 'offer-form') return guarded(() => market.act('reviewOffer',Object.fromEntries(new FormData(form))));
        if (form.id === 'market-form') return guarded(() => market.preview(form));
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
                if (e.submitter?.value === 'partial') {
                    partial = {bin,condition,missing:{}};
                    go('partial',selected);
                    return;
                }
                const full = e.submitter?.value === 'full';
                let id;
                await save(d => { id = addCopy(d, catalog.manifest(selected), full, bin, condition).id; },full?'reward':'check',() => full?selected:id);
                sf.track?.('set_claimed',{complete:full});
            }
            if (form.id === 'stock-move') {
                if (!bin) throw new Error('Choose a destination bin.');
                if (page==='returnItem') await save(d=>returnToBin(d,selected,returnKey,Number(f.qty),bin),'check',selected);
                else await save(d=>moveBin(d,selected,Number(f.qty),bin),'loose');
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
    sf.collection = { open, compare,
        async audit(model) {
            await loadCatalog();
            return matchBuild(model,new Map(),catalog,sf.buy.unitPrice);
        },
        palette:() => vaultPalette(pool() || []), owns:id => owned.has(physicalSet(id)) };
    sf.on('home',() => {if(db) paintPanel();});
    launcher.onclick = () => open();
    const accountButton=document.getElementById('home-account');
    if (accountButton) accountButton.onclick=()=>open(undefined,'account');
    document.getElementById('btn-market').onclick = () => open(undefined,true);
    sf.on('model', paintPanel);
    paintPanel();
    // Restore the library badges without downloading the catalog on initial load.
    device = deviceStorage();
    const address = new URLSearchParams(location.search), wanted = address.get('inventory'), side = address.get('market');
    if (wanted==='scan') open(undefined,'scan');
    else if (wanted) open(undefined,{page:wanted==='find'?'find':wanted==='builds'?'builds':'overview'});
    else if (side) open(undefined,['sell','want'].includes(side) ? {market:side,want:(address.get('want')||'').slice(0,100)} :
        address.has('listing') ? {market:'browse',id:address.get('listing')} : address.has('bounty') ? {market:'board',id:address.get('bounty')} : true);
    api.status().then(session => {
        if (!db) accessLabel(session);
        return session.owner ? api.storage(session.owner).read() : device.read();
    })
    .then(async ({stock:s,reserved}) => {
        if (!db && Array.isArray(s?.copies)) {
            owned = new Set(s.copies.map(c => c.number));
            if (owned.size) sf.emit('library:change');
            if (s.lots?.length) {
                await loadCatalog();
                if (db || modal.open) return;
                checkCollection(s,catalog);
                restoredPool = loosePool(forPlanning(s,reserved));
                paintPanel();
                sf.buy?.refresh();
            }
        }
    }).catch(() => { /* Show a storage error if the collector opens the dialog. */ });
}
if (window.studForge) init();
else document.addEventListener('studforge:ready', init, {once:true});
