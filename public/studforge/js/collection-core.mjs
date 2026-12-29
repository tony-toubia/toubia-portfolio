/** Physical stock is independent of the 3D scene. Each key belongs to Rebrickable.
 * p:part:color and f:figure are opaque. Neither 0 nor 9999 is a wildcard.
 * Copies contain assigned stock. A transfer always debits its source first.
 */
export const blank = () => ({ schema: 'studforge-collection/1', source: 'rebrickable', copies: [], lots: [] });
const assert = (ok, message) => { if (!ok) throw new Error(message); };
const sum = map => Object.values(map).reduce((a, b) => a + b, 0);
const isObject = o => !!o && typeof o === 'object' && !Array.isArray(o);
const count = n => Number.isSafeInteger(n) && n >= 0 && n <= 1000000;
const note = value => typeof value === 'string' && value.length <= 80 && !/[\x00-\x1f]/.test(value);
const checkFields = (obj, fields) => assert(isObject(obj) && Object.keys(obj).every(k => fields.includes(k)), 'Unexpected record fields.');
export const physicalSet = id => id === '4917-1-bird' ? '4917-1' : id;

export function inventoryCatalog(index, data) {
    assert(index.format === 1 && index.revision === data.revision, 'Catalog update in progress. Refresh before counting.');
    const known = new Set(index.keys);
    const details = new Map();
    for (const [id, [name, year, versions]] of Object.entries(index.sets)) {
        for (const v of versions) details.set(v.id, { ...v, number: id, name, year, versions });
    }
    function manifest(id) {
        const v = details.get(id);
        assert(v && Array.isArray(data.manifests[id]), 'This inventory version is unavailable. Your saved counts are unchanged.');
        if (!v.requirements) {
            const required = {};
            const flat = data.manifests[id];
            for (let i = 0; i < flat.length; i += 2) {
                const key = index.keys[flat[i]], qty = flat[i + 1];
                assert(key && !Object.hasOwn(required, key) && count(qty) && qty > 0, 'Invalid catalog line.');
                required[key] = qty;
            }
            assert(sum(required) === v.units, 'Catalog count mismatch.');
            v.requirements = required;
        }
        return v;
    }
    function item(key) {
        assert(known.has(key), 'Unrecognized part, color or figure.');
        const [kind, part, color] = key.split(':');
        const [shade, hex] = kind === 'f' ? ['Minifigure', null] : index.colors[color];
        return { key, part, color, name: index.names[kind + ':' + part], shade, hex };
    }
    return { index, known, details, data, manifest, item };
}

export function checkCollection(value, catalog) {
    checkFields(value, ['schema','source','copies','lots']);
    assert(value.schema === blank().schema && value.source === 'rebrickable', 'Choose a StudForge collection v1 backup.');
    assert(Array.isArray(value.copies) && value.copies.length <= 2500 && Array.isArray(value.lots) && value.lots.length <= 25000, 'Invalid or oversized collection.');
    const ids = new Set();
    function common(row, fields) {
        checkFields(row, ['id','bin','condition',...fields]);
        assert(typeof row.id === 'string' && /^[a-z0-9-]{8,48}$/i.test(row.id) && !ids.has(row.id), 'Invalid or repeated stock ID.');
        ids.add(row.id);
        assert(note(row.bin) && ['new','used'].includes(row.condition), 'Check location and condition.');
    }
    for (const copy of value.copies) {
        common(copy, ['number','inventory','fingerprint','have','sale','reviewed']);
        const v = catalog.manifest(copy.inventory);
        assert(v.number === copy.number && v.fingerprint === copy.fingerprint, 'This inventory has changed. Keep your backup and reconcile the version before importing.');
        assert(typeof copy.sale === 'boolean' && isObject(copy.have) &&
            (copy.reviewed === undefined || typeof copy.reviewed === 'boolean'), 'Invalid kit counts.');
        for (const [key, amount] of Object.entries(copy.have)) {
            assert(Object.hasOwn(v.requirements,key) && count(amount) && amount > 0 && amount <= v.requirements[key], 'Out-of-range kit count for ' + key);
        }
        assert(!copy.sale || (sum(copy.have) > 0 && (copy.reviewed || sum(copy.have) === v.units)),
            'Finish counting before marking a set for sale.');
    }
    for (const lot of value.lots) {
        common(lot, ['key','qty','sale']);
        assert(catalog.known.has(lot.key), 'Unrecognized item ' + String(lot.key).slice(0,60));
        assert(count(lot.qty) && lot.qty > 0 && count(lot.sale) && lot.sale <= lot.qty, 'Sale quantity cannot exceed stock.');
    }
    assert(new TextEncoder().encode(JSON.stringify(value)).length <= 3500000, 'This collection exceeds the 3.5 MB backup limit.');
    return value;
}

