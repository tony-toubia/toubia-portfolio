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
export function transfer(stock, catalog, id, onlyKey) {
    const copy = stock.copies.find(c => c.id === id);
    assert(copy && !copy.sale, 'Take this set off the sale list before moving stock.');
    const { missing } = needs(catalog.manifest(copy.inventory), copy.have);
    // Use the same condition first. Keep new parts free where used ones suffice.
    const lots = copy.condition === 'new' ? stock.lots :
        [...stock.lots.filter(l => l.condition === 'used'), ...stock.lots.filter(l => l.condition === 'new')];
    for (const lot of lots) {
        const k = lot.key;
        if ((onlyKey && onlyKey !== k) || !missing[k]) continue;
        if (copy.condition === 'new' && lot.condition !== 'new') continue;
        const n = Math.min(missing[k], lot.qty - lot.sale);
        if (n) {
            copy.have[k] = (copy.have[k] || 0) + n;
            lot.qty -= n;
            missing[k] -= n;
        }
    }
    stock.lots = stock.lots.filter(l => l.qty > 0);
    if (!Object.keys(missing).some(k => missing[k])) copy.reviewed = true;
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
