import assert from 'node:assert/strict';
import { test } from 'node:test';
import { gunzipSync } from 'node:zlib';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { addCopy, addLot, addLots, addPartial, blank, checkCollection, compareVersions, copyNeeds, countItem, discover,
    fillSelected, moveBin, returnToBin, shoppingCSV, shoppingList,
    exportCSV, importCSV, inventoryCatalog, loosePool, physicalSet, release, reviewCount, shortageCSV, transfer } from '../../public/studforge/js/collection-core.mjs';
import { accounts, openCollection } from '../../public/studforge/js/collection-store.mjs';
import { isCurrent, requested, snapshot, terms } from '../../public/studforge/js/market-core.mjs';
import { imageLookup, inventoryColors } from '../../public/studforge/js/collection-images.mjs';

const file = name => readFileSync(new URL('../../public/studforge/data/' + name,import.meta.url));
const load = name => JSON.parse(gunzipSync(file('collection/' + name + '.json.gz')));
const index = load('catalog'), data = load('manifests'), cat = inventoryCatalog(index,data);
const mini = cat.manifest('22');
const [key,required] = Object.entries(mini.requirements).find(([,qty]) => qty >= 2);
const hash = entries => createHash('sha256').update(JSON.stringify(entries)).digest('hex').slice(0,24);

test('listing snapshots preserve a specific copy, its actual shortage and whole figures, never a bin or other stock', () => {
    const s=blank(), v=cat.manifest(index.sets['21319-1'][2][0].id);
    const figure='f:fig-006447';
    const c=addPartial(s,v,{[figure]:1},'Private bedroom');
    const full=addCopy(s,v,true);
    addLot(s,{key:figure,qty:3,bin:'Private drawer'});
    const before=structuredClone(s);
    const row=snapshot(s,cat,{kind:'copy',id:c.id});
    assert.equal(row.owned,1048);
    assert.equal(row.figures,7);
    assert.equal(row.included,6);
    assert.deepEqual(row.lines,[{key:figure,qty:1}]);
    assert.equal(row.fingerprint,v.fingerprint);
    assert.deepEqual(snapshot(s,cat,{kind:'copy',id:full.id}).lines,[]);
    assert.doesNotMatch(JSON.stringify(row),/Private|sale|bin/);
    assert.deepEqual(s,before);
    c.bin='Elsewhere';
    assert(isCurrent(s,cat,row));
    c.reviewed=false;
    assert(!isCurrent(s,cat,row));
    assert.throws(()=>snapshot(s,cat,row.ref),/Finish counting/);
    assert.throws(()=>snapshot(s,cat,{kind:'copy',id:addCopy(s,v).id}),/Finish counting/);
});

test('bounty drafts offer all missing or remaining after a single allocation, keeping new-only requests separate', () => {
    const s=blank();
    const a=addPartial(s,mini,{[key]:2},'Private A','used');
    const b=addPartial(s,mini,{[key]:2},'Private B','new');
    addLot(s,{key,qty:2,condition:'new',sale:1});
    addLot(s,{key,qty:2,condition:'used'});
    const before=structuredClone(s);
    const ref={kind:'gaps',ids:[a.id,b.id]};
    const row=snapshot(s,cat,ref);
    assert.equal(row.units,4);
    assert.equal(row.short,1);
    assert.deepEqual(row.lines,[{key,qty:2,condition:'new',short:1},{key,qty:2,condition:'any',short:0}]);
    assert.deepEqual(requested(row,[1,0]),[{key,condition:'new',qty:1}]);
    assert.deepEqual(requested(row,[0,2]),[{key,condition:'any',qty:2}]);
    for (const invalid of [[],[0,0],[1],[3,1],[1,-1],[1,1.5],[1,NaN]]) assert.throws(()=>requested(row,invalid));
    assert.doesNotMatch(JSON.stringify(row),/Private/);
    assert.deepEqual(s,before);
    s.lots[0].sale=0;
    assert(!isCurrent(s,cat,row));
    assert.equal(snapshot(s,cat,ref).short,0);
    b.sale=true;
    assert.throws(()=>snapshot(s,cat,ref),/finished counts/);
    b.sale=false;
    b.reviewed=false;
    assert.throws(()=>snapshot(s,cat,ref),/finished counts/);
    assert.throws(()=>snapshot(s,cat,{kind:'gaps',ids:[a.id,a.id]}));
});