export function addCopy(stock, version, full = false, bin = '', condition = 'used') {
    const copy = { id: crypto.randomUUID(), number: version.number, inventory: version.id, fingerprint: version.fingerprint,
        bin, condition, sale: false, reviewed:full, have: full ? { ...version.requirements } : {} };
    stock.copies.push(copy);
    return copy;
}

// Record a known partial copy in one edit. Until the user confirms, the
// missing list is a scratchpad and no presumed pieces count as owned.
export function addPartial(stock, version, missing, bin = '', condition = 'used') {
    assert(isObject(missing) && Object.keys(missing).length > 0, 'Choose at least one missing item.');
    const have = { ...version.requirements };
    for (const [key,qty] of Object.entries(missing)) {
        assert(Object.hasOwn(have,key) && count(qty) && qty > 0 && qty <= have[key], 'Invalid missing quantity.');
        if (have[key] === qty) delete have[key];
        else have[key] -= qty;
    }
    assert(Object.keys(have).length, 'This would record an empty set. Start counting instead.');
    const copy = addCopy(stock,version,false,bin,condition);
    copy.have = have;
    copy.reviewed = true;
    return copy;
}

export function compareVersions(left, right) {
    assert(left.number === right.number, 'Compare inventories of the same set.');
    const keys = new Set([...Object.keys(left.requirements),...Object.keys(right.requirements)]);
    return [...keys].sort().flatMap(key => {
        const a = left.requirements[key] || 0, b = right.requirements[key] || 0;
        return a === b ? [] : [{key, a, b}];
    });
}

const lotKey = l => JSON.stringify([l.key,l.condition,l.bin]);
export function addLots(stock, rows) {
    const index = new Map(stock.lots.map(l => [lotKey(l),l]));
    for (const row of rows) addLot(stock, row, index);
}
export function addLot(stock, { key, qty, sale = 0, condition = 'used', bin = '' }, index) {
    assert(count(qty) && qty > 0 && count(sale) && sale <= qty, 'Enter valid whole counts.');
    const id = lotKey({key,condition,bin});
    const old = index ? index.get(id) : stock.lots.find(l => l.key === key && l.condition === condition && l.bin === bin);
    if (old) {
        assert(count(old.qty + qty), 'Too many items in one lot.');
        old.qty += qty;
        old.sale += sale;
    } else {
        const lot = { id: crypto.randomUUID(), key, qty, sale, condition, bin };
        stock.lots.push(lot);
        index?.set(id,lot);
    }
}

export function moveBin(stock, id, qty, bin) {
    const from = stock.lots.find(l => l.id === id);
    assert(from && count(qty) && qty > 0 && qty <= from.qty - from.sale, 'Only unflagged pieces can move.');
    assert(note(bin) && bin.trim() !== from.bin.trim(), 'Choose another location.');
    addLot(stock, {key:from.key,qty,condition:from.condition,bin:bin.trim()});
    from.qty -= qty;
    if (!from.qty) stock.lots.splice(stock.lots.indexOf(from),1);
}

export function returnToBin(stock, id, key, qty, bin) {
    const copy = stock.copies.find(c => c.id === id);
    assert(copy && !copy.sale, 'Take this set off the sale list before moving pieces.');
    assert(note(bin) && count(qty) && qty > 0 && qty <= (copy.have[key] || 0), 'Check the quantity and bin.');
    addLot(stock,{key,qty,condition:copy.condition,bin:bin.trim()});
    copy.have[key] -= qty;
    if (!copy.have[key]) delete copy.have[key];
    // An intentional move changes a known shortage, never finishes a count.
}

export function loosePool(stock) {
    const pool = new Map();
    for (const { key, qty, sale } of stock.lots) pool.set(key, (pool.get(key) || 0) + qty - sale);
    return pool;
}

export function needs(version, have = {}, pool = new Map()) {
    const missing = {}, covered = {}, stillNeed = {};
    for (const [key, qty] of Object.entries(version.requirements)) {
        const gap = qty - (have[key] || 0);
        if (!gap) continue;
        missing[key] = gap;
        const stored = Math.min(gap, pool.get(key) || 0);
        if (stored) covered[key] = stored;
        if (gap > stored) stillNeed[key] = gap - stored;
    }
    return { missing, covered, stillNeed, uncounted: sum(missing), available: sum(covered), short: sum(stillNeed) };
}

