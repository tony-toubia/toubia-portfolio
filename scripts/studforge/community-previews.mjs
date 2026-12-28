// Display-only fallbacks. All surfaces come from credited LDraw files. No
// installation of LDCad or LSynth and no third-party STL downloads are needed.
import fs from 'node:fs';
import path from 'node:path';
import {bake, read, root} from './piece-geometry.mjs';

// The physical ID and catalog description must independently agree on length.
// For example 75c66 says 63L, and 5102c43 says both 43L and 34.6 cm.
export function hoseLength(part, name) {
    const id = /^(75|5102|46215)c(\d+(?:\.\d+)?)$/.exec(part);
    const spec = /^(Hose Rigid 3mm|Hose, Pneumatic 4mm|Hose Soft 3mm) D\. (\d+(?:\.\d+)?)L(?: \/ ([\d.]+)(cm|mm))?$/.exec(name);
    if (!id || !spec || +id[2] !== +spec[2]) return;
    const family = {'75':'Hose Rigid 3mm', '5102':'Hose, Pneumatic 4mm', '46215':'Hose Soft 3mm'}[id[1]];
    if (family !== spec[1] || !(+id[2] > 0)) return;
    if (spec[3] && Math.abs(+spec[3] * (spec[4] === 'cm' ? 10 : 1) - +id[2] * 8) > .01) return;
    return +id[2];
}

// Straight-path forms of the end/segment/end templates. Keep the unbulged
// ends from 21767-f1 and the u9053 caps from 76277 at their original size.
// LDCad flexHose3mm-HQ uses the same 77.dat donor between u9053 ends.
function straightHose(pneumatic, length) {
    const span = length * 20;
    if (pneumatic) return [
        '1 16 0 0 0 0 1 0 1 0 0 0 0 1 71533k02.dat',
        '1 16 0 0 0 0 '+span+' 0 1 0 0 0 0 1 71533k03.dat',
        '1 16 '+span+' 0 0 0 -1 0 -1 0 0 0 0 1 71533k02.dat'
    ];
    return [
        '1 16 0 0 0 0 1 0 1 0 0 0 0 1 u9053.dat',
        '1 16 1 0 0 0 '+(span-2)+' 0 1 0 0 0 0 1 77.dat',
        '1 16 '+span+' 0 0 0 -1 0 -1 0 0 0 0 1 u9053.dat'
    ];
}

// Opposing 6625c01 connectors as in LDCad elec9vCableBricks-HQ. The wire
// enters each housing 16 LDU from its center at y=4.5, per LDraw 75652.
function twinWire(length) {
    const center = (length - 2) * 10;
    return [
        '1 16 '+(-center)+' 0 0 1 0 0 0 1 0 0 0 1 6625c01.dat',
        '1 256 '+(16-center)+' 4.5 0 0 '+(2*center-32)+' 0 1 0 0 0 0 1 993.dat',
        '1 16 '+center+' 0 0 -1 0 0 0 1 0 0 0 -1 6625c01.dat'
    ];
}

// Size the four existing surfaces of u151.dat by inside diameter. Use the
// closest standard ring to its 1.2 mm section so the two walls meet both
// faces exactly. The actual cut thickness is not established by the catalog.
function squareBand(rows, diameter) {
    if (rows.length !== 4 || !rows[0].endsWith(' 4-4cylo.dat') || !rows[3].endsWith(' 4-4ring6.dat')) {
        throw Error('Changed u151 template');
    }
    const radius = diameter / .8; // LDU
    const ring = Math.round(radius / 3);
    const section = radius / ring;
    return ['0 BFC INVERTNEXT', ...rows.map((row,i)=>{
        const f = row.split(' ');
        f[4] = (i===3 ? 1 : -1)*section/2;
        if (i<2) {
            f[7] = f[8] = radius + i*section;
            f[12] = section;
        } else {
            f[5] = f[10] = section;
            f[14] = '4-4ring'+ring+'.dat';
        }
        return f.join(' ');
    })];
}

