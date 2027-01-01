// Matches between loose bricks, a build's missing pieces and the public board.
// The board never says who posted, so a match counts posts and not sellers.
const id = item => item.part+'|'+item.shade;

let cached, at = 0;
export async function readBoard(get=fetch) {
    if (cached && Date.now()-at<60000) return cached;
    try {
        const res = await get('/api/studforge/market');
        const board = res.ok ? await res.json() : null;
        cached = board?.available ? board : {available:false,listings:[],bounties:[]};
    } catch { cached = {available:false,listings:[],bounties:[]}; }
    at = Date.now();
    return cached;
}

/** Open single-part listings that cover some of `needs` ([{part,shade,qty}]). No piece is counted twice. */
export function coverNeeds(listings,needs) {
    const left = new Map();
    for (const n of needs) left.set(id(n),(left.get(id(n))||0)+n.qty);
    let pieces=0, cents=0;
    const used=[];
    const rows = listings.filter(l=>l.status==='open' && l.source.kind==='lot' && l.source.item && left.has(id(l.source.item)))
        .sort((a,b)=>a.cents/(a.quantity||1)-b.cents/(b.quantity||1));
    for (const row of rows) {
        const key=id(row.source.item), take=Math.min(left.get(key),row.quantity||1);
        if (!take) continue;
        left.set(key,left.get(key)-take);
        pieces+=take; cents+=row.cents;
        used.push(row);
    }
    return {pieces,cents,listings:used};
}

/** Open part bounties that loose bricks ([{part,shade,qty}]) could fill today. */
export function fillBounties(bounties,loose) {
    const have = new Map(loose.map(n=>[id(n),n.qty]));
    let pieces=0, cents=0;
    const matches=[];
    for (const row of bounties.filter(b=>b.status==='open' && b.source.kind==='piece' && b.source.item).sort((a,b)=>b.cents-a.cents)) {
        const key=id(row.source.item), want=row.quantity||1;
        if ((have.get(key)||0)<want) continue;
        have.set(key,have.get(key)-want);
        pieces+=want; cents+=row.cents;
        matches.push(row);
    }
    return {pieces,cents,bounties:matches};
}

/** One honest line for how close somebody is. An estimate is always "about". */
export function gapLine(have,count,estimate=0) {
    if (!have) return 'Start with one set you own.';
    if (have>=count) return 'You have every piece.';
    const percent=Math.min(99,Math.max(1,Math.round(100*have/count)));
    if (percent<70) return 'You own '+percent+'%.';
    const cost = estimate>=1 ? ' for about $'+Math.round(estimate) : estimate>0 ? ' for under $1' : '';
    return 'You own '+percent+'%. Get the other '+(100-percent)+'%'+cost+'.';
}
