import {blank, checkCollection, inventoryCatalog, importCSV, exportCSV} from '../js/collection-core.mjs?v=3';
import {binKey, clubStock, example, frequency, explore, examplesFor, plan, pickList, suggest, surplusFile} from './core.mjs';
import {scanner} from './scanner.mjs';
import {guide, activities, packing} from './guide.mjs';

const $=s=>document.querySelector(s);
const e=v=>String(v).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt=n=>n.toLocaleString('en-US');
const button=(action,name,arg='',cls='outline')=>`<button type="button" data-do="${action}" data-key="${e(arg)}" class="${cls}">${name}</button>`;
const space=$('#space'), dialog=$('#detail');
const say=(message='')=>{$('#notice').textContent=message;};
const show=(html)=>{
  $('#panel').innerHTML=html;
  if(!dialog.open)dialog.showModal();
  dialog.scrollTop=0;
};
const tabs={bin:'Our bin',build:'Build together',data:'Data detectives',missions:'Challenges'};
let catalog,stats,scan,searchIndex,mode='home',tab='bin',stock=blank(),selected=[],undo=null;
let anyColor=false,limit=10,chosen=0,raw=null,volatile=false,changeId=0;
let report,overview,team;
const sample=()=>mode==='demo';
const read=()=>localStorage.getItem(binKey);
function load(){
  let text;
  try{text=read();}catch{volatile=true;text=null;}
  const saved=text?checkCollection(JSON.parse(text),catalog):blank();
  if(saved.copies.length || saved.lots.some(r=>r.sale||r.bin))throw Error('Invalid club file. No changes saved.');
  raw=text;return saved;
}
function resetPlan(){
  selected=[];team=null;trials=[];limit=10;chosen=0;
}
function commit(next,message,stamp=null,revert=false){
  checkCollection(next,catalog);
  if(!sample()&&!volatile){
    if(read()!==raw)throw Error('Another tab changed the club bin. Reload before counting more.');
    const text=JSON.stringify(next);
    try{localStorage.setItem(binKey,text);}catch{throw Error('Device storage is full. Download a CSV before continuing.');}
    raw=text;
  }
  undo=revert?null:{stock,stamp};
  stock=next;resetPlan();changeId++;
  tab='bin';dialog.close();draw();say(message);
}
function switchTo(next){
  if(!scan)return;
  if(volatile && mode==='real' && stock.lots.length && !confirm('Temporary counts will be lost. Leave without saving a CSV?'))return;
  const current=next==='demo'?example(catalog):load();
  changeId++;mode=next;stock=current;undo=null;tab='bin';scan.reset(sample());resetPlan();
  draw();window.scrollTo(0,0);
}
function download(text,name){
  const a=document.createElement('a');
  a.href=URL.createObjectURL(new Blob([text],{type:'text/plain;charset=utf-8'}));
  a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),2000);
}
const dot=hex=>`<i class="dot" style="--color:${/^#[0-9a-f]{6}$/i.test(hex)?hex:'#a1a6b0'}"></i>`;
// Draw a local schematic only for unambiguous rectangular parts.
function diagram(name,hex){
  const match=/^(Brick|Plate|Tile) (\d+) x (\d+)$/.exec(name);
  if(!match || !/^#[0-9a-f]{6}$/i.test(hex))return dot(hex);
  const [,kind,a,b]=match,xCount=+b,yCount=+a;
  if(xCount>10||yCount>6)return dot(hex);
  const h=kind==='Brick'?10:4,w=xCount*10,d=yCount*10;
  let studs='';
  if(kind!=='Tile')for(let i=0;i<xCount;i++)for(let j=0;j<yCount;j++)
    studs+=`<ellipse cx="${(i+.5)*10+(j+.5)*5}" cy="${(yCount-j-.5)*6}" rx="3.4" ry="2.25" fill="${hex}" stroke="#111" stroke-opacity=".36" stroke-width=".65"/>`;
  return `<svg aria-hidden="true" width="46" height="39" viewBox="-1 -2 ${w+d/2+2} ${h+d*.6+4}" fill="${hex}">
    <path d="M0 ${d*.6}l${d/2} ${-d*.6}h${w}v${h}l${-d/2} ${d*.6}H0Z" stroke="#0003"/>
    <path d="M0 ${d*.6}h${w}v${h}H0Z" fill="#0002"/>
    <path d="M${w} ${d*.6}l${d/2} ${-d*.6}v${h}l${-d/2} ${d*.6}Z" fill="#0004"/>${studs}</svg>`;
}
let trials=[];
function results(){
  const latest=trials.at(-1);
  if(!latest)return 'Predict a color, then draw from the bin.';
  const count=trials.filter(t=>t.shade===latest.shade).length;
  const chance=100*latest.qty/report.total;
  return `<b>${dot(latest.hex)} ${e(latest.shade)} · ${fmt(count)} of ${fmt(trials.length)} draws</b>
    <small>${(count/trials.length*100).toFixed(1)}% observed · ${chance.toFixed(1)}% expected for this color</small>
    <div class="trail">${trials.slice(-20).map(t=>dot(t.hex)).join('')}</div>`;
}
function roll(n){
  if(n===0)trials=[];
  for(let i=0;i<n;i++){
    let k=Math.random()*report.total;
    const picked=report.colors.find(color=>(k-=color.qty)<0);
    trials.push(picked);
  }
  $('#trials').innerHTML=results();
}
function item(key,shape=false){
  const {name,shade,part,hex}=catalog.item(key);
  return `<span class="part">${diagram(name,shape?'#a1a6b0':hex)}<span><b>${e(name)}</b><small>${shape?'All colors':e(shade)} · ${e(part)}</small></span></span>`;
}
function search(q){
  const words=q.trim().toLowerCase().split(/\s+/);
  if(!words[0])return [];
  searchIndex??=catalog.index.keys.map(k=>{
    const x=catalog.item(k);
    return [x.part,x.name,x.shade,x.color].join(' ').toLowerCase();
  });
  const first=[],rest=[];
  searchIndex.forEach((text,i)=>{
    if(words.every(w=>text.includes(w)))(text.startsWith(words[0]+' ')?first:rest).push(catalog.index.keys[i]);
  });
  return first.concat(rest);
}
function landing(){
  return `<section class="hero"><div><div class="tag">Schools & nonprofit clubs · Free</div>
  <h1>One bin.<br>A whole <em>club.</em></h1>
  <p>Turn a bucket of loose bricks into a team challenge. Count your pieces, hunt for unusual finds and see what you can build together.</p>
  <div class="actions">${button('real',stock.lots.length?'Open our club bin →':'Start a club bin →','','primary')}${button('demo','Try 63 sample pieces')}</div>
  <small>One shared device. No student accounts. Photos stay on the device.</small></div>
  <div class="art"><img src="/studforge/story/2.webp" alt="A brick robot hovering over a tub of colorful parts"><span>45 min <b>per meeting</b></span></div></section>
  <section class="steps"><article><strong>01</strong><h2>Sort & scan</h2><p>Photograph one layer of bricks. Work in pairs to check the matches.</p></article>
  <article><strong>02</strong><h2>Play detective</h2><p>See how often each piece appears across ${fmt(stats.count)} set inventories. Can you find one that appears in just three?</p></article>
  <article><strong>03</strong><h2>Build in teams</h2><p>Plan projects without counting a brick twice. Or try a bridge challenge with just six bricks.</p></article></section>
  <section class="ribbon"><div><h2>Leading your first meeting?</h2><p>Get the starter bin checklist, an eight-week plan and printable challenges.</p></div>
  ${button('guide','Get the guide ↗','','primary')}</section>`;
}
function inventory(){
  return `<section class="card"><div class="row"><h2>Count your pieces</h2>${undo?button('undo','Undo last change'):''}</div>
    <p>Use one layer on plain paper. Keep faces, names and school details out of the photo. Check the suggestions together.</p>
    <div class="actions">${button('scan','Scan bricks →','','primary')}${button('add','Add by hand')}${button('csv','Import CSV')}
      ${stock.lots.length?button('download','Save CSV'):''}</div>
    <small>Only add uncounted loose pieces. Export a copy before clearing browser data or changing devices.</small></section>
    <section class="card"><div class="row"><h2>Piece list</h2><small>${fmt(stock.lots.length)} rows</small></div>
    ${stock.lots.length?`<input type="search" id="filter" aria-label="Filter the bin" placeholder="Find a piece by name, number or color">
    <div id="rows">${binRows('')}</div>`:'<p>No bricks counted yet. Try five pieces first, then swap who checks the photo.</p>'}</section>`;
}
function binRows(q){
  const rows=stock.lots.map(({key,qty,condition},i)=>({key,i,qty,condition})).filter(({key})=>{
    const {name,part,shade}=catalog.item(key);
    return [name,part,shade].join(' ').toLowerCase().includes(q.toLowerCase().trim());
  });
  return rows.slice(0,limit).map(({key,i,qty,condition})=>`<div class="line">${item(key)}<small>${condition}</small><b>× ${fmt(qty)}</b>${button('edit','Edit',i)}</div>`).join('')+
    (rows.length>limit?button('moreRows','Show more'):rows.length?'':'<p>No pieces match that filter.</p>');
}
function build(){
  const {left,ready,choices,goals}=team;
  const picks=suggest(team,catalog);
  return `<section class="card"><div class="row"><h2>Team table</h2><strong>${fmt(left)} pieces left</strong></div>
    <p>Choose one project per team. Each pick uses exact parts and colors and reduces the supply for the next team. Planning never changes your counts.</p>
    ${goals.map((v,i)=>`<div class="line"><b>Team ${i+1}</b><span>${e(v.name)}<small>${fmt(v.units)} pieces</small></span>${button('picked','List',v.id)}${button('release','Return',i)}</div>`).join('')}
    ${!goals.length && picks.length>1?`<div class="ribbon"><div><b>Build these together · ${picks.length} teams</b><p>${picks.map(v=>e(v.name)).join(' + ')}</p></div>${button('suggest','Assign together','','primary')}</div>`:''}
    <small>Plans last for this visit. Changing inventory clears the table.</small></section>
    <section class="card"><h2>${ready.length?fmt(ready.length)+' complete matches':'Closest matches'}</h2>
    <p>Catalog sets with at least six pieces, including figures. Compare the inventory lists with your bricks. Some sets have no 3D model or instructions here.</p>
    ${!ready.length?`<div class="ribbon"><div><b>Design your own build</b><p>Use the pieces you have to solve a challenge.</p></div>${button('missions','Try a challenge')}</div>`:''}
    ${choices.length?'<input id="findBuild" type="search" placeholder="Search matches by set name or number" aria-label="Search matches">':''}
    <div id="results">${builds('')}</div></section>`;
}
function builds(q){
  const rows=team.choices.filter(({v})=>(v.number+' '+v.name).toLowerCase().includes(q.trim().toLowerCase()));
  return rows.slice(0,limit).map(({v,have})=>`<div class="line"><span><b>${e(v.name)}</b><small>#${e(v.number)} · v${v.version} · ${fmt(have)} of ${fmt(v.units)}</small></span>
    ${button('list','See parts',v.id)}${have===v.units?button('choose','Assign →',v.id,'primary'):`<b>${fmt(v.units-have)} short</b>`}</div>`).join('')+
    (rows.length>limit?button('moreBuilds','More matches'):rows.length?'':'<p>No matching inventory. Try another search or add pieces.</p>');
}
function data(){
  const top=report.colors[0];
  return `<div class="twocol"><section class="card"><div class="tag">01 / Probability</div><h2>Draw a color</h2>
    <p>Close your eyes and pick one piece. Which color is most likely? Predict first, then reveal the counts.</p>
    ${report.total?`<div class="sim"><div id="trials" aria-live="polite">${results()}</div><div class="actions">${button('roll','Draw 1',1,'primary')}${button('roll','Draw 10',10)}${button('roll','Reset',0)}</div>
    <small>Each virtual draw returns the piece to the bin. The dots show the last 20 draws.</small></div>`:''}
    <details><summary>Show the color chart</summary>${report.colors.map(({shade,qty,hex})=>`<div class="bar">${dot(hex)}<span>${e(shade)}</span><progress value="${qty}" max="${report.total}"></progress><b>${fmt(qty)}</b></div>`).join('')||'<p>Add some pieces first.</p>'}
    ${top?`<p>${e(top.shade)} accounts for ${fmt(top.qty)} of ${fmt(report.total)} pieces (${(100*top.qty/report.total).toFixed(1)}%). Put the piece back and try ten times.</p>`:''}</details></section>
    <section class="card"><div class="tag">02 / Frequency</div><h2>Spot the unusual piece</h2><p>Which of these pieces appears in the fewest sets? Change how you count colors and compare the ranking.</p>
    <div class="actions">${button('exact','Exact color','',anyColor?'outline':'primary')}${button('any','All colors','',anyColor?'primary':'outline')}</div>
    <small>Distinct sets out of ${fmt(stats.count)} in this catalog. Versions count once. Frequency here does not measure price or worldwide rarity.</small>
    ${report.parts.slice(0,limit).map(({key,qty,sets})=>`<button data-do="examples" data-key="${e(key)}" class="line">${item(key,anyColor)}<span>× ${fmt(qty)}</span><b>${sets?fmt(sets)+' sets':'Unranked'} ↗</b></button>`).join('')||'<p>Add some pieces first.</p>'}
    ${report.parts.length>limit?button('more','More pieces'):''}</section></div>`;
}
function draw(){
  say();
  if(mode==='home'){space.innerHTML=landing();return;}
  team??=plan(stock,catalog,selected);
  report=explore(stock,catalog,stats,anyColor);
  space.innerHTML=`<div class="row heading"><div><div class="tag">${sample()?'Sample · changes are temporary':volatile?'Temporary bin · save CSV before leaving':'Club inventory · this browser only'}</div>
    <h1>${sample()?'Practice bin':'Our club bin'}</h1></div>
    <div class="actions">${sample()?button('real','Switch to club bin'):button('demo','Try sample')}${button('home','Home')}</div></div>
    <div class="stats">${[[report.total,'Pieces'],[report.colors.length,'Colors'],[team.ready.length,'Builds available'],[team.goals.length,'Teams planned']].map(([n,t])=>`<div><strong>${fmt(n)}</strong> ${t}</div>`).join('')}</div>
    <nav aria-label="Club activities">${Object.entries(tabs).map(([key,title])=>`<button data-do="${key}" aria-pressed="${tab===key}">${title}</button>`).join('')}</nav>
    ${{bin:inventory,build,data,missions:()=>activities(chosen,report)}[tab]()}`;
}
function counts(key,index){
  const lot=stock.lots[index];
  show(`<h2>${lot?'Edit count':'Add pieces'}</h2>${item(key)}
    <form id="count" data-key="${e(key)}" data-index="${index}">
    <label>Quantity<input required type="number" name="qty" inputmode="numeric" min="${lot?0:1}" max="1000000" value="${lot?.qty??1}"></label>
    <p>${lot?'Set to zero to remove this row.':'Add only uncounted pieces. We record them as used.'}</p>
    <button class="primary">Save count</button></form>`);
}
function handoff(){
  const lots=new Map();
  for(const {key,qty} of team.free.lots)if(key.startsWith('p:'))lots.set(key,(lots.get(key)||0)+qty);
  show(`<h2>Leader surplus review</h2><p>Only include donated spares the organization authorizes you to release. Keep pieces for future builds. Assigned pieces and figures are excluded.</p>
    <p>Take the file to the test marketplace on an adult device. This creates no offer, credit, payment or shipment.</p>
    ${lots.size?`<form id="spares"><button class="primary">Download selected spares</button>
    ${[...lots].map(([key,n])=>`<label class="line">${item(key)}<b>of ${fmt(n)}</b><input aria-label="Spare count for ${e(key)}" name="${e(key)}" type="number" required min="0" max="${n}" value="0"></label>`).join('')}
    <button class="primary">Download selected spares</button></form>`:'<p>No unassigned parts available.</p>'}`);
}
function run(action,key){
  if(Object.hasOwn(tabs,action)){tab=action;limit=10;draw();return;}
  switch(action){
    case 'home':case 'real':case 'demo':return switchTo(action);
    case 'pack':return show(packing());
    case 'guide':return show(guide(mode==='real' && stock.lots.length>0));
    case 'print':return window.print();
    case 'close':return dialog.close();
    case 'spares':if(mode==='real'&&team)return handoff();return;
    case 'clear':
      if(mode!=='real')return;
      if(confirm('Clear this club bin from this browser? Save a CSV first to keep your counts.')){
        commit(blank(),'Club bin cleared.');undo=null;scan.reset(false,true);draw();say('Club bin cleared.');
      }return;
    case 'undo':{
      const {stock:before,stamp}=undo;
      commit(before,'Last change undone.',null,true);
      if(stamp)scan.forget(stamp);return;
    }
    case 'add':return show(`<h2>Find a piece</h2><input id="search" type="search" placeholder="Try 3001 red or brick 2 x 4" aria-label="Search parts" autofocus><div id="found"></div>`);
    case 'count':return counts(key,-1);
    case 'edit':return counts(stock.lots[key].key,key);
    case 'csv':return $('#csv').click();
    case 'merge':{
      if(!overview||overview.id!==changeId)return;
      commit(overview.stock,'CSV added.');overview=null;return;
    }
    case 'scan':return scan.open(sample());
    case 'download':return download(exportCSV(stock.lots),sample()?'sample-bricks.csv':'club-bin.csv');
    case 'suggest':{
      const picks=suggest(team,catalog).map(v=>v.id);
      team=plan(stock,catalog,picks);selected=picks;limit=10;draw();say('Projects assigned. Open each list to gather pieces.');return;
    }
    case 'choose':case 'release':{
      const picks=action==='choose'?[...selected,key]:selected.filter((_,i)=>i!==Number(key));
      team=plan(stock,catalog,picks);selected=picks;limit=10;draw();
      say(action==='choose'?'Team added. The matches below use only the remaining pieces.':'Pieces returned to the table.');return;
    }
    case 'list':case 'picked':{
      const v=catalog.manifest(key);
      const list=pickList(catalog,team.free,key);
      return show(`<h2>${e(v.name)}</h2><p>#${e(v.number)} · ${v.units} pieces · Inventory v${v.version}</p>
        ${button('print','Print checklist')}
        ${list.map(({key,qty,missing})=>`<label class="line"><input type="checkbox">${item(key)}<b>× ${qty}</b>${action==='list'&&missing?`<strong>${missing} short</strong>`:''}</label>`).join('')}`);
    }
    case 'roll':return roll(Number(key));
    case 'any':case 'exact':anyColor=action==='any';limit=10;return draw();
    case 'examples':{
      const sets=examplesFor(catalog,key,anyColor);
      return show(`<h2>Where does it appear?</h2>${item(key,anyColor)}<p>${fmt(stats.sets(key,anyColor))} distinct sets in this catalog. Up to five examples below.</p>
      ${sets.map(({name,number,year})=>`<div class="line"><span>${e(name)}<small>#${e(number)}</small></span><b>${year}</b></div>`).join('')}`);
    }
    case 'challenge':chosen=Number(key);return draw();
    case 'moreRows':limit+=35;$('#rows').innerHTML=binRows($('#filter').value);return;
    case 'moreBuilds':limit+=25;$('#results').innerHTML=builds($('#findBuild').value);return;
    case 'more':limit+=25;return draw();
  }
}
function error(err){
  if(dialog.open){
    $('#panel .warn')?.remove();
    $('#panel').insertAdjacentHTML('afterbegin',`<p role="alert" class="warn">${e(err.message)}</p>`);
    dialog.scrollTop=0;
  }else {say(err.message);$('#notice').scrollIntoView({block:'nearest'});}
}
document.addEventListener('click',ev=>{
  const target=ev.target.closest('[data-do]');
  if(!target)return;
  try{run(target.dataset.do,target.dataset.key);}catch(err){error(err);}
});
document.addEventListener('input',({target:t})=>{
  if(t.id==='search')$('#found').innerHTML=search(t.value).slice(0,24).map(key=>`<button class="line" data-do="count" data-key="${e(key)}">${item(key)} +</button>`).join('')||'<p>Try a different number or color.</p>';
  if(t.id==='filter'){limit=10;$('#rows').innerHTML=binRows(t.value);}
  if(t.id==='findBuild'){limit=10;$('#results').innerHTML=builds(t.value);}
});
dialog.addEventListener('submit',ev=>{
  ev.preventDefault();
  try{
    const form=ev.target;
    if(form.id==='count'){
      const {key,index}=form.dataset,qty=form.elements.qty.valueAsNumber;
      if(index==='-1')commit(clubStock(catalog,[{key,qty,condition:'used',sale:0}],stock),'Pieces added.');
      else{
        const draft=structuredClone(stock);
        draft.lots[index].qty=qty;
        if(!qty)draft.lots.splice(index,1);
        commit(draft,'Count updated.');
      }
    }else if(form.id==='spares'){
      const rows=[...new FormData(form)].map(([k,v])=>[k,Number(v)]).filter(([,v])=>v);
      download(surplusFile(team.free,rows),'club-spares.txt');
    }
  }catch(err){error(err);}
});
$('#csv').onchange=async ev=>{
  const file=ev.target.files[0];ev.target.value='';
  if(!file)return;
  const id=changeId;
  try{
    if(file.size>3500000)throw Error('Use a loose pieces CSV under 3.5 MB.');
    const rows=importCSV(await file.text(),catalog);
    if(id!==changeId)return;
    overview={stock:clubStock(catalog,rows,stock),id};
    const total=rows.reduce((n,r)=>n+r.qty-r.sale,0);
    show(`<h2>Add ${fmt(total)} pieces?</h2><p>This adds available quantities to the current ${sample()?'sample':'club'} bin. Import only uncounted club stock. Leave reserved items out of your file. Listed quantities and locations are excluded.</p>${button('merge','Add to bin','','primary')}`);
  }catch(err){error(err);}
};

async function dataset(name){
  const r=await fetch('/studforge/data/collection/'+name+'.json.gz?v=20261228',{credentials:'omit'});
  if(!r.ok)throw Error('Check your connection and reload the catalog.');
  const blob=await r.blob(), header=new Uint8Array(await blob.slice(0,2).arrayBuffer());
  return header[0]===31&&header[1]===139?new Response(blob.stream().pipeThrough(new DecompressionStream('gzip'))).json():JSON.parse(await blob.text());
}
async function init(){
  catalog=inventoryCatalog(...await Promise.all(['catalog','manifests'].map(dataset)));
  stats=frequency(catalog);
  $('#date').textContent='· '+catalog.index.date;
  scan=scanner({catalog,item,search,e,save:(rows,stamp)=>commit(clubStock(catalog,rows,stock),'Batch saved.',stamp)});
  switchTo(location.hash==='#demo'?'demo':'home');
  if(location.hash==='#guide')run('guide');
}
init().catch(err=>{space.innerHTML='<h2>Unable to open the bin</h2><p>Your saved counts are unchanged. Reload to try again.</p>';error(err);});
