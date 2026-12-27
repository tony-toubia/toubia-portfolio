/** Application shell: screens, the frame loop, and the player's actions. */
class App {
    constructor() {
        GameSettings.load();
        this.view = new View($('view'));
        this.ui = new UI(this);
        this.input = new Input(this); this.view.touch = this.input.touch;
        this.paused = false; this.last = performance.now(); this.fps = 60;
        this.backdrop();
        requestAnimationFrame(t => this.frame(t));
    }

    /** A real, slowly orbiting map behind the main menu. */
    async backdrop() {
        const g = new Game({ role: 'monster', characterId: 'cindermaw', seed: 20, autoplay: true });
        g.entities = g.entities.filter(e => e.kind === 'wildlife'); this.menuGame = g;
        const token = (this.loadToken = {}); await this.view.load(g, () => {});
        if (this.loadToken === token) { this.view.mode = 'menu'; this.ready = true; document.body.classList.add('ready'); }
    }

    async startMatch(role, id) {
        if (this.starting) return; this.starting = true; this.ready = false;
        const token = (this.loadToken = {}); this.stopMatch();
        const data = role === 'hunter' ? HunterClasses[id] : MonsterTypes[id];
        this.ui.show('loading'); $('load-title').textContent = data.name; $('load-tip').textContent = HINTS[role][Math.floor(Math.random() * 4)]; this.ui.loading(0, 'Choosing a hunting ground');
        await new Promise(r => setTimeout(r, 40));
        try {
            this.view.unload(); this.view.setQuality(pickQuality()); $('quality-note').hidden = true;
            const game = new Game({ role, characterId: id, difficulty: GameSettings.difficulty });
            await this.view.load(game, (p, t) => this.ui.loading(p, t));
            if (this.loadToken !== token) return;
            this.game = game; this.paused = false; this.outro = 0; this.pending = 0;
            game.on('fx', e => Sound.handle(e, this.view, game));
            game.on('step', e => Sound.play(e.ent.kind === 'monster' ? 'heavyStep' : 'step', (e.ent.kind === 'monster' ? 0.75 : 0.22) * Math.pow(1 - e.d / 45, 1.5)));
            game.on('damage', e => { if (e.dot) return; if (e.source === game.player) Sound.play(e.blocked ? 'plate' : 'hit', 0.8); if (e.target === game.player) { Sound.play('hurt', Utils.clamp(e.amount / 18, 0.25, 0.9)); Utils.vibrate(Math.min(60, 12 + e.amount * 2)); } else if (e.source && e.source.kind === 'monster') Sound.play('flesh', 0.4); });
            game.on('evolve', () => { this.pending = game.player.kind === 'monster' ? 1.7 : 2.4; });
            game.on('end', () => { this.outro = 3; this.cancelAim(); this.input.enabled = false; Sound.play(game.over.won ? 'win' : 'lose', 0.8); });
            this.ui.show(null); this.ui.beginMatch(game); this.input.reset(); this.input.enabled = true; Sound.ambience(true); this.input.lock();
            this.ready = true; document.body.classList.add('ready'); this.last = performance.now();
        } catch (e) { fatal(e); } finally { this.starting = false; }
    }

    stopMatch() { this.cancelAim(); this.game = null; this.input.enabled = false; this.input.reset(); this.input.unlock(); this.ui.endMatch(); Sound.ambience(false); }
    leave() { this.stopMatch(); this.paused = false; this.ready = false; document.body.classList.remove('ready'); this.view.unload(); this.backdrop(); }

    pause(on) {
        if (!this.game || this.outro > 0 || this.ui.screen === 'upgrade' || this.paused === on) return;
        this.paused = on; this.input.reset(); if (on) this.input.unlock(); else this.input.lock();
        this.ui.show(on ? 'pause' : null); this.last = performance.now();
    }
    togglePause() { if (this.ui.screen !== 'settings') this.pause(!this.paused); }

    // ------------------------------------------------------------ player actions

    /** Area abilities preview while held and fire on release; the rest fire at once. */
    press(key) {
        const g = this.game, p = g && g.player; if (!key || !p || !g.canAct(p)) return; const a = p.abilities[key]; if (!a.ready) return;
        if (a.target !== 'ground') { g.useAbility(p, key); return; }
        this.cancelAim(); this.aiming = key; const t = g.resolveTarget(p, a); this.reticle = this.view.fx.disc('aim', t.x, t.y, a.radius || 120, 0xffc46b, 1e9, { power: 1.4 });
    }
    release(key) { if (this.aiming !== key) return; const g = this.game; this.cancelAim(); if (g) g.useAbility(g.player, key); }
    cancelAim() { this.aiming = null; if (this.reticle) { this.reticle.t = this.reticle.dur = 1; this.reticle = null; } }

