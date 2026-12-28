import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {publishFile} from './publish-file.mjs';
import {packModel,optimizeBundle,validateBundle,countBundleTriangles,parseSetPage,parseRanking,selectQueuedSets,prepareVisualReferences,completeLegacyColors} from './pipeline-core.mjs';
const placement = ref => `1 4 0 0 0 1 0 0 0 1 0 0 0 1 ${ref}`;
const licensed = body => `0 Test\n0 !LICENSE Redistributable under CCAL version 2.0 : see CAreadme.txt\n${body}`;

test('only zero-area generated segments are omitted from interactive geometry',()=>{
    const collapsed=ref=>`1 16 0 8 33.55 0 0 0 0 0 0 0 4 0 ${ref}`;
    const original=[collapsed('cable.dat'),placement('cable.dat'),collapsed('part.dat'),'1 16 0 0 0 1 0 0 0 1 0 0 0 0 cable.dat'].join('\n');
    const prepared=prepareVisualReferences(original,{'cable.dat':{name:'~Electric Ribbon Cable Segment'},'part.dat':{name:'Plate'}});
    assert.equal(prepared.degenerateVisualSegments,1);
    assert.ok(prepared.text.includes(placement('cable.dat')));
    assert.ok(prepared.text.includes(collapsed('part.dat')));
    assert.ok(prepared.text.includes('1 16 0 0 0 1 0 0 0 1 0 0 0 0 cable.dat'));
    assert.ok(original.includes(collapsed('cable.dat')));
});

test('legacy blended colors use documented original RGB values and preserve defined colors',()=>{
    const config='0 !COLOUR Dark_Blue                     CODE   272   VALUE #0A3463 EDGE #333333';
    const result=completeLegacyColors(config,[placement('part.dat').replace('1 4','1 361'),placement('part.dat').replace('1 4','1 272')].join('\n'));
    assert.equal(result.legacyColors,1);
    assert.ok(result.config.includes('CODE 361 VALUE #335A80'));
    assert.equal([...result.config.matchAll(/CODE\s+272/g)].length,1);
    assert.equal(completeLegacyColors(config,placement('part.dat').replace('1 4','1 999')).legacyColors,0);
});

test('personal queue selections preserve requested order and never import unselected entries',()=>{
    const pending=[{setNumber:'75969-1'},{setNumber:'21319-1'},{setNumber:'40433-1'}];
    assert.deepEqual(selectQueuedSets(pending,['40433-1','21319-1']),['40433-1','21319-1']);
    assert.deepEqual(selectQueuedSets(pending),['75969-1','21319-1','40433-1']);
    assert.throws(()=>selectQueuedSets(pending,['99999-1']),/not pending/);
    assert.throws(()=>selectQueuedSets([{setNumber:'invalid'}]),/Invalid/);
});
test('bundling resolves nested references, preserves licenses, and deduplicates files', async () => {
    const reads=[];
    const result=await packModel(licensed(`${placement('3001.dat')}\n${placement('3001.dat')}`),'test.ldr',async ref=>{
        reads.push(ref);return licensed(ref==='3001.dat'?`0 !LDRAW_ORG Part\n${placement('s/detail.dat')}`:'0 !LDRAW_ORG Subpart\n3 16 0 0 0 1 0 0 0 1 0');
    });
    assert.deepEqual(reads,['3001.dat','s/detail.dat']);
    assert.equal(validateBundle(result.packed),3);
    assert.ok(result.metadata['3001.dat']);
});
test('embedded parts titled only by number take the official title; unknown ones keep their own', async () => {
    const part=(id)=>`0 FILE ${id}\n0 ${id.replace('.dat','')}\n0 !LDRAW_ORG Part\n0 !LICENSE Redistributable under CCAL version 2.0 : see CAreadme.txt\n3 16 0 0 0 1 0 0 0 1 0`;
    const source=`0 FILE main.ldr\n${licensed(placement('22885.dat')+'\n'+placement('99999.dat'))}\n${part('22885.dat')}\n${part('99999.dat')}`;
    const result=await packModel(source,'main.ldr',async ref=>{
        if(ref==='22885.dat')return '0 Brick  1 x  2 x  1.667\n';
        throw Object.assign(new Error('missing'),{code:'ENOENT'});
    });
    assert.equal(result.metadata['22885.dat'].name,'Brick  1 x  2 x  1.667');
    assert.equal(result.metadata['99999.dat'].name,'99999');
});
test('unsafe paths, missing files, malformed placements and unlicensed models fail closed', async () => {
    await assert.rejects(packModel(licensed(placement('../private.dat')),'test.ldr',()=>assert.fail('must not read')),/Unsafe/);
    await assert.rejects(packModel(licensed(placement('missing.dat')),'test.ldr',()=>{throw new Error('missing dependency');}),/missing dependency/);
    await assert.rejects(packModel('0 Unlicensed model','test.ldr',()=>{}),/license/);
    assert.throws(()=>validateBundle(licensed('0 FILE test.ldr\n1 4 NaN 0 0 1 0 0 0 1 0 0 0 1 3001.dat')),/Malformed/);
});
test('community omissions attach to their own download, rather than leaking across models', () => {
    const html='Author: Alice Missing Parts No Missing Patterns Yes Missing Stickers No <a href="https://library.ldraw.org/library/omr/a.mpd">Download</a> Author: Bob Missing Parts Yes Missing Patterns No Missing Stickers Yes <a href="https://library.ldraw.org/library/omr/b.ldr">Download</a>';
    const models=parseSetPage(html);
    assert.deepEqual(models.map(m=>m.missing),[['Patterns'],['Parts','Stickers']]);
    assert.equal(models[1].author,'Bob');
    assert.throws(()=>parseSetPage('<a href="https://library.ldraw.org/library/omr/a.mpd">Download</a>'),/flags/);
});
test('download buttons resolve to the file named by their own model preview', () => {
    const tile=(id,name)=>`<img src="https://library.ldraw.org/media/omr_models/${id}/${name}.png?v=1">`;
    const button=(id,flag)=>`Author: Alice Missing Parts ${flag} Missing Patterns No Missing Stickers No <button wire:click="mountAction('downloadModel', JSON.parse('{\\u0022model\\u0022:${id}}'))" wire:target="mountAction('downloadModel', JSON.parse('{\\u0022model\\u0022:${id}}'))">`;
    const models=parseSetPage(tile(8,'10265-1_B-Model')+tile(7,'10265-1')+button(7,'No')+button(8,'Yes'));
    assert.deepEqual(models.map(m=>m.url),['https://library.ldraw.org/library/omr/10265-1.mpd','https://library.ldraw.org/library/omr/10265-1_B-Model.mpd']);
    assert.deepEqual(models.map(m=>m.missing),[[],['Parts']]);
    assert.throws(()=>parseSetPage(button(7,'No')),/file name/);
});
test('ranking imports exactly identified targets and rejects source format drift', () => {
    const rows=Array.from({length:100},(_,i)=>({set_num:`${10000+i}-1`,set_name:`Set ${i}`,average_rating:'8',total_votes:'20'}));
    assert.equal(parseRanking(`const hofSets = ${JSON.stringify(rows)};`)[99].rank,100);
    assert.throws(()=>parseRanking('changed page'),/format changed/);
    assert.throws(()=>parseRanking('const hofSets = [];'),/100/);
});

