import {findPieces} from './loose-photo-core.mjs?v=4';

// Live view for the scanner. Frames are read on this device to give tips and
// outlines. Nothing is kept until the person takes the photo.
const side = 360;

/** Advice for one frame. `previous` is the gray image from the frame before. */
export function advise({data,width,height},previous,find=findPieces) {
    const gray = new Uint8Array(width*height);
    let light=0;
    for (let i=0;i<gray.length;i++) light+=gray[i]=.3*data[i*4]+.59*data[i*4+1]+.11*data[i*4+2];
    light/=gray.length;
    if (light<55) return {tip:'Too dark. Turn on a light.',gray,pieces:[]};
    if (previous?.length===gray.length) {
        let moved=0;
        for (let i=0;i<gray.length;i+=7) moved+=Math.abs(gray[i]-previous[i]);
        if (moved/(gray.length/7)>9) return {tip:'Hold still.',gray,pieces:[]};
    }
    let pieces=[];
    try { ({pieces}=find({data,width,height})); } catch { /* A busy frame has no clear outlines. */ }
    if (!pieces.length) return {tip:'Put your bricks on a plain sheet.',gray,pieces};
    const sizes=pieces.map(p=>Math.max(p.w,p.h)).sort((a,b)=>a-b);
    if (sizes[sizes.length>>1]<Math.min(width,height)*.055) return {tip:'Move closer.',gray,pieces};
    if (pieces.some(p=>p.clipped)) return {tip:'Fit every brick inside the tray.',gray,pieces};
    return {tip:'Looks good. Take the photo.',gray,pieces,ready:true};
}

export const cameraReady = () => !!navigator.mediaDevices?.getUserMedia && isSecureContext;

/** Starts the rear camera inside `box`. Resolves false when there is no camera to use. */
export async function startCamera(box,onPhoto) {
    let stream;
    try {
        stream = await navigator.mediaDevices.getUserMedia({audio:false,video:{facingMode:{ideal:'environment'},width:{ideal:1920},height:{ideal:1440}}});
    } catch { return false; }
    const stop = () => { for (const t of stream.getTracks()) t.stop(); };
    const video=box.querySelector('video'), marks=box.querySelector('canvas'), tip=box.querySelector('[data-tip]'), shutter=box.querySelector('[data-shutter]');
    if (!box.isConnected) { stop(); return true; }
    video.srcObject=stream;
    try { await video.play(); } catch { stop(); return false; }
    box.hidden=false;
    const small=document.createElement('canvas'), ctx=small.getContext('2d',{willReadFrequently:true});
    let gray, said, next=0;
    function look(now) {
        if (!box.isConnected || stream.getVideoTracks()[0]?.readyState!=='live') { stop(); return; }
        requestAnimationFrame(look);
        if (now<next || document.hidden || !video.videoWidth) return;
        const scale=side/Math.max(video.videoWidth,video.videoHeight);
        small.width=Math.round(video.videoWidth*scale); small.height=Math.round(video.videoHeight*scale);
        ctx.drawImage(video,0,0,small.width,small.height);
        const began=performance.now();
        const result=advise(ctx.getImageData(0,0,small.width,small.height),gray);
        gray=result.gray;
        // Slow phones look less often, so the preview itself stays smooth.
        next=now+Math.max(420,(performance.now()-began)*6);
        if (said!==result.tip) tip.textContent=said=result.tip;
        box.classList.toggle('ready',!!result.ready);
        marks.width=small.width; marks.height=small.height;
        const pen=marks.getContext('2d');
        pen.strokeStyle=result.ready?'#5dfabc':'#ffd144'; pen.lineWidth=2;
        for (const p of result.pieces) {
            pen.save();
            pen.translate(p.cx??p.x+p.w/2,p.cy??p.y+p.h/2);
            pen.rotate(p.theta||0);
            const w=p.long||p.w,h=p.short||p.h;
            pen.strokeRect(-w/2-2,-h/2-2,w+4,h+4);
            pen.restore();
        }
    }
    requestAnimationFrame(look);
    shutter.onclick=()=>{
        const full=document.createElement('canvas');
        full.width=video.videoWidth; full.height=video.videoHeight;
        full.getContext('2d').drawImage(video,0,0);
        shutter.disabled=true;
        full.toBlob(blob=>{
            shutter.disabled=false;
            if (blob) onPhoto(new File([blob],'bricks.jpg',{type:'image/jpeg'}));
        },'image/jpeg',.92);
    };
    return true;
}
