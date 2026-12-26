/** Menus, HUD and world-space markers. Reads the simulation; never changes it. */
const $ = id => document.getElementById(id);
const hex = c => '#' + c.toString(16).padStart(6, '0');

const HINTS = {
    hunter: ['Follow the glowing footprints. They get brighter the fresher they are.', 'Hold jump to use your jetpack. Dodge when the monster winds up.', 'Stand beside a downed teammate to revive them.', 'Elite animals are tough, but killing one gives you a buff.'],
    monster: ['Hunt animals and stay close to eat them.', 'Use smell to see prey and hunters through the trees.', 'Sneak to leave no footprints.', 'Evolve only when nobody can see you.']
};
const PERKS = [
    { id: 'damage', name: 'Hollow points', text: '+15% damage', apply: p => { p.perk.damage *= 1.15; } },
    { id: 'health', name: 'Reinforced suit', text: '+45 health and a full heal', apply: p => { p.maxHealth += 45; p.health = p.isDowned ? p.health : p.maxHealth; } },
    { id: 'cooldown', name: 'Fast cyclers', text: 'Abilities recharge 15% faster', apply: p => { p.perk.cooldown *= 0.85; } },
    { id: 'speed', name: 'Servo legs', text: '+10% movement speed', apply: p => { p.perk.speed *= 1.1; } },
    { id: 'dash', name: 'Overcharged jets', text: 'Dodges cost a third less fuel', apply: p => { p.dashCost *= 0.67; } }
];

class UI {
    constructor(app) {
        this.app = app; this.side = 'hunter'; this.pick = { hunter: 'assault', monster: 'cindermaw' }; this.screen = 'menu';
        this.overlay = $('overlay'); this.o = this.overlay.getContext('2d'); this.mini = $('minimap').getContext('2d');
        this.numbers = []; this.hits = []; this.cache = {};
        document.querySelectorAll('[data-go]').forEach(b => b.addEventListener('click', () => { Sound.start(); Sound.play('click'); this.show(b.dataset.go); }));
        document.querySelectorAll('[data-side]').forEach(b => b.addEventListener('click', () => { Sound.play('click'); this.setSide(b.dataset.side); }));
        this.bindSettings();
        $('btn-start').addEventListener('click', () => { Sound.start(); Sound.play('confirm'); this.app.startMatch(this.side, this.pick[this.side]); });
        $('btn-again').addEventListener('click', () => { Sound.play('confirm'); this.app.startMatch(this.side, this.pick[this.side]); });
        $('btn-change').addEventListener('click', () => { Sound.play('click'); this.app.leave(); this.show('select'); });
        $('btn-menu').addEventListener('click', () => { Sound.play('click'); this.app.leave(); this.show('menu'); });
        $('btn-pause').addEventListener('click', () => this.app.pause(true));
        $('btn-resume').addEventListener('click', () => this.app.pause(false));
        $('btn-quit').addEventListener('click', () => { this.app.leave(); this.show('menu'); });
        $('btn-pause-settings').addEventListener('click', () => { this.back = 'pause'; this.show('settings'); });
        $('btn-settings-back').addEventListener('click', () => { Sound.play('click'); GameSettings.save(); this.show(this.back || 'menu'); this.back = null; });
        const c = $('showcase'); let x = null;
        c.addEventListener('pointerdown', e => { x = e.clientX; c.setPointerCapture(e.pointerId); if (this.showcase) this.showcase.drag = true; });
        c.addEventListener('pointermove', e => { if (x !== null && this.showcase) { this.showcase.spin += (e.clientX - x) * 0.01; x = e.clientX; } });
        for (const n of ['pointerup', 'pointercancel']) c.addEventListener(n, () => { x = null; if (this.showcase) this.showcase.drag = false; });
        this.career();
    }

