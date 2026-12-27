/**
 * Keyboard and mouse, touch, and gamepad, all reduced to the same intent:
 * a movement vector, a look delta, a held trigger, and named actions.
 */
class Input {
    constructor(app) {
        this.app = app;
        this.keys = new Set(); this.mx = this.my = 0; this.fire = false; this.jump = false;
        this.pads = {}; this.enabled = false; this.touch = matchMedia('(pointer: coarse)').matches;
        this.edge = [0, 0]; this.locked = false; this.lockFailed = false; this.padDown = {};
        this.setTouch(this.touch);
        this.bindKeys(); this.bindMouse(); this.bindTouch();
    }

    setTouch(on) { this.touch = on; document.body.classList.toggle('touch', on); if (this.app.view) this.app.view.touch = on; }

    reset() { this.keys.clear(); this.fire = false; this.jump = false; this.mx = this.my = 0; this.edge = [0, 0]; this.app.cancelAim(); }

    get canPlay() { return this.enabled && !this.app.paused; }

    slot(n) { const a = this.app.slots; return a && a[n]; }

    bindKeys() {
        const act = { shift: 'dash', c: 'sneak', control: 'sneak', q: 'smell', e: 'evolve' };
        addEventListener('keydown', e => {
            const k = e.key.toLowerCase();
            if (k === 'escape' || k === 'p') { this.app.togglePause(); return; }
            if (!this.canPlay) return;
            if ([' ', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright', 'tab'].includes(k)) e.preventDefault();
            if (e.repeat) return;
            if (this.touch) this.setTouch(false);
            this.keys.add(k);
            if (k === ' ') { this.jump = true; this.app.action('jump'); }
            else if (act[k]) this.app.action(act[k]);
            else if (k >= '1' && k <= '4') this.app.press(this.slot(+k - 1));
        });
        addEventListener('keyup', e => {
            const k = e.key.toLowerCase(); this.keys.delete(k);
            if (k === ' ') this.jump = false;
            if (k >= '1' && k <= '4') this.app.release(this.slot(+k - 1));
        });
        addEventListener('blur', () => { this.reset(); if (this.enabled) this.app.pause(true); });
        document.addEventListener('visibilitychange', () => { if (document.hidden && this.enabled) this.app.pause(true); });
    }

    // Pointer lock when the browser allows it. Embedded pages often do not, so
    // plain mouse movement still turns the camera and the screen edges keep it turning.
    lock() {
        if (this.touch || this.lockFailed || document.pointerLockElement) return;
        const el = document.getElementById('look-pad');
        try { const p = el.requestPointerLock && el.requestPointerLock(); if (p && p.catch) p.catch(() => { this.lockFailed = true; }); if (!el.requestPointerLock) this.lockFailed = true; } catch (e) { this.lockFailed = true; }
    }
    unlock() { if (document.pointerLockElement) document.exitPointerLock(); }

    bindMouse() {
        const pad = document.getElementById('look-pad');
        document.addEventListener('pointerlockchange', () => {
            const was = this.locked; this.locked = !!document.pointerLockElement;
            if (was && !this.locked && this.canPlay) this.app.pause(true);
        });
        document.addEventListener('pointerlockerror', () => { this.lockFailed = true; });
        document.addEventListener('mousemove', e => {
            if (!this.canPlay || this.touch) return;
            this.look(e.movementX * 0.0022, e.movementY * 0.0022);
            if (!this.locked) { const x = e.clientX / innerWidth * 2 - 1, y = e.clientY / innerHeight * 2 - 1, f = v => Math.sign(v) * Math.max(0, Math.abs(v) - 0.72) / 0.28; this.edge = [f(x), f(y)]; } else this.edge = [0, 0];
        });
        pad.addEventListener('mousedown', e => {
            if (!this.canPlay || this.touch) return;
            e.preventDefault(); this.lock();
            if (e.button === 0) this.fire = true;
            if (e.button === 2) this.app.press(this.slot(0));
        });
        addEventListener('mouseup', e => { if (e.button === 0) this.fire = false; if (e.button === 2 && this.canPlay) this.app.release(this.slot(0)); });
        document.addEventListener('contextmenu', e => { if (this.enabled) e.preventDefault(); });
        document.addEventListener('mouseleave', () => { this.edge = [0, 0]; });
    }

    look(dx, dy) { const s = GameSettings.sensitivity; this.app.view.turn(dx * s, dy * s * (GameSettings.invertY ? -1 : 1)); }

    /** Drag-to-look for a touch that starts on el; fn runs on start and end. */
    dragLook(el, start, end) {
        let id = null, x = 0, y = 0, sx = 0, sy = 0;
        const find = l => [...l].find(t => t.identifier === id);
        el.addEventListener('touchstart', e => {
            if (!this.canPlay) return; e.preventDefault(); if (id !== null) return;
            this.setTouch(true); const t = e.changedTouches[0]; id = t.identifier; sx = x = t.clientX; sy = y = t.clientY; el.classList.add('held'); if (start) start();
        }, { passive: false });
        el.addEventListener('touchmove', e => { const t = find(e.changedTouches); if (!t) return; e.preventDefault(); this.look((t.clientX - x) * 0.0062, (t.clientY - y) * 0.0052); x = t.clientX; y = t.clientY; }, { passive: false });
        const stop = cancel => e => { const t = find(e.changedTouches); if (!t) return; id = null; el.classList.remove('held'); if (end) end(cancel, Math.hypot(t.clientX - sx, t.clientY - sy)); };
        el.addEventListener('touchend', stop(false)); el.addEventListener('touchcancel', stop(true));
    }

    bindTouch() {
        this.dragLook(document.getElementById('look-pad'));
        // The move stick appears wherever the left thumb lands.
        const pad = document.getElementById('move-pad'), stick = pad.querySelector('.stick'), knob = stick.querySelector('i'); let id = null, ox = 0, oy = 0;
        const set = t => { const R = 52; let dx = t.clientX - ox, dy = t.clientY - oy; const l = Math.hypot(dx, dy), k = l > R ? R / l : 1; knob.style.transform = `translate(${dx * k}px,${dy * k}px)`; const m = Math.min(1, l / R), d = m < 0.14 ? 0 : 1; this.mx = l ? dx / l * m * d : 0; this.my = l ? -dy / l * m * d : 0; };
        pad.addEventListener('touchstart', e => { if (!this.canPlay) return; e.preventDefault(); if (id !== null) return; this.setTouch(true); const t = e.changedTouches[0], b = pad.getBoundingClientRect(); id = t.identifier; ox = Utils.clamp(t.clientX, b.left + 62, b.right - 30); oy = Utils.clamp(t.clientY, b.top + 30, b.bottom - 62); stick.style.left = ox - b.left + 'px'; stick.style.top = oy - b.top + 'px'; stick.classList.add('on'); set(t); }, { passive: false });
        pad.addEventListener('touchmove', e => { const t = [...e.changedTouches].find(q => q.identifier === id); if (t) { e.preventDefault(); set(t); } }, { passive: false });
        const end = e => { if (![...e.changedTouches].some(q => q.identifier === id)) return; id = null; this.mx = this.my = 0; knob.style.transform = ''; stick.classList.remove('on'); stick.style.left = stick.style.top = ''; };
        pad.addEventListener('touchend', end); pad.addEventListener('touchcancel', end);
    }

    /** Wire one on-screen button. */
    button(el, down, up) {
        this.dragLook(el, down, cancel => up && up(cancel));
        el.addEventListener('mousedown', e => { if (this.canPlay && !this.touch) { e.stopPropagation(); down(); const f = () => { removeEventListener('mouseup', f); if (up) up(false); }; addEventListener('mouseup', f); } });
    }

    gamepad(dt) {
        const g = navigator.getGamepads && [...navigator.getGamepads()].find(p => p && p.connected && p.mapping === 'standard'); if (!g) return null;
        const dz = v => (Math.abs(v) < 0.16 ? 0 : v), ax = g.axes.map(dz), on = (i, name, f, u) => { const p = g.buttons[i] && g.buttons[i].value > 0.4; if (p && !this.padDown[name]) f(); if (!p && this.padDown[name] && u) u(); this.padDown[name] = p; return p; };
        on(9, 'start', () => this.app.togglePause()); if (!this.canPlay) return null;
        this.look(ax[2] * dt * 3.2, ax[3] * dt * 2.2);
        [[4, 0], [5, 1], [2, 2], [3, 3]].forEach(([b, s]) => on(b, 's' + s, () => this.app.press(this.slot(s)), () => this.app.release(this.slot(s))));
        on(1, 'dash', () => this.app.action('dash')); const jump = on(0, 'jump', () => this.app.action('jump')); on(10, 'sneak', () => this.app.action('sneak')); on(13, 'evolve', () => this.app.action('evolve')); on(12, 'smell', () => this.app.action('smell'));
        return { x: ax[0], y: -ax[1], fire: g.buttons[7] && g.buttons[7].value > 0.3, jump };
    }

    /** Current intent. x is right, y is forward. */
    read(dt) {
        const k = this.keys, has = (...n) => n.some(q => k.has(q)); let x = this.mx, y = this.my, fire = this.fire, jump = this.jump;
        if (has('d', 'arrowright')) x += 1; if (has('a', 'arrowleft')) x -= 1; if (has('w', 'arrowup')) y += 1; if (has('s', 'arrowdown')) y -= 1;
        const g = this.gamepad(dt); if (g) { x += g.x; y += g.y; fire = fire || g.fire; jump = jump || g.jump; }
        if (this.canPlay && !this.locked && !this.touch && (this.edge[0] || this.edge[1])) this.look(this.edge[0] * dt * 2.6, this.edge[1] * dt * 1.5);
        const l = Math.hypot(x, y); if (l > 1) { x /= l; y /= l; }
        return { x, y, fire, jump };
    }
}
