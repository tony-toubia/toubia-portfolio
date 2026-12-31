import { test } from 'node:test';
import assert from 'node:assert/strict';
import { blank, loosePool } from '../../public/studforge/js/collection-core.mjs';
import { forPlanning } from '../../public/studforge/js/bounty-match.mjs';
import { compareLots, matchBuild, vaultPalette } from '../../public/studforge/js/vault-match.mjs';
import { snapshot } from '../../public/studforge/js/market-core.mjs';
import { bountyAction } from '../../src/lib/studforge/bounties.mjs';

const red = 'p:3023:4', blue = 'p:3023:1';
const catalog = {known:new Set([red,blue])};

test('design coverage excludes sale stock, holds, unverified molds and alternate colors', () => {
    const stock = {lots:[{id:'bin',key:red,qty:4,sale:2},{key:blue,qty:6,sale:0}],copies:[]};
    const pool = loosePool(forPlanning(stock,[{item:'bin',qty:1,until_time:Date.now()/1000+60}]));
    const brick = {partId:3023,color:'RED'};
    const model = {bricks:[brick,brick,{...brick,color:'PINK'},{...brick,segment:true},{...brick,color:'BLUE'}]};
    const plan = matchBuild(model,pool,catalog,()=>.25);
    assert.deepEqual([plan.count,plan.unknown,plan.have,plan.estimate],[4,1,2,.25]);
    assert.deepEqual([...plan.missing],[1]);
    assert.deepEqual(plan.requirements,[{key:red,qty:1}]);
    assert.equal(stock.lots[0].sale,2);
    assert.deepEqual(vaultPalette(pool).sort(),['BLUE','RED']);
    assert.deepEqual(matchBuild({...model,kind:'reference'},pool,catalog,()=>1).requirements,[]);
});

test('lot comparisons ignore unavailable inventory and cap coverage per exact color', () => {
    const lot = {source:{ref:{kind:'lot'},cover:red},details:{priceBasis:'items',cents:590,quantity:99}};
    const mixed = {source:{ref:{kind:'bin'},lines:[{key:blue,qty:1},{key:red,qty:2},{key:red,qty:2}]},
        details:{priceBasis:'items',cents:980}};
    const results = compareLots([lot,{...lot,mine:true},{...lot,until_time:1234},
        {...lot,trust:{restricted:true}},mixed],[{key:red,qty:2},{key:blue,qty:3}]);
    assert.deepEqual(results,[{row:mixed,count:3},{row:lot,count:2}]);
});

test('a design bounty validates identifiers and limits before entering the board', () => {
    for (const parts of [[],[{key:'unverified',qty:1}],[{key:red,qty:0}],[{key:red,qty:1.5}],
        [{key:red,qty:1},{key:red,qty:2}],[{key:red,qty:1000001}]]) {
        assert.throws(()=>snapshot(blank(),catalog,{kind:'gaps',parts}));
    }
});

test('publication omits unchecked lines, locations, scene metadata and exact inventory', async () => {
    let published;
    const query = async (sql,...args) => {
        if (sql.startsWith('SELECT stock')) return [{stock:JSON.stringify(blank())}];
        if (sql.startsWith('INSERT')) {published=JSON.parse(args[2]); return [{id:args[0]}];}
        throw Error('Unexpected query');
    };
    const data = {action:'postRequest',owner:'buyer',id:crypto.randomUUID(),revision:0,confirm:true,
        ref:{kind:'gaps',parts:[{key:blue,qty:4},{key:red,qty:6,bin:'secret'}],title:'private project'},
        details:{cents:525,amounts:[0,3],substitutes:'exact',minimum:80,priceBasis:'items',delivery:'ship'}};
    const post = () => bountyAction(query,'buyer','https://example.org',data,()=>catalog);
    assert.equal((await post()).status,200);
    assert.deepEqual(published.source,{ref:{kind:'gaps'},title:'Parts for a custom build',
        cover:red,units:3,lines:[{key:red,condition:'any',qty:3}]});
    assert.ok(!('amounts' in published.details));
    data.details.amounts=[0,7];
    assert.equal((await post()).status,400);
});
