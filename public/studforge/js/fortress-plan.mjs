// Shared allowlist. No generated coordinates, part IDs, code or copy enter the study.
export const fields={
    roof:['gable','battlements'], crossing:['gate','gallery'], pose:['soaring','mantled'],
    banner:['DARK_BLUE','DARK_RED','GREEN'], scales:['DARK_RED','GREEN','DARK_BLUE']
};
export const examplePrompt='A medieval watchtower for knights and archers with a dragon sitting on top of a stretch of the garrison wall.';
export function matches(prompt) {
    return /\bdragon\b.{0,36}\b(on|atop|above|perched|sitting|stands|resting|guarding)\b.{0,38}\b(walls?|ramparts?|battlements?|gatehouse)\b/i.test(prompt)
        && /\b(watch ?tower|castle|fortress|guard tower|garrison)\b/i.test(prompt)
        && /\b(knights?|archers?|guards?|bowm[ae]n)\b/i.test(prompt)
        && !/\b(no|not|without|flying|attacking|beneath|under|behind|outside|lego|licensed|black|white|purple|yellow|orange|pink|golden|exclude|omit|fighting|versus|two dragons|slayer|robot|spaceship|modern|replica|exact|logo|mascot|school|model of|from the|mosaic)\b/i.test(prompt);
}
export function clean(plan) {
    if(!plan||!Object.entries(fields).every(([key,allowed])=>allowed.includes(plan[key])))return null;
    return Object.fromEntries(Object.keys(fields).map(k=>[k,plan[k]]));
}
export function studies(prompt,variant=0) {
    const colors={red:'DARK_RED',green:'GREEN',blue:'DARK_BLUE'};
    const requested=colors[prompt.toLowerCase().match(/\b(red|green|blue) dragon\b/)?.[1]];
    return [0,1].map(i=>({
        roof:i?'battlements':'gable',crossing:(i+variant)%2?'gallery':'gate',
        pose:(i+Math.floor(variant/2))%2?'mantled':'soaring',
        banner:fields.banner[(i+variant)%3],scales:requested||fields.scales[(i+variant)%3],
    }));
}
