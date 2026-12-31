// Still thumbnails borrow the viewport's WebGL context and light probes. The live
// inspector supplies its own renderer. Neither changes the kit's camera or meshes.
class PieceStudio extends StudForgeStudio {
    constructor(viewer, renderer = viewer.renderer) {
        super();
        this.viewer = viewer;
        this.renderer = renderer;
        this.quality = viewer.quality;
        this.brickBuilder = new BrickBuilder({quality: this.quality, palette: Object.create(window.LEGO_COLORS)});
        this.scene = new THREE.Scene();
        this.scene.background = new THREE.Color(0xd1ddec);
        this.camera = new THREE.PerspectiveCamera(28, 1, .1, 100);
        this.height = 4;
        const dirty = this.renderer.shadowMap.needsUpdate;
        this.initLighting();
        this.renderer.shadowMap.needsUpdate = dirty;
        this.keyLight.shadow.mapSize.set(512, 512);
        this.initStudioFloor();
        this.studioFloor.visible = true;
        this.studioFloor.scale.setScalar(40);
        this.contactShadow.material.opacity = .5;
        this.pass = window.StudForgeContactPass?.create(this.renderer, this.quality);
        this.canvas = document.createElement('canvas');
    }

    syncQuality() {
        if(this.viewer.quality===this.quality) return;
        this.quality=this.viewer.quality;
        for(const m of this.brickBuilder.materialsCache.values()) m.dispose();
        for(const g of this.brickBuilder.geometryCache.values()) g.dispose();
        this.brickBuilder=new BrickBuilder({quality:this.quality,palette:Object.create(window.LEGO_COLORS)});
        this.pass?.dispose();
        this.pass=window.StudForgeContactPass?.create(this.renderer,this.quality);
    }