test('preflight counts repeated nested geometry and rejects cyclic models before loading',()=>{
    const text=`0 FILE main.ldr\n${placement('part.dat')}\n${placement('part.dat')}\n0 FILE part.dat\n3 16 0 0 0 1 0 0 0 1 0\n4 16 0 0 0 1 0 0 1 1 0 0 1 0`;
    assert.equal(countBundleTriangles(text),6);
    assert.throws(()=>countBundleTriangles(`0 FILE cycle.ldr\n${placement('cycle.ldr')}`),/Cyclic/);
});

test('interactive optimization substitutes licensed primitives while retaining physical parts and full source',async()=>{
    const face='3 16 0 0 0 1 0 0 0 1 0\n';
    const files={'part.dat':licensed('0 !LDRAW_ORG Part\n'+placement('curve.dat')),'curve.dat':licensed('0 !LDRAW_ORG Primitive\n'+face.repeat(8)),'8/curve.dat':licensed('0 !LDRAW_ORG 8_Primitive\n'+face.repeat(4))};
    const read=async ref=>{if(!files[ref])throw Object.assign(new Error('missing'),{code:'ENOENT'});return files[ref];};
    const full=await packModel(licensed(placement('part.dat')),'main.ldr',read);
    const reduced=await optimizeBundle(full,read);
    assert.equal(countBundleTriangles(full.packed),8);
    assert.equal(countBundleTriangles(reduced.packed),4);
    assert.equal(reduced.replacements,1);
    assert.ok(reduced.metadata['part.dat']);
    assert.ok(reduced.packed.includes('CCAL version 2.0'));
    assert.equal(validateBundle(reduced.packed),3);
});

test('catalog publication keeps complete JSON visible to concurrent readers',async()=>{
    const cache=path.resolve('scripts/studforge/.cache');await fs.mkdir(cache,{recursive:true});
    const directory=await fs.mkdtemp(path.join(cache,'publication-test-')),file=path.join(directory,'index.json');
    try {
        await publishFile(file,JSON.stringify({revision:0,payload:'x'.repeat(50000)}));
        await Promise.all([
            (async()=>{for(let revision=1;revision<=12;revision++)await publishFile(file,JSON.stringify({revision,payload:'x'.repeat(50000)}));})(),
            (async()=>{for(let read=0;read<40;read++){const value=JSON.parse(await fs.readFile(file,'utf8'));assert.equal(value.payload.length,50000);assert.ok(Number.isInteger(value.revision));}})(),
        ]);
        assert.equal(JSON.parse(await fs.readFile(file,'utf8')).revision,12);
        assert.deepEqual(await fs.readdir(directory),['index.json']);
    } finally {assert.ok(directory.startsWith(cache+path.sep));await fs.rm(directory,{recursive:true,force:true});}
});
