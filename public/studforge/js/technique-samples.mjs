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
export async function sample(sf,key,techniques){
    const opts=key==='lander'?lander():key==='sunset'?sunset():null;
    if(!opts||sf.model&&!sf.isHome)return;
    const before=sf.model;
    if(opts.mounts&&!await techniques.prepare(opts.mounts))return sf.toast('Could not load the sample connectors.');
    if(before!==sf.model)return;
    sf.setPrompt(opts.blueprint.name);
    sf.forge(opts.blueprint.name,0,opts);
}