    mesh({brick, item, entry, verified}) {
        const builder = this.brickBuilder;
        if (!entry) {
            if (!brick || !window.LEGO_COLORS[brick.color]) return null;
            const plate = BrickBuilder.isBaseplate(brick);
            if (!plate && BrickBuilder.isBaked(brick.partId, brick.baked)) return null;
            return builder.createBrickMesh(brick.partId, brick.color, {baked: brick.baked,
                baseplate: plate, fp: brick.fp, matrix: brick.matrix});
        }
        // A catalog ID identifies the mold. Never infer a print or another fixed color
        // from an example of the part included with a different kit.
        if (item && entry.details.length && !verified) return null;
        let color = brick?.color;
        if (item) {
            color = 'inventory-' + item.color;
            builder.palette[color] = StudForgePieceImages.finish(item);
            // Explicit RGB ink and molded details stay in the studio palette.
            for (const {colorKey} of entry.details) {
                if (/^#[A-F0-9]{6}$/.test(colorKey)) builder.palette[colorKey] = {hex: colorKey, category:'Solid'};
            }
        }
        if (!builder.palette[color]) return null;
        const material = builder.bakedMaterial(color, entry.rubber ? 'rubber' : 'plastic',entry.size?.[0]);
        if (material.normalMap) window.StudForgeABS.prepare(entry.geometry,{name:entry.name,width:entry.size?.[0],length:entry.size?.[2]});
        const mesh = new THREE.Mesh(entry.geometry, material);
        mesh.castShadow = !material.transparent;
        mesh.receiveShadow = true;
        builder.addBakedDetails(mesh, entry);
        return mesh;
    }

    // Stand the loose piece on the sweep, independent of its placement in the model.
    // Solve for a camera distance that fits every bounding corner in perspective.
    frame(mesh, model) {
        const bounds = new THREE.Box3().setFromObject(mesh);
        const size = bounds.getSize(new THREE.Vector3());
        const extent = Math.max(size.x, size.y, size.z);
        if (!Number.isFinite(extent) || extent <= 0) return false;
        if (!model && size.z > 1.2 * size.x) mesh.rotation.y = -Math.PI / 2;
        mesh.scale.setScalar(6 / extent);
        bounds.setFromObject(mesh);
        bounds.getSize(size);
        const center = bounds.getCenter(new THREE.Vector3());
        mesh.position.set(-center.x, -bounds.min.y, -center.z);
        this.height = size.y;
        this.contactShadow.scale.set(size.x * 1.45, size.z * 1.45, 1);
        this.fitShadow(6);
        const target = new THREE.Vector3(0, this.height / 2, 0);
        const art = model?.blueprint?.ops?.[0];
        const eye = model?.cutaway ? new THREE.Vector3(.08,1,.36).normalize() :
            model?.reverseStudy ? new THREE.Vector3(-.46,.54,-1).normalize() :
            art?.op==='fort-v1' ? new THREE.Vector3(.36,.4,1).normalize() :
            art?.op==='art' ? new THREE.Vector3(0,1,art.finish==='relief' ? .36 : .02).normalize() :
            new THREE.Vector3(.6, .76, 1).normalize();
        const right = new THREE.Vector3().crossVectors(this.camera.up, eye).normalize();
        const up = new THREE.Vector3().crossVectors(eye, right);
        const slope = Math.tan(this.camera.fov * Math.PI / 360) * .87;
        let distance = 0;
        for (const x of [-1,1]) for (const y of [-1,1]) for (const z of [-1,1]) {
            const corner = new THREE.Vector3(x,y,z).multiply(size).multiplyScalar(.5);
            const reach = Math.max(Math.abs(corner.dot(right)), Math.abs(corner.dot(up)));
            distance = Math.max(distance, reach / slope + corner.dot(eye));
        }
        // Frame figures around their bodies so an oversized lawn or display
        // stand doesn't obscure the differences between designs.
        if (model?.kind==='creature') {
            const subject=new THREE.Box3();
            mesh.updateMatrixWorld(true);
            model.bricks.forEach((b,i)=>{
                if(b.fp.y0+b.fp.hp>3) subject.expandByObject(mesh.children[i]);
            });
            if(!subject.isEmpty()) {
                subject.getCenter(target);
                distance=Math.max(distance*.56,subject.getSize(new THREE.Vector3()).length()*.48/slope);
            }
        }
        this.camera.position.copy(target).addScaledVector(eye, distance);
        this.camera.lookAt(target);
        return true;
    }

    capture(request, large) {
        this.syncQuality();
        const r = this.renderer, mesh = request.model ? new THREE.Group() : this.mesh(request);
        if (request.model) {
            for (const b of request.model.bricks) {
                // Keep fitted LDraw parts in the same pose as the guide and viewer.
                mesh.add(this.createPlacement(b,0));
            }
        }
        if (!mesh || r.getContext().isContextLost()) return null;
        const prev = r.getRenderTarget(), exposure = r.toneMappingExposure;
        const {autoUpdate, needsUpdate} = r.shadowMap;
        try {
            if (!this.frame(mesh,request.model)) return null;
            this.finishMaterials();
            this.scene.environment = this.viewer.environment;
            this.scene.add(mesh);
            const edge = request.model ? 560 : large ? 640 : 256;
            if (!this.output) this.output = new THREE.WebGLRenderTarget(edge, edge, {colorSpace: THREE.SRGBColorSpace});
            this.output.setSize(edge, edge);
            r.setRenderTarget(this.output);
            r.toneMappingExposure = StudForgeStudio.exposure;
            r.shadowMap.autoUpdate = true;
            if (!this.pass?.render(r, this.scene, this.camera)) r.render(this.scene, this.camera);
            const bytes = new Uint8Array(edge * edge * 4);
            r.readRenderTargetPixels(this.output, 0, 0, edge, edge, bytes);
            if (!bytes[3]) return null;
            const canvas = this.canvas;
            canvas.width = canvas.height = edge;
            const ctx = canvas.getContext('2d'), frame = ctx.createImageData(edge, edge);
            const stride = 4 * edge;
            for (let y = 0; y < edge; y++) {
                frame.data.set(bytes.subarray(y * stride, (y + 1) * stride), (edge - 1 - y) * stride);
            }
            ctx.putImageData(frame, 0, 0);
            return canvas.toDataURL('image/webp', .95);
        } finally {
            this.scene.remove(mesh);
            r.setRenderTarget(prev);
            r.toneMappingExposure = exposure;
            Object.assign(r.shadowMap, {autoUpdate, needsUpdate});
        }
    }
}

class StudForgePieceImages {
    constructor(viewer) {
        this.viewer = viewer;
        this.cache = new Map();
        this.pending = new Map();
        this.nodes = new Map();
        this.visible = new Set();
        this.running = 0;
        this.frame = Promise.resolve();
        if (window.IntersectionObserver) {
            this.observer = new IntersectionObserver(entries => {
                for (const e of entries) {
                    if (e.isIntersecting) this.visible.add(e.target);
                    else this.visible.delete(e.target);
                }
                this.pump();
            });
        }
    }

