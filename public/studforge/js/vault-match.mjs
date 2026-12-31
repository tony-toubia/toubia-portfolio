// Generated bricks use internal color names. Map only known equivalents.
// A render ID, hex color or approximate mold is never a purchasing fallback.
const colors = Object.freeze({
    BLACK:0, BLUE:1, GREEN:2, RED:4, YELLOW:14, WHITE:15, TAN:19,
    ORANGE:25, LIME:27, TRANS_RED:36, TRANS_BLUE:41, TRANS_CLEAR:47,
    BROWN:70, LIGHT_GREY:71, DARK_GREY:72, PURPLE:85, PINK:29,
    TRANS_ORANGE:182, DARK_BLUE:272, GOLD:297, DARK_RED:320,
});

export function matchBuild(model, pool, catalog, price) {
    const groups = new Map(), missing = new Set(), requirements = [], entries = [];
    let count = 0, have = 0, unknown = 0, estimate = 0;
    model.bricks.forEach((b,index) => {
        if (b.segment) return;
        const part = String(b.partId), color = b.color;
        const id = part+'_'+color;
        if (!groups.has(id)) {
            const key = 'p:'+part+':'+colors[color];
            // Reference models use LDraw placements. Use the physical manifest
            // and its chosen version for those kits instead.
            const exact = !b.baked && model.kind!=='reference' && Object.hasOwn(colors,color)
                && catalog.known.has(key);
            groups.set(id,{part,color,key:exact?key:null,qty:0,have:0});
        }
        const row = groups.get(id);
        count++;
        row.qty++;
        if (!row.key) unknown++;
        else if (row.qty <= (pool.get(row.key)||0)) { row.have++; have++; }
        else missing.add(index);
    });
    for (const row of groups.values()) {
        if (!row.key) continue;
        if (row.have) entries.push({ok:true,parts:[row.part],color:row.color,qty:row.have});
        const qty = row.qty-row.have;
        if (qty) {
            requirements.push({key:row.key,qty});
            estimate += price(row.part,row.color)*qty;
        }
    }
    return {count,have,unknown,estimate,missing,entries,requirements,rows:[...groups.values()]};
}

// Compare whole lots, never suggest buying the same piece twice. The market
// quotes postage per order, so only item subtotals are comparable here.
export function compareLots(rows, requirements) {
    const need = new Map(requirements.map(r=>[r.key,r.qty]));
    const options = [];
    for (const row of rows) {
        if (row.mine || row.until_time || row.trust?.restricted || row.details.priceBasis!=='items') continue;
        const {source,details} = row;
        const lines = source.ref.kind==='lot' ? [{key:source.cover,qty:details.quantity}] :
            source.ref.kind==='bin' ? source.lines : [];
        const matched = new Map();
        for (const {key,qty} of lines) {
            if (need.has(key)) matched.set(key,Math.min(need.get(key),qty+(matched.get(key)||0)));
        }
        const count = [...matched.values()].reduce((a,b)=>a+b,0);
        if (count) options.push({row,count});
    }
    return options.sort((a,b)=>b.count-a.count || a.row.details.cents-b.row.details.cents);
}

export function vaultPalette(pool) {
    const available = new Set();
    for (const [key,qty] of pool) {
        if (qty>0 && key.startsWith('p:')) available.add(Number(key.split(':').at(-1)));
    }
    return Object.keys(colors).filter(name=>available.has(colors[name]));
}
