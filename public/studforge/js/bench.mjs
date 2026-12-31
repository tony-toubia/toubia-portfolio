import {comparison,roleName,axleFit,joinedFit} from './technic-bench.mjs?v=3';
import {canPlan} from './custom-guide.mjs?v=3';

export async function enabled(host,request) {
    if(['localhost','127.0.0.1','[::1]'].includes(host))return true;
    if(!host.endsWith('.vercel.app'))return false;
    try {
        // A protected preview needs its existing same-origin sign-in.
        const r=await request('/api/studforge/bench',{cache:'no-store',credentials:'same-origin',redirect:'error'});
        return r.ok&&(await r.json()).preview===true;
    } catch {return false;}
}
const add=(parent,tag,text,cls)=>{
    const el=document.createElement(tag);
    if(cls)el.className=cls;
    if(text!==undefined)el.textContent=text;
    parent.append(el);
    return el;
};
function button(parent,text,fn,cls){
    const b=add(parent,'button',text,cls);
    b.type='button';b.onclick=fn;
    return b;
}
const caption=(kind)=>({pin:'Pin',axle:'Axle',hybrid:'Axle pin'})[kind];
const label=r=>caption(r.kind)+' '+r.l+'L · #'+r.id;
const degrees=x=>x.toFixed(1)+'°';
const small=(p,t)=>add(p,'small',t);

