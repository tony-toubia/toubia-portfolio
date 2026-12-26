/**
 * Computer-controlled hunters and monster. They play by the player's rules:
 * same movement, same cooldowns, and hunters only know what the squad has seen.
 */

/** Bend a heading around rocks, trees and deep water. */
function steer(map, e, angle, look = 95) {
    const clear = a => {
        for (const k of [0.45, 1]) {
            const x = e.x + Math.cos(a) * look * k, y = e.y + Math.sin(a) * look * k;
            if (x < 100 || y < 100 || x > map.size - 100 || y > map.size - 100) return false;
            if (map.obstacleAt(x, y, e.radius * 0.9, e.z + 6)) return false;
            if (!e.flies && map.isWater(x, y, 30)) return false;
        }
        return true;
    };
    if (clear(angle)) { e.steerSide = 0; return angle; }
    const side = e.steerSide || (e.id % 2 ? 1 : -1);
    for (let off = 0.35; off < 2.9; off += 0.35) {
        for (const s of [side, -side]) if (clear(angle + off * s)) { e.steerSide = s; return angle + off * s; }
    }
    return angle + Math.PI;
}

class AIController {
    constructor(entity, game) {
        this.entity = entity;
        this.game = game;
        this.timer = Math.random() * 0.3;
        this.wander = Math.random() * 6.28;
        this.strafe = Math.random() < 0.5 ? 1 : -1;
        this.strafeTimer = 0;
        this.stuck = 0;
        this.skill = { easy: 0.45, normal: 0.7, hard: 1 }[game.difficulty] || 0.7;
    }

    update(dt) {
        this.timer -= dt;
        if (this.timer <= 0) { this.timer = 0.22 - this.skill * 0.08; this.think(); }
        if ((this.strafeTimer -= dt) <= 0) { this.strafeTimer = 1 + Math.random() * 1.8; this.strafe = Math.random() < 0.5 ? 1 : -1; }
        this.act(dt);
    }

    go(angle, pace = 1) {
        const e = this.entity;
        const a = steer(this.game.map, e, angle);
        e.mx = Math.cos(a) * pace; e.my = Math.sin(a) * pace;
        // Shake loose when pinned against something.
        if (pace > 0.5 && Math.hypot(e.vx, e.vy) < 25 && !e.rooted) { if (++this.stuck > 40) { this.stuck = 0; e.steerSide = -(e.steerSide || 1); this.game.dash(e, Math.cos(a + 1.6), Math.sin(a + 1.6)); } } else this.stuck = 0;
    }
    goTo(p, pace = 1) { this.go(Math.atan2(p.y - this.entity.y, p.x - this.entity.x), pace); }
    halt() { this.entity.mx = this.entity.my = 0; }

    /** Hold a distance to a target while circling it. */
    orbit(t, range, pace = 0.75) {
        const e = this.entity, d = Utils.dist(e, t), to = Math.atan2(t.y - e.y, t.x - e.x);
        if (d > range * 1.2) this.go(to, 1);
        else if (d < range * 0.7) this.go(to + Math.PI + this.strafe * 0.5, 1);
        else this.go(to + (Math.PI / 2) * this.strafe, pace);
    }
    aimAt(t, lead = 0) { this.entity.aim = { x: t.x + (t.vx || 0) * lead, y: t.y + (t.vy || 0) * lead, z: t.z + (t.height || 0) * 0.5 }; }
}

class HunterAI extends AIController {
    constructor(e, game) {
        super(e, game);
        this.range = { assault: 330, trapper: 360, medic: 470, support: 240 }[e.typeId];
        this.slot = ['assault', 'trapper', 'medic', 'support'].indexOf(e.typeId) * 1.57;
        this.burst = 0;
        e.aimError = 0.085 - this.skill * 0.05;
        // Three or four perfect gunners would melt anything, so squadmates hit softer.
        e.perk.damage = 0.17 + this.skill * 0.17;
    }

