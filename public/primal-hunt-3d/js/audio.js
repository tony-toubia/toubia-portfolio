/**
 * All sound is synthesised: layered noise and oscillators through a shared
 * reverb, panned and attenuated by position, plus ambience and a score that
 * tightens as the fight gets closer.
 */
class SoundEngine {
    constructor() { this.ctx = null; this.last = {}; this.heat = 0; }

    start() {
        if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
        const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
        try { this.ctx = new AC(); } catch (e) { return; }
        const c = this.ctx, out = c.createDynamicsCompressor(); out.threshold.value = -14; out.ratio.value = 5; out.connect(c.destination);
        this.sfx = c.createGain(); this.sfx.connect(out); this.music = c.createGain(); this.music.connect(out);
        const len = c.sampleRate * 2; this.noise = c.createBuffer(1, len, c.sampleRate); const d = this.noise.getChannelData(0); for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
        const ir = c.createBuffer(2, c.sampleRate * 1.8, c.sampleRate); for (let ch = 0; ch < 2; ch++) { const q = ir.getChannelData(ch); for (let i = 0; i < q.length; i++) q[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / q.length, 3.2); }
        this.verb = c.createConvolver(); this.verb.buffer = ir; const wet = c.createGain(); wet.gain.value = 0.35; this.verb.connect(wet); wet.connect(this.sfx);
        this.volumes();
    }
    volumes() { if (!this.ctx) return; this.sfx.gain.value = GameSettings.sfxVolume; this.music.gain.value = GameSettings.musicVolume; }

