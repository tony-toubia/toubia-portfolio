// Only the downsampled, upright photograph is analyzed. No network dependency.
// Estimate a gently shaded background from a clean strip around the photo.
const median=values=>values.sort((a,b)=>a-b)[values.length>>1];
function background({width:w,height:h,data}) {
    const patches=[];
    for (const y of [0,h-1]) for (const x of [0,w-1]) {
        const samples=[[],[],[]];
        for (let i=0;i<24;i++) for (let j=0;j<12;j++) {
            const pos=4*(Math.abs(y-Math.floor(i*h/240))*w+Math.abs(x-Math.floor(j*w/120)));
            for (let c=0;c<3;c++) samples[c].push(data[pos+c]);
        }
        patches.push(samples.map(median));
    }
    return patches;
}

function foreground(frame) {
    const {data,width:w,height:h}=frame, mask=new Uint8Array(w*h);
    const [tl,tr,bl,br]=background(frame);
    for (let y=0;y<h;y++) {
        const a=y/h;
        const left=tl.map((v,c)=>v+(bl[c]-v)*a);
        const dx=tr.map((v,c)=>(v+(br[c]-v)*a-left[c])/w);
        for (let x=0;x<w;x++) {
            const i=y*w+x;
            const r=data[4*i]-left[0]-dx[0]*x,g=data[4*i+1]-left[1]-dx[1]*x,b=data[4*i+2]-left[2]-dx[2]*x;
            // A light neutral shadow should not join two adjacent pieces.
            const tint=Math.max(r,g,b)-Math.min(r,g,b);
            if (tint>37 || Math.abs(r+g+b)>163) mask[i]=1;
        }
    }
    const clean=new Uint8Array(w*h);
    for (let y=1;y<h-1;y++) for (let x=1;x<w-1;x++) {
        const i=y*w+x;
        let n=0;
        for(let k=i-w;k<=i+w;k+=w) n+=mask[k-1]+mask[k]+mask[k+1];
        if(n>=5) clean[i]=1;
    }
    return clean;
}

// Minimum-area rectangle makes dimensions independent of tray orientation.
function describe(indices,n,{width:w,height:h,data}) {
    let x=w,y=h,right=0,bottom=0;
    const xs=[],ys=[],rgb=[[],[],[]];
    const stride=Math.max(1,Math.floor(n/2200));
    for(let i=0;i<n;i++) {
        const p=indices[i],u=p%w,v=Math.floor(p/w);
        x=Math.min(x,u); y=Math.min(y,v); right=Math.max(right,u);bottom=Math.max(bottom,v);
        if(i%stride) continue;
        xs.push(u);ys.push(v);
        for(let c=0;c<3;c++) rgb[c].push(data[4*p+c]);
    }
    let area=Infinity,short,long;
    for(let angle=0;angle<90;angle+=3) {
        const c=Math.cos(angle*Math.PI/180),s=Math.sin(angle*Math.PI/180);
        let l=Infinity,t=Infinity,r=-Infinity,b=-Infinity;
        for(let j=0;j<xs.length;j++) {
            const a=xs[j]*c-ys[j]*s,d=xs[j]*s+ys[j]*c;
            l=Math.min(l,a);r=Math.max(r,a);t=Math.min(t,d);b=Math.max(b,d);
        }
        const u=r-l+1,v=b-t+1;
        if(u*v<area) {area=u*v;short=Math.min(u,v);long=Math.max(u,v);}
    }
    const fill=n/area, clipped=x<=1||y<=1||right>=w-2||bottom>=h-2;
    return {x,y,w:right-x+1,h:bottom-y+1,short,long,rgb:rgb.map(median),fill,clipped};
}

export function findPieces(frame) {
    const {width:w,height:h}=frame, mask=foreground(frame);
    const queue=new Int32Array(w*h), min=Math.max(55,Math.round(w*h/3500));
    const pieces=[];
    let crowded=false;
    for (let i=w+1;i<mask.length-w-1;i++) {
        if (!mask[i]) continue;
        let n=1;
        mask[i]=0;queue[0]=i;
        for(let j=0;j<n;j++) {
            const p=queue[j];
            for (let k=p-w;k<=p+w;k+=w) for(let u=k-1;u<=k+1;u++) {
                if(mask[u]) {mask[u]=0;queue[n++]=u;}
            }
        }
        if(n<min) continue;
        if(n>w*h*.38) {crowded=true;continue;}
        const piece=describe(queue,n,frame);
        if(piece.short<6 || piece.long>12*piece.short) continue;
        pieces.push(piece);
        if (pieces.length===40) {crowded=true;break;}
    }
    return {pieces,crowded:crowded || pieces.length>20};
}

