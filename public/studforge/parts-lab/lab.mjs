import {colors,templates,uses,interpret,screen,tips,bendLimit} from './design.mjs?v=2';
import {viewer} from './viewer.mjs?v=2';

const base='/studforge/parts-lab';
const app=document.querySelector('#app');
const $=s=>document.querySelector(s);
const clone=id=>$(id).content.cloneNode(true);
const date=stamp=>new Date(stamp*1000).toLocaleDateString('en-US',{month:'short',day:'numeric',year:'numeric'});
const cost=cents=>(cents/100).toLocaleString('en-US',{style:'currency',currency:'USD'});
const states={requested:'In review',quoted:'Quote ready',accepted:'Accepted',declined:'Declined',withdrawn:'Withdrawn'};
const desc=p=>p.shape==='Custom'?'Custom brief · '+p.color:p.shape==='Curve'?
  p.color+' curve · '+p.height+' mm high · Ø '+p.thickness+' mm · '+p.bend+' mm bend × '+p.turns+
  ' · '+tips[p.bottom]+' below, '+tips[p.top].toLowerCase()+' above':p.color+' '+p.shape.toLowerCase()+' · '+p.width+' × '+p.depth+' studs · '+p.height+' mm high';
const linkFor=ticket=>location.origin+base+'/quote#'+ticket;
const ticketId=()=>btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32)))).replaceAll('+','-').replaceAll('/','_').slice(0,43);
async function call(action,data={}) {
  const res=await fetch('/api/studforge/collection/parts',{method:'POST',cache:'no-store',redirect:'error',
    headers:{'Content-Type':'application/json','X-StudForge':'parts'},body:JSON.stringify({action,...data})});
  const json=await res.json().catch(()=>({error:'Quote service unavailable.'}));
  if(!res.ok)throw Error(json.error||'Please try again.');
  return json;
}
function add(container,tag,text,cls) {
  const el=document.createElement(tag);
  if(cls)el.className=cls;
  el.textContent=text;
  container.append(el);
  return el;
}
function bind(button,action,err){
  button.type='button';
  button.onclick=async()=>{
    button.disabled=true;
    if(err)err.textContent='';
    try{await action();}catch(e){if(err)err.textContent=e.message;}
    finally{button.disabled=false;}
  };
}
function stage(root){
  root.append(clone('#stage'));
  const view=viewer(root);
  return {...view,update(part){
    const custom=part.shape==='Custom';
    root.querySelector('.customBrief').hidden=!custom;
    root.querySelector('.stage').classList.toggle('briefOnly',custom);
    if(custom){view.set(null);return;}
    root.querySelector('.partName').textContent=part.shape;
    root.querySelector('.partSize').textContent=part.shape==='Curve'?part.height+' mm rise · Ø '+part.thickness+' mm':part.width*8+' × '+part.depth*8+' × '+part.height+' mm';
    root.querySelector('canvas')?.setAttribute('aria-label',desc(part)+'. Drag or use arrow keys to rotate.');
    view.set(part);
  }};
}
function privateLink(parent,url) {
  const area=add(parent,'section','','advice');
  add(area,'b','Private status link');
  add(area,'p','Save this link. Anyone who has it can view the design and respond to the quote.');
  const row=add(area,'div','','linkRow');
  const input=add(row,'input','');
  input.value=url;input.readOnly=true;input.setAttribute('aria-label','Private status link');
  input.onclick=()=>input.select();
  const copy=add(row,'button','Copy','outline');
  bind(copy,async()=>{try{await navigator.clipboard.writeText(url);copy.textContent='Copied';}
    catch{input.select();copy.textContent='Select & copy';}});
}
const icons={
  Curve:'M12 2V5C12 7 20 7 20 10S4 12 4 16S12 17 12 20V22M10 2H14M9 22H15',
  Custom:'M4 12H20M12 4V20',
  Arch:'M3 20V5H21V20H17V16C17 7 7 7 7 16V20Z',
  Bracket:'M4 3H8V16H21V20H4ZM8 6L18 16',
  Tray:'M3 7L12 3L21 7V16L12 21L3 16ZM3 7L12 12L21 7M12 12V21',
  Stand:'M3 4H21V8H3ZM9 8L6 17M15 8L18 17M3 17H21V21H3Z'
};
function designer(){
  app.replaceChildren(clone('#editor'));
  const preview=stage($('#preview')),description=$('#description'),dialog=$('#request');
  const shape=new URLSearchParams(location.search).get('shape');
  const named=Object.hasOwn(templates,shape);
  let part=interpret(named?templates[shape]:templates.Curve);
  let suggested=named?templates[shape]:'',selected=named,applied=suggested;
  description.value=suggested;
  description.placeholder='Try a long, winding neck connecting a minifigure torso to its head.';
  const ticket=ticketId();
  const error=$('#prompt .error'),feedback=$('#feedback');
  const sizes=$('#sizes');
  let lastShape='';
  let preferredBend=part.bend;
  function edit(key,value){
    if(key==='bend')preferredBend=value;
    part[key]=value;
    if(key!=='color')selected=true;
    // Keep example text in sync without ever rewriting a customer's brief.
    if(part.shape!=='Custom' && description.value===suggested && (suggested || selected)){
      suggested=part.shape==='Curve'?
        'A '+part.color.toLowerCase()+' curved connector, '+part.height+' mm tall and '+part.thickness+' mm thick, with '+
        part.turns+' bend'+(part.turns===1?'':'s')+', a '+tips[part.bottom].toLowerCase()+' below and a '+tips[part.top].toLowerCase()+' above.':
        'A '+part.color.toLowerCase()+' '+part.shape.toLowerCase()+', '+part.width+' × '+part.depth+' studs, '+part.height+' mm tall.';
      description.value=applied=suggested;
    }
    render();
  }
  const standard=[['width',4,16,'studs'],['depth',2,10,'studs'],['height',12,96,'mm']];
  const curve=[['height',36,120,'mm','Rise'],['thickness',4,10,'mm','Diameter'],['turns',1,4,'','Bends'],['bend',0,30,'mm','Offset']];
  function render() {
    const curved=part.shape==='Curve',custom=part.shape==='Custom';
    const dims=custom?[]:curved?curve:standard;
    if(lastShape!==part.shape){
      lastShape=part.shape;
      sizes.replaceChildren();
      sizes.parentElement.hidden=custom;
      $('#bendHint').hidden=true;
      $('#ends').hidden=!curved;
      document.querySelector('.under').hidden=custom;
      for(const [key,min,max,,name] of dims){
        const label=add(sizes,'label',name||key[0].toUpperCase()+key.slice(1));
        const slider=add(label,'input','');slider.type='range';slider.min=min;slider.max=max;slider.id=key;
        const out=add(label,'output','');out.id=key+'-out';out.htmlFor=key;
        slider.oninput=()=>edit(key,Number(slider.value));
      }
    }
    if(curved){
      const limit=bendLimit(part);
      $('#bend').max=limit;
      part.bend=Math.min(preferredBend??part.bend,limit);
      $('#bendHint').hidden=part.bend===(preferredBend??part.bend);
      for(const key of ['bottom','top'])$('#'+key).value=part[key];
    }
    for(const el of document.querySelectorAll('[data-shape]'))el.setAttribute('aria-pressed',el.dataset.shape===part.shape);
    for(const el of document.querySelectorAll('[data-color]'))el.setAttribute('aria-pressed',el.dataset.color===part.color);
    for(const [key,,,unit] of dims){
      $('#'+key).value=part[key];
      $('#'+key+'-out').textContent=part[key]+' '+unit;
    }
    $('#shade').textContent=part.color;
    preview.update(part);
  }
  for(const key of ['top','bottom']){
    const end=$('#'+key);
    for(const [id,name] of Object.entries(tips))end.add(new Option(name,id));
    end.onchange=()=>edit(key,end.value);
  }
  for(const [name,text] of Object.entries({...templates,Custom:''})){
    const b=add($('#shapes'),'button',name);
    b.dataset.shape=name;
    b.insertAdjacentHTML('afterbegin','<svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" aria-hidden="true"><path d="'+icons[name]+'"/></svg>');
    bind(b,()=>{
      if(description.value===suggested||!description.value.trim()){
        suggested=text;description.value=text;
      }
      part=name==='Custom'?{shape:name,color:part.color}:interpret(text);
      preferredBend=part.bend;
      selected=true;applied=description.value;feedback.textContent='';
      render();
    },error);
  }
  for(const [name,color] of Object.entries(colors)){
    const b=add($('#colors'),'button','');
    b.dataset.color=name;b.title=name;b.setAttribute('aria-label',name);
    b.style.backgroundColor=color;
    bind(b,()=>edit('color',name));
  }
  description.oninput=()=>{error.textContent='';feedback.textContent='';};
  function apply(){
    const text=description.value;
    screen(text);
    if(applied!==text){
      part=selected&&part.shape==='Custom'?part:interpret(text,selected?part:null);
      preferredBend=part.bend;
      applied=text;
    }
    feedback.textContent=part.shape==='Custom'?'We’ll review this brief by hand. No starter shape needed.':
      'Preview updated. Your full description goes with the quote.';
    render();
  }
  $('#prompt').onsubmit=e=>{
    e.preventDefault();
    try{error.textContent='';apply();}
    catch(ex){error.textContent=ex.message;}
  };
  uses.forEach(([use],i)=>$('#use').add(new Option(use,i)));
  const advice=()=>{
    const [,method,reason]=uses[$('#use').selectedIndex];
    $('#method').textContent=method+' recommended';$('#reason').textContent=reason;
  };
  $('#use').onchange=advice;
  bind($('#close'),()=>dialog.close());
  bind($('#continue'),()=>{
    if(!$('#prompt').reportValidity())return;
    apply();
    $('#summary').textContent=desc(part);
    $('#brief .error').textContent='';
    if(!dialog.dataset.opened)$('#use').selectedIndex=['Bracket','Curve'].includes(part.shape)?1:part.shape==='Stand'?4:0;
    dialog.dataset.opened='1';advice();dialog.showModal();
  },error);
  $('#brief').onsubmit=async e=>{
    e.preventDefault();
    const submit=$('#brief .primary');
    if(submit.disabled)return;
    submit.disabled=true;
    const warn=$('#brief .error');warn.textContent='';
    try{
      const {reference}=await call('request',{description:description.value,notes:$('#notes').value,quantity:Number($('#quantity').value),
        use:$('#use').selectedIndex,rights:$('#rights').checked,email:$('#email').value,part,ticket});
      dialog.close();preview.dispose();
      app.innerHTML='<div class="card receipt"><div class="eyebrow">Request received</div><h2></h2><p>No automatic email is sent. Keep your private link to check for a quote.</p></div>';
      const card=$('.receipt');
      $('h2').textContent=reference;
      privateLink(card,linkFor(ticket));
      add(card,'a','View request','primary').href=linkFor(ticket);
      add(card,'a','Design another part','textLink').href=base;
    }catch(ex){warn.textContent=ex.message;}
    finally{submit.disabled=false;}
  };
  render();
}

