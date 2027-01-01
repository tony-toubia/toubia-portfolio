import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { createRequire } from 'node:module';
import { DatabaseSync } from 'node:sqlite';
import ts from 'typescript';
import {install} from '../../public/studforge/js/fortress.mjs';
import * as fort from '../../public/studforge/js/fortress-plan.mjs';
import {gearbox,gearTrain} from '../../public/studforge/js/technique-samples.mjs';
import * as allowance from '../../src/lib/studforge/allowance.mjs';
import * as partsLab from '../../src/lib/studforge/parts-lab.mjs';

const root = process.cwd(), require = createRequire(import.meta.url);
const { NextRequest } = require('next/server');
const testPassword = 'isolated designer fixture';
const sketch = { base: { w: 10, d: 8, color: 'LIGHT_GREY' }, ops: [
    { op: 'box', x0: 3, x1: 6, z0: 2, z1: 5, color: 'RED', y0: 1, y1: 6 },
    { op: 'box', x0: 3, x1: 6, z0: 2, z1: 5, color: 'WHITE', y0: 7, y1: 12 },
    { op: 'box', x0: 1, x1: 2, z0: 4, z1: 5, color: 'WHITE', y0: 7, y1: 9 },
] };
const concept = { id: 'concept-1', name: 'Hawks display', description: 'White hawk in its red H shirt.', features: ['White head', 'Red H shirt', 'Left-facing beak'], sketch };
const prompt = 'Highlands Hawks mascot for Highlands Elementary in Fairway KS';

function moduleFrom(file, fetcher, modules = {}, deployment = 'test', env = { STUDFORGE_OPENAI_API_KEY: 'fixture-secret', STUDFORGE_AI_PASSWORD: testPassword, NODE_ENV: 'test' }) {
    const source = ts.transpileModule(fs.readFileSync(path.join(root, file), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, esModuleInterop: true } }).outputText;
    const module = { exports: {} };
    vm.runInNewContext(source, { module, exports: module.exports, require: id => modules[id] || require(id), process: { cwd: () => root, env: { ...env, VERCEL_ENV: deployment } }, fetch: fetcher, Buffer, URL, AbortSignal, AbortController, setTimeout, clearTimeout, console });
    return module.exports;
}
const gate = moduleFrom('src/lib/studforge/gate.ts');
// The free design needs D1, so these tests run without it.
const offline = { '@/lib/studforge/gate': gate, '@/lib/studforge/allowance.mjs': allowance, '@/lib/studforge/parts-lab.mjs': partsLab, '@/lib/studforge/site': { database: () => null } };
function endpoint(answers, deployment = 'test', modules = offline, env) {
    const calls = [];
    const fetcher = async (url, options) => {
        if (url.includes('resources.finalsite.net')) return new Response('<svg xmlns="http://www.w3.org/2000/svg" width="226" height="50"><rect x="10" y="5" width="24" height="40" fill="red"/></svg>');
        assert.equal(url, 'https://api.openai.com/v1/responses');
        assert.equal(options.headers.authorization,'Bearer fixture-secret');
        calls.push(JSON.parse(options.body));
        const answer = answers.shift();
        assert.ok(answer, 'unexpected extra AI request');
        if (answer.response) return Response.json(answer.response);
        return Response.json({status:'completed',output:[
            ...(answer.sources?[{type:'web_search_call',action:{sources:answer.sources}}]:[]),
            {type:'message',content:[{type:'output_text',text:JSON.stringify(answer.raw||answer)}]}]});
    };
    const support = moduleFrom('src/lib/studforge/concepts.ts', fetcher);
    const planner = moduleFrom('src/lib/studforge/design-plan.ts', fetcher, {'./concepts':support,
        '../../../public/studforge/data/engineering.json':require(path.join(root,'public/studforge/data/engineering.json'))});
    const route = moduleFrom('src/app/api/studforge/idea/route.ts', fetcher, { '@/lib/studforge/design-plan':planner, '../../../../../public/studforge/js/fortress-plan.mjs':fort,'@/lib/studforge/concepts': support, ...modules, '@/lib/studforge/omr-examples': { exampleFor: () => null, blueprintUserMessage: p => p, withCredit: p => p } }, deployment, env);
    const post = async (body, cookie = gate.AI_COOKIE + '=' + gate.issueToken()) => {
        const req = new NextRequest('https://example.test/api/studforge/idea', {
            method: 'POST', headers: { cookie }, body: JSON.stringify(body),
        });
        const response = await route.POST(req);
        return { status: response.status, data: await response.json() };
    };
    return { post, calls, support, planner };
}
const vocab = { colors: ['LIGHT_GREY', 'RED', 'WHITE'], modules: [{ id: 'example', params: [] }], parts: [{ id: '3001', name: 'Brick', w: 2, l: 4, hp: 3 }] };

test('watchtower plans require a matching prompt and client support on production and preview',async()=>{
    const request={mode:'concepts',...vocab,prompt:fort.examplePrompt,shaped:true,fortress:1};
    const plans=fort.studies(request.prompt);
    const e=endpoint([{plans:[{...plans[0],extra:'ignored'},plans[1]]},{plans:[{...plans[0],roof:'invalid'}]}],'preview');
    const response=await e.post(request);
    assert.deepEqual(response.data.plans,plans);
    assert.equal(e.calls.length,1);
    assert.deepEqual(e.calls[0].text.format.schema.properties.plans.items.properties.roof.enum,fort.fields.roof);
    assert.equal((await e.post(request)).data.reason,'concept-invalid');
    const live=endpoint([{plans}],'production');
    assert.deepEqual((await live.post(request)).data.plans,plans);
    for(const [env,change] of [['production',{fortress:0}],['preview',{fortress:0}],['preview',{prompt:'watchtower without a dragon'}],
        ['preview',{prompt:'a dragon flying above a castle wall and a guard'}]]){
        const regular=endpoint([{concepts:[concept]}],env);
        const normal=await regular.post({...request,...change});
        assert.ok(normal.data.concepts[0].selection);
        assert.ok(!regular.calls[0].text.format.schema.properties.plans);
    }
});


