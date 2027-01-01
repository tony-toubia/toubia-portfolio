import { needs, shoppingList } from './collection-core.mjs?v=2';

const check = (ok, message) => { if (!ok) throw new Error(message); };
const sum = rows => rows.reduce((n, r) => n + r.qty, 0);
const gone = 'The inventory source changed or was removed. Start again from your collection.';
export const selling = kind => ['copy','lot','bin'].includes(kind);
export const countOwned = c => Object.values(c.have).reduce((n, q) => n + q, 0);
export const listable = (copy, v) => {
    const n = countOwned(copy);
    return n > 0 && (copy.reviewed || n === v.units);
};

// Only stable references and catalog facts enter a snapshot. Never copy a
// private location, unrelated stock, or an inferred ID from the 3D viewer.
export function snapshot(stock, catalog, ref) {
    const { kind, id, ids, key } = ref;
    const kit = v => ({cover:v.number, title:v.name, inventory:v.id, version:v.version, fingerprint:v.fingerprint, units:v.units});
    const piece = k => ({cover:k, title:catalog.item(k).name});
    if (kind === 'kit') return {ref:{kind,id}, ...kit(catalog.manifest(id))};
    if (kind === 'piece') return {ref:{kind,key}, ...piece(key)};
    if (kind === 'copy') {
        const c = stock.copies.find(x => x.id === id);
        check(c, gone);
        const v = catalog.manifest(c.inventory);
        check(listable(c,v), 'Finish counting a nonempty copy before listing it.');
        const {missing} = needs(v,c.have,new Map());
        const lines = Object.entries(missing).map(([key,qty]) => ({key,qty}));
        const figures = Object.entries(v.requirements).filter(([k]) => k.startsWith('f:'));
        return {ref:{kind,id}, ...kit(v), condition:c.condition, owned:countOwned(c), lines,
            figures:figures.reduce((n,[,q]) => n+q,0), included:figures.reduce((n,[k]) => n+(c.have[k] || 0),0)};
    }
    if (kind === 'lot' || kind === 'bin') {
        const l = stock.lots.find(x => x.id === id);
        check(l, gone);
        if (kind === 'lot') return {ref:{kind,id}, ...piece(l.key), condition:l.condition, units:l.qty};
        check(l.bin.trim(), 'Choose a named bin.');
        const lots = stock.lots.filter(x => x.bin === l.bin);
        const lines = lots.map(({key,condition,qty}) => ({key,condition,qty}));
        return {ref:{kind,id}, title:'Mixed parts lot', cover:l.key, lines, units:sum(lines)};
    }
    // A design request is a buyer-reviewed list, not a physical set. Resolve
    // catalog keys again on the server. Never accept a title, price or photo
    // from the scene, or manufacture a set copy to hold these requirements.
    if (kind === 'gaps' && Array.isArray(ref.parts)) {
        check(!ids && ref.parts.length > 0 && ref.parts.length <= 1000,'Select 1–1,000 part types.');
        const seen = new Set();
        const parts = ref.parts.map(({key,qty}) => {
            check(typeof key==='string' && key.startsWith('p:') && catalog.known.has(key) && !seen.has(key),
                'Review each part and color.');
            check(Number.isSafeInteger(qty) && qty>0 && qty<=1000000,'Check requested quantities.');
            seen.add(key);
            return {key,qty};
        });
        const units = sum(parts);
        check(units<=1000000,'Split this request into smaller groups.');
        return {ref:{kind,parts}, title:'Parts for a custom build', cover:parts[0].key,
            lines:parts.map(p=>({...p,condition:'any',short:p.qty})),units,short:units};
    }
    check(kind === 'gaps' && ids?.length && new Set(ids).size === ids.length, 'Choose copies with confirmed shortages.');
    // Compare two projections. A potential pick is not an assignment.
    const full = shoppingList({...stock, lots:[]}, catalog, ids);
    const plan = shoppingList(stock, catalog, ids);
    const lines = full.items.flatMap(({key,newOnly,either},i) => [
        {key,condition:'new',qty:newOnly,short:plan.items[i].newOnly},
        {key,condition:'any',qty:either,short:plan.items[i].either},
    ]).filter(l => l.qty);
    const chosen = new Set(ids);
    const sets = stock.copies.filter(c => chosen.has(c.id)).map(c => {
        const v = catalog.manifest(c.inventory);
        check(countOwned(c) < v.units, gone);
        return {...kit(v),id:c.id};
    });
    check(lines.length, gone);
    return {ref:{kind,ids:[...ids]}, title:sets.length === 1 ? sets[0].title : 'Parts for ' + sets.length + ' sets',
        cover:sets[0].cover, sets, lines, units:full.missing, short:plan.short};
}

