import * as T from '../vendor/three.module.js';
import {colors} from './design.mjs';

// Concept dimensions in millimeters. The connectors are illustrative.
export function piece(part) {
  const {width,depth,shape,height:h}=part;
  const w=width*8,d=depth*8,a=w/2,b=d/2;
  const model=new T.Group();
  const material=new T.MeshStandardMaterial({color:colors[part.color],roughness:.33,side:T.DoubleSide});
  const geometry=new Map();
  function mesh(key,make,x,y,z){
    if(!geometry.has(key))geometry.set(key,make());
    const m=new T.Mesh(geometry.get(key),material);
    m.position.set(x,y,z);
    model.add(m);
    return m;
  }
  function box(x,y,z,sx,sy,sz){
    return mesh([sx,sy,sz].join('/'),()=>{
      const g=new T.BoxGeometry(sx,sy,sz,6,6,6);
      const r=.48;
      const {position:p,normal:n}=g.attributes;
      for(let i=0;i<p.count;i++){
        const v=new T.Vector3().fromBufferAttribute(p,i);
        const inner=v.clone().clamp(new T.Vector3(r-sx/2,r-sy/2,r-sz/2),new T.Vector3(sx/2-r,sy/2-r,sz/2-r));
        const norm=v.sub(inner).normalize();
        inner.addScaledVector(norm,r);
        p.setXYZ(i,inner.x,inner.y,inner.z);
        n.setXYZ(i,norm.x,norm.y,norm.z);
      }
      return g;
    },x,y,z);
  }
  const extrude=(key,profile,z,length)=>mesh(key,()=>new T.ExtrudeGeometry(profile,
    {depth:length,curveSegments:40,bevelSize:.19,bevelThickness:.19,bevelSegments:3}),0,0,z);
  if(shape==='Curve'){
    // Nominal minifigure neck post in LDraw 973s01 is 12 × 12 LDU.
    // Leave a little clearance in the illustration. Test fit before fabrication.
    const {thickness,bend,turns,top,bottom}=part;
    const radius=thickness/2;
    class Spine extends T.Curve {
      getPoint(t,v=new T.Vector3()){
        const u=t*(turns+1),i=Math.min(turns,Math.floor(u));
        const knot=n=>n===0||n>turns?0:(n%2===1?bend:-bend);
        const x=T.MathUtils.lerp(knot(i),knot(i+1),.5-.5*Math.cos(Math.PI*(u-i)));
        return v.set(x,5+(h-10)*t,0);
      }
    }
    mesh('tube',()=>new T.TubeGeometry(new Spine(),160,radius,36,false),0,0,0);
    for(const [end,sign] of [[bottom,-1],[top,1]]){
      const collar=Math.max(radius,3.75);
      const profile=[[radius,-5],[collar,-4.4],[collar,-.4],[collar-.3,0]];
      if(end==='socket')profile.push([2.7,0],[2.5,-.25],[2.5,-5],[0,-5]);
      else if(end==='plain')profile.push([0,0]);
      else{
        const length=end==='stud'?1.6:4.8;
        profile.push([2.4,0],[2.4,length-.24],[2.16,length],[0,length]);
      }
      const tip=mesh(end,()=>new T.LatheGeometry(profile.map(([x,y])=>new T.Vector2(x,y)),48),
        0,sign>0?h:0,0);
      if(sign<0)tip.rotation.x=Math.PI;
      tip.name=sign>0?'top':'bottom';
    }
    model.position.y=-h/2;
    return {model,dispose(){for(const g of geometry.values())g.dispose();material.dispose();}};
  }
  if(shape==='Arch'){
    const inner=a-9, spring=(h-6)*.36;
    const arch=new T.Shape();
    arch.moveTo(-a,0);arch.lineTo(-a,h);arch.lineTo(a,h);arch.lineTo(a,0);
    arch.lineTo(inner,0);arch.lineTo(inner,spring);
    arch.absellipse(0,spring,inner,h-6-spring,0,Math.PI,false,0);
    arch.lineTo(-inner,0);arch.closePath();
    const band=new T.Shape();
    band.absellipse(0,spring,inner+1,h-5-spring,0,Math.PI,false,0);
    band.lineTo(-inner-4,spring);
    band.absellipse(0,spring,inner+4,h-2-spring,Math.PI,0,true,0);
    band.closePath();
    extrude('arch',arch,-b,d);
    for(const sign of [-1,1]){
      extrude('band',band,sign*b-.65,1.3);
      box(sign*(a-4.5),spring,0,10.4,1.8,d+2);
      box(sign*(a-4.5),1,0,10.4,2,d+2);
      if(spring>5)for(const face of [-1,1])for(const dx of [-2,0,2])
        box(sign*(a-4.5)+dx,spring/2,face*b,1.35,spring-2,1.1);
    }
  }else if(shape==='Stand'){
    box(0,2,0,w,4,d);box(0,h-2,0,w,4,d);
    mesh('base',()=>new T.CylinderGeometry(.55,1,h-7,48),0,h/2,0).scale.set(w*.4,1,d*.42);
  }else if(shape==='Tray'){
    box(0,1.5,0,w,3,d);
    for(const sign of [-1,1]){
      box(sign*(a-1.5),h/2,0,3,h,d);
      box(0,h/2,sign*(b-1.5),w-5,h,3);
    }
  }else if(shape==='Bracket'){
    box(0,1.5,0,w,3,d);
    const back=new T.Shape();
    back.moveTo(-a,0);back.lineTo(a,0);back.lineTo(a,h);back.lineTo(-a,h);back.closePath();
    for(const x of [-a/2,a/2]){
      const hole=new T.Path();hole.absarc(x,h*.62,Math.min(3,h*.17),0,Math.PI*2,true);back.holes.push(hole);
    }
    extrude('back',back,-b,3);
    const rib=new T.Shape();
    rib.moveTo(-b,0);rib.lineTo(b,0);rib.lineTo(b,3);rib.lineTo(3-b,h);rib.lineTo(-b,h);rib.closePath();
    for(const s of [-1,1]){
      const m=extrude('rib',rib,0,3);
      m.rotation.y=-Math.PI/2;
      m.position.x=s*(a-1.5)+1.5;
    }
  }
  const socket=new T.Shape();
  socket.absarc(0,0,3.3,0,2*Math.PI,false);
  const hole=new T.Path();hole.absarc(0,0,2.45,0,Math.PI*2,true);socket.holes.push(hole);
  for(let i=0;i<width*depth;i++){
    const x=i%width*8-a+4,z=Math.floor(i/width)*8-b+4;
    if(shape==='Arch'||shape==='Stand')mesh('stud',()=>new T.CylinderGeometry(2.4,2.4,1.9,36),x,h+.95,z);
    if(shape!=='Arch'||Math.abs(x)>a-9)
      mesh('socket',()=>new T.ExtrudeGeometry(socket,{depth:2,curveSegments:20,bevelEnabled:false}),x,0,z).rotation.x=Math.PI/2;
  }
  model.position.y=-h/2;
  return {model,dispose(){for(const g of geometry.values())g.dispose();material.dispose();}};
}

