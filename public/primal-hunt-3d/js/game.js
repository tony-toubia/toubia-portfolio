/**
 * The match simulation: movement, combat, feeding, evolution, respawns, winning.
 *
 * It never touches the DOM or the renderer. Everything visible or audible is
 * announced through events, so whole matches can be simulated in Node
 * (see tools/simulate.js):
 *   'fx'      {type, ...}    something to show or play
 *   'notice'  {text, tone}   a line for the player
 *   'damage'  {target, amount, source, blocked}
 *   'evolve'  {monster, stage}
 *   'end'     {won, reason}
 */
const MATCH_LENGTH = 600;
const DROPSHIP_DELAY = 30;
const BLEED_OUT = 22;
const EVOLVE_TIME = 5;
const DAMAGE_SCALE = 0.8;       // hunters against monster, both ways: sets how long fights last
const WAKE_RANGE = 1700;        // wildlife further than this from everyone stands still

class Game extends EventEmitter {
    constructor({ role, characterId, difficulty = 'normal', seed = (Math.random() * 1e9) | 0, autoplay = false }) {
        super();
        this.role = role;
        this.difficulty = difficulty;
        this.rng = new Random(seed ^ 0x51ed);
        this.map = new GameMap(seed);
        this.time = 0;
        this.timeLeft = MATCH_LENGTH;
        this.running = true;
        this.over = null;

        this.entities = [];
        this.projectiles = [];
        this.zones = [];           // timed area effects
        this.traps = [];
        this.pylons = [];
        this.tracks = [];          // monster footprints the hunters can follow
        this.dome = null;
        this.controllers = [];
        this.relay = { ...this.map.relay, z: this.map.height(this.map.relay.x, this.map.relay.y), radius: 60, health: 500, maxHealth: 500, active: false };
        this.dropship = { queue: [], timer: 0 };
        this.intel = { x: this.map.size / 2, y: this.map.size / 2, time: -99, visible: false, scan: 50 };
        this.stats = { damageDealt: 0, damageTaken: 0, healing: 0, abilities: 0, kills: 0, downs: 0, revives: 0, eaten: 0, stage: 1, time: 0 };
        this.sense = 0;
        this.respawnTimer = 0;
        this.lowTime = false;

        this.spawnCast(role, characterId, autoplay);
        this.spawnWildlife();
    }

    // ---------------------------------------------------------------- setup

    add(e) {
        e.z = this.map.height(e.x, e.y);
        this.entities.push(e);
        return e;
    }

    spawnCast(role, characterId, autoplay) {
        const { hunterSpawn: hs, monsterSpawn: ms } = this.map;
        const classes = ['assault', 'trapper', 'medic', 'support'];
        if (role === 'hunter') classes.sort((a, b) => (b === characterId) - (a === characterId));
        this.hunters = classes.map((id, i) => this.add(new Hunter(hs.x + (i % 2 ? 45 : -45), hs.y + (i > 1 ? 50 : -30), id)));
        const monsterId = role === 'monster' ? characterId : this.rng.pick(Object.keys(MonsterTypes));
        this.monster = this.add(new Monster(ms.x, ms.y, monsterId));

        this.monster.perk.damage = MonsterTypes[monsterId].power;

        this.player = role === 'hunter' ? this.hunters[0] : this.monster;
        this.player.isPlayer = true;
        const cx = this.map.size / 2;
        for (const e of [...this.hunters, this.monster]) e.yaw = Math.atan2(cx - e.y, cx - e.x);
        for (const h of this.hunters) if (h !== this.player || autoplay) this.controllers.push(new HunterAI(h, this));
        if (this.monster !== this.player || autoplay) this.controllers.push(new MonsterAI(this.monster, this));
    }

    spawnWildlife() {
        const points = this.map.wildlifeSpawns.slice();
        for (const id of ['ridgefang', 'tuskhulk', 'fernclaw']) {
            const i = points.findIndex(p => Utils.dist(p, this.map.hunterSpawn) > 1000 && Utils.dist(p, this.map.monsterSpawn) > 900);
            if (i >= 0) { const p = points.splice(i, 1)[0]; this.add(new Wildlife(p.x, p.y, id)); }
        }
        for (const p of points) this.spawnHerd(p);
    }

    spawnHerd(p) {
        const id = this.rng.pick(['small', 'small', 'medium', 'medium', 'large']);
        const n = { small: 3, medium: 2, large: 1 }[id];
        for (let i = 0; i < n; i++) this.add(new Wildlife(p.x + this.rng.range(-60, 60), p.y + this.rng.range(-60, 60), id));
    }

    // ---------------------------------------------------------------- queries

    get aliveHunters() { return this.hunters.filter(h => h.isAlive && !h.isDowned); }
    enemiesOf(e) { return this.entities.filter(o => o.isAlive && !o.isDowned && o.team !== e.team); }
    fx(type, data) { this.emit('fx', { type, ...data }); }
    notice(text, tone = 'info') { this.emit('notice', { text, tone }); }

    // ---------------------------------------------------------------- main step

    step(dt) {
        if (!this.running) return;
        this.time += dt;
        this.timeLeft -= dt;
        this.stats.time = this.time;
        if (!this.lowTime && this.timeLeft < 60) { this.lowTime = true; this.notice('One minute left', 'warn'); }

        for (const c of this.controllers) if (c.entity.isAlive && !c.entity.isDowned) c.update(dt);
        for (const e of this.entities) this.updateEntity(e, dt);
        this.separate();
        this.updateProjectiles(dt);
        this.updateZones(dt);
        this.updateTraps(dt);
        this.updatePylons(dt);
        this.updateIntel(dt);
        this.updateDropship(dt);
        this.updateRelay(dt);
        this.updateWildlifeSpawns(dt);
        if (this.dome && (this.dome.left -= dt) <= 0) { this.fx('domeEnd', this.dome); this.dome = null; }
        this.map.temporary = this.map.temporary.filter(o => o.until > this.time);
        this.entities = this.entities.filter(e => !e.remove);
        this.checkEnd();
    }

    checkEnd() {
        if (this.over) return;
        if (!this.monster.isAlive) return this.end('hunters', 'The monster is dead.');
        if (this.hunters.every(h => !h.isAlive || h.isDowned)) return this.end('monster', 'The entire squad is down.');
        if (this.relay.health <= 0) return this.end('monster', 'The power relay was destroyed.');
        if (this.timeLeft <= 0) return this.end('monster', 'Time ran out and the monster got away.');
    }

    end(winner, reason) {
        this.running = false;
        this.stats.stage = this.monster.stage;
        this.over = { winner, reason, won: this.player.team === winner };
        this.emit('end', this.over);
    }

    // ---------------------------------------------------------------- entities

    updateEntity(e, dt) {
        if (e.kind === 'wildlife' && e.isAlive) {
            // Checked rarely; keeps a map full of animals cheap on phones.
            if ((e.napCheck = (e.napCheck || 0) - dt) <= 0) {
                e.napCheck = 0.5 + (e.id % 7) * 0.05;
                e.asleep = Utils.dist(e, this.monster) > WAKE_RANGE && this.hunters.every(h => Utils.dist(e, h) > WAKE_RANGE);
            }
            if (e.asleep) { e.vx = e.vy = 0; return; }
        }
        if (e.action && (e.action.t += dt) > e.action.dur) e.action = null;
        if (!e.isAlive) {
            e.vx = e.vy = 0;
            if (e.kind === 'wildlife' && (e.corpseTime -= dt) <= 0) e.remove = true;
            return;
        }
        e.tickBuffs(dt);
        for (const k in e.abilities) { const a = e.abilities[k]; if (a.current > 0) a.current -= dt; }
        const regen = e.buffs.reduce((s, b) => s + (b.regen || 0), 0);
        if (regen) this.heal(e, regen * dt, null, true);
        const burn = e.buffs.reduce((s, b) => s + (b.burn || 0), 0);
        if (burn) this.dealDamage(e, burn * dt, e.buffs.find(b => b.burn).source, { dot: true });

        if (e.kind === 'hunter') this.updateHunter(e, dt);
        else if (e.kind === 'monster') this.updateMonster(e, dt);
        else this.updateWildlife(e, dt);
        if (e.isAlive) this.move(e, dt);
    }

