// Preview construction study. Dimensions are in studs on the ground and plates vertically.
// The planner can choose a roof, a crossing, a pose and materials. Only the
// compiler places parts, so the approval and the saved model use the same layout.
const stone='LIGHT_GREY', ash='DARK_GREY', oak='BROWN', bone='TAN', ink='BLACK', brass='GOLD';
import {matches,examplePrompt,clean,studies} from './fortress-plan.mjs';

function workshop(ctx,helpers) {
    const {g}=ctx;
    const part=(id,c,x,z,y,q=0)=>g.part(id,c,x,z,y,{rotY:q*Math.PI/2});
    const box=(c,x,z,y,w,d,h)=>g.box(x,x+w-1,z,z+d-1,y,y+h-1,c);
    const deck=(c,x,z,y,w,d)=>helpers.slab(ctx,x,x+w-1,z,z+d-1,y,c);
    const lights=(x,z,y)=>{
        part('3062',oak,x,z,y);
        part('4073',ink,x,z,y+3);
        part('3062','TRANS_ORANGE',x,z,y+4);
        part('59900',brass,x,z,y+7);
    };
    // Keep contrasting stones in pairs so the wall can use wider bricks.
    function bond(x,z,y,w,d,rows) {
        for(let r=0;r<rows;r++){
            const base=y+r*3;
            box(stone,x,z,base,w,d,3);
            const span=Math.max(w,d);
            if(span>=7) {
                const off=2+((r*3+x+z)%(span-5));
                box(r===3?bone:ash,x+(w>1?off:0),z+(d>1?off:0),base,w>1?2:1,d>1?2:1,3);
            }
        }
    }
    function crenels(x,z,y,n,side=false){
        for(let i=0;i<n;i+=4){
            const a=x+(side?0:i), b=z+(side?i:0);
            box(stone,a,b,y,side?1:2,side?2:1,3);
            part('3069',ash,a,b,y+3,side?0:1);
        }
    }
    return {g,box,part,deck,bond,crenels,lights};
}

function approach({box,part}) {
    // A framed plinth. Rib spacing allows full-length plates to tie the surface
    // across the base seams while leaving air between the two courses.
    for(let x=0;x<40;x+=4) for(let z=0;z<20;z+=4)part('3031',ink,x,z,0);
    for(const z of [0,5,9,10,14,19])box(ash,0,z,1,40,1,2);
    for(let x=0;x<40;x+=2)for(const z of [0,10])part('3832','GREEN',x,z,3);
    for(const x of [0,9,19,29,39])for(const [z,n] of [[1,4],[6,3],[11,3],[15,4]])box(ash,x,z,1,1,n,2);
    // A tiled path through the gate with a scattering of cobbles.
    for(let z=0;z<20;z+=2)for(let x=23;x<29;x+=2)
        part('3068',(x+z)%6===1?ash:bone,x,z,4);
    for(const [x,z] of [[22,17],[29,19],[22,14],[30,18],[18,19],[19,19],[31,17],[11,18],[14,19],[15,18]])
        part('98138',x%2?ash:stone,x,z,4);
    for(const [x,z,h] of [[1,17,3],[4,16,1],[36,17,2],[38,11,3],[13,2,2],[33,2,2],[8,1,1]]) {
        box(oak,x,z,4,2,2,3);
        for(let i=0;i<h;i++){
            const y=7+i*3;
            part('3039','GREEN',x,z-1,y,2);
            part('3039','GREEN',x,z+1,y);
        }
        part('3942','GREEN',x,z,7+h*3);
    }
    for(const [x,z] of [[0,16],[6,16],[9,16],[12,15],[14,16],[32,16],[34,17],[38,16],[18,4],[30,4]]){
        part('15068',x%3?ash:stone,x,z,4,x%4===0?2:0);
        part('4073','GREEN',x,z+2,4);
        part('98138',x%3?'YELLOW':'WHITE',x,z+2,5);
    }

}