    static finish({shade, hex}) {
        // Collection color IDs are Rebrickable, distinct from LDraw/BrickLink IDs.
        const category = /\btrans\b/i.test(shade) ? 'Transparent'
            : /metallic|pearl|chrome|flat silver/i.test(shade) ? 'Metallic' : 'Solid';
        return {hex, category, finish: /trans-clear/i.test(shade) ? {transmission: .92} : {}};
    }

    static index(parts) {
        const ids = new Map();
        for (const id of Object.keys(parts)) {
            const packed = /^licensed-(\d+[a-z]?)\.dat-\d+(?:-[0-9a-f]{16})?$/.exec(id);
            if (packed && !ids.has(packed[1])) ids.set(packed[1], id);
            if (/^\d+[a-z]?$/.test(id)) ids.set(id, id);
        }
        return ids;
    }

    static matches(item, title) {
        if (!item.hex || item.shade.startsWith('[') || !title || !/^\d+[a-z]?$/.test(item.part)) return false;
        if (/print|sticker|pattern|decorat|multicolou?r|moved to/i.test(item.name + ' ' + title)) return false;
        // Compare footprints independent of axis order. Heights can be omitted or
        // written as fractions, e.g. 2 1/3 in one catalog and 2.333 in the other.
        const dimensions = s => {
            const normalized = s.replace(/\b(?:(\d+) )?(\d+)\/(\d+)\b/g,
                (_, whole, n, d) => String(Number(whole || 0) + n / d));
            const dims = normalized.match(/\b(\d+(?:\.\d+)?)\s*x\s*(\d+(?:\.\d+)?)(?:\s*x\s*(\d+(?:\.\d+)?))?\b/i);
            if (!dims) return null;
            const [w, l] = dims.slice(1,3).map(Number).sort((a,b) => a-b);
            return [w, l, Number(dims[3])];
        };
        const a = dimensions(item.name), b = dimensions(title);
        if (a && b && a.some((n,i) => Math.abs(n - b[i]) > .001)) return false;
        const studs = s => s.match(/\b(\d+)\s+studs?\b/i)?.[1];
        const count = studs(item.name);
        return !count || !studs(title) || count === studs(title);
    }

    preview(model) {
        this.studio ||= new PieceStudio(this.viewer);
        return this.studio.capture({model});
    }

    setModel(bricks) {
        this.model = new Map();
        for (const b of bricks) {
            const key = b.partId + '_' + b.color;
            if (!b.segment && !this.model.has(key)) this.model.set(key, b);
        }
    }

    modelRequest(row, large) {
        const brick = this.model?.get(row.partId + '_' + row.colorKey);
        if (!brick) return;
        const id = BrickBuilder.bakedId(brick.geometryId || brick.partId);
        const entry = BrickBuilder.isBaked(brick.partId, brick.baked) && !BrickBuilder.isBaseplate(brick)
            ? BrickBuilder.bakedCache.get(id) : null;
        const plate = BrickBuilder.isBaseplate(brick) ? [brick.fp, brick.matrix] : null;
        const key = JSON.stringify([entry ? 'mesh' : 'part', id, brick.color, plate, large]);
        return {key, brick, entry, large};
    }