    updateHunter(h, dt) {
        if (h.isDowned) {
            h.mx = h.my = 0;
            const helper = this.aliveHunters.find(o => Utils.dist(o, h) < 75 && Math.hypot(o.vx, o.vy) < 60);
            if (helper) {
                h.reviveProgress += dt / 3;
                h.helper = helper;
                if (h.reviveProgress >= 1) this.reviveHunter(h, helper);
            } else {
                h.helper = null;
                h.reviveProgress = Math.max(0, h.reviveProgress - dt / 3);
                if ((h.bleed -= dt) <= 0) this.killHunter(h);
            }
            return;
        }
        if (this.time - h.lastHurt > 7) this.heal(h, 5 * dt, null, true);
        if (h.jet && h.fuel > 0) h.fuel = Math.max(0, h.fuel - 42 * dt);
        else if (h.grounded) h.fuel = Math.min(h.maxFuel, h.fuel + 22 * dt);
        else h.fuel = Math.min(h.maxFuel, h.fuel + 5 * dt);
    }

    updateMonster(m, dt) {
        if (m.decoyLife !== undefined) {
            m.mx = Math.cos(m.yaw); m.my = Math.sin(m.yaw);
            if ((m.decoyLife -= dt) <= 0) { m.isAlive = false; m.remove = true; this.fx('vanish', { x: m.x, y: m.y, z: m.z, color: m.color }); }
            return;
        }
        m.fuel = Math.min(m.maxFuel, m.fuel + 11 * dt);
        if (m.smell > 0) m.smell -= dt;
        if (m.smellCooldown > 0) m.smellCooldown -= dt;
        if (m.evolving > 0) {
            m.mx = m.my = 0;
            if ((m.evolving -= dt) <= 0) this.finishEvolution(m);
            return;
        }
        this.updateFeeding(m, dt);
        // Footprints: sneaking monsters leave none.
        const p = m.lastTrack, moved = p ? Utils.dist(p, m) : 999;
        if (moved > 62 * Math.sqrt(m.size) && m.grounded && !m.sneaking && !m.invisible) {
            m.trackSide = -(m.trackSide || 1);
            const a = p ? Math.atan2(m.y - p.y, m.x - p.x) : m.yaw, off = m.radius * 0.55 * m.trackSide;
            const t = { x: m.x - Math.sin(a) * off, y: m.y + Math.cos(a) * off, yaw: a, time: this.time, size: m.radius };
            m.lastTrack = { x: m.x, y: m.y };
            this.tracks.push(t);
            if (this.tracks.length > 160) this.tracks.shift();
            this.fx('track', t);
        }
    }

    updateFeeding(m, dt) {
        const busy = m.rush || this.time - m.lastAttack < 0.5;
        const corpse = busy ? null : this.entities.find(e => e.kind === 'wildlife' && !e.isAlive && e.eaten < 1 && Utils.dist(e, m) < m.radius + e.radius + 46);
        m.feeding = corpse || null;
        if (!corpse) return;
        corpse.corpseTime = Math.max(corpse.corpseTime, 4);
        const step = Math.min(1 - corpse.eaten, dt / (0.6 + corpse.food / 60));
        corpse.eaten += step;
        const gain = corpse.food * step;
        if (m.stage < 3) m.food = Math.min(m.foodNeeded, m.food + gain);
        m.plate = Math.min(m.maxPlate, m.plate + gain * 1.1);
        if (corpse.eaten >= 1) {
            corpse.remove = true;
            if (m.isPlayer) this.stats.eaten++;
            this.fx('eaten', { x: corpse.x, y: corpse.y, z: corpse.z, ent: m });
            if (corpse.elite) this.grantElite(m, corpse);
            if (m.canEvolve && !m.toldEvolve) {
                m.toldEvolve = true;
                if (m.isPlayer) this.notice('Ready to evolve. Find a safe place first.', 'good');
            }
        }
    }

    grantElite(e, w) {
        const buff = WildlifeTypes[w.typeId].buff;
        e.addBuff({ ...buff });
        this.fx('buff', { ent: e, color: buff.color });
        if (e.isPlayer) this.notice(`${buff.name}: ${buff.text}`, 'good');
    }

    // ---------------------------------------------------------------- movement

    move(e, dt) {
        const map = this.map;
        const inWater = !e.flies && map.height(e.x, e.y) < map.waterLevel - 10 && e.z < map.waterLevel;
        let top = e.speed * e.perk.speed * e.mult('speed');
        if (inWater) top *= 0.6;
        if (e.kind === 'monster') { if (e.sneaking) top *= 0.5; else if (this.time - e.lastHurt > 2.5) top *= 1.16; if (e.feeding) top *= 0.45; }
        if (e.rooted || e.evolving > 0 || e.isDowned) top = 0;

        const r = e.rush;
        if (r) {
            r.t += dt;
            e.vx = r.vx; e.vy = r.vy;
            if (r.update) r.update(dt);
            if (r.t >= r.dur) { e.rush = null; if (r.end) r.end(); e.vx *= 0.35; e.vy *= 0.35; }
        } else {
            const f = Utils.damp(e.grounded ? 11 : 3.5, dt);
            e.vx += (e.mx * top - e.vx) * f;
            e.vy += (e.my * top - e.vy) * f;
        }
        const kf = Math.exp(-5 * dt);
        e.kx *= kf; e.ky *= kf;

        // Substeps stop fast dashes from tunnelling through rocks.
        const dx = (e.vx + e.kx) * dt, dy = (e.vy + e.ky) * dt;
        const n = Math.max(1, Math.ceil(Math.hypot(dx, dy) / 14));
        for (let i = 0; i < n; i++) {
            e.x += dx / n; e.y += dy / n;
            this.resolve(e);
        }

        // Vertical: jumping, jetpacks, leaps.
        const ground = Math.max(map.height(e.x, e.y), e.flies ? map.waterLevel : map.waterLevel - e.height * 0.45);
        if (e.kind === 'hunter' && e.jet && e.fuel > 0 && !e.isDowned) e.vz = Math.min(190, e.vz + 1500 * dt);
        e.vz -= GRAVITY * dt;
        e.z += e.vz * dt;
        if (e.z <= ground) {
            if (!e.grounded && e.vz < -190) this.fx('land', { ent: e, x: e.x, y: e.y, z: ground });
            e.z = ground; e.vz = 0; e.grounded = true;
        } else if (e.z > ground + 10 || e.vz > 0) {
            e.grounded = false;
        } else {
            e.z = ground;                         // stick to slopes when walking downhill
        }

        // Face the aim point in combat, otherwise the direction of travel.
        let want = null;
        if (e.aim && (e.isPlayer ? e.team === 'hunters' || this.time - e.lastAttack < 0.9 : this.time - e.lastAttack < 1.2)) want = Math.atan2(e.aim.y - e.y, e.aim.x - e.x);
        else if (Math.hypot(e.vx, e.vy) > 14) want = Math.atan2(e.vy, e.vx);
        if (want !== null && !e.isDowned && !(e.evolving > 0)) e.yaw += Utils.angleDiff(e.yaw, want) * Utils.damp(e.kind === 'monster' ? 9 : 14, dt);
    }

