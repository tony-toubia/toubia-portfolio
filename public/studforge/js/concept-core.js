// Shared concept diagrams and assembly checks; no AI-authored markup is executed.
(() => {
    const esc = (s) => String(s || '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const tint = (hex, k) => '#' + hex.replace('#', '').match(/../g).map(v => Math.max(0, Math.min(255, Math.round(parseInt(v, 16) * k))).toString(16).padStart(2, '0')).join('');
    function diagram(concept, colors) {
        const base = concept.sketch.base;
        const cells = new Map(), key = (x, y, z) => `${x},${y},${z}`;
        const paint = (x0, x1, z0, z1, y0, y1, color) => { for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) for (let y = y0; y <= y1; y++) cells.set(key(x,y,z), { x,y,z,color }); };
        paint(0, base.w - 1, 0, base.d - 1, 0, 0, base.color);
        // Same ordered paint semantics as ForgeGrid: later markings replace earlier colors.
        for (const op of concept.sketch.ops) {
            if (op.hollow || op.op==='ovaldeck' || op.op==='oval' || op.op==='taper') window.StudForgeShape.cells(op,(x,y,z)=>paint(x,x,z,z,y,y,op.color));
            else paint(op.x0, op.x1, op.z0, op.z1, op.op === 'slab' ? op.y : op.y0, op.op === 'slab' ? op.y + 1 : op.y1, op.color);
        }
        const faces = [];
        for (const { x,y,z,color } of cells.values()) {
            const add = (face, points, light) => { const center = points.reduce((a,p) => a.map((v,i) => v + p[i]/4), [0,0,0]); faces.push({ face,points,color,light,depth: center[0]*5 + center[1]*.4*3.5 + center[2]*7 }); };
            if (!cells.has(key(x,y+1,z))) add('top', [[x,y+1,z],[x+1,y+1,z],[x+1,y+1,z+1],[x,y+1,z+1]],1.15);
            if (!cells.has(key(x,y,z+1))) add('front', [[x,y,z+1],[x+1,y,z+1],[x+1,y+1,z+1],[x,y+1,z+1]],1);
            if (!cells.has(key(x+1,y,z))) add('side', [[x+1,y,z],[x+1,y,z+1],[x+1,y+1,z+1],[x+1,y+1,z]],.72);
        }
        // Orthographic camera [5,3.5,7], with the actual .4-stud height of a plate.
        const project = (x, y, z) => [.813*x - .581*z, .204*x - .947*y*.4 + .286*z];
        const corners = faces.flatMap(face => face.points.map(point => project(...point)));
        const bounds = corners.reduce((b,p) => ({ minX: Math.min(b.minX,p[0]), maxX: Math.max(b.maxX,p[0]), minY: Math.min(b.minY,p[1]), maxY: Math.max(b.maxY,p[1]) }), { minX: Infinity,maxX:-Infinity,minY:Infinity,maxY:-Infinity });
        const { minX,maxX,minY,maxY } = bounds;
        const scale = Math.min(280 / (maxX - minX || 1), 190 / (maxY - minY || 1));
        const p = (x, y, z) => { const [a, b] = project(x, y, z); return `${(20 + (a - minX) * scale).toFixed(1)},${(20 + (b - minY) * scale).toFixed(1)}`; };
        let shapes = '';
        faces.sort((a,b) => a.depth - b.depth).forEach(face => {
            const raw = colors[face.color] && colors[face.color].hex, hex = /^#[\da-f]{6}$/i.test(raw || '') ? raw : '#b4b8bd';
            shapes += `<polygon data-face="${face.face}" data-color="${esc(face.color)}" points="${face.points.map(point => p(...point)).join(' ')}" fill="${tint(hex,face.light)}"/>`;
        });
        return `<svg viewBox="0 0 320 240" role="img" aria-label="${esc(concept.name)}: structural layout sketch" xmlns="http://www.w3.org/2000/svg"><g stroke="#17243a" stroke-width="${faces.length > 1000 ? '.35' : '.7'}" stroke-linejoin="round">${shapes}</g><text x="20" y="232" fill="#718096" font-size="10">LAYOUT SKETCH · ${base.w} × ${base.d} STUD BASE</text></svg>`;
    }
    // Check declared stud footprints. Tyres and window panes can occupy their
    // host's cells and have explicit ghost flags. Transformed pieces retain
    // their assembly footprints, so this is not a physical collision solver.
    function overlaps(model) {
        const used=new Set();
        for(const b of model.bricks || []) {
            if (b.ghost || !b.fp) continue;
            const {x0,z0,y0,w,l,hp}=b.fp;
            for(let y=y0;y<y0+hp;y++) for(let z=z0;z<z0+l;z++) for(let x=x0;x<x0+w;x++) {
                const key=x+','+z+','+y;
                if(used.has(key)) return true;
                used.add(key);
            }
        }
        return false;
    }
    // Measure the built pieces, including parts or later paint that could
    // quietly refill a shell. Do not count the plinth or empty base margin.
    function interior(model, subject = '') {
        const bp = model?.blueprint;
        if (!bp || !model.bricks?.length || bp.ops[0]?.op === 'art') return null;
        const title = `${subject} ${model.prompt || ''} ${bp.name || ''} ${bp.category || ''}`;
        const venue = /\b(arenas?|stadiums?|stadia|ballparks?|amphitheat(?:er|re)s?|colosseum|millennium dome)\b/i.test(title);
        const building = venue || /\b(architecture|buildings?|houses?|castles?|palaces?|fortress|hotels?|apartments?|museums?|cathedrals?|libraries|library|skyscrapers?|concert hall|theat(?:er|re)s?|shops?|stations?|chapels?|temples?)\b/i.test(title);
        if (!building || /\b(solid model|solid block|solid build|solid core|fully solid|no interior|filled in|paperweight|logo|mosaic|plaque|mascot)\b/i.test(model.prompt || '')) return null;

        // Sample the inner half of the widest large volume. Deliberately
        // omit the outer wall, curved corners and surrounding scenery.
        let main = null, area = 0;
        for (const op of bp.ops) {
            if (!['box','oval','taper','slab','ovaldeck'].includes(op.op) || (op.y1 ?? op.y+1) < 3) continue;
            const w = op.x1-op.x0+1, d = op.z1-op.z0+1;
            if (w>=10 && d>=10 && w*d>area) { main = op; area = w*d; }
        }
        if (!main) return null;
        const dx = Math.floor((main.x1-main.x0+1)/4), dz = Math.floor((main.z1-main.z0+1)/4);
        const left = main.x0+dx, right = main.x1-dx, back = main.z0+dz, front = main.z1-dz;
        const size = (right-left+1)*(front-back+1), counts = [];
        for (const {fp,ghost} of model.bricks) {
            if (!fp || ghost) continue;
            const w = Math.min(right+1, fp.x0+fp.w) - Math.max(left,fp.x0);
            const d = Math.min(front+1, fp.z0+fp.l) - Math.max(back,fp.z0);
            if (w<=0 || d<=0) continue;
            for (let y=Math.max(1,fp.y0); y<fp.y0+fp.hp; y++) counts[y]=(counts[y]||0)+w*d;
        }
        let run=0, longest=0, end=0, open=0, roof=null;
        for (let y=1; y<counts.length; y++) {
            const filled = (counts[y] || 0) / size;
            if (filled>=.8) {
                if (++run>longest) { longest=run; end=y; }
                if (open>=4 && roof===null) roof=y;
                open=0;
            } else {
                run=0;
                open = filled<=.6 ? open+1 : 0;
            }
        }
        // The viewer numbers distinct starting heights, not plate coordinates.
        const steps = [...new Set(model.bricks.map(b=>b.layer))].sort((a,b)=>a-b);
        const cut = roof===null ? -1 : steps.findIndex(y=>y>=roof)-1;
        const hasShell = roof!==null && bp.ops.some(op=>op.hollow && op.y0<roof && op.y1>=roof-2);
        let fault = '';
        if (longest>=4) {
            fault = `Solid interior at y=${end-longest+1}..${end} (at least 80% full for ${longest} plates). Use hollow=true perimeter walls, interior features and one supported slab or ovaldeck above clear space.`;
        } else if (venue && !counts.some((n,y)=> (roof===null || y<roof) && n>0 && n<size*.8) && !/\b(empty|unfurnished|exterior only)\b/i.test(model.prompt || '')) {
            fault = 'Empty arena interior. Model a raised stage, lighting, marked court or seating inside the outer wall.';
        }
        return { fault, step: !fault && hasShell && cut>0 ? cut : null };
    }
    function quality(model, subject) {
        if (!model || model.kind !== 'blueprint') return ['The design could not be assembled.'];
        const a = model.anchor || {}, faults = [];
        if (model.warnings && model.warnings.length) faults.push(`Skipped operations: ${model.warnings.slice(0, 6).join('; ')}`);
        if (overlaps(model)) faults.push('Two parts occupy the same space');
        const loose=(window.StudForgeContacts?.problem||window.StudForgeBond?.unfastened)?.(model.bricks||[],window.LEGO_PARTS);
        if(loose) faults.push(loose);
        if (a.stuck) faults.push(`${a.stuck} unsupported assemblies`);
        if (a.struts) faults.push(`${a.struts} rescue supports; longest ${a.maxStrut} plates`);
        if (a.dropped) faults.push(`${a.dropped} assemblies moved by gravity, changing the silhouette`);
        if (!model.bricks || model.bricks.length < 15) faults.push('Too few pieces for a recognizable finished design');
        if (subject) {
            const result = interior(model, subject);
            if (result?.fault) faults.push(result.fault);
        }
        return faults;
    }
    window.StudForgeConcept = { diagram, quality, overlaps, interior };
})();