export function viewer(root) {
  const canvas=root.querySelector('canvas');
  let renderer;
  try { renderer=new T.WebGLRenderer({canvas,alpha:true,antialias:true}); }
  catch {canvas.replaceWith('Enable WebGL to preview your part.');return {set(){},dispose(){}};}
  renderer.setPixelRatio(Math.min(2,devicePixelRatio));
  const scene=new T.Scene(),camera=new T.OrthographicCamera(-1,1,1,-1,.1,1400);
  const group=new T.Group();
  scene.add(group,new T.HemisphereLight(0xfffaf1,0xb6aabc,1.7));
  for(const [x,y,z,intensity] of [[-50,95,60,2.15],[15,40,-50,1.8],[80,20,40,.55]]){
    const light=new T.DirectionalLight(0xffffff,intensity);
    light.position.set(x,y,z);scene.add(light);
  }
  camera.position.z=500;
  let current,span=80,scale=1;
  function draw(){
    const w=canvas.clientWidth,h=canvas.clientHeight;
    if(!w||!h)return;
    renderer.setSize(w,h,false);
    Object.assign(camera,{left:-w/2,right:w/2,top:h/2,bottom:-h/2,zoom:scale*Math.min(w*.79,h*.72)/span});
    camera.updateProjectionMatrix();
    renderer.render(scene,camera);
  }
  function reset(){scale=1;group.rotation.set(.38,-.53,0,'XYZ');draw();}
  function zoom(factor){scale=Math.min(4,Math.max(.55,scale*factor));draw();}
  function set(part){
    const changed=part?.shape!==current?.model.name;
    if(current){group.remove(current.model);current.dispose();current=null;}
    if(!part){draw();return;}
    current=piece(part);group.add(current.model);
    current.model.name=part.shape;
    span=part.shape==='Curve'?Math.max(part.height+10,part.bend*2+part.thickness):Math.max(Math.hypot(part.width*8,part.depth*8),part.height+part.depth*3);
    if(changed)reset();else draw();
  }
  reset();
  const pointers=new Map(),events=new AbortController();
  const opts={signal:events.signal};
  const distance=()=>{const [a,b]=pointers.values();return Math.hypot(a.clientX-b.clientX,a.clientY-b.clientY);};
  canvas.addEventListener('pointerdown',e=>{canvas.setPointerCapture(e.pointerId);pointers.set(e.pointerId,e);},opts);
  canvas.addEventListener('lostpointercapture',e=>pointers.delete(e.pointerId),opts);
  canvas.addEventListener('pointermove',e=>{
    const last=pointers.get(e.pointerId);if(!last)return;
    const before=pointers.size===2?distance():0;
    pointers.set(e.pointerId,e);
    if(before>0)return zoom(distance()/before);
    group.rotation.y+=(e.clientX-last.clientX)*.012;
    group.rotation.x+=(e.clientY-last.clientY)*.012;
    draw();
  },opts);
  canvas.addEventListener('wheel',e=>{e.preventDefault();zoom(Math.exp(-e.deltaY*.001));},{...opts,passive:false});
  canvas.addEventListener('keydown',e=>{
    if(!['ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(e.key))return;
    e.preventDefault();
    if(e.key==='ArrowLeft'||e.key==='ArrowRight')group.rotation.y+=e.key==='ArrowLeft'?-.2:.2;
    else group.rotation.x+=e.key==='ArrowUp'?-.2:.2;
    draw();
  },opts);
  for(const b of root.querySelectorAll('[data-zoom]'))b.addEventListener('click',()=>b.dataset.zoom==='reset'?reset():zoom(Number(b.dataset.zoom)),opts);
  const resize=new ResizeObserver(draw);resize.observe(canvas);
  return {set,dispose(){events.abort();resize.disconnect();current?.dispose();renderer.dispose();}};
}