    resolve(e) {
        const m = 70 + e.radius;
        e.x = Utils.clamp(e.x, m, this.map.size - m);
        e.y = Utils.clamp(e.y, m, this.map.size - m);
        for (let i = 0; i < 3; i++) {
            const o = this.map.obstacleAt(e.x, e.y, e.radius * 0.85, e.z + 6);
            if (!o) break;
            const d = Utils.dist(o, e) || 0.01, push = o.r + e.radius * 0.85 - d + 0.1;
            e.x += ((e.x - o.x) / d) * push; e.y += ((e.y - o.y) / d) * push;
        }
        const R = this.relay, rd = Utils.dist(R, e);
        if (rd < R.radius + e.radius * 0.8 && rd > 0.01) {
            const push = R.radius + e.radius * 0.8 - rd;
            e.x += ((e.x - R.x) / rd) * push; e.y += ((e.y - R.y) / rd) * push;
        }
        const D = this.dome;
        if (D && D.inside.has(e.id)) {
            const d = Utils.dist(D, e), max = D.radius - e.radius;
            if (d > max) { e.x = D.x + ((e.x - D.x) / d) * max; e.y = D.y + ((e.y - D.y) / d) * max; }
        }
    }

    separate() {
        const list = this.entities.filter(e => e.isAlive && !e.rush && !e.asleep);
        list.sort((a, b) => a.x - b.x);          // sweep along x, so most pairs are never compared
        for (let i = 0; i < list.length; i++) {
            const a = list[i];
            for (let j = i + 1; j < list.length; j++) {
                const b = list[j], min = (a.radius + b.radius) * 0.85;
                const dx = b.x - a.x, dy = b.y - a.y;
                if (dx > 130) break;
                if (Math.abs(dx) > min || Math.abs(dy) > min || Math.abs(a.z - b.z) > 40) continue;
                const d = Math.hypot(dx, dy) || 0.01;
                if (d >= min) continue;
                const heavy = a.radius ** 2 / (a.radius ** 2 + b.radius ** 2), push = min - d;
                a.x -= (dx / d) * push * (1 - heavy); a.y -= (dy / d) * push * (1 - heavy);
                b.x += (dx / d) * push * heavy; b.y += (dy / d) * push * heavy;
            }
        }
    }

    /** Quick dodge (hunters) or traversal leap (monsters). */
    dash(e, dx, dy) {
        if (e.fuel < e.dashCost || e.rush || e.isDowned || !e.isAlive || e.evolving > 0 || e.rooted) return false;
        const l = Math.hypot(dx, dy);
        if (l < 0.1) { dx = Math.cos(e.yaw); dy = Math.sin(e.yaw); } else { dx /= l; dy /= l; }
        e.fuel -= e.dashCost;
        const monster = e.kind === 'monster', speed = monster ? 520 : 620, dur = monster ? 0.62 : 0.26;
        if (monster) this.setSneak(e, false);
        e.rush = { t: 0, dur, vx: dx * speed, vy: dy * speed };
        if (monster) { e.vz = 180; e.grounded = false; }
        e.play('dash', dur);
        this.fx('dash', { ent: e, dx, dy });
        return true;
    }

    jump(e) {
        if (!e.grounded || e.isDowned || e.rooted || e.evolving > 0) return;
        e.vz = 215; e.grounded = false;
        this.fx('jump', { ent: e });
    }

    // ---------------------------------------------------------------- monster actions

    setSneak(m, on) {
        if (m.sneaking === on || m.evolving > 0) return;
        m.sneaking = on;
        this.fx('sneak', { ent: m, on });
    }

    useSmell(m) {
        if (m.smellCooldown > 0 || m.evolving > 0 || !m.isAlive) return false;
        m.smell = 4; m.smellCooldown = 11;
        this.fx('smell', { ent: m });
        return true;
    }

    startEvolution(m) {
        if (!m.canEvolve || m.rush) return false;
        this.setSneak(m, false);
        m.evolving = EVOLVE_TIME;
        m.buffs = m.buffs.filter(b => !b.bad);
        m.play('evolve', EVOLVE_TIME);
        this.fx('cocoon', { ent: m });
        return true;
    }

    finishEvolution(m) {
        const g = m.growth;
        m.evolving = 0;
        m.stage++;
        m.food = 0;
        m.foodNeeded *= 1.4;
        m.toldEvolve = false;
        m.maxHealth = Math.round(m.maxHealth * g.health);
        m.health = Math.min(m.maxHealth, m.health + m.maxHealth * 0.6);
        m.maxPlate = Math.round(m.maxHealth * 0.5);
        m.plate = Math.max(m.plate, m.maxPlate * 0.5);
        m.armor *= g.armor; m.speed *= g.speed;
        m.perk.damage *= g.damage;
        m.size *= g.size; m.radius *= g.size; m.height *= g.size;
        for (const a of Object.values(m.abilities)) if (a.target === 'aim' && a.id !== 'arc_lance' && a.range < 100) a.range *= g.size;
        m.points += 3;
        m.play('roar', 1.6);
        this.stats.stage = m.stage;
        this.intel = { ...this.intel, x: m.x, y: m.y, time: this.time };   // the roar gives it away
        this.fx('evolved', { ent: m });
        this.notice(m.isPlayer ? `Stage ${m.stage} reached` : `The monster reached stage ${m.stage}`, m.isPlayer ? 'good' : 'warn');
        if (m.stage === 3) {
            this.relay.active = true;
            this.notice(m.isPlayer ? 'Destroy the power relay or wipe out the squad' : 'Defend the power relay', 'warn');
        }
        this.emit('evolve', { monster: m, stage: m.stage });
    }

    // ---------------------------------------------------------------- abilities

    /** The spot or ally an ability would hit; also used to draw the preview. */
    resolveTarget(e, a) {
        const aim = e.aim || { x: e.x + Math.cos(e.yaw) * 300, y: e.y + Math.sin(e.yaw) * 300, z: e.z };
        if (a.target === 'ground') {
            const d = Utils.dist(e, aim), k = Math.min(1, a.reach / (d || 1));
            const x = e.x + (aim.x - e.x) * k, y = e.y + (aim.y - e.y) * k;
            return { x, y, z: Math.max(this.map.height(x, y), this.map.waterLevel) };
        }
        if (a.target === 'ally') {
            const list = this.aliveHunters.filter(h => (h !== e || a.selfOk) && Utils.dist(h, e) < a.reach && (a.id !== 'heal_beam' || h.health < h.maxHealth - 1));
            list.sort((p, q) => p.health / p.maxHealth - q.health / q.maxHealth);
            return list.length ? { x: list[0].x, y: list[0].y, z: list[0].z, ent: list[0] } : null;
        }
        return { ...aim };
    }

    canAct(e) { return this.running && e.isAlive && !e.isDowned && !(e.evolving > 0) && !(e.rush && !e.rush.free); }

    useAbility(e, key) {
        const a = e.abilities[key];
        if (!a || !a.ready || !this.canAct(e)) return false;
        const target = this.resolveTarget(e, a);
        if (!target) { if (e.isPlayer) this.notice('No ally in reach needs that', 'info'); return false; }
        if (a.id === 'revive' && !this.downedNear(e, a.reach)) { if (e.isPlayer) this.notice('Nobody in reach is down', 'info'); return false; }
        const refusal = a.check && a.check(this, e, target, a);
        if (refusal) { if (e.isPlayer) this.notice(refusal, 'info'); return false; }
        a.current = a.fullCooldown * e.perk.cooldown;
        e.lastAttack = this.time;
        if (e.kind === 'monster') { this.setSneak(e, false); if (key !== 'primary') this.reveal(e); }
        if (e.invisible && a.damage > 0) e.buffs = e.buffs.filter(b => !b.invisible);
        if (e.isPlayer && key !== 'primary') this.stats.abilities++;
        if (key !== 'primary' || e.kind === 'monster') e.play(key === 'primary' ? 'attack' : 'cast', key === 'primary' ? Math.min(0.5, a.cooldown * 0.8) : 0.55);
        a.cast(this, e, target, a);
        this.fx('ability', { ent: e, id: a.id, key });
        return true;
    }

    reveal(m) { if (!m.decoyLife) Object.assign(this.intel, { x: m.x, y: m.y, time: this.time }); }

