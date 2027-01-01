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

// Group by pigment before tracing outlines. Shaded sides vary much more
// in brightness than hue. Keep the neutral bins separate from colored faces.
function pigment(r,g,b) {
    const hi=Math.max(r,g,b),lo=Math.min(r,g,b),span=hi-lo;
    if(span<Math.max(36,hi*.27)) return hi<116?1:2;
    const hue=(hi===r?(g-b):hi===g?2*span+b-r:4*span+r-g)/span;
    if(hue<-.19) return 12;
    if(hue<.40) return hi<126 && g>r*.23 ? 3 : 4;
    if(hue<.55) return 5;
    if(hue<1.22) return b>72 && hi>213 ? 14 : 6;
    if(hue<1.69) return 7;
    if(hue<2.66) return 8;
    if(hue<3.35) return 9;
    if(hue<3.83) return 10;
    if(hue<4.92) return 11;
    return 12;
}

// Small box mean suppresses JPEG noise and isolated stud shadows.
function averaged({data,width:w,height:h},radius) {
    const result=new Uint8Array(data.length),tmp=new Uint16Array(w*h);
    for(let c=0;c<3;c++) {
        for(let y=0;y<h;y++) {
            let sum=0;
            for(let x=-2*radius;x<w;x++) {
                const row=y*w;
                sum+=data[4*(row+Math.max(0,Math.min(w-1,x+radius)))+c];
                if(x<0)continue;
                tmp[row+x]=sum;
                sum-=data[4*(row+Math.max(0,x-radius))+c];
            }
        }
        for(let x=0;x<w;x++) {
            let sum=0;
            for(let y=-2*radius;y<h;y++) {
                sum+=tmp[Math.max(0,Math.min(h-1,y+radius))*w+x];
                if(y<0)continue;
                result[4*(y*w+x)+c]=sum/((2*radius+1)**2);
                sum-=tmp[Math.max(0,y-radius)*w+x];
            }
        }
    }
    return result;
}
function foreground(frame) {
    const {width:w,height:h}=frame,data=averaged(frame,Math.max(1,Math.round(Math.min(w,h)/320))),mask=new Uint8Array(w*h);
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
            if(tint>62 || Math.abs(r+g+b)>225){
                const id=pigment(data[4*i],data[4*i+1],data[4*i+2]);
                if(id<=2 && r+g+b<0 && r+g+b>-300 && data[4*i+2]<data[4*i]+12)continue;
                mask[i]=id;
            }
        }
    }
    // Estimate local color support in a small window. A narrow shadow or
    // compression fringe should not act as a bridge between two faces.
    const clean=new Uint8Array(w*h);
    const radius=Math.max(1,Math.round(Math.min(w,h)/190));
    for(let y=radius;y<h-radius;y++) for(let x=radius;x<w-radius;x++) {
        const i=y*w+x,label=mask[i];
        if(!label)continue;
        let same=0;
        for(let j=-radius;j<=radius;j++)for(let k=-radius;k<=radius;k++){
            if(mask[i+j*w+k]===label)same++;
        }
        if(same<(2*radius+1)**2*(label===1 ? .79:label===6 ? .75:.68))continue;
        let contrast=0;
        for(let c=0;c<3;c++) {
            const v=i*4+c;
            for(const d of [4*radius,4*w*radius])
                contrast=Math.max(contrast,Math.abs(data[v-d]-data[v+d]));
        }
        if(contrast<(label===1?74:label===9||label===10?100:80))clean[i]=label;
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
    let area=Infinity,short,long,theta,cx,cy;
    for(let angle=0;angle<90;angle+=3) {
        const c=Math.cos(angle*Math.PI/180),s=Math.sin(angle*Math.PI/180);
        let l=Infinity,t=Infinity,r=-Infinity,b=-Infinity;
        for(let j=0;j<xs.length;j++) {
            const a=xs[j]*c-ys[j]*s,d=xs[j]*s+ys[j]*c;
            l=Math.min(l,a);r=Math.max(r,a);t=Math.min(t,d);b=Math.max(b,d);
        }
        const u=r-l+1,v=b-t+1;
        if(u*v<area) {area=u*v;short=Math.min(u,v);long=Math.max(u,v);
            theta=(u>=v?0:Math.PI/2)-angle*Math.PI/180;
            cx=((l+r)*c+(t+b)*s)/2;cy=((t+b)*c-(l+r)*s)/2;
        }
    }
    const edge=Math.max(2,Math.round(Math.min(w,h)/190)+1);
    const corners=xs.some((x,i)=>Math.abs((x-cx)*Math.cos(theta)+(ys[i]-cy)*Math.sin(theta))>long*.39 &&
        Math.abs((ys[i]-cy)*Math.cos(theta)-(x-cx)*Math.sin(theta))>short*.39);
    const fill=n/area, clipped=x<=edge||y<=edge||right>=w-1-edge||bottom>=h-1-edge;
    return {x,y,rectangular:corners,theta,cx,cy,w:right-x+1,h:bottom-y+1,short,long,rgb:rgb.map(median),fill,clipped};
}