function detail(parent,item) {
  const {brief:b}=item;
  add(parent,'div',states[item.state]+' · '+date(item.created),'eyebrow');
  add(parent,'h2',item.reference);
  add(parent,'b',desc(b.part)+' · Qty '+b.quantity);
  add(parent,'p',b.description,'prose');
  if(b.notes)add(parent,'p',b.notes,'prose');
  const advice=add(parent,'section','','advice');
  add(advice,'b',b.purpose+' · '+b.method);
  add(advice,'p',b.reason);
}
function offer(parent,q){
  const box=add(parent,'section','','offer');
  if(q.state==='quoted'){
    add(box,'h3',cost(q.cents)+' · '+q.method);
    add(box,'span',q.days+' day lead time');
  }else add(box,'h3','Request declined');
  add(box,'p',q.message,'prose');
  add(box,'small',date(q.at));
}
async function customer(){
  const ticket=location.hash.slice(1);
  app.innerHTML='<div class="intro"><h1>Your request<span>.</span></h1></div><div class="layout"><div id="preview"></div><div class="card controls"></div></div>';
  const card=$('.controls');
  const view=stage($('#preview'));
  async function show(item){
    view.update(item.brief.part);
    card.replaceChildren();detail(card,item);
    if(item.latest)offer(card,item.latest);
    add(card,'p','Online payment is off. Accepting a quote records your interest. It won’t charge you or start production.');
    const error=add(card,'p','','error');error.role='alert';
    const act=async(action)=>{
      if(!confirm(action==='accept'?'Accept this quote without payment?':'Withdraw this request?'))return;
      await show(await call(action,{ticket,revision:item.revision}));
    };
    if(item.state==='quoted')bind(add(card,'button','Accept quote','primary'),()=>act('accept'),error);
    if(['quoted','requested','accepted'].includes(item.state))bind(add(card,'button','Withdraw request','textLink'),()=>act('withdraw'),error);
  }
  try{await show(await call('status',{ticket}));}
  catch(e){view.dispose();app.replaceChildren();add(app,'h2',e.message);add(app,'a','Return to Parts Lab','textLink').href=base;}
  window.addEventListener('hashchange',()=>location.reload());
}