    show(id) {
        this.screen = id;
        for (const s of document.querySelectorAll('.screen')) if (s.id !== 'fatal') s.hidden = s.id !== id;
        if (id === 'select') { this.showcase = this.showcase || new Showcase($('showcase')); this.setSide(this.side); }
        else if (this.showcase && id === 'loading') { this.showcase.dispose(); this.showcase = null; const c = $('showcase'), n = c.cloneNode(); c.replaceWith(n); }
        if (id === 'menu') this.career();
        const first = id && $(id).querySelector('.btn.main'); if (first && !this.app.input?.touch) first.focus({ preventScroll: true });
    }

    career() { const c = Store.get('primalHuntCareer'); $('career').textContent = c && c.matches ? `${c.matches} ${c.matches === 1 ? 'hunt' : 'hunts'}, ${c.wins} won` : ''; }

    // ------------------------------------------------------------ character select

    setSide(side) {
        this.side = side; document.querySelectorAll('[data-side]').forEach(b => b.setAttribute('aria-selected', b.dataset.side === side));
        const list = Object.values(side === 'hunter' ? HunterClasses : MonsterTypes);
        $('roster').innerHTML = list.map(c => `<button data-id="${c.id}" style="--c:${hex(c.color)}">${icon(c.id)}<span>${c.name}</span></button>`).join('');
        $('roster').querySelectorAll('button').forEach(b => b.addEventListener('click', () => { Sound.play('click'); this.choose(b.dataset.id); }));
        this.choose(this.pick[side]);
    }
    choose(id) {
        this.pick[this.side] = id; const hunter = this.side === 'hunter', c = (hunter ? HunterClasses : MonsterTypes)[id], kit = Object.values((hunter ? HunterAbilities : MonsterAbilities)[id]);
        $('roster').querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', b.dataset.id === id));
        $('select').style.setProperty('--c', hex(c.color));
        $('d-role').textContent = `${c.role} · ${['', 'Easy to learn', 'Takes practice', 'Demanding'][c.difficulty]}`; $('d-name').textContent = c.name; $('d-desc').textContent = c.description;
        const s = c.stats, bars = hunter ? [['Health', s.maxHealth, 260], ['Speed', s.speed - 130, 45], ['Armour', s.armor, 16]] : [['Health', s.maxHealth, 720], ['Speed', s.speed - 95, 92], ['Armour', s.armor, 31]];
        $('d-stats').innerHTML = bars.map(([n, v, m]) => `<div><dt>${n}</dt><dd><i style="width:${Math.min(100, v / m * 100)}%"></i></dd></div>`).join('');
        $('d-kit').innerHTML = kit.map(a => `<li>${icon(a.id)}<div><b>${a.name}</b><span>${a.description}</span></div></li>`).join('');
        if (this.showcase) this.showcase.show(id);
    }

    // ------------------------------------------------------------ settings

    bindSettings() {
        for (const el of document.querySelectorAll('[data-set]')) {
            const k = el.dataset.set, box = el.type === 'checkbox'; if (box) el.checked = GameSettings[k]; else el.value = GameSettings[k];
            el.addEventListener('input', () => { GameSettings[k] = box ? el.checked : el.type === 'range' ? +el.value : el.value; GameSettings.save(); Sound.volumes(); $('fps').hidden = !GameSettings.showFPS; if (k === 'quality') $('quality-note').hidden = false; });
        }
        const d = $('difficulty'), sync = () => d.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', b.dataset.v === GameSettings.difficulty));
        d.addEventListener('click', e => { const v = e.target.dataset.v; if (v) { GameSettings.difficulty = v; GameSettings.save(); Sound.play('click'); sync(); } }); sync();
        $('fps').hidden = !GameSettings.showFPS;
    }

    loading(p, text) { $('load-bar').style.width = p * 100 + '%'; $('load-text').textContent = text; }

    // ------------------------------------------------------------ HUD