    modelImage(node, row, large = false) {
        const request = this.modelRequest(row, large);
        if (!request) return;
        this.watch(node, request, url => {
            if (!url) {
                if (large) node.textContent = 'Preview unavailable';
                return;
            }
            if (large) node.textContent = '';
            const img = document.createElement('img');
            img.alt = '';
            img.src = url;
            node.prepend(img);
            if (node.matches('button')) node.disabled = false;
        });
    }

    collectionImage(node, item, large, done) {
        this.watch(node, {key: item.key + (large ? ':large' : ''), item, large}, done);
    }

    // Packs contain local LDraw geometry, independent of external photo settings.
    // Share in-flight downloads and keep only a few decoded packs on mobile.
    setCollectionModels(data, revision, load) {
        this.collection = data?.revision === revision ? data : null;
        this.loadPack = load;
        this.packs = new Map();
    }

    async packedModel([hash, id]) {
        if (!/^[a-f0-9]{16}$/.test(hash)) return null;
        let pending = this.packs.get(hash);
        if (pending) this.packs.delete(hash);
        else pending = this.loadPack('pieces/' + hash);
        this.packs.set(hash,pending);
        if (this.packs.size > 5) this.packs.delete(this.packs.keys().next().value);
        try {
            const pack = await pending;
            return Object.hasOwn(pack,id) && pack[id]?.id === id ? pack[id] : null;
        } catch {
            if (this.packs.get(hash) === pending) this.packs.delete(hash);
            return null;
        }
    }

    shapeOnly(item) {
        return !!this.collection?.shapes?.[item.part] && !item.shade.startsWith('[');
    }

    previewNote(item) {
        if (!this.shapeOnly(item)) return '';
        return this.collection.notes?.[item.part] || 'Base shape only. Prints or small mold details may be missing.';
    }

    // Only hydrate thumbnails that reach a visible panel. Recycled rows and dialog
    // navigation invalidate the previous callback even when a fetch is in flight.
    watch(node, request, done) {
        this.nodes.set(node, {request, done});
        if (request.large) {
            this.visible = new Set([node, ...this.visible]);
            this.pump();
        } else if (this.observer) this.observer.observe(node);
        else {
            this.visible.add(node);
            queueMicrotask(() => this.pump());
        }
    }

    prune() {
        for (const node of this.nodes.keys()) {
            if (!node.isConnected) {
                this.observer?.unobserve(node);
                this.visible.delete(node);
                this.nodes.delete(node);
            }
        }
    }

    pump() {
        while (this.running < 3 && this.visible.size) {
            const [node] = this.visible;
            this.visible.delete(node);
            this.observer?.unobserve(node);
            const job = this.nodes.get(node);
            if (!job || !node.isConnected) {
                this.nodes.delete(node);
                continue;
            }
            const {request, done} = job;
            const key = request.key;
            this.running++;
            let work = this.pending.get(key);
            if (!work) {
                work = this.image(request).catch(() => null).finally(() => this.pending.delete(key));
                this.pending.set(key, work);
            }
            work.then(url => {
                if (node.isConnected && this.nodes.get(node) === job) done(url);
            }).finally(() => {
                if (this.nodes.get(node) === job) this.nodes.delete(node);
                this.running--;
                this.pump();
            });
        }
    }