async function desk(){
  let page=0,search='',filter='',preview,serial=0;
  function locked(message) {
    preview?.dispose();preview=null;
    app.innerHTML='<section class="card receipt"><div class="eyebrow">StudForge staff</div><h2>Quote desk</h2><p>Use your authorized My Brick Vault passkey.</p><button class="primary">Sign in with a passkey</button><p class="error" role="alert"></p></section>';
    const err=$('.error');err.textContent=message;
    bind($('.primary'),async()=>{
      const {accounts}=await import('../js/collection-store.mjs');
      await accounts().passkey('login');
      await refresh(true);
    },err);
  }
  async function refresh(attempted=false,select){
    const n=++serial;
    try{
      const data=await call('queue',{search,page,filter});
      if(n!==serial)return;
      preview?.dispose();preview=null;
      app.innerHTML='<div class="intro"><h1>Quote desk<span>.</span></h1><button id="signout" class="outline">Sign out</button></div>'+
        '<div class="desk"><div class="card queue"><form id="search"><input aria-label="Search requests" placeholder="Email, reference, shape" type="search"><select aria-label="Status"><option value="">All statuses</option></select><button class="outline">Search</button></form><p class="error" role="alert"></p><div id="items"></div><div class="row" id="pager"></div></div><section class="card review"></section></div>';
      bind($('#signout'),async()=>{
        const {accounts}=await import('../js/collection-store.mjs');
        await accounts().signOut();locked('');
      },$('.queue .error'));
      $('#search input').value=search;
      for(const [value,text] of Object.entries(states))$('#search select').add(new Option(text,value));
      $('#search select').value=filter;
      $('#search').onsubmit=e=>{e.preventDefault();search=$('#search input').value;filter=$('#search select').value;page=0;refresh();};
      $('#search select').onchange=()=>$('#search').requestSubmit();
      for(const row of data.items){
        const b=add($('#items'),'button','');
        b.dataset.ref=row.reference;
        add(b,'b',row.reference+' · '+row.brief.part.shape);
        add(b,'span',row.contact);add(b,'small',states[row.state]+' · '+date(row.updated));
        bind(b,()=>inspect(row));
      }
      if(page>0)bind(add($('#pager'),'button','Previous','outline'),()=>{page--;return refresh();});
      if(data.more)bind(add($('#pager'),'button','Next','outline'),()=>{page++;return refresh();});
      if(!data.items.length)add($('.review'),'p','No matching requests.');
      else inspect(data.items.find(i=>i.reference===select)||data.items[0]);
    }catch(e){if(n===serial)locked(!attempted&&e.message.startsWith('Sign in')?'':e.message);}
  }
  function inspect(item,link){
    const panel=$('.review');
    for(const b of document.querySelectorAll('#items button'))b.setAttribute('aria-pressed',b.dataset.ref===item.reference);
    preview?.dispose();panel.replaceChildren();
    if(link){
      add(panel,'b','Saved. No email sent. Copy the link for manual follow-up.');
      privateLink(panel,linkFor(link));
    }
    const wrap=add(panel,'div','');
    preview=stage(wrap);preview.update(item.brief.part);
    detail(panel,item);
    add(panel,'strong',item.contact);
    if(item.history.length){
      add(panel,'h3','Quote history');
      for(const entry of item.history.slice().reverse())offer(panel,entry);
    }
    const form=add(panel,'form','','staffForm');
    const error=add(panel,'p','','error');error.role='alert';
    async function save(action,data={}){
      const {item:updated,link}=await call(action,{...data,reference:item.reference,revision:item.revision});
      if(!panel.isConnected||!panel.querySelector('.titlebar')||!form.isConnected)return;
      Object.assign(item,updated);
      const button=Array.from($('#items').children).find(b=>b.dataset.ref===item.reference);
      if(button)button.querySelector('small').textContent=states[item.state]+' · '+date(item.updated);
      inspect(item,link);
      panel.scrollIntoView({block:'start'});
    }
    if(['requested','quoted'].includes(item.state)){
      form.innerHTML='<h3>Prepare a quote</h3><label>Print method<select><option>Filament</option><option>Resin</option></select></label>'+
        '<div class="two"><label>Total USD<input type="number" required min=".01" max="999999.99" step=".01"></label><label>Lead days<input type="number" min="1" max="365" required></label></div>'+
        '<label>Customer message<textarea required maxlength="2000" rows="3"></textarea></label><small>Check rights, fit, materials and the total including shipping. Saving updates the customer’s status page immediately.</small>'+
        '<button class="primary">Publish quote</button><button class="textLink">Decline request</button>';
      form.querySelector('select').value=item.latest?.method||item.brief.method;
      const [price,days]=form.querySelectorAll('input');
      const message=form.querySelector('textarea');
      if(item.latest){price.value=item.latest.cents/100;days.value=item.latest.days;message.value=item.latest.message;}
      const submit=form.querySelector('.primary');
      form.onsubmit=async e=>{
        e.preventDefault();
        if(!confirm('Publish this quote to the private status page?'))return;
        submit.disabled=true;
        try{await save('quote',{cents:Math.round(Number(price.value)*100),days:Number(days.value),
          method:form.querySelector('select').value,message:message.value});}
        catch(ex){error.textContent=ex.message;}finally{submit.disabled=false;}
      };
      bind(form.querySelector('.textLink'),async()=>{
        if(message.reportValidity()&&confirm('Decline this request with the current message?'))await save('decline',{message:message.value});
      },error);
    }
    if(item.latest&&!link&&item.state!=='withdrawn')bind(add(panel,'button','Replace sharing link','outline'),async()=>{
      if(confirm('Replace the previous staff sharing link? The original customer receipt will still work.'))await save('share');
    },error);
  }
  window.addEventListener('pagehide',()=>{serial++;locked('');});
  window.addEventListener('pageshow',e=>{if(e.persisted)refresh();});
  await refresh();
}
const path=location.pathname.replace(/\/$/,'');
if(path===base+'/admin')desk();
else if(path===base+'/quote')customer();
else designer();