// All commands operate on a private draft. Throwing discards the entire edit.
export function countItem(stock, catalog, id, key, qty) {
    const copy = stock.copies.find(c => c.id === id);
    assert(copy && !copy.sale, 'Take this set off the sale list before counting.');
    const v = catalog.manifest(copy.inventory);
    assert(Object.hasOwn(v.requirements,key) && count(qty) && qty <= v.requirements[key], 'Invalid item count.');
    if (!qty) delete copy.have[key];
    else copy.have[key] = qty;
    copy.reviewed = sum(copy.have) === v.units;
}
export function reviewCount(stock, id, reviewed) {
    const copy = stock.copies.find(c => c.id === id);
    assert(copy && !copy.sale && typeof reviewed === 'boolean', 'Take this set off the sale list before changing its count.');
    copy.reviewed = reviewed;
}
export function shortageCSV(stock, catalog, copy, subtractLoose) {
    assert(copy.reviewed, 'Finish the count before exporting missing pieces.');
    const gap = copyNeeds(stock,catalog,copy);
    const rows = Object.entries(subtractLoose ? gap.stillNeed : gap.missing);
    return ['Part,Color,Quantity', ...rows.map(([k,q]) => {
        const x = catalog.item(k);
        return [x.part, x.color || '', q].join(',');
    })].join('\r\n');
}
// Plan the whole selection against a single pool. New-only requests have
// priority. Used copies take used stock first. Preserve insertion order for
// ties and report exactly which bins to pick from without modifying stock.
function allocate(stock, catalog, copies, onlyKey) {
    const pool = new Map(), items = new Map(), picks = [];
    // Push in reverse order so popping a depleted lot is constant time.
    for (let i = stock.lots.length - 1; i >= 0; i--) {
        const lot = stock.lots[i];
        if (lot.sale === lot.qty || (onlyKey && onlyKey !== lot.key)) continue;
        if (!pool.has(lot.key)) pool.set(lot.key,{new:[], used:[]});
        pool.get(lot.key)[lot.condition].push({lot, free:lot.qty-lot.sale});
    }
    let missing = 0, available = 0;
    const ordered = [...copies.filter(c=>c.condition==='new'), ...copies.filter(c=>c.condition==='used')];
    for (const copy of ordered) {
        assert(!copy.sale,'Take this set off the sale list before moving stock.');
        const required = catalog.manifest(copy.inventory).requirements;
        for (const [key,q] of Object.entries(required)) {
            if (onlyKey && key !== onlyKey) continue;
            let need = q - (copy.have[key] || 0);
            if (!need) continue;
            if (!items.has(key)) items.set(key,{key,missing:0,available:0,newOnly:0,either:0});
            const line = items.get(key);
            line.missing += need;
            missing += need;
            const bins = pool.get(key);
            if (bins) for (const condition of copy.condition === 'new' ? ['new'] : ['used','new']) {
                const sources = bins[condition];
                while (need && sources.length) {
                    const source = sources.at(-1);
                    const qty = Math.min(need,source.free);
                    picks.push({key, qty, lotId:source.lot.id, copyId:copy.id, bin:source.lot.bin, condition});
                    need -= qty;
                    available += qty;
                    line.available += qty;
                    source.free -= qty;
                    if (!source.free) sources.pop();
                }
            }
            line[copy.condition === 'new' ? 'newOnly' : 'either'] += need;
        }
    }
    return {missing,available,short:missing-available,items:[...items.values()],picks};
}

export function shoppingList(stock,catalog,ids) {
    const wanted = new Set(ids);
    const copies = stock.copies.filter(c=>wanted.has(c.id));
    assert(copies.length === wanted.size && copies.every(c=>c.reviewed && !c.sale),
        'Select only finished counts that are off the sale list.');
    return allocate(stock,catalog,copies);
}

export function shoppingCSV(plan) {
    const rows = ['Part,Color,Quantity,MinimumCondition'];
    for (const {key,newOnly,either} of plan.items) {
        const [,part,color=''] = key.split(':');
        if (newOnly) rows.push([part,color,newOnly,'new'].join(','));
        if (either) rows.push([part,color,either,'any'].join(','));
    }
    return rows.join('\r\n');
}

function applyPicks(stock,catalog,picks) {
    const lots = new Map(stock.lots.map(l=>[l.id,l]));
    const copies = new Map(stock.copies.map(c=>[c.id,c]));
    const touched = new Set();
    for (const {lotId,copyId,key,qty} of picks) {
        const lot = lots.get(lotId), copy = copies.get(copyId);
        lot.qty -= qty;
        copy.have[key] = (copy.have[key] || 0) + qty;
        touched.add(copy);
    }
    for (const copy of touched) {
        if (sum(copy.have) === catalog.manifest(copy.inventory).units) copy.reviewed = true;
    }
    stock.lots = stock.lots.filter(l => l.qty > 0);
}

