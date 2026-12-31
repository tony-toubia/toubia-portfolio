// The featured build is independent of the current kit. Browsing must never
// overwrite a saved step, the active project or the user's recent builds.
const $ = id => document.getElementById(id);
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const prompt = 'red dragon';

function stage(sf, model) {
    const host = $('dragon'), T = window.THREE;
    const scene = new T.Scene(), camera = new T.OrthographicCamera(-1,1,1,-1,.1,300);
    const rig = new window.StudForgeStudio();
    const renderer = window.StudForgeStudio.createRenderer(true);
    renderer.setPixelRatio(Math.min(innerWidth < 768 ? 1.5 : 2, devicePixelRatio));
    const group=new T.Group();
    scene.add(group);
    Object.assign(rig,{scene,renderer,quality:sf.viewer.quality,height:10});
    rig.initEnvironment();
    rig.initLighting();
    rig.fitShadow(36);
    let nodes, batches, lastFraction;
    function prepare(quality) {
        batches?.dispose();
        group.clear();
        if(rig.brickBuilder) {
            for(const g of rig.brickBuilder.geometryCache.values()) g.dispose();
            for(const m of rig.brickBuilder.materialsCache.values()) m.dispose();
            const shadow=rig.keyLight.shadow;
            shadow.map?.dispose();
            shadow.map=null;
            shadow.mapSize.setScalar(quality==='photoreal'?2048:1024);
        }
        rig.quality=quality;
        rig.brickBuilder=new window.BrickBuilder({quality});
        nodes=model.bricks.map(b=>{
            const mesh=rig.brickBuilder.createBrickMesh(b.partId,b.color,b);
            mesh.rotation.set(b.rotX||0,b.rotY||0,b.rotZ||0);
            mesh.scale.multiplyScalar(.999);
            group.add(mesh);
            return {mesh,b,box:new T.Box3().setFromObject(mesh),
                y:b.y+((b.rotX||b.rotZ)?window.LEGO_PARTS[b.partId].width*.48:0)};
        });
        rig.finishMaterials();
        batches=new window.StudForgeBatches(group,nodes.map(n=>n.mesh),renderer);
        lastFraction=undefined;
    }
    const bounds = new T.Box3(), box = new T.Box3(), matrix = new T.Matrix4();
    const size = new T.Vector3(), center = new T.Vector3();
    function draw() {
        const {angle, fraction} = sf.featured;
        const w = host.clientWidth, h = host.clientHeight;
        if (!sf.isHome || !w || !h) return;
        if (!nodes || rig.quality!==sf.viewer.quality) prepare(sf.viewer.quality);
        if (renderer.domElement.clientWidth !== w || renderer.domElement.clientHeight !== h) renderer.setSize(w,h);
        camera.position.set(Math.sin(angle)*90,53,Math.cos(angle)*90);
        camera.lookAt(0,0,0);
        camera.updateMatrixWorld();
        bounds.makeEmpty();
        for (const {mesh,b,y,box:local} of nodes) {
            const pos = mesh.position;
            pos.set((b.x-1.5)*(1+.8*fraction),y+(y-7)*fraction*1.55,b.z*(1+fraction*.75));
            matrix.makeTranslation(pos.x,pos.y,pos.z).premultiply(camera.matrixWorldInverse);
            bounds.union(box.copy(local).applyMatrix4(matrix));
        }
        bounds.getSize(size);
        bounds.getCenter(center);
        const scale = Math.max(size.x/w,size.y/h)*.55;
        Object.assign(camera,{left:center.x-scale*w,right:center.x+scale*w,top:center.y+scale*h,bottom:center.y-scale*h});
        camera.updateProjectionMatrix();
        renderer.shadowMap.autoUpdate=false;
        renderer.shadowMap.needsUpdate=fraction!==lastFraction;
        lastFraction=fraction;
        try {batches.begin();renderer.render(scene,camera);}
        finally {batches.end();}
    }
    host.append(renderer.domElement);
    renderer.domElement.addEventListener('webglcontextrestored',()=>{rig.initEnvironment();lastFraction=undefined;draw();});
    new ResizeObserver(draw).observe(host);
    draw();
    host.classList.add('ready');
    return draw;
}

