import {hasGuide, displayGuide, frame, inventory, validateGuide} from './assembly-core.mjs?v=3';
import {canPlan,customGuide} from './custom-guide.mjs?v=4';
import {guideNotes} from './build-notes.mjs?v=3';
import {manualMatch} from './manual-links.mjs?v=1';

// The gallery consumes the query when it restores the idea at startup.
const query = new URLSearchParams(location.search);
const target = query.has('idea') && !query.has('build') && !query.has('ref') &&
    new Map([['roof','join'],['wheels','wheel'],['hinge','hinge'],['joints','joints'],['review','review']]).get(query.get('guide'));

const isArtwork=m=>!!window.StudForgeTechniques&&m?.blueprint?.ops?.[0]?.op==='art';
const driveTitles={
    compoundShafts:'Fit the three shafts',compoundStops:'Space the two gear planes',
    innerPair:'Mesh the inner pair',outerPair:'Mesh the outer pair',
    cornerBase:'Start the corner supports',cornerHoles:'Align the two axes',cornerCap:'Cap the two supports',
    bevelInput:'Fit the input bevel',bevelOutput:'Turn the drive through 90°',inputArm:'Attach the front crank',sidePointer:'Fit the side pointer',
    engineBase:'Raise the crank supports',engineBearings:'Line up the crank bearings',
    engineHeight:'Space the cylinder supports',engineTop:'Seat the upper bearings',
    crankCore:'Assemble the crankshaft',crankEnds:'Center the crankshaft',pistonHeads:'Connect both pistons',
    cylinderBlock:'Lower both cylinders',cylinderPins:'Secure and test the engine',
    foundation:'Start the drive frame',bearings:'Align the bearings',rails:'Brace the sides',cap:'Tie the frame together',
    pairShafts:'Fit the two axles',idlerShafts:'Fit the three axles',trainStops:'Space the axles',
    meshGear:'Mesh the next gear',pointer:'Fit the output pointer',
    shaft:'Slide in the axle',bushes:'Fit both bushes',driveGear:'Fit the rear gear',crank:'Attach and test the crank',
};
const instructions={
    compoundShafts:'From the front, insert the 12L axle on the left and 10L axles in the middle and right end holes. Leave about 3¼ studs behind the first two and 2¼ behind the last.',
    compoundStops:'On the left axle, fit two bushes at each end. Fit a full bush behind each other bearing. Use a half bush at the middle front and a full one at the right front.',
    innerPair:'Rear view. Mesh the small blue gear on the center shaft with the large output gear on your left. Slide both up to the bushes.',
    outerPair:'Rear view. Place the large blue gear on the same shaft as the small blue one. Turn the input axle until its small gear meshes with it.',
    cornerBase:'Place the two blocks on adjacent edges with a clear corner between them.',
    cornerHoles:'Line up the middle holes in each pair. One pair faces the front and the other faces right.',
    cornerCap:'Bridge each pair with its own plate. Leave the space between the supports open.',
    bevelInput:'Hold the bevel gear and a half bush inside the frame. Slide a 5L axle from the front through the center holes, bush and gear.',
    bevelOutput:'Fit the second gear and half bush from above. Slide the side axle inward and align a tooth with a gap on the first gear.',
    inputArm:'Slide on the outer half bush and long crank. Leave slight play beside the bearing.',
    sidePointer:'Fit the outer half bush and short pointer. Check for one full side turn per crank turn.',
    engineBase:'Raise both ends of the platform. Leave room for the crankshaft to swing between them.',
    engineBearings:'Place the Technic bricks with the rows of holes facing you. Check the center holes line up.',
    engineHeight:'Add two plates to each bearing to space the upper supports two studs above the crank axis.',
    engineTop:'Fit the two top Technic bricks. Keep the middle open for the cylinders.',
    crankCore:'Slide a connecting rod onto each offset crank pin. Join the two ends to the center piece with the pins on opposite sides. Lower the unit into the gap.',
    crankEnds:'Slide a 4L axle through the front and a 3L through the rear bearing into the crank ends. Fit two front bushes and one rear bush, then the crank.',
    pistonHeads:'Press each piston socket onto its rod. Keep both piston crowns pointing upward.',
    cylinderBlock:'Lower the open cylinders over the pistons and line up their side holes with the upper bearings.',
    cylinderPins:'Slide two 7L axles through the holes on either side of center. Secure each end with a half bush. Turn the crank and check both strokes.',
    foundation:'Seat the bottom plate on all four corners. Both bearing bricks will stand on this plate.',
    bearings:'Place a Technic brick across each end. Look through the rows of holes to check they line up.',
    rails:'Fit a rail along each long edge. Leave the center hollow for the axle.',
    cap:'Press the top plate across both bearings and the side rails. Check the bearing holes are still clear.',
    shaft:'Slide the shaft through both center holes. Leave half a stud more axle at the rear for the thicker gear.',
    bushes:'Slide one bush on from each end. Leave a little play beside each bearing so the shaft turns freely.',
    pairShafts:'Count from the left at the front. Slide the 12L axle through hole 2 and the 10L through hole 4. Leave about 2¼ studs behind each.',
    idlerShafts:'From the front, fit the 12L axle in the left hole and 10L axles in the center and right end holes. Leave 2½ studs behind the center and 2¼ behind the others.',
    trainStops:'Fit one bush behind each bearing and one in front. Add two more at the front of the 12L input. Leave slight play at the bearings.',
    driveGear:'Rear view. Press the gear onto the input axle behind its rear bush.',
    meshGear:'Rear view. Turn the free axle until a tooth enters a gap in the previous gear. Slide the gear flush with its neighbor and check both spin freely.',
    pointer:'Front view. Fit the short pointer on the rightmost axle. Spin it before attaching the longer crank.',
    crank:'Press the end cross hole onto the front of the axle. Turn the crank through a full circle and check for rubbing.',
    pins:'Insert the two half pins from the front into separate round holes. Leave both hollow studs facing you.',
    face:'Line up the underside of the tile with both exposed studs. Press straight in from the front.',
    flap:'Point the jaws toward the model. Press the clip onto the exposed bar from the front. Check clearance before moving it.',
    pair:'Press the lower pieces onto the underside of the top part. Then place the group as shown.',
    wheel:'Fit each tire around its wheel, then press the wheel onto the axle pin.',
    axle:'Slide each wheel onto the exposed axle pin from the side.',
    pane:'Fit the glass into the window frame, then place the frame.',
    door:'Clip the door into the frame before you install it.',
    hinge:'Line up the hinge with its base. Check that it can still turn.',
    turntable:'Snap the top onto the turntable base and check its rotation.',
    clip:'Line up each part with its matching connector before pressing it into place.',
    join:'Lower the finished roof onto the exposed supports. No new parts are needed.',
    park:'Set the wheels on the base as shown. They should be free to roll.',
};
const warnings={
    loose:'This section may be loose. Check the surface below for an exposed stud.',
    connector:'Check this connection by hand. The attachment order is uncertain.',
    brace:'Support these pieces by hand and check how they attach before continuing.',
};