    think() {
        const g = this.game, e = this.entity, I = g.intel;
        const t = I.target || g.monster;
        const d = Utils.dist(e, t);
        const visible = I.visible && t.isAlive;
        const down = g.hunters.filter(h => h.isDowned && h.isAlive).sort((p, q) => Utils.dist(p, e) - Utils.dist(q, e))[0];
        const rescuer = down && g.aliveHunters.filter(h => !h.isPlayer).sort((p, q) => Utils.dist(p, down) - (p.typeId === 'medic' ? 250 : 0) - Utils.dist(q, down) + (q.typeId === 'medic' ? 250 : 0))[0];

        this.monster = t;
        if (rescuer === e && !(visible && Utils.dist(t, down) < 160 && e.health < e.maxHealth * 0.3)) { this.mode = 'rescue'; this.goal = down; }
        else if (visible && d < 900) this.mode = 'fight';
        else if (g.time - I.time < 14) { this.mode = 'chase'; this.goal = I; }
        else {
            // Follow the freshest footprint nearby, otherwise sweep the map as a group.
            let best = null;
            for (const k of g.tracks) if (g.time - k.time < 70 && Utils.dist(k, e) < 620 && (!best || k.time > best.time)) best = k;
            if (best) { this.mode = 'track'; this.goal = best; } else { this.mode = 'search'; this.goal = this.searchPoint(); }
        }
        if (this.mode === 'fight') this.useKit(t, d);
        if (e.typeId === 'medic') this.support();
        if (e.typeId === 'support') this.shieldAllies();
    }

    searchPoint() {
        const g = this.game;
        if (!g.sweep || Utils.dist(this.entity, g.sweep) < 220 || g.time - g.sweep.time > 40) {
            // Bias towards the last known area so the hunt keeps pressure on.
            const p = g.map.randomOpenPoint(g.rng) || g.map.relay, k = 0.5;
            g.sweep = { x: Utils.lerp(p.x, g.intel.x, k), y: Utils.lerp(p.y, g.intel.y, k), time: g.time };
        }
        return g.sweep;
    }

    useKit(t, d) {
        const g = this.game, e = this.entity, A = e.abilities, p = 0.05 + this.skill * 0.13, roll = () => Math.random() < p;
        const real = t.decoyLife === undefined;
        this.aimAt(t, 0.25);
        const near = d < 700;
        switch (e.typeId) {
            case 'assault':
                if (A.ability1.ready && near && roll()) g.useAbility(e, 'ability1');
                else if (A.ability2.ready && near && roll()) g.useAbility(e, 'ability2');
                else if (A.secondary.ready && d < 560 && roll()) g.useAbility(e, 'secondary');
                break;
            case 'trapper':
                if (real && !g.dome && A.ability2.ready && d < 330 && Math.random() < 0.15 + this.skill * 0.3) g.useAbility(e, 'ability2');
                else if (A.secondary.ready && near && roll()) g.useAbility(e, 'secondary');
                else if (A.ability1.ready && d < 420 && roll()) g.useAbility(e, 'ability1');
                break;
            case 'support':
                if (A.ability2.ready && d < 900 && (g.dome || t.rooted || roll())) { this.aimAt(t, 0.8); g.useAbility(e, 'ability2'); }
                else if (A.ability1.ready && e.health < e.maxHealth * 0.35) g.useAbility(e, 'ability1');
                break;
        }
    }

    support() {
        const g = this.game, e = this.entity, A = e.abilities;
        const hurt = g.aliveHunters.filter(h => h.health < h.maxHealth * 0.75 && Utils.dist(h, e) < 340);
        if (A.secondary.ready && (hurt.length > 1 || e.health < e.maxHealth * 0.5)) g.useAbility(e, 'secondary');
        if (A.ability2.ready && g.downedNear(e, A.ability2.reach)) g.useAbility(e, 'ability2');
        if (A.ability1.ready && g.aliveHunters.some(h => h !== e && h.health < h.maxHealth * 0.85 && Utils.dist(h, e) < A.ability1.reach)) g.useAbility(e, 'ability1');
    }