const section=(name,count)=>({name,attachment:'Studs on floor',clearance:'Keep walkway open',budget:50,count});
const plannedRequest={mode:'concepts',prompt:'An old stone chapel',...vocab,plan:1,catalogDraft:1,shaped:true,shells:true};
const pattern={op:'pattern',id:'archway',x:1,z:0,y:1,rotY:0,color:'RED',trim:'WHITE'};
const planFixture={...concept,sections:[section('Tower',2),section('Entry',1)],sketch:{...sketch,ops:[...sketch.ops.slice(0,2),pattern]}};
test('planned sections expand in bounds in all orientations with real part geometry',()=>{
    const {planner,support}=endpoint([]);
    const c={console};
    c.window=c;vm.createContext(c);
    for(const file of ['colors','parts-catalog','bond','build-contacts','structure','articulation-core','mechanics',
        'forge-grid','forge-modules','brick-art','arena','design-options','blueprint','forge-builders','forge-builders-2',
        'forge-builders-3','models-db','generator','concept-core']) {
        vm.runInContext(fs.readFileSync('public/studforge/js/'+file+'.js','utf8'),c,{filename:file});
    }
    const generator=new c.BrickGenerator();
    for(const id of planner.patternNames)for(let rotY=0;rotY<4;rotY++){
        const base={w:12,d:12,color:'LIGHT_GREY'};
        const ops=planner.expand([{...pattern,id,rotY,x:2,z:2,y:3}],base,vocab.colors);
        ops.unshift({op:'slab',x0:0,x1:11,z0:0,z1:11,y:1,color:'LIGHT_GREY'});
        assert.ok(ops.length>1);
        if(id.endsWith('Stance')){
            const bridge=ops.find(o=>o.op==='slab'&&o.y===17);
            assert.ok(bridge);
            assert.equal((bridge.x1-bridge.x0+1)*(bridge.z1-bridge.z0+1),12);
            const {x0,x1,z0,z1}=bridge;
            ops.push({op:'box',x0,x1,z0,z1,y0:19,y1:26,color:'RED'});
        }
        for(const op of ops)if(op.op==='part')assert.ok(support.draftPart(op,base));
        const model=generator.generateFromPrompt('study',0,{fasteners:2,bond:2,blueprint:{name:'Study',base,ops},previewConcept:true});
        assert.equal(model.warnings?.length||0,0,id+' '+JSON.stringify(model.warnings));
        assert.equal(model.repairs?.length||0,0,id);
        const result=c.StudForgeStructure.inspect(model);
        assert.equal(result.groups,1,id+' '+rotY);
        assert.equal(result.loose,0,id);
    }
    assert.equal(planner.expand([{...pattern,x:9}],sketch.base,vocab.colors),null);
    assert.equal(planner.expand([{...pattern,id:'__proto__'}],sketch.base,vocab.colors),null);
    assert.equal(planner.compileSections([section('A',1),section('B',1)],sketch.ops,sketch.base,vocab.colors),null);
});
async function reviewImages(){
    const sharp=require('sharp');
    const views=await Promise.all(['red','green','blue'].map(async background=>'data:image/png;base64,'+
        (await sharp({create:{width:128,height:128,channels:3,background}}).png().toBuffer()).toString('base64')));
    return views;
}
test('sports sketches carry the stance through review and detailing without leaking source material',async()=>{
    const request={...plannedRequest,prompt:'A soccer player sprinting with one leg up'};
    const base={w:12,d:12,color:'LIGHT_GREY'};
    const floor={op:'slab',x0:0,x1:11,z0:0,z1:11,y:1,color:'LIGHT_GREY'};
    const legs={...pattern,id:'runningStance',x:2,z:2,y:3};
    const shirt={op:'box',x0:2,x1:7,z0:3,z1:4,y0:19,y1:26,color:'RED'};
    const stripe={...shirt,y0:27,y1:27,color:'WHITE'};
    const sprint={...concept,name:'Striker',description:'Runner in a red jersey',features:['Planted boot','Raised leg','Red jersey'],
        sketch:{base,ops:[floor,legs,shirt]},sections:[section('Field',1),section('Legs',1),section('Jersey',1)]};
    const original=endpoint([{concepts:[sprint]},{critique:'Keep the stride.',index:-1,ops:[]},{ops:[stripe]}],'production');
    const draft=(await original.post(request)).data.concepts[0];
    assert.deepEqual(draft.sections.map(s=>s.count),[1,6,1]);
    assert.equal(draft.sketch.ops.some(o=>o.op==='pattern'),false);
    assert.ok(draft.sketch.ops.some(o=>o.op==='slab'&&o.y===17&&o.x0===2&&o.x1===7));
    assert.deepEqual(draft.sketch.ops.filter(o=>o.op==='box'&&o.x0===6).map(o=>o.y0),[11,9]);
    const approved={...request,selection:draft.selection};
    const review=await original.post({...approved,review:1,views:await reviewImages()});
    assert.equal(review.data.critique,'Keep the stride.');
    const final=await original.post({...approved,mode:'blueprint',detailOnly:true});
    assert.deepEqual(final.data.blueprint.ops,[...draft.sketch.ops,stripe]);
    const [plan,check,details]=original.calls;
    assert.match(plan.instructions,/runningStance/);
    assert.match(plan.instructions,/plantedStance/);
    assert.match(JSON.stringify(plan.text.format.schema),/runningStance/);
    assert.match(check.instructions,/hip connection/);
    assert.match(details.instructions,/sleeve edges/);
    assert.doesNotMatch(JSON.stringify(original.calls),/43015|664467[56]|dbix|Messi|\.pdf/i);
    const unrelated=endpoint([{concepts:[sprint]}],'production');
    assert.equal((await unrelated.post(plannedRequest)).data.reason,'concept-invalid');
    assert.doesNotMatch(JSON.stringify(unrelated.calls[0]),/runningStance|plantedStance|planted boot/);
    for(const brief of ['A stadium for soccer','record player','portrait of a footballer','a football helmet','a basketball court','a quarterback bust','a Mahomes helmet','a Messi jersey','a Messi poster']){
        assert.doesNotMatch(original.planner.patternNotes(brief),/runningStance|plantedStance/);
        assert.equal(original.planner.athleteNotes(brief,'plan').length,0);
    }
    for(const brief of ['A quarterback in red','a football player wearing a helmet','a sprinter','a full-body hockey figure','a runner mid-stride','Lionel Messi celebrating','Patrick Mahomes','Kelce wearing a helmet','Kenneth Walker III']){
        assert.ok(original.planner.patternsFor(brief).includes('runningStance'));
    }
});
test('preview review sees three rendered views and can revise only one signed assembly',async()=>{
    const views=await reviewImages();
    const change={critique:'The entrance needs a repeating arch.',index:1,ops:[{...pattern,id:'arcade'}]};
    const e=endpoint([{concepts:[planFixture]},change,{...change,index:8},{...change,ops:[{...pattern,x:9}]}],'preview');
    const first=(await e.post(plannedRequest)).data.concepts[0];
    assert.equal(first.sketch.ops.length,5);
    assert.equal(first.sections[1].count,3);
    assert.match(e.calls[0].instructions,/op(s|erations).*order/);
    const review={...plannedRequest,review:1,selection:first.selection,views};
    for(const patch of [{views:views.slice(1)},{views:views.map(()=>views[0])},{views:[...views.slice(0,2),'https://example.org']},{prompt:'new prompt'},{selection:'bad'}])
        assert.equal((await e.post({...review,...patch})).status,400);
    assert.equal(e.calls.length,1);
    const live=endpoint([{concepts:[planFixture]},change],'production');
    const planned=await live.post({...plannedRequest,construction:1,drives:1,gears:1});
    assert.equal(live.calls[0].text.format.schema.properties.concepts.items.properties.mounts,undefined);
    const selected=planned.data.concepts[0].selection;
    assert.equal((await live.post({...review,selection:selected},'')).status,401);
    assert.equal((await live.post({...review,selection:'bad'})).status,400);
    assert.equal(live.calls.length,1);
    assert.equal((await live.post({...review,selection:selected})).data.section,'Entry');
    const {data}=await e.post(review);
    assert.equal(data.section,'Entry');
    assert.equal(e.calls[1].store,false);
    assert.equal(e.calls[1].input[0].content.filter(c=>c.type==='input_image').length,3);
    assert.equal(data.concept.sketch.ops.length,8);
    assert.deepEqual(data.concept.sketch.ops.slice(0,2),first.sketch.ops.slice(0,2));
    assert.ok(e.support.readSelection(data.concept.selection,review.prompt,undefined,'fixture-secret'));
    assert.ok(e.support.readSelection(first.selection,review.prompt,undefined,'fixture-secret'));
    assert.equal((await e.post(review)).data.reason,'review-invalid');
    assert.equal((await e.post(review)).data.reason,'review-invalid');
});
test('the three-view review needs a click and keeps the first option selected',async()=>{
    const original={...planFixture,selection:'fixture-original'};
    const c=client('design',[{...planAnswer,concepts:[original]},
        {source:'openai',critique:'The roof needs depth.',section:'Entry',concept:{...original,selection:'second'}}],[],[],true);
    // Public clients have the designer but no mechanical pilot.
    c.window.StudForgeStructure={inspect:()=>({groups:1})};
    c.sf.pieceImages={preview:m=>m.reverseStudy?'rear':m.cutaway?'top':'front'};
    let seed=0;
    const generate=c.sf.generator.generateFromPrompt;
    c.sf.generator.generateFromPrompt=(...args)=>({...generate(...args),bricks:Array(80).fill({partId:String(++seed)})});
    c.sf.ai.start('custom','A stone chapel');
    c.dialog.querySelector('.sfconcept-custom').listeners.click();
    await settle();
    const cards=c.dialog.querySelector('.sfconcept-cards');
    cards.children[0].listeners.click();
    const study=c.dialog.querySelector('.sf-study');
    assert.equal(study.hidden,false);
    assert.equal(c.requests.length,1);
    await study.querySelector('button').listeners.click();
    assert.deepEqual(c.requests[1].views,['front','rear','top']);
    assert.equal(c.requests[0].construction,undefined);
    assert.equal(c.requests[0].plan,1);
    assert.equal(cards.children.length,2);
    assert.equal(cards.children[0].attributes['aria-pressed'],'true');
    assert.equal(c.forged.length,0);
    await study.querySelector('button').listeners.click();
    assert.equal(c.requests.length,2);
});

