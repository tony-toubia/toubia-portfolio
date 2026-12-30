// Turn the same prompt into buildable alternatives using the catalog builders.
// All options go through the actual generator and keep their replay parameters.
(() => {
    const named = /\b(mascot|school(?! bus)|elementary|university|college|team|logo|emblem|brand|replica|based on|exact|looks like|named|version of|from the|star wars|marvel|disney|highlands?|pokemon)\b/i;
    const fields = {roof:'roof',roofs:'roof',walls:'primary',body:'primary',stripe:'secondary',stripes:'secondary',
        wing:'wing',wings:'wing',sail:'sail',sails:'sail',flag:'accent',banner:'accent',trim:'trim',ground:'ground',grass:'ground',water:'water',windows:'glass',eyes:'eye'};
    const nums={one:1,two:2,three:3,four:4,five:5,six:6,seven:7,eight:8,nine:9};

    function interpret(generator,parsed) {
        const {builder,key}=generator.pickBuilder(parsed);
        const colors={}, features={}, words=parsed.words, general=[];
        for(let i=0;i<words.length;i++) {
            const color=generator.colorWords[words[i]];
            if(!color) continue;
            const tone=/^(dark|light)$/.test(words[i-1]) ? generator.colorId(words[i-1]+' '+words[i]) : color;
            const target=/^(racing|pitched|gable|gabled|flat|swept|wide|soaring|long)$/.test(words[i+1]) ? words[i+2] : words[i+1];
            const role=Object.hasOwn(fields,target) && fields[target];
            if(role) colors[role]=tone;
            else if(!general.includes(tone)) general.push(tone);
        }
        const t=parsed.text;
        const feature=(key,pattern)=>{
            const match=t.match(new RegExp('\\b(?:(no|without|omit)\\s+)?(?:a |an |the )?(?:(?!(?:no|without|omit)\\b)[a-z]+ )?('+pattern+')\\b'));
            if(match) features[key]=!match[1];
        };
        for(const k of ['moat','flag','garden','chimney','spoiler','gantry']) feature(k,k);
        feature('stripe','stripes?');
        if(builder?.kind==='mech') {
            feature('guns','shoulder (?:guns?|cannons?)');
            if (/\bclaws?\b/.test(t)) features.arms='claws';
        }
        if(builder?.kind==='creature') {
            feature('wings','wings?|winged|flying');
            if (/\b(swept|folded|narrow) wings/.test(t)) features.profile='swept';
            if (/\b(soaring|wide|long|outstretched) wings/.test(t)) features.profile='soaring';
            if (/\b(long|no|without a) tail\b/.test(t)) features.tail=t.includes('long tail')?'long':'none';
        }
        const count=t.match(/\b([1-9]|one|two|three|four|five|six|seven|eight|nine)[ -](story|storey|stories|storeys|floors?|stages?|tiers?)\b/);
        if(count) {
            const n=nums[count[1]]||Number(count[1]);
            if(count[2].startsWith('tier')) features.tiers=String(Math.max(3,Math.min(6,n)));
            else if(count[2].startsWith('stage')) features.stages=String(Math.max(3,n));
            else features.stories=String(Math.min(3,n));
        }
        if(/\bflat roof/.test(t)) features.roof='flat';
        if(/\b(pitched|gable|gabled) roof/.test(t)) features.roof='gable';
        if(/\btall towers?/.test(t)) features.towers='tall';
        if(/\b(monster|huge|big|oversized) (wheels|tires|tyres)/.test(t)) features.wheels='monster';
        return {builder,key,colors,features,general};
    }

    function canSuggest(generator,prompt) {
        if(window.StudForgeArena?.matches(prompt)) return true;
        if(named.test(prompt) || window.StudForgeArt.artwork(prompt) || /\b[A-Z][a-z]+ [A-Z][a-z]+ (?:in|of|from) [A-Z]/.test(prompt)) return false;
        const parsed=generator.parse(prompt), {builder,key}=generator.pickBuilder(parsed);
        if(/\b(wearing|riding|holding|carrying|shaped like|resembling|powered|in the style of|millennium falcon|lamborghini|ferrari|porsche|batmobile|godzilla)\b/i.test(prompt)) return false;
        if(!builder || /^(standee|monogram)$/.test(builder.kind)) return false;
        // Unknown proper names attached to a generic kind need the reference path.
        if(!parsed.subject.includes(key) && !parsed.has(...builder.keys.filter(k=>parsed.subject.includes(k)))) return false;
        return true;
    }

    function similarity(a,b) {
        let common=0;
        for(const pos of b) if(a.has(pos)) common++;
        return common/(a.size+b.size-common);
    }

    function options(generator,prompt,variant=0) {
        if(!canSuggest(generator,prompt)) return [];
        if(window.StudForgeArena?.matches(prompt)) {
            return [false,true].map(open=>{
                const blueprint=window.StudForgeArena.concertHall(open), {name,description}=blueprint;
                const opts={fasteners:2,bond:2,blueprint,concept:{id:'ready-o2',name,identity:'The O2 Arena in London'}};
                const model=generator.generateFromPrompt(prompt,variant,opts);
                return {name,description,seed:variant,opts,model};
            }).filter(item=>!window.StudForgeConcept.quality(item.model,prompt).length);
        }
        const parsed=generator.parse(prompt), {colors,features}=interpret(generator,parsed);
        const candidates=[];
        for(let i=0;i<6;i++) {
            const n=i%3;
            const scale=parsed.scaleWord ? parsed.scale : [1.25,1,1.55][n];
            const opts={fasteners:2,scale,features:{...features},colors:{...colors}};
            const seed=variant*7+i;
            const template=candidates[0]?.model;
            if(template && n) for(const option of template.options) {
                const k=option.id;
                if(Object.hasOwn(features,k) || ['guns','minifig','arms','tail','wings'].includes(k) || parsed.has(k)) continue;
                if(option.type==='bool') opts.features[k]=n===2;
                else if(option.choices?.length) opts.features[k]=option.choices[n===2?option.choices.length-1:0];
            }
            const model=generator.generateFromPrompt(prompt,seed,opts);
            if(model.kind==='monogram'||model.bricks.length<15||model.bricks.length>2000 || model.anchor.stuck || model.anchor.struts || model.anchor.dropped) continue;
            if(window.StudForgeConcept.overlaps(model)) continue;
            // Ignore randomized scatter and the plate under the model.
            const shape=new Set(model.bricks.filter(b=>b.fp.y0>0 && (b.fp.y0>1 || b.fp.w*b.fp.l>1))
                .map(b=>[b.partId,b.x,b.y,b.z,b.rotY].join(',')));
            if(!shape.size) continue;
            if(candidates.some(c=>similarity(c.shape,shape)>.8)) continue;
            const types=new Set(model.bricks.map(b=>b.partId)).size;
            const detail=model.bricks.filter(b=>!['Bricks','Plates'].includes(window.LEGO_PARTS[b.partId]?.category)).length;
            const dimensions=model.dims;
            const score=Math.min(35,types)+Math.min(20,detail)+Math.min(10,dimensions.h)+(i===0?12:0);
            candidates.push({model,seed,opts,score,shape});
            if(candidates.length>=4) break;
        }
        const out=[];
        while(candidates.length && out.length<3) {
            candidates.sort((a,b)=>b.score-a.score);
            const best=candidates.shift();
            out.push(best);
            for(const c of candidates) {
                c.score-=50*similarity(best.shape,c.shape);
            }
        }
        return out.map(({model,seed,opts})=>{
            const details=[];
            for(const o of model.options) {
                const v=opts.features[o.id] ?? o.default;
                if(o.id==='profile') details.unshift(({fan:'Fan wings with layered feathers',swept:'Slim backswept wings',soaring:'Wide soaring wings'})[v]);
                else if(o.id==='stories') details.unshift(v==='1'?'Single story':v+' stories');
                else if(o.type==='bool' && v && !['minifig','wings'].includes(o.id)) details.push(o.label);
                else if(o.type==='bool' && !v && Object.hasOwn(features,o.id)) details.push('No '+o.label.toLowerCase());
                else if(o.type==='choice' && !['normal','auto'].includes(v)) details.push(o.label+' '+v);
            }
            if(colors.wing && !model.options.some(o=>o.id==='profile')) details.push(generator.shortColor[colors.wing]+' wings');
            if(colors.roof) details.push(generator.shortColor[colors.roof]+' roof');
            const description=details.length ? details.slice(0,4).join(' · ') :
                model.description.split('. ')[0].replace(/^A \d+-piece (.*?) with /,'').replace(/^./,v=>v.toUpperCase())+'.';
            return {name:model.name,seed,opts,model,description};
        });
    }
    window.StudForgeDesign={options,interpret,canSuggest};
})();