    shieldAllies() {
        const g = this.game, e = this.entity, a = e.abilities.secondary;
        if (a.ready && g.aliveHunters.some(h => g.time - h.lastHurt < 1 && h.health < h.maxHealth * 0.8 && Utils.dist(h, e) < a.reach)) g.useAbility(e, 'secondary');
    }

    act(dt) {
        const g = this.game, e = this.entity, t = this.monster;
        e.jet = false;
        if (!this.mode) return;
        if (this.mode === 'fight' && t) {
            const d = Utils.dist(e, t);
            // Fall back when hurt, but never leave the fight entirely.
            const range = e.health < e.maxHealth * 0.35 ? this.range * 1.6 : this.range;
            this.orbit(t, range);
            this.fire(t, d, dt);
            this.evade(t, d);
            return;
        }
        if (this.mode === 'rescue') {
            if (Utils.dist(e, this.goal) < 55) this.halt(); else this.goTo(this.goal);
            if (t && g.intel.visible) this.fire(t, Utils.dist(e, t), dt);
            return;
        }
        // Travel in a loose diamond around the goal, waiting for stragglers.
        const spread = this.mode === 'track' ? 50 : 90, G = this.goal;
        const p = { x: G.x + Math.cos(this.slot) * spread, y: G.y + Math.sin(this.slot) * spread };
        const mates = g.aliveHunters, lead = mates.reduce((s, h) => s + Utils.dist(h, G), 0) / mates.length - Utils.dist(e, G);
        const pace = lead > 260 ? 0.55 : 1;
        if (Utils.dist(e, p) > 40) this.goTo(p, pace); else this.halt();
        if (this.mode === 'chase' && e.fuel > 85 && Utils.dist(e, G) > 700 && Math.random() < 0.02) g.dash(e, e.mx, e.my);
        // Defend against aggressive wildlife.
        const w = g.entities.find(o => o.elite && o.isAlive && o.threat && Utils.dist(o, e) < 320);
        if (w) this.fire(w, Utils.dist(w, e), dt);
    }

    fire(t, d, dt) {
        const e = this.entity, a = e.abilities.primary;
        this.burst -= dt;
        if (this.burst < -(0.75 - this.skill * 0.45)) {
            this.burst = 0.8 + Math.random() * 1.2;
            // Now and then clear a pylon instead of shooting the monster.
            const pylon = this.game.pylons.filter(p => Utils.dist(p, e) < 480).sort((p, q) => Utils.dist(p, e) - Utils.dist(q, e))[0];
            this.pylon = pylon && Math.random() < 0.25 + this.skill * 0.3 ? pylon : null;
        }
        if (this.pylon && this.pylon.life > 0) { t = this.pylon; d = Utils.dist(t, e); }
        if (this.burst < 0 || d > a.reach * 0.8 || !a.ready) return;
        this.aimAt(t, d / 2600);
        if (Math.random() < 0.55 + this.skill * 0.45) this.game.useAbility(e, 'primary');
    }

    evade(t, d) {
        const g = this.game, e = this.entity;
        const danger = (t.action && ['cast', 'roll', 'leap'].includes(t.action.type) && d < 420) || d < t.radius + 75;
        const zone = g.zones.find(z => z.owner.team === 'monster' && ['storm', 'lava', 'eye', 'gloom', 'fuse'].includes(z.kind) && z.follow !== e && Utils.dist(z, e) < z.radius);
        if (zone) this.go(Math.atan2(e.y - zone.y, e.x - zone.x), 1);
        // Carry a lit fuse away from the nearest teammate.
        const mate = e.hasBuff('fuse') && g.aliveHunters.filter(h => h !== e && Utils.dist(h, e) < 220)[0];
        if (mate) this.go(Math.atan2(e.y - mate.y, e.x - mate.x), 1);
        if ((danger || zone) && e.fuel > 45 && Math.random() < 0.012 + this.skill * 0.03) {
            const a = Math.atan2(e.y - t.y, e.x - t.x) + this.strafe * 0.8;
            g.dash(e, Math.cos(a), Math.sin(a));
        }
    }
}