test('specialty parts appear in signed previews, stay in the detail pass and use bounded catalog footprints',async()=>{
    const request={mode:'concepts',...vocab,prompt:'an arched chapel',shaped:true,catalogDraft:1};
    const part={op:'part',id:'3659',color:'RED',x:3,y:13,z:3,rotY:1};
    const response=p=>({concepts:[{...concept,sketch:{...sketch,ops:[...sketch.ops,p]}}]});
    const e=endpoint([response({...part,links:[[1,2,3]]}),{ops:[{...sketch.ops[0],y0:16,y1:16}]}],'preview');
    const result=await e.post(request);
    const draft=result.data.concepts[0];
    assert.deepEqual(draft.sketch.ops.at(-1),part);
    const final=await e.post({...request,mode:'blueprint',selection:draft.selection,detailOnly:true,parts:[...vocab.parts,{id:'3659',name:'Arch',w:1,l:4,hp:3}]});
    assert.deepEqual(final.data.blueprint.ops[3],part);
    for(const bad of [{id:'3001'},{x:7},{x:1.5},{rotY:4},{y:47},{y:0},{z:8},{id:'__proto__'}]){
        const invalid=endpoint([response({...part,...bad})],'preview');
        assert.equal((await invalid.post(request)).data.reason,'concept-invalid');
    }
    const prod=endpoint([response(part),response(part)],'production');
    assert.deepEqual((await prod.post(request)).data.concepts[0].sketch.ops.at(-1),part);
    assert.equal((await prod.post({...request,catalogDraft:0})).data.reason,'concept-invalid');
    assert.doesNotMatch(JSON.stringify(prod.calls[1].text.format.schema),/3659/);
});

test('the castle study compiles distinct connected models with clear openings and anchored feet',()=>{
    const c={console};
    c.window=c;vm.createContext(c);
    for(const file of ['colors','parts-catalog','bond','build-contacts','structure','articulation-core','mechanics',
        'forge-grid','forge-modules','brick-art','arena','design-options','blueprint','forge-builders','forge-builders-2',
        'forge-builders-3','models-db','generator','concept-core']) {
        vm.runInContext(fs.readFileSync('public/studforge/js/'+file+'.js','utf8'),c,{filename:file});
    }
    const generator=new c.BrickGenerator();
    assert.ok(fort.matches(fort.examplePrompt));
    assert.ok(fort.matches(fort.examplePrompt.replace('medieval','midevil')));
    assert.ok(!fort.matches('Castle and archers with a dragon sleeping in a room inside the wall.'));
    assert.ok(!fort.matches('a watchtower and a dragon without a wall'));
    const pilot=install(c);
    const [gable,battlements]=fort.studies(fort.examplePrompt);
    c.StudForgeFort=pilot;
    const only=pilot.options(generator,fort.examplePrompt,0,[gable,{...gable,scales:'GREEN'}]);
    assert.equal(only.length,1);
    assert.equal(only[0].model.concept.id,'planned-fort-v1');
    const bp=only[0].opts.blueprint;
    delete c.StudForgeFort;
    assert.equal(c.FORGE.blueprint.validate(bp).ok,false);
    c.StudForgeFort=pilot;
    assert.equal(c.FORGE.blueprint.validate({...bp,ops:bp.ops.concat(bp.ops)}).ok,false);
    assert.equal(c.FORGE.blueprint.validate({...bp,base:{...bp.base,w:1}}).ok,false);
    for(const [id,[,w,d,h]] of Object.entries(moduleFrom('src/lib/studforge/concepts.ts').draftParts)){
        const part=c.LEGO_PARTS[id];
        assert.deepEqual([part.width,part.length,Math.round(part.height/.4)],[w,d,h]);
    }
    const shapes=new Set();
    for(const style of [gable,battlements])for(const crossing of fort.fields.crossing)for(const pose of fort.fields.pose) {
        const {opts,model,faults}=pilot.build(generator,fort.examplePrompt,0,{...style,crossing,pose});
        assert.equal(faults.length,0,JSON.stringify(faults));
        assert.equal(model.repairs?.length||0,0);
        const checks=c.StudForgeStructure.inspect(model);
        assert.equal(checks.groups,1);
        assert.equal(checks.loose+checks.balance,0);
        assert.ok(checks.checks.length<40);
        assert.ok(model.bricks.every(b=>b.fp.x0>=0&&b.fp.z0>=0&&b.fp.x0+b.fp.w<=40&&b.fp.z0+b.fp.l<=20));
        const occupied=(x,z,y)=>model.bricks.some(({fp:f})=>x>=f.x0&&x<f.x0+f.w&&z>=f.z0&&z<f.z0+f.l&&y>=f.y0&&y<f.y0+f.hp);
        for(let z=0;z<20;z++)assert.ok(!occupied(25,z,9));
        for(let y=5;y<19;y++)assert.ok(!occupied(7,7,y));
        for(const x of [22,28])for(const z of [7,11])assert.ok(occupied(x,z,20)&&occupied(x,z,21));
        const fingerprint=m=>JSON.stringify(m.bricks.map(b=>[b.partId,b.x,b.y,b.z,b.rotY]));
        shapes.add(fingerprint(model));
        assert.equal(fingerprint(generator.generateFromPrompt(fort.examplePrompt,0,JSON.parse(JSON.stringify(opts))))===fingerprint(model),true);
    }
    assert.equal(shapes.size,8);
});

test('designer login unlocks concept and detail requests with a scoped cookie', async () => {
    const auth = moduleFrom('src/app/api/studforge/auth/route.ts', undefined, offline);
    const url = 'https://example.test/api/studforge/auth';
    const login = password => auth.POST(new NextRequest(url, {
        method: 'POST', body: JSON.stringify({ password }),
    }));
    const extra = { ...sketch.ops[0], y0: 13, y1: 15 };
    const e = endpoint([{ concepts: [concept] }, { name: concept.name, description: concept.description, ops: [extra] }]);
    const request = { prompt: 'a red and white bird', ...vocab, mode: 'concepts', shaped: true };
    assert.equal((await e.post(request, '')).status, 401);
    assert.equal((await login('incorrect')).status, 401);
    assert.equal(e.calls.length, 0);

    const session = await login(testPassword);
    assert.equal(session.status, 200);
    const token = session.cookies.get(gate.AI_COOKIE);
    assert.ok(token.httpOnly && token.secure);
    assert.equal(token.path, '/api/studforge');
    const cookie = token.name + '=' + token.value;
    const planned = await e.post(request, cookie);
    assert.equal(planned.status, 200);
    const detail = { ...request, mode: 'blueprint', detailOnly: true, selection: planned.data.concepts[0].selection };
    const built = await e.post(detail, cookie);
    assert.deepEqual(built.data.blueprint.ops, [...sketch.ops, extra]);

    const logout = await auth.DELETE(new NextRequest(url, { method: 'DELETE', headers: { cookie } }));
    assert.equal(logout.cookies.get(gate.AI_COOKIE).maxAge, 0);
    assert.equal((await e.post(detail, '')).status, 401);
    assert.equal(e.calls.length, 2);
});

test('a free design is capped on the server and needs the flag, the table and the same origin', async () => {
    const env = { STUDFORGE_OPENAI_API_KEY: 'fixture-secret', STUDFORGE_AI_PASSWORD: testPassword, STUDFORGE_AI_FREE_DAILY: '5', NODE_ENV: 'test' };
    const db = new DatabaseSync(':memory:');
    const q = async (sql, ...params) => db.prepare(sql).all(...params.map(String));
    const origin = 'https://example.test';
    const modules = { ...offline, '@/lib/studforge/site': { database: () => ({ q, origin, token: 'fixture' }) } };
    const url = origin + '/api/studforge/auth';
    const ask = (from, flags = env) => moduleFrom('src/app/api/studforge/auth/route.ts', undefined, modules, 'test', flags)
        .POST(new NextRequest(url, { method: 'POST', headers: { origin: from, 'x-forwarded-for': '192.0.2.1' }, body: '{"free":true}' }));
    assert.equal((await ask(origin)).status, 503); // no migration
    db.exec(fs.readFileSync(path.join(root, 'db/studforge/d1/0017_site.sql'), 'utf8'));
    assert.equal((await ask(origin, { ...env, STUDFORGE_AI_FREE_DAILY: undefined })).status, 403);
    assert.equal((await ask('https://elsewhere.test')).status, 403);
    const granted = await ask(origin);
    assert.equal(granted.status, 200);
    const pass = granted.cookies.get(gate.FREE_COOKIE);
    assert.ok(pass.httpOnly && pass.secure);
    assert.equal(gate.tokenValid(pass.value), false);
    assert.equal((await ask(origin)).status, 429);
    const e = endpoint([], 'test', modules, env), cookie = pass.name + '=' + pass.value;
    // An invalid body still spends one request, so a pass can never cost more than its limit.
    for (let i = 0; i < allowance.callsPerDesign; i++) assert.equal((await e.post({}, cookie)).status, 400);
    assert.equal((await e.post({}, cookie)).status, 401);
    db.close();
});