export function fillSelected(stock,catalog,ids,available=stock) {
    applyPicks(stock,catalog,shoppingList(available,catalog,ids).picks);
}

export function transfer(stock, catalog, id, onlyKey, available=stock) {
    const copy = stock.copies.find(c => c.id === id);
    assert(copy,'Copy not found.');
    applyPicks(stock,catalog,allocate(available,catalog,[copy],onlyKey).picks);
}

export function release(stock, id) {
    const copy = stock.copies.find(c => c.id === id);
    assert(copy && !copy.sale, 'Take this set off the sale list before parting it out.');
    addLots(stock, Object.entries(copy.have).map(([key,qty]) => ({key,qty,bin:copy.bin,condition:copy.condition})));
    stock.copies = stock.copies.filter(c => c.id !== id);
}

export function copyNeeds(stock, catalog, copy) {
    const source = copy.condition === 'new' ? {lots: stock.lots.filter(l => l.condition === 'new')} : stock;
    return needs(catalog.manifest(copy.inventory), copy.have, loosePool(source));
}

// Each recommendation is a separate what-if. Never count a brick committed
// to a set or for sale. Score all eligible versions and keep the closest one.
export function discover(stock, catalog) {
    const pool = loosePool(stock);
    const usable = catalog.index.keys.map(key => pool.get(key) || 0);
    const choices = [];
    for (const [, , versions] of Object.values(catalog.index.sets)) {
        let best;
        for (const v of versions) {
            const flat = catalog.data.manifests[v.id];
            let have = 0;
            for (let i = 0; i < flat.length; i += 2) have += Math.min(usable[flat[i]], flat[i + 1]);
            if (have && (!best || have / v.units > best.score)) best = { v: catalog.details.get(v.id), have, score: have / v.units };
        }
        if (best) choices.push(best);
    }
    return choices.sort((a,b) => b.score - a.score || b.have - a.have);
}

const header = 'Part,Color,Quantity,Condition,Sale,Location';
export function exportCSV(rows) {
    return [header, ...rows.map(({key, qty, condition = 'used', sale = 0, bin = ''}) => {
        const [,part,color = ''] = key.split(':');
        // Quoting alone doesn't stop formula execution in spreadsheet apps.
        const safe = /^[\s]*[=+@'-]/.test(bin) ? "'" + bin : bin;
        return [part,color,qty,condition,sale,'"' + safe.replaceAll('"','""') + '"'].join(',');
    })].join('\r\n');
}

// Strict subset of CSV. No partial success, guessed colors or silent row drops.
function csvRow(line) {
    const cells = [];
    const token = /(?:"((?:[^"]|"")*)"|([^",]*)),/y;
    const input = line + ',';
    while (token.lastIndex < input.length) {
        const match = token.exec(input);
        assert(match, 'Malformed CSV quotes.');
        cells.push((match[1] ?? match[2]).replaceAll('""','"'));
    }
    return cells;
}

export function importCSV(text, catalog) {
    const lines = text.replace(/^\uFEFF/, '').trimEnd().split(/\r?\n/);
    const columns = csvRow(lines.shift()).map(c => c.trim().toLowerCase());
    const shape = columns.join(',');
    const own = shape === header.toLowerCase();
    assert(own || ['part,color,quantity','part_num,color_id,quantity'].includes(shape),
        'Use Rebrickable Part,Color,Quantity columns or a StudForge loose CSV. LDraw and BrickLink IDs cannot be assumed to match.');
    assert(lines.length > 0 && lines.length <= 25000, 'Choose a CSV with 1–25,000 rows.');
    return lines.map((line,i) => {
        const cells = csvRow(line);
        const [part,color,q,condition = 'used',sale = '0',location = ''] = cells;
        const bin = location.replace(/^'(?=\s*[=+@'-])/,'');
        const key = !color && part.startsWith('fig-') ? 'f:' + part : 'p:' + part + ':' + color;
        assert(cells.length === columns.length && catalog.known.has(key) && /^\d+$/.test(q) && +q > 0 && count(+q)
            && /^\d+$/.test(sale) && count(+sale) && +sale <= +q && note(bin)
            && ['new','used'].includes(condition),
            'Row ' + (i + 2) + ' has an invalid catalog ID, color, quantity or condition. Nothing imported.');
        return {key, qty:+q, condition, sale:+sale, bin};
    });
}
