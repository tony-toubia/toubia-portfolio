import sharp from 'sharp';
import {fileURLToPath} from 'node:url';
import {mkdir} from 'node:fs/promises';

const cache=fileURLToPath(new URL('../../../.cache/studforge-render/',import.meta.url));
const out=fileURLToPath(new URL('../../../docs/studforge-blender/',import.meta.url));
await mkdir(out,{recursive:true});
const kits={
 '21318-1':['Tree House','Orion Pobursky','tree-house'],
 '10179-1':['Millennium Falcon','Roland Dahl','millennium-falcon'],
 '76139-1':['1989 Batmobile','Orion Pobursky','batmobile']
};
const ids=process.argv.slice(2);
if(!ids.length)throw Error('Supply the set numbers to compare.');
for(const id of ids){
 if(!Object.hasOwn(kits,id))throw Error('Unknown comparison set');
 const [title,author,slug]=kits[id];
 const inputs=[cache+'thumbnails/'+id+'-xl.png',cache+id+'-studio.png'];
 // Measure each silhouette and use the union for both views. No individual scaling.
 const boxes=await Promise.all(inputs.map(async file=>{
  const {info}=await sharp(file).trim({threshold:3}).toBuffer({resolveWithObject:true});
  return {x:-info.trimOffsetLeft,y:-info.trimOffsetTop,w:info.width,h:info.height};
 }));
 const left=Math.min(...boxes.map(b=>b.x))-8,top=Math.min(...boxes.map(b=>b.y))-8;
 const width=Math.max(...boxes.map(b=>b.x+b.w))-left+8,height=Math.max(...boxes.map(b=>b.y+b.h))-top+8;
 const shots=await Promise.all(inputs.map(file=>sharp(file).extract({left,top,width,height}).resize(735,650,{fit:'inside'}).png().toBuffer({resolveWithObject:true})));
 const h=shots[0].info.height, total=h+232;
 const svg=Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="${total}">
  <rect width="1600" height="${total}" fill="#101622"/>
  <rect y="86" width="1600" height="${h+100}" fill="#e8edf3"/>
  <path d="M800 86v${h+100}" stroke="#c4cdd7" stroke-width="2"/>
  <g font-family="Segoe UI, Arial, sans-serif">
  <text x="36" y="55" font-weight="700" font-size="37" fill="#fafafa">${title}</text>
  <text x="1564" y="52" text-anchor="end" font-size="23" font-weight="700" letter-spacing="2" fill="#ffd54b">STUDFORGE    /    #${id}</text>
  <g font-size="23" font-weight="600" fill="#354357" text-anchor="middle">
  <text x="400" y="126">StudForge   ·   Software renderer</text>
  <text x="1200" y="126">Blender   ·   Cycles</text></g>
  <g font-size="18" fill="#c3cfdf"><text x="36" y="${total-15}">Matched camera and resolution   /   1600 × 1250 per render</text>
  <text x="1564" y="${total-15}" text-anchor="end">LDraw OMR model by ${author}   ·   CC BY 2.0</text></g></g></svg>`);
 await sharp(svg).composite(shots.map(({data,info},i)=>({input:data,left:400+800*i-Math.round(info.width/2),top:154}))).jpeg({quality:95,chromaSubsampling:'4:4:4'}).toFile(out+slug+'.jpg');
 console.log(id,boxes);
}
