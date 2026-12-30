import {hasGuide, displayGuide, frame, inventory, validateGuide} from './assembly-core.mjs?v=2';
import {manualMatch} from './manual-links.mjs?v=1';

function init() {
    const sf = window.studForge;
    const panel = sf.registerPanel({id:'assembly-guide', group:'build', order:1});
    panel.body.innerHTML = `<button type="button" class="action-btn primary">Open assembly guide <small>Beta</small></button>
        <p class="sfref-hint">Build modules separately, then see where they fit. Saves your place separately on this device.</p>`;
    const launch = panel.body.querySelector('button');
    const dialog = document.createElement('dialog');
    dialog.id = 'sf-guide';
    dialog.setAttribute('aria-labelledby','sg-title');
    dialog.innerHTML = `<header><div><small>ASSEMBLY GUIDE · BETA</small><h2 id="sg-title"></h2></div>
        <select aria-label="Jump to assembly"></select><button data-close aria-label="Close assembly guide" autofocus>✕</button></header>
        <div class="sg-view"></div>
        <aside><small data-status></small><h3 aria-live="polite"></h3><p data-help></p>
            <label><input type="checkbox" checked> Highlight placements</label>
            <button data-isolate aria-pressed="false">Show new pieces only</button>
            <a data-printed hidden target="_blank" rel="noopener noreferrer"></a>
            <div class="sg-parts"></div>
            <a data-manual target="_blank" rel="noopener">LEGO instructions ↗</a></aside>
        <footer><button data-prev>← Back</button><span></span><input type="range" min="1" aria-label="Guide step"><button data-next>Next →</button></footer>`;
    document.body.appendChild(dialog);
    const el = selector => dialog.querySelector(selector);
    const jump = el('select'), slider = el('footer input'), list = el('.sg-parts'), stage = el('.sg-view');
    const isolate = el('[data-isolate]'), images = sf.pieceImages;
    const meshes = new Map(), faded = new Map(), marked = new Map();
    const highlightControl = el('aside input');
    let model, plan, studio, index, key, isolated, scheduled;
    function update(m) {
        if (dialog.open) dialog.close();
        model = m;
        panel.section.hidden = !hasGuide(m?.reference);
    }
    sf.on('model',update);
    update(sf.model);

    function release() {
        cancelAnimationFrame(scheduled);
        images.closeInspection();
        for (const material of [...faded.values(),...marked.values()]) material.dispose();
        faded.clear();
        marked.clear();
        meshes.clear();
        list.replaceChildren();
        images.prune();
        studio = plan = null;
    }

    // Preserve placement transforms and reuse cached geometry. Each guide owns
    // its own objects and faded materials, independent of the main model's pose.
    function draw({step,scope,visible,active}) {
        const group = new THREE.Group(), highlight = new Set(active);
        const emphasize = highlightControl.checked && !isolated && active.length < visible.length;
        for (const i of isolated ? active : visible) {
            if (!meshes.has(i)) meshes.set(i,studio.createPlacement(model.bricks[i],0));
            const mesh = meshes.get(i);
            group.add(mesh);
        }
        studio.finishMaterials();
        for (const i of isolated ? active : visible) {
            meshes.get(i).traverse(obj => {
                if (!obj.isMesh) return;
                const real = obj.userData.guideOriginal ||= obj.material;
                if (!emphasize) { obj.material = real; return; }
                const isNew = highlight.has(i), cache = isNew ? marked : faded;
                if (!cache.has(real)) {
                    const mat = real.clone();
                    mat.color.set(isNew ? 0xff9900 : 0x4a6789);
                    mat.emissive?.set(isNew ? 0x602400 : 0x000000);
                    mat.envMapIntensity = .22;
                    if (isNew) {
                        mat.transparent = false;
                        mat.opacity = 1;
                        mat.transmission = 0;
                    }
                    cache.set(real,mat);
                }
                obj.material = cache.get(real);
            });
        }
        const bounds = new THREE.Box3().setFromObject(group);
        const size = bounds.getSize(new THREE.Vector3());
        const scale = 6 / Math.max(size.x,size.y,size.z,.01);
        group.scale.setScalar(scale);
        bounds.getCenter(group.position).multiplyScalar(-scale);
        studio.close();
        studio.present(stage,group,scope.name);
        if (step.flip || manualMatch(plan,index)?.underside) studio.action('flip');
    }

    function paint() {
        try {
            const f = frame(plan,index), {step,scope,active} = f;
            const child = step.join && plan.modules[step.join[0]];
            const copies = (scope.copies?.length || 0)+1;
            const rows = new Map();
            for (const i of inventory(plan,step)) {
                const b = model.bricks[i];
                if (b.segment) continue;
                const k = [b.partId,b.color].join('|');
                if (!rows.has(k)) rows.set(k,{...b, quantity:0});
                rows.get(k).quantity++;
            }
            const n = active.filter(i => !model.bricks[i].segment).length;
            const first = active.length === f.visible.length;
            const printed=manualMatch(plan,index),link=el('[data-printed]');
            link.hidden=!printed;
            if(printed) {
                link.href=printed.url;
                link.textContent='LEGO step '+printed.number+' · PDF p. '+printed.page+' ↗';
            } else link.removeAttribute('href');
            el('[data-status]').textContent = scope.name + ' · ' + (step.inferred || model.stepKind === 'layers' ? 'Estimated order' : 'Community model');
            el('h3').textContent = child ? (first ? 'Set in place' : step.join.length > 1 ? 'Attach ×' + step.join.length : 'Attach') + ' · ' + child.name :
                copies > 1 ? 'Make ' + copies + ' copies' :
                step.flip || printed?.underside ? 'Underside · Add ' + n + (n===1 ? ' piece' : ' pieces') :
                n ? 'Add ' + n + (n===1 ? ' piece' : ' pieces') : 'Check the detail';
            el('[data-help]').textContent = isolated ? 'Showing this step in its original colors.' :
                child ? 'Fit the finished assembly in place. No extra pieces needed.' :
                copies>1 ? 'Build one as shown. The quantities below cover all copies.' :
                step.flip || printed?.underside ? 'The view is flipped to show the underside.' :
                n ? 'Use the parts shown below.' : 'Check the shape against the model. No additional pieces needed.';
            list.replaceChildren();
            images.prune();
            for (const b of rows.values()) {
                const row = document.createElement('div');
                const icon = document.createElement('span'), name = document.createElement('div');
                const shade = document.createElement('small');
                name.textContent = b.quantity + ' × ' + (BrickBuilder.partInfo(b.geometryId || b.partId)?.name || b.partName || b.partId);
                shade.textContent = (window.LEGO_COLORS[b.color]?.name || b.color) + ' · #' + b.partId;
                name.appendChild(shade);
                row.append(icon,name);
                list.appendChild(row);
                images.modelImage(icon,{partId:b.partId,colorKey:b.color});
            }
            list.scrollTop = 0;
            slider.value = index+1;
            el('footer span').textContent = (index+1) + ' / ' + plan.steps.length;
            el('[data-prev]').disabled = !index;
            el('[data-next]').textContent = index+1 === plan.steps.length ? 'Done ✓' : 'Next →';
            jump.value = '';
            isolate.hidden = first;
            highlightControl.parentElement.hidden = isolate.hidden || isolated;
            isolate.setAttribute('aria-pressed',String(isolated));
            isolate.textContent = isolated ? 'Show in place' : child ? 'Show assembly only' : 'Show new pieces only';
            draw(f);
            try { localStorage.setItem(key,String(plan.original[index])); } catch { /* Browsing without storage */ }
        } catch (error) {
            console.warn('Assembly guide',error);
            dialog.close();
            sf.toast('Guide unavailable. The regular build view is still available.');
        }
    }
    function go(i) {
        cancelAnimationFrame(scheduled);
        index = Math.max(0,Math.min(i,plan.steps.length-1));
        isolated = false;
        paint();
    }
    launch.onclick = async () => {
        const request = model, id = request.reference.setId;
        launch.disabled = true;
        try {
            const response = await fetch('data/guides/'+id+'.json?v='+request.reference.guide);
            if (!response.ok) throw Error('Guide unavailable');
            const data = await response.json();
            if (request !== model) return;
            if (data.revision !== request.reference.guide) throw Error('Guide revision changed');
            plan = displayGuide(validateGuide(data,id,model.bricks),model.bricks);
            key = 'studforge.guide.v1:'+id+':'+plan.revision;
            let start = 0;
            try { start = parseInt(localStorage.getItem(key),10) || 0; } catch {}
            el('#sg-title').textContent = model.name;
            el('[data-manual]').href = 'https://www.lego.com/en-us/service/building-instructions/'+id.split('-')[0];
            slider.max = plan.steps.length;
            jump.replaceChildren(new Option('Jump to assembly…',''),new Option('Start of guide','0'));
            const pages=new Set();
            for(let i=0;i<plan.steps.length;i++) {
                const printed=manualMatch(plan,i);
                if(!printed||pages.has(printed.url)) continue;
                pages.add(printed.url);
                jump.add(new Option('LEGO p. '+printed.page+' · Step '+printed.number,String(i)));
            }
            const seen = new Set();
            plan.steps.forEach((s,i) => {
                const m = plan.modules[s.at];
                if (seen.has(s.at) || !s.at || (m.end-m.start < 35 && !m.copies && m.parent && !model.stepKind?.includes('layers'))) return;
                jump.add(new Option((i+1)+' · '+m.name+(m.copies ? ' ×'+(1+m.copies.length) : ''),String(i)));
                seen.add(s.at);
            });
            jump.add(new Option('Finished model',String(plan.steps.length-1)));
            sf.stopPlay();
            studio = images.inspector ||= new PieceInspector(sf.viewer);
            studio.brickBuilder.heavyLeft = BrickBuilder.HEAVY_BUDGET;
            sf.viewer.inspectingPiece = true;
            dialog.showModal();
            go(plan.original.findLastIndex(i => i<=start));
        } catch (error) {
            console.warn('Assembly guide',error);
            if (studio) release();
            sf.toast('Could not match this guide. Try reopening the original kit.');
        } finally { launch.disabled = false; }
    };
    el('[data-close]').onclick = () => dialog.close();
    dialog.onclose = release;
    dialog.onkeydown = e => {
        e.stopPropagation();
        if (e.target.matches('input,select')) return;
        if (e.key === 'ArrowLeft') go(index-1);
        if (e.key === 'ArrowRight') go(index+1);
    };
    el('[data-prev]').onclick = () => go(index-1);
    el('[data-next]').onclick = () => index+1 === plan.steps.length ? dialog.close() : go(index+1);
    isolate.onclick = () => { isolated = !isolated; paint(); };
    highlightControl.onchange = () => draw(frame(plan,index));
    jump.onchange = () => { if (jump.value !== '') go(Number(jump.value)); };
    slider.oninput = () => {
        cancelAnimationFrame(scheduled);
        scheduled = requestAnimationFrame(() => go(Number(slider.value)-1));
    };
}

if (window.studForge) init();
else document.addEventListener('studforge:ready',init,{once:true});