    muzzle(e) {
        const h = e.kind === 'hunter' ? 0.72 : 0.62, f = e.radius * (e.kind === 'hunter' ? 1.3 : 1.0);
        return { x: e.x + Math.cos(e.yaw) * f, y: e.y + Math.sin(e.yaw) * f, z: e.z + e.height * h };
    }

    shoot(owner, target, o) {
        const m = this.muzzle(owner);
        let dx = target.x - m.x, dy = target.y - m.y, dz = target.z - m.z;
        const l = Math.hypot(dx, dy, dz) || 1;
        dx /= l; dy /= l; dz /= l;
        const s = (o.spread || 0) + (owner.aimError || 0);
        if (s) { dx += this.rng.range(-s, s); dy += this.rng.range(-s, s); dz += this.rng.range(-s, s) * 0.6; }
        this.projectiles.push({
            ...o, owner, team: owner.team, x: m.x, y: m.y, z: m.z, sx: m.x, sy: m.y, sz: m.z, r: o.r || 5,
            vx: dx * o.speed, vy: dy * o.speed, vz: dz * o.speed, g: 0, life: (o.range || 1200) / o.speed
        });
        if (!o.silent) this.fx('shoot', { ent: owner, kind: o.kind, color: o.color, ...m });
    }

    lob(owner, t, o) {
        const m = this.muzzle(owner), d = Utils.distance(m.x, m.y, t.x, t.y), g = 700;
        const T = Utils.clamp(d / 620, 0.5, 1.5);
        this.projectiles.push({
            ...o, owner, team: owner.team, ...m, sx: m.x, sy: m.y, sz: m.z, r: o.r || 6, g, life: 4,
            vx: (t.x - m.x) / T, vy: (t.y - m.y) / T, vz: (t.z - m.z) / T + 0.5 * g * T
        });
        this.fx('shoot', { ent: owner, kind: o.kind, color: o.color, ...m });
    }

    melee(user, a, arc) {
        const face = user.aim ? Math.atan2(user.aim.y - user.y, user.aim.x - user.x) : user.yaw;
        user.yaw += Utils.angleDiff(user.yaw, face) * 0.7;
        this.fx('melee', { ent: user, yaw: face, range: a.reach + user.radius * 0.4, color: user.color });
        // A small lunge keeps claws in contact with a moving target.
        const near = this.enemiesOf(user).filter(e => this.inArc(user, e, a.reach + 70, face, 0.7)).sort((p, q) => Utils.dist(p, user) - Utils.dist(q, user))[0];
        if (near && !user.rooted) { user.kx += Math.cos(face) * 190; user.ky += Math.sin(face) * 190; }
        for (const e of this.enemiesOf(user)) {
            if (!this.inArc(user, e, a.reach, face, arc)) continue;
            this.dealDamage(e, a.power, user, { melee: true });
            this.knock(e, user, e.kind === 'wildlife' ? 60 : 130);
        }
        if (this.relay.active && Utils.dist(user, this.relay) < a.reach + this.relay.radius + 25) this.hitRelay(a.power * user.perk.damage * 0.55);
    }

    inArc(u, e, range, face, arc) {
        return Utils.dist(u, e) < range + e.radius && Math.abs(e.z - u.z) < u.height + 20 &&
            Math.abs(Utils.angleDiff(face, Math.atan2(e.y - u.y, e.x - u.x))) < arc;
    }

    blast(x, y, z, radius, damage, owner, o = {}) {
        this.fx('blast', { x, y, z, radius, color: o.color, kind: o.kind });
        for (const e of this.enemiesOf(owner)) {
            const d = Math.max(0, Math.hypot(e.x - x, e.y - y, (e.z + e.height / 2 - z) * 0.7) - e.radius);
            if (d > radius) continue;
            const k = 1 - 0.55 * (d / radius);
            if (damage) this.dealDamage(e, damage * k, owner, { blast: true });
            this.knock(e, { x, y }, (o.knock || 260) * k);
        }
        if (owner.team === 'monster' && this.relay.active && Utils.distance(x, y, this.relay.x, this.relay.y) < radius + this.relay.radius) this.hitRelay(damage * 0.8);
    }

    knock(e, from, force) {
        const d = Math.hypot(e.x - from.x, e.y - from.y) || 1, k = e.kind === 'monster' ? 0.12 : e.radius > 25 ? 0.4 : 1;
        e.kx += ((e.x - from.x) / d) * force * k; e.ky += ((e.y - from.y) / d) * force * k;
        if (force > 200 && k === 1 && e.grounded) { e.vz = Math.max(e.vz, force * 0.35); e.grounded = false; }
    }

    placeTrap(u, t, a) {
        this.traps.push({ id: nextEntityId++, x: t.x, y: t.y, z: t.z, owner: u, radius: a.radius, damage: a.power, hold: a.time, life: 40, arm: 0.6 });
        this.fx('trap', t);
    }

    updateTraps(dt) {
        for (const t of this.traps) {
            t.life -= dt; t.arm -= dt;
            const m = this.monster;
            if (t.arm <= 0 && m.isAlive && m.grounded && Utils.dist(t, m) < t.radius + m.radius * 0.5) {
                t.life = 0;
                m.addBuff({ id: 'trapped', name: 'Trapped', duration: t.hold, root: true, bad: true, color: 0xffd060 });
                this.dealDamage(m, t.damage, t.owner, {});
                this.fx('trapSnap', t);
                this.reveal(m);
                if (m.isPlayer) this.notice('Caught in a trap', 'warn');
            }
        }
        this.traps = this.traps.filter(t => t.life > 0);
    }

    deployDome(u, a) {
        const m = this.monster, caught = Utils.dist(u, m) < a.radius;
        this.dome = { x: u.x, y: u.y, z: this.map.height(u.x, u.y), radius: a.radius, left: a.time, total: a.time,
            inside: new Set(this.entities.filter(e => e.team !== 'wildlife' && Utils.dist(e, u) < a.radius).map(e => e.id)) };
        this.fx('dome', this.dome);
        this.notice(caught ? (m.isPlayer ? 'You are trapped in the dome' : 'Monster trapped in the dome') : 'Lockdown Dome deployed', caught && !m.isPlayer ? 'good' : 'warn');
    }

    heal(e, amount, source, quiet) {
        if (!e.isAlive || e.isDowned) return;
        const before = e.health;
        e.health = Math.min(e.maxHealth, e.health + amount);
        const got = e.health - before;
        if (source && source.isPlayer) this.stats.healing += got;
        if (!quiet && got > 0.5) this.fx('heal', { ent: e, amount: got });
    }

    healBurst(u, a) {
        this.fx('healBurst', { ent: u, radius: a.reach });
        for (const h of this.aliveHunters) if (Utils.dist(h, u) < a.reach) this.heal(h, a.power, u);
    }

    downedNear(u, range) {
        return this.hunters.filter(h => h.isDowned && h.isAlive && Utils.dist(h, u) < range).sort((p, q) => Utils.dist(p, u) - Utils.dist(q, u))[0];
    }
    rapidRevive(u, a) {
        const d = this.downedNear(u, a.reach);
        if (d) { this.fx('beam', { from: u, to: d, color: 0x55ff9a }); this.reviveHunter(d, u); }
    }

    cloakAllies(u, a) {
        for (const h of this.aliveHunters) if (Utils.dist(h, u) < a.reach) { h.addBuff({ id: 'cloak', name: 'Cloaked', duration: a.time, invisible: true, color: 0x9fb4ff }); this.fx('buff', { ent: h, color: 0x9fb4ff }); }
    }

    zone(z) { this.zones.push({ id: nextEntityId++, t: 0, tick: 0, ...z }); this.fx('zone', this.zones[this.zones.length - 1]); }

    orbitalStrike(u, t, a) {
        this.notice(u.team === this.player.team ? 'Skyhammer inbound' : 'Skyhammer incoming: move!', 'warn');
        const dmg = a.power;
        this.zone({ kind: 'orbital', x: t.x, y: t.y, z: t.z, radius: a.radius, dur: 2.5, owner: u, end: z => { this.fx('orbitalHit', z); this.blast(z.x, z.y, z.z, z.radius, dmg, u, { color: 0xffb060, knock: 420 }); } });
    }