test('only opted-in preview concepts request fittings and reserve their positions in the detail pass',async()=>{
    const panel={kind:'panel',x:4,y:1,z:5,color:'RED'};
    const mounts=[{...panel,matrix:[0],links:[[0,0,0]]},{...panel,x:9},{...panel,kind:'axle'},{...panel,z:5.5}];
    const answer={concepts:[{...concept,mounts}]};
    const extra={...sketch.ops[0],x0:4,x1:4,z0:4,z1:4,y0:13,y1:13};
    const request={prompt:'a friendly robot',...vocab,shaped:true,shells:true,construction:1,mode:'concepts'};
    const e=endpoint([answer,{name:'Hawk',description:'Raised',ops:[extra]}],'preview');
    const planned=await e.post(request);
    assert.equal(planned.status,200);
    const choice=planned.data.concepts[0];
    assert.deepEqual(choice.mounts,[panel]);
    const schema=e.calls[0].text.format.schema.properties.concepts.items;
    assert.ok(schema.required.includes('mounts'));
    assert.equal(schema.properties.mounts.items.additionalProperties,false);
    assert.match(JSON.stringify(e.calls[0]),/two half pins/);
    const selected=await e.post({...request,mode:'blueprint',selection:choice.selection,detailOnly:true});
    assert.deepEqual(selected.data.blueprint.ops,[...sketch.ops,extra]);
    assert.match(JSON.stringify(e.calls[1]),/reserved mounts/);
    assert.equal(e.calls.length,2);
    for(const [env,construction] of [['preview',0],['production',1],['test',1]]){
        const old=endpoint([answer],env);
        const output=await old.post({...request,construction});
        assert.equal(output.data.concepts[0].mounts,undefined);
        assert.equal(old.calls[0].text.format.schema.properties.concepts.items.properties.mounts,undefined);
    }
});

test('only opted-in previews can sign a drive seat and protect the frame during detailing',async()=>{
    const {blueprint,mounts}=gearbox();
    const m=mounts[0],colors=[...vocab.colors,'DARK_GREY','BLUE','ORANGE'];
    const sketch={base:blueprint.base,ops:blueprint.ops};
    const answer={concepts:[{...concept,name:blueprint.name,description:blueprint.description,sketch,
        mounts:[{...m,matrix:[1],links:[0],axleId:'invalid'}]}]};
    const request={...vocab,colors,mode:'concepts',prompt:'a workshop gearbox',shaped:true,shells:true,construction:1,drives:1};
    const detail={op:'box',color:'WHITE',x0:5,x1:6,z0:5,z1:6,y0:14,y1:14};
    const e=endpoint([answer,{name:blueprint.name,description:blueprint.description,ops:[detail]}],'preview');
    const planned=await e.post(request);
    const selected=planned.data.concepts[0];
    assert.deepEqual(selected.mounts,mounts);
    const items=e.calls[0].text.format.schema.properties.concepts.items.properties.mounts.items;
    assert.deepEqual(items.anyOf[1].properties.depth.enum,[4,6,8]);
    assert.equal(items.anyOf[1].additionalProperties,false);
    assert.match(e.calls[0].instructions,/two aligned bearings/);
    const built=await e.post({...request,mode:'blueprint',selection:selected.selection,detailOnly:true});
    assert.equal(built.data.blueprint.ops.length,sketch.ops.length+1);
    assert.match(e.calls[1].instructions,/Preserve the reserved crank/);
    assert.doesNotMatch(JSON.stringify(e.calls[1]),/axleId/);
    for(const env of ['preview','production']){
        const old=endpoint([answer],env);
        const output=await old.post({...request,drives:env==='production'?1:0});
        assert.equal(output.data.concepts[0].mounts?.length||0,0);
        assert.doesNotMatch(JSON.stringify(old.calls[0].text.format.schema),/crank/);
    }
    for(const mutation of [{x:8},{y:5},{z:7},{depth:5},{depth:4.5},{color:'UNLISTED'}]){
        assert.equal(e.support.mountRequests([{...m,...mutation}],colors,sketch.base,true).length,0);
    }
    assert.equal(e.support.mountRequests([m,m],colors,sketch.base,true).length,0);
});

test('only opted-in previews accept a known gear train and preserve it during detailing',async()=>{
    const {blueprint,mounts}=gearTrain('idler');
    const m=mounts[0],colors=[...vocab.colors,'DARK_GREY','BLUE','ORANGE'];
    const sketch={base:blueprint.base,ops:blueprint.ops};
    const answer={concepts:[{...concept,name:blueprint.name,description:blueprint.description,sketch,
        mounts:[{...m,factors:[999],members:[0,1],axleId:'invalid'}]}]};
    const request={...vocab,colors,mode:'concepts',prompt:'working idler gear',shaped:true,shells:true,construction:1,drives:1,gears:1};
    const detail={op:'box',color:'WHITE',x0:5,x1:6,z0:5,z1:6,y0:14,y1:14};
    const e=endpoint([answer,{name:blueprint.name,description:blueprint.description,ops:[detail]}],'preview');
    const planned=await e.post(request),selected=planned.data.concepts[0];
    assert.deepEqual(selected.mounts,mounts);
    const items=e.calls[0].text.format.schema.properties.concepts.items.properties.mounts.items;
    assert.deepEqual(items.anyOf[2].properties.train.enum,['reduction','equal','speedup','idler']);
    assert.equal(items.anyOf[2].additionalProperties,false);
    assert.match(e.calls[0].instructions,/8 drives 24 drives 8/);
    const built=await e.post({...request,mode:'blueprint',selection:selected.selection,detailOnly:true});
    assert.equal(built.data.blueprint.ops.length,sketch.ops.length+1);
    assert.match(e.calls[1].instructions,/Preserve the reserved gear train/);
    assert.doesNotMatch(JSON.stringify(e.calls[1]),/axleId/);
    for(const [env,flags] of [['production',{}],['preview',{gears:0}],['preview',{drives:0}],['preview',{construction:0}]]){
        const old=endpoint([answer],env);
        const output=await old.post({...request,...flags});
        assert.equal(output.data.concepts[0].mounts?.length||0,0);
        assert.doesNotMatch(JSON.stringify(old.calls[0].text.format.schema),/idler/);
    }
    for(const mutation of [{x:8},{y:5},{z:10},{depth:4},{train:'fake'},{color:'UNLISTED'}]){
        assert.equal(e.support.mountRequests([{...m,...mutation}],colors,sketch.base,true,true).length,0);
    }
    assert.equal(e.support.mountRequests([m,m],colors,sketch.base,true,true).length,0);
});