export function addCommunityPreviews({lib, cache, credits, names, parents, parts, old,
    collisions, exact, shapes, storePack}) {
    const notes = {}, made = new Map();
    const available = part => names.has(part) && !exact[part] && !shapes[part] &&
        !old.has(part) && !collisions.has(part);
    function add(part, link, note) {
        if (!available(part)) return;
        if (!link || (!Array.isArray(link) && !Object.hasOwn(parts,link))) {
            throw Error('Missing preview source for '+part);
        }
        shapes[part] = link;
        notes[part] = note;
    }
    // Isolate these packs so adding a new length does not re-pack normal molds.
    // The original author/license header is checked by the regular baker, as
    // are all dependencies. Adaptations are documented in the public credits.
    function sample(id, template, title, refs) {
        if (made.has(id)) return made.get(id);
        const lines = read(path.join(lib,'parts',template+'.dat')).split(/\r?\n/);
        const original = lines.filter(line=>line.startsWith('1 '));
        const body = refs(original);
        if (!body.length || body.some(line=>!/^1 /.test(line) && line!=='0 BFC INVERTNEXT')) throw Error('Invalid template '+id);
        const header = lines.filter(line=>/^0 (Author:|!LICENSE |BFC CERTIFY )/.test(line));
        const file = path.resolve(cache,id+'.dat');
        fs.writeFileSync(file,['0 '+title,'0 Name: '+id+'.dat',...header,...body].join('\n'));
        const overlay = new Map([[id+'.dat',file]]);
        overlay.template = template;
        const doc = bake(lib,id,id,credits,overlay);
        const hash = storePack({[id]:doc});
        const link = [hash,id];
        made.set(id,link);
        return link;
    }

    const brick = 'Base shape only. Check the underside for the lowered cross supports missing here.';
    const wing = 'Similar wing. This preview has an underside notch. The listed wing has none.';
    for (const [part,source] of [['3009b','3009'],['3008b','3008'],['3010a','3010']]) {
        add(part,source,brick);
        for (const [child,links] of parents) {
            if (links.size === 1 && links.has(part)) {
                add(child,source,'Base shape only. The decoration and lowered underside supports are omitted.');
            }
        }
    }
    add('3933a','3933',wing);
    add('3934a','3934',wing);
    const fixed = 'Similar hose. The listed hose has fixed ends. This preview shows removable ends.';
    add('73590c03a',exact['73590c01a'],fixed);
    add('73590c03b',exact['73590c01b'],fixed);
    if (available('73590c02c')) {
        add('73590c02c',sample('preview-white-tabs','73590bp01','Flexible hose with white tabbed ends',
            rows=>rows.map(r=>r.endsWith(' 750.dat') ? r.replace(/^1 0 /,'1 15 ') : r)),
            'Base shape only. White ends shown on the tabbed hose.');
    }
    for (const length of [10,12]) {
        add('upn0258c'+length,exact['5102c'+length],
            'Size reference. A pneumatic tube shows the length and diameter of the classic hose.');
    }
    if (available('71509')) {
        const flyer = JSON.parse(read(root+'/data/omr/10124-1.json'));
        const band = flyer.parts.find(row=>row[0]==='10124 - rubber.ldr')?.[4];
        add('71509',band,'Shown stretched on the Wright Flyer. The 13 mm size refers to the relaxed band.');
    }
    add('upn0372a',exact['23229'],'Similar square band. Check the thickness against the catalog photo.');
    // BrickLink x137 covers both 70012 (22 mm) and 71156 (25 mm).
    // BrickLink x138 is 70158 (45 mm). See the source links in the README.
    for (const [part,diameter] of [['70012',22],['71156',25],['70158',45]]) {
        if (!available(part)) continue;
        const model = sample('preview-band-'+diameter,'u151','Square rubber band',rows=>squareBand(rows,diameter));
        add(part,model,diameter+' mm inside diameter. The square section has an approximate thickness.');
    }
    add('83197a',exact['14226c41'],'Similar studded cord. The studs are 40L apart. Check the overall length.');
    if (available('104702')) {
        add('104702',sample('preview-black-studs','14225','Braided cord with black end studs',
            rows=>rows.map(r=>r.endsWith(' 71149k01.dat') ? r.replace(/^1 16 /,'1 0 ') : r)),
            'Similar studded cord. The studs are 30L apart. Check the overall length.');
    }
    for (const part of ['194c01','194c02','194c04','16542']) {
        add(part,exact['4210'],'Nozzle only. Check the string color and length in the listing.');
    }

    for (const [part,name] of names) {
        if (!available(part)) continue;
        const length = hoseLength(part,name);
        if (length && length >= 1 && length <= 50) {
            const air = part.startsWith('5102c');
            const id = 'preview-'+(air?'pneumatic-':'flex-')+length;
            const link = sample(id,air?'21767-f1':'76277','Hose '+length+'L',
                ()=>straightHose(air,length));
            add(part,link,part.startsWith('46215c')
                ? 'Size reference. A rigid hose shows the length of this soft hose.'
                : 'Straight hose preview at the listed length. End details may vary.');
        } else if ((length > 50 && part.startsWith('5102c')) || part==='5102') {
            add(part,exact['5102c10'],'Short section only. Shown at 10L to make the tube ends visible.');
        } else if (/^78c\d+$/.test(part) && name.startsWith('Hose, Ribbed 7mm D.')) {
            add(part,exact['78c06'],'Short section only. Shown at 6L to make the ribs visible.');
        } else if (/^5306bc\d+$/.test(part) && name==='Wire with Brick 2 x 2 x 2/3 Pair, '+Number(part.slice(6))+'L') {
            const span = Number(part.slice(6));
            if (span >= 4 && span <= 48) {
                add(part,sample('preview-wire-'+span,'75652','Twin wire with electrical bricks',
                    ()=>twinWire(span)), 'Connector preview. The wire is shown straight with an approximate length.');
            } else if (span > 48) {
                add(part,exact['5306bc036'],'Connector preview. The wire is shortened and folded.');
            }
        } else if (part==='5306b') {
            add(part,exact['5306bc036'],'Connector preview. The wire length is unspecified.');
        } else if (/^765c\d+$/.test(part) && name.startsWith('Wire with 1-Prong Connectors,')) {
            add(part,exact['765c15'],'Connector preview. The wire is shortened and the plug style may vary.');
        } else if (/^766c\d+$/.test(part) && name.startsWith('Wire with 2-Prong Connectors,')) {
            add(part,sample('preview-twin-plugs','766bc03','Twin plugs with cable',rows=>rows),
                'Connector preview. The wire is shortened and the plug style may vary.');
        } else if (/^56823(?:c[\d.]+)?$/.test(part) && name.startsWith('String Cord Thin (0.5mm)')) {
            // Keep both end segments at the same twist phase. Removing 464 LDU
            // skips exactly 58 complete windings of the 200 mm reference.
            const cord = sample('preview-twisted','56823','Twisted cord section',rows=>{
                if (rows.length !== 1999 || !rows.at(-1).startsWith('1 16 0 0 -500 ')) throw Error('Changed 56823 template');
                return [...rows.slice(0,142),rows.at(-1).replace(' -500 ',' -36 ')];
            });
            add(part,cord,'Short section only. This twisted cord is 0.6 mm thick. The listed cord is 0.5 mm.');
        } else if (/^(?:(?:14728|7916|37597)(?:c[\d.]+)?|21474|21478|23241)$/.test(part) && /^String Cord (Medium Thickness|Poly,)/.test(name)) {
            // LDCad stringStuds-HQ uses this same braided donor. Take only
            // the continuous central section of 71149, excluding both studs.
            const braid = sample('preview-braid','71149','Braided cord section',rows=>
                rows.filter(r=>r.endsWith(' 71149k02.dat') && Math.abs(+r.split(' ')[2])<=24));
            add(part,braid,'Short section only. The 1.2 mm braid illustrates the cord. Thickness and weave may vary.');
        }
    }
    return notes;
}
