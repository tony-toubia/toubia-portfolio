import { cameraReady, startCamera } from './scan-camera.mjs?v=1';
import { splitPiece, findPieces, estimatePitch, calibrate, ranker, scaleOptions, scanRows } from './loose-photo-core.mjs?v=4';

export {kitScan,countScan} from './loose-photo-core.mjs?v=4';

async function decode(file) {
    if (!file || file.size>25*1024*1024 || !/^image\/(jpeg|png|webp|heic|heif)$/i.test(file.type))
        throw Error('Choose a JPG, PNG, WebP or supported phone photo under 25 MB.');
    const image=new Image();
    const url=URL.createObjectURL(file);
    try {
        image.src=url;
        await image.decode();
        const w=image.naturalWidth,h=image.naturalHeight;
        if (Math.min(w,h)<160 || w*h>52000000) throw Error();
        const scale=Math.min(1,1100/Math.max(w,h));
        if(Math.min(w,h)*scale<100) throw Error();
        const canvas=document.createElement('canvas');
        canvas.width=Math.round(w*scale); canvas.height=Math.round(h*scale);
        const ctx=canvas.getContext('2d',{willReadFrequently:true});
        ctx.fillStyle='#fff';
        ctx.fillRect(0,0,canvas.width,canvas.height);
        ctx.drawImage(image,0,0,canvas.width,canvas.height);
        const frame=ctx.getImageData(0,0,canvas.width,canvas.height);
        const fingerprint=await crypto.subtle.digest('SHA-256',frame.data);
        return {canvas,frame,...findPieces(frame),stamp:Array.from(new Uint8Array(fingerprint)).join('-')};
    } catch {throw Error('Could not read this photo. Try a smaller JPG or PNG with the whole tray in focus.');}
    finally { URL.revokeObjectURL(url); }
}

const steps=['Photo','Identify','Save'];
const hint=`<ol class="scan-tips">
    <li><b>Keep the tops visible.</b> Place pieces studs up in one layer. Touching is OK. Separate matching colors when possible.</li>
    <li><b>Use a plain, matte surface.</b> Try white paper for dark pieces or charcoal for light ones. Use soft daylight without flash or hard shadows.</li>
    <li><b>Shoot straight down.</b> Keep a clear border on all sides. Include a brick you know to set the scale. Tap to focus.</li></ol>`;

