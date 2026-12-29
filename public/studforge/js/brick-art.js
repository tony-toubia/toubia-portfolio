// Convert a reference into a bounded, reproducible plate-and-tile recipe.
// The stored data is one palette index per stud. No image URL, file or AI token.
(() => {
    const alphabet = '0123456789abcdefg';
    const ids = ['BLACK','WHITE','RED','DARK_RED','BLUE','DARK_BLUE','YELLOW','ORANGE','GREEN',
        'LIME','TAN','BROWN','PURPLE','PINK','DARK_GREY','LIGHT_GREY','GOLD'];
    const styles = ['tile','relief','stud'];
    const valid = (op,base) => styles.includes(op.finish) && [32,48].includes(base.w) && base.d === base.w &&
        Array.isArray(op.rows) && op.rows.length === base.d && op.rows.every(row =>
            typeof row === 'string' && row.length === base.w && /^[0-9a-g.]+$/.test(row)) &&
        op.rows.some(row=>/[0-9a-g]/.test(row));
    const school = prompt => /\bhighlands?\b/i.test(prompt) && /\b(hawks?|mascot|elementary)\b/i.test(prompt) &&
        (/\b(fairway|kansas|ks|shawnee|smsd)\b/i.test(prompt) ||
         /\bhighlands? (?:elementary (?:school )?)?(?:hawks?|mascot)(?: (?:school|mascot|collage|logo|plaque|mosaic|crest|emblem|portrait|brick art))*[.!? ]*$/i.test(prompt));
    const artwork = prompt => /\b(mascot|logo|badge|crest|mosaic|collage|portrait|emblem|poster|plaque|wall art|pixel art)\b/i.test(prompt);

    // Classify subpixels first. Averaging a red/black edge first would invent
    // brown tiles and erase fine linework such as eyes and letter counters.
    function sample({data,width,height}, logo = false) {
        const map = new Int8Array(width * height).fill(-1);
        const colors = ids.map(id=>window.LEGO_COLORS[id].hex.slice(1).match(/../g).map(v=>parseInt(v,16)));
        let l=width, r=-1, t=height, b=-1;
        const cache = new Map();
        for (let i=0;i<map.length;i++) {
            const j=i*4;
            if (data[j+3]<115) continue;
            const R=data[j], G=data[j+1], B=data[j+2];
            const key=(R>>3)*1024+(G>>3)*32+(B>>3);
            let choice=cache.get(key);
            if (choice === undefined) {
                let best=Infinity;
                for (let k=0;k<(logo ? 3 : colors.length);k++) {
                    const c=colors[k], d=2*(R-c[0])**2+4*(G-c[1])**2+3*(B-c[2])**2;
                    if (d<best) { best=d; choice=k; }
                }
                cache.set(key,choice);
            }
            map[i]=choice;
            const x=i%width, y=Math.floor(i/width);
            l=Math.min(x,l); r=Math.max(x,r); t=Math.min(t,y); b=Math.max(b,y);
        }
        if (r<l || b<t) throw Error('This reference is transparent. Choose an image with visible artwork.');
        return {map,width,l,t,w:r-l+1,h:b-t+1};
    }

    function plan(src, size, finish, ground, logo) {
        const {map,width,l,t,w,h}=src, side=size-4, factor=Math.max(w,h)/side;
        const counts = new Uint16Array(ids.length);
        const edge = (q,dimension) => Math.min(dimension,Math.max(0,Math.round((q-size/2)*factor+dimension/2)));
        const rows = Array.from({length:size},(_,z)=>{
            let line='';
            for (let x=0;x<size;x++) {
                const x0=l+edge(x,w), x1=l+edge(x+1,w), z0=t+edge(z,h), z1=t+edge(z+1,h);
                counts.fill(0);
                let n=0;
                for(let j=z0;j<z1;j++) for(let i=x0;i<x1;i++) {
                    const c=map[j*width+i];
                    if(c>=0) { counts[c]++; n++; }
                }
                const area=(x1-x0)*(z1-z0);
                if(!n || n<area*(logo ? .12 : .32)) { line+='.'; continue; }
                let best=0;
                for(let k=1;k<counts.length;k++) if(counts[k]>counts[best]) best=k;
                // Keep thin outline strokes at transparent edges without closing the eye or the H.
                if(logo && ((n<area*.97 && counts[0]>=area*.055) || counts[0]>=n*.36)) best=0;
                line+=alphabet[best];
            }
            return line;
        });
        return {base:{w:size,d:size,color:ground},ops:[{op:'art',finish,rows}]};
    }

    async function decode(url) {
        const image = new Image();
        image.src = url;
        await image.decode();
        const canvas = document.createElement('canvas'), scale=720/Math.max(image.naturalWidth,image.naturalHeight);
        canvas.width=Math.max(1,Math.round(image.naturalWidth*scale));
        canvas.height=Math.max(1,Math.round(image.naturalHeight*scale));
        const ctx=canvas.getContext('2d');
        ctx.drawImage(image,0,0,canvas.width,canvas.height);
        return ctx.getImageData(0,0,canvas.width,canvas.height);
    }

    function concepts(image,logo,variant=0) {
        const src=sample(image,logo);
        const grounds=['LIGHT_GREY','TAN','LIGHT_GREY','WHITE'];
        const choices=[
            ['Gallery tiles',48,'tile','Smooth tiles preserve fine lines and lettering.'],
            ['Raised relief',48,'relief','Layered plates lift the artwork above a recessed background.'],
            ['Mini mosaic',32,'stud','Exposed studs on a smaller, simpler build.'],
        ];
        return choices.map(([name,size,finish,description],i)=>{
            const ground=grounds[(variant+i)%grounds.length];
            const original=plan(src,size,finish,ground,logo);
            const title=(logo?'Highlands Hawks · ':'')+name;
            return {id:'art-'+finish,name:title,description,features:[],sketch:original,
                recipe:{name:title,description,category:'Brick art',...original}};
        });
    }

    // Bond the backing layers at right angles. Group matching neighbours into
    // catalog tiles. Only the exposed layer gets smooth tiles.
    function build(g,base,op) {
        const N=base.w, top=op.rows, smooth=op.finish!=='stud', raised=op.finish==='relief';
        window.FORGE.helpers.slab({g},0,N-1,0,N-1,0,base.color);
        const tileSizes=[[2,4,'87079'],[1,6,'6636'],[2,2,'3068'],[1,4,'2431'],[1,2,'3069'],[1,1,'3070']];
        const used=new Set();
        const height = id => !raised ? 2 : id==='.' ? 2 : id==='0' ? 3 : 4;
        for(let z=0;z<N;z++) for(let x=0;x<N;x++) {
            const id=top[z][x], y=height(id), color=id==='.' ? base.color : ids[alphabet.indexOf(id)];
            if(y>2) g.box(x,x,z,z,2,y-1,color,{noBrick:true});
            if(!smooth) { g.set(x,y,z,color,{noBrick:true}); continue; }
            if(used.has(z*N+x)) continue;
            outer: for(const [w,d,part] of tileSizes) for(const rotate of [false,true]) {
                const W=rotate?d:w, D=rotate?w:d;
                if(x+W>N || z+D>N) continue;
                let fits=true;
                for(let j=z;j<z+D;j++) for(let i=x;i<x+W;i++)
                    if(top[j][i]!==id || used.has(j*N+i)) fits=false;
                if(!fits) continue;
                g.part(part,color,x,z,y,{rotY:rotate?Math.PI/2:0});
                for(let j=z;j<z+D;j++) for(let i=x;i<x+W;i++) used.add(j*N+i);
                break outer;
            }
        }
    }

    // Walk the backing and then the face in small spatial batches. Never
    // renumber the actual y-coordinate used by construction or the viewer.
    function steps(model) {
        const parts=model.bricks.slice().sort((a,b)=>a.fp.y0-b.fp.y0 ||
            Math.floor(a.fp.z0/6)-Math.floor(b.fp.z0/6) || a.fp.x0-b.fp.x0 || a.fp.z0-b.fp.z0);
        let step=-1, y=-1, n=0;
        for(const p of parts) {
            if(y!==p.fp.y0 || n===14) { step++; n=0; y=p.fp.y0; }
            p.layer=step;
            n++;
        }
        model.steps=step+1;
        model.description=model.description.replace(/built in \d+ steps/,'built in '+model.steps+' steps');
    }
    window.StudForgeArt={valid,build,concepts,decode,steps,school,artwork,ids};
})();