function init() {
    const sf = window.studForge;
    const panel = sf.registerPanel({id:'assembly-guide', group:'build', order:1});
    panel.body.innerHTML = `<button type="button" class="action-btn primary">Open assembly guide <small>Beta</small></button>
        <p class="sfref-hint">Build modules separately, then see where they fit. Saves your place separately on this device.</p>`;
    const launch = panel.body.querySelector('button');
    const hint=panel.body.querySelector('p'),defaultHint=hint.textContent;
    const report=document.createElement('details');
    report.className='sf-engineering';
    panel.body.appendChild(report);
    const advice={
        balance:'Check the base. The estimated center of weight falls outside the footprint.',
        single:'Check the single stud carrying this section. A wider connection may help.',
        offset:'Check the overhang. Its estimated load sits beyond its supports.',
        loose:'Check for a stud under this section. The surface may be smooth.',
        axis:'This assembly may miss its pivot. Inspect the pin and connection.',
        locked:'This group also connects to a fixed part. Check the attachment before trying to move it.',
        blocked:'The hinge may touch another part. Check the fit before moving it.',
        rub:'This tire may rub against a nearby part. Check for clearance.',
    };
    let reviewByBrick=new Map(),reviewSteps=[];
    function summary(m) {
        report.hidden=true;
        report.replaceChildren();
        report.open=false;
        reviewByBrick=new Map();
        const structure=window.StudForgeStructure?.inspect(m);
        if(!structure) return;
        const motion=window.StudForgeMechanics?.inspect(m);
        for(const {i,kind} of structure.checks) reviewByBrick.set(m.bricks[i],kind);
        for(const {i,reason} of motion?.issues||[]) reviewByBrick.set(m.bricks[i],reason);
        const n=reviewByBrick.size;
        function add(tag,text) {
            const el=document.createElement(tag);
            el.textContent=text;
            report.appendChild(el);
            return el;
        }
        report.hidden=false;
        add('summary','Build checks · '+(n?n+' to review':structure.assessed+' supports checked'));
        const parts=structure.assessed;
        add('p',parts+' supported parts measured. '+structure.bridges+' span more than one support.');
        const r=m.reinforcement;
        if(r) add('p','Reinforced layout · '+[r.seams&&r.seams+' fewer aligned seams',r.risks&&r.risks+' fewer support warnings',r.saved&&r.saved+' fewer parts'].filter(Boolean).join(' · '));
        if(motion?.rig) add('p','Try Joints to inspect '+motion.rig.controls.map(c=>c.label.toLowerCase()).join(', ')+'.');
        if(motion?.unsupported) add('p','Some joint types could not be checked.');
        if(n) {
            const types=new Map();
            for(const kind of reviewByBrick.values()) types.set(kind,(types.get(kind)||0)+1);
            const names={single:'single stud',offset:'overhang',balance:'balance',loose:'loose group',axis:'pivot alignment',locked:'extra attachment',blocked:'hinge obstruction',rub:'tire clearance'};
            add('p',[...types].map(([k,count])=>count+' × '+names[k]).join(' · '));
            const button=add('button','Review flagged steps →');
            button.type='button';
            button.onclick=()=>{shortcut='review';launch.click();shortcut=null;};
        }
        add('small','Estimates use part shapes and support positions. Test strength and movement with real pieces.');
    }
    const dialog = document.createElement('dialog');
    dialog.id = 'sf-guide';
    dialog.setAttribute('aria-labelledby','sg-title');
    dialog.innerHTML = `<header><div><small>ASSEMBLY GUIDE · BETA</small><h2 id="sg-title"></h2></div>
        <select aria-label="Jump to assembly"></select><button data-close aria-label="Close assembly guide" autofocus>✕</button></header>
        <div class="sg-view"></div>
        <aside><small data-status></small><h3 aria-live="polite"></h3><p data-help></p>
            <button type="button" data-chart hidden>Inspect in 3D</button>
            <p data-alert hidden></p>
            <button type="button" data-review hidden>Next check →</button>
            <label><input type="checkbox" checked> Highlight placements</label>
            <button type="button" data-lift hidden aria-pressed="false">Lift section</button>
            <button data-isolate aria-pressed="false">Show new pieces only</button>
            <a data-printed hidden target="_blank" rel="noopener noreferrer"></a>
            <div data-notes hidden></div>
            <div class="sg-parts"></div>
            <a data-manual target="_blank" rel="noopener">LEGO instructions ↗</a></aside>
        <footer><button data-prev>← Back</button><span></span><input type="range" min="1" aria-label="Guide step"><button data-next>Next →</button></footer>`;
    document.body.appendChild(dialog);
    const el = selector => dialog.querySelector(selector);
    const jump = el('select'), slider = el('footer input'), list = el('.sg-parts'), stage = el('.sg-view');
    const isolate = el('[data-isolate]'), images = sf.pieceImages;
    const meshes = new Map(), faded = new Map(), marked = new Map();
    const highlightControl = el('aside input');
    const lift=el('[data-lift]');
    let shortcut, previewStep,chartMode,art;
    let demoChart=query.get('example')==='sunset'&&query.get('guide')==='chart';
    const chart=el('[data-chart]');
    let model, bricks, plan, studio, index, key, isolated, scheduled,notes,raised;
    function update(m) {
        if (dialog.open) dialog.close();
        model = m;
        const custom=canPlan(m)||isArtwork(m);
        summary(custom?m:null);
        panel.section.hidden = !custom && !hasGuide(m?.reference);
        hint.textContent=custom?'Follow a suggested build order in small groups. Check the fit with real pieces. Progress stays on this device.':defaultHint;
        if(isArtwork(m))hint.textContent='Test guide · Use a numbered color chart for each region. Switch to 3D to check the layers.';
        if(m?.fittings)hint.textContent='Test guide · Build the body first. Jump to the connector steps to fit the front details.';
        if(m?.fittings?.drive)hint.textContent='Test guide · Build the hollow frame, align the bearings and slide in the axle. Try the crank in Joints.';
        if(m?.fittings?.drive?.seat.kind==='gears')hint.textContent='Test guide · Fit the bearings and axles, then turn the crank. Inspect the moving parts in the Virtual Test Bench.';
        if(demoChart&&isArtwork(m)&&m.concept?.id==='test-sunset'){
            requestAnimationFrame(()=>{if(demoChart&&model===m&&!document.querySelector('dialog[open]'))launch.click();});
        }
        if(custom&&m.repairs?.length) {
            const count=m.repairs.length;
            hint.textContent+=' '+count+' smooth support'+(count===1?' was':'s were')+' replaced with studded plates.';
        }
    }
    sf.on('model',update);
    document.addEventListener('studforge:techniques',()=>{if(isArtwork(sf.model))update(sf.model);},{once:true});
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
        el('[data-notes]').replaceChildren();
        stage.replaceChildren();
        studio = plan = bricks = notes = null;
    }

    // Preserve placement transforms and reuse cached geometry. Each guide owns
    // its own objects and faded materials, independent of the main model's pose.
    function draw({step,scope,visible,active},keepPose=false) {
        if(chartMode){
            studio.close();
            art.drawChart(stage,plan,bricks,index,window.LEGO_COLORS);
            return;
        }
        const saved=keepPose?{rotation:studio.pose.rotation.clone(),pan:studio.pose.pan.clone(),zoom:studio.pose.zoom}:null;
        const flagged=previewStep&&step.review?.map(r=>r.index);
        const group = new THREE.Group(), highlight = new Set(flagged?.length&&!isolated?flagged:active);
        const emphasize = highlightControl.checked && !isolated && highlight.size < visible.length;
        for (const i of isolated ? active : visible) {
            if (!meshes.has(i)) {
                const part=studio.createPlacement(bricks[i],0);
                part.userData.restY=part.position.y;
                meshes.set(i,part);
            }
            const mesh = meshes.get(i);
            mesh.position.y=mesh.userData.restY;
            if(raised && highlight.has(i)) mesh.position.y+=Math.max(2,Math.min(9,Math.max(model.dims?.w||0,model.dims?.d||0)*.22));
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
        if(['driveGear','meshGear','innerPair','outerPair'].includes(step.action))group.rotation.y=Math.PI;
        const bounds = new THREE.Box3().setFromObject(group);
        const size = bounds.getSize(new THREE.Vector3());
        const scale = 6 / Math.max(size.x,size.y,size.z,.01);
        group.scale.setScalar(scale);
        bounds.getCenter(group.position).multiplyScalar(-scale);
        studio.close();
        studio.present(stage,group,scope.name);
        if(saved) {
            studio.pose.rotation.copy(saved.rotation);
            studio.pose.pan.copy(saved.pan);
            studio.pose.zoom=saved.zoom;
            studio.invalidate();
        } else if (step.flip || manualMatch(plan,index)?.underside) studio.action('flip');
    }

    function paint(keepPose=false) {
        try {
            const f = frame(plan,index), {step,scope,active} = f;
            const child = step.join && plan.modules[step.join[0]];
            const copies = (scope.copies?.length || 0)+1;
            const rows = new Map();
            for (const i of inventory(plan,step)) {
                const b = bricks[i];
                if (b.segment) continue;
                const k = [b.partId,b.color].join('|');
                if (!rows.has(k)) rows.set(k,{...b, quantity:0});
                rows.get(k).quantity++;
            }
            const n = active.filter(i => !bricks[i].segment).length;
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
            const alert=el('[data-alert]');
            const review=step.review||[];
            alert.hidden=!step.caution&&!review.length;
            const messages=step.caution?[warnings[step.caution]]:[];
            for(const kind of new Set(review.map(r=>r.kind))) {
                if(kind===step.caution) continue;
                const ids=[...new Set(review.filter(r=>r.kind===kind).map(r=>'#'+r.id))];
                messages.push(ids.join(', ')+' · '+advice[kind]);
            }
            alert.textContent=messages.join(' ');
            const next=el('[data-review]');
            next.hidden=!review.length||reviewSteps.length<2;
            next.textContent='Next check ('+(reviewSteps.indexOf(index)+1)+' of '+reviewSteps.length+') →';
            if(plan.custom) {
                el('[data-status]').textContent=scope.name+' · Suggested order';
                if(step.action==='park') el('h3').textContent='Position '+child.name.toLowerCase();
                if(step.action==='pins')el('h3').textContent='Seat the half pins';
                if(step.action==='face')el('h3').textContent='Attach the facing tile';
                if(step.action==='flap')el('h3').textContent='Clip onto the bar';
                if(driveTitles[step.action])el('h3').textContent=driveTitles[step.action];
                if(step.action==='join') el('h3').textContent='Attach the roof';
                if(step.action==='wheel'||step.action==='axle') el('h3').textContent='Fit the wheels';
                if(step.action==='hinge') el('h3').textContent='Connect the hinge';
                if(step.action==='pair') el('h3').textContent='Build this section first';
                if(step.action==='pane') el('h3').textContent='Assemble the windows';
                if(step.action==='door') el('h3').textContent='Fit the door';
                if(step.action==='base'&&first) el('h3').textContent=step.at?'Start the '+scope.name.toLowerCase():'Start the base';
                if(!isolated) {
                    const foundation=step.at?'Build this section separately on a flat surface.':'Lay out the base on a flat surface.';
                    const text=instructions[step.action]||(step.action==='base'?foundation:
                        step.flip?'Turn the build over and attach the pieces from below.':'Press the new pieces into place as shown.');
                    el('[data-help]').textContent=raised?'The section is raised for inspection. Rotate to check its alignment, then lower it into place.':text;
                }
                if(plan.chart){
                    el('[data-status]').textContent='TEST · '+plan.chart.size+' × '+plan.chart.size+' studs · Top edge up';
                    el('h3').textContent=step.title+' · '+n+(n===1?' piece':' pieces');
                    el('[data-help]').textContent=chartMode?'Each outline is one piece. Match its number to the list. Continue across the dotted edge with the same piece.':
                        'Rotate the view to check the backing and raised details.';
                    chart.textContent=chartMode?'Inspect in 3D':'Show color chart';
                }
                if(!keepPose) notes.update(index);
            }
            if(!keepPose) el('aside').scrollTop=0;
            lift.hidden=!plan.custom||!child||isolated;
            lift.textContent=raised?'Lower into place':step.action==='join'?'Lift roof':'Lift vehicle';
            lift.setAttribute('aria-pressed',String(raised));
            list.replaceChildren();
            images.prune();
            for (const b of rows.values()) {
                const row = document.createElement('div');
                const icon = document.createElement('span'), name = document.createElement('div');
                const shade = document.createElement('small');
                name.textContent = b.quantity + ' × ' + ((plan.custom && window.LEGO_PARTS[b.partId]?.name) || BrickBuilder.partInfo(b.geometryId || b.partId)?.name || b.partName || b.partId);
                const code=plan.chart?'Color '+(plan.chart.palette.indexOf(b.color)+1)+' · ':'';
                shade.textContent = code+(window.LEGO_COLORS[b.color]?.name || b.color) + ' · #' + b.partId;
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
            isolate.hidden = first||chartMode;
            highlightControl.parentElement.hidden = chartMode||(isolate.hidden && !review.length) || isolated;
            isolate.setAttribute('aria-pressed',String(isolated));
            isolate.textContent = isolated ? 'Show in place' : child ? 'Show assembly only' : 'Show new pieces only';
            draw(f,keepPose);
            if (!previewStep) try { localStorage.setItem(key,String(plan.original[index])); } catch { /* Browsing without storage */ }
        } catch (error) {
            console.warn('Assembly guide',error);
            dialog.close();
            sf.toast('Guide unavailable. The regular build view is still available.');
        }
    }
    function go(i, preview=false) {
        previewStep = preview === true;
        cancelAnimationFrame(scheduled);
        index = Math.max(0,Math.min(i,plan.steps.length-1));
        isolated = false;
        raised = false;
        paint();
    }
    launch.onclick = async () => {
        const request = model;
        if(!request) return;
        launch.disabled = true;
        try {
            if(isArtwork(request)){
                art ||= await import('./art-guide.mjs');
                if(model!==request)return;
                ({bricks,plan}=art.chartGuide(request));
            } else if(canPlan(request)) {
                ({bricks,plan}=customGuide(request,window.StudForgeContacts,window.LEGO_PARTS,
                    window.StudForgeConcept.interior(request)));
            } else {
                const {setId:id,guide}=request.reference;
                const response = await fetch('data/guides/'+id+'.json?v='+guide);
                if (!response.ok) throw Error('Guide unavailable');
                const data = await response.json();
                if (request !== model) return;
                if (data.revision !== guide) throw Error('Guide revision changed');
                bricks=model.bricks;
                plan = displayGuide(validateGuide(data,id,bricks),bricks);
            }
            chartMode=!!plan.chart;
            chart.hidden=!chartMode;
            key = 'studforge.guide.v1:'+plan.id+':'+plan.revision;
            let start = 0;
            try { start = parseInt(localStorage.getItem(key),10) || 0; } catch {}
            el('#sg-title').textContent = model.name;
            el('[data-manual]').hidden=!!plan.custom;
            if(plan.custom) el('[data-manual]').removeAttribute('href');
            else el('[data-manual]').href = 'https://www.lego.com/en-us/service/building-instructions/'+plan.id.split('-')[0];
            el('[data-notes]').hidden=!plan.custom;
            if(plan.custom) notes=guideNotes(el('[data-notes]'),plan,go);
            slider.max = plan.steps.length;
            jump.replaceChildren(new Option(plan.custom?'Jump to step…':'Jump to assembly…',''),new Option('Start of guide','0'));
            const pages=new Set();
            for(let i=0;i<plan.steps.length;i++) {
                const printed=manualMatch(plan,i);
                if(!printed||pages.has(printed.url)) continue;
                pages.add(printed.url);
                jump.add(new Option('LEGO p. '+printed.page+' · Step '+printed.number,String(i)));
            }
            const seen = new Set();
            reviewSteps=[];
            plan.steps.forEach((s,i) => {
                const m = plan.modules[s.at];
                if(plan.custom) {
                    s.review=(s.add||[]).filter(j=>reviewByBrick.has(bricks[j]))
                        .map(j=>({kind:reviewByBrick.get(bricks[j]),id:bricks[j].partId,index:j}));
                    if(s.review.length) reviewSteps.push(i);
                    const suffix=s.title&&s.title!==plan.steps[i-1]?.title?s.title:
                        driveTitles[s.action]?driveTitles[s.action]:
                        s.action==='pins'?'Seat half pins':s.action==='face'?'Fit tile':s.action==='flap'?'Clip onto bar':
                        s.action==='park'?'Position vehicle':s.join?'Attach roof':
                        s.review.length?'Inspect #'+s.review[0].id:s.caution?'Check support':!seen.has(s.at)&&s.at?'Build '+m.name.toLowerCase():
                        s.action==='pair'?'Build together':s.flip?'Underside':
                        s.action==='wheel'||s.action==='axle'?'Fit wheels':s.action==='hinge'?'Fit hinge':'';
                    if(suffix||i&&i%20===0) jump.add(new Option('Step '+(i+1)+(suffix?' · '+suffix:''),String(i)));
                    seen.add(s.at);
                    return;
                }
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
            const focus = demoChart&&plan.chart&&request.concept?.id==='test-sunset' ? plan.steps.findIndex(s=>s.phase==='Color field') :
                shortcut==='review' ? (reviewSteps[0]??-1) :
                plan.custom && shortcut ? plan.steps.findIndex(s=>s.action===shortcut) : -1;
            demoChart=false;
            if (focus >= 0) {
                go(focus,true);
                if (shortcut==='join' && dialog.open) lift.click();
            } else go(plan.original.findLastIndex(i => i<=start));
        } catch (error) {
            console.warn('Assembly guide',error);
            if (studio) release();
            sf.toast(canPlan(request)?'Could not prepare this guide. The regular build view is still available.':'Could not match this guide. Try reopening the original kit.');
        } finally { launch.disabled = false; }
    };
    el('[data-close]').onclick = () => dialog.close();
    dialog.onclose = release;
    dialog.onkeydown = e => {
        e.stopPropagation();
        if (e.target.matches('input,select,summary')) return;
        if (e.key === 'ArrowLeft') go(index-1);
        if (e.key === 'ArrowRight') go(index+1);
    };
    el('[data-review]').onclick=()=>go(reviewSteps[(reviewSteps.indexOf(index)+1)%reviewSteps.length],true);
    el('[data-prev]').onclick = () => go(index-1);
    el('[data-next]').onclick = () => index+1 === plan.steps.length ? dialog.close() : go(index+1);
    chart.onclick=()=>{chartMode=!chartMode;isolated=false;paint();};
    isolate.onclick = () => { isolated = !isolated; raised=false; paint(true); };
    lift.onclick=()=>{ raised=!raised; paint(true); };
    highlightControl.onchange = () => draw(frame(plan,index),true);
    jump.onchange = () => { if (jump.value !== '') go(Number(jump.value)); };
    slider.oninput = () => {
        cancelAnimationFrame(scheduled);
        scheduled = requestAnimationFrame(() => go(Number(slider.value)-1));
    };
    if (target && canPlan(model)) {
        const initial = model;
        requestAnimationFrame(()=>{
            if (model !== initial || dialog.open) return;
            if(target==='joints') {
                if(sf.articulation?.supported) {
                    sf.articulation.setActive(true);
                    sf.showPanel('pose');
                } else report.open=true;
                return;
            }
            shortcut = target;
            launch.click();
            shortcut = null;
        });
    }
}

if (window.studForge) init();
else document.addEventListener('studforge:ready',init,{once:true});