// The wall has two skins separated by an open passage. Both return walls,
// the outer piers and the arches end on the same bearing plane at y=19.
function curtain(w,gate,flag) {
    const {part,box,crenels,lights}=w;
    for(const z of [7,12]){
        for(const x of [13,29]) {
            box(stone,x,z,4,9,1,15);
            box(ash,x,z,16,9,1,3);
        }
        for(const x of [21,29])box(ash,x,z,4,2,1,9);
        part('3308',bone,22,z,13,1);
        for(const x of [15,34]){
            if(gate)w.g.clear(x,x,z,z,7,15);
            else {
                w.g.clear(x,x+1,z,z,7,12);
                part('3659',ash,x-1,z,13,1);
            }
        }
    }
    for(const x of [21,29,36])box(stone,x,8,4,2,4,15);
    for(const x of [13,18,31,36]){
        box(ash,x,13,4,2,2,3);
        part('3039',ash,x,13,7);
        box(stone,x,13,10,2,1,6);
        part('3660',ash,x,13,16);
    }
    // The bonded walkway carries all four feet of the dragon.
    // Span from rear to front on the lower course, tie the bridge across the top.
    for(let x=13;x<37;x+=2)part('3832',ash,x,5,19);
    part('4477',ash,37,5,19);
    for(let z=5;z<=13;z+=2) {
        part('3034',ash,13,z,20,1);
        part('3832',ash,21,z,20,1);
        part('3795',ash,31,z,20,1);
    }
    part('4477',ash,37,5,20);
    box(stone,13,14,21,25,1,1);
    crenels(13,14,22,24);
    box(stone,13,5,21,10,1,1);
    box(stone,29,5,21,9,1,1);
    for(const x of [13,29])crenels(x,5,22,8);
    for(const x of [21,30]){
        box(ash,x,13,4,1,1,3);
        lights(x,13,7);
    }
    for(const x of [16,34]){
        box(flag,x,13,4,2,1,9);
        part('85984',brass,x,13,13);
    }
    if(!gate)for(const z of [9,10])part('3308',ash,22,z,13,1);
}

function keep(w,flag,gable) {
    const {g,part,box,deck,bond,crenels,lights}=w;
    // Two open-backed rooms with a stair, masonry and slits to the sides.
    for(const y of [4,21]){
        for(const x of [2,11]){
            for(const z of [4,7,11])box(stone,x,z,y,1,z===7?3:2,15);
            for(const dy of [0,12])box(stone,x,4,y+dy,1,9,3);
        }
        bond(2,13,y,10,1,5);
        if(y===4){
            g.clear(5,8,13,13,4,15);
            part('3455',ash,4,13,13,1);
            box(oak,5,12,4,4,1,12);
            for(const level of [6,12])box(ink,5,12,level,4,1,1);
        } else {
            for(const x of [3,7]){
                g.clear(x+1,x+2,13,13,y+3,y+11);
                part('3659',bone,x,13,y+9,1);
                part('3020',ash,x,13,y+2,1);
            }
            g.clear(11,11,7,9,21,32);
        }
        for(const x of [2,11]) {
            box(ash,x,14,y,1,1,3);
            for(let k=1;k<4;k++)part('3062',k===2?bone:stone,x,14,y+3*k);
            part('3665',ash,x,14,y+12);
        }
        // Keep the landing open directly above the steps.
        if(y===4){
            for(const z of [3,5,7]) {
                part('3022',oak,1,z,19);
                part('3034',oak,5,z,19,1);
            }
            for(let z=9;z<15;z+=2){
                part('3795',oak,1,z,19,1);
                part('3795',oak,7,z,19,1);
            }
            part('3666',oak,1,15,19,1);
            part('3666',oak,7,15,19,1);
            for(let x=1;x<13;x+=2){
                if(x!==3)part('3795',oak,x,3,20);
                if(x===3)part('3020',oak,x,10,20);else part('3795',oak,x,9,20);
                if(x===3)part('3022',oak,x,14,20);else part('3023',oak,x,15,20,1);
            }
        } else deck(ash,1,3,36,12,13);
    }
    for(let i=0;i<5;i++)box(oak,3,4+i,4,2,1,3*(i+1));
    part('3023',oak,3,8,19,1);
    part('3022',oak,3,8,20);
    part('3941',oak,5,9,21);
    part('3020',oak,4,9,24,1);
    part('3068',bone,4,9,25);
    part('4073',brass,7,9,25);
    part('59900','TRANS_ORANGE',7,9,26);
    for(const x of [4,8])part('3660',ash,x,13,33);
    for(const x of [3,10]) lights(x,15,21);
    // Raised timber lookout. A bright band identifies the garrison from a distance.
    for(const z of [4,13]){
        for(const x of [2,6,10])box(oak,x,z,38,2,1,6);
        for(const x of [3,7])part('3659',bone,x,z,44,1);
        for(const x of [2,11])box(oak,x,z,44,1,1,3);
    }
    for(const x of [2,11]) {
        box(oak,x,5,38,1,8,1);
        for(const z of [6,10])box(oak,x,z,39,1,2,7);
        box(flag,x,5,46,1,8,1);
    }
    for(const x of [2,5,8,11])box(flag,x,15,38,2,1,2);
    box(oak,1,15,40,12,1,1);
    // Tie the raised lookout across the two side frames.
    for(let z=3;z<=13;z+=2){
        part('3832',oak,2,z,47,1);
        for(const x of [1,12])part('3023',oak,x,z,47);
    }
    for(let x=1;x<13;x+=2)for(const z of [3,9])part('3795',oak,x,z,48);
    if(!gable){
        for(const z of [3,14])crenels(1,z,49,12);
        for(const x of [1,12])crenels(x,5,49,8,true);
        for(const x of [3,9]){
            part('3941',ash,x,7,49);
            part('3942',flag,x,7,52);
        }
        return;
    }
    // Hollow pitch. Each course steps inward on the raised studs of the one below.
    for(let i=0;i<5;i++){
        const y=49+3*i;
        for(let z=3;z<=13;z+=2) {
            part('3039',flag,1+i,z,y,3);
            part('3039',flag,11-i,z,y,1);
        }
        const width=8-2*i;
        if(width>0)for(const z of [4,13])box(i%2?oak:bone,3+i,z,y,width,1,3);
    }
    box(ink,6,3,64,2,12,1);
    for(const z of [3,13])part('3942',brass,6,z,65);
}

