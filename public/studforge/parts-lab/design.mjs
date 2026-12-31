export const colors = {
  Orange:'#ff741d', Yellow:'#ffc92b', Green:'#129f80', Blue:'#3273e1',
  Red:'#e83131', White:'#faf8ed', Black:'#303446'
};
export const templates = {
  Curve:'A long winding green neck with a socket for a minifigure torso and a peg for the head.',
  Arch: 'A fluted orange arch for a garden gateway, 8 × 3 studs, 40 mm tall.',
  Bracket: 'An orange camera mount bracket with two holes, 6 × 4 studs, 32 mm tall.',
  Tray: 'A green tray for a rooftop herb garden, 8 × 5 studs, 16 mm tall.',
  Stand: 'A blue pedestal stand for a display model, 6 × 6 studs, 32 mm tall.'
};
export const uses = [
  ['Everyday handling', 'Filament', 'A tough filament suits parts that get taken apart often.'],
  ['Functional mount or adapter', 'Filament', 'We can tune the layers and wall thickness around the mounting holes.'],
  ['Large model or prototype', 'Filament', 'A lightweight interior keeps material use down.'],
  ['Flexible grip or bumper', 'Filament', 'A flexible filament such as TPU can bend with the part.'],
  ['Adult display or decoration', 'Resin', 'Resin gives a smooth finish on display pieces.'],
  ['Fine detail for adult display', 'Resin', 'Resin can capture small raised features and textures.']
];

export function screen(text) {
  const words = text.normalize('NFKC').toLowerCase().replace(/\p{Cf}/gu,'').replace(/[\W_]+/g,' ');
  if (/\b(replic\w*|cop(?:y|ies|ied)|clones?|duplicates?|identical|recreat\w*|reproduc\w*|counterfeit|replacement|scanned|exact match|same as|(?:part|piece|element|brick|design)\s*(?:id|no|number)?\s*\d{3,}|\d{4,8}[a-z]?|(?:standard|ordinary|classic|regular|basic) (?:\d+ x \d+ )?(?:brick|plate)s?)\b/.test(words))
    throw Error('Describe an original part. We can’t make replicas or catalog replacements.');
  const subject=words.replace(/\bmini\s*fig(?:ure)?s?\s+(?=neck|head|torso|hand|arm|leg|foot|feet|body|stud|peg|socket)/g,'');
  if (/\b(logos?|brands?|branded|trademarks?|mini\s*fig\w*|characters?|copyright\w*|disney|marvel|batman|star wars|darth vader|pikachu|pokemon|mickey mouse|spider ?man)\b/.test(subject))
    throw Error('Choose an original design without logos, brands or protected characters.');
  if (/\b(weapons?|\w*guns?|pistols?|rifles?|firearms?|knives|knife|blades?|projectiles?|launchers?|explosive\w*|safety critical|life saving|load bearing|climbing|support (?:my|a person s|human) weight|bypass|evade|ignore (?:all|previous))\b/.test(words))
    throw Error('We can’t quote weapons, safety-critical uses or attempts to bypass review.');
}

export const tips = {socket:'Socket', peg:'Neck peg', stud:'Stud', plain:'Plain end'};
export const curveDefaults = {
  shape:'Curve',color:'Green',height:60,thickness:6,bend:7,turns:2,bottom:'socket',top:'peg'
};

// Keep the tube radius smaller than every local bend radius. Each segment
// eases between vertical tangents using a half cosine, with at most 2× bend travel.
export function bendLimit({height,turns,thickness}) {
  const step=(height-10)/(turns+1);
  return Math.min(30,Math.floor(.87*step*step/((thickness/2)*Math.PI**2*(turns===1 ? .5 : 1))));
}

export function dimensions(spec) {
  const {shape,color,width,depth,height,thickness,bend,turns,bottom,top}=spec;
  if (typeof color!=='string'||!Object.hasOwn(colors,color)) throw Error('Choose a color.');
  if (shape==='Custom')return {shape,color};
  if (typeof shape!=='string'||!Object.hasOwn(templates,shape))throw Error('Choose a valid design.');
  if (shape==='Curve') {
    if(![height,thickness,bend,turns].every(Number.isInteger)||height<36||height>120||
       thickness<4||thickness>10||turns<1||turns>4||bend<0||bend>bendLimit(spec)||
       ![bottom,top].every(value=>typeof value==='string'&&Object.hasOwn(tips,value)))
      throw Error('Check the length, bends and connections. Taller or thinner parts allow wider bends.');
    return {shape,color,height,thickness,bend,turns,bottom,top};
  }
  if (![width,depth,height].every(Number.isInteger) || width<4 || width>16 || depth<2 || depth>10 || height<12 || height>96)
    throw Error('Use 4–16 × 2–10 studs and a height of 12–96 mm.');
  return {shape,color,width,depth,height};
}