    beginMatch(game) {
        this.game = game; this.cache = {}; this.numbers = []; this.hits = []; $('feed').innerHTML = ''; $('hud').hidden = false; $('hud').className = game.player.team;
        const me = game.player, monster = me.kind === 'monster', touch = this.app.input;
        $('hud').style.setProperty('--c', hex(me.color)); $('vitals').querySelector('.who').textContent = me.name; $('vitals').querySelector('.evo').hidden = !monster; $('vitals').querySelector('.plate').hidden = !monster;
        this.others = game.hunters.filter(h => h !== me);
        $('squad').innerHTML = this.others.map(h => `<div class="mate" style="--c:${hex(h.color)}">${icon(h.typeId)}<div><span>${h.name}</span><div class="bar health"><i></i></div></div></div>`).join('');
        // Buttons are built once and only their state changes, so taps never land on a replaced element.
        const box = $('abilities'); box.innerHTML = ''; this.buttons = {};
        const add = (key, iconId, label, keycap, cls, down, up) => { const b = document.createElement('button'); b.className = 'act ' + cls; b.innerHTML = `<span class="cd"></span>${icon(iconId)}<em></em><small>${label}</small><kbd>${keycap}</kbd><span class="pips"></span>`; b.setAttribute('aria-label', label); touch.button(b, down, up); box.append(b); this.buttons[key] = { el: b, cd: b.querySelector('.cd'), num: b.querySelector('em'), pips: b.querySelector('.pips') }; };
        const A = this.app; A.slots = Object.keys(me.abilities).filter(k => k !== 'primary');
        add('primary', me.abilities.primary.id, me.abilities.primary.short, 'Click', 'fire', () => { A.input.fire = true; }, () => { A.input.fire = false; });
        A.slots.forEach((k, i) => add(k, me.abilities[k].id, me.abilities[k].short, i + 1, `slot s${i}`, () => A.press(k), c => (c ? A.cancelAim() : A.release(k))));
        add('dash', 'dash', monster ? 'Leap' : 'Dodge', 'Shift', 'util u0', () => A.action('dash')); add('jump', 'jump', monster ? 'Jump' : 'Jet', 'Space', 'util u1', () => { A.input.jump = true; A.action('jump'); }, () => { A.input.jump = false; });
        if (monster) { add('sneak', 'sneak', 'Sneak', 'C', 'util u2', () => A.action('sneak')); add('smell', 'smell', 'Smell', 'Q', 'util u3', () => A.action('smell')); add('evolve', 'evolve', 'Evolve', 'E', 'util u4', () => A.action('evolve')); }
        this.drawMapBase(game.map);
        const n = (Store.get('primalHuntCareer') || {}).matches || 0; this.hints = n < 3 ? HINTS[game.role].slice() : []; this.hintTimer = 5; $('hint').hidden = true;
        game.on('notice', e => this.notice(e.text, e.tone));
        game.on('damage', e => {
            if (e.source === me && !e.dot) { this.numbers.push({ x: e.target.x, y: e.target.y, z: e.target.z + e.target.height * 0.8, v: e.amount, t: 0, blocked: e.blocked, dx: (Math.random() - 0.5) * 50 }); this.hitT = 1; this.kill = e.target.health <= 0; if (this.numbers.length > 24) this.numbers.shift(); }
            if (e.target === me && e.source && !e.dot) this.hits.push({ a: Math.atan2(e.source.y - me.y, e.source.x - me.x), t: 0 });
        });
    }
    endMatch() { $('hud').hidden = true; this.game = null; }

    notice(text, tone) {
        const f = $('feed'), d = document.createElement('div'); d.className = tone; d.textContent = text; f.append(d); while (f.children.length > 3) f.firstChild.remove();
        setTimeout(() => d.classList.add('out'), 3400); setTimeout(() => d.remove(), 3900);
    }

    /** Write to the DOM only when a value changed. */
    set(key, value, fn) { if (this.cache[key] !== value) { this.cache[key] = value; fn(value); } }
    bar(el, key, k) { this.set(key, Math.round(Utils.clamp(k, 0, 1) * 200), v => { el.style.transform = `scaleX(${v / 200})`; }); }