    lightningStorm(u, t, a) {
        const strikes = 6, dmg = a.power / 3;
        this.zone({ kind: 'storm', x: t.x, y: t.y, z: t.z, radius: a.radius, dur: a.time, owner: u, every: a.time / strikes, run: z => {
            const prey = this.aliveHunters.filter(h => Utils.dist(h, z) < z.radius), p = prey.length && this.rng.chance(0.65) ? this.rng.pick(prey) : null;
            const ang = this.rng.range(0, 6.28), d = Math.sqrt(this.rng.next()) * z.radius;
            const x = p ? p.x + this.rng.range(-35, 35) : z.x + Math.cos(ang) * d, y = p ? p.y + this.rng.range(-35, 35) : z.y + Math.sin(ang) * d;
            const gz = this.map.height(x, y);
            this.fx('strike', { x, y, z: gz });
            this.blast(x, y, gz, 85, dmg, u, { color: 0x7fe8ff, knock: 120, kind: 'spark' });
        } });
    }

    decoy(u, a) {
        const d = new Monster(u.x, u.y, u.typeId);
        Object.assign(d, { decoyLife: a.time + 2, yaw: u.yaw, size: u.size, radius: u.radius, height: u.height, speed: u.speed, stage: u.stage, plate: 0, health: 60, maxHealth: 60 });
        this.add(d);
        u.addBuff({ id: 'invisible', name: 'Vanished', duration: a.time, invisible: true, speed: 1.2, color: 0xc95cff });
        this.fx('vanish', { x: u.x, y: u.y, z: u.z, color: u.color });
    }

    // ---- Cindermaw: lights fires, then sets them off

    ignite(e, owner, time = 1.4) { e.addBuff({ id: 'burning', name: 'Burning', duration: time, burn: 7, source: owner, bad: true, color: 0xff7a2a }); }

    burnPatch(u, x, y, radius, dur) {
        this.zone({ kind: 'lava', x, y, z: this.map.height(x, y), radius, dur, owner: u, every: 0.4, run: z => {
            for (const e of this.enemiesOf(u)) if (Utils.dist(e, z) < z.radius && e.z < z.z + 25) this.ignite(e, u);
        } });
    }

    fuseBrand(u, t, a) {
        const dmg = a.power, dur = a.duration;
        this.lob(u, t, { kind: 'lava', damage: dmg * 0.3, blast: a.radius, r: 14, color: 0xff5a1a, onLand: p => {
            for (const h of this.aliveHunters) if (Utils.dist(h, p) < a.radius + h.radius) this.lightFuse(u, h, dmg, dur);
            this.burnPatch(u, p.x, p.y, 70, 4);
        } });
    }

    lightFuse(u, h, dmg, dur) {
        if (h.hasBuff('fuse')) return;
        h.addBuff({ id: 'fuse', name: 'Fuse lit', duration: dur, bad: true, color: 0xff5a1a });
        if (h.isPlayer) this.notice('A fuse is burning on you. Get away from the squad!', 'warn');
        this.zone({ kind: 'fuse', x: h.x, y: h.y, z: h.z, radius: 150, dur, follow: h, owner: u, end: z => {
            if (!h.isAlive) return;
            this.blast(z.x, z.y, z.z + 20, z.radius, dmg, u, { color: 0xff7a20 });
            this.burnPatch(u, z.x, z.y, 80, 4);
        } });
    }

    /** Everything Backdraft would set off: burning ground and burning hunters. */
    flames(u) { return [...this.zones.filter(z => z.kind === 'lava' && z.owner === u && z.t < z.dur), ...this.aliveHunters.filter(h => h.hasBuff('burning'))]; }

    backdraft(u, a) {
        const fires = this.flames(u), reach = 125, dmg = a.power;
        const hurt = this.enemiesOf(u).map(e => [e, fires.filter(f => Utils.dist(f, e) < reach + e.radius).length]);
        for (const f of fires) { this.fx('blast', { x: f.x, y: f.y, z: f.z + 15, radius: 110, color: 0xff7a20 }); if (f.kind === 'lava') f.t = f.dur; }
        // Overlapping fires add up, but only so far.
        for (const [e, n] of hurt) if (n) { this.dealDamage(e, dmg * (0.6 + 0.4 * Math.min(3, n)), u, { blast: true }); this.knock(e, u, 280); }
    }

    emberTrail(u, a) {
        u.addBuff({ id: 'ember', name: 'Ember Trail', duration: a.time, speed: 1.35, color: 0xff7a2a });
        let last = null;
        this.zone({ kind: 'trail', x: u.x, y: u.y, z: u.z, radius: 0, dur: a.time, follow: u, owner: u, every: 0.12, run: () => {
            if (last && Utils.dist(last, u) < 75) return;
            last = { x: u.x, y: u.y };
            this.burnPatch(u, u.x, u.y, 62 * u.size, 4.5);
        } });
    }

    // ---- Stormveil: fences hunters in

    plantPylon(u, t, a) {
        const mine = this.pylons.filter(p => p.owner === u);
        if (mine.length >= 3) mine[0].life = 0;
        this.pylons.push({ id: nextEntityId++, x: t.x, y: t.y, z: this.map.height(t.x, t.y), height: 95, owner: u, damage: a.power, life: a.time, health: 30 });
        this.fx('strike', { x: t.x, y: t.y, z: t.z });
    }

    /** Pairs of points joined by a live arc: each pylon to the next, and the newest to its owner. */
    arcs() {
        const out = [];
        this.pylons.forEach((p, i) => {
            const next = this.pylons[i + 1] || p.owner, limit = next === p.owner ? 560 : 950;
            if (next.isAlive !== false && !(next.evolving > 0) && Utils.dist(p, next) < limit) out.push([p, next, p]);
        });
        if (this.pylons.length === 3 && Utils.dist(this.pylons[0], this.pylons[2]) < 950) out.push([this.pylons[2], this.pylons[0], this.pylons[2]]);
        return out;
    }

    updatePylons(dt) {
        if (!this.pylons.length) return;
        for (const p of this.pylons) { p.life -= dt; if (!p.owner.isAlive) p.life = 0; }
        this.pylons = this.pylons.filter(p => p.life > 0);
        const show = (this.arcTimer = (this.arcTimer || 0) - dt) <= 0;
        if (show) this.arcTimer = 0.22;
        for (const [a, b, p] of this.arcs()) {
            if (show) this.fx('arc', { from: a, to: b, color: 0x6fe4ff, dur: 0.28 });
            const lx = b.x - a.x, ly = b.y - a.y, ll = lx * lx + ly * ly || 1;
            for (const h of this.aliveHunters) {
                if (this.time - (h.arcHit || -9) < 0.7) continue;
                const k = Utils.clamp(((h.x - a.x) * lx + (h.y - a.y) * ly) / ll, 0, 1);
                if (Utils.distance(h.x, h.y, a.x + lx * k, a.y + ly * k) > h.radius + 14 || h.z > Utils.lerp(a.z, b.z, k) + 95) continue;
                h.arcHit = this.time;
                h.addBuff({ id: 'shocked', name: 'Shocked', duration: 1.2, speed: 0.6, bad: true, color: 0x6fe4ff });
                this.dealDamage(h, p.damage, p.owner, {});
            }
        }
    }

    updraft(u, a) {
        this.fx('updraft', { x: u.x, y: u.y, z: u.z, radius: a.reach });
        for (const h of this.aliveHunters) {
            if (Utils.dist(h, u) > a.reach) continue;
            this.dealDamage(h, a.power, u, {});
            if (h.isDowned) continue;
            h.rush = null; h.vz = 400; h.grounded = false;
            h.addBuff({ id: 'aloft', name: 'Aloft', duration: 1.25, root: true, resist: 1.35, bad: true, color: 0x9fe8ff });
        }
    }

