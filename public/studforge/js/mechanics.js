// Motion screening for generated grid assemblies. All coordinates are in
// uncentred viewer units. Imported rigs have their own reviewed profiles.
(() => {
    const eps=.015, rad=Math.PI/180, cache=new WeakMap();
    const centre=(b,d)=>b.y+d.height/2;
    function axle(w,nodes) {
        if(w.links.size!==1||w.b.rotX||w.b.rotZ||Math.abs(Math.sin(w.b.rotY||0))>1e-6) return null;
        const a=nodes[[...w.links][0]];
        if(!a?.d?.isAxlePlate||a.b.rotX||a.b.rotZ) return null;
        const along=a.d.length>a.d.width?Math.sin(a.b.rotY||0):Math.cos(a.b.rotY||0);
        if(Math.abs(along)<.99999||Math.abs(w.b.x-a.b.x)<a.b.fp.w/2) return null;
        const tires=w.extras.map(i=>nodes[i]);
        if(tires.length>1||tires.some(t=>!t.d?.isTire||t.d.rim!==w.d.diameter||t.b.rotX||t.b.rotZ||
            Math.abs(Math.sin(t.b.rotY||0))>1e-6)) return null;
        const dir=Math.sign(w.b.x-a.b.x);
        const width=Math.max(w.d.width,tires[0]?.d.thick||0);
        const x=a.b.x+dir*(a.b.fp.w/2+width/2);
        const y=a.b.y+.2,z=a.b.z;
        if(width-w.d.width>.6) return null;
        return {a,tires,x,y,z,width,radius:(tires[0]?.d||w.d).diameter/2};
    }
    function alignWheels(bricks,catalog) {
        if(!bricks.some(b=>catalog[b.partId]?.isWheel)) return;
        const {nodes}=StudForgeContacts.analyze(bricks,catalog);
        for(const w of nodes) if(w.d?.isWheel) {
            const pin=axle(w,nodes);
            if(!pin) continue;
            const parts=[w,...pin.tires];
            // Only compensate the half-cell rounding of the module's envelope.
            if(parts.some(({b,d})=>Math.abs(pin.x-b.x)>.31||Math.abs(pin.z-b.z)>.51||
                Math.abs(pin.y-centre(b,d))>eps)) continue;
            for(const {b} of parts) {
                b.dx=(b.dx||0)+pin.x-b.x;
                b.dz=(b.dz||0)+pin.z-b.z;
                b.x=pin.x;b.z=pin.z;
            }
        }
    }
    // X interval plus a rectangle in YZ. Use the enclosing projection for
    // angled scenery. Refuse to infer an axis for a rotated bearing.
    function box({b,d}) {
        const a=b.rotY||0,c=Math.abs(Math.cos(a)),s=Math.abs(Math.sin(a));
        const w=(d.width*c+d.length*s)/2,l=(d.length*c+d.width*s)/2;
        let h=d.height/2, z=l, y=centre(b,d),x=w;
        if(b.rotX||b.rotZ) {
            y=b.y+.48*d.width;
            const co=Math.abs(Math.cos(b.rotX||0)),si=Math.abs(Math.sin(b.rotX||0));
            z=l*co+h*si;
            h=h*co+l*si;
            if(b.rotZ) x=h=z=Math.hypot(d.width,d.length,d.height)/2;
        }
        if(d.isTire) x=d.thick/2;
        if(d.isWheel||d.isTire) h=z=d.diameter/2;
        return {x:b.x,y,z:b.z,w:x,h,l:z};
    }
    function rubs(p,b) {
        // The swept envelope of a round tire does not vary with angle.
        if(Math.abs(b.x-p.x)>=p.width/2+b.w-eps) return false;
        const dy=Math.max(0,Math.abs(b.y-p.y)-b.h),dz=Math.max(0,Math.abs(b.z-p.z)-b.l);
        return dy*dy+dz*dz<(p.radius-eps)**2;
    }
    function hits(p,f,cy,cz,c,s) {
        const y=cy-f.y,z=cz-f.z,ac=Math.abs(c),as=Math.abs(s);
        // Separating axes of both the fixed box and the rotated moving box.
        return Math.abs(y)<f.h+p.h*ac+p.l*as-eps &&
            Math.abs(z)<f.l+p.h*as+p.l*ac-eps &&
            Math.abs(c*y+s*z)<p.h+f.h*ac+f.l*as-eps &&
            Math.abs(-s*y+c*z)<p.l+f.h*as+f.l*ac-eps;
    }
    function alignSwivels(bricks) {
        for(const b of bricks) {
            const u=b.bearing||b.motionUnit;
            if(!u?.swivel||u.face!=='front') continue;
            const a=u.sweep*u.side;
            if(b.motionUnit) {
                // Change the sweep centre from the old half-row to the
                // bearing centre. Keep stud positions in the closed grid.
                b.dz-=.5*(1-Math.cos(a));b.z-=.5*(1-Math.cos(a));
                b.dx+=.5*Math.sin(a);b.x+=.5*Math.sin(a);
            }
            if(b.partId==='2429'||b.partId==='2430') {
                b.rotY=u.side*Math.PI/2+(b.motionUnit?a:0);
                b.swivel=true;
            }
        }
    }
    function swivel(nodes,boxes,u,bases,moving) {
        const fail=reason=>({reason,i:moving[0]});
        if(bases.length!==1||u.face!=='front') return fail('axis');
        const root=nodes[bases[0]].b, cap=moving.find(i=>nodes[i].b.partId==='2430');
        if(!root.swivel||!nodes[cap]?.b.swivel||!nodes[cap].links.has(bases[0])) return fail('axis');
        const px=root.x+2*u.side,pz=root.z, angle=u.sweep*u.side;
        const set=new Set(moving),parts=[];
        for(const i of moving) {
            const {b}=nodes[i],f=b.fp,y=b.y+f.hp*.2;
            const x=f.x0+(f.w-1)/2-px,z=f.z0+(f.l-1)/2-pz;
            if(Math.abs(b.x-px-x*Math.cos(angle)-z*Math.sin(angle))>eps||
                Math.abs(b.z-pz-z*Math.cos(angle)+x*Math.sin(angle))>eps||
                Math.abs(b.y-root.y-(f.y0-root.fp.y0)*.4)>eps) return fail('axis');
            const nearby=[];
            for(const n of nodes) if(!set.has(n.i)&&n.i!==bases[0]) {
                const a=boxes[n.i];
                if(Math.abs(y-a.y)>=f.hp*.2+a.h-eps) continue;
                nearby.push({i:n.i,y:a.x,z:a.z,h:a.w,l:a.l});
            }
            parts.push({x,z,h:f.w/2,l:f.l/2,nearby});
        }
        const test=degrees=>{
            const a=angle+degrees*rad,c=Math.cos(a),s=-Math.sin(a);
            for(const p of parts) {
                const x=px+c*p.x-s*p.z,z=pz+s*p.x+c*p.z;
                for(const f of p.nearby) if(hits(p,f,x,z,c,s)) return f.i;
            }
            return null;
        };
        const range=limits(test,angle);
        if(range.reason) return {...range,i:moving[0]};
        return {...range,pivot:[px,root.y+.2,pz],members:moving};
    }
    function sweep(nodes,boxes,unit,bases,moving) {
        const fail=reason=>({reason,i:moving[0]});
        if(!bases.length||bases.length!==unit.count||!['front','back'].includes(unit.face)) return fail('axis');
        const first=nodes[bases[0]].b,py=first.y+.7,pz=first.z;
        if(bases.some(i=>Math.abs(nodes[i].b.z-pz)>eps||Math.abs(nodes[i].b.y-first.y)>eps||
            Math.abs(Math.cos(nodes[i].b.rotY))>eps)) return fail('axis');
        const caps=moving.filter(i=>nodes[i].d.isHinge==='top');
        if(caps.length!==bases.length||!bases.every(j=>caps.some(i=>nodes[i].links.has(j)))) return fail('axis');
        const angle=nodes[caps[0]].b.rotX||0,cs=Math.cos(angle),sn=Math.sin(angle);
        const parts=[],fixed=new Set(moving);
        // Reconstruct the rest pose independently from each grid location.
        for(const i of moving) {
            const {b,d}=nodes[i],f=b.fp;
            if(b.rotZ||Math.abs((b.rotX||0)-angle)>eps) return fail('axis');
            const y=f.y0*.4+d.height/2-py,z=f.z0+(f.l-1)/2-pz;
            const rendered=b.y+(b.rotX ? .48*d.width:d.height/2);
            if(Math.abs(rendered-(py+cs*y-sn*z))>eps||Math.abs(b.z-(pz+sn*y+cs*z))>eps||
                Math.abs(b.x-(f.x0+(f.w-1)/2))>eps) return fail('axis');
            const w=f.w/2,h=d.height/2,l=f.l/2,reach=Math.hypot(y,z)+Math.hypot(h,l);
            const nearby=[];
            for(const n of nodes) {
                if(fixed.has(n.i)||n.host!==undefined&&!n.d.isTire||d.isHinge==='top'&&bases.includes(n.i)) continue;
                const a=boxes[n.i];
                if(Math.abs(a.x-b.x)>=w+a.w-eps||Math.abs(a.y-py)>a.h+reach||Math.abs(a.z-pz)>a.l+reach) continue;
                nearby.push({a,i:n.i});
            }
            parts.push({y,z,h,l,nearby});
        }
        const test=degrees=>{
            const a=angle+degrees*rad,c=Math.cos(a),s=Math.sin(a);
            for(const p of parts) {
                const y=py+c*p.y-s*p.z,z=pz+s*p.y+c*p.z;
                if(y-p.h*Math.abs(c)-p.l*Math.abs(s)<-eps) return -1;
                for(const f of p.nearby) if(hits(p,f.a,y,z,c,s)) return f.i;
            }
            return null;
        };
        const range=limits(test,angle);
        if(range.reason) return {...range,i:moving[0]};
        return {...range,pivot:[first.x,py,pz],members:moving};
    }
    function limits(test,angle) {
        const rest=test(0);
        if(rest!==null) return {reason:'blocked',blocker:rest};
        const stops=[];
        function travel(sign) {
            let last=0;
            for(let j=1;j<=180;j++) {
                const deg=sign*j/2;
                if(Math.abs(angle+deg*rad)>Math.PI/2+1e-6) break;
                const obstacle=test(deg);
                if(obstacle!==null) {stops.push({degrees:deg,blocker:obstacle});break;}
                last=deg;
            }
            return Math.trunc(last);
        }
        const min=travel(-1),max=travel(1);
        if(max-min<3) return {reason:'blocked'};
        return {min,max,stops};
    }
    function inspect(model) {
        if(model?.fittings?.drive&&!model.reference)return window.StudForgeTechniques?.inspectDrive?.(model)||null;
        if(cache.has(model)) return cache.get(model);
        if(!model?.bricks?.length||model.reference||model.kind==='mosaic'||!model.bricks.every(b=>b.fp&&window.LEGO_PARTS[b.partId])) return null;
        const catalog=window.LEGO_PARTS;
        if(!model.bricks.some(b=>catalog[b.partId].isWheel||catalog[b.partId].isTire||catalog[b.partId].isHinge)) return null;
        const {nodes}=StudForgeContacts.analyze(model.bricks,catalog);
        const controls=[],issues=[],units=new Map(),boxes=nodes.map(box),wheels=[];
        let unsupported=0;
        for(const {i,b,d} of nodes) {
            const u=b.bearing||b.motionUnit;
            if(u) {
                if(!units.has(u)) units.set(u,{bases:[],moving:[]});
                units.get(u)[b.bearing?'bases':'moving'].push(i);
            } else if(d.isHinge==='top') unsupported++;
            if(d.isTire&&!nodes[nodes[i].host]?.d?.isWheel) issues.push({i,reason:'axis'});
            if(!d.isWheel) continue;
            const n=nodes[i],p=axle(n,nodes);
            if(!p||[n,...p.tires].some(({b,d})=>Math.abs(p.x-b.x)>eps||Math.abs(p.z-b.z)>eps||
                Math.abs(p.y-centre(b,d))>eps)) {
                issues.push({i,reason:'axis'});continue;
            }
            const members=[i,...n.extras];
            if(members.some(k=>[...nodes[k].edges].some(j=>j!==p.a.i&&!members.includes(j)))) {
                issues.push({i,reason:'locked'});continue;
            }
            const blocker=nodes.find(other=>{
                if(members.includes(other.i)||other===p.a) return false;
                const b=boxes[other.i];
                if(other.d.isWheel||other.d.isTire) return Math.abs(b.x-p.x)<b.w+p.width/2-eps&&
                    Math.hypot(b.y-p.y,b.z-p.z)<b.h+p.radius-eps;
                return rubs(p,b);
            });
            if(blocker||p.y-p.radius < -eps) issues.push({i,reason:'rub',blocker:blocker?.i});
            else wheels.push({members,axis:[1,0,0],factor:1,pivot:[p.x,p.y,p.z]});
        }
        if(wheels.length) controls.push({id:'wheels',label:'Wheel rotation',min:-180,max:180,joints:wheels,rangeNote:'Full turn'});
        for(const [unit,{bases,moving}] of units) {
            if(!moving.length) continue;
            if(unit.swivel&&!nodes[bases[0]]?.b.swivel){unsupported++;continue;}
            // A second attachment to the body locks an otherwise valid
            // hinge. Include external links pointing into the moving group.
            const set=new Set(moving);
            const locked=moving.find(i=>[...nodes[i].edges].some(j=>
                !set.has(j)&&!(bases.includes(j)&&nodes[i].d.isHinge==='top'&&nodes[i].links.has(j))));
            if(locked!==undefined) {issues.push({i:locked,reason:'locked'});continue;}
            const joint=(unit.swivel?swivel:sweep)(nodes,boxes,unit,bases,moving);
            if(joint.reason) {issues.push(joint);continue;}
            const {min,max,pivot,members,stops}=joint;
            const label=unit.swivel?(unit.side===1?'Right wing':'Left wing'):bases.length>1?'Lid':moving.some(i=>nodes[i].b.partId==='54200')?'Jaw':'Hinge';
            controls.push({id:'pivot'+controls.length,label,min,max,stops,
                rangeNote:min+'° to '+max+'° from rest',joints:[{members,pivot,axis:unit.swivel?[0,1,0]:[1,0,0],factor:1}]});
        }
        const info={rig:controls.length?{generated:true,lift:0,controls}:null,issues,unsupported};
        cache.set(model,info);
        return info;
    }
    window.StudForgeMechanics={alignWheels,alignSwivels,inspect};
})();