    update(dt) {
        const g = this.game; if (!g) return;
        const me = g.player, V = $('vitals'), monster = me.kind === 'monster', m = g.monster, I = g.intel;
        this.refs = this.refs || { hp: V.querySelector('.hp'), h: V.querySelector('.health i'), lag: V.querySelector('.health u'), p: V.querySelector('.plate i'), f: V.querySelector('.fuel i'), e: V.querySelector('.food i'), es: V.querySelector('.evo span'), b: V.querySelector('.buffs'), boss: $('boss').querySelector('.boss-name'), bp: $('boss').querySelector('.plate i'), bh: $('boss').querySelector('.health i') };
        const r = this.refs, hp = me.health / me.maxHealth;
        this.set('hp', Math.ceil(me.health), v => { r.hp.textContent = v; }); this.bar(r.h, 'h', hp); this.lag = Math.max(hp, (this.lag || hp) - dt * 0.35); this.bar(r.lag, 'lag', this.lag); this.bar(r.f, 'f', me.fuel / me.maxFuel); this.set('low', hp < 0.3, v => V.classList.toggle('low', v));
        if (monster) { this.bar(r.p, 'p', me.plate / me.maxPlate); this.bar(r.e, 'e', me.evolving > 0 ? 1 - me.evolving / EVOLVE_TIME : me.stage > 2 ? 1 : me.food / me.foodNeeded); this.set('es', me.evolving > 0 ? 'Evolving' : me.feeding ? 'Eating' : me.canEvolve ? 'Ready to evolve' : `Stage ${me.stage}`, v => { r.es.textContent = v; }); }
        this.set('buffs', me.buffs.filter(b => b.name).map(b => `${b.name}|${Math.ceil(b.left)}|${b.bad ? 1 : 0}`).join(';'), v => { r.b.innerHTML = v ? v.split(';').map(q => { const [n, t, bad] = q.split('|'); return `<span class="${bad === '1' ? 'bad' : ''}">${n} <b>${t}</b></span>`; }).join('') : ''; });
        this.set('clock', Utils.formatTime(g.timeLeft), v => { $('clock').textContent = v; $('clock').classList.toggle('late', g.timeLeft < 60); });
        const R = g.relay, relay = Math.ceil(R.health / R.maxHealth * 100);
        this.set('goal', monster ? (R.active ? `Destroy the relay (${relay}%) or down the squad` : me.canEvolve ? 'Get out of sight, then evolve' : 'Feed and grow') : R.active ? `Protect the relay (${relay}%)` : I.visible ? 'Bring it down' : g.time - I.time < 25 && I.time > 0 ? 'Head for its last known position' : 'Find the monster', v => { $('goal').textContent = v; });
        const boss = !monster && m.isAlive && I.visible; this.set('boss', boss, v => { $('boss').hidden = !v; });
        if (boss) { this.set('bn', `${m.name} · Stage ${m.stage}`, v => { r.boss.textContent = v; }); this.bar(r.bp, 'bp', m.plate / m.maxPlate); this.bar(r.bh, 'bh', m.health / m.maxHealth); }
        this.others.forEach((h, i) => { const el = $('squad').children[i], known = !monster || h.isDowned || !h.isAlive || g.time - h.lastHurt < 4 || me.smell > 0; this.set('m' + i, !h.isAlive ? 'dead' : h.isDowned ? 'down' : known ? '' : 'dim', v => { el.className = 'mate ' + v; }); this.bar(el.querySelector('i'), 'mh' + i, h.isDowned ? h.bleed / BLEED_OUT : h.isAlive ? h.health / h.maxHealth : 0); });

        for (const k in me.abilities) { const a = me.abilities[k], b = this.buttons[k], c = k === 'primary' ? 0 : Math.max(0, a.current); this.cool(b, k, c, a.fullCooldown * me.perk.cooldown); this.set('lv' + k, a.level, v => { b.pips.innerHTML = k === 'primary' || v < 2 ? '' : '<i></i>'.repeat(v); }); this.set('aim' + k, this.app.aiming === k, v => b.el.classList.toggle('on', v)); }
        this.set('nd', me.fuel < me.dashCost, v => this.buttons.dash.el.classList.toggle('off', v));
        if (monster) { this.set('sn', me.sneaking, v => this.buttons.sneak.el.classList.toggle('on', v)); this.cool(this.buttons.smell, 'smell', Math.max(0, me.smellCooldown), 11); this.set('ev', me.canEvolve, v => { this.buttons.evolve.el.hidden = !v; }); if (this.cache.evInit === undefined) { this.cache.evInit = 1; this.buttons.evolve.el.hidden = !me.canEvolve; } }

        const out = me.kind === 'hunter' && (me.isDowned || !me.isAlive); this.set('dn', out, v => { $('downed').hidden = !v; });
        if (out) { const D = $('downed'), dead = !me.isAlive; this.set('dt', dead ? `Dropship in ${Math.ceil(g.dropship.timer)}` : me.helper ? 'Being revived' : 'You are down', v => { D.querySelector('h2').textContent = v; }); this.set('dp', dead ? 'Watching a teammate until you land.' : 'A teammate can revive you by standing close.', v => { D.querySelector('p').textContent = v; }); this.bar(D.querySelector('i'), 'db', dead ? 1 - g.dropship.timer / DROPSHIP_DELAY : me.reviveProgress > 0 ? me.reviveProgress : me.bleed / BLEED_OUT); }
        if ((this.hintTimer -= dt) <= 0 && (this.hints.length || !$('hint').hidden)) { if ($('hint').hidden) { $('hint').textContent = this.hints.shift(); $('hint').hidden = false; this.hintTimer = 8; } else { $('hint').hidden = true; this.hintTimer = 14; } }
        this.hitT = Math.max(0, (this.hitT || 0) - dt * 5); const hm = $('hitmark'); hm.style.opacity = this.hitT; hm.style.transform = `translate(-50%,-50%) scale(${1 + (1 - this.hitT) * 0.25})`; this.set('kill', !!this.kill, v => hm.classList.toggle('kill', v));
        this.set('foc', !!this.app.view.focus, v => $('crosshair').classList.toggle('hot', v)); this.set('chair', me.isAlive && !me.isDowned && !(me.evolving > 0), v => { $('crosshair').hidden = !v; });
        this.drawOverlay(dt); if ((this.miniT = (this.miniT || 0) - dt) <= 0) { this.miniT = 0.066; this.drawMini(); }
    }
    cool(b, key, c, full) { this.set('cd' + key, c > 0 ? Math.ceil(c * 10) : 0, v => { b.el.classList.toggle('wait', v > 0); b.num.textContent = v ? (v > 30 ? Math.ceil(v / 10) : (v / 10).toFixed(1)) : ''; b.cd.style.setProperty('--k', v ? c / full : 0); }); }