// Each wing runs out from the shoulder on interlocked courses. The lower
// edge recedes between fingers and the tip projects outward one stud at a time.
function wing({box,part},side,pose,scales,web) {
    // Offset from the spine to the leading and trailing edges, per course.
    const spread=pose==='soaring';
    const pos=(offset,width=1)=>side===1?26+offset:26-offset-width;
    const cuts=spread?[[0,6],[0,8],[1,11],[2,12],[3,11],[4,12],[5,11],[6,10],[7,9]]:
        [[0,6],[0,6],[1,7],[2,8],[2,8],[3,7],[4,6]];
    for(const [i,[start,end]] of cuts.entries()){
        const y=36+3*i,width=end-start;
        const z=spread?8:8-Math.floor(i/3);
        const tip=i===cuts.length-1;
        const root=pos(start,width);
        part(({2:'3022',4:'3020',6:'3795',8:'3034',10:'3832'})[width],i===0?scales:web,root,z,y,1);
        if(tip){
            part('3942',bone,root,z,y+1);
            continue;
        }
        const rim=spread&&i===3?2:0;
        box(scales,pos(start,2),z,y+1,2,2,2);
        const mid=width-2-rim;
        if(mid)box(web,pos(start+2,mid),z,y+1,mid,2,2);
        if(rim)box(scales,pos(end-rim,rim),z,y+1,rim,2,2);
        if(i===3||i===5)box(scales,pos(start+2,mid),z+1,y+2,mid,1,1);
        if(i>1&&mid>=4)box(scales,pos(start+2+Math.floor(mid/2)),z,y+1,1,2,2);
        if(spread&&i===5)part('3040',scales,pos(end-1),z,y+3);
    }
}

function wyrm(w,scales,pose) {
    const {box,part,deck}=w;
    const web=scales==='DARK_RED'?'RED':scales==='GREEN'?'LIME':'BLUE';
    // Four feet on the same walk surface and a spined tail behind.
    for(const x of [22,28])for(const z of [7,11]){
        part('3021',ink,x,z-1,21);
        box(scales,x,z-1,22,2,2,5);
        part('85984',bone,x,z+1,22);
    }
    deck(scales,22,6,27,8,7);
    box(scales,23,7,29,6,5,7);
    box(bone,24,12,29,4,1,7);
    for(const x of [22,28]){
        part('3039',scales,x,11,29);
        part('3039',scales,x,7,29,2);
    }
    part('3795',scales,25,1,29);
    part('3020',scales,25,3,30);
    part('3039',scales,25,5,31,2);
    for(const z of [1,3])part('59900',bone,25,z,30+(z-1)/2);
    for(const side of [-1,1])wing(w,side,pose,scales,web);
    // Rising neck with offset throat bands. The head looks out over the arch.
    for(let i=0;i<4;i++){
        const z=10+i, y=36+3*i;
        box(scales,24,z,y,4,3,3);
        box(i%2?brass:bone,25,z+3,y,2,1,3);
        for(const x of [24,27])part('3040',scales,x,z+2,y);
        if(i<3)for(const x of [25,26])part('59900',bone,x,z, y+3);
    }
    for(let z=13;z<17;z+=2)part('3795',scales,23,z,48,1);
    part('3020',bone,24,17,48,1);
    for(const x of [24,26])part('3795',scales,x,13,49);
    for(const x of [23,28])part('3710',scales,x,13,49);
    box(ink,24,16,50,4,3,1);
    for(const x of [24,27])part('4073',bone,x,18,50);
    box(scales,23,13,50,6,3,4);
    box(web,24,16,51,4,3,2);
    for(const x of [23,28]){
        part('4073',ink,x,16,50);
        part('3062','YELLOW',x,16,51);
        part('3040',scales,x,15,54);
        part('3062',scales,x,13,54);
        part('59900',bone,x,13,57);
        part('54200',scales,x,14,54);
    }
    for(const x of [24,27]) {
        part('98138',ink,x,18,53);
        part('54200',scales,x,17,53);
        part('59900',bone,x,13,54);
    }
    part('15068',web,25,17,53);
    part('3037',scales,24,15,54);
    part('15068',scales,25,13,54,2);
}

