// Hand-authored local example. Use the same limits, parts, steps and save
// format as a custom design. Never substitute it for an AI response.
(() => {
    function concertHall(open) {
        const ops = [];
        const box = (x0,x1,z0,z1,y0,y1,color) => ops.push({op:'box',x0,x1,z0,z1,y0,y1,color});
        const ring = (inset,y0,y1,color) => ops.push({op:'oval',x0:1+inset,x1:30-inset,z0:1+inset,z1:26-inset,y0,y1,color,hollow:true});
        const part = (id,x,z,y,color,rotY=0) => ops.push({op:'part',id,x,z,y,color,rotY});
        const trim = (inset,y,count,style,color) => ops.push({op:'module',id:'ovalTrim',
            params:{x0:1+inset,x1:30-inset,z0:1+inset,z1:26-inset,y,count,style,color}});

        // Performance floor and a T-shaped thrust stage under a video wall.
        box(10,21,10,17,1,1,'DARK_GREY');
        box(12,19,10,12,2,3,'BLACK');
        box(15,16,13,15,2,2,'BLACK');
        box(14,17,10,10,4,7,'TRANS_BLUE');
        ring(7,1,2,'RED');
        ring(5,1,4,'DARK_RED');
        ring(3,1,6,'RED');
        // Centre aisle splits the three seating levels, with space for a concourse.
        box(15,16,19,19,1,2,'LIGHT_GREY');
        box(15,16,21,21,1,4,'LIGHT_GREY');
        box(15,16,23,23,1,6,'LIGHT_GREY');
        ring(0,1,2,'DARK_BLUE');
        ring(0,3,7,'TRANS_BLUE');
        ring(0,8,9,'WHITE');
        box(10,21,26,26,1,6,'DARK_BLUE');
        box(12,19,26,26,1,5,'TRANS_CLEAR');
        ops.push({op:'slab',x0:9,x1:22,z0:27,z1:29,y:6,color:'BLUE'});
        for (const x of [10,21]) box(x,x,28,28,1,5,'WHITE');

        // The canopy is one thin bonded assembly. Masts sit on its rim.
        if (!open) {
            ops.push({op:'ovaldeck',x0:1,x1:30,z0:1,z1:26,y:10,color:'WHITE'});
            ring(4,12,12,'WHITE');
            ring(6,12,13,'WHITE');
            ring(8,12,14,'WHITE');
            ops.push({op:'ovaldeck',x0:9,x1:22,z0:9,z1:18,y:15,color:'WHITE'});
            trim(2,12,12,'mast','YELLOW');
            trim(1,12,18,'tile','LIGHT_GREY');
            trim(10,17,12,'tile','WHITE');
            part('3960',14,12,17,'TRANS_CLEAR');
        }
        for (const x of [12,19]) {
            part('3062',x,10,4,'BLACK');
            part('4073',x,10,7,'TRANS_ORANGE');
        }
        for (const x of [12,15,16,19]) {
            part('3062',x,28,1,'LIGHT_GREY');
            box(x,x,28,28,4,5,'WHITE');
        }
        for (const x of [11,20]) part('98138',x,30,1,'TRANS_ORANGE');
        for (const x of [12,14,16,18]) part('2412',x,29,8,'DARK_BLUE',1);
        for (const x of [10,20]) part('3068',x,27,8,'BLUE');
        for (const x of [12,18]) part('2412',x,12,4,'DARK_GREY',1);
        for (const x of [13,18]) part('4073',x,10,4,'TRANS_BLUE');
        for (const x of [6,24]) {
            part('3941',x,27,1,'DARK_GREY');
            part('553',x,27,4,'GREEN');
        }
        part('87079',14,11,4,'BLACK',1);
        for (const x of [14,17]) part('4073',x,10,8,'TRANS_ORANGE');
        return {
            name: open ? 'The O2 · Concert Bowl' : 'The O2 · Greenwich Dome',
            description: open ? 'An open study of the concert bowl with three seating tiers, a stepped aisle and a lit stage.' :
                'Twelve yellow masts above a white canopy. Look inside for three seating tiers, a stepped aisle and a concert stage.',
            category: 'Architecture', base: {w:32,d:32,color:'LIGHT_GREY'}, ops,
        };
    }
    window.StudForgeArena = {
        matches: prompt => /^(?:the )?[o0]2(?: arena(?: (?:in )?london)?| (?:in )?london)[.!]?$/i.test(prompt.trim()),
        concertHall,
    };
})();