    // Use the same mold checks and geometry for the interactive inspector and
    // still photos. Entries already in the kit cache belong to the main viewer.
    async prepare(request, signal) {
        const {item, large, brick} = request;
        let linked;
        if (item) {
            if (!item.hex || item.shade.startsWith('[') || this.collection?.blocked?.includes(item.part)
                || (!large && this.shapeOnly(item))) return null;
            // Keep the actual catalog photo on checklists. Partial and
            // approximate previews are only shown beside their inspector note.
            linked = this.collection?.exact?.[item.part] || (large && this.collection?.shapes?.[item.part]);
            if (Array.isArray(linked)) {
                const doc = await this.packedModel(linked);
                if (!doc || signal?.aborted) return null;
                request.verified = true;
                return {doc, name:doc.name};
            }
        }
        let doc, name;
        if (item || (large && brick && !BrickBuilder.isBaseplate(brick))) {
            const parts = (await BrickBuilder.loadManifest())?.parts;
            if (signal?.aborted) return null;
            let id;
            if (item) {
                if (!parts) return null;
                this.ids ||= StudForgePieceImages.index(parts);
                id = linked || this.ids.get(item.part);
                if (!id || !Object.hasOwn(parts,id) || (!linked && !StudForgePieceImages.matches(item, parts[id].name))) return null;
                request.entry = BrickBuilder.bakedCache.get(id);
            } else {
                id = BrickBuilder.bakedId(brick.geometryId || brick.partId);
            }
            // Prefer the detailed mold (including underside tubes) for a
            // procedural brick when its exact part number is available.
            if (parts && Object.hasOwn(parts, id) && (!request.entry || (large && parts[id].studs))) {
                name = parts[id].name;
                try {
                    doc = await BrickBuilder.readMesh(id,signal);
                } catch { /* A cached kit mesh is still usable offline. */ }
                if (item && !doc && !request.entry) return null;
            }
        }
        return {doc, name};
    }

    async inspect(host, {item, row}) {
        this.closeInspection();
        const request = item ? {item, large:true} : this.modelRequest(row, true);
        if (!request) return false;
        const session = this.session = new AbortController();
        host.textContent = 'Loading 3D view…';
        try {
            const source = await this.prepare(request, session.signal);
            if (session.signal.aborted || !host.isConnected || !source) return false;
            const {doc, name} = source;
            if (doc) {
                this.temporary = BrickBuilder.buildBaked(doc, name, {closeup:true, directColors:request.verified});
                if (this.temporary) request.entry = this.temporary;
            }
            if (item && (!request.entry || (request.entry.details.length && !request.verified))) return false;
            this.inspector ||= new PieceInspector(this.viewer);
            const label = item ? [this.previewNote(item),item.shade,item.name].filter(Boolean).join(' ') : row.colorName + ' ' + row.partName;
            if (!this.inspector.open(host, request, label)) return false;
            this.viewer.inspectingPiece = true;
            return true;
        } catch (error) {
            if (!session.signal.aborted) console.warn('Piece inspection unavailable', error);
            return false;
        } finally {
            if (session === this.session && !this.viewer.inspectingPiece) this.closeInspection();
        }
    }

    closeInspection() {
        this.session?.abort();
        this.session = null;
        this.inspector?.close();
        this.viewer.inspectingPiece = false;
        StudForgePieceImages.disposeEntry(this.temporary);
        this.temporary = null;
    }

    static disposeEntry(entry) {
        if (!entry) return;
        entry.geometry.dispose();
        for (const d of entry.details) d.geometry.dispose();
    }

    async image(request) {
        const {key, large} = request;
        if (this.cache.has(key)) {
            const url = this.cache.get(key);
            this.cache.delete(key);
            this.cache.set(key, url);
            return url;
        }
        const source = await this.prepare(request);
        if (!source) return null;
        const {doc, name} = source;
        // Fetch concurrently, but allow just one GPU readback per frame. Only the
        // encoded images are cached. Browsing a collection must not grow the kit cache.
        const turn = this.frame.then(() => new Promise(resolve => requestAnimationFrame(resolve)));
        this.frame = turn;
        await turn;
        const photo = doc && BrickBuilder.buildBaked(doc, name, {closeup:large, directColors:request.verified});
        try {
            this.studio ||= new PieceStudio(this.viewer);
            const url = this.studio.capture(photo ? {...request, entry: photo} : request, large);
            if (url) {
                this.cache.set(key, url);
                if (this.cache.size > 192) this.cache.delete(this.cache.keys().next().value);
            }
            return url;
        } finally {
            StudForgePieceImages.disposeEntry(photo);
        }
    }
}

window.StudForgePieceImages = StudForgePieceImages;