test('shape-aware custom designs append details to the verified draft without regenerating the structure', async () => {
    const design={...concept,sketch:{...sketch,ops:[{...sketch.ops[0],op:'oval'},{...sketch.ops[1],op:'taper'},sketch.ops[2]]}};
    const extra={...sketch.ops[0],x0:4,x1:4,z0:4,z1:4,y0:13,y1:13};
    const e=endpoint([{concepts:[design]}, {name:'Hawk',description:'Raised',ops:[extra]},
        {name:'Repaint',ops:[{...sketch.ops[0],x0:0,x1:9,z0:0,z1:7,y1:20}]}]);
    assert.ok(!e.support.schoolReference('Highlands Hawks in Arizona'));
    const request={prompt:'Highlands mascot collage', ...vocab};
    const planned=await e.post({...request,mode:'concepts',shaped:true});
    assert.match(planned.data.referenceImage,/^data:image\/png;base64,/);
    const png=Buffer.from(planned.data.referenceImage.split(',')[1],'base64');
    assert.equal(png.readUInt32BE(16),720);
    assert.equal(png.readUInt32BE(20),720);
    assert.match(e.calls[0].input[0].content[1].text,/right-pointing/);
    const selected={...request,mode:'blueprint',detailOnly:true,selection:planned.data.concepts[0].selection};
    const built=await e.post(selected);
    assert.deepEqual(built.data.blueprint.ops,[...design.sketch.ops,extra]);
    assert.deepEqual(built.data.blueprint.base,sketch.base);
    assert.match(e.calls[1].input[0].content[1].text,/only additional detailing/);
    assert.match(e.calls[1].input[0].content[1].text,/JSON/);
    const { format }=e.calls[1].text;
    assert.equal(format.type,'json_schema');
    assert.equal(format.strict,true);
    assert.equal(format.schema.properties.base,undefined,'approved geometry cannot be replaced');
    assert.ok(format.schema.properties.ops.items.anyOf.some(branch=>branch.properties.op.const==='part'));
    assert.equal((await e.post(selected)).data.reason,'concept-drift');
});

test('official named mascot is imaged; approved sketch is bound into the subsequent design request', async () => {
    const e = endpoint([{ identity: 'Generic eagle', referenceStatus: 'imagined', concepts: [concept] }, { name: concept.name, description: concept.description, ...sketch }]);
    const planned = await e.post({ mode: 'concepts', prompt, ...vocab });
    assert.equal(planned.data.referenceStatus, 'image');
    assert.match(planned.data.identity, /Highlands Hawks/);
    assert.ok(planned.data.sources.every(s => s.url.startsWith('https://highlands.smsd.org/')));
    assert.equal(e.calls.length, 1, 'planning must not request the full build yet');
    assert.ok(e.calls[0].input[0].content[0].image_url.startsWith('data:image/png;base64,'));
    assert.equal(e.calls[0].model,'gpt-6.3-astra');
    assert.equal(e.calls[0].store,false);
    assert.equal(e.calls[0].tools,undefined);
    const format = e.calls[0].text.format;
    assert.equal(format.type, 'json_schema');
    assert.deepEqual(format.schema.properties.concepts.items.properties.sketch.properties.ops.items.anyOf.map(s => s.properties.op.const), ['box', 'slab']);
    assert.deepEqual(format.schema.properties.concepts.items.properties.sketch.properties.base.properties.color.enum, vocab.colors);
    assert.equal(format.schema.additionalProperties, false);
    assert.equal(format.strict,true);
    assert.match(e.calls[0].input[0].content[1].text, /red shirt with white H/);
    const built = await e.post({ mode: 'blueprint', prompt, ...vocab, selection: planned.data.concepts[0].selection });
    assert.equal(built.data.source, 'openai');
    assert.match(e.calls[1].input[0].content[1].text, /APPROVED CONCEPT/);
    assert.deepEqual(built.data.blueprint.ops, sketch.ops);
});

test('structured module options become validated engine params, with no arbitrary fields', async () => {
    const e=endpoint([{name:'A tower',base:sketch.base,ops:[{
        op:'module',id:'example',x:2,z:2,y:1,
        options:[{name:'width',value:4},{name:'arbitrary',value:'no'}],
    }]}]);
    const modules=[{id:'example',params:['x','z','y','width'].map(id=>({id,type:'int'}))}];
    const response=await e.post({mode:'blueprint',prompt:'a tower',...vocab,modules});
    assert.deepEqual(response.data.blueprint.ops,[{op:'module',id:'example',params:{x:2,z:2,y:1,width:4}}]);
    const format=e.calls[0].text.format;
    assert.equal(format.type,'json_schema');
    assert.ok(format.schema.properties.base);
});

test('named subject never quietly substitutes a generic model; fabricated sources are dropped', async () => {
    const e = endpoint([{ raw: { requiresReference: true, identity: 'Generic bird', sources: [{ title: 'Fake school', url: 'https://madeup.example/logo' }], concepts: [concept] } }]);
    const result = await e.post({ mode: 'concepts', prompt: 'Westchester School mascot in Ohio', ...vocab });
    assert.equal(result.data.referenceStatus, 'unresolved');
    assert.deepEqual(result.data.concepts, []);
    assert.ok(e.calls[0].tools.some(t => t.type === 'web_search'));
    assert.deepEqual(e.calls[0].include,['web_search_call.action.sources']);
});

test('concept drift and forged/reused approvals are rejected', async () => {
    const changed = { ...sketch, base: { ...sketch.base, w: 14 } };
    const e = endpoint([{ concepts: [concept] }, { name: 'Changed design', ...changed }]);
    const plan = await e.post({ mode: 'concepts', prompt: 'a friendly robot', ...vocab });
    const drift = await e.post({ mode: 'blueprint', prompt: 'a friendly robot', ...vocab, selection: plan.data.concepts[0].selection });
    assert.equal(drift.data.reason, 'concept-drift');
    const reused = await e.post({ mode: 'blueprint', prompt: 'a dinosaur', ...vocab, selection: plan.data.concepts[0].selection });
    assert.equal(reused.status, 400);
    assert.equal(e.support.readSelection(plan.data.concepts[0].selection + 'x', 'a friendly robot', undefined, 'fixture-secret'), null);
    assert.equal(e.support.followsSelection({ ...sketch, ops: [...sketch.ops, { op: 'box', x0: 0, x1: 9, z0: 0, z1: 7, color: 'RED', y0: 1, y1: 12 }] }, concept), false, 'giant later fills must not repaint or surround the approved structure');
    assert.equal(e.support.followsSelection({ ...sketch, ops: [...sketch.ops, { op: 'box', x0: 4, x1: 4, z0: 5, z1: 5, color: 'RED', y0: 9, y1: 9 }] }, concept), true, 'small facial/marking details remain allowed');
});

test('source-only references are honest and user images are bound to approval', async () => {
    const source = { title: 'Official school', url: 'https://school.example/mascot' };
    const e = endpoint([{ raw: { requiresReference: true, sources: [source], concepts: [concept] }, sources: [source] }, { concepts: [concept] }]);
    const sourced = await e.post({ mode: 'concepts', prompt: 'Westchester School mascot', ...vocab });
    assert.equal(sourced.data.referenceStatus, 'sources');
    assert.match(sourced.data.message, /unconfirmed/);
    const image = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUg==';
    const imaged = await e.post({ mode: 'concepts', prompt: 'Westchester School mascot', referenceImage: image, ...vocab });
    assert.equal(imaged.data.referenceStatus, 'image');
    assert.equal(e.support.readSelection(imaged.data.concepts[0].selection, 'Westchester School mascot', undefined, 'fixture-secret'), null);
});

test('actual search results remain source references even when AI omits JSON source list', async () => {
    const source = { title: 'Official school', url: 'https://school.example/mascot' };
    const e = endpoint([{ raw: { requiresReference: true, concepts: [concept] }, sources: [source] }]);
    const result = await e.post({ mode: 'concepts', prompt: 'Westchester School mascot', ...vocab });
    assert.equal(result.data.referenceStatus, 'sources');
    assert.deepEqual(result.data.sources, [source]);
});

test('user-uploaded mascot image takes priority without claiming it is the official school logo', async () => {
    const e = endpoint([{ concepts: [concept] }]);
    const image = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUg==';
    const result = await e.post({ mode: 'concepts', prompt, referenceImage: image, ...vocab });
    const content = e.calls[0].input[0].content;
    assert.equal(content[0].image_url, image);
    assert.equal(content[0].type, 'input_image');
    assert.match(content[1].text, /user-selected real visual reference/);
    assert.doesNotMatch(content[1].text, /attached image is rasterized/);
    assert.doesNotMatch(content[1].text, /red shirt with white H/);
    assert.equal(result.data.referenceImage, null);
});