export function loosePhoto({view,button,escape:esc,itemLabel,searchParts,showPhotos,catalog,binFields,save,label,say,saved,kit}) {
    const suggest=ranker(catalog,kit?.remaining);
    const available=key=>!kit || (kit.remaining.get(key)||0)>tray.pieces.filter(p=>p.key===key).length;
    const target=kit?esc(kit.title)+' · '+esc(label):esc(label);
    let firstCut,undoCut;
    let tray,at=0,scale,anchor,summary=false,bin='',condition='used',adding=false,query='',pageSize=8,sure=new Map();
    const btn=(act,name,arg='',primary=false)=>button('scan-'+act,name,arg,primary?'stock-primary':'');
    const pending=p=>!p.key&&!p.skip;
    const total=()=>tray.pieces.filter(p=>p.key).length;
    const dirty=()=>!!tray && total()>0;
    const discard=()=>!dirty() || confirm('Discard the pieces you confirmed in this photo?');
    function clear() {
        if (tray) tray.canvas.width=0;
        tray=null;sure=new Map();firstCut=undoCut=null;at=0;scale=anchor=null;summary=adding=false;query=bin='';condition='used';pageSize=8;
    }
    function capture() {
        return `<section class="scan-start">
            <div><div class="scan-live" id="scan-live" hidden>
                <video playsinline muted aria-label="Camera"></video><canvas aria-hidden="true"></canvas>
                <i class="scan-corners" aria-hidden="true"></i>
                <p data-tip role="status">Starting the camera…</p>
                <button type="button" class="scan-shutter" data-shutter aria-label="Take photo"></button></div>
            <h3>${kit?'Scan uncounted parts':'Scan your bricks'}</h3>
            ${kit?'<p>'+esc(kit.title)+'. Only use pieces you haven’t counted yet. Check figures separately.</p>':''}
            <p>Spread them on a plain sheet, studs up, in one layer. Then hold your camera straight above.</p>
            <div class="scan-guide" aria-hidden="true">${[8,2,4,2,6].map((n,i)=>`<span class="piece-${i}">${'<i></i>'.repeat(n)}</span>`).join('')}</div>
            <div class="stock-actions">${cameraReady()?btn('live','Open camera','',true):''}${btn('camera','Take photo','',!cameraReady())}${btn('file','Choose photo')}</div>
            <input id="scan-camera" type="file" accept="image/*" capture="environment" hidden>
            <input id="scan-file" type="file" accept="image/jpeg,image/png,image/webp,image/heic,image/heif" hidden>
            </div><div><details><summary>Photo tips</summary>${hint}</details>
            <small>Your photo stays on this device. Save destination · ${target}.</small></div></section>`;
    }
    function matches() {
        const keys=query.trim()?searchParts(query).filter(k=>k.startsWith('p:')&&available(k)): [];
        if (!query.trim()) return '';
        return keys.slice(0,pageSize).map(key=>option(key)).join('')+
            (keys.length>pageSize?btn('more','More matches'):keys.length?'':kit?'<p>No remaining match for this kit. Check the number or skip extras.</p>':'<p>No match. Try the part number alone.</p>');
    }
    function option(key) {
        return `<div class="scan-option">${itemLabel(key)}${btn('choose','Confirm',key)}</div>`;
    }
    function review() {
        const {pieces,crowded,canvas}=tray;
        const p=pieces[at],count=total(),left=pieces.filter(pending).length;
        const choices=p?suggest(p,scale,available):[];
        const pins=pieces.map((r,i)=>`<button type="button" data-act="scan-pick" data-arg="${i}"
            class="scan-pin ${r.key?'checked':r.skip?'skipped':''}" aria-current="${i===at}"
            aria-label="Piece ${i+1}, ${r.key?'confirmed':r.skip?'skipped':'unconfirmed'}"
            style="left:${100*(r.cx??r.x+r.w/2)/canvas.width}%;top:${100*(r.cy??r.y+r.h/2)/canvas.height}%;width:${100*(r.long||r.w)/canvas.width}%;height:${100*(r.short||r.h)/canvas.height}%;--tilt:${r.theta||0}rad">
            <b>${i+1}</b></button>`).join('');
        const calibration=p && !p.manual && !p.clipped?`<label>Known size in studs
            <select id="scan-scale"><option value="">${anchor==null?'Estimate from tray':anchor===at?'Reset to estimate':'Using piece '+(anchor+1)}</option>
            ${scaleOptions.map((size,i)=>`<option value="${i}" ${anchor===at&&p.size===i?'selected':''}>${size}</option>`).join('')}</select></label>`:'';
        return `<div class="scan-work"><div class="scan-left">
            <div class="scan-status"><b aria-live="polite">${count} confirmed · ${pieces.length-left-count} skipped · ${left} left</b>${btn('retake','Retake')}</div>
            <progress class="scan-progress" aria-label="Pieces reviewed" max="${pieces.length || 1}" value="${pieces.length-left}"></progress>
            <div class="scan-frame ${pieces.length>20?'dense':''} ${adding?'marking':''}" style="aspect-ratio:${canvas.width}/${canvas.height};--tray-width:${40*canvas.width/canvas.height}dvh">
                <canvas id="scan-tray" aria-label="Your photo"></canvas>${pins}${firstCut?`<i class="scan-cut" style="left:${100*firstCut.x/canvas.width}%;top:${100*firstCut.y/canvas.height}%"></i>`:''}</div>
            <p aria-live="polite">${adding==='split'?(firstCut?'Now tap the center of the second piece.':'Inside the selected outline, tap the center of the first piece.'):
                adding?'Tap the center of a missed piece.':pieces.length?(crowded?'Check for missed or extra outlines. ':'')+'Tap a piece to review it. Split pairs or skip extra outlines.':'No clear shapes found. Try better contrast or mark pieces by hand.'}</p>
            <div class="stock-actions">${btn('mark',adding?'Cancel':'＋ Mark a piece')}
            ${!adding && p && !p.manual && pending(p)?btn('split','Split pair'):''}
            ${!adding && undoCut && undoCut.parts.every(pending)?btn('undo-split','Undo split'):''}
            ${left===0&&count?btn('summary','Review '+count+' pieces','',true):''}</div>
            </div>
            ${sure.size?confident():p?`<section class="scan-detail">
            <div class="scan-status"><div class="scan-arrows"><button type="button" aria-label="Previous piece" data-act="scan-previous">←</button><b>Piece ${at+1} / ${pieces.length}</b><button type="button" aria-label="Next piece" data-act="scan-next">→</button></div>
            ${btn('skip',p.skip?'Restore':'Skip')}</div>
            ${btn('tray','↑ View whole photo')}
            <small class="scan-tally">${count} confirmed · ${pieces.length-left-count} skipped · ${left} left</small>
            <div class="scan-crop"><canvas id="scan-detail" width="180" height="180" aria-label="Piece ${at+1} close-up"></canvas>
            ${p.key?`<div><small>CONFIRMED</small>${itemLabel(p.key)}${btn('reset','Change')}</div>`:p.skip?'<b>Skipped</b>':calibration||'<b>Manual match</b>'}</div>
            ${pending(p)?`
            <label>Search by part number or color<input id="scan-search" autocomplete="off" type="search" value="${esc(query)}" placeholder="Try 3001 red or plate 1 x 2"></label>
            <div id="scan-results">${matches()}</div>
            <div id="scan-guesses" ${query.trim()?'hidden':''}>
            ${choices.length?`<div class="scan-guess"><p>Is this the one?</p>${itemLabel(choices[0].key)}
                <div class="stock-actions">${btn('choose','Yes',choices[0].key,true)}${btn('change','Change')}${btn('skip','Skip')}</div>
                <small>${choices[0].size} studs across. Check the height and color.</small></div>
                <div id="scan-others" hidden>${choices.slice(1).map(c=>option(c.key)).join('')||'<p>No other close match. Search above by part number or color.</p>'}</div>`:
                '<p>No reliable suggestion. Search the catalog, skip this piece or try another photo.</p>'}
            </div>`:''}
            </section>`:''}</div>`;
    }
    /** Clear matches are confirmed together. Anything doubtful still gets its own card. */
    function confident() {
        const groups=new Map();
        for(const [i,key] of sure) groups.set(key,(groups.get(key)||[]).concat(i));
        return `<section class="scan-detail scan-sure"><h3>${sure.size} clear ${sure.size===1?'match':'matches'}</h3>
            <p>Look for the wrong height or color. A plate and a brick look the same from above.</p>
            ${[...groups].map(([key,list])=>`<div class="scan-option">${itemLabel(key)}<strong>× ${list.length}</strong>${btn('unsure','Not sure',key)}</div>`).join('')}
            <div class="stock-actions">${btn('confirm-all','Confirm '+(sure.size===1?'this one':'all '+sure.size),'',true)}${btn('one-by-one','Check one by one')}</div></section>`;
    }
    /** A confirmed brick drops into the running count. Decoration only, and skipped for reduced motion. */
    function toBin(from) {
        const to=view.querySelector('.scan-status b');
        if(!from||!to||matchMedia('(prefers-reduced-motion: reduce)').matches) return;
        const end=to.getBoundingClientRect(),piece=from.picture;
        piece.className='scan-flying';
        Object.assign(piece.style,{left:from.box.left+'px',top:from.box.top+'px',width:from.box.width+'px',height:from.box.height+'px'});
        view.append(piece);
        piece.animate([{transform:'none',opacity:1},{transform:`translate(${end.left+20-from.box.left}px,${end.top-from.box.top}px) scale(.18)`,opacity:.3}],
            {duration:280,easing:'cubic-bezier(.32,.72,0,1)'}).finished.catch(()=>{}).finally(()=>piece.remove());
    }
    function cropPicture() {
        const crop=view.querySelector('#scan-detail');
        if(!crop) return null;
        const picture=document.createElement('canvas');
        picture.width=crop.width;picture.height=crop.height;
        picture.getContext('2d').drawImage(crop,0,0);
        return {picture,box:crop.getBoundingClientRect()};
    }
    async function live() {
        const box=view.querySelector('#scan-live');
        if(!box) return;
        const ok=await startCamera(box,file=>run(()=>load(file)));
        if(!ok && box.isConnected) {
            box.hidden=true;
            view.querySelector('[data-act="scan-live"]')?.remove();
            view.querySelector('[data-act="scan-camera"]')?.classList.add('stock-primary');
            say('No camera available here. Take or choose a photo instead.');
        } else if(ok && box.isConnected) {
            box.closest('.scan-start').classList.add('on');
            box.scrollIntoView({block:'nearest'});
        }
    }
    const run=async task=>{ try { await task(); } catch(error) { say(error.message,true); } };
    /** Phones go straight to the camera. A desktop webcam rarely looks at a table, so it waits for a tap. */
    function mounted() {
        if(!tray && cameraReady() && matchMedia('(pointer:coarse)').matches) live();
    }
    function finalReview() {
        const rows=scanRows(tray.pieces,bin,condition,catalog);
        return `<section class="scan-summary"><h3>Check your count</h3>
            <p>${total()} pieces · ${tray.pieces.length-total()} skipped · ${target}</p>
            ${rows.map(row=>`<div class="scan-option">${itemLabel(row.key)}<strong>× ${row.qty}</strong></div>`).join('')}
            ${kit?'<p>Only these counts will increase. Unseen pieces stay uncounted. You can undo this batch.</p>':
                `<div class="scan-bin">${binFields({bin,condition})}</div>
                <p>Only these pieces will be added. Nothing is listed for sale. You can undo the whole batch.</p>`}
            <div class="stock-actions">${btn('back','Edit matches')}${btn('save',kit?'Count '+total()+' in kit':'Add '+total()+' loose pieces','',true)}</div></section>`;
    }
    function render() {
        const step=summary?2:tray?1:0;
        return `<div class="scan-head">${kit?button('check','← Checklist',kit.id):button('loose','← Loose parts')}<small>${steps.map((t,i)=>i===step?'<b>'+t+'</b>':t).join('  ›  ')}</small></div>
            ${summary?finalReview():tray?review():capture()}`;
    }
    function draw() {
        if(!tray||summary) return;
        const img=tray.canvas, dest=view.querySelector('#scan-tray'),crop=view.querySelector('#scan-detail');
        dest.width=img.width;dest.height=img.height;
        dest.getContext('2d').drawImage(img,0,0);
        if(!crop) return;
        const p=tray.pieces[at],side=1.24*Math.max(p.w,p.h);
        crop.getContext('2d').drawImage(img,p.x+(p.w-side)/2,p.y+(p.h-side)/2,side,side,0,0,180,180);
    }
    function refresh(focus=false) {
        view.innerHTML=render();
        draw();showPhotos(view);
        if(focus) {
            const detail=view.querySelector('.scan-detail');
            if(detail && matchMedia('(max-width:650px)').matches) detail.scrollIntoView({block:'start'});
            else view.scrollTop=0;
        }
    }
    async function load(file) {
        if(!file) return;
        say('Looking for pieces…');
        const result=await decode(file);
        if(saved.has(result.stamp)) {
            result.canvas.width=0;
            throw Error('You already added pieces from this photo. Choose a different photo or undo the batch.');
        }
        clear();tray=result;scale=estimatePitch(tray.pieces);
        const left=new Map();
        tray.pieces.forEach((p,i)=>{
            const key=suggest.sure(p,scale,k=>available(k)&&(!kit||(left.get(k)||0)<kit.remaining.get(k)));
            if(!key) return;
            left.set(key,(left.get(key)||0)+1);
            sure.set(i,key);
        });
        say();view.scrollTop=0;refresh(sure.size>0);
    }
    function select(i) {
        sure.clear();at=i;query='';pageSize=8;adding=false;firstCut=null;
        refresh(true);
    }
    function mark(event) {
        const box=event.target.getBoundingClientRect(),img=tray.canvas;
        const cx=(event.clientX-box.left)/box.width*img.width,cy=(event.clientY-box.top)/box.height*img.height;
        const size=Math.min(img.width,img.height)*.11;
        if(tray.pieces.length>=60) throw Error('Try a smaller batch.');
        if(adding==='split') {
            const parent=tray.pieces[at],point={x:cx,y:cy};
            if(!pending(parent)||cx<parent.x||cx>parent.x+parent.w||cy<parent.y||cy>parent.y+parent.h)
                throw Error('Tap inside the selected outline.');
            if(!firstCut){firstCut=point;refresh();return;}
            const parts=splitPiece(parent,tray.frame,firstCut,point);
            firstCut=null;
            if(!parts){refresh();throw Error('Tap farther apart, once on each piece.');}
            undoCut={parent,parts,index:at};
            tray.pieces.splice(at,1,...parts);
            if(anchor===at)anchor=null;
            if(anchor>at)anchor++;
            if(anchor==null)scale=estimatePitch(tray.pieces);
            return select(at);
        }
        if(tray.pieces.some(p=>{
            if(p.skip)return false;
            if(p.manual)return cx>=p.x&&cy>=p.y&&cx<=p.x+p.w&&cy<=p.y+p.h;
            const x=cx-p.cx,y=cy-p.cy,c=Math.cos(p.theta),s=Math.sin(p.theta);
            return Math.abs(c*x+s*y)<=p.long/2 && Math.abs(c*y-s*x)<=p.short/2;
        }))
            throw Error('This area is already marked. Skip the old outline first.');
        tray.pieces.push({manual:true,x:Math.max(0,Math.min(img.width-size,cx-size/2)),
            y:Math.max(0,Math.min(img.height-size,cy-size/2)),w:size,h:size});
        select(tray.pieces.length-1);
    }
    function input(t) {
        if(t.name==='bin') bin=t.value;
        if(t.name==='condition') condition=t.value;
        if(t.id==='scan-search') {
            query=t.value;pageSize=8;
            const results=view.querySelector('#scan-results');
            results.innerHTML=matches();showPhotos(results);
            view.querySelector('#scan-guesses').hidden=!!query.trim();
        }
    }
    async function act(action,key) {
        if(action==='live') return live();
        if(action==='camera'||action==='file') {view.querySelector('#scan-'+action)?.click();return;}
        if(!tray) return;
        const list=tray.pieces,p=list[at];
        const rest=()=>{
            const first=list.findIndex(pending);
            if(first<0 && total()) {sure.clear();summary=true;refresh(true);return;}
            select(Math.max(0,first));
        };
        switch(action) {
            case 'confirm-all':
                for(const [i,key] of sure) if(pending(list[i])&&available(key)) list[i].key=key;
                return rest();
            case 'one-by-one': return rest();
            case 'unsure':
                for(const [i,k] of sure) if(k===key) sure.delete(i);
                return sure.size?refresh():rest();
            case 'change': {
                const others=view.querySelector('#scan-others');
                others.hidden=false;
                (others.querySelector('button')||view.querySelector('#scan-search')).focus();
                return;
            }
            case 'retake': if(discard()) {clear();refresh(true);} return;
            case 'tray': view.scrollTop=0;return;
            case 'pick': return select(Number(key));
            case 'next': return select((at+1)%list.length);
            case 'previous': return select((at+list.length-1)%list.length);
            case 'undo-split': {
                if(!undoCut||!undoCut.parts.every(pending))return;
                const {index,parent}=undoCut;
                undoCut=null;list.splice(index,2,parent);
                if(anchor===index||anchor===index+1)anchor=null;
                if(anchor>index+1)anchor--;
                if(anchor==null)scale=estimatePitch(list);
                return select(index);
            }
            case 'split': if(!p||!pending(p)||p.manual)return;
                adding='split';firstCut=null;refresh();view.scrollTop=0;return;
            case 'mark': firstCut=null;adding=!adding;refresh();view.scrollTop=0;return;
            case 'reset': p.key=null;return select(at);
            case 'more': pageSize+=8;refresh();return;
            case 'scale':
                anchor=key===''?null:at;p.size=key===''?null:Number(key);
                scale=anchor==null?estimatePitch(list):calibrate(p,p.size);
                refresh();return;
            case 'choose':
            case 'skip': {
                if(action==='choose' && (!key.startsWith('p:')||!catalog.known.has(key)||!available(key))) return;
                const flying=action==='choose'?cropPicture():null;
                p.key=action==='choose'?key:null;
                p.skip=action==='skip'&&!p.skip;
                if(pending(p)) return select(at);
                const next=list.findIndex((r,i)=>i>at&&pending(r));
                const first=next<0?list.findIndex(pending):next;
                if(first<0 && total()) {summary=true;refresh(true);return;}
                select(first<0?at:first);
                toBin(flying);
                return;
            }
            case 'summary': summary=true;refresh(true);return;
            case 'back': summary=false;refresh(true);return;
            case 'save': {
                if(!summary) return;
                const {stamp}=tray;
                const rows=scanRows(list,bin,condition,catalog);
                await save(rows,stamp);
                saved.add(stamp);
                return;
            }
        }
    }
    return {render,mounted,load,act,mark,input,discard,clear,marking:()=>adding};
}