class MonsterAI extends AIController {
    think() {
        const g = this.game, m = this.entity;
        const hunters = g.aliveHunters.filter(h => !h.invisible).sort((p, q) => Utils.dist(p, m) - Utils.dist(q, m));
        const near = hunters[0], d = near ? Utils.dist(near, m) : 9999;
        const hp = m.health / m.maxHealth, armour = m.plate / m.maxPlate, crowd = hunters.filter(h => Utils.dist(h, m) < 600).length;
        const trapped = g.dome && g.dome.inside.has(m.id);
        this.near = near; this.dist = d;
        if (this.boldness === undefined) this.boldness = 0.35 + Math.random() * 0.3 + this.skill * 0.15;

        const ready = Object.entries(m.abilities).filter(([k, a]) => k !== 'primary' && a.ready).length;
        const strength = hp * 0.6 + armour * 0.5 + ready * 0.08 + (m.stage - 1) * 0.28 - crowd * 0.09;

        if (m.evolving > 0) { this.mode = 'evolve'; return; }
        if (m.canEvolve && d > 950 && !g.intel.visible) { g.startEvolution(m); this.spendPoints(); return; }
        if (trapped || (d < 260 && strength > this.boldness)) this.mode = 'fight';
        else if (this.mode === 'fight' && strength > this.boldness - 0.3 && d < 800) this.mode = 'fight';
        else if (d < 850 && strength > this.boldness + 0.12 + (m.stage === 1 ? 0.3 : 0)) this.mode = 'fight';
        else if (d < 800 || (m.canEvolve && d < 1100)) this.mode = 'flee';
        else if (m.stage === 3 && armour > 0.6) this.mode = 'relay';
        else this.mode = 'hunt';

        // Pick on the weakest hunter within easy reach.
        if (near) this.prey = hunters.filter(h => Utils.dist(h, m) < d + 180).sort((p, q) => p.health - q.health)[0];
        if (this.mode === 'fight' && this.prey) this.useKit(this.prey, Utils.dist(this.prey, m), crowd);
        if (this.mode === 'hunt') {
            const food = g.entities.filter(e => e.kind === 'wildlife' && Utils.dist(e, m) < 1700 && (e.isAlive ? !e.elite || m.stage > 1 && hp > 0.7 : e.eaten < 1));
            const score = e => Utils.dist(e, m) / (0.6 + e.food / 40) - (e.isAlive ? 0 : 400);
            this.food = food.sort((p, q) => score(p) - score(q))[0];
        }
        g.setSneak(m, this.mode === 'flee' && d > 420 && !g.intel.visible && m.stage < 3);
    }

    spendPoints() { spendPointsRandomly(this.entity); }

    useKit(t, d, crowd) {
        const g = this.game, m = this.entity, A = m.abilities;
        if (Math.random() > 0.16 + this.skill * 0.3) return;
        this.aimAt(t, 0.35);
        const options = [];
        const want = (k, ok) => { if (A[k].ready && ok) options.push(k); };
        switch (m.typeId) {
            case 'cindermaw': {
                const lit = g.flames(m).filter(f => f.kind === 'hunter' || g.aliveHunters.some(h => Utils.dist(h, f) < 130)).length;
                want('ability1', d > 120 && d < 900); want('ability2', d > 180 && d < 720); want('ability3', lit > 1 || (lit && Math.random() < 0.3)); want('ability4', d < 420); break;
            }
            case 'stormveil':
                want('ability1', d < 750); want('ability2', d < 950); want('ability3', d < 270); want('ability4', d < 850); break;
            case 'duskreaver':
                want('ability1', d < 260); want('ability2', d < 740 && crowd > 1); want('ability3', d < 220); want('ability4', m.health < m.maxHealth * 0.5); break;
            case 'cragback':
                want('ability1', d < 330 && m.plate > m.maxPlate * 0.2); want('ability2', d < 680); want('ability3', d < 330 && g.time - m.lastHurt < 0.6); want('ability4', d > 150 && d < 800); break;
        }
        if (options.length) g.useAbility(m, options[Math.floor(Math.random() * options.length)]);
    }