test('malformed, truncated, refused and invalid concept answers produce distinct safe errors', async () => {
    const responses = [
        {response:{status:'completed',output:[{type:'message',content:[{type:'output_text',text:'Not JSON'}]}]}},
        {response:{status:'incomplete',incomplete_details:{reason:'max_output_tokens'},output:[]}},
        {response:{status:'completed',output:[{type:'message',content:[{type:'refusal',refusal:'Declined'}]}]}},
        { concepts: [{ ...concept, sketch: { ...sketch, ops: sketch.ops.map(o => ({ ...o, color: 'UNKNOWN_COLOR' })) } }] },
    ];
    const total = responses.length, e = endpoint(responses);
    const reasons = [];
    for (let i = 0; i < total; i++) reasons.push((await e.post({ mode: 'concepts', prompt, ...vocab })).data.reason);
    assert.deepEqual(reasons, ['concept-malformed', 'concept-truncated', 'concept-refused', 'concept-invalid']);
});

test('documented enum case deviations normalize while 32-op practical cap leaves detail budget', async () => {
    const lower = { ...concept, sketch: { base: { ...sketch.base, color: 'light_grey' }, ops: sketch.ops.map(o => ({ ...o, op: 'Box', color: o.color.toLowerCase() })) } };
    const thirtyTwo = { ...concept, sketch: { ...sketch, ops: Array.from({ length: 32 }, (_, i) => sketch.ops[i % 3]) } };
    const tooMany = { ...concept, sketch: { ...sketch, ops: [...thirtyTwo.sketch.ops, sketch.ops[0]] } };
    const e = endpoint([{ concepts: [lower] }, { concepts: [thirtyTwo] }, { concepts: [tooMany] }]);
    const first = await e.post({ mode: 'concepts', prompt, ...vocab });
    assert.deepEqual(first.data.concepts[0].sketch, sketch);
    const valid = await e.post({ mode: 'concepts', prompt, ...vocab }); assert.equal(valid.data.concepts[0].sketch.ops.length, 32);
    const invalid = await e.post({ mode: 'concepts', prompt, ...vocab }); assert.equal(invalid.data.reason, 'concept-invalid');
});

test('approved structure equality ignores object property order but preserves values and operation order', () => {
    const support = moduleFrom('src/lib/studforge/concepts.ts', async () => { throw new Error('no network expected'); });
    const reordered = { base: { color: sketch.base.color, d: sketch.base.d, w: sketch.base.w }, ops: sketch.ops.map(op => Object.fromEntries(Object.entries(op).reverse())) };
    assert.equal(support.followsSelection(reordered, concept), true);
    assert.equal(support.followsSelection({ ...reordered, ops: [{ ...reordered.ops[0], x0: 4 }, ...reordered.ops.slice(1)] }, concept), false);
    assert.equal(support.followsSelection({ ...reordered, ops: [{ ...reordered.ops[0], color: 'WHITE' }, ...reordered.ops.slice(1)] }, concept), false);
    assert.equal(support.followsSelection({ ...reordered, ops: [...reordered.ops].reverse() }, concept), false);
});

test('flat mosaic refinement preserves every exposed approved color, including raised H details', () => {
    const support = moduleFrom('src/lib/studforge/concepts.ts', async () => { throw new Error('no network expected'); });
    const rect = (x0,x1,z0,z1,color,y=1) => ({op:'box',x0,x1,z0,z1,y0:y,y1:y,color});
    const mosaic = { id:'mosaic', name:'Hawks shirt H', description:'White H on a red shirt', features:['Red shirt','White H'], sketch:{base:{w:10,d:10,color:'BLACK'},ops:[rect(0,9,0,9,'WHITE'),rect(2,7,2,8,'RED'),rect(3,3,3,7,'WHITE'),rect(6,6,3,7,'WHITE'),rect(3,6,5,5,'WHITE')]} };
    const original = JSON.stringify(mosaic);
    assert.equal(support.followsSelection(mosaic.sketch,mosaic),true,'untouched mosaic remains approved');
    assert.equal(support.followsSelection({...mosaic.sketch,ops:[...mosaic.sketch.ops,rect(2,2,2,2,'RED',2),rect(3,3,3,4,'WHITE',2)]},mosaic),true,'raised red shirt and white H details keep their original top colors');
    assert.equal(support.followsSelection({...mosaic.sketch,ops:[...mosaic.sketch.ops,rect(2,4,3,6,'WHITE',2)]},mosaic),false,'a raised white rectangle must not cover red cells even if it meets old volume allowance');
    assert.equal(JSON.stringify(mosaic),original,'color checking never mutates the approved mosaic');
    assert.equal(support.followsSelection({...sketch,ops:[...sketch.ops,rect(4,4,5,5,'RED',9)]},concept),true,'upright models retain their small marking allowance');
});

test('signed flat mascot mosaic builds its exact approved recipe without another upstream call', async () => {
    const rect=(x0,x1,z0,z1,color)=>({op:'box',x0,x1,z0,z1,y0:1,y1:1,color});
    const flat={...concept,name:'Approved Hawks mosaic',sketch:{base:{w:10,d:10,color:'LIGHT_GREY'},ops:[rect(0,9,0,9,'WHITE'),rect(2,7,2,8,'RED'),rect(3,3,3,7,'WHITE'),rect(6,6,3,7,'WHITE'),rect(3,6,5,5,'WHITE')]}};
    const dimensional=await endpoint([{concepts:[flat]}]).post({mode:'concepts',shaped:true,prompt,...vocab});
    assert.equal(dimensional.data.reason,'concept-invalid');
    const e=endpoint([{concepts:[flat]}]),plan=await e.post({mode:'concepts',prompt,...vocab});
    assert.equal(e.calls.length,1);
    const built=await e.post({mode:'blueprint',prompt,...vocab,selection:plan.data.concepts[0].selection});
    assert.equal(built.status,200); assert.equal(built.data.approvedMosaic,true);
    assert.deepEqual(built.data.blueprint.base,flat.sketch.base);
    assert.deepEqual(built.data.blueprint.ops,flat.sketch.ops);
    assert.equal(e.calls.length,1,'approved flat artwork must not be redesigned upstream');
    const unsigned=await e.post({mode:'blueprint',prompt,...vocab}); assert.equal(unsigned.status,400);
    const forged=await e.post({mode:'blueprint',prompt,...vocab,selection:plan.data.concepts[0].selection+'x'}); assert.equal(forged.status,400);
    assert.equal(e.calls.length,1,'missing or forged approvals cannot reach upstream generation');
});