// Rank catalog families, not a single claimed ID. Height, prints and mold
// details are ambiguous in an overhead photo and always require confirmation.
const footprints=[
    [1,1,'3005','3024','3070b'],[1,2,'3004','3023','3069b'],[1,3,'3622','3623','63864'],
    [1,4,'3010','3710','2431'],[1,5,null,'78329'],[1,6,'3009','3666','6636'],
    [1,8,'3008','3460','4162'],[1,10,'6111','4477'],[2,2,'3003','3022','3068b'],
    [2,3,'3002','3021','26603'],[2,4,'3001','3020','87079'],[2,6,'2456','3795','69729'],
    [2,8,'3007','3034'],[2,10,'3006','3832'],[3,3,null,'11212'],[4,4,null,'3031','1751'],
    [4,6,'2356','3032'],[4,8,null,'3035'],[6,6,null,'3958'],[6,8,null,'3036']
];
const dimensions=([a,b])=>a+' × '+b;
export const scaleOptions=footprints.map(dimensions);
export const calibrate=(piece,index)=>{
    const size=footprints[index];
    if (!size || !piece.short) return null;
    return (piece.short/size[0]+piece.long/size[1])/2;
};
function fit(p,[a,b],scale) {
    const ratio=Math.abs(Math.log((p.long/p.short)/(b/a)));
    if (!scale) return ratio;
    return ratio*.6+Math.abs(Math.log(p.short/(scale*a)))+Math.abs(Math.log(p.long/(scale*b)));
}
export function estimatePitch(pieces) {
    // Prefer the coarsest plausible grid across the tray. Manual scale wins.
    const regular=pieces.filter(p=>p.fill>.83&&!p.clipped);
    if(regular.length<2) return null;
    let pitch=null,best=Infinity;
    for(const piece of regular) for(const side of [1,2,3,4,6]) {
        const trial=piece.short/side;
        const score=regular.reduce((s,p)=>s+Math.min(.7,...footprints.map(dim=>fit(p,dim,trial))),0)/regular.length+.033*Math.log(regular[0].short/trial);
        if(score<best) {best=score;pitch=trial;}
    }
    return pitch;
}
const common=new Set('0 1 2 3 4 5 6 7 8 10 11 12 14 15 19 25 28 70 71 72 85 191 226 320'.split(' '));
function tone([r,g,b]) {
    const l=Math.max(45,r,g,b);
    return [r/l,g/l,b/l,(r+g+b)/600];
}
// Remaining capacity is scoped to one physical copy and inventory revision.
export function kitScan(catalog,copy) {
    const v=catalog.manifest(copy.inventory);
    if(copy.sale || copy.fingerprint!==v.fingerprint) throw Error('Reopen this checklist before scanning.');
    const remaining=new Map();
    for(const [key,n] of Object.entries(v.requirements)) {
        const needed=n-(copy.have[key]||0);
        if(key.startsWith('p:') && needed>0) remaining.set(key,needed);
    }
    if(!remaining.size) throw Error('All individual parts are counted. Check minifigures separately.');
    return {id:copy.id,inventory:v.id,remaining,
        title:v.name+' · #'+v.number+' · v'+v.version+(copy.bin?' · '+copy.bin:'')};
}

export function countScan(draft,catalog,kit,rows,countItem) {
    const copy=draft.copies.find(c=>c.id===kit.id);
    if(!copy || copy.inventory!==kit.inventory) throw Error('This copy changed. Reopen its checklist.');
    const {remaining}=kitScan(catalog,copy);
    for(const {key,qty} of rows) {
        if(!remaining.has(key)||!Number.isInteger(qty)||qty<1||qty>remaining.get(key))
            throw Error('This count exceeds the remaining parts. Review your matches.');
        remaining.delete(key);
    }
    for(const {key,qty} of rows) countItem(draft,catalog,copy.id,key,qty+(copy.have[key]||0));
}

export function ranker(catalog,remaining) {
    const palette=new Map();
    const basic=new Set(footprints.flatMap(d=>d.slice(2)).concat(['98138','6141','3062b','4032a','4150','14769','3941']));
    for(const key of catalog.index.keys) {
        if(!key.startsWith('p:') || (remaining && !remaining.has(key))) continue;
        const [,part,color]=key.split(':');
        if(!basic.has(part)) continue;
        const [shade,hex]=catalog.index.colors[color];
        if(!/^#[a-f0-9]{6}$/i.test(hex) || /trans|chrome|metallic|glitter|pearl|unknown|no color|milky|satin/i.test(shade)) continue;
        if(!palette.has(part)) palette.set(part,[]);
        palette.get(part).push({key,color,value:tone(hex.slice(1).match(/../g).map(x=>parseInt(x,16)))});
    }
    return (p,scale,allowed=()=>true)=>{
        if(p.manual||p.clipped||p.fill<.66) return [];
        const round=p.fill<.86 && p.long/p.short<1.16;
        const sizes=round?[[1,1,'6141','3062b','98138'],[2,2,'4032a','3941','14769','4150']]:footprints;
        const shade=tone(p.rgb);
        const ranked=sizes.map(d=>({d,score:fit(p,d,scale)})).sort((a,b)=>a.score-b.score);
        if(ranked[0].score>(scale ? .46 : .23)) return [];
        const result=[];
        for(const {d,score} of ranked.slice(0,2)) {
            if(score>ranked[0].score+.18) break;
            for (const part of d.slice(2)) {
                const colors=palette.get(part);
                if (!colors) continue;
                const options=colors.filter(({key})=>allowed(key)).map(({value,key,color})=>({key,
                    diff:value.reduce((s,v,i)=>s+(shade[i]-v)**2,0)+(common.has(color)?0:.065)}))
                    .sort((a,b)=>a.diff-b.diff);
                if(options[0]?.diff<.30) result.push({key:options[0].key,size:dimensions(d)});
            }
        }
        return result;
    };
}

export function scanRows(pieces,bin,condition,catalog) {
    if (!pieces.length || pieces.some(p=>!p.key&&!p.skip)) throw Error('Confirm or skip every piece first.');
    const counts=new Map();
    for(const p of pieces) {
        if(p.skip) continue;
        if(!p.key.startsWith('p:')||!catalog.known.has(p.key)) throw Error('Choose a catalog part and color.');
        counts.set(p.key,(counts.get(p.key)||0)+1);
    }
    if(!counts.size) throw Error('Choose at least one piece to save.');
    return Array.from(counts,([key,qty])=>({key,qty,bin:bin.trim(),condition,sale:0}));
}
