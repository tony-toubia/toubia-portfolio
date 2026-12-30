// Shared by the offline MPD compiler, tests and the opt-in assembly viewer.
export const hasGuide = ref => /^[\w-]+$/.test(ref?.setId || '') && /^[0-9a-f]{12}$/.test(ref?.guide || '');

// Cache invalidation only. Bind each occurrence to its original order and pose,
// independently of the viewer's renumbered layers, joint angles and tray state.
export function signature(bricks) {
    let value = 2166136261;
    for (const b of bricks) {
        const key = JSON.stringify([b.partId,b.geometryId,b.color,!!b.segment,b.x,b.y,b.z,...(b.matrix||[
            b.rotX||0,b.rotY||0,b.rotZ||0,b.fp,b.links,!!b.ghost,
        ])]);
        for (let i = 0; i < key.length; i++) value = Math.imul(value ^ key.charCodeAt(i), 16777619);
    }
    return (value >>> 0).toString(16);
}

function range(module) {
    return Array.from({length:module.end-module.start}, (_,i) => i+module.start);
}

// Build one example in isolation. Its inventory includes the corresponding
// occurrences in all copies. Joining the result never consumes more bricks.
export function inventory(plan, step) {
    if (step.join) return [];
    const scope = plan.modules[step.at];
    const out = step.add.slice();
    for (const id of scope.copies || []) {
        const shift = plan.modules[id].start - scope.start;
        for (const i of step.add) out.push(i + shift);
    }
    return out;
}

// Keep the authored indexes for existing bookmarks. Consecutive fragments
// of one string or hose should appear as a single visual change.
export function displayGuide(plan, bricks) {
    const steps = [], original = [];
    let fragments;
    for (const [i,step] of plan.steps.entries()) {
        if (step.add?.every(j=>bricks[j].segment)) {
            if (fragments?.at === step.at) {
                fragments.add.push(...step.add);
                continue;
            }
            fragments = {...step,add:step.add.slice()};
            steps.push(fragments);
        } else {
            fragments = null;
            steps.push(step);
        }
        original.push(i);
    }
    return {...plan,steps,original};
}

export function frame(plan, index) {
    const step = plan.steps[index], visible = [];
    let active;
    for (let i = 0; i <= index; i++) {
        const current = plan.steps[i];
        if (current.at !== step.at) continue;
        active = current.add || current.join.flatMap(id => range(plan.modules[id]));
        visible.push(...active);
    }
    return {step, scope:plan.modules[step.at], visible, active};
}

export function validateGuide(plan, id, bricks) {
    const check = ok => { if (!ok) throw Error('This guide does not match the current model.'); };
    check(plan.version === 1 && plan.id === id && plan.signature === signature(bricks));
    const {modules,steps} = plan;
    const built = new Set(), joined = new Set(), counts = new Map();
    check(modules[0].start === 0 && modules[0].end === bricks.length);
    for (const s of steps) {
        const scope = modules[s.at];
        check(scope && !joined.has(s.at) && !!s.join !== !!s.add);
        let n = 0;
        if (s.join) {
            const [id,...copies] = s.join, child = modules[id];
            check(JSON.stringify(child.copies || []) === JSON.stringify(copies));
            check(counts.get(id) === child.end - child.start);
            for (const k of s.join) {
                const m = modules[k];
                check(m.parent === s.at && !joined.has(k) && m.start >= scope.start && m.end <= scope.end);
                check(m.end - m.start === child.end - child.start);
                if (k !== id) for (let j = 0; j < m.end - m.start; j++) {
                    const a = bricks[child.start+j], b = bricks[m.start+j];
                    check(a.partId === b.partId && a.color === b.color && a.geometryId === b.geometryId && !!a.segment === !!b.segment);
                }
                joined.add(k);
                n += m.end - m.start;
            }
        } else {
            for (const i of s.add) check(i >= scope.start && i < scope.end);
            for (const i of inventory(plan,s)) {
                check(bricks[i] && !built.has(i));
                built.add(i);
            }
            n = s.add.length;
        }
        check(n > 0);
        counts.set(s.at,(counts.get(s.at) || 0) + n);
    }
    check(built.size === bricks.length && counts.get(0) === bricks.length && steps.at(-1).at === 0);
    const final = frame(plan,steps.length-1).visible;
    check(final.length === bricks.length && new Set(final).size === bricks.length);
    return plan;
}