function mount(sf,pilot) {
    const panel=sf.registerPanel({id:'virtual-test-bench',group:'build',order:2});
    const open=button(panel.body,pilot?'Virtual Test Bench':'Build review',start,'vt-open');
    if(pilot)small(open,'TEST');
    const modal=add(document.body,'dialog',undefined,'vt');
    modal.setAttribute('aria-labelledby','vt-title');
    const header=add(modal,'header');
    const title=add(header,'div');
    small(title,pilot?'VIRTUAL TEST BENCH   /   TEST MODE':'BUILD REVIEW   /   PROTOTYPE');
    const name=add(title,'h2');name.id='vt-title';
    const close=button(header,'×',()=>modal.close(),'vt-close');
    close.setAttribute('aria-label','Close test bench');
    const layout=add(modal,'div',undefined,'vt-layout');
    const left=add(layout,'section');
    const stage=add(left,'div','Preparing model…','vt-stage');
    const strip=add(left,'div',undefined,'vt-strip');
    const sidebar=add(layout,'section',undefined,'vt-side');
    const status=add(sidebar,'p');status.setAttribute('role','status');
    const nav=add(sidebar,'div',undefined,'vt-nav');
    const body=add(sidebar,'div',undefined,'vt-body');
    let model,worker,studio,view,profile,attempt=0,timer,initialTab;
    const query=new URLSearchParams(location.search);
    let requested=query.get('bench');
    const images=sf.pieceImages;
    const clones=new Map(),meshes=new Map();
    const clear=()=>{
        attempt++;worker?.terminate();worker=null;clearTimeout(timer);
        if(studio)images.closeInspection();
        studio=null;
        for(const mat of clones.values())mat.dispose();
        meshes.clear();clones.clear();view=null;
        body.replaceChildren();nav.replaceChildren();strip.replaceChildren();
        stage.textContent='Preparing model…';
    };
    modal.addEventListener('close',()=>{if(!modal.open)clear();});
    modal.addEventListener('keydown',e=>e.stopPropagation());
    function update(m){
        if(modal.open){modal.close();clear();}
        model=m;
        panel.section.hidden=!m?.bricks?.length||!(canPlan(m)||pilot&&(m.reference||m.kind==='mechanism')&&m.bricks.some(b=>b.matrix));
        if(requested&&!panel.section.hidden&&(
            query.has('ref')?query.get('ref')===m.reference?.setId:
            query.get('example')==='garrison'&&m.blueprint?.ops?.[0]?.op==='fort-v1'||
            query.get('example')==='lander'&&m.concept?.id==='test-lander'||
            query.get('example')==='gearbox'&&m.concept?.id==='test-gearbox'||
            query.get('example')==='gears'&&m.concept?.id==='test-gears'||
            query.has('idea')&&!m.reference&&query.get('idea')===sf.state.prompt)){
            initialTab=requested.toLowerCase();
            requested=null;
            requestAnimationFrame(()=>{if(model===m&&!document.querySelector('dialog[open]'))start();});
        }
    }
    sf.on('model',update);
    update(sf.model);
    function draw() {
        const {ids,changes,isolated,context,description}=view;
        const visible=isolated?ids:context;
        const group=new THREE.Group();
        view.group=group;
        const focus=new Set(ids);
        studio.close();
        studio.brickBuilder.heavyLeft=BrickBuilder.HEAVY_BUDGET;
        const updated=new Map(changes?.map(r=>[r.i,r.brick]));
        for(const i of visible) {
            const b=updated.get(i)||model.bricks[i];
            if(!b)continue;
            if(!meshes.has(b)){
                const mesh=studio.createPlacement(b,0);
                mesh.userData.benchRest={position:mesh.position.toArray(),quaternion:mesh.quaternion.clone()};
                meshes.set(b,mesh);
            }
            const mesh=meshes.get(b),rest=mesh.userData.benchRest;
            mesh.position.fromArray(rest.position);mesh.quaternion.copy(rest.quaternion);
            if(isolated&&view.separated&&view.offsets.has(i)) mesh.position.add(view.offsets.get(i));
            mesh.updateMatrix();
            group.add(mesh);
        }
        studio.finishMaterials();
        for(const i of visible) {
            const mesh=meshes.get(updated.get(i)||model.bricks[i]);
            mesh?.traverse(obj=>{
                if(!obj.isMesh)return;
                const original=obj.userData.benchMaterial ||= obj.material;
                if(isolated||!focus.size){obj.material=original;return;}
                const selected=focus.has(i);
                const key=original.uuid+selected;
                if(!clones.has(key)) {
                    const mat=original.clone();
                    mat.color.set(selected?0xffb71a:0x7387a0);
                    mat.emissive?.set(selected?0x703500:0);
                    mat.transparent=!selected;mat.opacity=selected?1:.30;
                    mat.depthWrite=selected;mat.transmission=0;
                    clones.set(key,mat);
                }
                obj.material=clones.get(key);
            });
        }
        if(isolated&&view.separated) {
            // Look across the shaft, with the second pin (if any) above the first.
            const [first,next]=view.pinIds;
            const x=view.offsets.get(first).clone().normalize();
            const y=next!==undefined?
                meshes.get(model.bricks[next]).position.clone().sub(meshes.get(model.bricks[first]).position):
                new THREE.Vector3(0,1,0);
            if(!y.lengthSq()||Math.abs(y.clone().normalize().dot(x))>.99){
                if(Math.abs(x.z)<.9)y.set(0,0,1);
                else y.set(1,0,0);
            }
            const z=new THREE.Vector3().crossVectors(x,y).normalize();
            y.crossVectors(z,x).normalize();
            const basis=new THREE.Matrix4().makeBasis(x,y,z);
            group.quaternion.setFromRotationMatrix(basis).invert();
        }
        if(view.rear)group.rotation.y=Math.PI;
        const bounds=new THREE.Box3().setFromObject(group),size=bounds.getSize(new THREE.Vector3());
        const scale=6/Math.max(.01,size.x,size.y,size.z);
        group.scale.setScalar(scale);
        bounds.getCenter(group.position).multiplyScalar(-scale);
        view.center=group.position.clone();
        studio.present(stage,group,description);
        if(view.rear){
            const distance=studio.camera.position.length();
            studio.camera.position.set(.16,.18,1).setLength(distance);
            studio.camera.lookAt(0,0,0);
        }
        if(view.underside)studio.action('flip');
        view.pose?.();
        strip.replaceChildren();
        add(strip,'strong',description);
        if(isolated&&view.offsets)
            button(strip,view.separated?'Reassemble':'Separate parts',()=>{view.separated=!view.separated;draw();});
        if(ids.length&&ids.length<context.length)
            button(strip,isolated?'Show in place':'Isolate',()=>{view.isolated=!isolated;draw();});
    }
    const show=(description,ids=[],opts={})=>{
        view={description,ids:[...new Set(ids.filter(Number.isInteger))],context:opts.context||model.bricks.map((_,i)=>i),
            isolated:!!opts.isolated,offsets:opts.offsets,pinIds:opts.pinIds,changes:opts.changes,underside:opts.underside,pose:opts.pose,rear:opts.rear};
        draw();
    };
    function tabs(items) {
        for(const [text,fn] of items)button(nav,text,event=>{
            for(const b of nav.children)b.setAttribute('aria-pressed',String(b===event.currentTarget));
            body.replaceChildren();
            fn();
            sidebar.scrollTop=0;
        });
        const first=[...nav.children].find(b=>b.textContent.toLowerCase()===initialTab)||nav.firstChild;
        initialTab=null;
        first.click();
    }
    function error(msg) {
        clear();
        stage.textContent='No changes made';
        status.textContent=msg;
        button(body,'Try again',start);
    }
    function start(){
        clear();
        const token=attempt;
        name.textContent=model.name||'Custom build';
        status.textContent='Checking connections on this device…';
        if(!modal.open)modal.showModal();
        const ref=!!model.reference || model.kind==='mechanism';
        if(!ref&&model.bricks.length>5000) {
            status.textContent='This test currently covers generated builds up to 5,000 pieces.';
            stage.textContent='Large build';if(pilot)sizing();return;
        }
        try {
            worker=new Worker(new URL('./bench-worker.mjs?v=4',import.meta.url),{type:'module'});
            timer=setTimeout(()=>error('This build took too long to check.'),60000);
            worker.onerror=()=>{if(token===attempt)error('Unable to start the test. Try reloading StudForge.');};
            worker.onmessage=({data})=>{
                if(token!==attempt||!modal.open)return;
                if(data.progress!==undefined){status.textContent='Checking assembly steps · '+data.progress+'%';return;}
                clearTimeout(timer);worker.terminate();worker=null;
                if(data.error){error(data.error);return;}
                try {
                    sf.stopPlay();
                    studio=images.inspector ||= new PieceInspector(sf.viewer);
                    sf.viewer.inspectingPiece=true;
                    status.textContent='Local estimate · No physical results recorded';
                    if(data.reference)reference(data.reference);
                    else generated(data.result);
                } catch(e){console.warn('Virtual Test Bench',e);error('Unable to display the test result.');}
            };
            worker.postMessage({model:{bricks:model.bricks,reference:ref,fittings:model.fittings},interior:ref?null:window.StudForgeConcept.interior(model)});
            if(pilot&&!profile)fetch('data/technic.json',{cache:'no-cache'}).then(r=>r.ok?r.json():null).then(p=>{
                if(p?.version===1) {
                    profile=p;
                    if(modal.open&&token===attempt)body.querySelector('[data-compare]')?.dispatchEvent(new Event('refresh'));
                }
            }).catch(()=>{});
        }catch{error('This browser could not run the local test.');}
    }

    function section(title,text) {
        const box=add(body,'div',undefined,'vt-card');
        add(box,'h3',title);
        if(text)add(box,'p',text);
        return box;
    }
    // Keep long kits usable on touchscreens without thousands of DOM rows.
    function choose(box,rows,describe,select) {
        if(!rows.length)return;
        const list=add(box,'select');list.setAttribute('aria-label',box.firstChild.textContent);
        rows.forEach((row,i)=>list.add(new Option(describe(row,i),i)));
        list.onchange=()=>select(rows[Number(list.value)]);
        list.onchange();
        return list;
    }
    function rotate(control,value){
        for(const joint of control.joints) {
            const deg=value*joint.factor;
            const q=new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(...joint.axis).normalize(),deg*Math.PI/180);
            for(const i of joint.members){
                const mesh=meshes.get(model.bricks[i]);
                if(!mesh||mesh.parent!==view.group)continue;
                const home=mesh.userData.benchRest;
                mesh.position.fromArray(StudForgeArticulation.rotatePoint(home.position,joint.pivot,joint.axis,deg));
                mesh.quaternion.copy(home.quaternion).premultiply(q);mesh.updateMatrix();
            }
        }
        studio.invalidate();
    }
    function inspectGears(d,control){
        const {train,shafts}=d;
        const card=section(train.ratio+' · '+train.direction);
        const modes=add(card,'div',undefined,'vt-modes');
        const slider=add(card,'input');slider.type='range';slider.min=control.min;slider.max=control.max;slider.value=0;
        slider.setAttribute('aria-label','Crank angle');
        const actions=add(card,'div',undefined,'vt-modes');
        const roles=shafts.map((_,i)=>!i?'Input':i===shafts.length-1?'Output':'Idler');
        const readouts=shafts.map((s,i)=>add(add(card,'div',roles[i]+' · '+train.teeth[i]+' teeth','vt-measure'),'b'));
        let angle=0,tick;
        function pose(){
            slider.value=Math.round(angle);
            readouts.forEach((out,i)=>out.textContent=Math.round(angle*train.factors[i])+'°');
            rotate(control,angle);
        }
        function pause(){
            cancelAnimationFrame(tick);tick=null;
            play.textContent='Play';
        }
        const play=button(actions,'Play',()=>{
            if(tick!=null)return pause();
            play.textContent='Pause';
            let last=performance.now();
            function advance(time){
                if(!modal.open||!play.isConnected)return pause();
                angle+=Math.max(0,Math.min(80,time-last))*.09;
                last=time;
                // Three input turns return every supported gear to rest.
                if(angle>control.max)angle-=control.max;
                pose();
                tick=requestAnimationFrame(advance);
            }
            tick=requestAnimationFrame(advance);
        });
        button(actions,'Reset angle',()=>{pause();angle=0;pose();});
        slider.oninput=()=>{pause();angle=Number(slider.value);pose();};
        const views=[
            ['Teeth',shafts.map(s=>s.gear),true,'Rear view · '+[...train.teeth].reverse().join(' ← ')+' teeth'],
            ['Linkage',d.members,false,'Crank and pointer · frame hidden'],
            ['Full build',undefined,false,'Turn the crank to move the pointer'],
        ];
        for(const [name,context,rear,title] of views){
            const mode=button(modes,name,()=>{
                for(const b of modes.children)b.setAttribute('aria-pressed',String(b===mode));
                show(title,[],{context,pose,rear});
            });
        }
        modes.firstChild.click();
        const factor=train.factors.at(-1),turns=Math.abs(factor);
        small(card,'One crank turn moves the pointer '+(turns===1?'one turn':turns<1?'a third of a turn':'three turns')+
            (factor>0?' in the same direction.':' in the opposite direction.'));
        if(shafts.length===3)small(card,'The idler adds a second reversal without changing the final speed.');
        if(model.concept?.id==='test-gears'){
            const samples=section('Compare gear trains');
            for(const row of [[['reduction','3:1 · Slower'],['speedup','1:3 · Faster']],[['equal','1:1 · Direct'],['idler','1:1 · Idler']]]){
                const links=add(samples,'div',undefined,'vt-modes');
                for(const [key,text] of row){
                    const active=key===model.fittings.drive.seat.train;
                    const link=button(links,text,()=>{
                        if(!active)location.assign(location.pathname+'?example=gears&bench=gears&train='+key);
                    });
                    link.setAttribute('aria-pressed',String(active));
                }
            }
        }
        const fit=section('Shafts and bearings');
        for(const [i,s] of shafts.entries())
            add(add(fit,'div',roles[i]+' · #'+s.id,'vt-measure'),'b',s.size+'L · '+s.spare.toFixed(1)+' spare');
        small(fit,'Two round bearings per axle. Adjacent centers are '+train.meshes[0].distance+' studs apart. Check friction and play by hand.');
    }
    function inspectFrame(d,control){
        const card=section('Hand-cranked drive');
        const modes=add(card,'div',undefined,'vt-modes');
        const angle=add(card,'label','Turn the crank');
        const degrees=add(angle,'strong');
        const slider=add(card,'input');slider.type='range';slider.min=control.min;slider.max=control.max;slider.value=0;
        slider.setAttribute('aria-label','Crank angle');
        const pose=()=>{
            degrees.textContent=slider.value+'°';
            rotate(control,Number(slider.value));
        };
        slider.oninput=pose;
        const parts=[...d.frame,...d.members];
        // Removing the cap and the near rail is a viewing aid only.
        const views=[['Cutaway',parts.filter(i=>i!==d.frame[5]&&i!==d.frame[4])],['Frame',parts],['Full build',[]]];
        for(const [name,ids] of views){
            const mode=button(modes,name,()=>{
                for(const b of modes.children)b.setAttribute('aria-pressed',String(b===mode));
                show(name==='Cutaway'?'Cap and side rail hidden':name,[],{context:ids.length?ids:undefined,pose});
            });
        }
        modes.firstChild.click();
        button(card,'Reset angle',()=>{slider.value=0;pose();});
        small(card,'The crank, shaft, gear and two bushes turn together. The bearing bricks stay fixed.');
        const fit=section(d.size+'L cross axle · #'+d.id);
        const rows=[['Frame between outer faces',d.depth],['Two bushes',2],['Gear and crank',1.5],['Running clearance',d.play]];
        for(const [label,n] of rows)add(add(fit,'div',label,'vt-measure'),'b',n+' studs');
        add(fit,'strong',d.required.toFixed(1)+' studs needed · '+d.spare.toFixed(1)+' spare');
        small(fit,'Two round bearings support the shaft. The gear and crank grip its cross section. Check end play and friction by hand.');
        if(model.concept?.id==='test-gearbox'){
            const samples=section('Compare frame depths');
            const links=add(samples,'div',undefined,'vt-modes');
            for(const depth of [4,6,8]){
                const link=button(links,depth+' studs',()=>{
                    if(depth!==d.depth)location.assign(location.pathname+'?example=gearbox&depth='+depth+'&bench=drive');
                });
                link.setAttribute('aria-pressed',String(depth===d.depth));
            }
            small(samples,'Open another local example to compare the shaft and supports.');
        }
    }
    function generated(r) {
        const {balance,steps,shell}=r,weak=balance.weakest;
        const options=[['Handling',()=>{
            const risk=r.risks[0];
            if(!risk)show('Finished build');
            const holds=section('Single-stud connections',r.risks.length?
                r.risks.length+' hanging or offset connections support multiple pieces. Losing one stud leaves the highlighted branch without a path to the base.':
                'No multi-piece hanging or offset branch found on one known stud.');
            if(risk) {
                const text=add(holds,'p');
                choose(holds,r.risks,k=>'Step '+k.step+' · '+k.kind+' · '+k.members.length+' pieces',k=>{
                    text.textContent='Inspect #'+model.bricks[k.upper].partId+' and #'+model.bricks[k.lower].partId+
                        '. Estimated load center is '+k.arm.toFixed(1)+' studs from the connection.';
                    show('Step '+k.step+' · '+k.kind,[k.upper,k.lower,...k.members],{underside:k.kind==='hanging'});
                });
            }
            small(holds,r.stacks+' centered stacks set aside. Stud grip and unknown connectors are unmeasured.');
            const lift=section('Pick up from above',!r.tried?'No eligible group for the grip test.':r.grips.length?
                'A single stud could carry the section below the grip. Try supporting the base instead.':
                'No vulnerable grip identified in the groups we could test.');
            for(const g of r.grips)button(lift,'Lift by #'+model.bricks[g.grip].partId+' · '+g.count+' pieces below',
                ()=>show('Grip and load connection',[g.grip,g.upper,g.lower]));
            small(lift,r.tried+' top grips tried. Only fully mapped groups qualify. No force limit assumed.');
            const checks=section('Support review',r.assessed+' studded placements measured · '+r.checks.length+' checks to review.');
            if(r.checks.length) {
                const names={offset:'Overhang',balance:'Balance',loose:'Loose group',single:'Single stud'};
                const list=add(checks,'select');list.setAttribute('aria-label','Support warning');
                r.checks.forEach(({kind,i},j)=>list.add(new Option(names[kind]+' · #'+model.bricks[i].partId,j)));
                const focus=()=>show('Support · '+list.selectedOptions[0].text,[r.checks[list.value].i]);
                list.onchange=focus;button(checks,'Inspect support',focus);
            }
        }],['Balance',()=>{
            let active=weak;
            const groups=[...balance.samples,...shell.samples].sort((a,b)=>b.members.length-a.members.length);
            const pose=()=>{
                if(!active)return;
                const q=new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(...active.axis),Number(range.value)*Math.PI/180);
                view.group.quaternion.copy(q);
                view.group.position.copy(view.center).applyQuaternion(q);
                studio.invalidate();
            };
            const base=section('Tilt and sideways push',balance.tested+' of '+model.bricks.length+' pieces in regular groups on the floor. Select a group below to tilt it.');
            const range=add(base,'input');
            range.type='range';range.min='0';range.max='45';range.value='5';
            range.setAttribute('aria-label','Table tilt in degrees');
            const stress=add(base,'strong');stress.setAttribute('aria-live','polite');
            const estimate=add(base,'p');
            const trial=shell.weakest;
            let shellText;
            if(trial){
                const box=section('Estimate with specialty parts',shell.tested+' additional pieces. Assume upright parts above the base are held rigidly, including unverified connections.');
                shellText=add(box,'strong');
                small(box,'Two estimates for the same group. Only the volume weights of nonrectangular parts change. Actual weights are unknown.');
                button(box,'Inspect weakest estimate',()=>{
                    selectGroup(trial);
                });
            }
            const guide=section('During assembly',steps.screened+' of '+steps.total+' intermediate steps had a testable group. '+steps.complete+' had full coverage.');
            const count=add(guide,'p');
            range.oninput=()=>{
                const g=Math.tan(Number(range.value)*Math.PI/180);
                stress.textContent=range.value+'° tilt · equivalent to '+g.toFixed(2)+' g sideways';
                pose();
                estimate.textContent=active?(g>=active.g?'Tipping risk':'Below the tipping point')+
                    (active.full!==undefined?' in the specialty estimate. Lower limit ':' in the selected group. Estimated limit ')+degrees(Math.max(0,active.angle))+'.':'Finished balance unknown.';
                count.textContent=steps.thresholds.filter(x=>x<=g).length+' tested steps reach the tipping point at this tilt.';
            };
            const list=add(base,'select');list.setAttribute('aria-label','Group to tilt');
            const placeholder=new Option('Choose a finished group','');
            placeholder.disabled=true;list.add(placeholder);
            const describe=g=>g.members.length+(g.members.length===1?' piece':' pieces')+
                (g.full===undefined?' · Regular':' · Estimated')+' · '+degrees(Math.max(0,g.angle));
            groups.forEach((g,i)=>list.add(new Option((i+1)+'. '+describe(g),i)));
            function selectGroup(g) {
                active=g;
                const example=g?.full!==undefined?g:trial;
                if(example)shellText.textContent=example.members.length+' pieces · Full weight '+degrees(Math.max(0,example.full))+
                    ' · Half weight '+degrees(Math.max(0,example.half));
                list.value=g?String(groups.indexOf(g)):'';
                list.hidden=!groups.length;
                show(g?describe(g):'Finished build',g?.members,{pose});
                range.oninput();
            }
            list.onchange=()=>selectGroup(groups[Number(list.value)]);
            selectGroup(groups[0]);
            if(weak)button(base,'Inspect weakest regular group',()=>selectGroup(weak));
            const w=steps.weakest;
            if(w)button(guide,'Inspect step '+w.step+' · '+degrees(Math.max(0,w.angle)),()=>{active=w;list.value='';show(w.scope+' · step '+w.step+' · '+w.members.length+' pcs',w.members,{context:w.visible,pose});range.oninput();});
            if(steps.visited<steps.total)small(guide,'Sampled '+steps.visited+' steps to limit processing time.');
            small(guide,'Assumes rigid groups, no sliding and weight proportional to occupied volume. A steady push approximates one direction of shaking. Impacts and flex are untested.');
        }],['Joints',()=>{
            show('Moving assemblies',r.controls.flatMap(c=>c.members));
            const joint=section('Travel from rest',r.controls.length?'Move one group at a time to check its range.':'No supported moving groups measured.');
            if(r.controls.length) {
                const angle=add(joint,'strong');
                const slider=add(joint,'input');slider.type='range';slider.setAttribute('aria-label','Joint angle');
                choose(joint,r.controls,c=>c.label+' · '+c.min+'° to '+c.max+'°',c=>{
                    slider.min=c.min;slider.max=c.max;slider.value=0;
                    function pose(){
                        angle.textContent=c.label+' · '+slider.value+'°';
                        rotate(c,Number(slider.value));
                    }
                    slider.oninput=()=>{if(view.pose===pose)pose();else show(c.label,c.members,{pose});};
                    show(c.label,c.members,{pose});
                });
            }
            if(r.unsupported)small(joint,r.unsupported+' unsupported connections.');
            const names={locked:'Extra attachment',rub:'Tire clearance',axis:'Axis alignment',blocked:'Obstruction'};
            for(const issue of r.issues)button(joint,names[issue.reason]||'Inspect joint',()=>show('Check the fit',[issue.i,issue.blocker]));
            small(joint,'Combined motion, friction and tolerances still need a physical check.');
        }]];
        if(r.trials.length)options.splice(1,0,['Compare',()=>{
            let trial=r.trials[0];
            const card=section('Support a hanging section');
            const spec=add(card,'p');
            const before=button(card,'Original',()=>swap(false));
            const after=button(card,'Reinforced',()=>swap(true));
            function swap(on){
                before.setAttribute('aria-pressed',String(!on));after.setAttribute('aria-pressed',String(on));
                show(on?'Reinforced · preview':'Original connection',[trial.anchor,...trial.changes.map(x=>x.i)],{changes:on?trial.changes:[],isolated:true,underside:true});
            }
            const result=section('Same piece count');
            const tally=add(result,'p'),studs=add(result,'strong');
            function compare(t){
                trial=t;
                spec.textContent='Try '+t.sizes.map(s=>'1×'+s).join(', ')+' plates from the body outward. The outside tips stay in place.';
                tally.textContent=t.before+' → '+t.after+' support warnings across the build. '+t.attempts+(t.attempts===1?' layout considered.':' layouts considered.');
                studs.textContent='Studs per join · '+t.contacts.map(n=>'1 → '+n).join('  /  ');
                swap(true);
            }
            if(r.trials.length>1)choose(card,r.trials,(t,i)=>'Option '+(i+1)+' · #'+model.bricks[t.anchor].partId,compare);
            else compare(trial);
            small(result,'Extra length extends under the body. Check the appearance, reach and fit. This preview does not change your build or parts list.');
        }]);
        if(r.mounts)options.unshift(['Mounts',()=>inspectMounts(r.mounts)]);
        if(r.drive?.train)options.unshift(['Gears',()=>inspectGears(r.drive,r.controls[0])]);
        else if(r.drive)options.unshift(['Drive',()=>inspectFrame(r.drive,r.controls[0])]);
        options.push(['Axle sizing',()=>{show('Finished build');sizing(r.drive);}]);
        options.push(['Build review',async()=>{
            show('Full model');
            const card=section('Prototype','Checking the guide and catalog…');
            const active=model;
            const {reviewBuild}=await import('./design-audit.mjs?v=2');
            const report=await reviewBuild(sf,active,r);
            if(!card.isConnected||active!==model)return;
            card.querySelector('p').textContent=report.count+' pieces'+(report.budget?' · target '+report.budget:'')+
                (report.coverage?' · every piece accounted for across '+report.steps+' steps.':' · guide coverage unverified.');
            const parts=section('Parts and colors',report.verified==null?'Catalog unavailable.':
                report.verified+' of '+report.count+' pieces have an exact catalog match. Estimated subtotal for matched pieces $'+
                report.estimate.toFixed(2)+'. Check availability before buying.');
            if(report.unknown?.length) {
                choose(parts,report.unknown,p=>p.qty+' × #'+p.part+' · '+p.color,p=>{
                    const ids=active.bricks.flatMap((b,i)=>String(b.partId)===p.part&&b.color===p.color?[i]:[]);
                    show('Unverified color or mold',ids);
                });
            }
            const issues=section('Before a physical build',report.concerns.length?report.concerns.join(' · '):'No additional flags in these checks.');
            small(issues,report.feedback.built+' successful step reports · '+report.feedback.problems+' reported problems.');
            const outstanding=section('Still required');
            for(const item of report.required)add(outstanding,'p',item);
            button(outstanding,'Download review',()=>{
                const link=document.createElement('a');
                const url=URL.createObjectURL(new Blob([JSON.stringify(report,null,2)],{type:'application/json'}));
                link.href=url;link.download='studforge-review.json';link.click();
                setTimeout(()=>URL.revokeObjectURL(url),30000);
            });
        }]);
        // The public review exposes guide and support checks only.
        tabs(pilot?options:[options.at(-1),...options.filter(([title])=>['Handling','Balance'].includes(title))]);
    }

    function sizing(drive) {
        const card=section('Size a straight axle','Measure along the axle in studs. Count each wheel, beam or gear once.');
        function number(text,value,max,step,target=card){
            const row=add(target,'label',text);
            const field=add(row,'input');field.type='number';field.inputMode='decimal';
            field.min='0';field.max=max;field.step=step;field.value=value;
            return field;
        }
        if(drive)small(card,'Loaded from the input shaft. Each full bush counts as two half bushes. Edits are estimates only.');
        const stack=number('Combined part widths',drive?.stack??2,64,.5),gap=number('Gaps and clearance',drive?drive.depth-2+drive.play:0,64,.1),bushes=number('Half bushes',drive?.bushes??2,20,1);
        const result=add(card,'strong');result.setAttribute('aria-live','polite');
        card.oninput=()=>{
            const inputs=[stack,gap,bushes];
            const fit=inputs.every(i=>i.validity.valid)&&axleFit({stack:stack.valueAsNumber,gap:gap.valueAsNumber,bushes:bushes.valueAsNumber});
            result.textContent=!fit?'Enter positive widths and whole numbers of bushes.':
                !fit.size?'No single catalog length covers this span. Check the coupler option below.':
                Number(fit.required.toFixed(2))+' studs required · '+fit.size+'L axle · '+Number(fit.spare.toFixed(2))+' studs spare';
        };
        card.oninput();
        small(card,'Nominal length only. Check end clearance, support spacing, available colors and fit by hand.');
        const join=section('Two axles and a coupler','Leave 2 studs for the inline coupler. Enter the length needed outside it on each side, including retainers.');
        const left=number('Left of coupler',2,31,.5,join),right=number('Right of coupler',3,31,.5,join);
        const pair=add(join,'strong');pair.setAttribute('aria-live','polite');
        const visual=add(join,'div',undefined,'vt-fit');
        const source=small(join,'');
        join.oninput=()=>{
            const options=left.validity.valid&&right.validity.valid&&joinedFit(left.valueAsNumber,right.valueAsNumber,profile);
            const best=options?.[0];
            visual.replaceChildren();source.textContent='';
            if(!best){pair.textContent='Enter ½ to 31 studs on each side.';return;}
            const {a,b,count,spare}=best;
            pair.textContent=a+'L + '+b+'L · '+spare+' studs spare';
            for(const [width,text] of [[a-1,a+'L'],[2,'2L'],[b-1,b+'L']]){
                const segment=add(visual,'span',text);
                segment.style.flexGrow=width;
            }
            source.textContent='One stud of each axle seats inside. '+(!profile?'':count?
                'This length pair appears '+count+(count===1?' time':' times')+' in the sample.':'No matching pair in the sample.');
        };
        join.oninput();
        const example=section('Frame or pivot?','For a rigid frame, look for two or more spaced connections. A round hole can allow turning. A cross hole couples an axle to the part.');
        const render=()=>{
            join.oninput();
            example.querySelectorAll('small').forEach(el=>el.remove());
            for(const [key,title] of [['brace','Fasteners per braced pair'],['splice','Inline axle lengths']]){
                const row=profile?.groups?.[key];
                if(row?.kits>=3&&row.n>=10)small(example,title+' · '+row.counts.slice(0,3).map(([v,n])=>v+' ('+n+')').join(', ')+' across '+row.kits+' kits.');
            }
        };
        example.dataset.compare='';example.addEventListener('refresh',render);render();
        small(join,'Joining axles needs a suitable coupler and supports. Length alone cannot determine how many pins will hold a load.');
    }

    function inspectMounts({grips,seats,panels,clipSites,halfPins}) {
        const part=i=>'#'+model.bricks[i].partId;
        const card=section('Panels and clips');
        const links=seats.filter(s=>s.face!==undefined).length;
        const stats=[];
        if(halfPins)stats.push(links+' of '+halfPins+' half pins match both ends.');
        if(clipSites)stats.push(grips.length+' of '+clipSites+' clip sites match a bar.');
        if(stats.length)add(card,'p',stats.join(' '));
        const rows=[],bars=new Map();
        for(const {face,mounts} of panels) {
            const count=mounts.length;
            rows.push({mounts,face,title:part(face)+' on '+count+' half pin'+(count===1?'':'s')});
        }
        for(const {bar,clip} of grips) {
            if(!bars.has(bar))bars.set(bar,[]);
            bars.get(bar).push(clip);
        }
        for(const [bar,clips] of bars)rows.push({bar,clips,title:part(bar)+' with '+clips.length+' clip'+(clips.length===1?'':'s')});
        for(const seat of seats)if(seat.face===undefined)rows.push({mounts:[seat],title:part(seat.pin)+' · check stud end'});
        if(!rows.length) {
            show('No matched mounts');
            small(card,'No supported matches here. Unrecognized connections can still be present.');
        } else {
            const detail=section('How it fits'),path=add(detail,'strong'),hint=add(detail,'p'),observed=small(detail,'');
            detail.setAttribute('aria-live','polite');
            let key;
            const compare=()=>{
                const group=profile?.groups?.[key];
                observed.textContent=group?.kits>=3&&group.n>=10?
                    'Across '+group.kits+' kits, '+group.counts[0][1]+' of '+group.n+
                    (key==='clipsPerBar'?' matched bars carry ':' matched faces use ')+group.counts[0][0]+
                    (key==='clipsPerBar'?' clip':' half pin')+(group.counts[0][0]===1?'':'s')+'.':'';
            };
            detail.dataset.compare='';detail.addEventListener('refresh',compare);
            choose(card,rows,(r,i)=>(i+1)+'. '+r.title,r=>{
                if(r.clips) {
                    path.textContent='Clip '+[...new Set(r.clips.map(part))].join(' + ')+' → bar '+part(r.bar);
                    hint.textContent='The curved jaws line up with an exposed section of round bar. Other connections can hold this joint fixed.';
                    key='clipsPerBar';
                    show('Clip and bar',[r.bar,...r.clips],{isolated:true});
                } else {
                    const full=r.face!==undefined;
                    const offsets=new Map(),ids=[];
                    for(const {pin,holder} of r.mounts){
                        const m=model.bricks[pin].matrix;
                        const axis=new THREE.Vector3(m[0],m[3],m[6]);
                        offsets.set(pin,axis.multiplyScalar(1.75));
                        ids.push(holder,pin);
                    }
                    if(full){
                        offsets.set(r.face,offsets.get(r.mounts[0].pin).clone().setLength(2.8));
                        ids.push(r.face);
                    }
                    const chain=r.mounts.map(s=>part(s.holder)+' → '+part(s.pin)+(full?' → '+part(r.face):''));
                    path.textContent=[...new Set(chain)].map(text=>{
                        const n=chain.filter(t=>t===text).length;
                        return n>1?n+' × ('+text+')':text;
                    }).join(' · ');
                    hint.textContent=full?'Each pin seats in a round hole. The exposed stud fits the underside of the facing piece. Separate the parts to see both ends.':
                        'The pin lines up with a hole. The stud end may be exposed or meet a shape we cannot check yet.';
                    key=full?'panelPins':null;
                    show(full?'Stud mount':'Pin seat',ids,{isolated:true,offsets,pinIds:r.mounts.map(s=>s.pin)});
                }
                compare();
            });
        }
        small(card,'Matches are based on shape and position. Grip strength and freedom to pivot are untested.');
    }
    function reference(study) {
        const {rods,unknown,braces,splices}=study;
        const measured=rods.filter(r=>r.role);
        const warnings=rods.filter(r=>r.concerns.length);
        tabs([['Connectors',()=>{
            const card=section('Pins and cross axles',measured.length+' of '+rods.length+' recognized shafts have a known connection pattern. '+unknown+' other connector shapes skipped.');
            small(card,'Only selected Technic connectors are checked on imported kits. Weight, clutch and actual movement are untested.');
            if(!rods.length) {show('No recognized shafts');return;}
            const detail=section('Inspect a connection');
            const text=add(detail,'p'),observed=small(detail,'');
            const sorted=[...rods].sort((a,b)=>Number(!!b.role)-Number(!!a.role)||b.hits.length-a.hits.length);
            const compare=()=>{
                const r=sorted[Number(list.value)],row=comparison(profile,r);
                observed.textContent=!row?'No reliable length sample for this pattern.':
                    'Common lengths in '+row.kits+' kits · '+row.counts.slice(0,3).map(([l,n])=>l+'L ('+n+')').join(', ')+
                    '. '+row.n+' observations'+(row.exact?' with the same number of receivers.':' across receiver counts.');
            };
            const inspect=r=>{
                text.textContent=roleName(r.role)+' · '+(r.hits.length?
                    r.hits.length+' contacts across '+r.reach+' studs. '+r.hits.map(h=>'#'+model.bricks[h.i].partId+' '+({key:'cross hole',round:'round hole',bush:'bush',gear:'gear',joiner:'joiner'})[h.type]).join(' → '):
                    'No confirmed matching holes in this profile.');
                show(label(r),[r.i,...r.hits.map(h=>h.i),...r.concerns.map(h=>h.i)],{isolated:!!r.hits.length});
            };
            const list=choose(card,sorted,(r,i)=>(i+1)+'. '+label(r)+' · '+roleName(r.role),inspect);
            detail.dataset.compare='';detail.addEventListener('refresh',compare);
            list.addEventListener('change',compare);compare();
            small(detail,'A round bore is a possible pivot. Other attachments can prevent rotation. Counts describe examples, not load ratings.');
        }],['Mounts',()=>inspectMounts(study.mounts)],['Frames',()=>{
            const pair=section('Spaced fasteners',braces.length+' part pairs have at least two separate parallel connections. These can resist twisting.');
            if(!braces.length)show('No spaced connections identified');
            choose(pair,braces,(b,i)=>(i+1)+'. '+b.members.length+' fasteners · '+b.members.map(j=>model.bricks[j].partId).join(' + '),
                b=>show('Braced pair',[...b.parts,...b.members],{isolated:true}));
            const splice=section('Joined axles',splices.length+' couplers have shafts entering opposite ends.');
            for(const s of splices)button(splice,s.lengths.join('L + ')+'L · #'+model.bricks[s.i].partId,
                ()=>show('Inline coupler',[s.i,...s.members],{isolated:true}));
            small(splice,'Grouped by shared parts and alignment. Confirm engagement and end stops before building.');
        }],['Fit checks',()=>{
            const card=section('Check reach and shape',warnings.length+' shafts have possible length or socket conflicts. These can also reflect approximate part positions in the source file.');
            if(!warnings.length)show('No conflicts in recognized holes');
            const note=add(card,'p');
            choose(card,warnings,(r,i)=>(i+1)+'. '+label(r),r=>{
                note.textContent=r.concerns.map(h=>'#'+model.bricks[h.i].partId+' · '+(h.reason==='socket'?
                    'The round pin end meets a cross hole. Verify the connector orientation.':
                    'Partial engagement. Check the length and any stops.')).join(' ');
                show(label(r),[r.i,...r.concerns.map(h=>h.i),...r.hits.map(h=>h.i)],{isolated:true});
            });
            small(card,'Misaligned, flexible and unsupported shapes may escape detection. Confirm assembly against the instructions.');
        }],['Axle sizing',()=>{show('Imported model');sizing();}]]);
    }
}