    /** Destination node for a sound at a world position. */
    at(vol, pan = 0, wet = 0.3) {
        const c = this.ctx, g = c.createGain(); g.gain.value = vol; let n = g;
        if (c.createStereoPanner) { n = c.createStereoPanner(); n.pan.value = Utils.clamp(pan, -0.9, 0.9); g.connect(n); }
        n.connect(this.sfx); if (wet) { const w = c.createGain(); w.gain.value = wet; n.connect(w); w.connect(this.verb); } return g;
    }
    tone(o, type, f0, f1, dur, vol, delay = 0, attack = 0.004) {
        const c = this.ctx, t = c.currentTime + delay, s = c.createOscillator(), g = c.createGain(); s.type = type; s.frequency.setValueAtTime(f0, t); s.frequency.exponentialRampToValueAtTime(Math.max(1, f1), t + dur);
        g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + attack); g.gain.exponentialRampToValueAtTime(0.0001, t + dur); s.connect(g); g.connect(o); s.start(t); s.stop(t + dur + 0.02); return s;
    }
    hiss(o, kind, f0, f1, dur, vol, delay = 0, q = 0.8, attack = 0.003) {
        const c = this.ctx, t = c.currentTime + delay, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(); s.buffer = this.noise; s.loop = true; f.type = kind; f.Q.value = q; f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
        g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + attack); g.gain.exponentialRampToValueAtTime(0.0001, t + dur); s.connect(f); f.connect(g); g.connect(o); s.start(t, Math.random()); s.stop(t + dur + 0.02);
    }

    play(name, vol = 1, pan = 0) {
        if (!this.ctx || this.ctx.state !== 'running' || vol < 0.02) return;
        const now = this.ctx.currentTime, gap = { hit: 0.04, step: 0.05, heavyStep: 0.12, bullet: 0.03, zap: 0.06 }[name] || 0.02; if (now - (this.last[name] || -1) < gap) return; this.last[name] = now;
        const v = 0.92 + Math.random() * 0.16, T = this.tone.bind(this), H = this.hiss.bind(this);
        const o = this.at(vol, pan, { click: 0, hit: 0.1, step: 0.08 }[name] ?? 0.35);
        switch (name) {
            case 'click': T(o, 'triangle', 900, 620, 0.05, 0.12); break;
            case 'confirm': T(o, 'triangle', 420, 640, 0.12, 0.16); T(o, 'triangle', 640, 960, 0.2, 0.12, 0.07); break;
            case 'assault_rifle': H(o, 'bandpass', 2600 * v, 500, 0.12, 0.5); T(o, 'square', 190 * v, 50, 0.08, 0.22); break;
            case 'smg': H(o, 'bandpass', 3600 * v, 900, 0.07, 0.4); T(o, 'square', 260 * v, 80, 0.05, 0.14); break;
            case 'pistol': H(o, 'bandpass', 3000 * v, 400, 0.16, 0.5); T(o, 'sawtooth', 700 * v, 60, 0.12, 0.2); break;
            case 'shotgun': H(o, 'lowpass', 4200, 240, 0.32, 0.9); T(o, 'square', 130 * v, 34, 0.2, 0.42); H(o, 'highpass', 2600, 3600, 0.04, 0.12, 0.34); H(o, 'highpass', 3200, 2200, 0.05, 0.12, 0.45); break;
            case 'rocket': H(o, 'bandpass', 500, 2200, 0.5, 0.5, 0, 1.2); T(o, 'sawtooth', 110, 46, 0.4, 0.3); break;
            case 'thump': T(o, 'sine', 180, 60, 0.16, 0.5); H(o, 'lowpass', 1200, 200, 0.1, 0.3); break;
            case 'harpoon': T(o, 'triangle', 1400, 240, 0.2, 0.3); H(o, 'bandpass', 4000, 900, 0.22, 0.3, 0, 3); break;
            case 'blast': T(o, 'sine', 120 * v, 26, 0.8, 1.0); H(o, 'lowpass', 2800, 70, 1.1, 1.0); H(o, 'highpass', 1800, 700, 0.14, 0.35); break;
            case 'slam': T(o, 'sine', 90, 22, 0.8, 1.2); H(o, 'lowpass', 900, 50, 0.9, 0.9); break;
            case 'zap': H(o, 'bandpass', 5200 * v, 900, 0.18, 0.5, 0, 2.5); T(o, 'sawtooth', 1700 * v, 90, 0.16, 0.2); break;
            case 'thunder': H(o, 'highpass', 3000, 800, 0.1, 0.8); H(o, 'lowpass', 1800, 60, 1.3, 1.0); break;
            case 'swipe': H(o, 'bandpass', 500 * v, 2400, 0.2, 0.5, 0, 1.3); H(o, 'bandpass', 1500, 400, 0.14, 0.3, 0.06); break;
            case 'hit': T(o, 'triangle', 1500 * v, 700, 0.045, 0.2); break;
            case 'flesh': H(o, 'lowpass', 1400 * v, 180, 0.12, 0.6); T(o, 'sine', 150, 55, 0.12, 0.45); break;
            case 'plate': T(o, 'square', 820 * v, 380, 0.09, 0.1); H(o, 'bandpass', 3800, 1500, 0.07, 0.25, 0, 5); break;
            case 'shatter': H(o, 'highpass', 5200, 1300, 0.5, 0.5); for (let i = 0; i < 5; i++) T(o, 'triangle', 2600 - i * 320, 700, 0.2, 0.1, i * 0.03); break;
            case 'hurt': T(o, 'sine', 130, 48, 0.18, 0.7); H(o, 'lowpass', 900, 160, 0.16, 0.5); break;
            case 'step': H(o, 'lowpass', 700 * v, 180, 0.07, 0.3); break;
            case 'heavyStep': T(o, 'sine', 68 * v, 28, 0.26, 0.9); H(o, 'lowpass', 420, 60, 0.22, 0.5); break;
            case 'heal': T(o, 'sine', 520, 790, 0.3, 0.14); T(o, 'sine', 780, 1180, 0.4, 0.09, 0.08); break;
            case 'buff': T(o, 'triangle', 300, 900, 0.3, 0.2); T(o, 'sine', 600, 1500, 0.35, 0.1, 0.06); break;
            case 'dash': H(o, 'bandpass', 700, 2600, 0.24, 0.5, 0, 1); T(o, 'sawtooth', 90, 190, 0.2, 0.12); break;
            case 'leap': H(o, 'lowpass', 300, 1200, 0.35, 0.6); T(o, 'sine', 60, 120, 0.3, 0.4); break;
            case 'warp': T(o, 'sine', 1500, 110, 0.45, 0.32); T(o, 'sawtooth', 210, 900, 0.32, 0.1); break;
            case 'dome': T(o, 'sawtooth', 60, 420, 0.7, 0.3); T(o, 'sine', 130, 860, 0.8, 0.3); H(o, 'bandpass', 400, 4200, 0.8, 0.3, 0, 2); break;
            case 'trap': T(o, 'square', 1200, 260, 0.1, 0.25); H(o, 'highpass', 3000, 1400, 0.12, 0.4); break;
            case 'fire': H(o, 'lowpass', 800, 1700, 1.0, 0.9, 0, 0.7, 0.08); H(o, 'bandpass', 300, 700, 0.9, 0.5, 0, 0.6, 0.05); break;
            case 'evolve': T(o, 'sawtooth', 40, 130, 4.6, 0.3, 0, 1.2); T(o, 'sine', 70, 340, 4.8, 0.25, 0, 2); break;
            case 'roar': for (const [f, d] of [[92, 0], [97, 0.02], [138, 0.03]]) { const s = T(o, 'sawtooth', f * v * 1.5, f * 0.5, 1.7, 0.4, d, 0.09), l = this.ctx.createOscillator(), g = this.ctx.createGain(); l.frequency.value = 27; g.gain.value = 26; l.connect(g); g.connect(s.frequency); l.start(); l.stop(now + 2); } H(o, 'bandpass', 700, 220, 1.6, 0.9, 0, 0.9, 0.09); break;
            case 'chirp': T(o, 'sine', 2100 * v, 3000 * v, 0.07, 0.07); T(o, 'sine', 2700 * v, 2000 * v, 0.08, 0.06, 0.1); break;
            case 'eat': H(o, 'lowpass', 900, 300, 0.16, 0.5); T(o, 'sine', 210, 90, 0.14, 0.25); break;
            case 'alert': T(o, 'square', 620, 620, 0.09, 0.1); T(o, 'square', 830, 830, 0.16, 0.1, 0.12); break;
            case 'down': T(o, 'sawtooth', 320, 70, 0.7, 0.25); break;
            case 'win': [392, 494, 587, 784].forEach((f, i) => T(o, 'triangle', f, f, 0.9, 0.2, i * 0.14)); break;
            case 'lose': [330, 294, 247, 165].forEach((f, i) => T(o, 'triangle', f, f * 0.98, 1.0, 0.2, i * 0.22)); break;
        }
    }

    // ---- ambience and score

    ambience(on) {
        if (!this.ctx) return;
        if (!on) { if (this.bed) { const b = this.bed, t = this.ctx.currentTime; b.gain.gain.setTargetAtTime(0, t, 0.5); setTimeout(() => b.nodes.forEach(n => { try { n.stop(); } catch (e) { /* already stopped */ } }), 2500); this.bed = null; } return; }
        if (this.bed) return;
        const c = this.ctx, gain = c.createGain(); gain.gain.value = 0; gain.gain.setTargetAtTime(1, c.currentTime, 1.5); gain.connect(this.music); const nodes = [];
        const wind = c.createBufferSource(); wind.buffer = this.noise; wind.loop = true; const wf = c.createBiquadFilter(); wf.type = 'lowpass'; wf.frequency.value = 420; const wg = c.createGain(); wg.gain.value = 0.10; const lfo = c.createOscillator(), lg = c.createGain(); lfo.frequency.value = 0.09; lg.gain.value = 190; lfo.connect(lg); lg.connect(wf.frequency); wind.connect(wf); wf.connect(wg); wg.connect(gain); wind.start(); lfo.start(); nodes.push(wind, lfo);
        const pf = c.createBiquadFilter(); pf.type = 'lowpass'; pf.frequency.value = 260; const pg = c.createGain(); pg.gain.value = 0.16; pf.connect(pg); pg.connect(gain);
        for (const f of [55, 55.4, 82.4, 110.3]) { const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f; const g = c.createGain(); g.gain.value = 0.3; o.connect(g); g.connect(pf); o.start(); nodes.push(o); }
        this.bed = { gain, nodes, pf, pg, beat: 0, step: 0 };
    }

    /** heat 0..1: how close and dangerous the fight is. */
    score(dt, heat) {
        const b = this.bed; if (!b || this.ctx.state !== 'running') return;
        this.heat += (heat - this.heat) * Utils.damp(0.8, dt); b.pf.frequency.value = 220 + this.heat * 900; b.pg.gain.value = 0.13 + this.heat * 0.10;
        if (Math.random() < dt * 0.35 * (1 - this.heat)) this.play('chirp', 0.25 + Math.random() * 0.4, Math.random() * 1.6 - 0.8);
        if ((b.beat -= dt) <= 0) {
            b.beat += 0.27; b.step = (b.step + 1) % 16; const h = this.heat, s = b.step, o = b.gain; if (h < 0.2) return;
            if ([0, 3, 6, 10, 12].includes(s)) this.tone(o, 'sine', 96, 38, 0.3, 0.5 * h);
            if (h > 0.5 && s % 4 === 2) this.hiss(o, 'bandpass', 1800, 900, 0.1, 0.16 * h);
            if (h > 0.4 && s % 2 === 0) this.tone(o, 'sawtooth', [55, 55, 65.4, 55, 73.4, 55, 49, 51.9][s / 2], 50, 0.2, 0.10 * h);
        }
    }

    /** Translate simulation events into positioned sounds. */
    handle(e, view, game) {
        if (!this.ctx) return;
        const w = e.ent || e, cam = view.camera.position, dx = (w.x || 0) * S - cam.x, dz = (w.y || 0) * S - cam.z, d = Math.hypot(dx, dz), me = e.ent === game.player;
        const right = -Math.sin(view.yaw) * dx + Math.cos(view.yaw) * dz, pan = d > 1 ? (right / d) * Math.min(1, d / 14) * 0.85 : 0, near = r => (me ? 1 : Utils.clamp(1 - d / r, 0, 1) ** 1.6), go = (n, v, r) => this.play(n, v * near(r), pan);
        switch (e.type) {
            case 'shoot': go({ bullet: e.ent.kind === 'hunter' && e.ent.abilities.primary.id, rocket: 'rocket', grenade: 'thump', harpoon: 'harpoon', orb: 'zap', boulder: 'swipe', lava: 'fire' }[e.kind] || 'thump', me ? 0.5 : 0.36, 70); break;
            case 'blast': go(e.kind === 'spark' || e.kind === 'pulse' ? 'zap' : e.kind === 'warp' ? 'warp' : e.kind === 'slam' || e.kind === 'boulder' ? 'slam' : 'blast', 0.9, 90); break;
            case 'melee': go('swipe', 0.7, 50); break; case 'strike': go('thunder', 0.8, 110); break; case 'orbitalHit': go('blast', 1, 160); break;
            case 'dash': go(e.ent.kind === 'monster' ? 'leap' : 'dash', 0.6, 40); break; case 'jump': if (e.ent.kind === 'monster') go('leap', 0.4, 40); break; case 'land': go(e.ent.kind === 'monster' ? 'heavyStep' : 'step', 0.8, 45); break;
            case 'healBurst': case 'heal': case 'revived': go('heal', 0.7, 40); break; case 'buff': case 'shield': go('buff', 0.7, 40); break; case 'vanish': go('warp', 0.6, 60); break;
            case 'dome': go('dome', 1, 140); break; case 'trap': case 'trapSnap': go('trap', 0.8, 60); break; case 'erupt': go('slam', 0.4, 60); break; case 'arc': go('zap', 0.16, 30); break; case 'updraft': go('leap', 1, 80); go('dash', 0.8, 80); break; case 'echoBack': go('warp', 0.9, 80); break;
            case 'zone': if (e.kind === 'lava') go('fire', 0.3, 40); if (e.kind === 'fuse') go('alert', 0.7, 50); if (e.kind === 'gloom' || e.kind === 'echo') go('warp', 0.6, 60); if (e.kind === 'eye') go('dash', 1, 90); if (e.kind === 'bedrock') go('heavyStep', 1, 60); break; case 'rush': go('roar', 0.6, 90); break;
            case 'cocoon': go('evolve', 0.8, 60); break; case 'evolved': this.play('roar', 0.45 + 0.6 * near(160), pan); break; case 'spotted': this.play('alert', 0.5); go('roar', 0.5, 110); break;
            case 'plateBreak': go('shatter', 0.8, 60); break; case 'down': go('down', 0.7, 80); break; case 'eaten': go('eat', 0.8, 30); break; case 'death': if (e.ent.kind === 'monster') go('roar', 1, 200); break; case 'startle': go('chirp', 0.7, 40); break; case 'relayHit': go('plate', 0.6, 90); break;
        }
    }
}
const Sound = new SoundEngine();