// Try cuts at a narrow waist or a pair of opposed steps. Only accept
// two substantial, rectangular faces that explain the outline better.
function divide(points,p,frame) {
    if(p.fill>.74 || p.short<40 || points.length<420)return;
    const w=frame.width;
    const sample=[],stride=Math.ceil(points.length/450);
    for(let i=0;i<points.length;i+=stride)sample.push(points[i]);
    const trials=[];
    for(let a=0;a<180;a+=6){
        const c=Math.cos(a*Math.PI/180),s=Math.sin(a*Math.PI/180);
        let low=Infinity,high=-Infinity;
        const projection=sample.map(i=>{
            const v=i%w*c+Math.floor(i/w)*s;
            low=Math.min(low,v);high=Math.max(high,v);
            return v;
        });
        const step=(high-low)/24;
        const bins=new Uint16Array(25);
        for(const v of projection)bins[Math.floor((v-low)/step)]++;
        for(let i=4;i<=20;i++){
            const left=Math.max(...bins.subarray(0,i-1)),right=Math.max(...bins.subarray(i+1));
            const gap=(bins[i-1]+bins[i])/(2*Math.min(left,right));
            if(gap>.76)continue;
            trials.push({gap,c,s,d:low+i*step});
        }
    }
    let best,score=0;
    for(const {c,s,d} of trials.sort((a,b)=>a.gap-b.gap).slice(0,20)){
        const groups=[[],[]];
        for(const i of sample)groups[+(i%w*c+Math.floor(i/w)*s>d)].push(i);
        if(groups.some(g=>g.length<sample.length*.16))continue;
        const [a,b]=groups.map(g=>describe(g,g.length,frame));
        if(Math.min(a.short,b.short)<12 || Math.min(a.fill,b.fill)*stride<.62)continue;
        const gain=points.length/(a.short*a.long+b.short*b.long)-p.fill;
        if(gain<.115 || gain<=score)continue;
        // A single L-shaped element has a shared outside edge at the elbow.
        const offset=Math.abs((a.cx-b.cx)*s-(a.cy-b.cy)*c);
        const along=Math.abs((a.cx-b.cx)*c+(a.cy-b.cy)*s);
        if(offset<.28*Math.min(a.short,b.short)&&along<.9*Math.max(a.long,b.long))continue;
        if(Math.max(a.long/a.short,b.long/b.short)>4.7)continue;
        best={c,s,d};score=gain;
    }
    if(!best)return;
    const groups=[[],[]];
    for(const i of points)groups[+(i%w*best.c+Math.floor(i/w)*best.s>best.d)].push(i);
    return groups;
}