function client(mode, answers, faults = [], draftFaults = [], photo = false) {
    class Element {
        constructor(tag) { this.tag = tag; this.children = []; this.listeners = {}; this.attributes = {}; this.value = ''; this.open = false; this.classList = { add() {}, remove() {} }; }
        setAttribute(k, v) { this.attributes[k] = v; }
        addEventListener(k, cb) { this.listeners[k] = cb; }
        appendChild(c) { c.parentNode = this; this.children.push(c); return c; }
        insertBefore(c, before) { c.parentNode = this; const index = this.children.indexOf(before); if (index < 0) this.children.push(c); else this.children.splice(index, 0, c); return c; }
        replaceChildren() { this.children = []; }
        querySelector(s) { this.selectors ||= {}; if (!this.selectors[s]) { this.selectors[s] = new Element(s); this.appendChild(this.selectors[s]); } return this.selectors[s]; }
        querySelectorAll(s) { return s === 'button' ? this.children.filter(c => c.tag === 'button') : []; }
        get childElementCount() { return this.children.length; }
        getContext() { return {putImageData() {}}; }
        toDataURL() { return "data:image/png;base64,UkVGRVJFTkNF"; }
        showModal() { this.open = true; }
        close() { this.open = false; }
        focus() {}
        remove() {}
    }
    const body = new Element('body'), head = new Element('head'), btn = new Element('button'), input = new Element('input'), events = {}, requests = [], forged = [];
    input.value = prompt;
    const sf = { engine: 'quick', state: { prompt: 'existing kit', variant: 0 }, promptInput: input, model: {}, generator: { generateFromPrompt: (_prompt, _variant, opts) => ({ kind: 'blueprint', bricks: Array(80).fill({}), anchor: (opts.previewConcept ? draftFaults.shift() : faults.shift()) || {}, warnings: [] }) }, forge: (...args) => { forged.push(args); return {}; }, setPrompt: p => input.value = p, setEngine(id) { this.engine = id; }, registerEngine: () => ({ setLocked() {} }), on() {}, toast() {} };
    const document = { head, body, createElement: tag => new Element(tag), createTextNode: s => s, getElementById: id => id === 'btn-generate' ? btn : id === 'model-desc' ? null : new Element(id), addEventListener: (name, cb) => events[name] = cb };
    const context = { document, console, requestAnimationFrame:cb=>setImmediate(cb),setTimeout, clearTimeout, AbortController, localStorage: { getItem: () => mode, setItem() {} }, fetch: async (url, options) => { requests.push(JSON.parse(options.body)); return { ok: true, status: 200, json: async () => answers.shift() }; }, window: { studForge: sf, LEGO_COLORS: { RED: { hex: '#ff0000' }, WHITE: { hex: '#ffffff' }, LIGHT_GREY: { hex: '#aabbcc' } }, FORGE: { blueprint: { validate: bp => ({ ok: true, bp }), vocab: () => vocab } } } };
    if (photo) {
        context.URL={createObjectURL:()=> 'blob:photo',revokeObjectURL(){}};
        context.window.StudForgeArt={decode:async()=>({width:1,height:1}),school:()=>false,artwork:()=>false,concepts:()=>[]};
        context.window.StudForgeDesign={canSuggest:()=>false};
    }
    vm.createContext(context);
    vm.runInContext(fs.readFileSync(path.join(root, 'public/studforge/js/concept-core.js'), 'utf8'), context);
    vm.runInContext(fs.readFileSync(path.join(root, 'public/studforge/js/idea-ai.js'), 'utf8'), context);
    return { dialog: body.children[0], requests, forged, events, input, sf, button: btn, window:context.window };
}
// Each progress stage waits 20ms so it can paint, and one pass has up to two of them.
const settle = async () => { for (let n = 0; n < 5; n++) { for (let i = 0; i < 8; i++) await new Promise(resolve => setImmediate(resolve)); await new Promise(resolve => setTimeout(resolve, 25)); } };
function clickGenerate(c) { let stopped = false; c.events.click({ target: { closest: () => true }, stopImmediatePropagation() { stopped = true; }, preventDefault() {} }); return stopped; }
const planAnswer = { source: 'openai', identity: 'Highlands Hawks', referenceStatus: 'image', concepts: [{ ...concept, selection: 'signed-fixture' }], sources: [] };
const buildAnswer = { source: 'openai', blueprint: { name: concept.name, ...sketch } };

test('the chosen AI castle plan builds the inspected local recipe without asking for a rewrite', async()=>{
    const plans=fort.studies(fort.examplePrompt);
    const c=client('design',[{source:'openai',plans,concepts:[]}],[],[],true);
    c.sf.pieceImages={preview:()=> 'data:image/png;base64,AA=='};
    c.window.StudForgeTechniques={};
    c.window.StudForgeFort=install(c.window);
    c.sf.ai.start('custom',fort.examplePrompt);
    c.dialog.querySelector('.sfconcept-custom').listeners.click();
    await settle();
    assert.equal(c.requests[0].fortress,1);
    assert.equal(c.requests[0].plan,1);
    assert.equal(c.requests[0].catalogDraft,1);
    const cards=c.dialog.querySelector('.sfconcept-cards');
    assert.equal(cards.children.length,2);
    assert.equal(c.forged.length,0);
    cards.children[1].listeners.click();
    const buttons=c.dialog.querySelector('.sf-study').querySelector('.sf-study-changes');
    assert.equal(buttons.children.length,3);
    await buttons.children[2].listeners.click();
    assert.equal(cards.children.length,3);
    assert.equal(cards.children[1].attributes['aria-pressed'],'true');
    await buttons.children[2].listeners.click();
    assert.equal(cards.children.length,3);
    await c.dialog.querySelector('.sfconcept-build').listeners.click();
    assert.equal(c.requests.length,1);
    assert.equal(c.forged.length,1);
    assert.deepEqual(c.forged[0][2].blueprint.ops[0].params,plans[1]);
    assert.equal(c.forged[0][2].concept.id,'planned-fort-v1');
});

test('detail collisions require a new click to keep the approved connectors, with no extra request',async()=>{
    const mounts=[{kind:'panel',x:4,y:1,z:5,color:'RED'}];
    const c=client('design',[{...planAnswer,concepts:[{...planAnswer.concepts[0],mounts}]},buildAnswer]);
    c.window.StudForgeTechniques={requests:list=>list,prepare:async()=>true};
    const generate=c.sf.generator.generateFromPrompt;
    c.sf.generator.generateFromPrompt=(prompt,variant,opts)=>{
        const draft=generate(prompt,variant,opts);
        if(opts.previewConcept&&opts.mounts?.length)draft.fittings={assemblies:mounts};
        return draft;
    };
    clickGenerate(c);await settle();
    assert.equal(c.requests[0].construction,1);
    const card=c.dialog.querySelector('.sfconcept-cards').children[0];
    assert.ok(card.children.some(el=>el.textContent?.includes('Two-pin tile')));
    card.listeners.click();
    const build=c.dialog.querySelector('.sfconcept-build');
    await build.listeners.click();await settle();
    assert.equal(c.forged.length,0);
    assert.equal(build.textContent,'Build draft as shown');
    await build.listeners.click();await settle();
    assert.equal(c.forged.length,1);
    assert.deepEqual(c.forged[0][2].mounts,mounts);
    assert.equal(c.requests.length,2);
});

test('a photo stays local through selection and mosaic preview, and only goes to a requested 3D design', async () => {
    const c=client('off',[planAnswer,buildAnswer],[],[],true);
    c.sf.ai.start('photo');
    const field=c.dialog.querySelector('input'), local=c.dialog.querySelector('.sfconcept-instant');
    assert.ok(local.disabled);
    field.files=[{type:'image/png',size:128}];
    await field.listeners.change();
    assert.equal(local.disabled,false);
    assert.equal(c.requests.length,0);
    local.listeners.click(); await settle();
    assert.equal(c.requests.length,0);
    const generate=c.dialog.querySelector('.sfconcept-custom');
    assert.equal(generate.hidden,true);
    c.sf.ai.start('custom','a brick tower');
    field.files=[{type:'image/png',size:128}];
    await field.listeners.change();
    assert.equal(c.requests.length,0);
    assert.equal(generate.hidden,false);
    generate.listeners.click(); await settle();
    assert.equal(c.requests.length,1);
    assert.equal(c.requests[0].mode,'concepts');
    assert.equal(c.requests[0].shaped,true);
    assert.equal(c.requests[0].referenceImage,'data:image/png;base64,UkVGRVJFTkNF');
    c.dialog.querySelector('.sfconcept-cards').children[0].listeners.click();
    await c.dialog.querySelector('.sfconcept-build').listeners.click();
    assert.equal(c.requests[1].referenceImage,c.requests[0].referenceImage);
    assert.equal(c.forged.length,1);
    c.sf.ai.start('local','no local match');
    assert.equal(c.requests.length,2);
    assert.equal(c.dialog.querySelector('input').value,'');
});

test('client waits for concept selection, then builds exactly that choice; Quick remains accessible', async () => {
    const c = client('design', [planAnswer, buildAnswer]);
    assert.equal(clickGenerate(c), true); await settle();
    assert.equal(c.forged.length, 0);
    const cards = c.dialog.querySelector('.sfconcept-cards'), build = c.dialog.querySelector('.sfconcept-build');
    assert.equal(build.disabled, true);
    cards.children[0].listeners.click(); assert.equal(build.disabled, false);
    await build.listeners.click();
    assert.equal(c.forged.length, 1);
    assert.equal(c.requests[1].selection, 'signed-fixture');
    assert.equal(c.requests[1].detailOnly,true);
    assert.equal(c.forged[0][2].concept.identity, 'Highlands Hawks');
    assert.equal(c.dialog.open, false);
    const quick = client('off', []); assert.equal(clickGenerate(quick), false); assert.equal(quick.requests.length, 0);
    assert.equal(quick.button.textContent, 'QUICK BUILD');
});

test('a failed detail request offers the approved draft only after a second click', async () => {
    const c=client('design',[planAnswer,{source:'local',reason:'timeout'}]);
    clickGenerate(c); await settle();
    c.dialog.querySelector('.sfconcept-cards').children[0].listeners.click();
    const build=c.dialog.querySelector('.sfconcept-build');
    await build.listeners.click();
    assert.equal(c.forged.length,0);
    assert.equal(build.textContent,'Build draft as shown');
    await build.listeners.click();
    assert.equal(c.requests.length,2);
    assert.equal(c.forged.length,1);
    assert.deepEqual(c.forged[0][2].blueprint.ops,sketch.ops);
});