function demo(sf) {
    const host = $('dragon'), slider = $('demo-range');
    const build = sf.featured = {angle:.93, fraction:0};
    let draw, frame, last, interacted = false;
    function init() {
        if (!sf.isHome || draw) return;
        build.model = sf.generator.generateFromPrompt(prompt,0,{fasteners:2});
        const bricks = build.model.bricks;
        $('demo-count').textContent = bricks.length+' pieces · '+new Set(bricks.map(b=>b.layer)).size+' steps';
        try { draw = stage(sf,build.model); }
        catch {
            for (const id of ['turn-demo','reset-demo','demo-range','explode-demo']) $(id).disabled=true;
            $('demo-count').textContent = '3D preview unavailable';
        }
    }
    function update(fraction) {
        build.fraction = fraction;
        slider.value = Math.round(fraction*100);
        $('demo-pct').value = slider.value+'%';
        $('explode-demo').textContent = fraction>.01 ? 'Rebuild the dragon' : 'Explode the dragon';
        draw?.();
    }
    function animate(target) {
        cancelAnimationFrame(frame);
        if (reduced.matches) return update(target);
        const from = build.fraction, start = performance.now();
        function tick(t) {
            const progress = Math.min(1,Math.max(0,(t-start)/480));
            update(from+(target-from)*(1-(1-progress)**3));
            if (progress<1) frame=requestAnimationFrame(tick);
            else if (!target) window.studForgeAudio.playBrickSnap();
        }
        frame=requestAnimationFrame(tick);
    }
    build.open = () => {
        sf.setPrompt(prompt);
        sf.forge(prompt,0,{fasteners:2});
        sf.viewer.spherical.theta = build.angle;
        sf.viewer.spherical.phi = Math.atan2(90,53);
        sf.viewer.updateCameraPosition();
        sf.setExplode(build.fraction);
    };
    $('open-demo').onclick = build.open;
    $('explode-demo').onclick = () => { interacted=true; animate(build.fraction>.01?0:.78); };
    $('reset-demo').onclick = () => { interacted=true; build.angle=.93; animate(0); };
    $('turn-demo').onclick = () => { interacted=true; build.angle+=Math.PI/4; draw?.(); };
    $('match-demo').onclick = () => sf.collection.open(null,'match');
    slider.oninput = () => { interacted=true; cancelAnimationFrame(frame); update(slider.value/100); };
    host.onpointerdown = e => { interacted=true; last=e.clientX; host.setPointerCapture(e.pointerId); };
    host.onpointermove = e => {
        if (!host.hasPointerCapture(e.pointerId)) return;
        build.angle -= (e.clientX-last)*.012;
        last=e.clientX;
        draw?.();
    };
    const scroller = $('home-scroll');
    scroller.addEventListener('scroll', () => {
        if (interacted || !draw || reduced.matches || !matchMedia('(pointer:fine)').matches) return;
        const progress = Math.min(1,scroller.scrollTop/Math.max(1,host.clientHeight*.7));
        if (progress*.68!==build.fraction) update(progress*.68);
    },{passive:true});
    sf.on('home',visible => {
        if (visible) { if (draw) draw(); else init(); }
        else cancelAnimationFrame(frame);
    });
    init();
}

function init() {
    const sf = window.studForge;
    const commands = $('commands'), query = $('query-any');
    const jump = id => {
        if (!sf.isHome) sf.openHome();
        $(id).scrollIntoView({block:'start',behavior:reduced.matches?'instant':'smooth'});
    };
    $('explore-kits').onclick = $('browse-kits').onclick = () => jump('kit-title');
    $('create-idea').onclick = () => { jump('design-studio'); $('home-prompt').focus({preventScroll:true}); };
    $('my-picks').onclick = () => sf.collection.open(null,'builds');
    $('my-gaps').onclick = () => sf.collection.open(null,'shortages');
    $('shop-demo').onclick = () => $('btn-market').click();
    $('business-link').onclick = () => $('business').showModal();
    const theme = $('switch-theme');
    function appearance(dark) {
        document.body.classList.toggle('dark-library',dark);
        theme.textContent = dark?'Light library':'Dark library';
    }
    try { appearance(localStorage.getItem('studforge.library.theme')==='dark'); } catch { appearance(false); }
    theme.onclick = () => {
        appearance(!document.body.classList.contains('dark-library'));
        try { localStorage.setItem('studforge.library.theme',document.body.classList.contains('dark-library')?'dark':'light'); } catch { /* session only */ }
    };
    function results() {
        const list = $('quick-results'), text = query.value.trim();
        list.replaceChildren();
        const choice = (label,action) => {
            const b = document.createElement('button');
            b.textContent=label;
            b.onclick=()=>{commands.close(); action();};
            list.append(b);
        };
        if (text) {
            const term = text.toLowerCase();
            const featured = prompt.includes(term) && sf.featured.model;
            if (featured) choice('Red Dragon · Featured build',sf.featured.open);
            const parts = () => choice('Find parts in the Vault · '+text,()=>sf.collection.open(null,{search:text}));
            const entries=window.StudForgeLibrary.searchEntries(sf.library.entries(),text,[]);
            const direct = e => (e.name||e.prompt||'').toLowerCase().includes(term) || e.ref?.toString().startsWith(term);
            entries.sort((a,b)=>Number(direct(b))-Number(direct(a)));
            if (!entries.some(direct)) parts();
            for (const e of entries.slice(0,7)) choice((e.name||e.prompt)+(e.ref?' · #'+e.ref:''),()=>sf.gallery.open(e.savedEntry||e));
            if (entries.some(direct)) parts();
        }
        for (const [title,id] of [['Explore the library','explore-kits'],['Create with AI','create-idea'],['My Brick Vault','btn-collection'],['What can I build?','my-picks'],['Marketplace & bounties','btn-market'],['For businesses','business-link']]) {
            if (title.toLowerCase().includes(text.toLowerCase())) choice(title,()=>$(id).click());
        }
    }
    $('find-any').onclick=()=>{query.value=''; results(); commands.showModal(); query.focus();};
    query.oninput=results;
    commands.querySelector('form').onsubmit=e=>{
        if (!e.submitter || document.activeElement===query) {e.preventDefault(); $('quick-results').querySelector('button')?.click();}
    };
    commands.onkeydown=e=>{
        if (e.key==='Escape') { e.preventDefault(); commands.close(); return; }
        if (!['ArrowUp','ArrowDown'].includes(e.key)) return;
        e.preventDefault();
        const controls=[query,...$('quick-results').children];
        controls[(controls.indexOf(document.activeElement)+(e.key==='ArrowDown'?1:-1)+controls.length)%controls.length].focus();
    };
    document.addEventListener('keydown',e=>{
        if ((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==='k'&&!document.querySelector('dialog[open]')) {
            e.preventDefault(); $('find-any').click();
        }
    });
    demo(sf);
}
document.addEventListener('studforge:ready',init,{once:true});
