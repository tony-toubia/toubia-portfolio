// Read only the shipped index, manifest and compact models. No downloads or model writes.
// Run node scripts/studforge/audit-steps.mjs [kit-id ...] for per-kit examples.
import {readFileSync} from 'node:fs';
import {checkAccess} from './step-access.mjs';

const root = new URL('../../public/studforge/data/omr/', import.meta.url);
const read = file => JSON.parse(readFileSync(new URL(file, root), 'utf8'));
const manifest = read('../ldraw/manifest.json');
const threshold = 14; // The legacy importer's threshold for splitting a step.

function inspect({id, file}) {
    const model = read(file);
    const groups = new Map();
    for (const b of model.bricks) {
        const step = b[14];
        if (!groups.has(step)) groups.set(step, {step, count: 0, subs: new Set()});
        if (model.parts[b[0]][3] === 'segment') continue; // decorative geometry only
        const group = groups.get(step);
        group.count++;
        group.subs.add(b[15]);
    }
    // Same dense numbering as the viewer, including steps with only visual details.
    const steps = [...groups.values()].sort((a,b) => a.step - b.step);
    const largest = steps.reduce((a,b) => a.count >= b.count ? a : b);
    const fileSteps = model.stats?.fileSteps;
    const kind = model.stepKind ?? (fileSteps === 1 ? 'legacy single group' : 'legacy multiple groups');
    const access = checkAccess(model, manifest.parts);
    return {
        id, name: model.name, kind, fileSteps, displayed: steps.length,
        largest: largest.count, at: steps.indexOf(largest) + 1, groupsAtLargest: largest.subs.size,
        large: steps.filter(s => s.count > threshold).length,
        mixed: steps.filter(s => s.subs.size > 1).length,
        visualOnly: steps.filter(s => !s.count).length,
        accessFlags: access.length,
        firstFlag: access[0]?.step,
    };
}

const kits = read('index.json').models.map(inspect);
const summarize = group => ({
    kits: group.length,
    withLargeSteps: group.filter(k => k.large).length,
    withMixedGroups: group.filter(k => k.mixed).length,
    withVisualOnlySteps: group.filter(k => k.visualOnly).length,
    withAccessFlags: group.filter(k => k.accessFlags).length,
    moreStepsThanInput: group.filter(k => k.displayed > k.fileSteps).length,
});
console.log('Review candidates only. Large means over ' + threshold + ' pieces. Mixed means multiple submodel IDs.');
console.log('Access flags count upright bricks or plates with earlier parts directly above and below a shared stud.');
console.table(Object.fromEntries([...Object.entries(Object.groupBy(kits, k => k.kind)), ['total',kits]]
    .map(([kind, group]) => [kind, summarize(group)])));
const ids = process.argv.slice(2);
if (ids.includes('access')) {
    console.table(kits.filter(k => k.accessFlags).map(({id, name, accessFlags, firstFlag}) =>
        ({id, name, accessFlags, firstFlag})));
} else {
    console.table(ids.length ? kits.filter(k => ids.includes(k.id)) : kits.sort((a,b) => b.largest - a.largest).slice(0,10));
}