    // ------------------------------------------------------------ world-space markers

    drawOverlay(dt) {
        const g = this.game, o = this.o, d = Math.min(devicePixelRatio || 1, 2), W = innerWidth, H = innerHeight, me = g.player, V = this.app.view;
        if (this.overlay.width !== Math.round(W * d) || this.overlay.height !== Math.round(H * d)) { this.overlay.width = Math.round(W * d); this.overlay.height = Math.round(H * d); }
        o.setTransform(d, 0, 0, d, 0, 0); o.clearRect(0, 0, W, H); o.textAlign = 'center'; o.lineWidth = 2; o.lineJoin = 'round';
        const text = (s, x, y, size, color, w = 600) => { o.font = `${w} ${size}px "Saira Condensed", "Arial Narrow", sans-serif`; o.strokeStyle = 'rgba(4,8,10,.75)'; o.lineWidth = 3; o.strokeText(s, x, y); o.fillStyle = color; o.fillText(s, x, y); };
        // A marker that clings to the screen edge when its target is out of view.
        const pin = (x, y, z, label, color, shape, always) => {
            let p = V.project(x, y, z), off = false; const pad = 46;
            if (p.behind) { p = { x: W - p.x, y: H }; off = true; }
            const cx = Utils.clamp(p.x, pad, W - pad), cy = Utils.clamp(p.y, 122, H - 130); off = off || cx !== p.x || cy !== p.y; if (off && !always) return;
            o.save(); o.translate(cx, cy); o.strokeStyle = 'rgba(4,8,10,.7)'; o.fillStyle = color; o.lineWidth = 3; o.beginPath();
            if (shape === 'tri') { o.moveTo(0, 8); o.lineTo(-8, -5); o.lineTo(8, -5); } else if (shape === 'cross') { o.rect(-2.5, -8, 5, 16); o.rect(-8, -2.5, 16, 5); } else { o.moveTo(0, -9); o.lineTo(8, 0); o.lineTo(0, 9); o.lineTo(-8, 0); }
            o.closePath(); o.stroke(); o.fill(); o.restore(); if (label) text(label, cx, cy - 15, 13, color);
        };
        const dist = p => Math.round(Utils.dist(p, me) * S) + ' m';
        if (me.kind === 'hunter') {
            for (const h of this.others) { if (!h.isAlive) continue; if (h.isDowned) pin(h.x, h.y, h.z + 40, `${h.name} ${Math.ceil(h.bleed)}s`, '#ff6b57', 'cross', true); else if (Utils.dist(h, me) > 90) pin(h.x, h.y, h.z + 52, Utils.dist(h, me) < 900 ? '' : null, hex(h.color), 'tri', false); }
            const I = g.intel, age = g.time - I.time, m = I.target || g.monster;
            if (I.visible) pin(m.x, m.y, m.z + m.height * 1.2, dist(m), '#ff5a3c', 'diamond', true); else if (I.time > 0 && age < 30) { o.globalAlpha = Utils.clamp(1.2 - age / 30, 0.25, 1); pin(I.x, I.y, g.map.height(I.x, I.y) + 60, `Last seen ${dist(I)}`, '#ffb35c', 'diamond', true); o.globalAlpha = 1; }
        } else {
            const smell = me.smell > 0; for (const e of g.entities) { if (e === me || e.kind === 'monster') continue; const c = e.kind === 'wildlife'; if (c && (e.eaten >= 1 || !(smell && Utils.dist(e, me) < 1500) && !(e.isAlive === false && Utils.dist(e, me) < 500))) continue; if (!c && (!e.isAlive || !(smell && Utils.dist(e, me) < 1800))) continue; pin(e.x, e.y, e.z + e.height + 16, smell ? (c ? `+${e.food}` : e.name) : '', c ? (e.isAlive ? '#ffc46b' : '#9fe07a') : '#ff6b57', 'tri', smell); }
        }
        if (g.relay.active) pin(g.relay.x, g.relay.y, g.relay.z + 190, `Relay ${dist(g.relay)}`, '#ffc46b', 'diamond', true);
        for (const n of this.numbers) { n.t += dt; const p = V.project(n.x, n.y, n.z + n.t * 26); if (p.behind) continue; o.globalAlpha = Utils.clamp(2.2 - n.t * 2.6, 0, 1); text(n.v < 10 ? n.v.toFixed(n.v < 3 ? 1 : 0) : Math.round(n.v), p.x + n.dx * Math.min(1, n.t * 3), p.y, 17 + Math.min(16, n.v * 0.55) + Math.max(0, 0.12 - n.t) * 70, n.blocked ? '#a9d4ff' : '#ffe2b0', 700); }
        o.globalAlpha = 1; this.numbers = this.numbers.filter(n => n.t < 0.85);
        // Arcs pointing at whoever hit you.
        const q = Math.min(W, H) * 0.24; for (const h of this.hits) { h.t += dt; const a = h.a - V.yaw - Math.PI / 2; o.strokeStyle = `rgba(255,70,45,${Utils.clamp(1 - h.t, 0, 1)})`; o.lineWidth = 6; o.beginPath(); o.arc(W / 2, H / 2, q, a - 0.24, a + 0.24); o.stroke(); } this.hits = this.hits.filter(h => h.t < 1);
        if (me.feeding) { o.strokeStyle = 'rgba(8,12,14,.6)'; o.lineWidth = 7; o.beginPath(); o.arc(W / 2, H * 0.62, 20, 0, 6.29); o.stroke(); o.strokeStyle = '#9fe07a'; o.lineWidth = 4; o.beginPath(); o.arc(W / 2, H * 0.62, 20, -1.57, -1.57 + me.feeding.eaten * 6.283); o.stroke(); }
    }