    closingEye(u, t, a) {
        const R = a.radius, dmg = a.power, hit = {};
        this.zone({ kind: 'eye', x: t.x, y: t.y, z: t.z, radius: R, dur: a.time, owner: u, shrinks: true, every: 0, run: z => {
            z.radius = Utils.lerp(R, 95, z.t / z.dur);
            for (const h of this.aliveHunters) {
                const d = Utils.dist(h, z);
                if (Math.abs(d - z.radius) > 34 || h.z > z.z + 110 || this.time - (hit[h.id] || -9) < 0.6) continue;
                hit[h.id] = this.time;
                this.dealDamage(h, dmg * 0.3, u, {});
                h.kx += ((z.x - h.x) / (d || 1)) * 170; h.ky += ((z.y - h.y) / (d || 1)) * 170;
            }
        }, end: z => { this.fx('strike', z); this.blast(z.x, z.y, z.z, 125, dmg, u, { color: 0x7fe8ff, kind: 'spark', knock: 320 }); } });
    }

    // ---- Duskreaver: rewinds, binds and hides

    echoStep(u, a) {
        const health = u.health, dmg = a.power;
        u.addBuff({ id: 'echo', name: 'Echo', duration: a.duration, speed: 1.22, color: 0xc95cff });
        this.zone({ kind: 'echo', x: u.x, y: u.y, z: u.z, radius: 60, dur: a.duration, owner: u, end: z => {
            if (!u.isAlive || u.evolving > 0) return;
            const from = { x: u.x, y: u.y, z: u.z, height: u.height }, lx = z.x - u.x, ly = z.y - u.y, ll = lx * lx + ly * ly || 1;
            for (const e of this.enemiesOf(u)) {
                const k = Utils.clamp(((e.x - u.x) * lx + (e.y - u.y) * ly) / ll, 0, 1);
                if (Utils.distance(e.x, e.y, u.x + lx * k, u.y + ly * k) < u.radius + e.radius + 25) this.dealDamage(e, dmg, u, {});
            }
            if (u.health < health) this.heal(u, (health - u.health) * 0.6);
            u.rush = null; u.x = z.x; u.y = z.y; u.vx = u.vy = u.kx = u.ky = 0;
            this.resolve(u);
            u.z = this.map.height(u.x, u.y);
            this.fx('echoBack', { ent: u, from });
        } });
    }

    stitchPair(u, t, a) {
        const face = Math.atan2(t.y - u.y, t.x - u.x), near = (p, q) => Utils.dist(p, u) - Utils.dist(q, u);
        const first = this.aliveHunters.filter(h => !h.stitch && !h.invisible && this.inArc(u, h, a.reach, face, 0.45)).sort(near)[0];
        if (!first) return null;
        const second = this.aliveHunters.filter(h => h !== first && !h.stitch && Utils.dist(h, first) < 650).sort((p, q) => Utils.dist(p, first) - Utils.dist(q, first))[0];
        return second ? [first, second] : null;
    }

    shadowStitch(u, t, a) {
        const [p, q] = this.stitchPair(u, t, a), dmg = a.power, slack = 230;
        p.stitch = q; q.stitch = p;
        for (const h of [p, q]) { this.dealDamage(h, dmg, u, { shared: true }); if (h.isPlayer) this.notice('Stitched to a teammate. Stay close!', 'warn'); }
        const loose = z => { if (p.stitch === q) p.stitch = null; if (q.stitch === p) q.stitch = null; z.t = z.dur; };
        let show = 0, pain = 0;
        this.zone({ kind: 'stitch', x: p.x, y: p.y, z: p.z, radius: 0, dur: a.time, owner: u, every: 0, end: loose, run: (z, dt) => {
            if ([p, q].some(h => !h.isAlive || h.isDowned)) return loose(z);
            const d = Utils.dist(p, q), taut = d > slack;
            if ((show -= dt) <= 0) { show = 0.2; this.fx('arc', { from: p, to: q, color: taut ? 0xff50c0 : 0xa050ff, dur: 0.26 }); }
            if (!taut) return;
            const f = Math.min(5, (d - slack) * 0.05) * dt * 60;
            p.kx += ((q.x - p.x) / d) * f; p.ky += ((q.y - p.y) / d) * f; q.kx += ((p.x - q.x) / d) * f; q.ky += ((p.y - q.y) / d) * f;
            if ((pain -= dt) <= 0) { pain = 0.5; for (const h of [p, q]) this.dealDamage(h, dmg * 0.5, u, { shared: true }); }
        } });
    }

    gloom(u, a) {
        this.zone({ kind: 'gloom', x: u.x, y: u.y, z: u.z, radius: a.reach, dur: a.time, owner: u, every: 0.1, run: z => {
            if (Utils.dist(u, z) < z.radius) {
                u.addBuff({ id: 'gloom', name: 'In the gloom', duration: 0.3, speed: 1.12, color: 0x7a3fb0 });
                if (this.time - u.lastAttack > 0.8) u.addBuff({ id: 'lurk', duration: 0.25, invisible: true });
            }
            for (const h of this.aliveHunters) if (Utils.dist(h, z) < z.radius) h.addBuff({ id: 'gloomed', name: 'Lost in gloom', duration: 0.4, speed: 0.78, bad: true });
        } });
    }

    // ---- Cragback: spends armour, stores damage

    shedPlates(u, a) {
        const spent = Math.min(u.plate, u.maxPlate * 0.25), k = 0.5 + 0.5 * (spent / (u.maxPlate * 0.25)), n = 7, dmg = a.power * k;
        u.plate -= spent;
        this.fx('plateBreak', { ent: u });
        for (let i = 0; i < n; i++) {
            const an = u.yaw + (i / n) * 6.283, d = u.radius + a.reach * (0.65 + 0.35 * (i % 2)), x = u.x + Math.cos(an) * d, y = u.y + Math.sin(an) * d;
            this.lob(u, { x, y, z: this.map.height(x, y) }, { kind: 'boulder', damage: dmg, blast: 85, r: 16, color: 0x9a8870, silent: i > 0, onLand: p => this.raiseStone(p.x, p.y, 27, 62, 7) });
        }
    }

    raiseStone(x, y, r, h, time) {
        if (this.map.obstacleAt(x, y, r * 0.5) || Utils.distance(x, y, this.relay.x, this.relay.y) < 110) return;
        this.map.temporary.push({ id: nextEntityId++, type: 'rock', x, y, z: this.map.height(x, y) - 8, r, h, rot: x + y, until: this.time + time, born: this.time });
    }

    faultLine(u, t, a) {
        const face = Math.atan2(t.y - u.y, t.x - u.x), hit = new Set(), dmg = a.power, x0 = u.x, y0 = u.y, step = 58, n = Math.floor((a.reach - u.radius) / step);
        let i = 0;
        this.zone({ kind: 'fault', x: x0, y: y0, z: u.z, radius: 0, dur: n * 0.06 + 0.05, owner: u, every: 0.06, run: () => {
            if (i >= n) return;
            const d = u.radius + 45 + i++ * step, x = x0 + Math.cos(face) * d, y = y0 + Math.sin(face) * d, z = this.map.height(x, y);
            this.fx('erupt', { x, y, z });
            for (const e of this.enemiesOf(u)) {
                if (hit.has(e.id) || Utils.distance(e.x, e.y, x, y) > 66 + e.radius || e.z > z + 60) continue;
                hit.add(e.id);
                this.dealDamage(e, dmg, u, {});
                if (e.isAlive && !e.isDowned) { e.vz = 270; e.grounded = false; }
            }
            if (this.relay.active && Utils.distance(x, y, this.relay.x, this.relay.y) < this.relay.radius + 60 && !hit.has('relay')) { hit.add('relay'); this.hitRelay(dmg); }
            this.raiseStone(x, y, 19, 58, 1.8);
        } });
    }