test('mixed bin and loose lot drafts keep exact colors and quantities, and flag stale inventory', () => {
    const s=blank();
    addLot(s,{key:'p:3001:0',qty:9,bin:'Private shelf',sale:2});
    addLot(s,{key:'p:3001:4',qty:5,bin:'Private shelf',condition:'new'});
    addLot(s,{key:'p:3001:4',qty:1,bin:'Other'});
    const id=s.lots[0].id;
    const lot=snapshot(s,cat,{kind:'lot',id});
    const bin=snapshot(s,cat,{kind:'bin',id});
    assert.equal(lot.cover,'p:3001:0');
    assert.equal(bin.units,14);
    assert.deepEqual(bin.lines,[{key:'p:3001:0',condition:'used',qty:9},{key:'p:3001:4',condition:'new',qty:5}]);
    assert.doesNotMatch(JSON.stringify([lot,bin]),/Private shelf|Other/);
    const input={delivery:'ship',priceBasis:'items',price:'0.29',quantity:'2'};
    assert.equal(terms(lot,input).cents,29);
    assert.throws(()=>terms(lot,{...input,quantity:'10'}));
    s.lots[1].qty=1;
    assert(!isCurrent(s,cat,bin));
    assert(isCurrent(s,cat,lot));
    s.lots.shift();
    assert(!isCurrent(s,cat,lot));
});

test('whole kit and exact piece bounties need no owned copy and validate proposed terms', () => {
    const s=blank(), [v1,v2]=index.sets['21318-1'][2];
    assert.notEqual(snapshot(s,cat,{kind:'kit',id:v1.id}).fingerprint,snapshot(s,cat,{kind:'kit',id:v2.id}).fingerprint);
    const row=snapshot(s,cat,{kind:'piece',key:'p:3001:0'});
    assert.equal(row.cover,'p:3001:0');
    assert.throws(()=>snapshot(s,cat,{kind:'piece',key:'p:3001:fake'}));
    const input={delivery:'ship',priceBasis:'items',price:'11.02',quantity:'6',minimum:'80',deadline:'2027-02-28',condition:'any',substitutes:'ask'};
    const validate=patch=>terms(row,{...input,...patch},null,'2027-02-23');
    assert.equal(validate({}).cents,1102);
    for (const patch of [{price:'0'},{price:'1.102'},{price:'-4'},{quantity:'0'},{quantity:'1.2'},{minimum:'0'},{minimum:'101'},
        {deadline:'2027-02-29'},{deadline:'2027-01-31'},{substitutes:'auto'},{delivery:'toString'},{delivery:'pickup'},{delivery:'either'},{area:'KC'},{priceBasis:undefined}]) assert.throws(()=>validate(patch));
    assert.deepEqual(s,blank());
});

