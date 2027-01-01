// StudForge core: forging, the parts list, the canvas controls, the app shell, and the small
// platform feature modules plug into.
//
// The shell has a home screen, two places, and the canvas:
//   HOME       the kit library, full screen. Every visit without a share link opens on it; picking a kit (or describing
//              one) opens the workshop. ← Kits in the header comes back to it. The viewer sleeps while it shows.
//   MAKE       the create bar (desktop) / the Make sheet (phones): the prompt, the engine picker, suggestions,
//              and the "start from" sources (the library and mosaics) features add.
//   CANVAS     the model, view tools, and one dock: Build it or the step controls, the explode slider, Parts and
//              "Do I have this?".
//   WORKBENCH  a drawer (a bottom sheet on phones) with two tabs, build and parts. The style, learn and checks
//              groups are folded at the foot of the build tab.
//
// Features (instructions, tweaks, gallery, studio, buying help, the AI idea service...) live in their own
// files, loaded after this one. They use:
//
//   studForge.forge(prompt, variant, opts)   forge an idea (opts: see BrickGenerator.generateFromPrompt)
//   studForge.reforge(patch)                 the current idea again with changed opts, e.g. { colors: { roof: 'BLUE' } }
//   studForge.model / .state                 the current model and { prompt, variant, opts }
//   studForge.on(evt, fn)                    'model' | 'step' | 'explode' | 'forging' | 'panel' (tab id) | 'section'
//                                            (section id) | 'engine' (engine id) | 'source' (source id or null) | 'make' (open?)
//   studForge.registerPanel({ id, title, group, order, render(el) })
//                                            a section in a workbench tab (group: 'build' | 'parts' | 'style' | 'learn');
//                                            render fills `el` (class panel-body). Lower `order` comes first (the core
//                                            parts list is 50, the build tab's model header is 0). Returns { body, section, show }.
//   studForge.showPanel(id)                  open a tab ('build'...) or the tab holding section `id`, scrolled to it;
//                                            also 'make' or a source id
//   studForge.addSource({ id, icon, label, hint, order, render(el), open })
//                                            a "start from" source in Make (library, mosaic). Returns { body, show }.
//                                            With `open`, picking it calls open() instead of showing a panel in Make.
//   studForge.openHome() / .closeHome()      show / leave the home screen (the kit library); .isHome; #home-library
//                                            is where the library renders; 'home' event (open?)
//   studForge.showSource(id) / .closeMake()  open Make on a source's panel / close Make
//   studForge.registerEngine({ id, icon, label, hint, order })
//                                            a choice in the engine picker (the core has 'quick'). Returns { setLocked(bool) }.
//   studForge.engine / .setEngine(id)        the chosen engine (remembered on this browser)
//   studForge.shareItem({ id, icon, label, hint, order, onClick })   an item in the header Share menu
//   studForge.headerAction(el)               a button in the header next to Share (Save)
//   studForge.summarySlot(el)                an extra bit of the header's model summary (the price)
//   studForge.widget(el)                     a view tool on the canvas (spin, parts layout); on phones it joins the dock
//   studForge.dock(el)                       legacy: an item in the ⋯ menu
//   studForge.toast(text)                    a short status message
//   studForge.isPhone()                      the phone layout is showing
//   studForge.viewer / .generator / .bom     the 3D viewer, the generator, the current parts list
document.addEventListener('DOMContentLoaded', () => {
    // Capture shared links before gallery.js updates the address for the first model.
    const initialSearch = location.search;
    // Inside the portfolio's desktop window the window chrome carries the way back; the /studforge page embeds the app
    // full screen with ?standalone=1, so the app keeps its own back link (which leaves the frame: target _top).
    if (window.self !== window.top && !/[?&]standalone=1\b/.test(location.search)) document.body.classList.add('in-iframe');

    let viewer;
    try {
        viewer = new window.StudForgeViewer('viewport-3d');
    } catch (error) {
        document.body.classList.add('home-open','booting','no-renderer');
        const message = document.getElementById('boot-error');
        message.hidden = false;
        message.textContent = 'The 3D workshop could not start. Turn on WebGL or try another browser. ';
        const retry = document.createElement('button');
        retry.textContent = 'Try again';
        retry.onclick = () => location.reload();
        message.append(retry);
        console.error('StudForge viewer', error);
        return;
    }
    if (document.body.classList.contains('booting')) document.body.classList.remove('booting','home-open');
    const pieceImages = new window.StudForgePieceImages(viewer);
    const generator = new window.BrickGenerator();
    const $ = (id) => document.getElementById(id);
    const store = {
        get(k) { try { return localStorage.getItem(k); } catch { return null; } },
        set(k, v) { try { localStorage.setItem(k, v); } catch { /* private mode */ } },
    };

    let currentModel = null;
    let bomParts = [];
    const state = { prompt: '', variant: 0, opts: {} };
    const listeners = {};
    const on = (evt, fn) => { (listeners[evt] = listeners[evt] || []).push(fn); return () => { listeners[evt] = listeners[evt].filter((f) => f !== fn); }; };
    // emit returns true when any listener returned true ("handled"), so core fallbacks can step aside.
    const emit = (evt, ...args) => { let handled = false; for (const fn of listeners[evt] || []) { try { if (fn(...args) === true) handled = true; } catch (e) { console.error(`studForge ${evt} listener`, e); } } return handled; };

    const promptInput = $('input-prompt'), btnGenerate = $('btn-generate'), btnSurprise = $('btn-surprise'), inspoContainer = $('inspo-pills');
    const modelTitle = $('model-title'), modelDesc = $('model-desc'), modelBadge = $('model-badge'), modelPieceCount = $('model-piece-count'), modelStepCount = $('model-step-count'), modelEstTime = $('model-est-time'), modelDims = $('model-dims');
    const explodeSlider = $('slider-explode'), explodeVal = $('val-explode'), stepSlider = $('slider-step'), stepVal = $('val-step'), stepHint = $('val-step-hint');
    const bomTableBody = $('bom-table-body');
    const body = document.body;
    body.classList.add('no-model');   // until the first model shows: the kit-only controls stay hidden

    const SURPRISES = ['haunted lighthouse', 'giant purple octopus', 'cozy bakery with a garden', 'steampunk airship', 'neon cyberpunk arcade cabinet', 'red fire truck', 'medieval watchtower', 'tropical island with a hut', 'green t-rex', 'white space shuttle', 'pink cupcake', 'a knight with a shield', 'winter cabin in the snow', 'yellow school bus', 'blue whale', 'royal throne', 'pirate galleon', 'desert pyramid', 'moon lander', 'orange tractor', 'christmas tree', 'black police car', 'a cat', 'volcano', 'retro flying saucer', 'golden trophy', 'bonsai tree', 'tie fighter', 'a cheeseburger', 'pagoda shrine'];

    const phoneMQ = window.matchMedia('(max-width: 767px)');
    const drawerMQ = window.matchMedia('(min-width: 768px)');
    const isPhone = () => phoneMQ.matches;
    const isDrawer = () => drawerMQ.matches;

    const el = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; };
    const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    /** Insert `node` into `parent` keeping children sorted by data-order. */
    const insertOrdered = (parent, node, order) => {
        node.dataset.order = String(order);
        const after = [...parent.children].find((c) => c.dataset.order != null && Number(c.dataset.order) > order);
        parent.insertBefore(node, after || null);
    };

    /* ── toast ────────────────────────────────────────────────── */
    let toastTimer = 0;
    const toast = (text, ms = 2200) => { const t = $('sf-toast'); t.textContent = text; t.classList.add('on'); clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('on'), ms); };

    /* ── menus (Share, ⋯, source, engine, view) ──────────────── */
    const menus = [...document.querySelectorAll('.sf-menu')];
    const closeMenus = (except) => { for (const m of menus) if (m !== except && m.classList.contains('open')) { m.classList.remove('open'); const b = m.querySelector(':scope > button'); if (b) b.setAttribute('aria-expanded', 'false'); } };
    for (const m of menus) {
        const btn = m.querySelector(':scope > button');
        btn.addEventListener('click', (e) => {
            e.stopPropagation();
            const open = !m.classList.contains('open');
            closeMenus(m);
            m.classList.toggle('open', open); btn.setAttribute('aria-expanded', String(open));
            if (open && m.id !== 'source-menu') closeCreatePop();
        });
        // Picking an item closes the menu (sliders and other controls inside a popover do not).
        m.querySelector('.sf-menu-list').addEventListener('click', (e) => { if (e.target.closest('.sf-menu-item')) closeMenus(); });
    }
    document.addEventListener('click', (e) => { if (!e.target.closest('.sf-menu')) closeMenus(); });

    const menuItem = ({ label, hint }) => el('button', 'sf-menu-item', `<span class="mi-text">${esc(label)}${hint ? `<small>${esc(hint)}</small>` : ''}</span>`);

    /* ── workbench tabs and sections ──────────────────────────── */
    const TABS = ['build', 'parts'];
    // Secondary groups live folded at the foot of the Build tab.
    const FOLDED = ['style', 'learn', 'checks'];
    const QUIET = new Set(['build-notes', 'virtual-test-bench']);
    const tabs = $('side-tabs'), panels = $('side-panels'), bench = $('bom-card');
    let currentTab = TABS.includes(store.get('studforge.tab')) ? store.get('studforge.tab') : 'build';
    const tabScroll = (tab) => $(`tab-${FOLDED.includes(tab) ? 'build' : tab}`).querySelector('.tab-scroll');
    const groupRoot = (group) => FOLDED.includes(group) ? $(`group-${group}`) : tabScroll(group);
    const sectionTab = {};   // section id → tab

    // Phones: the workbench is a bottom sheet with three heights. Tablets: a drawer over the canvas.
    let sheet = 'peek';
    let homeOpen = false;
    const setSheet = (s) => {
        sheet = s; body.dataset.sheet = s;
        paintDockButtons();
        requestAnimationFrame(updateDockCover);
    };
    const benchShowing = () => isPhone() ? sheet !== 'peek' : body.classList.contains('bench-open');
    function paintDockButtons() {
        const showing = !homeOpen && benchShowing();
        $('dock-parts').setAttribute('aria-expanded', String(showing && currentTab === 'parts'));
        $('val-step').setAttribute('aria-expanded', String(showing && currentTab === 'build'));
    }
    const setBenchOpen = (open) => {
        body.classList.toggle('bench-open', open);
        paintDockButtons();
        requestAnimationFrame(updateDockCover);
    };
    /** Open a tab from the dock, or put it away when it is already the one showing. */
    const toggleTab = (tab) => {
        if (benchShowing() && currentTab === tab) { if (isPhone()) setSheet('peek'); else setBenchOpen(false); }
        else showTab(tab);
    };

    const showTab = (tab, { reveal = true } = {}) => {
        if (FOLDED.includes(tab)) { $(`group-${tab}`).open = true; tab = 'build'; }
        if (!TABS.includes(tab)) return;
        currentTab = tab; store.set('studforge.tab', tab);
        for (const t of tabs.querySelectorAll('.side-tab')) { const onT = t.dataset.tab === tab; t.classList.toggle('on', onT); t.setAttribute('aria-selected', String(onT)); }
        for (const p of panels.querySelectorAll('.side-panel')) p.classList.toggle('on', p.dataset.tab === tab);
        if (reveal) {
            if (isPhone()) { closeMake(); if (sheet === 'peek') setSheet('half'); else setSheet(sheet); }
            else if (isDrawer()) setBenchOpen(true);
        }
        paintPeek();
        emit('panel', tab);
    };
    tabs.addEventListener('click', (e) => {
        const t = e.target.closest('.side-tab'); if (!t) return;
        showTab(t.dataset.tab);
    });
    $('btn-bench-close').addEventListener('click', () => {
        const back = currentTab === 'parts' ? $('dock-parts') : $('val-step');
        if (isPhone()) setSheet('peek'); else setBenchOpen(false);
        if (back.offsetParent) back.focus();
    });
    $('dock-parts').addEventListener('click', () => toggleTab('parts'));
    $('val-step').addEventListener('click', () => toggleTab('build'));

    // Legacy panels (registered without a group) land where the new layout puts them.
    const LEGACY_GROUP = { steps: 'build', instructions: 'build', buy: 'parts', parts: 'parts', tweaks: 'style', studio: 'style', realsets: 'learn', gallery: 'make', mosaic: 'make' };
    const registerPanel = ({ id, title, group, order, render }) => {
        group = QUIET.has(id) ? 'checks' : group || LEGACY_GROUP[id] || 'learn';
        if (group === 'make') { const src = addSource({ id, label: String(title || id).replace(/^\S+\s/, ''), icon: String(title || '').split(' ')[0], render }); return { body: src.body, section: src.body, show: src.show }; }
        const sec = el('section', 'bench-sec'); sec.id = `panel-${id}`;
        if (title) sec.appendChild(el('h4', 'bench-h', esc(title)));
        const b = el('div', 'panel-body'); sec.appendChild(b);
        insertOrdered(groupRoot(group), sec, order == null ? 100 : order);
        sectionTab[id] = group;
        if (render) render(b);
        return { body: b, section: sec, show: () => showPanel(id) };
    };
    sectionTab.parts = 'parts';

    /** A tab, a section (opens its tab and scrolls to it), 'make', or a source. */
    function showPanel(id) {
        if (id === 'make') { openMake(); return; }
        if (sources[id]) { showSource(id); return; }
        if (TABS.includes(id) || FOLDED.includes(id)) { showTab(id); return; }
        const tab = sectionTab[id]; if (!tab) return;
        showTab(tab);
        const sec = $(`panel-${id}`);
        if (sec) {
            const sc = tabScroll(tab);
            requestAnimationFrame(() => { sc.scrollTo({ top: Math.max(0, sec.offsetTop - sc.offsetTop - 6), behavior: 'smooth' }); });
            sec.classList.remove('flash'); void sec.offsetWidth; sec.classList.add('flash');
        }
        emit('section', id);
    }

    /* ── header: Share menu, actions, summary, ⋯ ───────────────── */
    const shareItem = ({ id, icon, label, hint, order = 100, onClick }) => {
        const it = menuItem({ icon, label, hint }); if (id) it.id = `share-${id}`; it.type = 'button';
        it.addEventListener('click', (e) => { if (onClick) onClick(e); });
        insertOrdered($('share-list'), it, order);
        return it;
    };
    const headerAction = (node) => { $('head-actions').appendChild(node); return node; };
    const summarySlot = (node) => { $('summary-slot').appendChild(node); return node; };
    /** Legacy dock(): the control goes into the ⋯ menu instead of a chip row. */
    const dock = (node) => { $('more-extra').appendChild(node); node.classList.add('more-extra-item'); return node; };
    const widget = (node) => { $('viewport-widgets').appendChild(node); return node; };
    $('model-summary').addEventListener('click', () => showTab('build'));

    /* ── Make: sources, engines, suggestions ──────────────────── */
    const createBar = $('create-bar'), createPop = $('create-pop');
    const sources = {};
    let activeSource = null;
    const openCreatePop = () => { if (!isPhone()) createBar.classList.add('pop-open'); };
    const closeCreatePop = () => { createBar.classList.remove('pop-open'); if (!isPhone() && activeSource) setSource(null); };
    const setSource = (id) => {
        activeSource = id && sources[id] ? id : null;
        $('cp-home').hidden = !!activeSource; $('cp-source').hidden = !activeSource;
        for (const s of Object.values(sources)) s.body.hidden = s.id !== activeSource;
        if (activeSource) { const s = sources[activeSource]; $('cp-source-title').textContent = s.label; }
        createBar.classList.toggle('has-source', !!activeSource);
        emit('source', activeSource);
    };
    function openMake(source) {
        closeMenus();
        if (homeOpen) closeHome();
        if (!currentModel) modelTitle.innerText = 'Make something';
        createBar.classList.add('tools-open');
        if (isPhone()) { body.classList.add('make-open'); setSheet(sheet); }
        setSource(source || null);
        openCreatePop();
        emit('make', true);
    }
    function closeMake() {
        const was = makeIsOpen();
        body.classList.remove('make-open');
        createBar.classList.remove('pop-open','tools-open');
        if (activeSource) setSource(null);
        if (isPhone()) setSheet(sheet);
        if (was) emit('make', false);
        // Nothing to look at yet (Make opened from the home screen and closed without forging): back home.
        if (was) setTimeout(() => { if (!currentModel && !homeOpen && !makeIsOpen() && !kitPending()) openHome(); }, 0);
    }
    const showSource = (id) => { if (sources[id] && sources[id].open) { closeMake(); sources[id].open(); return; } openMake(id); };
    const addSource = ({ id, icon = '•', label, hint = '', order = 100, render, open }) => {
        const b = el('div', 'source-body'); b.dataset.source = id; b.hidden = true;
        $('cp-source-body').appendChild(b);
        const tile = el('button', 'start-tile', `<span class="st-label">${esc(label)}</span>${hint ? `<small>${esc(hint)}</small>` : ''}`); tile.type = 'button';
        tile.addEventListener('click', (e) => { e.stopPropagation(); showSource(id); });
        insertOrdered($('start-tiles'), tile, order);
        const item = menuItem({ icon, label, hint }); item.type = 'button';
        item.addEventListener('click', () => showSource(id));
        insertOrdered($('source-list'), item, order);
        sources[id] = { id, icon, label, body: b, open };
        if (render) render(b);
        return { body: b, show: () => showSource(id) };
    };
    // The built-in source: describing an idea is the bar itself.
    (() => {
        const item = menuItem({ label: 'Describe it', hint: 'Type an idea and build it' }); item.type = 'button';
        item.addEventListener('click', () => { closeCreatePop(); promptInput.focus(); });
        insertOrdered($('source-list'), item, 0);
    })();
    $('btn-source-back').addEventListener('click', (e) => { e.stopPropagation(); setSource(null); });
    function newDesign() {
        if (!window.studForge.ai) return openMake();
        closeMake();
        window.studForge.ai.start('custom');
    }
    $('new-design').addEventListener('click', newDesign);
    $('close-tools').addEventListener('click', closeMake);
    $('btn-make-close').addEventListener('click', () => closeMake());
    $('btn-library-close').addEventListener('click', () => closeMake());
    // Suggestions open when the prompt is focused and empty or unchanged.
    promptInput.addEventListener('focus', () => { if (!isPhone() && (!promptInput.value.trim() || promptInput.value.trim() === state.prompt)) openCreatePop(); });
    promptInput.addEventListener('input', () => { if (!isPhone() && !activeSource) createBar.classList.toggle('pop-open', !promptInput.value.trim()); });
    document.addEventListener('pointerdown', (e) => { if (!isPhone() && createBar.classList.contains('pop-open') && !e.target.closest('#create-bar, .sfg-toast')) closeCreatePop(); });

    // The built-in generator runs locally. The OpenAI designer adds custom builds.
    const engines = {};
    let engine = store.get('studforge.engine') || 'quick';
    const paintEngine = () => {
        const e = engines[engine] || engines.quick;
        $('btn-engine').innerHTML = `<span class="cs-label">${esc(e.short || e.label)}${e.locked ? ' · Locked' : ''}</span><span class="car">▾</span>`;
        for (const it of $('engine-list').children) it.classList.toggle('on', it.dataset.engine === engine);
        createBar.dataset.engine = engine;
    };
    const registerEngine = ({ id, icon, label, short, hint, tiny, order = 100 }) => {
        // `tiny` is the hint on the phone's three-way switch, where there is room for two or three words.
        const it = el('button', 'sf-menu-item engine-item', `<span class="mi-text"><span class="en-name">${esc(short || label)}</span><span class="en-long">${esc(label)}</span>${hint ? `<small class="en-hint">${esc(hint)}</small>` : ''}${tiny ? `<small class="en-tiny">${esc(tiny)}</small>` : ''}</span>`);
        it.type = 'button'; it.dataset.engine = id;
        it.addEventListener('click', () => setEngine(id));
        insertOrdered($('engine-list'), it, order);
        engines[id] = { id, icon, label, short, hint, locked: false, item: it };
        paintEngine();
        return { setLocked(v) { engines[id].locked = !!v; it.classList.toggle('locked', !!v); paintEngine(); } };
    };
    function setEngine(id) {
        if (!engines[id]) id = 'quick';
        const changed = id !== engine;
        engine = id; store.set('studforge.engine', id); paintEngine();
        if (changed || id !== 'quick') emit('engine', id);
    }
    registerEngine({ id: 'quick', label: 'Quick', hint: 'Use a built-in design on this device', tiny: 'Local · instant', order: 0 });
    if (!engines[engine]) engine = 'quick';

    /* ── suggestions (the inspiration models) ─────────────────── */
    function populateInspirations() {
        inspoContainer.innerHTML = '';
        window.INSPIRATION_MODELS.forEach((m) => {
            const pill = el('button', 'inspo-pill', `<span>${m.icon}</span> <span>${esc(m.name)}</span>`); pill.type = 'button';
            pill.addEventListener('click', () => {
                promptInput.value = m.prompt;
                if(window.studForge.ai?.previewLocal?.(m.prompt)) return;
                forge(m.prompt, 0, {}); pill.classList.add('active'); forgeLabel(); closeMake();
            });
            inspoContainer.appendChild(pill);
        });
        const surprise = el('button', 'inspo-pill surprise-pill', '<span>Surprise me</span>'); surprise.type = 'button';
        surprise.addEventListener('click', () => btnSurprise.click());
        inspoContainer.appendChild(surprise);
    }

    /* ── forging ──────────────────────────────────────────────── */
    const heads=$('kc-heads');
    const roster=$('kc-roster'), picker=$('kc-player');
    const shell=heads.querySelector('[data-head="shell"]');
    for(const {id, name, number} of [{id:'brick',name:'Brick kit'}, ...(window.StudForgeGridiron?.players || [])]){
        const button=document.createElement('button');
        button.type='button';
        button.dataset.head=id;
        button.textContent=name;
        if(number){
            const badge=document.createElement('span');
            badge.textContent=number;
            button.prepend(badge);
        }
        roster.append(button);
        picker.add(new Option(number ? name+' #'+number : 'Pick player', id));
    }
    async function changePlayer(choice){
        const m=currentModel;
        if(!choice || m?.id!=='gridiron'||heads.getAttribute('aria-busy')==='true')return;
        const toggle=choice==='shell';
        const player=toggle ? m.player : window.StudForgeGridiron.players.find(p=>p.id===choice);
        const variant=player ? player.variant + Number(toggle ? !m.fitted : m.fitted) : 0;
        if(variant===state.variant)return;
        if(window.studForge.studio?.trayOn||window.studForge.studio?.transitioning){
            toast('Return to the assembled player first.');return;
        }
        heads.setAttribute('aria-busy','true');
        picker.disabled=true;
        try { await forge(m.prompt, variant); }
        finally {
            heads.removeAttribute('aria-busy');
            picker.disabled=false;
        }
    }
    heads.addEventListener('click',event=>changePlayer(event.target.closest('button')?.dataset.head));
    picker.addEventListener('change',async ()=>{
        await changePlayer(picker.value);
        picker.value=currentModel?.player?.id || 'brick';
    });
    on('model',m=>{
        heads.hidden=m.id!=='gridiron';
        picker.value=m.player?.id || 'brick';
        picker.options[0].text=m.player ? 'Brick kit' : 'Pick player';
        for(const button of roster.children){
            button.setAttribute('aria-pressed',String(button.dataset.head===picker.value));
        }
        shell.hidden=!m.resin;
        shell.setAttribute('aria-pressed',String(!!m.fitted));
        shell.textContent=m.fitted?'− Helmet':'+ Helmet';
        shell.title=m.fitted?'Remove the printed helmet':'Fit a printed helmet over the head';
        shell.setAttribute('aria-label',shell.title);
        // The custom sculpt is manually poseable. Keep playback and video off.
        for (const id of ['btn-play-step','share-replay','share-turntable','btn-spin']){
            const el=$(id);if(el)el.hidden=!!m.resin;
        }
    });
    on('studio:tray',on=>{heads.hidden=on||currentModel?.id!=='gridiron';});
    let pendingEquipment = 0;
    // Keep manual changes local to each player while browsing this lineup.
    const playerPoses = new Map();
    async function loadEquipment(prompt, v, opts, token) {
        const model = window.StudForgeGridiron.fromVariant(v);
        if(window.studForge?.studio?.recording) {
            toast('Finish the recording before switching heads.');
            return;
        }
        const ids = [...new Set(model.bricks.filter(b=>!b.custom).map(b => b.partId))];
        const swapping = currentModel?.id===model.id && !homeOpen;
        kitPendingUntil = Date.now() + 20000;
        if (!currentModel) modelTitle.innerText = 'Loading KC Gridiron…';
        else if(!swapping) toast('Loading KC Gridiron…');
        try {
            for (const id of ids) if (BrickBuilder.bakedCache.get(id) === null) BrickBuilder.bakedCache.delete(id);
            await Promise.all([BrickBuilder.preload(ids),window.StudForgeResin.equipment(model)]);
            if (pendingEquipment !== token) return;
            if (!ids.every(id => BrickBuilder.bakedCache.get(id)?.geometry)) throw Error('Missing part');
            if(model.resin) {
                if (window.studForge?.studio?.recording || window.studForge?.studio?.trayOn) {
                    toast('Close parts layout or finish recording to switch heads.');
                    return;
                }
                window.StudForgeResin.register(model.player);
            }
            window.StudForgeResin.dress(model);
            if (!swapping) playerPoses.clear();
            else {
                const stance = window.studForge.articulation?.snapshot();
                if (stance || viewer.currentStep === viewer.maxLayer && !viewer.explodeProgress)
                    playerPoses.set(currentModel.player?.id, stance);
            }
            const orbit=swapping ? {
                // Leave a hand-rotated view alone. Follow the new player's
                // intended viewing angle only when still at the default.
                atHome:Math.abs(viewer.spherical.theta-viewer.home.theta)<1e-5 && Math.abs(viewer.spherical.phi-viewer.home.phi)<1e-5,
                theta:viewer.spherical.theta, phi:viewer.spherical.phi,
                zoom:viewer.explosionBase?.zoom ?? viewer.spherical.radius/viewer.home.radius,
                spread:viewer.explodeProgress, pose:playerPoses.get(model.player?.id),
                step:viewer.currentStep < viewer.maxLayer ? viewer.currentStep : null
            } : null;
            state.prompt = prompt; state.variant = v; state.opts = opts;
            emit('forging', { prompt, variant:v, opts });
            loadBlueprint(model);
            if(orbit){
                if (orbit.pose) window.studForge.articulation.restore(orbit.pose);
                else if (orbit.pose === null) window.studForge.articulation?.setActive(false);
                if (orbit.step!==null) goStep(orbit.step);
                if (!orbit.atHome) {
                    viewer.spherical.theta=orbit.theta;
                    viewer.spherical.phi=orbit.phi;
                }
                viewer.spherical.radius=viewer.home.radius*orbit.zoom;
                if (orbit.spread) setExplode(orbit.spread);
                viewer.updateCameraPosition();
            }
            return model;
        } catch (e) {
            if (pendingEquipment !== token) return;
            if (!currentModel) openHome();
            toast('Some football pieces could not load. Check your connection and try again.');
        } finally {
            if (pendingEquipment === token) kitPendingUntil = 0;
        }
    }
    function forge(prompt, v = 0, opts = {}) {
        pendingEquipment++;
        if (window.StudForgeGridiron?.matches(prompt) && !opts.blueprint) return loadEquipment(prompt, v, opts, pendingEquipment);
        document.querySelectorAll('.inspo-pill').forEach((p) => p.classList.remove('active'));
        if(opts.fasteners===undefined) opts={...opts,fasteners:2};
        emit('forging', { prompt, variant: v, opts });
        const model = generator.generateFromPrompt(prompt, v, opts);
        state.prompt = prompt; state.variant = v; state.opts = opts;
        loadBlueprint(model);
        return model;
    }
    /** The current idea again with some options changed (colours, scale, features); `null` clears a key. */
    function reforge(patch = {}) {
        const o = state.opts || {};
        const merged = {
            ...o,
            colors: { ...(o.colors || {}), ...(patch.colors || {}) },
            features: { ...(o.features || {}), ...(patch.features || {}) },
            scale: patch.scale === undefined ? o.scale : patch.scale,
            brief: patch.brief === undefined ? o.brief : patch.brief,
        };
        for (const k of Object.keys(merged.colors)) if (merged.colors[k] == null) delete merged.colors[k];
        for (const k of Object.keys(merged.features)) if (merged.features[k] == null) delete merged.features[k];
        if (merged.scale == null) delete merged.scale;
        if (merged.brief == null) delete merged.brief;
        return forge(state.prompt, state.variant, merged);
    }

    function loadBlueprint(model) {
        pendingEquipment++;
        kitPendingUntil = 0;
        stopPlay();
        if (homeOpen) closeHome();
        viewer.sharedPose = false;
        viewer.missingMask = null;
        $('exit-mask').hidden = true;
        currentModel = model;
        body.classList.remove('no-model');
        viewer.loadModel(model);
        modelTitle.innerText = model.name;
        modelDesc.innerText = model.description;
        modelBadge.innerText = model.category;
        modelPieceCount.innerText = `${pieceCount(model)} pcs`;
        modelStepCount.innerText = `${viewer.maxLayer + 1} ${model.stepKind === 'layers' ? 'layers' : 'steps'}`;
        $('btn-export-xml').textContent = ['reference','mechanism'].includes(model.kind) ? 'Download parts list' : 'BrickLink list';
        $('btn-export-xml').title = ['reference','mechanism'].includes(model.kind) ? 'Download this model’s parts using LDraw identifiers' : 'Download a BrickLink Wanted List to buy the bricks';
        modelEstTime.innerText = model.estTime;
        if (modelDims) modelDims.innerText = model.dims ? `${model.dims.w}×${model.dims.d}×${model.dims.h} · ${model.difficulty}` : model.difficulty;
        document.title = `${model.name} | StudForge`;
        setExplode(0);
        setBuilding(false);
        stepSlider.max = viewer.maxLayer; stepSlider.value = viewer.maxLayer;
        showStep(viewer.maxLayer);
        computeBOM(model);
        emit('model', model);
        paintPeek();
    }

    function showStep(step) {
        stepVal.innerText = `${currentModel.stepKind === 'layers' ? 'Layer' : 'Step'} ${step + 1} of ${viewer.maxLayer + 1}`;
        if (stepHint) stepHint.innerText = `+${viewer.stepCount(step)}`;
        if (stepHint && currentModel.stages) stepHint.innerText += ' · ' + currentModel.stages[step];
        const pct = viewer.maxLayer ? (step / viewer.maxLayer) * 100 : 100;
        stepSlider.style.setProperty('--fill', `${pct}%`);
    }

    // The one-line summary on the phone sheet at peek height.
    const peekers = [];
    function paintPeek() {
        const p = $('sheet-peek'); if (!currentModel) return;
        let custom = null;
        for (const fn of peekers) { try { custom = fn(currentTab); } catch { custom = null; } if (custom) break; }
        p.innerHTML = custom || `<span class="pk-main">${currentModel.stepKind === 'layers' ? 'Layer' : 'Step'} ${viewer.currentStep + 1} of ${viewer.maxLayer + 1}</span><span class="pk-sub">+${viewer.stepCount(viewer.currentStep)} pieces · ${pieceCount(currentModel)} in all</span>`;
    }

    /* ── bill of materials ────────────────────────────────────── */
    // A real set's flexible hose is drawn as many short segments (`segment`), but it is one piece: they are not counted.
    const pieceCount = (model) => model.bricks.reduce((n, b) => n + (b.segment ? 0 : 1), 0);
    function computeBOM(model) {
        pieceImages.setModel(model.bricks);
        const partsMap = new Map();
        model.bricks.forEach((b) => {
            if (b.segment) return;
            const key = `${b.partId}_${b.color}`;
            const partInfo = (b.geometryId && window.BrickBuilder.partInfo(b.geometryId)) || window.LEGO_PARTS[b.partId] || window.BrickBuilder.partInfo(b.partId) || { name: b.partName || `Element ${b.partId}`, category: 'Standard' };
            const colorInfo = window.LEGO_COLORS[b.color] || { name: b.color, hex: '#cccccc', blId: 0 };
            if (!partsMap.has(key)) partsMap.set(key, { partId: b.partId, partName: partInfo.name, category: b.custom ? 'Custom' : partInfo.category, colorKey: b.color, colorName: colorInfo.name, colorHex: colorInfo.hex, blColorId: colorInfo.blId, quantity: 0 });
            partsMap.get(key).quantity++;
        });
        bomParts = Array.from(partsMap.values()).sort((a, b) => b.quantity - a.quantity);
        renderBOMTable(bomParts);
    }

    const inspectPiece = $('piece-inspect');
    inspectPiece.addEventListener('keydown', e => e.stopPropagation());
    inspectPiece.addEventListener('close', () => {
        pieceImages.closeInspection();
        $('piece-closeup').replaceChildren();
    });
    async function enlargePiece(p, step) {
        $('piece-name').textContent = p.partName;
        $('piece-description').textContent = `#${p.partId} · ${p.colorName} · ×${p.quantity}${step ? ` · ${currentModel.stepKind === 'layers' ? 'Layer' : 'Step'} ${step}` : ''}`;
        const container = document.createElement('span');
        container.className = 'piece-stage';
        $('piece-closeup').replaceChildren(container);
        pieceImages.prune();
        inspectPiece.showModal();
        const live = await pieceImages.inspect(container, {row:p});
        if (!inspectPiece.open || !container.isConnected) return;
        if (!live) pieceImages.modelImage(container, p, true);
        else if (document.activeElement === inspectPiece.querySelector('[autofocus]')) {
            container.querySelector('canvas')?.focus({preventScroll: true});
        }
    }

    function renderBOMTable(parts) {
        bomTableBody.innerHTML = '';
        pieceImages.prune();
        for (const p of parts) {
            const tr = document.createElement('tr');
            tr.dataset.part = p.partId; tr.dataset.color = p.colorKey;
            tr.innerHTML = `<td><div class="part-preview-cell"><button type="button" class="piece-image" title="Inspect in 3D"><span class="piece-placeholder" aria-hidden="true">3D</span></button><button type="button" class="part-info" title="Inspect in 3D"><span class="part-name"></span><span class="part-meta"></span></button><button type="button" class="part-color"><span class="color-dot"></span><span aria-hidden="true">⇄</span></button></div></td><td class="text-right"><span class="qty-badge">x${p.quantity}</span></td>`;
            tr.querySelector('.part-name').textContent = p.partName;
            tr.querySelector('.part-meta').textContent = `ID: ${p.partId} | ${p.colorName}`;
            tr.querySelector('.color-dot').style.backgroundColor = p.colorHex;
            const image = tr.querySelector('.piece-image');
            image.setAttribute('aria-label', `Inspect ${p.colorName} ${p.partName}`);
            const swap = tr.querySelector('.part-color');
            if (p.category === 'Custom') swap.hidden = true;
            swap.title = `Swap ${p.colorName} everywhere`;
            swap.setAttribute('aria-label', swap.title);
            tr.addEventListener('click', e => {
                if (!e.target.closest('.part-color')) enlargePiece(p);
            });
            bomTableBody.appendChild(tr);
            pieceImages.modelImage(image, p);
        }
        $('total-unique-parts').innerText = `${parts.length} unique elements`;
        $('total-pieces-count').innerText = `${pieceCount(currentModel)} total pieces`;
    }

    /* ── prompt handlers ──────────────────────────────────────── */
    const forgeLabel = () => { if (window.studForge?.ai) { btnGenerate.textContent=engine==='design'?'Design it':'Quick build'; return; } btnGenerate.innerHTML = promptInput.value.trim() === state.prompt && state.prompt ? 'Try another' : 'Build it'; };
    function handleGenerate() {
        const query = promptInput.value.trim();
        if (!query) { promptInput.focus(); return; }
        // The same idea forged again gives a new variation; a new idea starts fresh.
        const same = query === state.prompt;
        const v = same ? state.variant + 1 : 0;
        btnGenerate.disabled = true;
        btnGenerate.innerHTML = 'Building…';
        setTimeout(() => {
            try { forge(query, v, same ? state.opts : {}); }
            finally { btnGenerate.disabled = false; forgeLabel(); }
        }, 60);
    }
    // After any forge from Make, get Make out of the way so the new model shows.
    // (Re-forges from the workbench, like a colour tweak, leave everything where it is.)
    const makeIsOpen = () => createBar.classList.contains('tools-open');
    on('forging', () => { if (!makeIsOpen() && document.activeElement !== promptInput) return; closeMake(); if (isPhone()) setSheet('peek'); promptInput.blur(); });
    btnGenerate.addEventListener('click', handleGenerate);
    promptInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') handleGenerate(); if (e.key === 'Escape') { closeMake(); promptInput.blur(); } });
    promptInput.addEventListener('input', forgeLabel);
    btnSurprise.addEventListener('click', () => {
        const pick = SURPRISES[Math.floor(Math.random() * SURPRISES.length)];
        promptInput.value = pick;
        if(window.studForge.ai?.previewLocal?.(pick)) return;
        forge(pick, Math.floor(Math.random() * 4), {});
        forgeLabel();
    });

    /* ── canvas tools ─────────────────────────────────────────── */
    function setExplode(val, { user = false } = {}) {
        explodeSlider.value = val;
        explodeVal.innerText = `${Math.round(val * 100)}%`;
        explodeSlider.style.setProperty('--fill', `${val * 100}%`);
        $('dock-explode').classList.toggle('on', val > 0);
        viewer.setExplode(val);
        // The slider has three stops you can feel: together, half apart and fully apart.
        const stop = DETENTS.includes(val) ? val : null;
        if (user) {
            if (stop === null ? !(Math.round(val * 50) % 5) : stop !== lastStop) window.studForgeAudio.playRatchetClick();
            if (stop !== null && stop !== lastStop) navigator.vibrate?.(8);
            emit('explode', val);
        }
        lastStop = stop;
    }
    const DETENTS = [0, .5, 1];
    let lastStop = 0, sliding = false, explodeFrame = 0;
    // Arrow keys keep every 2% step. Only a drag is pulled into a stop.
    explodeSlider.addEventListener('pointerdown', () => { sliding = true; cancelAnimationFrame(explodeFrame); });
    for (const name of ['pointerup', 'pointercancel', 'blur']) explodeSlider.addEventListener(name, () => { sliding = false; });
    explodeSlider.addEventListener('input', (e) => {
        const raw = parseFloat(e.target.value), near = sliding && DETENTS.find((d) => Math.abs(d - raw) <= .035);
        setExplode(near === false || near === undefined ? raw : near, { user: true });
    });
    /** Open or close the model over 700ms. A new press, drag or step takes over from where it is. */
    function animateExplode(target, { user = false, duration = 700 } = {}) {
        cancelAnimationFrame(explodeFrame);
        const from = viewer.explodeProgress || 0;
        if (reducedMotion.matches || document.hidden) { setExplode(target, { user }); return; }
        const start = performance.now();
        const tick = (now) => {
            const k = Math.min(1, Math.max(0, now - start) / duration);
            const done = k >= 1;
            setExplode(done ? target : from + (target - from) * (1 - (1 - k) ** 4), { user: user && done });
            if (!done) explodeFrame = requestAnimationFrame(tick);
            else if (!target) window.studForgeAudio.playBrickSnap();
        };
        explodeFrame = requestAnimationFrame(tick);
    }
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

    // A kit opens finished. "Build it" swaps the dock over to its steps, and Done brings the finished model back.
    let building = false;
    function setBuilding(on) {
        building = on;
        body.classList.toggle('building', on);
        $('build-it').hidden = on;
        $('step-scrub').hidden = !on;
        requestAnimationFrame(updateDockCover);
    }
    $('build-it').addEventListener('click', () => {
        stopPlay();
        cancelAnimationFrame(explodeFrame);
        if (viewer.explodeProgress) setExplode(0);
        goStep(0);
        $('btn-next-step').focus({ preventScroll: true });
    });
    $('build-done').addEventListener('click', () => {
        stopPlay();
        const finished = viewer.currentStep >= viewer.maxLayer;
        goStep(viewer.maxLayer);
        setBuilding(false);
        $('build-it').focus({ preventScroll: true });
        if (finished) emit('built', currentModel);
    });
    const goStep = (step) => {
        step = Math.max(0, Math.min(viewer.maxLayer, step));
        if (step < viewer.maxLayer && !building) setBuilding(true); stepSlider.value = step; showStep(step); viewer.setStep(step);
        $('build-done').classList.toggle('dock-primary', step >= viewer.maxLayer);
        emit('step', step); paintPeek();
    };
    stepSlider.addEventListener('input', (e) => { stopPlay(); goStep(parseInt(e.target.value, 10)); });
    $('btn-prev-step').addEventListener('click', () => { stopPlay(); goStep(viewer.currentStep - 1); });
    // A model opens complete (the last step); NEXT from there starts the build at step 1.
    const nextStep = () => goStep(viewer.currentStep >= viewer.maxLayer ? 0 : viewer.currentStep + 1);
    $('btn-next-step').addEventListener('click', () => { stopPlay(); nextStep(); });
    // Play: step through the build from the start (or from where you are), one step at a time.
    let playTimer = 0;
    function stopPlay() { if (playTimer) { clearInterval(playTimer); playTimer = 0; } const b = $('btn-play-step'); if (b) { b.setAttribute('aria-label','Play the build'); b.classList.remove('on'); b.title = 'Play the build'; } }
    $('btn-play-step').addEventListener('click', () => {
        if (playTimer || currentModel?.resin) { stopPlay(); return; }
        if (viewer.currentStep >= viewer.maxLayer) goStep(0);
        const b = $('btn-play-step'); b.setAttribute('aria-label','Pause'); b.classList.add('on'); b.title = 'Pause';
        playTimer = setInterval(() => { if (viewer.currentStep >= viewer.maxLayer) { stopPlay(); return; } goStep(viewer.currentStep + 1); }, 850);
    });

    for (const v of ['iso', 'front', 'top', 'side']) $(`btn-cam-${v}`).addEventListener('click', () => viewer.setPresetView(v));
    $('view-seg').addEventListener('click', (e) => {
        const b = e.target.closest('[data-view]'); if (!b) return;
        viewer.setPresetView(b.dataset.view);
        for (const x of $('view-seg').children) x.classList.toggle('on', x === b);
    });
    // A preset stays marked until the camera is moved by hand.
    viewer.renderer.domElement.addEventListener('pointerdown', () => { for (const x of $('view-seg').children) x.classList.remove('on'); });
    $('btn-cam-reset').addEventListener('click', () => viewer.resetView());
    window.studForgeAudio.isMuted = store.get('studforge.audio') !== 'on';
    const paintAudio = (muted) => { $('btn-audio').innerHTML = `<span class="mi-text">${muted ? 'Turn sound on' : 'Turn sound off'}</span>`; };
    paintAudio(window.studForgeAudio.isMuted);
    $('btn-audio').addEventListener('click', () => {
        const muted = window.studForgeAudio.toggleMute();
        store.set('studforge.audio',muted?'off':'on');
        paintAudio(muted);
    });
    $('btn-keys').addEventListener('click', () => toast('← → steps · E explode · R reset · / new idea · Esc close', 4200));

    /* ── keyboard ─────────────────────────────────────────────── */
    document.addEventListener('keydown', (e) => {
        const t = e.target, typing = t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable);
        if (document.querySelector('dialog[open]')) return;
        if (e.key === 'Escape') {
            if ($('view-tools').open && !$('view-menu').classList.contains('open')) {
                $('view-tools').open=false;
                if ($('view-tools').contains(document.activeElement)) $('view-tools').querySelector('summary').focus();
            }
            closeMenus(); closeMake(); return;
        }
        if (typing || e.metaKey || e.ctrlKey || e.altKey) return;
        if (homeOpen) { if (e.key === '/') { e.preventDefault(); $('home-library').querySelector('input[type=search]')?.focus(); } return; }
        if (!currentModel) return;
        if (e.key === '/') { e.preventDefault(); openMake(); promptInput.focus(); promptInput.select(); }
        else if (e.key === 'ArrowLeft') { e.preventDefault(); stopPlay(); goStep(viewer.currentStep - 1); }
        else if (e.key === 'ArrowRight') { e.preventDefault(); stopPlay(); nextStep(); }
        else if (e.key === 'e' || e.key === 'E') animateExplode(parseFloat(explodeSlider.value) > 0 ? 0 : 1, { user: true });
        else if (e.key === 'r' || e.key === 'R') viewer.resetView();
    });

    /* ── phone sheet: handle drag ─────────────────────────────── */
    (() => {
        const grip = [$('sheet-handle'), $('sheet-peek')];
        let startY = 0, startH = 0, dragging = false, moved = false;
        const heights = () => { const h = window.innerHeight; return { peek: 0, half: h * 0.46, full: h * 0.86 }; };
        const onDown = (e) => { if (!isPhone()) return; dragging = true; moved = false; startY = e.clientY; startH = bench.getBoundingClientRect().height; bench.style.transition = 'none'; e.target.setPointerCapture && e.target.setPointerCapture(e.pointerId); };
        const onMove = (e) => {
            if (!dragging) return;
            const dy = startY - e.clientY; if (Math.abs(dy) > 6) moved = true;
            if (moved) bench.style.height = `${Math.max(56, Math.min(window.innerHeight * 0.9, startH + dy))}px`;
        };
        const onUp = (e) => {
            if (!dragging) return; dragging = false; bench.style.transition = '';
            const h = bench.getBoundingClientRect().height; bench.style.height = '';
            if (!moved) { setSheet(sheet === 'peek' ? 'half' : 'peek'); return; }
            const H = heights(), dy = startY - e.clientY;
            // A flick goes one height in its direction; otherwise snap to the nearest height.
            let next;
            if (Math.abs(dy) > 40) next = dy > 0 ? (sheet === 'peek' ? 'half' : 'full') : (sheet === 'full' ? 'half' : 'peek');
            else next = Object.entries(H).sort((a, b) => Math.abs(a[1] - h) - Math.abs(b[1] - h))[0][0];
            setSheet(next);
        };
        for (const g of grip) { g.addEventListener('pointerdown', onDown); g.addEventListener('pointermove', onMove); g.addEventListener('pointerup', onUp); g.addEventListener('pointercancel', onUp); }
    })();
    const onLayout = () => {
        closeMenus();
        body.classList.toggle('make-open',isPhone() && makeIsOpen());
        if (!isDrawer()) setBenchOpen(false);
        placeControls();
        setSheet(sheet);
    };
    phoneMQ.addEventListener('change', onLayout);
    drawerMQ.addEventListener('change', onLayout);

    /* ── the control dock: on phones the view tools join it ───── */
    const cluster = $('view-cluster'), ctlDock = $('ctl-dock'), dockTools = $('dock-tools'), vpCard = $('viewport-card');
    // How much of the canvas the dock (and, on phones, the sheet's peek line) covers from the bottom; the parts
    // layout frames itself above it and overlays (the joints hint) sit on top of it.
    function updateDockCover() {
        const r = vpCard.getBoundingClientRect(), d = ctlDock.getBoundingClientRect();
        if (!r.height || !d.height) return;
        const cover = Math.max(0, Math.round(r.bottom - d.top));
        const changed = viewer.bottomPad !== cover + 12;
        viewer.bottomPad = cover + 12;
        viewer.viewShift = isPhone() ? Math.round(cover / 2) : 0;
        if (changed && viewer.explodeProgress) viewer.fitExplosion();
        vpCard.style.setProperty('--dock-cover', `${cover}px`);
    }
    const resetBtn = $('btn-cam-reset');
    const modeButton = $('dock-mode');
    modeButton.onclick = () => {
        const open = ctlDock.classList.toggle('expanded');
        modeButton.setAttribute('aria-expanded',String(open));
        modeButton.textContent = open ? 'Close' : 'View';
    };
    function placeControls() {
        // Phones: the views, parts layout and spin become the dock's tools row, and reset sits by the explode slider.
        if (isPhone()) {
            $('dock-explode').prepend(modeButton);
            if (cluster.parentElement !== dockTools) dockTools.appendChild(cluster);
            if (resetBtn.parentElement !== $('dock-explode')) $('dock-explode').appendChild(resetBtn);
        } else {
            if (cluster.parentElement !== $('view-tools')) $('view-tools').appendChild(cluster);
            if (resetBtn.parentElement !== cluster) cluster.appendChild(resetBtn);
        }
        requestAnimationFrame(updateDockCover);
    }
    if (window.ResizeObserver) new ResizeObserver(() => updateDockCover()).observe(ctlDock);
    placeControls();

    /* ── home: the kit library ────────────────────────────────── */
    const home = $('sf-home'), homeScroll = $('home-scroll');
    let homeScrollTop = 0;
    const paintHomeChrome = () => { $('btn-to-kit').hidden = !(homeOpen && currentModel); };
    // A share link to a real set is still loading: the kit view waits for it instead of bouncing home.
    let kitPendingUntil = 0;
    const kitPending = () => Date.now() < kitPendingUntil;
    function openHome() {
        pendingEquipment++;
        kitPendingUntil = 0;
        closeMenus();
        if (makeIsOpen()) { body.classList.remove('make-open'); createBar.classList.remove('pop-open','tools-open'); if (activeSource) setSource(null); emit('make', false); }
        stopPlay();
        homeOpen = true; home.hidden = false; body.classList.add('home-open');
        homeScroll.scrollTop = homeScrollTop;
        viewer.paused = true;   // nothing to draw behind the library
        paintHomeChrome(); setSheet(sheet);
        document.title = 'Kit library | StudForge';
        emit('home', true);
    }
    function closeHome() {
        if (!homeOpen) return;
        homeScrollTop = homeScroll.scrollTop;
        homeOpen = false; home.hidden = true; body.classList.remove('home-open');
        viewer.paused = false;
        if (currentModel) document.title = `${currentModel.name} | StudForge`;
        paintHomeChrome(); setSheet(sheet); placeControls();
        emit('home', false);
    }
    $('exit-mask').onclick = () => {
        viewer.missingMask = null;
        $('exit-mask').hidden = true;
    };
    $('btn-library').addEventListener('click', () => openHome());
    $('btn-to-kit').addEventListener('click', () => { if (currentModel) closeHome(); });
    // Only an explicit Generate action starts a paid design. Opening a photo stays local.
    const homePrompt = $('home-prompt');
    homePrompt.addEventListener('keydown', e => {
        if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
            e.preventDefault();
            $('home-make').requestSubmit();
        }
    });
    $('home-make').addEventListener('submit', e => {
        e.preventDefault();
        const prompt = homePrompt.value.trim();
        if (!prompt) { homePrompt.focus(); return; }
        const designer = window.studForge.ai;
        if (designer) designer.generate(prompt);
        else toast('The designer is still loading. Try again shortly.');
    });
    $('home-more').addEventListener('click', () => { if (homeOpen) promptInput.value=homePrompt.value.trim(); openMake(); });
    $('home-photo').addEventListener('click', () => window.studForge.ai?.start('attachment',homePrompt.value.trim()));
    $('photo-mosaic').addEventListener('click', () => window.studForge.ai?.start('photo'));

    /* ── exports ──────────────────────────────────────────────── */
    $('btn-copy-bom').addEventListener('click', () => {
        if (!currentModel) return;
        let text = `${currentModel.name} · parts list\n${currentModel.description}\n`;
        text += `Total Pieces: ${pieceCount(currentModel)} | Unique Elements: ${bomParts.length}\n\n[ ] QTY | ELEMENT | DESIGN ID | COLOR\n----------------------------------------------------\n`;
        for (const p of bomParts) text += `[ ] ${p.quantity.toString().padEnd(4)} | ${p.partName.padEnd(34)} | #${p.partId.padEnd(6)} | ${p.colorName}\n`;
        text += `\nMade with StudForge · https://www.tonytoubia.com/studforge`;
        const b = $('btn-copy-bom'), orig = b.innerHTML;
        navigator.clipboard.writeText(text).then(() => { b.textContent = 'Copied'; setTimeout(() => { b.innerHTML = orig; }, 1800); }).catch(() => toast('Copy was blocked by the browser'));
    });
    $('btn-export-xml').addEventListener('click', () => {
        if (!currentModel) return;
        if (['reference','mechanism'].includes(currentModel.kind)) {
            const quote = value => `"${String(value).replace(/"/g, '""')}"`;
            const rows = [[currentModel.resin ? 'LDraw or custom ID' : 'LDraw part ID', 'Part name', 'LDraw color', 'Color name', 'Quantity'],
                ...bomParts.map(p => [p.partId, p.partName, window.LEGO_COLORS[p.colorKey]?.ldrawCode ?? p.colorKey, p.colorName, p.quantity])];
            const csv = rows.map(row => row.map(quote).join(',')).join('\r\n');
            const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
            const a = document.createElement('a'); a.href = url; a.download = `StudForge_${currentModel.id}_LDraw-parts.csv`; a.click();
            setTimeout(() => URL.revokeObjectURL(url), 1000);
            return;
        }
        const url = URL.createObjectURL(new Blob([bricklinkXML(bomParts)], { type: 'application/xml' }));
        const a = document.createElement('a'); a.href = url; a.download = `StudForge_${currentModel.id}_BrickLink.xml`; a.click();
        URL.revokeObjectURL(url);
    });
    /** A BrickLink wanted list, for the whole model or only the brick indexes in `only`. */
    function wantedList(only) {
        if (!only) return bricklinkXML(bomParts);
        const counts = new Map();
        currentModel.bricks.forEach((b, i) => {
            if (b.segment || !only.has(i)) return;
            const key = `${b.partId}_${b.color}`;
            counts.set(key, (counts.get(key) || 0) + 1);
        });
        return bricklinkXML(bomParts.filter((p) => counts.has(`${p.partId}_${p.colorKey}`)).map((p) => ({ ...p, quantity: counts.get(`${p.partId}_${p.colorKey}`) })));
    }
    function bricklinkXML(parts) {
        let xml = `<?xml version="1.0" encoding="UTF-8"?>\n<INVENTORY>\n`;
        for (const p of parts) xml += `  <ITEM>\n    <ITEMTYPE>P</ITEMTYPE>\n    <ITEMID>${p.partId}</ITEMID>\n    <COLOR>${p.blColorId}</COLOR>\n    <MINQTY>${p.quantity}</MINQTY>\n    <CONDITION>N</CONDITION>\n  </ITEM>\n`;
        return `${xml}</INVENTORY>\n`;
    }
    $('btn-print-card').addEventListener('click', () => { if (!emit('print')) window.print(); });

    /* ── the platform object, then start ──────────────────────── */
    window.studForge = {
        viewer, pieceImages, inspectPiece: enlargePiece, generator, forge, reforge, on, emit, registerPanel, dock, widget, showPanel, showTab, goStep, stopPlay, state,
        wantedList, addSource, showSource, openMake, closeMake, openHome, closeHome, get isHome() { return homeOpen; }, registerEngine, setEngine, shareItem, headerAction, summarySlot, toast, isPhone,
        setExplode: (v, options) => { cancelAnimationFrame(explodeFrame); setExplode(v, { user: !options?.silent }); },
        animateExplode, get building() { return building; },
        /** fn(tab) → HTML for the phone sheet's peek line, or null to pass. The first non-null answer wins; all null → the default step line. */
        setPeek(fn) { if (fn && !peekers.includes(fn)) peekers.push(fn); paintPeek(); },
        get engine() { return engines[engine] ? engine : 'quick'; },
        get model() { return currentModel; }, get bom() { return bomParts; }, promptInput,
        setPrompt(p) { promptInput.value = p; forgeLabel(); },
        load(model) { if (makeIsOpen()) { closeMake(); if (isPhone()) setSheet('peek'); } loadBlueprint(model); return model; },   // a model built outside the generator (mosaic, real sets) through the same pipeline
    };
    populateInspirations();
    showTab(currentTab, { reveal: false });
    setSheet('peek');
    // Every visit opens on the kit library unless the address names a model (a share link).
    const browseOnStart = window.StudForgeLibrary.shouldBrowseOnStart(initialSearch);
    const refLink = new URLSearchParams(initialSearch).has('ref');
    if (refLink) kitPendingUntil = Date.now() + 20000;
    document.dispatchEvent(new CustomEvent('studforge:ready'));
    // Features may have claimed the first model (an idea or local build link forges at once; a real-set link
    // loads in a moment). Otherwise: the library, with nothing forged behind it.
    if (!currentModel && !homeOpen) {
        if (browseOnStart) openHome();
        else if (refLink || kitPending()) { modelTitle.innerText = 'Loading kit…'; modelPieceCount.innerText = ''; modelStepCount.innerText = ''; }
        else {
            // A link this build cannot open by itself: show the first idea rather than an empty canvas.
            const first = window.INSPIRATION_MODELS[0];
            promptInput.value = first.prompt;
            forge(first.prompt, 0, {});
            forgeLabel();
        }
    }
});
