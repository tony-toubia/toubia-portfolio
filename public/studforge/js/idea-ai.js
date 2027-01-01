// Preview complete on-device builds, reference-based brick art, or custom AI concepts.
// Only the last path uses the paid designer. Signed sketches stay bound to the approved prompt.
(() => {
    const KEY = 'studforge.ai.v1', ROUTE = '/api/studforge/idea';
    const MODES = ['off', 'brief', 'design'];
    // Existing AI preferences migrate to the common preview-first designer.
    const readPref = () => { try { return localStorage.getItem(KEY) === 'off' ? 'off' : 'design'; } catch { return 'design'; } };
    const savePref = (mode) => { try { localStorage.setItem(KEY, mode === 'brief' ? 'on' : mode); } catch { /* private mode */ } };

    const css = `
/* ── idea-ai ── */
.sfai-chip.busy { opacity: 0.6; pointer-events: none; }
.sfai-chip.design { border-color: var(--lego-yellow, #ffd500); }
.sfai-take { font-size: 12px; margin-top: 4px; color: var(--lego-yellow, #ffd500); text-shadow: 0 1px 4px rgba(0,0,0,0.8); font-weight: 600; max-width: 520px; }
.sfai-take.local { color: var(--text-muted, #7a8599); font-weight: 600; font-size: 12px; letter-spacing: 1px; }
.sfai-take.designed strong { letter-spacing: 1px; font-size: 12px; display: block; opacity: 0.9; }
.sfai-take:empty { display: none; }
.sfai-interior { font: inherit; font-size: 14px; font-weight: 700; color: var(--lego-yellow,#ffd500); background: #ffd5000d; border: 1px solid #ffd50070; padding: 10px 15px; border-radius: 9px; margin-top: 10px; cursor: pointer; }
.sfai-interior:hover { background: #ffd50022; }
#btn-generate.sfai-asking { opacity: 0.85; }
#btn-generate.sfai-asking .sfai-spark { display: inline-block; animation: sfai-pulse 0.9s ease-in-out infinite; }
@keyframes sfai-pulse { 0%, 100% { transform: scale(1); opacity: 1; } 50% { transform: scale(1.35); opacity: 0.55; } }
@media (max-width: 600px) { .sfai-take { font-size: 12px; max-width: 100%; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; } .sfai-take.designed strong { display: inline; margin-right: 4px; } }
@media (max-height: 640px) { .sfai-take { display: none; } }
.sfconcept { margin:auto; color: #e8eef7; background: #101a2c; border: 1px solid #40516d; border-radius: 18px; width: min(1000px, calc(100vw - 24px)); max-height: calc(100dvh - 24px); padding: 24px; box-sizing: border-box; }
.sfconcept::backdrop { background: #030917bd; }
.sfconcept h2 { margin: 0 0 8px; font-size: 24px; }
.sfconcept p { font-size: 14px; line-height: 1.5; }
.sfconcept-fields { display:grid; grid-template-columns:minmax(0,1fr) minmax(0,255px); gap:14px; }
@media(max-width:680px) { .sfconcept-fields { display:block; } }
.sfconcept label { display: block; font-size: 13px; margin: 14px 0 6px; }
.sfconcept textarea { width: 100%; min-height: 48px; box-sizing: border-box; border: 1px solid #52627b; border-radius: 8px; padding: 10px; background: #17243a; color: #fff; font: inherit; resize: vertical; }
.sfconcept button { cursor: pointer; border: 1px solid #52627b; border-radius: 9px; padding: 10px 16px; background: #22314b; color: #fff; font: inherit; }
.sfconcept button:disabled { opacity: .5; cursor: default; }
.sfconcept button:focus-visible, .sfconcept input:focus-visible, .sfconcept textarea:focus-visible { outline: 3px solid #ffd500; outline-offset: 3px; }
.sfconcept .sfconcept-close { float: right; position:sticky; top:0; z-index:2; }
.sfconcept .sfconcept-cards { display: grid; grid-template-columns: repeat(auto-fit,minmax(min(230px,100%),1fr)); gap: 14px; margin: 16px 0; }
.sfconcept .sfconcept-card { max-width:345px; justify-self:center; width:100%; min-width:0; text-align: left; padding: 12px; background: #17243a; }
.sfconcept .sfconcept-card { display:flex; flex-direction:column; align-items:stretch; border:2px solid #35455e; border-radius:14px; transition:border-color .15s; }
.sfconcept .sfconcept-card:hover { border-color:#8596b3; }
.sfconcept .sfconcept-card[aria-pressed="true"] { border-color:#ffd500; box-shadow:0 0 0 2px #ffd50026; }
.sfconcept-card .sf-review { display:block; margin-top:auto; padding:9px 2px 1px; border-top:1px solid #394c68; color:#c7d9ef; font:500 13px/1.45 var(--font-body, sans-serif); }
.sfconcept-card .sf-review b { display:block; color:#84e1b7; font-size:13px; margin-bottom:2px; }
.sfconcept-card .sf-review.flag b { color:#ffce8f; }
.sfconcept-card img { display:block; width:100%; aspect-ratio:1; border-radius:9px; background:#d1ddec; }
.sfconcept-card small { color:#b9ccec; display:block; margin-top:12px; font:600 12px/1.4 var(--font-mono); }
.sfconcept-card[aria-pressed="true"] small { color:#ffd500; }
.sfconcept .sfconcept-actions:not(:has(> button:not([hidden]))) { display:none; }
.sfconcept .sfconcept-actions { position:sticky; bottom:-24px; background:#101a2cf7; padding:13px 0; border-top:1px solid #2d415d; }
.sfconcept .sfconcept-reference:empty { display:none; }
.sfconcept .sfconcept-reference img { max-height:92px; max-width:116px; padding:6px; }
.sfconcept .sfconcept-reference p { margin:3px 0; font-size:13px; }
.sfconcept .sfconcept-reference div { flex:1 1 180px; }
.sfconcept .sfconcept-status { margin:12px 0; }
.sf-study { background:#11243b; color:#e5f0ff; margin:12px 0 26px; padding:15px; border-radius:14px; }
.sf-study summary { font-weight:700; cursor:pointer; }
.sf-study-views { display:grid; grid-template-columns:repeat(3,minmax(0,1fr)); gap:8px; margin-top:14px; }
.sf-study figure { margin:0; text-align:center; }
.sf-study img { width:100%; border-radius:8px; }
.sf-study li,.sf-study figcaption,.sf-study small { font-size:14px; line-height:1.55; }
.sf-study button { margin-right:12px; }
.sf-study ol { padding-left:24px; margin:12px 0; }
.sf-study [hidden] { display:none !important; }
.sfconcept input[type=file] { max-width:100%; font-size:13px; }
.sfconcept input::file-selector-button { background:#263851; color:white; border:1px solid #465a78; border-radius:7px; padding:8px 12px; cursor:pointer; margin-right:10px; }
.sfconcept .sfconcept-reference { padding:10px; background:#17243a; border-radius:12px; }
.sfconcept-card[aria-pressed="true"] { border: 2px solid #ffd500; background: #24344c; }
.sfconcept-card svg { width: 100%; background: #e6ebf1; border-radius: 8px; }
.sfconcept-card strong { display: block; margin-top: 10px; font-size: 16px; }
.sfconcept-card p { font-size: 12px; margin: 8px 0; }
.sfconcept .sfconcept-actions { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 10px; }
.sfconcept .sfconcept-build { background: #ffd500; color: #182234; font-weight: 700; border-color: #ffd500; }
.sfconcept .sfconcept-reference { display: flex; gap: 16px; align-items: center; flex-wrap: wrap; }
.sfconcept-reference img { max-width: 260px; max-height: 150px; padding: 10px; background: #fff; border-radius: 8px; object-fit: contain; }
.sfconcept-reference a { color: #91c8ff; display: block; font-size: 12px; margin: 4px 0; }
.sfconcept .sfconcept-status { min-height: 22px; color: #ffd500; }
.sfconcept .sfconcept-checks { padding: 10px 12px; margin: 10px 0; border: 1px solid #52627b; border-radius: 8px; font-size: 12px; }
.sfconcept-checks summary { cursor: pointer; font-weight: 600; }
.sfconcept-checks ul { margin: 10px 0 0; padding-left: 18px; }
@media (max-width: 600px) { .sfconcept { padding: 16px; } .sfconcept h2 { font-size: 21px; } .sfconcept .sfconcept-cards { grid-template-columns: 1fr; } .sfconcept-preview-go { order: 3; flex: 1; height: 46px; font-size: 13px; } }
@media(max-width:600px) {
    .sfconcept .sfconcept-actions { bottom:-16px; gap:6px; }
    .sfconcept .sfconcept-actions button { flex:1; font-size:14px; padding:11px 4px; }
    .sfconcept .sfconcept-cards { display:flex; overflow-x:auto; scroll-snap-type:x mandatory; padding:3px; }
    .sfconcept .sfconcept-card { flex:0 0 87%; min-width:0; scroll-snap-align:start; }
    .sfconcept .sfconcept-card:only-child { flex-basis:100%; }
    .sfconcept .sfconcept-card img { width:100%; height:min(51vw,27dvh); object-fit:contain; }
    .sfconcept .sfconcept-close { position:static; }
    .sfconcept .sfconcept-intro { padding-right:48px; font-size:13px; line-height:1.3; }
    .sfconcept .sfconcept-card .sf-review { font-size:12px; }
    .sfconcept .sfconcept-card small { margin-top:6px; }
    .sfconcept .sfconcept-actions { background:#101a2c; }
    .sfconcept .sfconcept-reference img { max-height:65px; }
}
`;

    function init() {
        const sf = window.studForge;
        if (!sf || !sf.forge) return;
        const style = document.createElement('style'); style.id = 'sfai-style'; style.textContent = css; document.head.appendChild(style);

        let mode = readPref(), offline = false, busy = false, lastReason = '';
        const enabled = () => mode !== 'off';

        // Keep old preferences while delaying authentication until an AI request.
        const ENGINE_MODE = { quick: 'off', plan: 'design', design: 'design' }, MODE_ENGINE = { off: 'quick', brief: 'design', design: 'design' };
        const designE = sf.registerEngine({ id: 'design', icon: '✨', label: 'AI designer', short: 'AI', hint: 'Choose a reference-based sketch, then build the details', tiny: 'Reference → sketch → build', order: 10 });
        let unlocked = false, activeRequest;
        designE.setLocked(false);
        const gate = window.studForgeGate;
        if (gate?.status) gate.status().then(s=>{
            unlocked=!!s.unlocked;
            const label=document.getElementById('home-ai-status');
            if (label) label.textContent=s.configured===false?'AI design isn’t available right now. Every kit above is free to build.':unlocked?'Your prompt goes to OpenAI and uses credits.':s.free?'Your first design is free. Your prompt goes to OpenAI.':'Early access. Starter ideas and mosaics are open to everyone.';
            if (s.configured===false) offline=true;
        });
        const setMode = (m) => { mode = MODES.includes(m) ? m : 'brief'; savePref(mode); if (sf.engine !== MODE_ENGINE[mode]) sf.setEngine(MODE_ENGINE[mode]); paintTake(sf.model); };
        // The saved mode wins on load (older chips saved it); keep the picker in step. No password prompt on load.
        if (sf.engine !== MODE_ENGINE[mode]) sf.setEngine(MODE_ENGINE[mode]);
        sf.on('engine', async (id) => {
            mode = ENGINE_MODE[id] || 'off'; savePref(mode); paintTake(sf.model);
            // Unlock only when a paid AI request is selected.
        });

        /* ── the engine's vocabulary, so OpenAI maps onto what exists ── */
        const preferredColors = defaults => {
            if (!sf.preferVault) return defaults;
            const palette = sf.collection.palette().filter(name => defaults.includes(name));
            return palette.length ? palette : defaults;
        };
        const vocab = () => ({
            builders: ((window.FORGE && window.FORGE.builders) || []).map((b) => ({ kind: b.kind, keys: (b.keys || []).slice(0, 8) })),
            colors: preferredColors(Object.keys(window.LEGO_COLORS || {})),
            styles: Object.keys((sf.generator && sf.generator.styles) || {}),
        });
        /** What the knowledge base knows about the prompt's subject (real palette, piece budget, top parts), or null. */
        const subjectFor = (prompt) => {
            const K = window.FORGE && window.FORGE.knowledge, s = K && K.subjectFor ? K.subjectFor(prompt) : null;
            if (!s) return null;
            return { id: s.id, n: s.n, palette: (s.palette || []).slice(0, 8), pieces: s.pieces || null, parts: (s.parts || []).slice(0, 12).map((p) => [p[0], p[1]]) };
        };

        /** The route's answer, or null for "forge locally"; marks the session offline when the route cannot help at all. */
        async function call(payload, field) {
            lastReason = '';
            if(payload.mode==='concepts'){
                payload.catalogDraft=1;payload.plan=1;
                if(window.StudForgeTechniques)payload.construction=1;
            }
            if(payload.mode==='concepts'&&!payload.referenceImage&&window.StudForgeFort?.matches(payload.prompt))payload.fortress=1;
            if(payload.mode==='concepts'&&window.StudForgeTechniques?.inspectDrive){payload.drives=1;payload.gears=1;}
            const controller = new AbortController(), timer = setTimeout(() => controller.abort(), 130000);
            try {
                activeRequest = controller;
                const res = await fetch(ROUTE, { method: 'POST', signal: controller.signal, headers: { 'content-type': 'application/json' }, body: JSON.stringify(payload) });
                // 404/405/501...: no such route on this server (static hosting); stop asking for the session.
                const data = await res.json().catch(() => null);
                lastReason = data && (data.reason || data.error) || (!res.ok ? 'unavailable' : '');
                if (res.status === 404 || res.status === 405 || res.status === 501) { offline = true; return null; }
                if (!data || data.source !== 'openai' || !data[field]) {
                    if (data && data.reason === 'no-key') { offline = true; console.info('StudForge: OpenAI not configured on this server.'); }
                    else if (data && data.reason) console.info(`StudForge: no ${field} from OpenAI (${data.reason}).`);
                    return null;
                }
                return data;
            } catch {
                lastReason = 'unreachable';
                if (!controller.signal.aborted) console.info('StudForge: idea route unreachable.');
                return null;
            } finally { clearTimeout(timer); if (activeRequest === controller) activeRequest = null; }
        }
        /** Ask the route for a brief. Resolves to the brief, or null for "forge locally". */
        async function ask(prompt) {
            prompt = String(prompt || '').trim().slice(0, 200);
            if (!prompt || offline) return null;
            const data = await call({ prompt, ...vocab() }, 'brief');
            return data ? data.brief : null;
        }
        /** Ask the route for a blueprint. Resolves to { blueprint, fixture }, or null (then try a brief, or forge locally). */
        async function design(prompt, variant = 0, approved = {}) {
            prompt = String(prompt || '').trim().slice(0, 200);
            const B = window.FORGE && window.FORGE.blueprint;
            if (!prompt || offline || !B) return null;
            const vocabulary = B.vocab();
            const data = await call({ mode: 'blueprint', prompt, variant, ...vocabulary, colors:preferredColors(vocabulary.colors), subject: subjectFor(prompt), ...approved }, 'blueprint');
            if (!data) return null;
            const v = B.validate(data.blueprint);
            if (!v.ok) { console.warn('StudForge: OpenAI\'s blueprint did not validate:', v.errors.join('; ')); return null; }
            return { blueprint: v.bp, fixture: !!data.fixture, example: data.example || null };
        }

        /* ── intercept the FORGE button and Enter: ask first, then forge with the brief or the blueprint ── */
        const btn = document.getElementById('btn-generate'), input = sf.promptInput;
        const paintGenerate = () => {
            btn.textContent = enabled() ? 'Generate with AI' : 'QUICK BUILD';
            btn.title = enabled() ? 'Send your idea to OpenAI and review designs' : 'Build on this device';
        };
        input.addEventListener('input', () => { if (!busy) paintGenerate(); });
        sf.on('engine', () => { if (!busy) paintGenerate(); }); sf.on('model', () => { if (!busy) paintGenerate(); });
        const restore = () => { btn.disabled = false; btn.classList.remove('sfai-asking'); sf.setPrompt(input.value); paintGenerate(); };
        const wait = (label) => { busy = true; btn.disabled = true; btn.classList.add('sfai-asking'); btn.innerHTML = `${label}`; };
        const dialog = document.createElement('dialog'); dialog.className = 'sfconcept'; dialog.setAttribute('aria-labelledby', 'sfconcept-title');
        dialog.innerHTML = `
            <button type="button" class="sfconcept-close" aria-label="Close designer">×</button>
            <div class="sfconcept-label"></div>
            <h2 id="sfconcept-title" tabindex="-1"></h2>
            <p class="sfconcept-intro"></p>
            <ol class="sfconcept-progress" aria-label="Progress"><li>Sketching</li><li>Placing bricks</li><li>Checking connections</li></ol>
            <div class="sfconcept-fields">
                <textarea id="sfconcept-prompt" aria-label="Your idea" placeholder="Describe the shape, colors and details…" maxlength="200"></textarea>
                <div class="sfconcept-file">
                    <input id="sfconcept-image" type="file" accept="image/png,image/jpeg,image/webp" hidden>
                    <button type="button" class="sfconcept-attach">+ Add photo</button>
                    <button type="button" class="sfconcept-remove" hidden>Remove photo</button>
                </div>
                <small class="sfconcept-privacy"></small>
            </div>
            <p class="sfconcept-status" role="status" aria-live="polite"></p>
            <div class="sfconcept-reference"></div>
            <div class="sfconcept-cards"></div>
            <details class="sf-study" hidden>
                <summary>Inspect three views and assembly plan</summary>
                <div class="sf-study-views"></div>
                <ol></ol><div class="sf-study-changes"></div><p aria-live="polite"></p>
                <button type="button" class="sfai-interior">Review with AI</button>
                <small>Uses credits for one request. Sends these renders, your brief, plan and any attached design photo to OpenAI.</small>
            </details>
            <div class="sfconcept-actions">
                <button type="button" class="sfconcept-edit">Edit idea</button>
                <button type="button" class="sfconcept-revise">More designs</button>
                <button type="button" class="sfconcept-instant">Preview mosaic</button>
                <button type="button" class="sfconcept-custom">Generate with AI</button>
                <button type="button" class="sfconcept-build" disabled>Build in 3D</button>
            </div>`;
        document.body.appendChild(dialog);
        const edit = dialog.querySelector('textarea'), upload = dialog.querySelector('input'), cards = dialog.querySelector('.sfconcept-cards'), reference = dialog.querySelector('.sfconcept-reference'), status = dialog.querySelector('.sfconcept-status'), build = dialog.querySelector('.sfconcept-build'), revise = dialog.querySelector('.sfconcept-revise');
        const look = document.createElement('button');
        look.type='button'; look.className='sfai-interior'; look.hidden=true;
        if (cards.parentNode) cards.parentNode.insertBefore(look, cards);
        const sections = new Map();
        look.addEventListener('click',()=>{
            const inside=look.getAttribute('aria-pressed')!=='true';
            for (const [img,section] of sections) {
                if (inside && !section.image) {
                    try {
                        if(section.reverse) section.image=sf.pieceImages.preview({...section.model,reverseStudy:true});
                        else {
                            const bricks=section.model.bricks.filter(b=>b.layer<section.roof);
                            section.image=sf.pieceImages.preview({...section.model, bricks, cutaway:true});
                        }
                    } catch { /* Keep the original view if the studio is unavailable. */ }
                }
                if (!section.image) continue;
                img.src=inside ? section.image : section.original;
                img.alt=section.name+(section.reverse ? (inside?' from behind':' from the front') : inside ? ' before the roof goes on' : ' complete');
            }
            look.setAttribute('aria-pressed',String(inside));
            look.textContent=sections.values().next().value?.reverse ? (inside?'Show front view':'Show back view') :
                inside ? 'Show complete builds' : 'Preview interiors';
        });
        function resetSections() {
            showStudy(null);study.open=false;
            sections.clear(); look.hidden=true;
            look.setAttribute('aria-pressed','false');
            look.textContent='Preview interiors';
        }
        const checks = document.createElement('details'); checks.className = 'sfconcept-checks'; checks.hidden = true;
        const checkTitle = document.createElement('summary'); checkTitle.textContent = 'Why these layouts need refinement'; checks.appendChild(checkTitle);
        const checkList = document.createElement('ul'); checks.appendChild(checkList);
        if (cards.parentNode) cards.parentNode.insertBefore(checks, cards);
        let revision = 0, selection = null, referenceImage = '', conceptPrompt = '', conceptVariant = 0;
        const message = () => ({ 'no-key': 'AI design is unavailable here. Your current kit is still open; you can use Quick for a local idea.', locked: 'That’s the end of your free design. Ask for early access to make more.', 'rate-limited': 'The designer is busy. Please try again shortly.', timeout: 'This design took too long to finish. Try again or simplify the idea; your current kit is still open.', 'reference-unavailable': 'The official reference image could not be loaded. Add the actual image or try again.', 'concept-drift': 'The design changed the approved look. Please try this concept again.' }[lastReason] || 'I could not finish this design. Try again or revise the idea; your current kit is still open.');
        const custom=dialog.querySelector('.sfconcept-custom'), local=dialog.querySelector('.sfconcept-instant');
        const title=dialog.querySelector('#sfconcept-title'), intro=dialog.querySelector('.sfconcept-intro');
        const attach=dialog.querySelector('.sfconcept-attach'), removePhoto=dialog.querySelector('.sfconcept-remove');
        const editIdea=dialog.querySelector('.sfconcept-edit'), close=dialog.querySelector('.sfconcept-close');
        let currentPath='custom', uploadTicket=0;
        function controls(working) {
            inspect.disabled=working;
            editIdea.disabled=working;
            look.disabled = custom.disabled = local.disabled = revise.disabled = working;
            upload.disabled = edit.disabled = working;
            build.disabled = working || !selection;
            cards.querySelectorAll('button').forEach(b => b.disabled = working);
        }
        // Each step lights up when that work starts. There is no made-up percentage.
        function phase(n) {
            dialog.querySelectorAll('.sfconcept-progress li').forEach((li,i)=>{
                li.className=i<n?'done':i===n?'now':'';
                if(i===n)li.setAttribute('aria-current','step');else li.removeAttribute('aria-current');
            });
            // A short timer, not a frame: frames stop in a background tab and the design would stall.
            return new Promise(done=>setTimeout(done,20));
        }
        function stage(name) {
            if(name==='generating'||name==='building')phase(0);
            const composing=name==='edit', reviewing=name==='review', mosaic=currentPath==='art';
            const working=!composing && !reviewing;
            dialog.setAttribute('data-stage',name);
            dialog.querySelector('.sfconcept-label').textContent = mosaic?'Photo mosaic':currentPath==='local'?'Ready builds':'AI designer';
            title.textContent = ({
                edit:mosaic?'Choose a photo':'Describe your model',
                photo:'Preparing your photo…',
                generating:currentPath==='custom'?'Designing your model…':'Preparing previews…',
                review:mosaic?'Choose a finish':'Choose a design',
                building:'Building your model…'
            })[name];
            close.setAttribute('aria-label',working?'Cancel and close designer':'Close designer');
            intro.textContent = working ? (name==='building' ? selection?.name : edit.value.trim()) : '';
            dialog.querySelector('.sfconcept-fields').hidden=!composing;
            dialog.querySelector('.sfconcept-progress').hidden=!working;
            dialog.querySelector('.sfconcept-actions').hidden=working;
            dialog.querySelector('.sfconcept-privacy').textContent = mosaic ? 'Your photo stays on this device.' :
                'Your prompt and attached photo go to OpenAI. Named subjects may use web search. AI uses credits.';
            edit.hidden=mosaic;
            attach.textContent=referenceImage?'Replace photo':mosaic?'Choose photo':'+ Add photo';
            removePhoto.hidden=!referenceImage;
            custom.hidden=!composing || mosaic;
            custom.textContent=referenceImage?'Generate from photo':'Generate with AI';
            local.hidden=!composing || !mosaic || !referenceImage;
            local.disabled=!referenceImage || !composing;
            revise.hidden=!reviewing || (currentPath==='local' && window.StudForgeArena?.matches(conceptPrompt));
            editIdea.hidden=!reviewing || currentPath==='local';
            editIdea.textContent=mosaic?'Change photo':'Edit idea';
            build.hidden=!reviewing || !selection;
            cards.hidden=!reviewing;
            study.hidden=!reviewing||!picked;
            reference.hidden=working || !reference.childElementCount;
            if (working || composing) look.hidden=true;
            if (reviewing) look.hidden=!sections.size;
            if (working) checks.hidden=true;
            dialog.scrollTop=0;
            if (dialog.open && !composing) title.focus();
        }
        function closeConcepts() { activeRequest?.abort(); resetSections(); referenceImage=''; upload.value=''; reference.replaceChildren(); revision++; uploadTicket++; selection = null; busy = false; controls(false); restore(); if (dialog.open) dialog.close(); }
        close.addEventListener('click', closeConcepts);
        dialog.addEventListener('cancel', e => { e.preventDefault(); closeConcepts(); });
        edit.addEventListener('input', () => {
            selection=null; build.disabled=true; status.textContent='';
            showChecks([]);
        });
        edit.addEventListener('keydown', e => {
            if (e.key==='Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); custom.click(); }
        });
        attach.addEventListener('click',()=>upload.click());
        removePhoto.addEventListener('click',()=>{
            referenceImage=''; upload.value=''; setupChoices(currentPath==='art'?'photo':'custom');
            attach.focus();
        });
        editIdea.addEventListener('click',()=>{
            setupChoices(currentPath==='art'?'photo':'custom');
            (currentPath==='art'?attach:edit).focus();
        });
        function paintReference(data) {
            reference.replaceChildren();
            const url = referenceImage || data.referenceImage;
            if (url) { const image = document.createElement('img'); image.src = url; image.alt = 'Actual visual reference for this idea'; image.addEventListener('error', () => { image.remove(); }); reference.appendChild(image); }
            const text = document.createElement('div');
            const identity = document.createElement('p'); identity.textContent = data.identity || 'Your idea'; text.appendChild(identity);
            for (const source of data.sources || []) {
                if (!/^https:\/\//.test(source.url || '')) continue;
                const a = document.createElement('a'); a.href = source.url; a.target = '_blank'; a.rel = 'noopener noreferrer'; a.textContent = source.title || 'Reference source'; text.appendChild(a);
            }
            const note = document.createElement('p'); note.textContent = data.referenceStatus === 'image' ? 'Based on the actual reference image.' : data.referenceStatus === 'sources' ? 'Source-inspired: exact visual not yet confirmed. Add an image for a closer match.' : data.referenceStatus === 'unresolved' ? 'Exact reference needed.' : 'An original interpretation of your idea.'; text.appendChild(note); reference.appendChild(text);
        }
        function draftCheck(draft, sketch, option, faults) {
            const a = draft && draft.anchor || {}, warnings = draft && draft.warnings || [];
            const report = { option, overlap:faults.includes('Two parts occupy the same space'), pieces: draft && draft.bricks && draft.bricks.length || 0, supports: a.struts || 0, longestSupport: a.maxStrut || 0, movedGroups: a.dropped || 0, unsupportedGroups: a.stuck || 0, skippedSections: warnings.length, gaps: [] };
            report.interior = faults.find(f=>/^(Solid|Empty) (arena )?interior/.test(f))?.split('.')[0];
            report.smooth = faults.some(f=>f.includes('rests on smooth tile'));
            report.slope = faults.some(f=>f.includes('misses the studs on the slope'));
            // Number-only footprint gaps help the designer repair unsupported painted decorations.
            // Measure actual curved surfaces. A gap is diagnostic context, not proof of failure: bridging plates can span empty space.
            const columns = new Map();
            const range = (x,z,lo,hi)=>{
                const key = `${x},${z}`;
                if (!columns.has(key)) columns.set(key, { x, z, ranges: x >= 0 && x < sketch.base.w && z >= 0 && z < sketch.base.d ? [[0, 0]] : [] });
                columns.get(key).ranges.push([lo,hi]);
            };
            for (const op of sketch.ops) {
                if (op.hollow || op.op==='ovaldeck' || op.op==='oval' || op.op==='taper') {
                    window.StudForgeShape.cells(op,(x,y,z)=>range(x,z,y,y));
                } else {
                    const lo = op.op === 'slab' ? op.y : op.y0, hi = op.op === 'slab' ? op.y + 1 : op.y1;
                    for (let x=op.x0;x<=op.x1;x++) for(let z=op.z0;z<=op.z1;z++) range(x,z,lo,hi);
                }
            }
            for (const column of columns.values()) {
                let end = -1;
                for (const [lo, hi] of column.ranges.sort((a, b) => a[0] - b[0])) { if (lo > end + 1 && report.gaps.length < 12) report.gaps.push({ x: column.x, z: column.z, missingFromY: end + 1, missingThroughY: lo - 1 }); end = Math.max(end, hi); }
            }
            return report;
        }
        function showChecks(reports) {
            if (!cards.childElementCount) resetSections();
            checkList.replaceChildren(); checks.hidden = !reports.length;
            for (const report of reports) {
                const item = document.createElement('li'), problems = [];
                if (report.interior) problems.push(report.interior);
                if (report.smooth) problems.push('a loose piece sits on a smooth tile');
                if (report.slope) problems.push('a piece misses the raised studs on a slope');
                if (report.overlap) problems.push('overlapping parts');
                if (report.supports) problems.push(`${report.supports} extra supports needed`);
                if (report.movedGroups) problems.push(`${report.movedGroups} sections changed position`);
                if (report.unsupportedGroups) problems.push(`${report.unsupportedGroups} unsupported sections`);
                if (report.skippedSections) problems.push(`${report.skippedSections} sections could not be built`);
                if (report.pieces < 15) problems.push('too little structure for a recognizable model');
                item.textContent = `Option ${report.option}: ${problems.join('; ') || 'layout could not be assembled'}. ${report.pieces} pieces in the sketch.`; checkList.appendChild(item);
            }
        }
        const Art=window.StudForgeArt, Design=window.StudForgeDesign;
        function pathFor(prompt) {
            if (!Design || !Art) return 'custom';
            if (referenceImage || Art.school(prompt)) return 'art';
            if (Art.artwork(prompt)) return 'art';
            return window.StudForgeFort?.matches(prompt)||Design.canSuggest(sf.generator,prompt) ? 'local' : 'custom';
        }
        async function ranked(items) {
            const list=await window.StudForgeRanking?.compare(items)||items;
            if (sf.preferVault) {
                for (const item of list) item.vault = sf.collection.compare(item.model);
                const short = item => item.vault ? item.vault.count-item.vault.have : Infinity;
                list.sort((a,b) => (a.review?.tier??99)-(b.review?.tier??99) ||
                    short(a)-short(b) || (a.vault?.estimate??Infinity)-(b.vault?.estimate??Infinity));
            }
            if(list.length>1&&list[0].review?.tier===0&&list[0].review.summary!=='Limited support data'&&
                (list[1].review?.tier!==0||list[0].review.score-list[1].review.score>.01)) list[0].suggested=true;
            return list;
        }
        const study=dialog.querySelector('.sf-study'), views=study.querySelector('.sf-study-views');
        const changes=study.querySelector('.sf-study-changes');
        const planList=study.querySelector('ol'),critique=study.querySelector('p'),inspect=study.querySelector('button');
        let picked;
        const draftColors=()=>preferredColors(Object.keys(window.LEGO_COLORS || {}).filter(k=>!k.startsWith('LDRAW_')));
        function showStudy(choice) {
            picked=null;inspect.disabled=false;
            study.hidden=true;
            views.replaceChildren();changes.replaceChildren();planList.replaceChildren();critique.textContent='';
            if(!choice?.image||(!choice.approved.sections&&!choice.fort))return;
            picked=choice;
            study.hidden=false;
            const {approved,draft,fort}=choice;
            const items=approved.sections || [
                {name:'Gate and wall',attachment:fort.crossing==='gate'?'Raised crossing with arrow slits':'Arched gallery with vault ribs'},
                {name:'Watchtower',attachment:fort.roof==='gable'?'Pitched lookout on posts':'Open crown between two spires'},
                {name:'Dragon',attachment:'Four feet on the walkway, wings '+(fort.pose==='soaring'?'spread':'folded')},
                {name:'Guards',attachment:'Bowman on the wall and knight at the gate'}
            ];
            for(const s of items){
                const li=document.createElement('li');
                li.textContent=s.name+(s.budget?' · target '+s.budget+' pieces':'')+' — '+s.attachment+(s.clearance?' · '+s.clearance:'');
                planList.appendChild(li);
            }
            if(fort){
                const swaps=[
                    ['roof',fort.roof==='gable'?'battlements':'gable','Roof',fort.roof==='gable'?'Open the lookout':'Add a pitched roof'],
                    ['crossing',fort.crossing==='gate'?'gallery':'gate','Wall',fort.crossing==='gate'?'Add gallery arches':'Use arrow slits'],
                    ['pose',fort.pose==='soaring'?'mantled':'soaring','Dragon',fort.pose==='soaring'?'Fold the wings':'Spread the wings']
                ];
                for(const [key,value,section,label] of swaps) {
                    const button=document.createElement('button');
                    button.type='button';button.className='sfai-interior';button.textContent=label;
                    button.addEventListener('click',async()=>{
                        if(busy||picked!==choice||!dialog.open)return;
                        const mine=revision;
                        busy=true;controls(true);
                        try{
                            const item=window.StudForgeFort.build(sf.generator,conceptPrompt,approved.seed,{...fort,[key]:value});
                            if(!item||item.faults.length)throw Error();
                            const [checked]=await ranked([item]);
                            if(mine!==revision||picked!==choice||!dialog.open)return;
                            if(checked.review?.tier===2)throw Error();
                            const id=JSON.stringify(item.opts.blueprint.ops[0].params);
                            const existing=[...cards.children].find(c=>c.studyId===id);
                            if(!existing&&!optionCard({...item,name:section+' variation · '+item.name},item.model,
                                {name:item.name,direct:true,opts:item.opts,seed:item.seed},checked))throw Error();
                            const target=existing||cards.lastElementChild;
                            target?.scrollIntoView?.({block:'center',inline:'nearest'});
                            target?.focus?.({preventScroll:true});
                            status.textContent=section+' variation ready. Select it to use the change.';
                            critique.textContent=status.textContent;
                        }catch{
                            if(mine===revision)critique.textContent='That variation needs a connection check. Your design is unchanged.';
                        }finally{
                            if(mine===revision){busy=false;controls(false);}
                        }
                    });
                    changes.appendChild(button);
                }
            }
            if(!choice.views) {
                try {
                    choice.views=[choice.image,sf.pieceImages.preview({...draft,reverseStudy:true}),sf.pieceImages.preview({...draft,cutaway:true})];
                }catch { choice.views=[]; }
            }
            choice.views.forEach((src,i)=>{
                if(!src)return;
                const figure=document.createElement('figure'),img=document.createElement('img'),caption=document.createElement('figcaption');
                img.src=src;img.alt=caption.textContent=['Front','Back','Overhead'][i];
                figure.appendChild(img);figure.appendChild(caption);views.appendChild(figure);
            });
            inspect.hidden=!!choice.reviewed||!approved.selection||!approved.sections||!choice.views.every(Boolean)||new Set(choice.views).size!==3;
            study.querySelector('small').hidden=inspect.hidden;
            critique.textContent=choice.critique||'';
        }
        inspect.addEventListener('click',async()=>{
            const current=picked,mine=revision;
            if(!current||!current.approved.selection||current.reviewed||busy||inspect.hidden||!dialog.open)return;
            const {approved}=current;
            current.reviewed=true;
            inspect.disabled=true;
            controls(true);wait('REVIEWING…');
            status.textContent='Reviewing three views and checking the proposed change…';
            try{
                const response=await call({mode:'concepts',review:1,prompt:conceptPrompt,shaped:true,shells:true,
                    colors:draftColors(),selection:approved.selection,referenceImage:referenceImage||undefined,views:current.views},'critique');
                if(mine!==revision||!dialog.open)return;
                if(!response)throw Error();
                current.critique=response.critique;
                const next=response.concept;
                if(!next){status.textContent='Review complete. The selected design is unchanged.';return;}
                const checked=window.FORGE.blueprint.validate({...next.sketch,name:next.name});
                if(!checked.ok||!next.selection)throw Error();
                const model=sf.generator.generateFromPrompt(conceptPrompt,conceptVariant,{fasteners:2,bond:2,blueprint:checked.bp,
                    mounts:approved.mounts,concept:{id:next.id,name:next.name},previewConcept:true});
                const faults=window.StudForgeConcept.quality(model,approved.identity||conceptPrompt);
                const support=window.StudForgeStructure?.inspect(model);
                if(faults.length||!support||support.groups!==1||support.loose||support.balance||
                    (approved.mounts?.length&&!model.fittings)||model.dims?.h<2)throw Error();
                const [before,after]=[current.draft,model].map(m=>JSON.stringify(m.bricks.map(b=>[b.partId,b.color,b.x,b.y,b.z,b.rotY]).sort()));
                if(before===after)throw Error();
                const [item]=await ranked([{model}]);
                const prior=window.StudForgeStructure.inspect(current.draft);
                if(prior?.checks && support.checks?.length>prior.checks.length)throw Error();
                if(mine!==revision||!dialog.open)return;
                if(item.review?.tier===2||!optionCard({...next,name:'Revised · '+response.section,description:response.critique},model,
                    {...approved,...next,mounts:approved.mounts}, {...item,reviewed:true,critique:response.critique}))throw Error();
                status.textContent='Compare the revised '+response.section+' below. The original stays selected until you choose.';
                cards.lastElementChild?.scrollIntoView?.({block:'nearest',inline:'nearest'});
            }catch{
                if(mine===revision)status.textContent='No verified revision was available. Your original design is still selected.';
            }finally{
                if(mine===revision){
                    busy=false;restore();controls(false);inspect.disabled=false;
                    showStudy(current);
                }
            }
        });

        function optionCard(concept,draft,approved,comparison) {
            const card=document.createElement('button');
            card.type='button'; card.className='sfconcept-card'; card.setAttribute('aria-pressed','false');
            let image;
            try { image=sf.pieceImages?.preview(draft); }
            catch(error) { console.warn('Idea preview unavailable',error); }
            if (image) {
                const img=document.createElement('img');
                img.src=image; img.alt=concept.name+' built from '+draft.bricks.length+' pieces';
                card.appendChild(img);
                const step=window.StudForgeConcept.interior(draft,approved.identity)?.step;
                if(comparison?.study){
                    sections.set(img,{model:draft,reverse:true,original:image,name:concept.name});
                    look.hidden=false; look.textContent='Show back view';
                } else if (step!=null) {
                    const layers=[...new Set(draft.bricks.map(b=>b.layer))].sort((a,b)=>a-b);
                    sections.set(img,{model:draft,roof:layers[step+1],original:image,name:concept.name});
                    look.hidden=false;
                }
            } else if (concept.sketch && !concept.recipe && !concept.sketch.ops.some(op=>op.op==='part')) {
                card.innerHTML=window.StudForgeConcept.diagram(concept,window.LEGO_COLORS || {});
            } else return false;
            const add=(tag,text)=>{ const el=document.createElement(tag); el.textContent=text; card.appendChild(el); };
            const label=comparison?.study ? (approved.opts.concept.id==='planned-fort-v1'?'AI plan':'Local study') :
                approved.direct ? 'Ready to build' : '3D draft';
            add('small',label+'  ·  '+draft.bricks.length+' pcs'+
                (draft.dims ? '  ·  '+draft.dims.w+' × '+draft.dims.d+' studs' : ''));
            add('strong',concept.name);
            if (comparison?.vault) {
                const {have,count,missing,estimate,unknown} = comparison.vault;
                add('small', (have ? `You own ${have===count ? 100 : Math.min(99,Math.max(1,Math.round(100*have/count)))}%.` : 'None of these are in your loose bricks yet.') +
                    (missing.size ? ` About $${Math.max(1,Math.round(estimate))} to finish.` : '') +
                    (unknown ? ` ${unknown} to check by hand.` : ''));
                card.lastElementChild.classList.add('vault-fit');
            }
            add('p',concept.description);
            if(draft.fittings?.drive){
                const {size,train}=window.StudForgeTechniques.inspectDrive(draft).drive;
                const label=train?train.ratio+' gears · '+train.direction:size+'L axle';
                add('small','Test build · '+label+' · Turn the crank in Joints');
            } else if(draft.fittings)add('small','Test build · '+draft.fittings.assemblies.map(a=>
                a.kind==='panel'?'Two-pin tile':'Clip and bar').join(' · '));
            else if(concept.skippedMounts)add('small','Showing the standard draft. Optional connectors could not be fitted.');
            if(comparison?.review) {
                const {review,suggested}=comparison;
                const section=document.createElement('span');
                section.className='sf-review'+(review.tier?' flag':'');
                if(suggested||review.tier) {
                    const title=document.createElement('b');
                    title.textContent=suggested?'Suggested build':'Review before building';
                    section.appendChild(title);
                }
                section.appendChild(document.createTextNode(review.summary));
                if(review.matches) section.appendChild(document.createTextNode(' · '+review.matches+(review.matches===1?' common part pairing':' common part pairings')));
                card.appendChild(section);
            }
            const choice={approved,draft,image,fort:comparison?.study?approved.opts.blueprint.ops[0].params:null,
                reviewed:comparison?.reviewed,critique:comparison?.critique};
            if(choice.fort)card.studyId=JSON.stringify(choice.fort);
            card.addEventListener('click',()=>{
                if(busy || edit.value.trim()!==conceptPrompt) return;
                selection=approved; showStudy(choice); build.hidden=false; build.textContent=approved.direct?'Build in 3D':'Build this design';
                cards.querySelectorAll('button').forEach(c=>c.setAttribute('aria-pressed',String(c===card)));
                build.disabled=false;
                status.textContent=concept.name+(approved.direct ? ' selected. Build the model shown.' : ' selected. We’ll add details to this shape.');
            });
            cards.appendChild(card);
            return true;
        }
        async function readyIdeas(prompt,variant,mine,plans=null) {
            let items;
            if (currentPath==='art') {
                let data={identity:'Your image',referenceImage,sources:[],referenceStatus:'image'};
                if (!referenceImage && !Art.school(prompt)) {
                    status.textContent='Add an image to build from its actual colors and outline, or choose Custom 3D for a sculpture.';
                    return;
                }
                if (!referenceImage) {
                    status.textContent='Loading the school artwork…';
                    const response=await fetch('/api/studforge/mascot');
                    if(!response.ok) throw Error('reference-unavailable');
                    data={...data,...await response.json()};
                }
                const pixels=await Art.decode(data.referenceImage);
                if(mine!==revision || !dialog.open) return;
                paintReference(data);
                items=Art.concepts(pixels,!referenceImage,variant).map(c=>{
                    const opts={blueprint:c.recipe,concept:{id:c.id,name:c.name,identity:data.identity,sources:data.sources,referenceStatus:'image'}};
                    return {...c,seed:variant,opts,model:sf.generator.generateFromPrompt(prompt,variant,opts)};
                });
            } else if(window.StudForgeFort?.matches(prompt)&&!referenceImage) {
                items=await ranked(window.StudForgeFort.options(sf.generator,prompt,variant,plans));
            } else {
                items=await ranked(Design.options(sf.generator,prompt,variant));
            }
            if(mine!==revision || !dialog.open) return;
            status.textContent='Rendering the actual pieces…';
            for(const item of items) {
                if(item.recipe && window.StudForgeConcept.quality(item.model).length) continue;
                await new Promise(resolve=>requestAnimationFrame(resolve));
                if(mine!==revision || !dialog.open) return;
                optionCard(item,item.model,{name:item.name,direct:true,opts:item.opts,seed:item.seed},item);
            }
            status.textContent=cards.childElementCount ?
                items[0]?.study ? 'Compare both sides. These designs still need physical checks.' :
                (currentPath==='art' ? 'Choose a finish. Each design uses the pictured reference.' : 'Choose a design to build.') :
                'No ready build passed the checks. Try Custom 3D for a new design.';
        }
        async function previewConcepts(prompt, variant = 0, correction = '', path = pathFor(prompt)) {
            currentPath=path; resetSections();
            const mine = ++revision; conceptPrompt = prompt; conceptVariant = variant; selection = null; cards.replaceChildren(); reference.replaceChildren();
            showChecks([]);
            controls(true); wait('Sketching…');
            status.textContent='Checking the shapes and how the pieces connect…';
            stage('generating');
            revise.textContent=path==='art' ? 'Change backdrop' : 'More designs';
            try {
                if(path!=='custom') {
                    try { await readyIdeas(prompt,variant,mine); }
                    catch { if(mine===revision) status.textContent=path==='art' ? 'Could not read the artwork. Try again or add a PNG, JPEG or WebP.' : 'These builds couldn’t be rendered. Try Custom 3D.'; }
                    return;
                }
                if (offline) { status.textContent='AI design is unavailable here. Try a local build or a photo mosaic.'; return; }
                if(gate && !unlocked) {
                    status.textContent='Checking designer access…';
                    const signedIn=await gate.isUnlocked();
                    if(mine!==revision || !dialog.open) return;
                    const ok=signedIn || await gate.unlock();
                    if(mine!==revision || !dialog.open) return;
                    if(!ok) { status.textContent='The AI designer is in early access. Your idea is still here.'; return; }
                    unlocked=true;
                    const label=document.getElementById('home-ai-status'); if (label) label.textContent='Your prompt goes to OpenAI and uses credits.';
                }
                status.textContent=!referenceImage&&window.StudForgeFort?.matches(prompt)?
                    'Choosing an AI layout from the castle assemblies…':'Creating 3D drafts and checking how the bricks fit…';
                const B = window.FORGE && window.FORGE.blueprint;
                const data = await call({ mode:'concepts', shaped:true, shells:true, prompt, variant, subject:subjectFor(prompt), colors:draftColors(), referenceImage:referenceImage || undefined, correction }, 'concepts');
                if (mine !== revision || !dialog.open) return;
                if (!data || !B || !window.StudForgeConcept) { status.textContent = message(); return; }
                if(Array.isArray(data.plans)&&!referenceImage&&window.StudForgeFort?.matches(prompt)){
                    await readyIdeas(prompt,variant,mine,data.plans);
                    return;
                }
                if (data.sources?.length || data.referenceImage || referenceImage) paintReference(data);
                status.textContent = data.message || 'Choose a sketch to continue.';
                await phase(1);
                if (mine !== revision || !dialog.open) return;
                const rejected = [], reports = [], footprints = new Set(), accepted = [];
                for (const [index, concept] of data.concepts.slice(0, 3).entries()) {
                    const checked = B.validate({ ...concept.sketch, name: concept.name });
                    if (!checked.ok || !concept.selection) continue;
                    // The small structural sketch must already connect properly. A full design may
                    // only refine this approved structure, so floating sketches cannot be choices.
                    const pilot=window.StudForgeTechniques;
                    const requested=pilot?.requests(concept.mounts,checked.bp.base)||[];
                    const mounts=requested.length&&await pilot.prepare(requested)?requested:[];
                    if(mine!==revision||!dialog.open)return;
                    const draft = sf.generator.generateFromPrompt(prompt, variant, { fasteners:2, bond:2, mounts, blueprint: checked.bp, concept: { id: concept.id, name: concept.name }, previewConcept: true });
                    const faults = window.StudForgeConcept.quality(draft, data.identity || prompt);
                    if (draft?.dims) {
                        if(checked.bp.ops.some(op=>op.op==='part')){
                            const support=window.StudForgeStructure?.inspect(draft);
                            if(support&&support.groups>1)faults.push('Connect every section of the foundation with overlapping plates.');
                        }
                        const fingerprint=JSON.stringify(draft.bricks.map(b=>[b.partId,b.x,b.y,b.z,b.rotY]).sort());
                        if (footprints.has(fingerprint)) continue;
                        footprints.add(fingerprint);
                        if(draft.dims.h<2) faults.push('Use a dimensional build with a distinct silhouette.');
                    }
                    if (faults.length) { const report = draftCheck(draft, concept.sketch, index + 1, faults); reports.push(report); rejected.push(`${concept.id}: ${faults.join('; ')}. Support measurements: ${JSON.stringify(report)}`); console.info('StudForge sketch assembly check', report); continue; }
                    accepted.push({concept:{...concept,mounts:draft.fittings?mounts:[],skippedMounts:!!requested.length&&!draft.fittings},model:draft});
                }
                await phase(2);
                const choices=await ranked(accepted);
                if(mine!==revision||!dialog.open) return;
                for(const item of choices) {
                    const {concept,model}=item;
                    optionCard(concept,model,{...concept,identity:data.identity,sources:data.sources,referenceStatus:data.referenceStatus},item);
                }
                showChecks(reports);
                if (!cards.childElementCount && rejected.length && !correction) {
                    if (reports.some(r=>r.interior)) {
                        status.textContent = 'Reworking the interior and checking the roof supports…';
                        return previewConcepts(prompt, variant, 'Rebuild the section from the inside out. Use the base as a floor. Leave clear space over the interior features and carry a thin roof on the perimeter. Retain these assembly constraints: '+rejected.join(' | '),'custom');
                    }
                    status.textContent = 'Refining the layouts so their pieces connect cleanly…';
                    return previewConcepts(prompt, variant, `Structural sketch assembly checks failed: ${rejected.join(' | ')}. Return corrected recognizable sketches with every shape supported. A VERTICAL backing panel does not support details on its front: the engine connects only above/below. For upright models, legs support an overlapping horizontal torso slab; neck/head and overhanging beak sit on connected horizontal slabs. Do not rely on sideways adjacency or rescue supports. Keep each painted x/z column's lowest y on a connected surface; the measured gaps identify unsupported details.`,'custom');
                }
                if (!cards.childElementCount && data.concepts.length) status.textContent = 'These layouts still need refinement before they can be built. Try different looks or revise the idea.';
            } catch { if (mine === revision) status.textContent = message(); }
            finally {
                if (mine === revision) {
                    busy = false; restore(); controls(false);
                    if (cards.childElementCount) {
                        stage('review');
                        cards.scrollLeft=0;
                        status.textContent=path==='art'?'Select a mosaic to build.':'Select a preview to continue.';
                    } else {
                        const error=status.textContent;
                        setupChoices(path==='art'?'photo':'custom', true);
                        status.textContent=error || 'No designs were returned. Try a more specific description.';
                    }
                }
            }
        }
        const switchPath = path => {
            if (busy) return;
            const prompt=edit.value.trim();
            if (!prompt) { edit.focus(); status.textContent='Add a description or choose an image first.'; return; }
            sf.setPrompt(prompt);
            previewConcepts(prompt,conceptVariant+1,'',path);
        };
        revise.addEventListener('click',()=>switchPath(currentPath));
        local.addEventListener('click',()=>{
            const path=pathFor(edit.value.trim());
            if (path==='custom') { upload.focus(); status.textContent='Choose a photo for your mosaic.'; return; }
            switchPath(path);
        });
        custom.addEventListener('click',()=>{ if (!custom.hidden) switchPath('custom'); });
        upload.addEventListener('change', async () => {
            if (!upload.files?.length) return;
            const ticket=++uploadTicket, file=upload.files && upload.files[0];
            const kind=currentPath==='art'?'photo':'custom';
            setupChoices(kind);
            if (!file) return;
            if (file.size>20000000 || !['image/png','image/jpeg','image/webp'].includes(file.type)) {
                status.textContent='Choose a PNG, JPEG or WebP under 20 MB.'; upload.value=''; return;
            }
            const url=URL.createObjectURL(file);
            controls(true); stage('photo');
            try {
                const data=await Art.decode(url);
                if(ticket!==uploadTicket || !dialog.open) return;
                const canvas=document.createElement('canvas');
                canvas.width=data.width; canvas.height=data.height; canvas.getContext('2d').putImageData(data,0,0);
                referenceImage=canvas.toDataURL('image/png');
                if(referenceImage.length>1050000) referenceImage=canvas.toDataURL('image/webp',.88);
                if(referenceImage.length>1050000) throw Error('Reference too large');
                if(!edit.value.trim()) edit.value='Build the main subject of this photo';
                controls(false); setupChoices(kind);
            } catch {
                if(ticket===uploadTicket) { referenceImage=''; upload.value=''; controls(false); setupChoices(kind); status.textContent='This image could not be read. Try a smaller PNG, JPEG or WebP.'; }
            } finally { URL.revokeObjectURL(url); }
        });
        build.addEventListener('click', async () => {
            if (!selection || busy || edit.value.trim() !== conceptPrompt) return;
            const approved = selection, mine = ++revision, prompt = conceptPrompt;
            controls(true); stage('building'); wait('Building…'); status.textContent = 'Adding the details and checking how the pieces fit…';
            try {
                if (approved.direct) {
                    sf.setPrompt(prompt); sf.forge(prompt,approved.seed,approved.opts); closeConcepts(); return;
                }
                let correction = '', previousBlueprint = null;
                for (let attempt = 0; attempt < 2; attempt++) {
                    const d = await design(prompt, conceptVariant, { selection: approved.selection, detailOnly:true, referenceImage: referenceImage || undefined, correction, previousBlueprint });
                    if (mine !== revision || !dialog.open) return;
                    if (!d) {
                        if (lastReason === 'concept-drift' && !attempt) {
                            correction = 'Your last answer changed the approved structure. Return only smaller attached details. Avoid covering the approved silhouette.';
                            status.textContent = 'Keeping your chosen shape while refining the design…';
                            continue;
                        }
                        status.textContent = message();
                        break;
                    }
                    const metadata = { id: approved.id, name: approved.name, identity: approved.identity, sources: approved.sources || [], referenceStatus: approved.referenceStatus, sections:approved.sections, sketch: approved.sketch };
                    await phase(1);
                    if (mine !== revision || !dialog.open) return;
                    const opts = { fasteners:2, bond:2, blueprint: d.blueprint, concept: metadata, mounts:approved.mounts };
                    const candidate = sf.generator.generateFromPrompt(prompt, conceptVariant, opts), faults = window.StudForgeConcept.quality(candidate, approved.identity || prompt);
                    if(approved.mounts?.length&&!candidate.fittings) {
                        status.textContent='The new details obstruct a connector in the approved design.';
                        break;
                    }
                    if (faults.length) {
                        previousBlueprint = d.blueprint;
                        correction = `Assembly check rejected the previous design: ${faults.join('; ')}. Correct the detail operations and their support, keeping the approved structure unchanged.`;
                        if (!attempt) { status.textContent = 'Refining the details so the pieces connect cleanly…'; continue; }
                        status.textContent = 'The new details failed the assembly check.';
                        break;
                    }
                    sf.setPrompt(prompt); sf.forge(prompt, conceptVariant, opts); closeConcepts(); return;
                }
                // Keep a usable choice even if the optional detailing pass fails.
                // Building the checked draft always requires a new click.
                if (approved.sketch && mine===revision && dialog.open) {
                    const {id,name,description,identity,sources,referenceStatus,sketch}=approved;
                    selection={direct:true,seed:conceptVariant,opts:{
                        fasteners:2,bond:2,blueprint:{...sketch,name,description},mounts:approved.mounts,
                        concept:{id,name,identity,sources,referenceStatus,sketch},
                    }};
                    build.textContent='Build draft as shown';
                    status.textContent+=' You can build the original draft as shown, or pick another design.';
                    status.scrollIntoView?.({block:'nearest'});
                }
            } catch { if (mine === revision) status.textContent = message(); }
            finally { if (mine === revision) { busy = false; restore(); controls(false); stage('review'); } }
        });
        // An attachment is private until the user explicitly requests an AI design.
        function setupChoices(kind, keepChecks=false) {
            currentPath=kind==='photo'?'art':'custom';
            selection=null; resetSections(); cards.replaceChildren(); reference.replaceChildren();
            if (!keepChecks) showChecks([]);
            if (referenceImage) paintReference({identity:'Attached photo',referenceStatus:'image'});
            status.textContent='';
            stage('edit');
        }
        function start(kind,prompt='') {
            if (busy) return;
            currentPath='custom';
            referenceImage=''; upload.value=''; edit.value=prompt.slice(0,200);
            conceptPrompt=''; conceptVariant=0; selection=null;
            reference.replaceChildren(); cards.replaceChildren(); showChecks([]); controls(false);
            if (!dialog.open) dialog.showModal();
            dialog.scrollTop=0;
            if (kind==='generate' && edit.value.trim()) {
                sf.setPrompt(edit.value.trim());
                return previewConcepts(edit.value.trim(),0,'','custom');
            }
            const path=kind==='local'?pathFor(edit.value.trim()):'custom';
            if (kind==='local' && path!=='custom' && prompt.trim()) {
                sf.setPrompt(edit.value.trim());
                previewConcepts(edit.value.trim(),0,'',path);
                return;
            }
            setupChoices(kind==='local'?'unmatched':kind);
            if (kind==='attachment') { attach.focus(); upload.click(); }
            else if (kind==='photo') attach.focus();
            else edit.focus();
        }
        sf.addSource?.({id:'photo-design',label:'Photo mosaic',hint:'Turn a photo into brick art on this device',order:8,
            open:()=>start('photo')});
        sf.addSource?.({id:'ai-design',label:'AI designer',hint:'Custom 3D from text or a photo',order:9,
            open:()=>start('custom',input.value.trim())});
        function chooseConcepts(prompt, variant) {
            referenceImage = ''; upload.value = ''; edit.value = prompt;
            if (!dialog.open) dialog.showModal();
            if (Design && Art && pathFor(prompt)==='custom') { start('custom',prompt); return; }
            previewConcepts(prompt, variant);
        }
        paintGenerate();
        function intercept(e) {
            const prompt = input.value.trim();
            if (enabled()) {
                e.stopImmediatePropagation(); e.preventDefault();
                if (prompt) start('generate',prompt);
                else start('custom');
                return;
            }
            if (!prompt) return;
            if (!enabled() && (window.StudForgeArena?.matches(prompt)||window.StudForgeFort?.matches(prompt))) {
                e.stopImmediatePropagation(); e.preventDefault();
                if (!busy) chooseConcepts(prompt,0);
                return;
            }
            if (!enabled() && !(Art && (Art.school(prompt) || Art.artwork(prompt)))) {
                if(!Design || Design.canSuggest(sf.generator,prompt) || (sf.state.prompt===prompt && sf.state.opts?.blueprint)) return;
                e.stopImmediatePropagation(); e.preventDefault();
                start('local',prompt);
                return;
            }
            e.stopImmediatePropagation(); e.preventDefault();
            if (busy) return;
            const same = prompt === sf.state.prompt;
            chooseConcepts(prompt, same ? sf.state.variant + 1 : 0);
        }
        document.addEventListener('click', (e) => { if (e.target && e.target.closest && e.target.closest('#btn-generate')) intercept(e); }, true);
        document.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target === input) intercept(e); }, true);

        // A preview link can open local choices only. Never start a paid request from a URL.
        if (window.location && Art && Design) {
            const params=new URLSearchParams(window.location.search);
            const prompt=params.get('preview')?.trim().slice(0,200);
            if(prompt && !['ref','idea','mosaic','build'].some(k=>params.has(k)) && pathFor(prompt)!=='custom') {
                requestAnimationFrame(()=>{sf.setPrompt(prompt); chooseConcepts(prompt,0);});
            }
        }

        /* ── "OpenAI's take" under the model description ── */
        const desc = document.getElementById('model-desc');
        const take = document.createElement('p'); take.className = 'sfai-take';
        if (desc && desc.parentNode) desc.parentNode.insertBefore(take, desc.nextSibling);
        const cutaway = document.createElement('button');
        cutaway.className = 'sfai-interior';
        cutaway.type = 'button';
        cutaway.hidden = true;
        if (desc && desc.parentNode) desc.parentNode.insertBefore(cutaway, take.nextSibling);
        let insideStep = null;
        function labelInterior() {
            cutaway.hidden = insideStep===null;
            if (!cutaway.hidden) cutaway.textContent = sf.viewer.currentStep === insideStep ? 'Show complete build' : 'Look inside';
        }
        cutaway.addEventListener('click', () => {
            if (insideStep===null) return;
            const inside = sf.viewer.currentStep !== insideStep;
            sf.stopPlay();
            if (sf.studio?.trayOn) sf.studio.setTray(false);
            if (sf.studio?.spinning) sf.studio.setSpin(false);
            if (sf.viewer.explodeProgress) sf.setExplode(0);
            sf.goStep(inside ? insideStep : sf.viewer.maxLayer);
            sf.viewer.setPresetView(inside ? 'top' : 'iso');
        });
        sf.on('step', labelInterior);
        function paintTake(model) {
            insideStep = window.StudForgeConcept?.interior(model, model?.concept?.identity)?.step ?? null;
            labelInterior();
            const bp = model && model.blueprint, brief = model && model.brief;
            take.classList.remove('local', 'designed'); take.textContent = '';
            if(window.StudForgeFort&&bp?.ops?.[0]?.op==='fort-v1'){
                if(sf.viewer?.spherical&&!sf.viewer.sharedPose){
                    sf.studio?.setSpin(false);
                    sf.viewer.spherical.theta=.36;
                    sf.viewer.spherical.phi=1.28;
                    sf.viewer.updateCameraPosition();
                }
                take.classList.add('designed');
                take.textContent=model.concept?.id==='planned-fort-v1'?'PROTOTYPE · AI plan, local assemblies':'PROTOTYPE · Local castle study';
            }
            else if(window.StudForgeTechniques&&['test-lander','test-sunset','test-gearbox','test-gears'].includes(model?.concept?.id)){
                take.classList.add('designed');take.textContent='TEST EXAMPLE · Generated locally';
            }
            else if (bp?.ops?.[0]?.op==='art') { take.classList.add('designed'); take.textContent='BRICK ART · '+(model.concept?.identity || 'Your reference'); }
            else if (bp) {
                take.classList.add('designed');
                const head = document.createElement('strong'); head.textContent = model.concept?.id === 'ready-o2' ? 'StudForge ready build' : 'Designed with AI';
                take.appendChild(head);
                if (bp.tagline && !model.description?.includes(bp.tagline)) take.appendChild(document.createTextNode(bp.tagline));
            }
            else if (brief) take.textContent = `OpenAI's take: ${brief.tagline || brief.description || brief.subject}`;
            else if (model && !model.reference) { take.classList.add('local'); take.textContent = 'BUILT ON THIS DEVICE'; }
        }
        sf.on('model', paintTake);
        paintTake(sf.model);

        sf.ai = {
            start, generate:prompt=>start('generate',prompt),
            get mode() { return mode; }, set mode(m) { setMode(m); },
            get enabled() { return enabled(); }, set enabled(v) { setMode(v ? 'brief' : 'off'); },
            previewLocal(prompt) {
                if (!window.StudForgeFort?.matches(prompt)&&!Design?.canSuggest(sf.generator,prompt)) return false;
                if(!busy) chooseConcepts(prompt,0);
                return true;
            },
            ask, design, get offline() { return offline; },
        };
    }

    if (window.studForge) init();
    else document.addEventListener('studforge:ready', init, { once: true });
})();
