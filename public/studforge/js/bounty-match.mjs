// Only match confirmed catalog identifiers. The returned plan is private and
// ephemeral. No bin names or stock IDs are part of the published request.
import { requested, countOwned } from './market-core.mjs?v=2';

export function demand(source, details) {
    switch (source.ref.kind) {
        case 'piece': return [{key:source.cover,condition:details.condition,qty:details.quantity}];
        case 'gaps': return details.amounts ? requested(source,details.amounts) : source.lines;
        case 'copy': return source.lines.map(({key,qty})=>({key,qty,condition:source.condition==='new'?'new':'any'}));
        case 'kit': return [];
        default: throw Error('Unknown request type');
    }
}

export function matchStock(stock, source, details) {
    const kit=source.ref.kind==='kit', rows=demand(source,details);
    const picks=[], remaining=[];
    if (kit) {
        const copy=stock.copies.find(c=>!c.sale && c.inventory===source.inventory && c.fingerprint===source.fingerprint &&
            (details.condition==='any'||details.condition===c.condition) && countOwned(c)===source.units);
        if (copy) picks.push({bin:copy.bin,condition:copy.condition,qty:1,copyId:copy.id});
    } else {
        const lots=new Map();
        for (const lot of stock.lots) {
            if (lot.qty<=lot.sale) continue;
            if (!lots.has(lot.key)) lots.set(lot.key,{used:[],new:[]});
            lots.get(lot.key)[lot.condition].push({lot,free:lot.qty-lot.sale});
        }
        // One pool per plan. Allocate new-only lines before flexible lines
        // and consume used lots first where either condition is acceptable.
        for (const condition of ['new','any']) for (const row of rows) {
            if (row.condition!==condition) continue;
            let left=row.qty;
            const bins=lots.get(row.key);
            if (bins) for (const grade of condition==='new'?['new']:['used','new']) {
                for (const entry of bins[grade]) {
                    if (!left) break;
                    const qty=Math.min(entry.free,left);
                    if (!qty) continue;
                    const {key,bin,id}=entry.lot;
                    picks.push({key,bin,condition:grade,qty,lotId:id});
                    left-=qty;
                    entry.free-=qty;
                }
            }
            if (left) remaining.push({...row,qty:left});
        }
    }
    const total=kit ? 1 : rows.reduce((n,row)=>n+row.qty,0);
    const found=picks.reduce((n,row)=>n+row.qty,0);
    const minimum=Math.ceil(total*(details.minimum || 100)/100);
    return {total,found,minimum,meets:total>0 && found>=minimum,picks,remaining};
}