test('client keeps current kit on AI failure and attempts one measured assembly repair', async () => {
    const unavailable = client('design', [{ source: 'local', reason: 'upstream' }]); clickGenerate(unavailable); await settle();
    assert.equal(unavailable.forged.length, 0);
    assert.match(unavailable.dialog.querySelector('.sfconcept-status').textContent, /current kit/);
    const repair = client('design', [planAnswer, buildAnswer, buildAnswer], [{ struts: 8, maxStrut: 16 }, {}]); clickGenerate(repair); await settle();
    repair.dialog.querySelector('.sfconcept-cards').children[0].listeners.click(); await repair.dialog.querySelector('.sfconcept-build').listeners.click();
    assert.equal(repair.forged.length, 1);
    assert.equal(repair.requests.length, 3);
    assert.match(repair.requests[2].correction, /8 rescue supports/);
    assert.ok(repair.requests[2].previousBlueprint);
});

test('closing a pending chooser or revising prompt cannot build a stale concept', async () => {
    const c = client('design', [planAnswer, buildAnswer]); clickGenerate(c); await settle();
    c.dialog.querySelector('.sfconcept-cards').children[0].listeners.click();
    c.dialog.querySelector('textarea').value = 'a different idea'; c.dialog.querySelector('textarea').listeners.input();
    assert.equal(c.dialog.querySelector('.sfconcept-build').disabled, true);
    await c.dialog.querySelector('.sfconcept-build').listeners.click(); assert.equal(c.forged.length, 0);
    c.dialog.querySelector('.sfconcept-close').listeners.click(); assert.equal(c.dialog.open, false);
});

test('floating structural sketches cannot become enabled choices and get one preflight repair', async () => {
    const c = client('design', [planAnswer, planAnswer], [], [{ struts: 3 }, { struts: 2 }]);
    clickGenerate(c); await settle();
    assert.equal(c.requests.length, 2);
    assert.match(c.requests[1].correction, /3 rescue supports/);
    assert.equal(c.dialog.querySelector('.sfconcept-cards').childElementCount, 0);
    assert.equal(c.dialog.querySelector('.sfconcept-build').disabled, true);
    assert.equal(c.forged.length, 0);
    assert.match(c.dialog.querySelector('.sfconcept-status').textContent, /still need refinement/);
    const details = c.dialog.children.find(child => child.className === 'sfconcept-checks');
    assert.equal(details.hidden, false);
    assert.match(details.children[1].children[0].textContent, /Option 1: 2 extra supports needed/);
    assert.match(c.requests[1].correction, /missingFromY/);
    assert.match(c.requests[1].correction, /VERTICAL backing panel does not support/);
});

test('architectural previews negotiate shell support, sign the voids and retain the interior in detailing', async () => {
    const wall={op:'oval',x0:0,x1:17,z0:0,z1:13,y0:1,y1:9,color:'RED',hollow:true};
    const stage={op:'box',x0:7,x1:10,z0:3,z1:5,y0:1,y1:2,color:'RED'};
    const roof={op:'ovaldeck',x0:0,x1:17,z0:0,z1:13,y:10,color:'WHITE'};
    const layout={base:{w:18,d:14,color:'LIGHT_GREY'},ops:[stage,wall,roof]};
    const design={...concept,name:'Concert Hall',sketch:layout};
    const detail={...stage,x0:8,x1:9,y0:3,y1:3};
    const fill={...stage,x0:5,x1:12,z0:4,z1:9,y0:1,y1:9,color:'RED'};
    const e=endpoint([{concepts:[design]}, {name:'Stage',ops:[detail]}, {name:'Infill',ops:[fill]}]);
    const opts={...vocab,prompt:'02 Arena in London',shells:true};
    const result=await e.post({...opts,mode:'concepts',shaped:true});
    assert.deepEqual(result.data.concepts[0].sketch,layout);
    const schema=e.calls[0].text.format.schema.properties.concepts.items.properties.sketch.properties;
    const checkForms=({ops})=>{
        const forms=Object.fromEntries(ops.items.anyOf.map(f=>[f.properties.op.const,f]));
        for(const k of ['box','oval']) assert.ok(forms[k].required.includes('hollow'));
        assert.ok(forms.ovaldeck.required.includes('y'));
        assert.equal(forms.taper.properties.hollow,undefined);
    };
    checkForms(schema);
    assert.match(e.calls[0].instructions,/concentric hollow seating/);
    const approve={...opts,mode:'blueprint',selection:result.data.concepts[0].selection,detailOnly:true};
    const built=await e.post(approve);
    assert.deepEqual(built.data.blueprint.ops,[stage,wall,roof,detail]);
    checkForms(e.calls[1].text.format.schema.properties);
    assert.equal((await e.post(approve)).data.reason,'concept-drift');
    for(const op of ['box','oval']) {
        const sketch={...layout,ops:[stage,{...wall,op},roof]};
        assert.equal(e.support.followsSelection({...layout,ops:[...sketch.ops,fill]}, {...design,sketch}),false);
    }
    const old=endpoint([{concepts:[design]}]);
    assert.equal((await old.post({...opts,mode:'concepts',shaped:true,shells:false})).data.reason,'concept-invalid');
    assert.equal(JSON.stringify(old.calls[0].text.format.schema).includes('ovaldeck'),false);
});

test('a solid venue gets one measured repair before approval, without changing a saved kit', async () => {
    const c=client('design',[planAnswer,planAnswer]);
    c.input.value='02 Arena in London';
    const dense={op:'box',x0:0,x1:17,z0:0,z1:13,y0:1,y1:8};
    c.sf.generator.generateFromPrompt=prompt=>({kind:'blueprint',prompt,blueprint:{ops:[dense]},
        bricks:[{fp:{x0:0,z0:0,y0:1,w:18,l:14,hp:8}},...Array(20).fill({})]});
    clickGenerate(c); await settle();
    assert.equal(c.requests.length,2);
    assert.equal(c.requests[0].shells,true);
    assert.match(c.requests[1].correction,/Solid interior at y=1\.\.8/);
    assert.equal(c.dialog.querySelector('.sfconcept-cards').childElementCount,0);
    assert.equal(c.forged.length,0);
});

test('AI generation bypasses available local matches and exposes only the current task', async()=>{
    const c=client('off',[planAnswer,buildAnswer],[],[],true);
    const find = selector=>c.dialog.querySelector(selector);
    c.window.StudForgeDesign.canSuggest=()=>true;
    c.sf.ai.generate('red dragon');
    assert.equal(c.dialog.attributes['data-stage'],'generating');
    assert.ok(find('.sfconcept-fields').hidden && find('.sfconcept-actions').hidden);
    assert.equal(c.requests[0].mode,'concepts');
    await settle();
    assert.equal(c.dialog.attributes['data-stage'],'review');
    assert.ok(find('.sfconcept-build').hidden);
    assert.ok(find('.sfconcept-instant').hidden && find('.sfconcept-custom').hidden);
    find('.sfconcept-cards').children[0].listeners.click();
    assert.equal(find('.sfconcept-build').hidden,false);
    find('.sfconcept-edit').listeners.click();
    assert.equal(c.dialog.attributes['data-stage'],'edit');
    assert.equal(find('textarea').value,'red dragon');
    assert.ok(find('.sfconcept-build').hidden && find('.sfconcept-instant').hidden);
    assert.equal(find('.sfconcept-custom').hidden,false);
    assert.equal(c.requests.length,1);
    assert.equal(c.forged.length,0);
});

test('a closed AI request cannot show a stale choice or replace the active model', async()=>{
    const c=client('design',[planAnswer]);
    c.sf.ai.generate('a medieval tower');
    c.dialog.querySelector('.sfconcept-close').listeners.click();
    c.sf.ai.start('custom','another idea');
    await settle();
    assert.equal(c.dialog.attributes['data-stage'],'edit');
    assert.equal(c.dialog.querySelector('textarea').value,'another idea');
    assert.equal(c.dialog.querySelector('.sfconcept-cards').childElementCount,0);
    assert.equal(c.forged.length,0);
});