// Repeated highlights and shadows along the long axis can distinguish a
// studded strip from a smooth tile of similar proportions. Compare a full
// interval with half an interval so a simple lighting gradient can't vote.
function repeatedStuds(p,{width:w,height:h,data}) {
    if(p.long<40 || p.fill<.52 || p.long/p.short<2.45)return;
    const c=Math.cos(p.theta),s=Math.sin(p.theta);
    let best=.48;
    const rows=[];
    for(let lane=-2;lane<=2;lane++) {
        const values=[];
        for(let x=0;x<p.long;x++){
            const u=x-p.long*.5,v=lane*p.short*.1;
            const i=Math.round(p.cx+c*u-s*v),j=Math.round(p.cy+s*u+c*v);
            if(i<0||j<0||i>=w||j>=h)return;
            const k=4*(j*w+i);
            values.push((data[k]+2*data[k+1]+data[k+2])/4);
        }
        rows.push(values);
    }
    for(const studs of [3,4,5,6,8,10]) {
        if(p.long/studs<p.short*.56 || p.long/studs>p.short*1.35)continue;
        for(let step=Math.round(.91*p.long/studs);step<=1.1*p.long/studs;step++){
            if(step<9)continue;
            let same=0,offset=0,n=0;
            for(const row of rows)for(let i=Math.ceil(.26*step);i<row.length-step*1.26;i++){
                same+=Math.abs(row[i]-row[i+step]);
                offset+=Math.abs(row[i]-row[i+Math.round(step/2)]);
                n++;
            }
            const score=1-same/offset;
            if(offset>n*8 && score>best){best=score;p.grid=studs;}
        }
    }
}

// Trim thin shadows that survive next to the actual face. Stay on
// the original mask when no substantial interior survives erosion.
function interior(points,frame,radius) {
    const w=frame.width, core=[], region=new Set(points);
    for(const i of points) {
        let n=0;
        for(const step of [1,w,w-1,w+1]) {
            if(region.has(i+step*radius))n++;
            if(region.has(i-step*radius))n++;
        }
        if(n>=6)core.push(i);
    }
    return core;
}

// Keep pixel membership off serializable inventory records. A manual cut
// partitions this one region, including when other rotated boxes overlap.
const members=new WeakMap();
export function splitPiece(piece,frame,a,b) {
    const pixels=members.get(piece);
    if(!pixels || piece.key || piece.skip || Math.hypot(a.x-b.x,a.y-b.y)<7)return;
    const groups=[[],[]],w=frame.width;
    for(const i of pixels){
        const x=i%w,y=Math.floor(i/w);
        const nearer=(x-a.x)**2+(y-a.y)**2<(x-b.x)**2+(y-b.y)**2;
        groups[+!nearer].push(i);
    }
    if(groups.some(g=>g.length<Math.max(45,pixels.length*.08)))return;
    return groups.map(group=>{
        const part=describe(group,group.length,frame);
        members.set(part,group);
        repeatedStuds(part,frame);
        return part;
    });
}