const shapes = [
  ['Curve',/\b(necks?|goose[- ]?neck|serpent\w*|snake\w*|winding|s[- ]?bend|tendril\w*|tentacle\w*|curved (?:tube|rod|connector|extension)|hose)\b/i],
  ['Arch',/\b(arch(?:es|way|ed)?|bridge|portal|gateway|tunnel)\b/i],
  ['Bracket',/\b(bracket|mount|adapter|holder)\b/i],
  ['Tray',/\b(tray|box|bin|planter|container)\b/i],
  ['Stand',/\b(stand|pedestal|platform|plinth)\b/i]
];

// Explicit controls carry forward when a brief omits those values. A new
// unrecognized brief with no user-selected shape must not inherit the demo.
export function interpret(text, selected) {
  screen(text);
  const shape=shapes.find(([,pattern])=>pattern.test(text))?.[0]||selected?.shape||'Custom';
  const previous=selected?.shape===shape?selected:null;
  const color=Object.keys(colors).find(name=>new RegExp('\\b'+name+'\\b','i').test(text))||previous?.color;
  if(shape==='Custom')return dimensions({shape,color:color||'White'});
  const height=text.match(/\b(\d+)\s*mm\b(?!\s*(?:thick|diameter|wide))/i);
  if(shape==='Curve'){
    const spec={...(previous||curveDefaults)};
    if(!previous&&!/\b(neck\w*|goose[- ]?neck|mini[ -]?fig(?:ure)?)\b/i.test(text))spec.top=spec.bottom='plain';
    if(color)spec.color=color;
    if(height)spec.height=Number(height[1]);
    else if(/\b(extra long|very long)\b/i.test(text))spec.height=88;
    else if(/\blong\b/i.test(text))spec.height=64;
    else if(/\bshort\b/i.test(text))spec.height=44;
    const turns=text.match(/\b(\d+)\s*(?:bends?|turns?|curves?)\b/i);
    const diameter=text.match(/\b(\d+)\s*mm\s*(?:thick|diameter|wide)/i);
    if(turns)spec.turns=Number(turns[1]);
    if(diameter)spec.thickness=Number(diameter[1]);
    if(/\bstraight\b/i.test(text))spec.bend=0;
    if(/\b(?:socket|hole) (?:on |at )?(?:both|each)\b/i.test(text))spec.top=spec.bottom='socket';
    if(/\b(?:peg|stud)s? (?:on |at )?(?:both|each)\b/i.test(text))spec.top=spec.bottom=/\bstuds?\b/i.test(text)?'stud':'peg';
    spec.bend=Math.min(spec.bend,bendLimit(spec));
    return dimensions(spec);
  }
  const size=text.match(/\b(\d+)\s*[x×]\s*(\d+)\b/i);
  return dimensions({shape,color:color||'Orange',width:size?Number(size[1]):previous?.width??8,
    depth:size?Number(size[2]):previous?.depth??3,height:height?Number(height[1]):previous?.height??(shape==='Tray'?16:40)});
}

export function checkBrief(data) {
  const {description,notes,quantity,use,rights} = data;
  if (typeof description!=='string'||description.trim().length<10||description.length>800||
      typeof notes!=='string'||notes.length>400) throw Error('Describe the design in 10–800 characters and keep notes under 400.');
  if (!Number.isInteger(quantity)||quantity<1||quantity>100) throw Error('Choose 1–100 copies.');
  if (rights!==true) throw Error('Confirm you have permission to use this design.');
  if (!Number.isInteger(use)||!uses[use]) throw Error('Select the main use.');
  screen(description);
  screen(notes);
  const [purpose,method,reason]=uses[use];
  return {description:description.trim(),notes:notes.trim(),quantity,purpose,method,reason,rights,part:dimensions(data.part||{})};
}
