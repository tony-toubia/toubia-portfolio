// Local preview examples follow the same approved-blueprint path as the
// designer. No model request, upload or approval token is needed.
export function lander(){
    const box=(x0,x1,z0,z1,y0,y1,color)=>({op:'box',x0,x1,z0,z1,y0,y1,color});
    const slab=(x0,x1,z0,z1,y,color)=>({op:'slab',x0,x1,z0,z1,y,color});
    const ops=[
        ...[1,10].flatMap(x=>[box(x,x+2,2,8,1,1,'DARK_GREY'),box(x,x+2,3,6,2,3,'LIGHT_GREY')]),
        slab(1,12,2,7,4,'DARK_GREY'),
        box(4,9,2,7,6,8,'WHITE'),box(5,8,3,7,9,11,'BLUE'),
        box(5,8,3,5,12,12,'WHITE'),box(6,7,4,4,13,13,'ORANGE'),
        ...[2,11].flatMap(x=>[box(x,x,3,7,6,6,'LIGHT_GREY'),box(x,x,3,5,7,9,'ORANGE')]),
        ...[1,12].map(x=>box(x,x,3,5,6,7,'WHITE')),
        ...[4,9].map(x=>box(x,x,3,6,9,9,'LIGHT_GREY')),
    ];
    const mounts=[{kind:'panel',x:6,z:7,y:6,color:'ORANGE'},
        ...[2,11].map(x=>({kind:'flap',x,y:6,z:7,color:'WHITE'}))];
    return {blueprint:{name:'Survey lander',description:'A compact lander with a two-pin nose stripe and two clip-on fins.',
        base:{w:14,d:12,color:'LIGHT_GREY'},ops},mounts,concept:{name:'Survey lander',id:'test-lander'},fasteners:2,bond:2};
}
export function sunset(){
    const rows=Array.from({length:32},(_,z)=>Array.from({length:32},(_,x)=>{
        if(!x||!z||x===31||z===31)return '0';
        if(z>24)return (z%3===0&&Math.abs(x-21)<29-z?'6':'4');
        if(z>11+Math.abs(x-8)||z>16+Math.abs(x-27))return '5';
        if(Math.hypot(x-21,z-13)<6)return '6';
        return z>16?'7':z>10?'d':z>5?'c':'5';
    }).join(''));
    return {blueprint:{name:'Sunset ridge',category:'Brick art',description:'A raised landscape with a numbered color chart.',
        base:{w:32,d:32,color:'BLACK'},ops:[{op:'art',finish:'relief',rows}]},concept:{name:'Sunset ridge',id:'test-sunset'}};
}
export function gearbox(depth=6){
    const z=depth+2;
    const box=(x0,x1,z0,z1,y0,y1,color)=>({op:'box',x0,x1,z0,z1,y0,y1,color});
    const ops=[
        box(0,11,1,z+2,1,1,'DARK_GREY'),
        box(2,9,3,z,2,2,'LIGHT_GREY'),
        box(3,8,3,z,3,5,'BLUE'),
        box(4,7,3,z,6,6,'LIGHT_GREY'),
        ...[2,8].flatMap(x=>[
            box(x,x+1,4,z-1,6,8,'BLUE'),
            box(x,x+1,4,z-1,9,9,'ORANGE'),
            box(x,x+1,4,z-1,10,10,'DARK_GREY'),
        ]),
        box(3,8,4,z-1,11,11,'BLUE'),
        box(4,7,4,z-1,12,12,'DARK_GREY'),
        box(5,6,4,z-1,13,13,'ORANGE'),
    ];
    return {blueprint:{name:'Workshop gearbox',description:'A hand drive with two supported bearings and a rear gear.',
        base:{w:12,d:depth+6,color:'DARK_GREY'},ops},concept:{name:'Workshop gearbox',id:'test-gearbox'},
        mounts:[{kind:'crank',x:4,y:7,z,depth,color:'RED'}],fasteners:2,bond:2};
}
export function gearTrain(train='reduction'){
    if(train==='bevel'||train==='piston'){
        const bevel=train==='bevel',name=bevel?'Right-angle drive':'Twin-piston engine';
        const box=(x0,x1,z0,z1,y0,y1,color)=>({op:'box',x0,x1,z0,z1,y0,y1,color});
        const ops=[
            box(0,13,1,12,1,1,'DARK_GREY'),
            box(2,11,2,9,2,2,'BLUE'),
            box(3,10,3,8,3,5,'DARK_GREY'),
            box(3,10,3,8,6,6,'ORANGE'),
            box(4,9,3,8,7,7,'LIGHT_GREY'),
        ];
        const description=bevel?'Two bevel gears turn the drive through a corner.':'A hand crank drives two pistons on opposite strokes.';
        return {blueprint:{name,description,base:{w:14,d:14,color:'DARK_GREY'},ops},
            concept:{name,id:'test-gears'},mounts:[{kind:'gears',x:4,y:8,z:8,depth:6,color:'RED',train}],fasteners:2,bond:2};
    }
    const dz=train==='compound'?1:0;
    const box=(x0,x1,z0,z1,y0,y1,color)=>({op:'box',x0,x1,z0:z0+dz,z1:z1+dz,y0,y1,color});
    const ops=[
        box(0,13,1-dz,12,1,1,'DARK_GREY'),
        box(2,11,3,8,2,2,'LIGHT_GREY'),
        box(3,10,3,8,3,5,'BLUE'),
        box(4,9,3,8,6,6,'LIGHT_GREY'),
        ...[2,10].flatMap(x=>[
            box(x,x+1,4,7,6,8,'BLUE'),
            box(x,x+1,4,7,9,9,'ORANGE'),
            box(x,x+1,4,7,10,10,'DARK_GREY'),
        ]),
        box(3,10,4,7,11,11,'BLUE'),
        box(4,9,4,7,12,12,'DARK_GREY'),
        box(5,8,4,7,13,13,'ORANGE'),
    ];
    const name=dz?'Compound gearbox':'Gear workshop';
    return {blueprint:{name,description:'Turn the red crank to drive the yellow pointer through the rear gears.',
        base:{w:14,d:14,color:'DARK_GREY'},ops},concept:{name,id:'test-gears'},
        mounts:[{kind:'gears',x:4,y:7,z:8+dz,depth:6,color:'RED',train}],fasteners:2,bond:2};
}
export async function sample(sf,key,techniques,depth,train){
    const opts=key==='gears'?gearTrain(train):key==='gearbox'?gearbox(depth):key==='lander'?lander():key==='sunset'?sunset():null;
    if(!opts||sf.model&&!sf.isHome)return;
    const before=sf.model;
    if(opts.mounts&&!await techniques.prepare(opts.mounts))return sf.toast('Could not load the sample connectors.');
    if(before!==sf.model)return;
    sf.setPrompt(opts.blueprint.name);
    sf.forge(opts.blueprint.name,0,opts);
}
