// One interactive canvas for both dialogs. Rotate around the center in screen
// space so crossing a pole never flips the controls or hides the underside.
class PiecePose {
    constructor() {
        this.rotation = new THREE.Quaternion();
        this.pan = new THREE.Vector2();
        this.zoom = 1;
    }

    reset() {
        this.rotation.identity();
        this.pan.set(0,0);
        this.zoom = 1;
    }

    rotate(dx, dy, camera) {
        const angle = Math.hypot(dx, dy);
        if (!angle) return;
        const axis = new THREE.Vector3(dy, dx, 0).normalize().applyQuaternion(camera.quaternion);
        this.rotation.premultiply(new THREE.Quaternion().setFromAxisAngle(axis, angle)).normalize();
    }

    // All offsets are fractions of the canvas. Keep the spot beneath the
    // pointer or the midpoint of a pinch in place as magnification changes.
    magnify(factor, x = 0, y = 0) {
        const next = THREE.MathUtils.clamp(this.zoom * factor, 1, 6);
        const ratio = next / this.zoom;
        this.pan.x = x + (this.pan.x - x) * ratio;
        this.pan.y = y + (this.pan.y - y) * ratio;
        this.zoom = next;
        this.move(0, 0);
    }

    move(dx, dy) {
        const limit = (this.zoom - 1) / 2;
        this.pan.x = THREE.MathUtils.clamp(this.pan.x + dx, -limit, limit);
        this.pan.y = THREE.MathUtils.clamp(this.pan.y + dy, -limit, limit);
    }
}

// Created on first inspection only. Drawing directly into a separate small
// canvas avoids GPU readbacks and image encoding on every pointer move.
class PieceInspector extends PieceStudio {
    constructor(viewer) {
        super(viewer, StudForgeStudio.createRenderer());
        this.initEnvironment();
        this.studioFloor.visible = this.contactShadow.visible = false;
        this.pivot = new THREE.Group();
        this.scene.add(this.pivot);
        this.pose = new PiecePose();
        this.points = new Map();
        this.root = document.createElement('span');
        this.root.className = 'piece-orbit';
        this.root.innerHTML = `<span class="piece-surface">
            <span class="piece-hint">Drag to rotate · <span class="touch-hint">Pinch</span><span class="mouse-hint">Scroll</span> to zoom</span>
        </span>
        <span class="piece-tools" role="group" aria-label="Piece view controls">
            <button type="button" data-tool="out" aria-label="Zoom out" title="Zoom out (−)">−</button>
            <span class="piece-zoom">100%</span>
            <button type="button" data-tool="in" aria-label="Zoom in" title="Zoom in (+)">+</button>
            <button type="button" data-tool="flip" title="Turn the piece over (F)"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 8V3m0 5h5M7 8a8 8 0 1 1-2.5 8M3 12h18"/></svg>Flip</button>
            <button type="button" data-tool="reset" title="Reset view (R)"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 10a8 8 0 1 1 1.6 7M4 4v6h6"/></svg>Reset</button>
        </span>`;
        this.surface = this.root.querySelector('.piece-surface');
        this.view = this.renderer.domElement;
        this.view.tabIndex = 0;
        this.view.setAttribute('role', 'application');
        this.surface.prepend(this.view);
        this.zoomText = this.root.querySelector('.piece-zoom');
        this.controls = Object.fromEntries([...this.root.querySelectorAll('button')].map(b => [b.dataset.tool, b]));
        this.resize = new ResizeObserver(() => this.invalidate());
        this.bindControls();
        this.view.addEventListener('webglcontextrestored', () => {
            this.initEnvironment();
            this.invalidate();
        });
    }

    open(host, request, label) {
        this.syncQuality();
        this.brickBuilder.closeup=this.quality==='photoreal';
        const mesh = this.mesh(request);
        if (!mesh || this.renderer.getContext().isContextLost() || !this.frame(mesh)) return false;
        this.finishMaterials();
        mesh.position.y -= this.height / 2;
        return this.present(host, mesh, label);
    }

    // Also used for centered, detached modules in the assembly guide.
    present(host, mesh, label) {
        this.pose.reset();
        this.pivot.quaternion.identity();
        this.pivot.add(mesh);
        this.host = host;
        this.view.setAttribute('aria-label', label + '. Drag or use arrow keys to rotate. Use plus and minus to zoom, F to flip, R to reset.');
        this.root.classList.remove('has-moved');
        host.replaceChildren(this.root);
        // A sphere around the centered part keeps every angle in frame at 100%.
        const radius = new THREE.Box3().setFromObject(this.pivot).getSize(new THREE.Vector3()).length() / 2;
        const distance = radius / Math.sin(THREE.MathUtils.degToRad(this.camera.fov / 2)) * 1.04;
        this.camera.position.set(.6, .76, 1).setLength(distance);
        this.camera.lookAt(0,0,0);
        this.height = 0;
        this.fitShadow(6);
        this.resize.observe(this.surface);
        this.draw();
        return true;
    }