test('image catalog resolves retail sets, whole figures and exact part colors and prints', () => {
    const photos = load('images'), lookup = imageLookup(index,photos);
    assert.equal(photos.revision,index.revision);
    assert.ok(Object.keys(photos.sets).length >= 17936);
    assert.ok(Object.keys(photos.items).length >= 84739);
    for (const k of Object.keys(photos.sets)) assert.ok(index.sets[k] && lookup(k),k);
    for (const k of Object.keys(photos.items)) assert.ok(cat.known.has(k) && lookup(k),k);
    for (const n of ['21318-1','21319-1']) {
        assert.ok(lookup(n).src.includes('/sets/' + n + '/'));
        assert.notEqual(lookup(n).thumb,lookup(n).src);
        for (const version of index.sets[n][2]) {
            for (const k of Object.keys(cat.manifest(version.id).requirements)) assert.ok(lookup(k),k);
        }
    }
    assert.match(lookup('f:fig-006447').src,/\/sets\/fig-006447\//);
    assert.notEqual(lookup('p:3001:0').src,lookup('p:3001:4').src);
    assert.notEqual(lookup('p:2431pr0081:84').src,lookup('p:2431pr0156:84').src);
    assert.equal(lookup('p:3001:288').caution,'');
    assert.match(lookup('p:48391:0').caution,/different color/);
    assert.match(lookup('p:3069bpr0044:0').caution,/another catalog ID/);
    assert.match(lookup('p:1126:0').caution,/shared/);
});

test('unavailable, unrelated or stale images cannot replace a known item', () => {
    const key = 'p:3001:0';
    const fixture = {revision:index.revision,shared:[],sets:{'21318-1':'sets/21319-1/123.jpg'},items:{}};
    assert.equal(imageLookup(index,fixture)('21318-1'),null);
    assert.equal(imageLookup(index,null)(key),null);
    for (const bad of ['', 'https://outside.invalid/x.jpg','parts/photos/1/../x.jpg','parts/elements/12.jpg?key=bad',
        'sets/fig-006447/103156.jpg','parts/ldraw/0/a.png" onclick="bad']) {
        fixture.items[key] = bad;
        assert.equal(imageLookup(index,fixture)(key),null);
    }
    fixture.items[key] = 'parts/elements/300126.jpg';
    assert.ok(imageLookup(index,fixture)(key));
    assert.equal(imageLookup(index,{...fixture,revision:'stale'})(key),null);
});

test('color filter totals use exact IDs, omit whole figures and preserve printed variants', () => {
    const perk = cat.manifest('38381'), colors = inventoryColors(cat,perk);
    assert.equal(colors.reduce((sum,c)=>sum+c.units,0),perk.units - 7);
    assert.ok(colors.find(c=>c.color==='0' && c.shade==='Black'));
    assert.ok(colors.find(c=>c.color==='9999'));
    assert.equal(colors.find(c=>c.color==='288').units,118);
    assert.equal(inventoryColors(cat,{requirements:{'p:2431pr0081:84':1,'p:2431pr0156:84':3}})[0].units,4);
});

test('every shipped inventory reconciles, is fingerprinted and has exact item metadata', () => {
    assert.equal(hash([index.keys,index.sets]),data.revision);
    assert.equal(cat.details.size,Object.keys(data.manifests).length);
    assert.ok(cat.details.size >= 19839);
    assert.equal(cat.known.size,index.keys.length);
    assert.throws(() => inventoryCatalog(index,{...data,revision:'other'}));
    for (const k of cat.known) {
        const item = cat.item(k);
        assert.ok(item.name && item.shade,k);
        assert.notEqual(item.color,'-1');
    }
    for (const id of cat.details.keys()) {
        const v = cat.manifest(id);
        assert.equal(hash(Object.entries(v.requirements)),v.fingerprint,v.number);
        assert.ok(v.units > 0);
        // Exercise the full snapshot without pinning all expanded maps in RAM.
        if (v !== mini) delete v.requirements;
    }
    for (const model of JSON.parse(file('omr/index.json')).models) {
        assert.ok(index.sets[physicalSet(model.id)], model.id);
    }
});

test('Central Perk includes seven intact figures, spares excluded; Tree House has separate versions', () => {
    const perk = cat.manifest('38381');
    assert.equal(perk.units,1049);
    assert.equal(perk.spares,40);
    assert.equal(Object.entries(perk.requirements).reduce((n,[k,q])=>n+(k.startsWith('f:')?q:0),0),7);
    assert.equal(mini.units,56);
    assert.equal(mini.spares,6);
    const [a,b] = index.sets['21318-1'][2];
    assert.notEqual(a.fingerprint,b.fingerprint);
    const s = blank(), tree = addCopy(s,cat.manifest(a.id),true);
    assert.equal(copyNeeds(s,cat,tree).short,0);
    tree.inventory = b.id;
    assert.throws(()=>checkCollection(s,cat),/inventory has changed/);
});

test('finish count confirms shortages, exporting preserves stock, recount invalidates the list', () => {
    const s = blank(), copy = addCopy(s,mini);
    countItem(s,cat,copy.id,key,2);
    assert.throws(()=>shortageCSV(s,cat,copy,false),/Finish/);
    const second = Object.keys(mini.requirements).find(k=>k!==key);
    addLot(s,{key:second,qty:2,sale:1});
    reviewCount(s,copy.id,true);
    const snapshot = structuredClone(s);
    const quantity = csv => importCSV(csv,cat).reduce((sum,row)=>sum+row.qty,0);
    assert.equal(quantity(shortageCSV(s,cat,copy,false)),54);
    assert.equal(quantity(shortageCSV(s,cat,copy,true)),53);
    assert.deepEqual(s,snapshot);
    copy.sale = true;
    assert.throws(()=>reviewCount(s,copy.id,false));
    copy.sale = false;
    reviewCount(s,copy.id,false);
    assert.throws(()=>shortageCSV(s,cat,copy,false));
    reviewCount(s,copy.id,true);
    countItem(s,cat,copy.id,key,1);
    assert.equal(copy.reviewed,false);
});

test('a single-line transfer keeps new stock where used stock suffices', () => {
    const s = blank(), copy = addCopy(s,mini);
    addLot(s,{key,qty:required,condition:'new'});
    addLot(s,{key,qty:required,condition:'used'});
    addLot(s,{key:Object.keys(mini.requirements).find(k=>k!==key),qty:1});
    transfer(s,cat,copy.id,key);
    assert.deepEqual(copy.have,{[key]:required});
    assert.equal(s.lots.length,2);
    assert.equal(s.lots[0].condition,'new');
});

test('same set twice, one stock pool, no double spending or sale stock moved', () => {
    const s = blank(), a = addCopy(s,mini), b = addCopy(s,mini);
    assert.notEqual(a.id,b.id);
    addLot(s,{key,qty:required+1,sale:1});
    assert.equal(copyNeeds(s,cat,a).available,required);
    assert.throws(()=>checkCollection({...s,copies:[{...a,sale:true}]},cat));
    countItem(s,cat,a.id,key,1);
    assert.equal(a.reviewed,false);
    a.reviewed = true;
    a.sale = true;
    checkCollection(s,cat);
    assert.throws(()=>transfer(s,cat,a.id));
    assert.throws(()=>countItem(s,cat,a.id,key,0));
    assert.throws(()=>release(s,a.id));
    a.sale = false;
    countItem(s,cat,a.id,key,0);
    assert.equal(a.reviewed,false);
    transfer(s,cat,a.id);
    transfer(s,cat,a.id);
    transfer(s,cat,b.id);
    assert.deepEqual(a.have,{[key]:required});
    assert.deepEqual(b.have,{});
    assert.equal(s.lots[0].qty,1);
    assert.equal(loosePool(s).get(key),0);
    assert.ok(!discover(s,cat).length);
    release(s,a.id);
    assert.equal(loosePool(s).get(key),required);
    assert.equal(s.lots[0].sale,1);
    assert.equal(s.copies.length,1);
    checkCollection(s,cat);
});

test('exact color, condition and location, whole kit transfer and part-out', () => {
    const s = blank(), copy = addCopy(s,mini,false,'Shelf A','new');
    const wrong = index.keys.find(k => k.split(':')[1]===key.split(':')[1] && !mini.requirements[k]);
    assert.ok(wrong);
    addLots(s,[{key:wrong,qty:5,condition:'new'},{key,qty:5,condition:'used'}]);
    assert.equal(copyNeeds(s,cat,copy).available,0);
    transfer(s,cat,copy.id);
    assert.deepEqual(copy.have,{});
    addLots(s,Object.entries(mini.requirements).map(([key,qty]) => ({key,qty,condition:'new'})));
    const match = discover(s,cat).find(m => m.v.number === mini.number);
    assert.equal(match.score,1);
    transfer(s,cat,copy.id);
    assert.deepEqual(copy.have,mini.requirements);
    assert.equal(s.lots.length,2);
    release(s,copy.id);
    assert.equal(s.lots.filter(l=>l.condition==='new' && l.bin==='Shelf A').reduce((n,l)=>n+l.qty,0),mini.units);
    checkCollection(s,cat);
});

test('reject malformed, out-of-range or duplicate identities and unknown IDs on restore', () => {
    const s = blank(), copy = addCopy(s,mini,true);
    addLot(s,{key,qty:1});
    assert.deepEqual(checkCollection(JSON.parse(JSON.stringify(s)),cat),s);
    for (const qty of [0,-1,1.2,'1',Number.NaN,required+1]) {
        assert.throws(()=>checkCollection({...s,copies:[{...copy,have:{[key]:qty}}]},cat));
    }
    assert.throws(()=>checkCollection({...s,copies:[copy,copy]},cat));
    assert.throws(()=>checkCollection({...s,source:'other'},cat));
    assert.throws(()=>checkCollection({...s,copies:[{...copy,have:{constructor:1}}]},cat));
    for (const fields of [{key:'p:NOTREAL:0'},{id:copy.id},{qty:0},{sale:2},{price:12},{condition:'refurbished'}]) {
        assert.throws(()=>checkCollection({...s,lots:[{...s.lots[0],...fields}]},cat));
    }
});

test('CSV handles black #0, figures, escaping and repeat rows without silently dropping mistakes', () => {
    const figure = index.keys.find(k=>k.startsWith('f:'));
    const rows = [{key:'p:3001:0',qty:4,condition:'new',sale:1,bin:'=1+1,"A"'},{key:figure,qty:1,condition:'used',sale:0,bin:"'A"}];
    assert.match(exportCSV(rows), /'=1\+1/);
    assert.deepEqual(importCSV(exportCSV(rows),cat),rows);
    const s = blank();
    const preamble = '\uFEFFPart,Color,Quantity\n3001,0,3\n';
    addLots(s,importCSV(preamble+'3001,0,7\n3001,4,8',cat));
    assert.deepEqual(s.lots.map(l=>l.qty),[10,8]);
    for (const other of ['3001,,1','3001,-1,1','3001,0,2.5','3001,0,3,a','3001,0,-1','"3001,0,9']) {
        assert.throws(()=>importCSV(preamble+other,cat), /Row 3|quotes/);
    }
});

test('equal totals still show the exact Tree House inventory differences', () => {
    const a = cat.manifest('37728'), b = cat.manifest('146406');
    assert.equal(a.units,b.units);
    const diff = compareVersions(a,b);
    assert.deepEqual(diff.find(l=>l.key==='p:2431pr0081:84'),{key:'p:2431pr0081:84',a:3,b:0});
    assert.deepEqual(diff.find(l=>l.key==='p:2431pr0156:84'),{key:'p:2431pr0156:84',a:0,b:3});
    assert.ok(diff.every(l=>l.a!==l.b));
    assert.deepEqual(compareVersions(a,a),[]);
    assert.throws(()=>compareVersions(mini,a));
});

test('known partial set enters only confirmed shortages, including whole figures', () => {
    const s = blank(), perk = cat.manifest('38381'), chandler = 'f:fig-006447';
    for (const bad of [{},{[key]:0},{[chandler]:2},{[chandler]:1.5},{'f:fig-xxx':1},perk.requirements]) {
        assert.throws(()=>addPartial(s,perk,bad));
        assert.equal(s.copies.length,0);
    }
    const c = addPartial(s,perk,{[chandler]:1},'Shelf 3');
    assert.equal(c.reviewed,true);
    assert.equal(c.bin,'Shelf 3');
    assert.equal(copyNeeds(s,cat,c).uncounted,1);
    assert.equal(c.have[chandler],undefined);
    assert.equal(shoppingCSV(shoppingList(s,cat,[c.id])).split('\r\n')[1],'fig-006447,,1,any');
    assert.deepEqual(checkCollection(JSON.parse(JSON.stringify(s)),cat),s);
});

test('shopping plans spend one pool across copies, honor minimum condition and never reserve on preview', () => {
    const s = blank();
    const a = addPartial(s,mini,{[key]:2},'A');
    const b = addPartial(s,mini,{[key]:2},'B','new');
    const other = addPartial(s,mini,{[key]:2});
    const sale = addPartial(s,mini,{[key]:1});
    sale.sale = true;
    const unfinished = addCopy(s,mini);
    addLot(s,{key,qty:2,sale:1,bin:'Green',condition:'new'});
    addLot(s,{key,qty:1,bin:'Blue'});
    const snapshot = structuredClone(s);
    const ids = [a.id,b.id,a.id];
    const plan = shoppingList(s,cat,ids);
    assert.deepEqual(plan.items,[{key,missing:4,available:2,newOnly:1,either:1}]);
    assert.deepEqual(plan.picks.map(p=>[p.copyId,p.bin,p.qty]),[[b.id,'Green',1],[a.id,'Blue',1]]);
    assert.equal(plan.short,2);
    const csv = shoppingCSV(plan);
    assert.match(csv,/1,new\r\n.*1,any$/);
    assert.throws(()=>importCSV(csv,cat));
    assert.throws(()=>fillSelected(s,cat,[a.id,sale.id]));
    assert.throws(()=>shoppingList(s,cat,[unfinished.id]));
    assert.throws(()=>shoppingList(s,cat,['unknown']));
    assert.deepEqual(s,snapshot);
    fillSelected(s,cat,ids);
    assert.equal(copyNeeds(s,cat,other).short,2);
    assert.equal(copyNeeds(s,cat,b).short,1);
    assert.equal(copyNeeds(s,cat,a).short,1);
    assert.equal(shoppingCSV(shoppingList(s,cat,ids)),csv);
    const filled = structuredClone(s);
    fillSelected(s,cat,ids);
    assert.deepEqual(s,filled);
    assert.equal(s.lots[0].sale,1);
    checkCollection(s,cat);
});

test('repeated picks across bins cannot inflate available stock for duplicate builds', () => {
    for (let fresh = 0; fresh <= 5; fresh++) for (let used = 0; used <= 5; used++) {
        const s = blank(), ids = [];
        for (const c of ['used','new','used','new']) ids.push(addPartial(s,mini,{[key]:2},'',c).id);
        for (const [n,condition] of [[fresh,'new'],[used,'used']]) {
            for (let i=0;i<n;i++) addLot(s,{key,qty:2,sale:1,condition,bin:'Bin '+i});
        }
        const plan = shoppingList(s,cat,ids);
        const expected = Math.min(4,fresh)+Math.min(4,used+Math.max(0,fresh-4));
        assert.equal(plan.available,expected);
        assert.equal(plan.short,8-expected);
        fillSelected(s,cat,ids);
        assert.equal(loosePool(s).get(key)||0,fresh+used-expected);
        assert.equal(shoppingList(s,cat,ids).available,0);
        checkCollection(s,cat);
    }
});

test('move only free pieces between bins and return part of a set without losing quantity', () => {
    const s = blank(), c = addCopy(s,mini,true);
    addLot(s,{key,qty:4,sale:2,bin:'Red'});
    const id = s.lots[0].id;
    for (const qty of [-1,0,1.5,3]) assert.throws(()=>moveBin(s,id,qty,'Blue'));
    assert.throws(()=>moveBin(s,id,1,' Red '));
    moveBin(s,id,2,'Blue');
    assert.equal(s.lots[0].qty,s.lots[0].sale);
    returnToBin(s,c.id,key,1,'Blue');
    assert.equal(s.lots[1].qty,3);
    assert.equal(loosePool(s).get(key),3);
    assert.equal(c.have[key],required-1);
    assert.equal(c.reviewed,true);
    assert.throws(()=>returnToBin(s,c.id,key,required,'Blue'));
    c.sale = true;
    assert.throws(()=>returnToBin(s,c.id,key,1,'Blue'));
    c.sale = false;
    transfer(s,cat,c.id);
    assert.equal(c.have[key],required);
    assert.equal(loosePool(s).get(key),2);
    moveBin(s,s.lots[1].id,2,'Red');
    assert.equal(s.lots.length,1);
    assert.equal(s.lots[0].qty,4);
    assert.equal(s.lots[0].sale,2);
    checkCollection(s,cat);
});

test('undo restores both sides of a transfer, remains private and rejects stale revisions', async () => {
    const s = blank(), c = addPartial(s,mini,{[key]:1});
    addLot(s,{key,qty:1});
    let disk = {revision:1,stock:structuredClone(s)};
    const storage = {
        read:async()=>structuredClone(disk),
        write:async (revision,stock) => {
            if (disk.revision!==revision) throw new Error('newer edit');
            disk = {revision:revision+1,stock:structuredClone(stock)};
            return disk;
        },
    };
    const db = await openCollection(storage,cat);
    assert.equal(db.canUndo,false);
    await db.edit(d=>fillSelected(d,cat,[c.id]));
    assert.equal(db.stock.lots.length,0);
    assert.equal(db.canUndo,true);
    assert.equal((await openCollection(storage,cat)).canUndo,false);
    await db.undo();
    assert.equal(db.revision,3);
    assert.deepEqual(disk.stock,s);
    await assert.rejects(db.undo());
    await db.edit(d=>fillSelected(d,cat,[c.id]));
    const newer = await openCollection(storage,cat);
    await newer.edit(d=>addLot(d,{key,qty:3}));
    await assert.rejects(db.undo(),/newer edit/);
    assert.deepEqual(disk.stock,newer.stock);
});

test('a failed save leaves the last known good collection intact', async () => {
    const db = await openCollection({read:async()=>({revision:7,stock:blank()}),write:async()=>{throw new Error('disk full');}},cat);
    await assert.rejects(db.edit(d=>addLot(d,{key,qty:1})),/disk full/);
    await assert.rejects(db.edit(d=>addLot(d,{key:'bogus',qty:1})),/Unrecognized/);
    assert.equal(db.revision,7);
    assert.deepEqual(db.stock,blank());
});

test('simulated cloud login, explicit initial copy, stale writes and account changes', async () => {
    let owner = null, revision = 0, stock = blank();
    const api = accounts(async (url,opts) => {
        assert.equal(opts.credentials,'same-origin');
        assert.equal(opts.headers['X-StudForge'],'collection');
        const input = opts.body && JSON.parse(opts.body);
        if (opts.method==='POST') {
            if (!input.code) return Response.json({sent:true});
            owner = 'A';
        }
        if (opts.method==='DELETE') owner = null;
        if (opts.method==='PUT') {
            if (owner!==input.owner || input.revision!==revision) return new Response(null,{status:409});
            revision++;
            stock = input.stock;
        }
        return Response.json({owner,revision,stock});
    });
    assert.equal((await api.status()).owner,null);
    assert.equal((await api.signIn('test@example.com')).sent,true);
    const session = await api.signIn('test@example.com','123456');
    const storage = api.storage(session.owner);
    const a = await openCollection(storage,cat), b = await openCollection(storage,cat);
    await a.edit(d=>addCopy(d,mini,true));
    await assert.rejects(b.edit(d=>addLot(d,{key,qty:2})),/another tab/);
    assert.equal(b.stock.lots.length,0);
    assert.equal((await storage.read()).stock.copies.length,1);
    owner = 'B';
    await assert.rejects(storage.read(),/another tab/);
    await assert.rejects(a.edit(d=>addLot(d,{key,qty:1})),/another tab/);
    assert.equal((await api.signOut()).owner,null);
});

import {clubStock, example, frequency, explore, plan, suggest, surplusFile, readSurplus, clubMatches, pickList} from '../../public/studforge/clubs/core.mjs';
import {marketplace} from '../../public/studforge/js/market.mjs';

test('club statistics count each set once across editions and colors',()=>{
  const stats=frequency({index:{keys:['p:1:1','p:1:2','p:2:1'],sets:{
    a:['A',2000,[{id:1},{id:2}]],b:['B',2001,[{id:3}]]}},data:{manifests:{
    1:[0,20,1,5],2:[0,12,2,1],3:[1,4]}}});
  assert.equal(stats.count,2);
  assert.equal(stats.sets('p:1:1'),1);
  assert.equal(stats.sets('p:1:2'),2);
  assert.equal(stats.sets('p:1:1',true),2);
  assert.equal(stats.sets('p:2:1',true),1);
});

test('club team plan cannot reuse stock or alter physical counts',()=>{
  const stock=example(cat),before=structuredClone(stock),stats=frequency(cat);
  const report=explore(stock,cat,stats);
  assert.equal(report.total,63);
  assert.ok(report.parts.every(p=>p.sets>0 && p.sets<=stats.count));
  assert.equal(report.colors.reduce((s,row)=>s+row.qty,0),report.total);
  const team=plan(stock,cat);
  const picks=suggest(team,cat);
  assert.ok(picks.length>=3 && picks.length<=4);
  const {free,left}=plan(stock,cat,picks.map(v=>v.id));
  assert.equal(left+picks.reduce((n,v)=>n+v.units,0),63);
  const plane=index.sets['1859-1'][2][0].id;
  assert.equal(pickList(cat,stock,plane).every(r=>!r.missing),true);
  assert.throws(()=>plan(stock,cat,[plane,plane]),/more pieces/);
  assert.ok(pickList(cat,free,picks[0].id).some(r=>r.missing));
  assert.deepEqual(stock,before);
});

const clubKey='p:3001:4';
const clubLot={key:clubKey,qty:10,sale:2,condition:'new',bin:'Room 10'};
const clubRequest={source:{cover:clubKey,ref:{kind:'piece'},title:'Red brick'},
  details:{quantity:5,minimum:60,condition:'any',priceBasis:'items',delivery:'ship',cents:200},expires:4102444800};

test('only selected unused parts leave a club plan and eligibility respects every test request',()=>{
  const free=clubStock(cat,[clubLot]);
  assert.equal(free.lots[0].qty,8);
  assert.throws(()=>surplusFile(free,[[clubKey,9]]));
  const text=surplusFile(free,[[clubKey,3]]);
  assert.doesNotMatch(text,/Room|new|owner/);
  const spare=readSurplus(text,cat);
  assert.equal(spare.lots[0].qty,3);
  assert.throws(()=>readSurplus(text.replace('used','new'),cat));
  assert.throws(()=>readSurplus(exportCSV(free.lots),cat));
  const details=clubRequest.details;
  const invalid=[{mine:true},{pending:1},{held:true},{expires:1},{details:{...details,delivery:'pickup'}},
    {details:{...details,condition:'new'}},{details:{...details,minimum:80}}];
  assert.equal(clubMatches(invalid.map(p=>({...clubRequest,...p})),spare).length,0);
  const gaps={...clubRequest,source:{ref:{kind:'gaps'},lines:[{key:clubKey,qty:3,condition:'any'}]}};
  assert.deepEqual(clubMatches([clubRequest,gaps],spare).map(m=>m.plan.found),[3,3]);
  assert.equal(spare.lots[0].qty,3);
});

test('club matches stay inside the sandbox and do not create offers or change the leader collection',async()=>{
  for(const mode of ['sandbox','live','']){
    const calls=[],personal=blank(),input={isConnected:true};
    const view={querySelector:s=>s==='#club-file'&&view.innerHTML.includes('id="club-file"')?input:null};
    const market=marketplace({view,escape:String,button:(_,name)=>name,fmt:String,thumb:()=>'',itemLabel:String,
      showPhotos:()=>{},say:()=>{},guarded:fn=>fn(),catalog:()=>cat,stock:()=>personal,revision:()=>1,owner:()=>'teacher',pilot:()=>true,
      checkout:()=>mode,device:()=>({readDrafts:()=>({stock:[]})}),trade:async(action,args)=>{
        calls.push({action,args});return {rows:[clubRequest]};
      }});
    await market.open();
    await market.act('requests');
    if(mode!=='sandbox'){assert.doesNotMatch(view.innerHTML,/Compare club spares/);continue;}
    assert.match(view.innerHTML,/Compare club spares/);
    const before=calls.length;
    input.files=[{size:250,text:async()=>surplusFile(clubStock(cat,[clubLot]),[[clubKey,3]])}];
    await input.onchange();
    assert.match(view.innerHTML,/3 of 5 pieces/);
    assert.doesNotMatch(view.innerHTML,/Make an offer|Send private offer/);
    assert.equal(calls.length,before);
    assert.deepEqual(personal,blank());
    await market.act('clearClub');
    assert.doesNotMatch(view.innerHTML,/3 of 5 pieces/);
  }
});
