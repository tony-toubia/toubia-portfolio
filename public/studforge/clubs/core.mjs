import { blank, addLots, checkCollection, loosePool, discover, importCSV, exportCSV } from '../js/collection-core.mjs?v=3';
import { matchStock } from '../js/bounty-match.mjs?v=3';

export const binKey = 'studforge.clubs.bin.v1';
const check = (ok, message) => { if (!ok) throw Error(message); };
const sum = values => Array.from(values).reduce((a,b)=>a+b,0);

// Only loose, unlisted stock. Never carry names, locations, reservations or
// personal inventory IDs from another workspace into the classroom.
export function clubStock(catalog, rows, existing=blank()) {
  const stock = structuredClone(existing);
  const lots = rows.filter(r=>r.qty>r.sale).map(({key,qty,sale,condition})=>
    ({key,qty:qty-sale,condition,bin:'',sale:0}));
  check(lots.length,'No available loose pieces in this file.');
  addLots(stock,lots);
  return checkCollection(stock,catalog);
}

export function example(catalog) {
  const lots = [];
  for (const number of ['1837-1','1859-1','5616-1']) {
    const v = catalog.index.sets[number]?.[2][0];
    if(v) for(const [key,qty] of Object.entries(catalog.manifest(v.id).requirements))
      lots.push({key,qty,condition:'used',sale:0});
  }
  for (const [color,qty] of [[4,8],[14,6],[1,5],[2,3]])
    lots.push({key:'p:3001:'+color,qty,condition:'used',sale:0});
  return clubStock(catalog,lots);
}

// A single physical set may have several manifests. Stamp each part once
// per set, even if it recurs in multiple colors AND inventory revisions.
export function frequency(catalog) {
  const {index,data}=catalog;
  const ids=new Map();
  const design=index.keys.map(k=>{
    const id=k.split(':',2).join(':');
    if(!ids.has(id))ids.set(id,ids.size);
    return ids.get(id);
  });
  const exact=new Uint32Array(design.length), shapes=new Uint32Array(ids.size);
  const seen=new Uint32Array(exact.length), seenShape=new Uint32Array(shapes.length);
  let count=0;
  for (const [,,versions] of Object.values(index.sets)) {
    count++;
    for (const {id} of versions) {
      const pairs=data.manifests[id];
      for(let i=0;i<pairs.length;i+=2){
        const k=pairs[i], d=design[k];
        if(seen[k]!==count){exact[k]++;seen[k]=count;}
        if(seenShape[d]!==count){shapes[d]++;seenShape[d]=count;}
      }
    }
  }
  const pos=new Map(index.keys.map((k,i)=>[k,i]));
  return {count,sets(key,anyColor=false){
    const i=pos.get(key);
    return anyColor?shapes[design[i]]:exact[i];
  }};
}

export function explore(stock,catalog,stats,anyColor=false) {
  const colors=new Map(), parts=new Map(), pool=loosePool(stock);
  for(const [key,qty] of pool) {
    if(!qty)continue;
    const {shade,hex,part}=catalog.item(key);
    const id=anyColor?key.split(':')[0]+':'+part:key;
    if(!parts.has(id))parts.set(id,{key,qty:0,sets:stats.sets(key,anyColor)});
    parts.get(id).qty+=qty;
    if(!colors.has(shade))colors.set(shade,{shade,hex,qty:0});
    colors.get(shade).qty+=qty;
  }
  return {total:sum(pool.values()),parts:[...parts.values()].sort((a,b)=>(a.sets||Infinity)-(b.sets||Infinity)||a.key.localeCompare(b.key)),
    colors:[...colors.values()].sort((a,b)=>b.qty-a.qty||a.shade.localeCompare(b.shade))};
}

export function examplesFor(catalog,key,anyColor=false) {
  const wanted=new Set();
  const prefix=key.split(':',2).join(':')+':';
  catalog.index.keys.forEach((k,i)=>{if(k===key || (anyColor && k.startsWith(prefix)))wanted.add(i);});
  const result=[];
  for(const [number,[name,year,versions]] of Object.entries(catalog.index.sets)){
    if(versions.some(v=>catalog.data.manifests[v.id].some((n,i)=>!(i%2)&&wanted.has(n))))
      result.push({number,name,year});
    if(result.length===5)break;
  }
  return result;
}

export function plan(stock,catalog,selected=[]) {
  const free=structuredClone(stock);
  const goals=selected.map(id=>catalog.manifest(id));
  for(const {requirements} of goals){
    const need=new Map(Object.entries(requirements));
    for(const lot of free.lots){
      const used=Math.min(lot.qty-lot.sale,need.get(lot.key)||0);
      if(used){lot.qty-=used;need.set(lot.key,need.get(lot.key)-used);}
    }
    check(!sum(need.values()),'That combination needs more pieces. Check the current bin.');
  }
  free.lots=free.lots.filter(row=>row.qty>row.sale);
  const choices=discover(free,catalog).filter(x=>x.v.units>=6);
  return {free,goals,choices,ready:choices.filter(x=>x.have===x.v.units),left:sum(loosePool(free).values())};
}

export function pickList(catalog,free,id) {
  const pool=loosePool(free);
  return Object.entries(catalog.manifest(id).requirements).map(([key,qty])=>
    ({key,qty,missing:Math.max(0,qty-(pool.get(key)||0))})).sort((a,b)=>b.missing-a.missing);
}

// A deliberate, non-tradable handoff between devices. No offer or stock
// mutation. Treat secondhand donations as used regardless of their CSV grade.
export const listHeader='StudForge club surplus v1';
export function surplusFile(free,selected) {
  const pool=loosePool(free), rows=[];
  for (const [key,qty] of selected) {
    check(key.startsWith('p:')&&Number.isSafeInteger(qty)&&qty>0&&qty<=(pool.get(key)||0),'Choose available loose parts only.');
    rows.push({key,qty});
  }
  check(rows.length,'Choose at least one spare part.');
  return listHeader+'\n'+exportCSV(rows);
}

export function readSurplus(text,catalog) {
  check(text.length<=3500000 && text.split(/\r?\n/,1)[0]===listHeader,'Choose a club surplus file from the leader guide.');
  const rows=importCSV(text.slice(text.indexOf('\n')+1),catalog);
  check(rows.every(r=>!r.bin && !r.sale && r.condition==='used' && r.key.startsWith('p:')), 'Only approved, used loose parts can be compared.');
  return clubStock(catalog,rows);
}

export function clubMatches(rows,surplus,now=Date.now()) {
  return rows.filter(r=>!r.mine && !r.pending && !r.held && r.expires*1000>now &&
    r.details.delivery==='ship' && r.details.priceBasis==='items' && ['piece','gaps'].includes(r.source.ref.kind))
    .map(row=>({row,plan:matchStock(surplus,row.source,row.details)}))
    .filter(x=>x.plan.meets);
}

export // Greedy suggestion, not a maximum packing claim. Limit the number of
// simultaneous teams and use each distinct set at most once.
function suggest(team,catalog,maxTeams=4){
  const pool=loosePool(team.free);
  const result=[];
  const chosen=new Set(team.goals.map(v=>v.number));
  for (const {v} of team.ready) {
    if(result.length+team.goals.length>=maxTeams)break;
    if(chosen.has(v.number))continue;
    const needs=Object.entries(catalog.manifest(v.id).requirements);
    if(!needs.every(([key,n])=>(pool.get(key)||0)>=n))continue;
    for(const [key,n] of needs)pool.set(key,pool.get(key)-n);
    chosen.add(v.number);
    result.push(v);
  }
  return result;
}