export function isCurrent(stock, catalog, source) {
    try { return JSON.stringify(snapshot(stock,catalog,source.ref)) === JSON.stringify(source); }
    catch { return false; }
}

export function requested(source, amounts) {
    check(Array.isArray(amounts) && amounts.length === source.lines.length, 'Check requested items.');
    const rows = source.lines.map(({key,condition,qty}, i) => {
        const n = amounts[i];
        check(Number.isSafeInteger(n) && n >= 0 && n <= qty, 'Check each requested quantity against your missing items.');
        return {key,condition,qty:n};
    }).filter(l => l.qty);
    check(rows.length, 'Select at least one missing item and quantity.');
    return rows;
}

export const options = {
    delivery:{either:'Pickup or shipping',pickup:'Local pickup',ship:'US shipping'},
    condition:{any:'New or used',new:'New only'},
    substitutes:{exact:'Exact match only',ask:'Ask before substituting'},
    box:{unknown:'Unspecified',yes:'Included',no:'Missing'},
    manual:{unknown:'Unspecified',yes:'Included',partial:'Some included',no:'Missing'},
    stickers:{unknown:'Unspecified',applied:'Applied',sheet:'Unused sheet',partial:'Partial',no:'Missing',na:'Not applicable'},
};

export function terms(source, input, amounts, today) {
    const kind = source.ref.kind;
    const data = {};
    function choice(name) {
        check(typeof input[name] === 'string' && Object.hasOwn(options[name],input[name]), 'Choose a valid option.');
        data[name] = input[name];
    }
    function number(name, max) {
        const n = Number(input[name]);
        check(Number.isSafeInteger(n) && n >= 1 && n <= max, 'Enter a whole number from 1 to ' + max + '.');
        data[name] = n;
    }
    function text(name, limit) {
        const value = (input[name] || '').trim();
        check(value.length <= limit, 'Shorten the ' + name + '.');
        data[name] = value;
    }
    check(/^\d{1,7}(?:\.\d{1,2})?$/.test(input.price) && Number(input.price)>0, 'Enter a positive USD amount with up to two decimal places.');
    data.cents = Math.round(Number(input.price)*100);
    check(input.delivery==='ship' && !input.area && input.priceBasis==='items',
        'Review the item price for US shipping. Shipping is quoted separately.');
    data.delivery='ship';
    data.priceBasis='items';
    text('notes',500);
    check(!/(?:\b(?:venmo|zelle|paypal|cash\s*app|meet[\s-]?up|local pickup|cash only)\b|https?:\/\/|[^\s@]+@[^\s@]+\.[^\s@]+|(?:\d[\s.()-]*){10})/i.test(data.notes),
        'Keep contact, pickup and payment details out of marketplace notes.');
    // Absent means members only, which is how every earlier post was published.
    if (input.audience==='public') data.audience='public';
    if (kind === 'copy') ['box','manual','stickers'].forEach(choice);
    if (kind === 'lot' || kind === 'piece') number('quantity',kind==='lot' ? source.units : 1000000);
    if (!selling(kind)) {
        if (kind === 'gaps') {
            requested(source,amounts);
            data.amounts = amounts.slice();
        } else choice('condition');
        if (kind !== 'kit') {
            choice('substitutes');
            number('minimum',100);
        }
        const date = input.deadline || '';
        check(!date || (/^\d{4}-\d\d-\d\d$/.test(date) && date >= today && Number.isFinite(Date.parse(date)) &&
            new Date(date).toISOString().slice(0,10) === date), 'Choose today or a future deadline.');
        data.deadline = date;
    }
    return data;
}
