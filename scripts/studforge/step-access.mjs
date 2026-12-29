// Conservative review flag for the viewer's cumulative, final-position playback.
// A part that needs a stud connection above AND below at the same position might
// need a separate build/flip/attach action. This cannot prove a model impossible.
const site = (x, y, z) => [x, y, z].map(n => Math.round(n * 100)).join(',');

export function checkAccess(model, manifestParts) {
    // Only ordinary, centered LDraw bricks/plates. Their long side is local X
    // and the LDraw origin is the top face, excluding studs.
    const footprints = model.parts.map(([id, , , flag, geometry]) => {
        if (flag === 'segment') return;
        const m = /^(Brick|Plate)\s+(\d+)\s*x\s*(\d+)$/.exec(manifestParts[geometry || id]?.name);
        if (m) return {id, width: +m[3], depth: +m[2], height: m[1] === 'Plate' ? .4 : 1.2};
    });
    const top = new Map(), bottom = new Map(), flags = [];
    const groups = Map.groupBy(model.bricks, b => b[14]);
    const order = [...groups.keys()].sort((a, b) => a - b);
    for (const [index, key] of order.entries()) {
        const step = index + 1;
        const pending = [];
        for (const b of groups.get(key)) {
            const shape = footprints[b[0]];
            if (!shape) continue;
            const [, , x, y, z, xx, xy, xz, yx, yy, yz, zx, zy, zz] = b;
            // Reject tilted, inverted, scaled and non-quarter-turn placements.
            if (yy !== 1 || xy || yx || yz || zy) continue;
            const straight = Math.abs(xx) === 1 && Math.abs(zz) === 1 && !xz && !zx;
            const turned = Math.abs(xz) === 1 && Math.abs(zx) === 1 && !xx && !zz;
            if (!straight && !turned) continue;
            const w = straight ? shape.width : shape.depth, d = straight ? shape.depth : shape.width;
            let flagged = false;
            for (let i = 0; i < w; i++) for (let j = 0; j < d; j++) {
                const sx = x + i - (w - 1) / 2, sz = z + j - (d - 1) / 2;
                const upper = site(sx, y, sz), lower = site(sx, y - shape.height, sz);
                if (!flagged && bottom.has(upper) && top.has(lower)) {
                    flags.push({step, part: shape.id, above: bottom.get(upper), below: top.get(lower)});
                    flagged = true;
                }
                pending.push([upper, lower]);
            }
        }
        // Parts in a single step can still be assembled in either order.
        for (const [upper, lower] of pending) {
            top.set(upper, step);
            bottom.set(lower, step);
        }
    }
    return flags;
}