function sentry({box,part},x,z,y,flag,archer) {
    for(const a of [x,x+2])box(ink,a,z,y,1,2,3);
    box(flag,x,z,y+3,3,2,4);
    box(brass,x,z,y+4,3,2,1);
    box(archer?oak:ash,x,z,y+7,3,2,1);
    box(archer?bone:ink,x+1,z,y+8,1,2,2);
    for(const a of [x,x+2])box(archer?oak:stone,a,z,y+8,1,2,2);
    box(archer?oak:ash,x,z,y+10,3,2,1);
    part('59900',archer?'GREEN':'RED',x+1,z,y+11);
    if(archer){
        box(oak,x+3,z,y,1,1,9);
        for(const a of [y,y+8])part('3023',oak,x+3,z,a,1);
        part('3062',bone,x+4,z,y+3);
        box(oak,x+4,z,y+1,1,1,2);
        box(oak,x+4,z,y+6,1,1,2);
        part('3023',flag,x+2,z,y+5,1);
    } else {
        box(ash,x+3,z,y,1,1,9);
        part('59900',stone,x+3,z,y+9);
        for(let i=0;i<2;i++)part('3941',i?flag:ash,x-1,z+2,y+i*3);
        part('14769',brass,x-1,z+2,y+6);
    }
}

// Local coordinates shared across component joins. Only this complete, bounded
// recipe can be executed. It never enters the general blueprint op vocabulary.
export function install(host) {
    const helpers=host.FORGE.helpers;
    function assemble(ctx,params){
        const {banner,roof,crossing,scales,pose}=params;
        const w=workshop(ctx,helpers);
        approach(w);
        curtain(w,crossing==='gate',banner);
        keep(w,banner,roof==='gable');
        wyrm(w,scales,pose);
        sentry(w,14,8,21,banner,true);
        sentry(w,17,16,4,banner,false);
    }
    function build(generator,prompt,seed,input,planned=false){
        const params=clean(input);
        if(!params)return null;
        const high=params.roof==='gable';
        const name=high?'Dragonwatch Pass':'Emberwall Keep';
        const description=(high?'A pitched roof shelters the timber lookout.':'Two spires flank the open lookout.')+
            (params.crossing==='gate'?' Arrow slits line the gate.':' Small arches line the gallery.')+
            ' A knight and a bowman stand guard beneath the dragon’s '+(params.pose==='soaring'?'outstretched':'folded')+' wings.';
        const opts={fasteners:2,bond:2,blueprint:{name,description,category:'Castle',base:{w:40,d:20,color:ash},
            ops:[{op:'fort-v1',params}]},
            concept:{id:planned?'planned-fort-v1':'test-fort-v1',name,identity:prompt}};
        const model=generator.generateFromPrompt(prompt,seed,opts);
        const faults=host.StudForgeConcept.quality(model,prompt);
        const support=host.StudForgeStructure?.inspect(model);
        if(support&&(support.groups!==1||support.balance||support.loose))faults.push('Check the base and assembly supports.');
        return {name,description,seed,model,opts,faults,study:true};
    }
    function options(generator,prompt,seed=0,plans=null){
        const seen=new Set();
        return (plans||studies(prompt,seed)).slice(0,2).flatMap(plan=>{
            const result=build(generator,prompt,seed,plan,!!plans);
            if(!result||result.faults.length)return [];
            const layout=[plan.roof,plan.crossing,plan.pose].join('/');
            if(seen.has(layout))return [];
            seen.add(layout);
            return [result];
        });
    }
    return {matches,options,build,examplePrompt,clean,assemble};
}