    // ------------------------------------------------------------ minimap

    drawMapBase(map) {
        const n = 200, c = (this.base = document.createElement('canvas')); c.width = c.height = n; const x = c.getContext('2d'), im = x.createImageData(n, n);
        for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const px = (i + 0.5) / n * map.size, py = (j + 0.5) / n * map.size, h = map.height(px, py), l = 1 + Utils.clamp((h - map.height(px - 40, py - 40)) / 60, -0.5, 0.7), o = (j * n + i) * 4, f = map.forest(px, py), gr = map.grove(px, py); let r = 58 - f * 26 - gr * 10, g = 70 - f * 16 + gr * 6, b = 50 - f * 8 + gr * 34; if (h < map.waterLevel) { r = 24; g = 62; b = 80; } im.data[o] = r * l; im.data[o + 1] = g * l; im.data[o + 2] = b * l; im.data[o + 3] = 255; }
        x.putImageData(im, 0, 0); x.fillStyle = 'rgba(150,146,136,.8)'; for (const o of map.obstacles) if (o.type === 'rock' && o.r > 40) { x.beginPath(); x.arc(o.x / map.size * n, o.y / map.size * n, o.r / map.size * n, 0, 7); x.fill(); }
    }
    drawMini() {
        const g = this.game, c = this.mini, N = 300, me = g.player, V = this.app.view, view = 2300, k = N / view, dot = (x, y, r, col, clampIt) => { let dx = (x - me.x) * k, dy = (y - me.y) * k; const a = -V.yaw - Math.PI / 2, X = dx * Math.cos(a) - dy * Math.sin(a), Y = dx * Math.sin(a) + dy * Math.cos(a), l = Math.hypot(X, Y), M = N / 2 - 12; if (l > M && !clampIt) return; const s = l > M ? M / l : 1; c.fillStyle = col; c.beginPath(); c.arc(N / 2 + X * s, N / 2 + Y * s, r, 0, 7); c.fill(); };
        c.clearRect(0, 0, N, N); c.save(); c.beginPath(); c.arc(N / 2, N / 2, N / 2 - 3, 0, 7); c.clip(); c.fillStyle = '#10181a'; c.fillRect(0, 0, N, N); c.translate(N / 2, N / 2); c.rotate(-V.yaw - Math.PI / 2); c.scale(k, k); c.translate(-me.x, -me.y); c.drawImage(this.base, 0, 0, g.map.size, g.map.size); c.restore();
        if (me.kind === 'hunter') for (const t of g.tracks) { const a = 1 - (g.time - t.time) / 70; if (a > 0) dot(t.x, t.y, 2.5, `rgba(255,170,80,${a})`); }
        for (const e of g.entities) if (e.elite && e.isAlive) dot(e.x, e.y, 5, '#ffd76b');
        if (me.kind === 'monster') for (const e of g.entities) { if (e.kind === 'wildlife' && !e.elite && (e.isAlive ? me.smell > 0 : e.eaten < 1)) dot(e.x, e.y, 4, e.isAlive ? '#ffc46b' : '#9fe07a'); if (e.kind === 'hunter' && e.isAlive && (me.smell > 0 || Utils.dist(e, me) < 800 && !e.invisible)) dot(e.x, e.y, 6, '#ff5a3c', true); }
        else { for (const h of this.others) if (h.isAlive) dot(h.x, h.y, 6, h.isDowned ? '#ff6b57' : hex(h.color), true); const I = g.intel, age = g.time - I.time; if (I.visible) dot(I.x, I.y, 9, '#ff5a3c', true); else if (I.time > 0 && age < 30) dot(I.x, I.y, 9, `rgba(255,150,70,${1 - age / 34})`, true); }
        dot(g.relay.x, g.relay.y, 6, g.relay.active ? '#ffb35c' : '#6fc6ea', g.relay.active);
        c.fillStyle = '#fff'; c.beginPath(); c.moveTo(N / 2, N / 2 - 10); c.lineTo(N / 2 - 7, N / 2 + 8); c.lineTo(N / 2, N / 2 + 4); c.lineTo(N / 2 + 7, N / 2 + 8); c.fill(); c.strokeStyle = 'rgba(225,235,235,.35)'; c.lineWidth = 3; c.beginPath(); c.arc(N / 2, N / 2, N / 2 - 3, 0, 7); c.stroke();
    }

    // ------------------------------------------------------------ upgrades and results

    upgrades(game, done) {
        const me = game.player, monster = me.kind === 'monster', cards = $('up-cards'); this.show('upgrade'); $('up-done').hidden = !monster;
        if (!monster) {
            $('up-title').textContent = 'The monster evolved. So can you.'; $('up-text').textContent = 'Choose one upgrade for the rest of the match.';
            const next = Object.entries(me.abilities).filter(([k, a]) => k !== 'primary' && a.level < a.maxLevel).map(([, a]) => ({ id: a.id, name: `${a.name} ${a.level + 1}`, text: 'Stronger effect and shorter cooldown', apply: () => a.upgrade() }));
            const pool = new Random(Math.random() * 1e9).shuffle([...PERKS.filter(p => !(p.id === 'dash' && me.dashCost < 15)), ...next]).slice(0, 3);
            cards.innerHTML = pool.map((p, i) => `<button class="card" data-i="${i}">${icon(p.id)}<b>${p.name}</b><span>${p.text}</span></button>`).join('');
            cards.querySelectorAll('button').forEach(b => b.addEventListener('click', () => { pool[b.dataset.i].apply(me); Sound.play('buff'); done(); })); return;
        }
        const draw = () => {
            $('up-title').textContent = `Stage ${me.stage}`; $('up-text').textContent = me.points ? `${me.points} ${me.points === 1 ? 'point' : 'points'} to spend` : 'All points spent'; $('up-done').textContent = me.points ? 'Keep the rest for the next stage' : 'Continue';
            cards.innerHTML = Object.entries(me.abilities).map(([k, a]) => `<button class="card" data-k="${k}" ${!me.points || a.level >= a.maxLevel ? 'disabled' : ''}>${icon(a.id)}<b>${a.name}</b><span>${a.level >= a.maxLevel ? 'Fully upgraded' : a.description}</span><span class="pips">${[1, 2, 3].map(i => `<i class="${i <= a.level ? 'full' : ''}"></i>`).join('')}</span></button>`).join('');
            cards.querySelectorAll('button').forEach(b => b.addEventListener('click', () => { if (me.points && me.abilities[b.dataset.k].upgrade()) { me.points--; Sound.play('buff'); draw(); } }));
        };
        draw(); $('up-done').onclick = () => { Sound.play('confirm'); done(); };
    }

    results(game) {
        const o = game.over, s = game.stats, me = game.player, c = Store.get('primalHuntCareer') || { matches: 0, wins: 0 }; c.matches++; if (o.won) c.wins++; Store.set('primalHuntCareer', c);
        this.show('results'); $('results').classList.toggle('won', o.won); $('r-kind').textContent = `${me.name} · ${Utils.formatTime(s.time)}`; $('r-title').textContent = o.won ? 'Victory' : 'Defeat'; $('r-text').textContent = o.reason;
        const rows = me.kind === 'monster' ? [['Hunters downed', s.kills], ['Damage dealt', Math.round(s.damageDealt)], ['Damage taken', Math.round(s.damageTaken)], ['Animals eaten', s.eaten], ['Stage reached', s.stage]] : [['Damage dealt', Math.round(s.damageDealt)], ['Healing done', Math.round(s.healing)], ['Revives', s.revives], ['Times downed', s.downs], ['Monster stage', s.stage]];
        $('r-stats').innerHTML = rows.map(([a, b]) => `<div><dt>${a}</dt><dd>${b}</dd></div>`).join('');
    }
}
