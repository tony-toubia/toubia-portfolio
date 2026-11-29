// Super Kick Squad — Procedural Web Audio API sound effects (zero external assets).

export class SoundFX {
  constructor() {
    this.ctx = null;
    this.muted = false;
  }

  setMuted(muted) {
    this.muted = Boolean(muted);
  }

  unlock() {
    if (this.muted) return;
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      if (!this.ctx) {
        this.ctx = new AudioCtx();
      }
      if (this.ctx.state === 'suspended') {
        this.ctx.resume();
      }
    } catch {
      // Ignore audio unlock errors in restricted environments
    }
  }

  _ready() {
    if (this.muted) return false;
    if (!this.ctx) this.unlock();
    return Boolean(this.ctx && this.ctx.state !== 'closed');
  }

  pop(pitch = 520) {
    if (!this._ready()) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(pitch, t);
    osc.frequency.exponentialRampToValueAtTime(pitch * 1.45, t + 0.065);
    gain.gain.setValueAtTime(0.14, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.08);
    osc.connect(gain).connect(this.ctx.destination);
    osc.start(t);
    osc.stop(t + 0.09);
  }

  kick(power = 0.8) {
    if (!this._ready()) return;
    const t = this.ctx.currentTime;
    // Punchy low thump
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    const startFreq = 150 + power * 70;
    osc.frequency.setValueAtTime(startFreq, t);
    osc.frequency.exponentialRampToValueAtTime(42, t + 0.13);
    gain.gain.setValueAtTime(0.32 * (0.65 + power * 0.35), t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.14);
    osc.connect(gain).connect(this.ctx.destination);
    osc.start(t);
    osc.stop(t + 0.15);
  }

  pass() {
    if (!this._ready()) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(240, t);
    osc.frequency.exponentialRampToValueAtTime(110, t + 0.08);
    gain.gain.setValueAtTime(0.2, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.09);
    osc.connect(gain).connect(this.ctx.destination);
    osc.start(t);
    osc.stop(t + 0.1);
  }

  superShot(superId = 'meteor') {
    if (!this._ready()) return;
    const t = this.ctx.currentTime;

    // Dramatic rising power chime + booming kick
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = superId === 'freeze' ? 'sine' : superId === 'triple' ? 'square' : 'sawtooth';

    if (superId === 'freeze') {
      osc.frequency.setValueAtTime(900, t);
      osc.frequency.exponentialRampToValueAtTime(1800, t + 0.18);
      osc.frequency.exponentialRampToValueAtTime(520, t + 0.36);
    } else if (superId === 'giant') {
      osc.frequency.setValueAtTime(180, t);
      osc.frequency.exponentialRampToValueAtTime(55, t + 0.35);
    } else {
      osc.frequency.setValueAtTime(240, t);
      osc.frequency.exponentialRampToValueAtTime(760, t + 0.12);
      osc.frequency.exponentialRampToValueAtTime(130, t + 0.34);
    }

    gain.gain.setValueAtTime(0.24, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.38);
    osc.connect(gain).connect(this.ctx.destination);
    osc.start(t);
    osc.stop(t + 0.4);

    // Extra impact punch
    this.kick(1.0);
  }

  postClang() {
    if (!this._ready()) return;
    const t = this.ctx.currentTime;
    const freqs = [680, 1020, 1490];
    for (const f of freqs) {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(f, t);
      gain.gain.setValueAtTime(0.11, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.24);
      osc.connect(gain).connect(this.ctx.destination);
      osc.start(t);
      osc.stop(t + 0.25);
    }
  }

  block() {
    if (!this._ready()) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(190, t);
    osc.frequency.exponentialRampToValueAtTime(85, t + 0.1);
    gain.gain.setValueAtTime(0.16, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.11);
    osc.connect(gain).connect(this.ctx.destination);
    osc.start(t);
    osc.stop(t + 0.12);
  }

  starPickup() {
    if (!this._ready()) return;
    const t = this.ctx.currentTime;
    const notes = [587.33, 783.99, 1046.5];
    notes.forEach((f, idx) => {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(f, t + idx * 0.055);
      gain.gain.setValueAtTime(0.14, t + idx * 0.055);
      gain.gain.exponentialRampToValueAtTime(0.001, t + idx * 0.055 + 0.14);
      osc.connect(gain).connect(this.ctx.destination);
      osc.start(t + idx * 0.055);
      osc.stop(t + idx * 0.055 + 0.15);
    });
  }

  goalFanfare() {
    if (!this._ready()) return;
    const t = this.ctx.currentTime;
    // Joyful arcade brass-like fanfare chord progression: C5 -> E5 -> G5 -> C6!
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((f, i) => {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      const start = t + i * 0.075;
      osc.frequency.setValueAtTime(f, start);
      gain.gain.setValueAtTime(0.2, start);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.38);
      osc.connect(gain).connect(this.ctx.destination);
      osc.start(start);
      osc.stop(start + 0.4);
    });

    // Crowd cheer burst (filtered noise)
    const dur = 0.7;
    const bufferSize = Math.floor(this.ctx.sampleRate * dur);
    const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.sin((i / bufferSize) * Math.PI);
    }
    const noise = this.ctx.createBufferSource();
    noise.buffer = buffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1100, t);
    filter.Q.setValueAtTime(0.9, t);
    const nGain = this.ctx.createGain();
    nGain.gain.setValueAtTime(0.14, t);
    nGain.gain.exponentialRampToValueAtTime(0.001, t + dur);
    noise.connect(filter).connect(nGain).connect(this.ctx.destination);
    noise.start(t);
  }

  whistle() {
    if (!this._ready()) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const lfo = this.ctx.createOscillator();
    const lfoGain = this.ctx.createGain();
    const gain = this.ctx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(2650, t);
    lfo.frequency.setValueAtTime(36, t);
    lfoGain.gain.setValueAtTime(95, t);
    lfo.connect(lfoGain).connect(osc.frequency);

    gain.gain.setValueAtTime(0.001, t);
    gain.gain.linearRampToValueAtTime(0.14, t + 0.03);
    gain.gain.setValueAtTime(0.14, t + 0.24);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.34);

    osc.connect(gain).connect(this.ctx.destination);
    osc.start(t);
    lfo.start(t);
    osc.stop(t + 0.35);
    lfo.stop(t + 0.35);
  }
}