    close() {
        if (!this.host) return;
        cancelAnimationFrame(this.nextFrame);
        this.nextFrame = null;
        this.resize.disconnect();
        this.points.clear();
        this.root.remove();
        this.pivot.clear();
        this.host = null;
        this.pass?.releaseTarget();
    }

    invalidate() {
        if (!this.host || this.nextFrame) return;
        this.nextFrame = requestAnimationFrame(() => {
            this.nextFrame = null;
            this.draw();
        });
    }

    draw() {
        const w = this.surface.clientWidth, h = this.surface.clientHeight;
        if (!this.host || !w || !h || this.renderer.getContext().isContextLost()) return;
        const scale = Math.min(window.devicePixelRatio || 1, (this.quality === 'performance' ? 720 : 1024) / Math.max(w,h));
        const width = Math.round(w * scale), height = Math.round(h * scale);
        if (this.view.width !== width || this.view.height !== height) this.renderer.setSize(width, height, false);
        const {rotation, pan, zoom} = this.pose;
        this.pivot.quaternion.copy(rotation);
        this.camera.zoom = Math.min(1, w / h) * zoom;
        this.camera.setViewOffset(w, h, -pan.x*w, -pan.y*h, w, h);
        this.zoomText.textContent = Math.round(100 * zoom) + '%';
        this.controls.out.disabled = zoom <= 1;
        this.controls.in.disabled = zoom >= 6;
        this.view.title = zoom > 1 ? 'Drag to rotate · Shift-drag or right-drag to pan' : '';
        if (!this.pass?.render(this.renderer, this.scene, this.camera,zoom>1.6?this.camera.position.length():0)) this.renderer.render(this.scene, this.camera);
    }

    action(tool) {
        if (tool === 'reset') this.pose.reset();
        else if (tool === 'flip') this.pose.rotate(0, Math.PI, this.camera);
        else this.pose.magnify(tool === 'in' ? 1.25 : .8);
        this.root.classList.toggle('has-moved', tool !== 'reset');
        this.invalidate();
    }

    bindControls() {
        const canvas = this.view;
        for (const [tool, button] of Object.entries(this.controls)) {
            button.addEventListener('click', () => this.action(tool));
        }
        canvas.addEventListener('contextmenu', e => e.preventDefault());
        canvas.addEventListener('pointerdown', e => {
            if (this.points.size >= 2 || e.button === 1) return;
            canvas.setPointerCapture(e.pointerId);
            this.points.set(e.pointerId, new THREE.Vector2(e.clientX, e.clientY));
        });
        const end = e => this.points.delete(e.pointerId);
        for (const event of ['pointerup','pointercancel','lostpointercapture']) canvas.addEventListener(event, end);
        canvas.addEventListener('pointermove', e => {
            const last = this.points.get(e.pointerId);
            if (!last) return;
            const rect = canvas.getBoundingClientRect();
            const now = new THREE.Vector2(e.clientX, e.clientY);
            const dx = now.x - last.x, dy = now.y - last.y;
            const other = [...this.points.values()].find(p => p !== last);
            if (other) {
                const before = Math.max(2, last.distanceTo(other));
                this.pose.magnify(Math.max(2, now.distanceTo(other)) / before,
                    ((last.x + other.x) / 2 - rect.left) / rect.width - .5,
                    ((last.y + other.y) / 2 - rect.top) / rect.height - .5);
                this.pose.move(dx / (rect.width * 2), dy / (rect.height * 2));
            } else if (e.shiftKey || e.buttons === 2) {
                this.pose.move(dx / rect.width, dy / rect.height);
            } else {
                const radians = Math.PI * 1.65 / Math.min(rect.width, rect.height);
                this.pose.rotate(dx * radians, dy * radians, this.camera);
            }
            last.copy(now);
            this.root.classList.add('has-moved');
            this.invalidate();
        });
        canvas.addEventListener('wheel', e => {
            e.preventDefault();
            e.stopPropagation();
            const rect = canvas.getBoundingClientRect();
            const delta = e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? rect.height : 1);
            this.pose.magnify(Math.exp(-THREE.MathUtils.clamp(delta * .002, -.6, .6)),
                (e.clientX - rect.left) / rect.width - .5, (e.clientY - rect.top) / rect.height - .5);
            this.root.classList.add('has-moved');
            this.invalidate();
        }, {passive:false});
        this.root.addEventListener('keydown', e => {
            if (e.metaKey || e.ctrlKey || e.altKey) return;
            const arrow = {ArrowLeft:[-1,0], ArrowRight:[1,0], ArrowUp:[0,-1], ArrowDown:[0,1]}[e.key];
            const tool = {'+':'in', '=':'in', '-':'out', f:'flip', r:'reset', home:'reset'}[e.key.toLowerCase()];
            if (arrow) {
                const [x,y] = arrow;
                if (e.shiftKey) this.pose.move(x * .1, y * .1);
                else this.pose.rotate(x * Math.PI/12, y * Math.PI/12, this.camera);
                this.root.classList.add('has-moved');
                this.invalidate();
            } else if (tool) this.action(tool);
            else return;
            e.preventDefault();
            e.stopPropagation();
        });
    }
}
