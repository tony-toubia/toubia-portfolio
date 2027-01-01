// What the workshop says and does around a model: one question when it helps,
// what to do after the last step, a clip to share, and the six funnel counts.
const $ = id => document.getElementById(id);
const allowed = new Set(['explode','set_claimed','gap_viewed','get_pieces_clicked','offer_or_order_started','order_completed']);
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const asked = 'studforge.asked';

function init() {
    const sf = window.studForge, nudge = $('nudge');
    /** Counts only. No names, searches, photos, piece lists or ids. */
    sf.track = (name,data) => {
        if (!allowed.has(name)) return;
        try { (window.parent.va || window.va)?.('event',{name,data}); } catch { /* A blocked counter never stops the app. */ }
    };
    const once = key => {
        try { if (sessionStorage.getItem(key)) return false; sessionStorage.setItem(key,'1'); return true; }
        catch { return !once[key] && (once[key]=true); }
    };

    // ---- one line above the dock, never while somebody is mid-build
    function say(text,choices) {
        nudge.replaceChildren(Object.assign(document.createElement('p'),{textContent:text}));
        for (const [label,run,primary] of choices) {
            const b = document.createElement('button');
            b.type='button'; b.textContent=label; if (primary) b.className='dock-primary';
            b.onclick=()=>{ quiet(); run?.(); };
            nudge.append(b);
        }
        nudge.hidden=false;
    }
    const quiet = () => { nudge.hidden=true; nudge.replaceChildren(); };
    const setId = () => sf.model?.reference?.setId;
    const busy = () => sf.isHome || sf.building || document.querySelector('dialog[open]') || document.body.classList.contains('bench-open');
    let timer, explodes=0, apart=false;
    function ask() {
        if (!setId() || sf.collection?.owns(setId()) || busy() || !once(asked)) return;
        say('Do you own this one?',[['Yes, I do',()=>sf.collection.open(setId()),true],['Not yet']]);
    }
    sf.on('model',() => {
        quiet(); clearTimeout(timer); explodes=0; apart=false;
        timer=setTimeout(ask,20000);
    });
    sf.on('home',quiet);
    sf.on('explode',value => {
        if (value>.45 && !apart) {
            apart=true;
            if (!explodes++) sf.track('explode',{kind:setId()?'set':'design'});
            else setTimeout(ask,1200);
        } else if (value<.1) apart=false;
    });
    sf.on('step',() => { if (sf.building) quiet(); });
    sf.on('built',() => say('Nice build. What’s next?',[
        ['See what my bricks can build',()=>sf.collection.open(null,'builds'),true],['Pick another kit',()=>sf.openHome()],['Close']]));

    // ---- the clip: a tall video of the model coming apart and snapping back
    const view = $('viewport-3d').querySelector('canvas'), dialog=document.createElement('dialog');
    dialog.className='launch-menu clip-dialog';
    dialog.setAttribute('aria-labelledby','clip-title');
    dialog.innerHTML=`<form method="dialog"><h2 id="clip-title">Share this build</h2><button aria-label="Close">×</button></form>
        <div class="clip-stage"></div><p role="status"></p><div class="landing-actions"></div>`;
    document.body.append(dialog);
    const note=dialog.querySelector('[role=status]'), actions=dialog.querySelector('.landing-actions'), stage=dialog.querySelector('.clip-stage');
    const W=720, H=1280, LENGTH=6000;
    const ease = k => 1-(1-Math.min(1,Math.max(0,k)))**4;
    const spread = t => t<700 ? 0 : t<1900 ? ease((t-700)/1200) : t<3800 ? 1 : t<4900 ? 1-ease((t-3800)/1100) : 0;
    const address = () => 'tonytoubia.com/studforge'+(setId()?'/kits/'+setId():'');
    function frame(pen) {
        sf.viewer.renderFrame();     // The drawing buffer isn't kept, so draw right before reading it.
        // A landscape view keeps its full height, so a tall explosion is never cut off.
        const w=Math.min(view.width,view.height*1.1), h=Math.min(view.height,w*820/W), tall=W*h/w, top=(H-tall)/2;
        pen.fillStyle='#0c1424'; pen.fillRect(0,0,W,H);
        pen.drawImage(view,(view.width-w)/2,(view.height-h)/2,w,h,0,top,W,tall);
        for (const [y,dir] of [[top,1],[top+tall,-1]]) {
            const fade=pen.createLinearGradient(0,y,0,y+90*dir);
            fade.addColorStop(0,'#0c1424'); fade.addColorStop(1,'#0c142400');
            pen.fillStyle=fade; pen.fillRect(0,dir>0?y:y-90,W,90);
        }
        pen.textAlign='center'; pen.fillStyle='#faf7f0';
        let size=58;
        do pen.font='700 '+(size-=2)+'px "DM Sans",system-ui,sans-serif'; while (size>24 && pen.measureText(sf.model.name).width>W-96);
        pen.fillText(sf.model.name,W/2,150);
        pen.font='500 28px "DM Sans",system-ui,sans-serif'; pen.fillStyle='#ffd144';
        pen.fillText(address(),W/2,1160);
    }
    let recorder, url;
    function finish(file) {
        recorder=null;
        URL.revokeObjectURL(url); url=URL.createObjectURL(file);
        const video=file.type.startsWith('video');
        const shown=document.createElement(video?'video':'img');
        shown.src=url;
        if (video) Object.assign(shown,{loop:true,muted:true,playsInline:true,autoplay:!reduced.matches,controls:reduced.matches});
        else shown.alt='Picture of '+sf.model.name;
        stage.replaceChildren(shown);
        note.textContent=video?'Your clip is ready.':'This browser can’t record video, so here’s a picture.';
        const save=document.createElement('a');
        save.href=url; save.download=file.name; save.textContent='Download'; save.className='dock-button';
        actions.replaceChildren(save);
        if (navigator.canShare?.({files:[file]})) {
            const share=document.createElement('button');
            share.type='button'; share.textContent='Share'; share.className='dock-primary';
            share.onclick=()=>navigator.share({files:[file],title:sf.model.name,text:'https://www.'+address()}).catch(()=>{});
            actions.prepend(share);
        }
        (actions.firstElementChild).focus();
    }
    function record() {
        if (!sf.model || recorder) return;
        if (sf.viewer.partsTray) sf.studio?.setTray(false);
        sf.stopPlay();
        const model=sf.model, name='StudForge-'+String(model.id).replace(/[^\w-]/g,'');
        const canvas=Object.assign(document.createElement('canvas'),{width:W,height:H}), pen=canvas.getContext('2d');
        const before=sf.viewer.currentStep;
        if (before<sf.viewer.maxLayer) sf.goStep(sf.viewer.maxLayer);
        sf.setExplode(0,{silent:true});
        frame(pen);
        stage.replaceChildren(canvas); actions.replaceChildren(); dialog.showModal();
        const picture = () => { sf.setExplode(1,{silent:true}); frame(pen); sf.setExplode(0,{silent:true});
            canvas.toBlob(b=>finish(new File([b],name+'.png',{type:'image/png'})),'image/png'); };
        const type=window.MediaRecorder && canvas.captureStream && ['video/mp4;codecs=avc1.4D0028','video/mp4','video/webm;codecs=vp9','video/webm'].find(t=>MediaRecorder.isTypeSupported(t));
        if (!type) return picture();
        const stream=canvas.captureStream(30), chunks=[];
        try { recorder=new MediaRecorder(stream,{mimeType:type,videoBitsPerSecond:6e6}); } catch { return picture(); }
        const job=recorder;
        let stopped=false;
        job.ondataavailable=e=>{ if (e.data?.size) chunks.push(e.data); };
        job.onstop=()=>{
            for (const t of stream.getTracks()) t.stop();
            sf.setExplode(0,{silent:true});
            if (stopped || !chunks.length) { recorder=null; return; }
            const kind=type.split(';')[0];
            finish(new File(chunks,name+(kind==='video/mp4'?'.mp4':'.webm'),{type:kind}));
        };
        job.start(250);
        const start=performance.now();
        note.textContent='Recording six seconds…';
        (function tick() {
            const t=performance.now()-start;
            if (!dialog.open || sf.model!==model) { stopped=true; if (job.state!=='inactive') job.stop(); return; }
            sf.setExplode(spread(t),{silent:true});
            frame(pen);
            if (t<LENGTH) requestAnimationFrame(tick); else job.stop();
        })();
    }
    dialog.addEventListener('close',()=>{ stage.replaceChildren(); URL.revokeObjectURL(url); });
    sf.shareItem({id:'clip',label:'Make a 6-second clip',hint:'Watch it come apart and snap back',order:5,onClick:record});
}
if (window.studForge) init(); else document.addEventListener('studforge:ready',init,{once:true});
