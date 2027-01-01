import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {inventoryCatalog,blank,addLots,checkCollection,addCopy,countItem} from '../../public/studforge/js/collection-core.mjs';
import {splitPiece,findPieces,estimatePitch,calibrate,ranker,scanRows,scaleOptions,kitScan,countScan} from '../../public/studforge/js/loose-photo-core.mjs';

const load=n=>JSON.parse(gunzipSync(readFileSync(new URL('../../public/studforge/data/collection/'+n+'.json.gz',import.meta.url))));
const catalog=inventoryCatalog(load('catalog'),load('manifests'));
const suggest=ranker(catalog);
function tray(shapes=[],light=225) {
    const width=480,height=320,data=new Uint8ClampedArray(width*height*4);
    for(let y=0;y<height;y++) for(let x=0;x<width;x++) {
        const bg=light+x/23-y/20;
        let rgb=[bg,bg,bg];
        for (const [left,top,w,h,color,angle=0,circle=false] of shapes) {
            const dx=x-left,dy=y-top,c=Math.cos(angle),s=Math.sin(angle);
            if(circle ? dx*dx+dy*dy<=w*w/4 : Math.abs(c*dx+s*dy)<w/2 && Math.abs(c*dy-s*dx)<h/2)
                rgb=color;
        }
        data.set([...rgb,255],(x+y*width)*4);
    }
    return {width,height,data};
}
const red=[201,26,9],blue=[0,85,191],yellow=[242,205,55];
test('photo kit review only fills remaining exact parts of a single editable copy',()=>{
    const s=blank(),v=catalog.manifest(catalog.index.sets['21318-1'][2][0].id);
    const a=addCopy(s,v),b=addCopy(s,v);
    const [key,n]=Object.entries(v.requirements).find(([k,q])=>q>1&&k.startsWith('p:'));
    countItem(s,catalog,a.id,key,n-1);
    const kit=kitScan(catalog,a), before=structuredClone(s);
    assert.equal(kit.remaining.get(key),1);
    assert.ok([...kit.remaining.keys()].every(k=>k.startsWith('p:')));
    const add=rows=>countScan(s,catalog,kit,rows,countItem);
    for(const rows of [[{key,qty:2}],[{key,qty:1},{key,qty:1}],[{key,qty:1},{key:'p:no:0',qty:1}]]) {
        assert.throws(()=>add(rows));
        assert.deepEqual(s,before);
    }
    a.sale=true;
    assert.throws(()=>add([{key,qty:1}]));
    a.sale=false;
    add([{key,qty:1}]);
    assert.equal(a.have[key],n);
    assert.equal(a.reviewed,false);
    assert.deepEqual(b.have,{});
    assert.equal(s.lots.length,0);
    assert.throws(()=>add([{key,qty:1}]));
    checkCollection(s,catalog);
    const limited=ranker(catalog,new Map([['p:3001:4',1]]));
    const piece=findPieces(tray([[220,130,144,72,red]])).pieces[0];
    assert.deepEqual(limited(piece,36).map(x=>x.key),['p:3001:4']);
    assert.deepEqual(limited(piece,36,()=>false),[]);
});
test('loose photo distinguishes rotated pieces in mixed light and matches catalog shades',()=>{
    const frame=tray([[113,82,144,72,red,.37],[355,98,108,72,blue,-.5],[223,238,72,36,yellow,.2]]);
    const {pieces,crowded}=findPieces(frame);
    assert.equal(crowded,false);
    assert.equal(pieces.length,3);
    const pitch=estimatePitch(pieces);
    assert.ok(Math.abs(pitch-36)<2);
    for(const [i,key] of ['p:3001:4','p:3002:1','p:3023:14'].entries()) {
        const list=suggest(pieces[i],pitch);
        assert.ok(list.some(row=>row.key===key),JSON.stringify(list));
        assert.ok(list.every(row=>catalog.known.has(row.key)));
    }
    assert.ok(pieces.every(p=>!p.key));
});
test('manual calibration distinguishes the same aspect ratios, keeping height choices open',()=>{
    const [p]=findPieces(tray([[210,125,120,60,red]])).pieces;
    assert.equal(estimatePitch([p]),null);
    const rank=size=>suggest(p,calibrate(p,scaleOptions.indexOf(size))).map(r=>r.key);
    assert.deepEqual(rank('2 × 4'),['p:3001:4','p:3020:4','p:87079:4']);
    assert.ok(rank('1 × 2').includes('p:3004:4'));
    assert.ok(!rank('1 × 2').includes('p:3001:4'));
});
test('light pieces on dark, round shapes, dust and clipped edges',()=>{
    const frame=tray([[170,75,65,65,[250,250,250],0,true],[10,205,76,35,red],[273,80,2,2,blue]],28);
    const {pieces}=findPieces(frame);
    assert.equal(pieces.length,2);
    assert.ok(suggest(pieces[0],65).some(r=>r.key==='p:98138:15'));
    assert.ok(pieces[1].clipped);
    assert.deepEqual(suggest(pieces[1],null),[]);
    assert.deepEqual(findPieces(tray()).pieces,[]);
    assert.deepEqual(suggest({manual:true}),[]);
});
test('only a clear outline and color count as a sure match',()=>{
    const {pieces}=findPieces(tray([[90,125,144,72,red],[300,125,72,72,blue]]));
    const big=pieces.find(p=>p.long>100);
    assert.equal(suggest.sure(big,36),'p:3001:4');
    assert.equal(suggest.sure(big,null),null);
    assert.equal(suggest.sure({...big,manual:true},36),null);
    assert.equal(suggest.sure({...big,clipped:true},36),null);
    assert.equal(suggest.sure({...big,rgb:[128,90,90]},36),null);
});
test('ambiguous clusters need manual correction and a crowded tray is flagged',()=>{
    const {pieces}=findPieces(tray([[155,125,160,32,blue],[91,182,32,130,blue]]));
    assert.equal(pieces.length,1);
    assert.deepEqual(suggest(pieces[0],null),[]);
    const many=Array.from({length:24},(_,i)=>[50+(i%6)*67,49+Math.floor(i/6)*65,25,25,red]);
    assert.equal(findPieces(tray(many)).crowded,true);
});
test('photo inventory includes only explicitly confirmed catalog pieces, grouped once without media or sales',()=>{
    const key='p:3001:4', mark={key,x:1,photo:'discard'};
    const rows=scanRows([mark,mark,{skip:true}],'  Shelf A ','used',catalog);
    assert.deepEqual(rows,[{key,qty:2,condition:'used',bin:'Shelf A',sale:0}]);
    const s=blank();
    addLots(s,[{...rows[0],qty:3,sale:1}]);addLots(s,rows);
    checkCollection(s,catalog);
    assert.equal(s.lots.length,1);
    assert.equal(s.lots[0].qty,5);
    assert.equal(s.lots[0].sale,1);
    for(const list of [[],[{}],[mark,{}],[{skip:true}],[{key:'p:nope:0'}],[{key:'f:1'}]])
        assert.throws(()=>scanRows(list,'','new',catalog));
});