    bedrock(u, a) {
        const bank = { taken: 0 }, dmg = a.power;
        u.addBuff({ id: 'bedrock', name: 'Bedrock', duration: a.duration, root: true, resist: 0.25, bank, color: 0xffa02e });
        this.zone({ kind: 'bedrock', x: u.x, y: u.y, z: u.z, radius: a.reach, dur: a.duration, follow: u, owner: u, end: z => {
            if (u.isAlive) this.blast(z.x, z.y, z.z + 20, z.radius, dmg + Math.min(26, bank.taken * 0.35), u, { color: 0xffa040, knock: 460, kind: 'slam' });
        } });
    }

    leap(u, t, a, landed) {
        const d = Utils.dist(u, t), dur = Utils.clamp(d / 700, 0.45, 0.95), dmg = a.power;
        u.vz = (t.z - u.z) / dur + 0.5 * GRAVITY * dur; u.grounded = false;
        u.play('leap', dur);
        u.rush = { t: 0, dur: dur * 1.3, vx: (t.x - u.x) / dur, vy: (t.y - u.y) / dur, update() { if (u.grounded || this.t >= dur) { this.t = this.dur; } },
            end: () => { u.vz = Math.min(u.vz, -400); this.fx('slam', { ent: u, x: u.x, y: u.y, z: u.z, radius: a.radius }); this.blast(u.x, u.y, u.z, a.radius, dmg, u, { color: 0xd8a070, knock: 420, kind: 'slam' }); if (landed) landed(); } };
    }

    roll(u, t, o) {
        const face = Math.atan2(t.y - u.y, t.x - u.x), hit = new Set();
        u.yaw = face;
        const dur = Math.min(o.dist / o.speed, 1.5);
        u.play('roll', dur);
        u.rush = { t: 0, dur, kind: 'roll', vx: Math.cos(face) * o.speed, vy: Math.sin(face) * o.speed, update: () => {
            // Can be steered a little.
            if (Math.hypot(u.mx, u.my) > 0.2) {
                const a = Math.atan2(u.rush.vy, u.rush.vx), b = a + Utils.clamp(Utils.angleDiff(a, Math.atan2(u.my, u.mx)), -0.05, 0.05);
                u.rush.vx = Math.cos(b) * o.speed; u.rush.vy = Math.sin(b) * o.speed; u.yaw = b;
            }
            for (const e of this.enemiesOf(u)) {
                if (hit.has(e.id) || Utils.dist(e, u) > u.radius + e.radius + 18 || Math.abs(e.z - u.z) > u.height * 0.6) continue;
                hit.add(e.id);
                this.dealDamage(e, o.damage, u, { melee: true });
                this.knock(e, u, o.knock);
            }
        } };
        this.fx('rush', { ent: u, dur });
    }

    updateZones(dt) {
        for (const z of this.zones) {
            z.t += dt;
            if (z.follow) { z.x = z.follow.x; z.y = z.follow.y; z.z = z.follow.z; if (!z.follow.isAlive) z.t = z.dur; }
            if (z.run) {
                if (!z.every) z.run(z, dt);
                else if ((z.tick -= dt) <= 0) { z.tick += z.every; z.run(z, dt); }
            }
            if (z.t >= z.dur && z.end) z.end(z);
        }
        this.zones = this.zones.filter(z => z.t < z.dur);
    }

    updateProjectiles(dt) {
        for (const p of this.projectiles) {
            const n = Math.max(1, Math.ceil(Math.hypot(p.vx, p.vy, p.vz) * dt / 16)), s = dt / n;
            for (let i = 0; i < n && !p.dead; i++) {
                p.vz -= p.g * s;
                p.x += p.vx * s; p.y += p.vy * s; p.z += p.vz * s;
                p.life -= s;
                this.collide(p);
                if (p.life <= 0) { p.dead = true; if (p.blast) this.impact(p, null); }
            }
        }
        this.projectiles = this.projectiles.filter(p => !p.dead);
    }

    collide(p) {
        for (const e of this.entities) {
            if (!e.isAlive || e.isDowned || e.team === p.team) continue;
            const rr = e.radius + p.r;
            if (Math.abs(e.x - p.x) > rr || Math.abs(e.y - p.y) > rr) continue;
            if ((e.x - p.x) ** 2 + (e.y - p.y) ** 2 > rr * rr || p.z < e.z - 8 || p.z > e.z + e.height + p.r) continue;
            p.dead = true;
            return this.impact(p, e);
        }
        if (p.team === 'hunters') for (const y of this.pylons) {
            if (Math.hypot(y.x - p.x, y.y - p.y) > 24 + p.r || p.z > y.z + y.height || p.z < y.z) continue;
            y.health -= p.damage; p.dead = true;
            this.fx('impact', { x: p.x, y: p.y, z: p.z, kind: 'bullet', color: p.color });
            if (y.health <= 0) { y.life = 0; this.fx('blast', { x: y.x, y: y.y, z: y.z + 40, radius: 70, color: 0x5fe8ff, kind: 'spark' }); }
            return;
        }
        const ground = Math.max(this.map.height(p.x, p.y), this.map.waterLevel);
        const R = this.relay, onRelay = R.active && p.team === 'monster' && Math.hypot(p.x - R.x, p.y - R.y) < R.radius && p.z < R.z + 200;
        if (onRelay) this.hitRelay(p.damage * p.owner.perk.damage * 0.55);
        if (onRelay || p.z < ground || this.map.obstacleAt(p.x, p.y, p.r * 0.5, p.z)) {
            p.dead = true;
            p.wet = p.z < ground && ground === this.map.waterLevel;
            p.z = Math.max(p.z, ground);
            this.impact(p, null);
        }
    }

    impact(p, e) {
        if (e) {
            this.dealDamage(e, p.blast ? p.damage * 0.4 : p.damage, p.owner, { at: p });
            if (p.onHit && e.isAlive) p.onHit(e);
        }
        this.fx('impact', { x: p.x, y: p.y, z: p.z, kind: p.kind, color: p.color, ent: e, wet: p.wet });
        if (p.blast) this.blast(p.x, p.y, p.z, p.blast, e ? p.damage * 0.6 : p.damage, p.owner, { color: p.color, kind: p.kind });
        if (p.onLand) p.onLand(p);
    }

    // ---------------------------------------------------------------- damage and death

    dealDamage(e, amount, source, o = {}) {
        if (!e.isAlive || e.isDowned || !this.running) return 0;
        if (source && !o.shared) amount *= source.perk.damage * source.mult('damage');
        const bank = e.buffs.find(b => b.bank);
        if (bank) bank.bank.taken += amount * 0.75;
        amount *= e.mult('resist');
        if (!o.shared && source && source.team !== 'wildlife' && e.team !== 'wildlife') amount *= DAMAGE_SCALE;
        let blocked = 0;
        const shield = e.buffs.find(b => b.shield > 0);
        if (shield) { const s = Math.min(shield.shield, amount); shield.shield -= s; amount -= s; blocked += s; if (shield.shield <= 0) shield.left = 0; }
        amount *= 1 - e.armor / 100;
        if (e.plate > 0) { const s = Math.min(e.plate, amount); e.plate -= s; amount -= s; blocked += s; if (e.plate <= 0) this.fx('plateBreak', { ent: e }); }
        e.health -= amount;
        e.lastHurt = this.time;
        e.lastHitBy = source || e.lastHitBy;
        const total = amount + blocked;
        if (source && source.isPlayer) this.stats.damageDealt += total;
        if (e.isPlayer) this.stats.damageTaken += total;
        if (e.kind === 'monster' && source) this.reveal(e);
        if (e.kind === 'wildlife') { e.threat = source; e.alarm = 6; }
        if (source && o.melee && source.hasBuff('gloom')) this.heal(source, total * 0.5);
        this.emit('damage', { target: e, amount: total, source, blocked: amount <= 0, dot: !!o.dot, at: o.at });
        const other = e.stitch;
        if (e.health <= 0) this.die(e, source);
        if (other && !o.shared && source && source.team === 'monster') this.dealDamage(other, total * 0.5, source, { shared: true });
        return total;
    }