    act() {
        const g = this.game, m = this.entity;
        switch (this.mode) {
            case 'evolve': this.halt(); break;
            case 'fight': {
                const t = this.prey;
                if (!t || t.isDowned || !t.isAlive) { this.halt(); break; }
                const d = Utils.dist(t, m), ranged = m.typeId === 'stormveil';
                this.aimAt(t, ranged ? d / 1150 * 0.8 : 0.1);
                if (ranged) this.orbit(t, 460, 0.8);
                else if (d > m.radius + t.radius + 22) this.goTo(t);
                else this.halt();
                const a = m.abilities.primary;
                if (a.ready && d < (ranged ? 1000 : a.reach + t.radius + 26) && Math.random() < 0.25 + this.skill * 0.5) g.useAbility(m, 'primary');
                if (!ranged && d > 330 && m.fuel > 60 && Math.random() < 0.03) g.dash(m, t.x - m.x, t.y - m.y);
                break;
            }
            case 'flee': {
                if (!this.near) { this.mode = 'hunt'; break; }
                // Run from the pack's centre, curving back towards the middle near the map edge.
                const hs = g.aliveHunters, cx = hs.reduce((s, h) => s + h.x, 0) / hs.length, cy = hs.reduce((s, h) => s + h.y, 0) / hs.length;
                let vx = (m.x - cx) / 400, vy = (m.y - cy) / 400;
                const l = Math.hypot(vx, vy) || 1, mid = g.map.size / 2, edge = Math.max(Math.abs(m.x - mid), Math.abs(m.y - mid)) / mid;
                vx /= l; vy /= l;
                if (edge > 0.6) { const k = (edge - 0.6) * 4; vx += ((mid - m.x) / mid) * k; vy += ((mid - m.y) / mid) * k; }
                this.go(Math.atan2(vy, vx));
                if (this.dist < 520 && m.fuel > 40 && Math.random() < 0.04) g.dash(m, m.mx, m.my);
                break;
            }
            case 'relay': {
                const R = g.relay, d = Utils.dist(R, m), ranged = m.typeId === 'stormveil';
                m.aim = { x: R.x, y: R.y, z: R.z + 50 };
                if (d > (ranged ? 420 : R.radius + m.radius + 18)) this.goTo(R); else this.halt();
                if (d < (ranged ? 600 : R.radius + m.radius + 60) && m.abilities.primary.ready) g.useAbility(m, 'primary');
                break;
            }
            default: {
                const f = this.food;
                if (!f || f.remove) { if (Math.random() < 0.01) this.wander += Math.random() * 2 - 1; this.go(this.wander, 0.8); break; }
                const d = Utils.dist(f, m), reach = m.radius + f.radius + 14;
                if (d > reach) this.goTo(f); else this.halt();
                if (f.isAlive) {
                    this.aimAt(f, 0.1);
                    const a = m.abilities.primary;
                    if (a.ready && d < (m.typeId === 'stormveil' ? 420 : a.reach + f.radius)) g.useAbility(m, 'primary');
                    if (d > 200 && d < 420 && m.fuel > 80 && Math.random() < 0.02) g.dash(m, f.x - m.x, f.y - m.y);
                }
            }
        }
    }
}

function spendPointsRandomly(m) {
    const list = Object.values(m.abilities);
    // Points arrive when the cocoon opens, so allow for the ones on the way.
    let budget = m.points || 3;
    while (budget > 0 && list.some(a => a.level < a.maxLevel)) if (list[Math.floor(Math.random() * list.length)].upgrade()) budget--;
    m.aiPointsSpent = true;
}