    action(name) {
        const g = this.game, p = g && g.player; if (!p || !g.running) return; const m = p.kind === 'monster';
        if (name === 'dash') { const [x, y] = this.moveWorld || [0, 0]; const d = Math.hypot(x, y) > 0.1 ? [x, y] : [Math.cos(this.view.yaw), Math.sin(this.view.yaw)]; g.dash(p, ...d); }
        else if (name === 'jump') g.jump(p); else if (name === 'sneak' && m) g.setSneak(p, !p.sneaking); else if (name === 'smell' && m) g.useSmell(p); else if (name === 'evolve' && m) { if (!g.startEvolution(p) && p.stage < 3 && !p.evolving) g.notice('Eat more before you can evolve', 'info'); }
    }

    control(dt) {
        const g = this.game, p = g.player, i = this.input.read(dt), c = Math.cos(this.view.yaw), s = Math.sin(this.view.yaw);
        const x = c * i.y - s * i.x, y = s * i.y + c * i.x; this.moveWorld = [x, y];
        const free = g.canAct(p); p.mx = free ? x : 0; p.my = free ? y : 0; if (p.rush && p.rush.kind === 'roll') { p.mx = x; p.my = y; }
        p.jet = p.kind === 'hunter' && i.jump && !p.isDowned; p.aim = this.view.aimPoint(p);
        if (i.fire && !this.aiming) g.useAbility(p, 'primary');
        if (this.reticle) { const a = p.abilities[this.aiming], t = g.resolveTarget(p, a); this.reticle.place(t.x, t.y, a.radius || 120); if (!free) this.cancelAim(); }
    }

    /** Drives the score: how close danger is to the player. */
    heat() { const g = this.game, p = g.player; if (p.kind === 'monster') { const d = Math.min(...g.aliveHunters.map(h => Utils.dist(h, p)), 9999); return g.time - p.lastHurt < 4 ? 1 : Utils.clamp(1.1 - d / 1500, 0, 0.8); } const d = Utils.dist(p, g.monster); return g.intel.visible && d < 1100 ? 1 : Utils.clamp(0.9 - d / 1500, 0, 0.6); }

    frame(now) {
        requestAnimationFrame(t => this.frame(t));
        const ms = now - this.last; this.last = now; let dt = Utils.clamp(ms / 1000, 0, 0.1);
        this.fps += (1000 / Math.max(1, ms) - this.fps) * 0.05; if (GameSettings.showFPS && (this.fpsT = (this.fpsT || 0) + 1) % 20 === 0) $('fps').textContent = `${Math.round(this.fps)} fps · ${this.view.qualityName} ${Math.round(this.view.dynamicScale * 100)}%`;
        try {
            if (this.ui.showcase && this.ui.screen === 'select') { this.ui.showcase.render(dt); return; }
            if (!this.ready) return;
            const g = this.game;
            if (!g) { this.menuGame.step(dt); this.view.updateScene(dt); this.view.render(); return; }
            if (this.paused) return;
            if (this.outro > 0) { this.outro -= dt; dt *= 0.45; if (this.outro <= 0) { this.input.unlock(); this.paused = true; this.ui.endMatch(); Sound.ambience(false); this.ui.results(g); } }
            else {
                this.control(dt); const n = Math.ceil(dt / 0.034); for (let i = 0; i < n; i++) g.step(dt / n);
                if (this.pending > 0 && (this.pending -= dt) <= 0 && g.running) { this.paused = true; this.input.reset(); this.input.unlock(); this.ui.upgrades(g, () => { this.ui.show(null); this.paused = false; this.last = performance.now(); this.input.lock(); }); }
            }
            this.view.updateScene(dt); if (this.ui.game) this.ui.update(dt); Sound.score(dt, this.ui.game ? this.heat() : 0); this.view.render(); this.view.adapt(ms);
        } catch (e) { fatal(e); }
    }
}

function fatal(e) {
    console.error(e);
    if (fatal.shown) return; fatal.shown = true;
    const el = $('fatal'); el.hidden = false;
    el.querySelector('p').textContent = /webgl/i.test(String(e)) ? 'This game needs WebGL 2. Try a current version of Chrome, Safari, Edge or Firefox with hardware acceleration on.' : `Something went wrong: ${e.message || e}. Reload to try again.`;
}

window.addEventListener('load', () => { try { window.app = new App(); } catch (e) { fatal(e); } });