export function findPieces(frame) {
    const {width:w,height:h}=frame, mask=foreground(frame);
    const queue=new Int32Array(w*h), min=Math.max(55,Math.round(w*h/3500));
    const pieces=[];
    let crowded=false;
    for (let i=w+1;i<mask.length-w-1;i++) {
        if (!mask[i]) continue;
        const label=mask[i];
        let n=1;
        mask[i]=0;queue[0]=i;
        for(let j=0;j<n;j++) {
            const p=queue[j];
            for (let k=p-w;k<=p+w;k+=w) for(let u=k-1;u<=k+1;u++) {
                if(mask[u]===label) {mask[u]=0;queue[n++]=u;}
            }
        }
        if(n<min) continue;
        if(n>w*h*.38) {crowded=true;continue;}
        const piece=describe(queue,n,frame);
        if(piece.fill<.32 || piece.short<10 || piece.long>12*piece.short) continue;
        const groups=divide(queue.subarray(0,n),piece,frame);
        const halves=groups?.map(g=>describe(g,g.length,frame));
        if(halves?.every(a=>a.fill>=.60)){
            halves.forEach((part,index)=>members.set(part,groups[index]));
            pieces.push(...halves);
        }
        else if(piece.fill<.59 && piece.short>=32){
            const inner=interior(queue.subarray(0,n),frame,Math.round(piece.short*.12));
            const trimmed=inner.length>n*.28 && describe(inner,inner.length,frame);
            pieces.push(trimmed && trimmed.fill>piece.fill+.07?trimmed:piece);
        }else pieces.push(piece);
        if(!members.has(pieces.at(-1)))members.set(pieces.at(-1),queue.slice(0,n));
        if (pieces.length>=80) {crowded=true;break;}
    }
    const pitch=estimatePitch(pieces);
    const kept=pieces.filter(p=>!pitch||p.short>=pitch*.62 && p.short*p.long*p.fill>=pitch*pitch*.73);
    for(const p of kept)repeatedStuds(p,frame);
    return {pieces:kept.slice(0,60),crowded:crowded || kept.length>20};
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
    const suggest=(p,scale,allowed=()=>true)=>{
        if(p.manual||p.clipped||p.fill<(p.grid ? .53:scale ? .60:.66)) return [];
        const round=p.fill<.86 && p.long/p.short<1.16 && !p.rectangular;
        const sizes=round?[[1,1,'6141','3062b','98138'],[2,2,'4032a','3941','14769','4150']]:footprints;
        const shade=tone(p.rgb);
        // Highly saturated warm colors lose blue in direct light. Keep a
        // second close color available instead of assuming a precise shade.
        const warm=shade[0]>.95 && shade[1]>.65 && shade[1]<.89 && shade[2]<.15;
        const grid=p.grid && (!scale || Math.abs(p.long/scale-p.grid)<.75) && p.size==null;
        const ranked=sizes.map(d=>({d,score:grid && d[0]===1 && d[1]===p.grid ? 0 : fit(p,d,scale)})).sort((a,b)=>a.score-b.score);
        if(ranked[0].score>(scale ? .46 : .23)) return [];
        const result=[],alternates=[];
        for(const {d,score} of ranked.slice(0,2)) {
            if(score>ranked[0].score+.18) break;
            for (const part of d.slice(2,grid ? 4 : undefined)) {
                const colors=palette.get(part);
                if (!colors) continue;
                const options=colors.filter(({key})=>allowed(key)).map(({value,key,color})=>({key,
                    diff:value.reduce((s,v,i)=>s+(shade[i]-v)**2,0)+(common.has(color)?0:.065)
                        -(warm && color==='14' ? .115:0)}))
                    .sort((a,b)=>a.diff-b.diff);
                if(options[0]?.diff<.30){
                    result.push({key:options[0].key,size:dimensions(d)});
                    if(warm && options[1]?.diff<.18)alternates.push({key:options[1].key,size:dimensions(d)});
                }
            }
        }
        return result.concat(alternates);
    };
    /** The first match, when its outline fits one footprint clearly and its color has no close rival.
        A photo from above can't show height, so people still check plates against bricks. */
    suggest.sure=(p,scale,allowed=()=>true)=>{
        if(!scale||p.manual||p.clipped||p.fill<.8)return null;
        const choices=suggest(p,scale,allowed);
        if(!choices.length||choices.some(c=>c.size!==choices[0].size))return null;
        const ranked=footprints.map(d=>fit(p,d,scale)).sort((a,b)=>a-b);
        if(ranked[0]>.22)return null;
        const shade=tone(p.rgb),part=choices[0].key.split(':')[1];
        const near=palette.get(part).map(({value,key})=>({key,d:value.reduce((s,v,i)=>s+(shade[i]-v)**2,0)})).sort((a,b)=>a.d-b.d);
        return near[0].key===choices[0].key&&near[0].d<.045&&(near[1]?.d??1)>near[0].d+.02?choices[0].key:null;
    };
    return suggest;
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