test('contact across colors and offset identical bricks keep separate outlines',()=>{
    const mixed=tray([[120,105,120,60,red],[240,105,120,60,blue],[120,165,120,60,yellow]]);
    const group=findPieces(mixed).pieces;
    assert.equal(group.length,3);
    for(const key of ['p:3001:4','p:3001:1','p:3001:14'])
        assert.ok(group.some(p=>suggest(p,30).some(entry=>entry.key===key)));
    const pair=tray([[135,105,150,75,red],[209,180,150,75,red]]);
    const outlines=findPieces(pair).pieces;
    assert.equal(outlines.length,2);
    assert.ok(outlines.every(p=>p.long>128&&p.short<90));
});
test('repeated studs identify a 1 × 4 even with the side visible',()=>{
    const frame=tray([[230,150,144,46,[244,170,0]]]);
    for(let y=142;y<161;y++)for(let x=160;x<300;x++){
        if(((x-158)%36-18)**2+(y-150)**2<90)frame.data.set([140,84,0],4*(y*frame.width+x));
    }
    const [part]=findPieces(frame).pieces;
    assert.equal(part.grid,4);
    const choices=suggest(part,null);
    assert.equal(choices[0].key,'p:3010:14');
    assert.ok(choices.some(c=>c.key==='p:3710:14'));
    assert.equal(part.key,undefined);
});
test('a hand split only partitions the selected region and never copies a confirmation',()=>{
    const frame=tray([[190,124,120,120,red]]);
    const [parent]=findPieces(frame).pieces;
    const a={x:165,y:124},b={x:215,y:124};
    assert.equal(splitPiece(parent,frame,a,a),undefined);
    const halves=splitPiece(parent,frame,a,b);
    assert.equal(halves.length,2);
    assert.ok(halves.every(p=>p.short<62 && p.long>108 && !p.key));
    assert.throws(()=>scanRows(halves,'','used',catalog));
    assert.equal(splitPiece({...parent,key:'p:3001:4'},frame,a,b),undefined);
});