if(typeof window!=='undefined') {
    window.StudForgeFortReady=import('./fortress.mjs?v=1')
        .then(fort=>window.StudForgeFort=fort.install(window)).catch(()=>null);
    window.StudForgeTechniquesReady=enabled(location.hostname,fetch).then(async on=>{
        if(!on)return null;
        const {construction}=await import('./design-techniques.mjs?v=3');
        return window.StudForgeTechniques=construction(window);
    }).catch(()=>null);
    Promise.all([window.StudForgeTechniquesReady,window.StudForgeFortReady]).then(([pilot])=>{
        function init(){
            const sf=window.studForge;
            mount(sf,pilot);
            async function example(){
                if(pilot)document.dispatchEvent(new Event('studforge:techniques'));
                const params=new URLSearchParams(location.search);
                const key=params.get('example');
                if(key==='garrison' && window.StudForgeFort && (!sf.model||sf.isHome)
                    && !['idea','ref','build','preview','mosaic','inventory'].some(k=>params.has(k))){
                    const {examplePrompt,options}=window.StudForgeFort;
                    const pick=params.get('design');
                    if(!['gable','battlements'].includes(pick))return sf.ai?.previewLocal(examplePrompt);
                    const selected=options(sf.generator,examplePrompt).find(i=>i.opts.blueprint.ops[0].params.roof===pick);
                    if(!selected)return sf.toast('Could not verify the watchtower study.');
                    sf.setPrompt(examplePrompt);
                    return sf.forge(examplePrompt,selected.seed,selected.opts);
                }
                if(pilot&&['lander','sunset','gearbox','gears'].includes(key)&&!['idea','ref','build','preview','mosaic'].some(k=>params.has(k))){
                    const {sample}=await import('./technique-samples.mjs?v=3');
                    const depth=Number(params.get('depth'));
                    const train=params.get('train');
                    await sample(sf,key,pilot,[4,6,8].includes(depth)?depth:6,
                        ['reduction','equal','speedup','idler'].includes(train)?train:undefined);
                }
            }
            example().catch(()=>sf.toast('Construction examples are unavailable.'));
        }
        if(window.studForge)init();
        else document.addEventListener('studforge:ready',init,{once:true});
    });
}
