// Stud-space surface data shared by procedural parts, the LDraw cache and the inspector.
// Three r152 uses linear working colors. The palette itself stays in sRGB.
window.StudForgeABS = (() => {
    let maps;
    function textures() {
        if (maps) return maps;
        const n=256, size=n*n, tau=Math.PI*2;
        const surface=new Uint8Array(size*4), finish=new Uint8Array(size*4);
        const height=new Float32Array(size), marks=new Float32Array(size);
        let seed=1927;
        const random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
        // Repeat every edge stroke into the neighbouring tile. The height derivatives
        // below also wrap, so the normal field stays continuous across tile boundaries.
        const index=(x,y)=>((x+n)%n)+n*((y+n)%n);
        for(let i=0;i<size;i++) height[i]=random();
        for(let i=0;i<110;i++) {
            const x=random()*n, y=random()*n, angle=random()*tau, length=4+random()*32;
            for(let j=0;j<length;j++) marks[index(Math.round(x+j*Math.cos(angle)),Math.round(y+j*Math.sin(angle)))]=.32*Math.sin(Math.PI*j/length);
        }
        // Original StudForge monogram. Store a height derivative, never an ink layer.
        const canvas=document.createElement('canvas');
        canvas.width=canvas.height=n;
        const ctx=canvas.getContext('2d');
        ctx.fillStyle='white'; ctx.font='900 116px sans-serif';
        ctx.textBaseline='middle'; ctx.textAlign='center'; ctx.fillText('SF',128,134);
        const ink=ctx.getImageData(0,0,n,n).data;
        const sample=(x,y)=>ink[4*index(x,y)+3]/255;
        for(let y=0;y<n;y++) for(let x=0;x<n;x++) {
            const i=index(x,y), k=i*4;
            const u=x/n-.5, v=y/n-.5, r=Math.hypot(u+.09*Math.sin(tau*v),v*.72);
            const ridge=Math.max(0,1-r*2.6)*(.5+.5*Math.cos(46*tau*r));
            const dx=height[index(x+1,y)]-height[index(x-1,y)];
            const dy=height[index(x,y+1)]-height[index(x,y-1)];
            surface[k]=128+dx*95; surface[k+1]=128+dy*95; surface[k+2]=255; surface[k+3]=255;
            finish[k]=128+108*(sample(x-2,y)-sample(x+2,y));
            finish[k+1]=Math.round(255*(.15+.04*ridge+.015*height[i]+.12*marks[i]));
            finish[k+2]=128+108*(sample(x,y+2)-sample(x,y-2));
            finish[k+3]=255;
        }
        const texture=bytes=>{
            const t=new THREE.DataTexture(bytes,n,n);
            t.wrapS=t.wrapT=THREE.RepeatWrapping;
            t.generateMipmaps=true; t.minFilter=THREE.LinearMipmapLinearFilter; t.magFilter=THREE.LinearFilter;
            t.needsUpdate=true;
            return t;
        };
        return maps={normal:texture(surface),finish:texture(finish)};
    }

    // Cap coordinates are assigned before studs are rotated and merged, including
    // sideways LDraw studs. Hollow studs deliberately have no stamp.
    function stamp(g,r,h) {
        const p=g.attributes.position, a=g.attributes.normal, uv=new Float32Array(p.count*2);
        // Negative coordinates reserve the stud wall and lip. They must never
        // inherit a slope's frosted finish.
        uv.fill(-1);
        for(let i=0;i<p.count;i++) if(a.getY(i)>.98 && p.getY(i)>=h-.002) {
            uv[i*2]=.5+.495*p.getX(i)/r;
            uv[i*2+1]=.5+.495*p.getZ(i)/r;
        }
        g.setAttribute('sfCap',new THREE.BufferAttribute(uv,2));
        return g;
    }
    function prepare(g,part) {
        if(g.attributes.sfFace) return;
        const {position:p,normal:a,sfCap:cap}=g.attributes;
        const uv=new Float32Array(p.count*2), face=new Uint8Array(p.count);
        const slope=part?.isSlope || /slope|roof tile/i.test(part?.name);
        const plate=(part?.isPlate || part?.isTile || /plate|tile/i.test(part?.name)) && (part?.width||0)*(part?.length||0)>=4;
        for(let i=0;i<p.count;i++) {
            const x=Math.abs(a.getX(i)),y=Math.abs(a.getY(i)),z=Math.abs(a.getZ(i));
            if(cap && cap.getX(i)>0) {
                face[i]=1; uv[2*i]=cap.getX(i); uv[2*i+1]=cap.getY(i); continue;
            }
            if(slope && (!cap || cap.getX(i)===0) && a.getY(i)>.21 && y<.97 && Math.max(x,z)>.24) face[i]=2;
            if(plate && a.getY(i)<-.98) face[i]=3;
            uv[2*i]=(x>y && x>z?p.getZ(i):p.getX(i))*.5;
            uv[2*i+1]=(y>=x && y>=z?p.getZ(i):p.getY(i))*.5;
        }
        g.setAttribute('uv',new THREE.BufferAttribute(uv,2));
        g.setAttribute('sfFace',new THREE.BufferAttribute(face,1));
        g.deleteAttribute('sfCap');
    }

    function shader(s) {
        s.vertexShader='attribute float sfFace; varying float vMold;\n'+s.vertexShader.replace('#include <begin_vertex>',`
            #include <begin_vertex>
            vMold = sfFace;`);
        s.fragmentShader='varying float vMold;\n'+s.fragmentShader
            .replace('#include <roughnessmap_fragment>',`
                vec3 finish = texture2D(roughnessMap, vRoughnessMapUv).rgb;
                float grain = 1. - step(.1,abs(vMold-2.));
                float bodyRoughness=roughness;
                float skinRoughness=clearcoatRoughness;
                #ifdef USE_COLOR
                    float lum=dot(diffuseColor.rgb,vec3(.2126,.7152,.0722));
                    bodyRoughness=.15+.055*lum;
                    skinRoughness=.085+.055*lum;
                #endif
                float roughnessFactor = mix(clamp(bodyRoughness + finish.g - .16,.12,.24),.45,grain);`)
            .replace('#include <normal_fragment_maps>',`
                vec3 relief = texture2D(normalMap, vNormalMapUv).xyz*2.-1.;
                relief.xy *= normalScale + vec2(grain*.21);
                if(abs(vMold-1.)<.1) relief.xy += (finish.rb*2.-1.)*.38;
                if(vMold>2.9) {
                    vec2 pin = fract(vNormalMapUv+.25)-.5;
                    float d = length(pin);
                    relief.xy += pin*.52*(1.-smoothstep(.001,.009,abs(d-.072)))
                                  * (1.-smoothstep(.002,.009,fwidth(d)));
                }
                normal=normalize(tbn*relief);`)
            .replace('#include <clearcoat_normal_fragment_begin>',`
                #include <clearcoat_normal_fragment_begin>
                #ifdef USE_CLEARCOAT
                    clearcoatNormal=normal;
                #endif`)
            .replace('#include <lights_physical_fragment>',`
                #include <lights_physical_fragment>
                material.clearcoatRoughness=mix(clamp(skinRoughness+geometryRoughness,.08,1.),.36,grain);`)
            .replace('#include <output_fragment>',`
                #if NUM_DIR_LIGHTS > 0 && !defined(USE_TRANSMISSION)
                    float rim=pow(max(0.,1.-abs(dot(normal,normalize(vViewPosition)))),3.);
                    float wrap=max(0.,.22-dot(normal,directionalLights[0].direction));
                    outgoingLight+=.047*rim*wrap*sqrt(diffuseColor.rgb)*directionalLights[0].color;
                #endif
                #include <output_fragment>`);
    }
    function coat(m) {
        const t=textures();
        m.normalMap=t.normal; m.normalScale.set(.02,.02); m.roughnessMap=t.finish;
        m.onBeforeCompile=shader;
        m.customProgramCacheKey=()=> 'studforge-abs-v1';
        m.needsUpdate=true;
    }
    return {prepare,stamp,coat};
})();
