import {loosePhoto} from '../js/loose-photo.mjs?v=3';

export function scanner({catalog,item,search,e,save}){
  const modal=document.querySelector('#collection'),view=modal.querySelector('#stock-view');
  const say=(s='')=>modal.querySelector('#stock-msg').textContent=s;
  const button=(action,text,key='',cls='')=>`<button class="${cls}" data-act="${action}" data-arg="${e(key)}">${text}</button>`;
  let current,busy=false;
  const history=new Set();
  let saved=history;
  async function guard(fn){
    if(busy)return;
    busy=true;say();
    try{await fn();}catch(err){say(err.message);}finally{busy=false;}
  }
  function close(){
    if(!busy&&current.discard())modal.close();
  }
  modal.oncancel=ev=>{ev.preventDefault();close();};
  modal.onclose=()=>{current?.clear();current=null;view.replaceChildren();};
  modal.onclick=ev=>{
    const target=ev.target.closest('[data-act]');
    if(ev.target.id==='scan-tray'&&current.marking())return guard(()=>current.mark(ev));
    if(!target)return;
    const {act,arg}=target.dataset;
    if(act==='loose')return close();
    if(act.startsWith('scan-'))guard(()=>current.act(act.slice(5),arg));
  };
  view.oninput=ev=>current.input(ev.target);
  view.onchange=({target:t})=>{
    if(t.type==='file'){
      const file=t.files[0];t.value='';
      guard(()=>current.load(file));
    }else if(t.id==='scan-scale')guard(()=>current.act('scale',t.value));
  };
  return {
    reset:(demo,clear=false)=>{if(clear)history.clear();saved=demo?new Set():history;},forget:stamp=>saved.delete(stamp),
    open(sample){
      say('Photograph only the pieces. Keep people and identifying details out of the frame.');
      current=loosePhoto({view,catalog,saved,button,escape:e,searchParts:search,itemLabel:key=>item(key),say,
        label:sample?'Practice bin · temporary':'Club bin · this device',
        binFields:()=>'<p>Club pieces are counted as used. No names or locations are needed.</p>',
        showPhotos:()=>{},save:(rows,stamp)=>{save(rows,stamp);modal.close();}});
      view.innerHTML=current.render();modal.showModal();view.scrollTop=0;
    }
  };
}
