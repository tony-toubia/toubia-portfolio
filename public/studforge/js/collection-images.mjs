// Only the companion catalog can supply photo paths. Backups and stock records
// contain no URLs. Never guess a substitute from a similar part or set name.
const media = 'https://cdn.rebrickable.com/media/';

export function imageLookup(index, data) {
    if (!data || data.revision !== index.revision || !data.sets || !data.items || !Array.isArray(data.shared)) {
        return () => null;
    }
    const shared = new Set(data.shared);
    return key => {
        const [kind, part, color] = key.split(':');
        const set = !part;
        const path = (set ? data.sets : data.items)[key];
        if (typeof path !== 'string' || path.includes('..')) return null;
        let caution = '';
        if (set || kind === 'f') {
            const m = /^sets\/([\w-]+)\/\d+\.jpg$/.exec(path);
            if (!m || m[1] !== (set ? key : part)) return null;
        } else if (kind === 'p') {
            const photo = /^parts\/photos\/(-?\d+)\/([\w.-]+)\.jpg$/.exec(path);
            const drawing = /^parts\/ldraw\/(-?\d+)\/([\w.-]+)\.png$/.exec(path);
            if (!photo && !drawing && !/^parts\/elements\/\d+\.jpg$/.test(path)) return null;
            // Alternate LDraw and photo identifiers are common for prints.
            if ((photo || drawing) && (photo || drawing)[1] !== color) {
                caution = 'The picture uses a different color. Check the required swatch and part number.';
            } else if (shared.has(path) || (photo && !photo[2].startsWith(part + '-' + color + '-')) || (drawing && drawing[2] !== part)) {
                caution = 'This image is shared or uses another catalog ID. Check the color, mold and print.';
            }
        } else return null;
        const src = media + path;
        const size = set ? '400x300p.jpg' : '200x200p.jpg';
        // The source element JPGs are usually smaller than resized versions.
        const thumb = path.startsWith('parts/elements/') ? src : media + 'thumbs/' + path + '/' + size;
        return {src, thumb, caution};
    };
}

// Use the catalog's exact color ID, including 0 (black) and 9999 (no color).
// Whole figures aren't assigned a color.
export function inventoryColors(catalog, version) {
    const colors = new Map();
    for (const [key, qty] of Object.entries(version.requirements)) {
        const {color, shade} = catalog.item(key);
        if (color === undefined) continue;
        const row = colors.get(color) || {color, shade, units:0};
        row.units += qty;
        colors.set(color, row);
    }
    return [...colors.values()].sort((a,b) => a.shade.localeCompare(b.shade));
}
