// Approximate only known upright rectangular contact faces. Rotated clips,
// slopes, studs on the side etc. must not acquire invented dependencies.
export function contact(model, i, partNames = {}) {
    const b = model.bricks[i], part = model.parts[b[0]];
    const title = (partNames[part[4] || part[0]]?.name || part[2] || '').trim().replace(/\s+/g,' ');
    const match = title.match(/^(Baseplate|Brick|Plate|Tile) (\d+) x (\d+)(?: with Groove)?$/);
    const x = b[2], z = b[4], top = b[3];
    if (!match || b[9] !== 1 || Math.abs(b[5])+Math.abs(b[7]) !== 1)
        return {x,z,top,base:top-.4};
    const [,kind,w,l] = match;
    return {x,z,top,base:top-({Brick:1.2,Baseplate:.2}[kind] || .4),kind,
        width:Number(b[5] ? l : w), depth:Number(b[5] ? w : l)};
}

export function supports(a,b) {
    return a.kind && b.kind && Math.abs(a.top-b.base)<.01 &&
        Math.abs(a.x-b.x)<(a.width+b.width)/2-.01 &&
        Math.abs(a.z-b.z)<(a.depth+b.depth)/2-.01;
}

// Topological order within a single unstepped module. Break ties by support,
// distance from the middle, then proximity to the current cluster. Keep nested
// builds intact, treating the lowest likely contact as their install height.
export function inferOrder(group, faces) {
    const remaining = new Set(group), prerequisites = new Map();
    const position = new Map();
    for (const item of group) {
        const f = typeof item === 'number' ? faces[item] :
            faces.slice(item.start,item.end).reduce((a,b) => a.base<=b.base ? a : b);
        position.set(item, f);
    }
    const all = [...position.values()];
    const middle = key => (Math.max(...all.map(f=>f[key])) + Math.min(...all.map(f=>f[key]))) / 2;
    const center = {x:middle('x'), z:middle('z')};
    for (const item of group) {
        const f = position.get(item);
        prerequisites.set(item,group.filter(other => supports(position.get(other), f)));
    }
    const dist = (a,b) => Math.hypot(a.x-b.x,a.z-b.z);
    const result = [];
    let batch = [], anchor, level;
    while (remaining.size) {
        let next, best = Infinity;
        for (const item of remaining) {
            const f = position.get(item), deps = prerequisites.get(item);
            if (deps.some(p => remaining.has(p))) continue;
            const height = Math.round(f.base * 5);
            const nearby = anchor && level === height && dist(f,anchor) < 6;
            const rank = (f.kind === 'Baseplate' ? -1e6 : height * 100)
                + (deps.length ? 0 : 8) + (nearby ? dist(f,anchor)-40 : dist(f,center));
            if (rank < best) { best = rank; next = item; }
        }
        if (next === undefined) throw Error('Invalid assembly dependencies');
        remaining.delete(next);
        const f = position.get(next), height = Math.round(f.base*5);
        if (!anchor || level !== height || dist(f,anchor)>=6 || batch.length>=8 || typeof next !== 'number') {
            result.push(batch = []);
            anchor = f;
            level = height;
        }
        batch.push(next);
        if (typeof next !== 'number') anchor = null;
    }
    return result;
}