    die(e, source) {
        e.health = 0;
        e.rush = null;
        if (e.kind === 'hunter') {
            e.isDowned = true; e.bleed = BLEED_OUT; e.reviveProgress = 0; e.jet = false; e.buffs = [];
            if (source && source.isPlayer) this.stats.kills++;
            if (e.isPlayer) this.stats.downs++;
            this.fx('down', { ent: e });
            this.notice(e.isPlayer ? 'You are down. Hold on for a revive.' : `${e.name} is down`, e.team === this.player.team ? 'warn' : 'good');
            return;
        }
        e.isAlive = false;
        e.deathTime = this.time;
        this.fx('death', { ent: e });
        if (e.kind === 'wildlife') {
            // The monster has to eat an elite for its buff; hunters claim it on the kill.
            if (e.elite && source && source.kind === 'hunter') this.grantElite(source, e);
        } else if (e.decoyLife !== undefined) {
            e.remove = true;
            this.fx('vanish', { x: e.x, y: e.y, z: e.z, color: e.color });
        }
    }

    reviveHunter(h, helper) {
        h.isDowned = false; h.helper = null;
        h.health = h.maxHealth * 0.5;
        h.lastHurt = this.time;
        h.play('revive', 0.8);
        if (helper && helper.isPlayer) this.stats.revives++;
        this.fx('revived', { ent: h });
        this.notice(h.isPlayer ? 'Back on your feet' : `${h.name} is back up`, h.team === this.player.team ? 'good' : 'info');
    }

    killHunter(h) {
        h.isAlive = false; h.isDowned = false;
        this.fx('death', { ent: h });
        if (!this.dropship.queue.length) this.dropship.timer = DROPSHIP_DELAY;
        this.dropship.queue.push(h);
        this.notice(`${h.isPlayer ? 'You' : h.name} will return with the dropship`, 'info');
    }

    updateDropship(dt) {
        const d = this.dropship;
        if (!d.queue.length || (d.timer -= dt) > 0) return;
        // Drop near the squad so nobody runs across the map alone.
        const mate = this.aliveHunters[0], spot = mate && Utils.dist(mate, this.monster) > 700 ? mate : this.map.hunterSpawn;
        for (const h of d.queue) {
            h.isAlive = true; h.isDowned = false; h.stitch = null; h.buffs = []; h.rush = null;
            h.health = h.maxHealth * 0.85; h.fuel = h.maxFuel;
            h.x = spot.x + this.rng.range(-70, 70); h.y = spot.y + this.rng.range(-70, 70);
            this.resolve(h);
            h.z = this.map.height(h.x, h.y) + 420; h.vz = -60; h.grounded = false;
            this.fx('drop', { ent: h });
        }
        this.notice('Dropship has arrived', this.player.team === 'hunters' ? 'good' : 'warn');
        d.queue = [];
    }

    hitRelay(amount) {
        const R = this.relay;
        if (!R.active || amount <= 0) return;
        R.health = Math.max(0, R.health - amount);
        this.fx('relayHit', { ...R });
        if (!R.warned || this.time - R.warned > 12) { R.warned = this.time; if (this.player.team === 'hunters') this.notice('The power relay is under attack', 'warn'); }
    }

    updateRelay() { /* damage arrives through hitRelay */ }

    // ---------------------------------------------------------------- what the hunters know

    /** Can this hunter currently see the monster? */
    sees(h, m) {
        if (!m.isAlive || m.invisible) return false;
        const d = Utils.dist(h, m), range = m.sneaking ? 360 : m.evolving > 0 ? 700 : 1050 * (1 - 0.3 * this.map.forest(m.x, m.y));
        return d < range && !this.map.blocksSight(h, m, h.z + 34, m.z + m.height * 0.7);
    }

    updateIntel(dt) {
        const I = this.intel;
        if ((this.sense -= dt) <= 0) {
            this.sense = 0.2;
            const target = this.entities.find(e => e.kind === 'monster' && e.decoyLife !== undefined && e.isAlive) || this.monster;
            const was = I.visible;
            I.visible = this.aliveHunters.some(h => this.sees(h, target));
            I.target = target;
            if (I.visible) {
                if (!was && this.time - I.time > 12) { this.notice(this.player.team === 'hunters' ? 'Monster spotted' : 'You have been spotted', 'warn'); this.fx('spotted', { ent: target }); }
                I.x = target.x; I.y = target.y; I.time = this.time;
            }
        }
        // Periodic orbital scans stop a hiding monster from stalling the match.
        if (this.time - I.time > 25 && (I.scan -= dt) <= 0) {
            I.scan = 35;
            I.x = this.monster.x + this.rng.range(-260, 260); I.y = this.monster.y + this.rng.range(-260, 260);
            I.time = this.time - 1;
            this.fx('scan', { x: I.x, y: I.y });
            this.notice(this.player.team === 'hunters' ? 'Orbital scan: approximate position marked' : 'An orbital scan picked up your area', 'info');
        }
    }

    // ---------------------------------------------------------------- wildlife

    updateWildlife(w, dt) {
        w.timer -= dt;
        w.alarm = (w.alarm || 0) - dt;
        if (w.timer <= 0) {
            w.timer = this.rng.range(0.4, 0.8);
            let near = null, best = w.elite ? 330 : 240;
            for (const e of [...this.hunters, this.monster]) {
                if (!e.isAlive || e.isDowned || e.invisible) continue;
                const d = Utils.dist(e, w) * (e.sneaking ? 2.4 : 1);
                if (d < best) { best = d; near = e; }
            }
            if (near) { if (!w.threat || w.alarm <= 0) this.fx('startle', { ent: w }); w.threat = near; w.alarm = w.elite ? 4 : 2.5; }
            else if (w.alarm <= 0) w.threat = null;
            if (!w.threat && this.rng.chance(0.3)) { w.heading = this.rng.range(0, 6.28); w.idle = this.rng.chance(0.5); }
            if (Utils.dist(w, w.home) > 520 && !w.threat) w.heading = Math.atan2(w.home.y - w.y, w.home.x - w.x);
        }
        let pace = w.idle ? 0 : 0.28, a = w.heading;
        const t = w.threat;
        if (t && t.isAlive && !t.isDowned) {
            const to = Math.atan2(t.y - w.y, t.x - w.x), d = Utils.dist(w, t);
            if (w.elite) {
                pace = d < w.radius + t.radius + 14 ? 0 : 1; a = to;
                if (pace === 0) w.yaw += Utils.angleDiff(w.yaw, to) * Utils.damp(6, dt);
                if (d < w.radius + t.radius + 26 && this.time - w.lastAttack > 1.5) {
                    w.lastAttack = this.time;
                    w.play('attack', 0.5);
                    this.dealDamage(t, w.damage, w, { melee: true });
                    this.knock(t, w, 200);
                    this.fx('melee', { ent: w, yaw: to, range: w.radius + 30, color: 0xffffff });
                }
                if (Utils.dist(w, w.home) > 900) { w.threat = null; w.alarm = 0; }
            } else { pace = 1; a = to + Math.PI + Math.sin(this.time * 2 + w.id) * 0.35; }
        }
        a = steer(this.map, w, a, 70);
        w.mx = Math.cos(a) * pace; w.my = Math.sin(a) * pace;
    }

    updateWildlifeSpawns(dt) {
        if ((this.respawnTimer += dt) < 9) return;
        this.respawnTimer = 0;
        if (this.entities.filter(e => e.kind === 'wildlife' && e.isAlive).length > 58) return;
        const p = this.map.randomOpenPoint(this.rng, 50);
        if (p && [...this.hunters, this.monster].every(e => Utils.dist(e, p) > 750)) this.spawnHerd(p);
    }
}
