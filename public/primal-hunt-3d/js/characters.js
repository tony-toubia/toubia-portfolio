/**
 * Everything alive: stats, health, buffs. Movement and combat live in game.js.
 */
let nextEntityId = 1;

class Entity {
    constructor(x, y, stats, team) {
        this.id = nextEntityId++;
        this.team = team;
        this.x = x; this.y = y; this.z = 0;
        this.vx = 0; this.vy = 0; this.vz = 0;     // actual velocity
        this.kx = 0; this.ky = 0;                  // knockback velocity
        this.mx = 0; this.my = 0;                  // movement intent, length 0..1
        this.grounded = true;
        this.yaw = 0;
        this.aim = null;                           // {x, y, z} world point being aimed at
        this.radius = stats.radius;
        this.height = stats.height || stats.radius * 2.4;
        this.maxHealth = this.health = stats.maxHealth;
        this.speed = stats.speed;
        this.armor = stats.armor || 0;
        this.isAlive = true;
        this.isDowned = false;
        this.isPlayer = false;
        this.buffs = [];
        this.abilities = {};
        this.rush = null;                          // active dash, leap, charge or pull
        this.action = null;                        // current animation cue {type, t, dur}
        this.lastHurt = -99;
        this.lastAttack = -99;
        this.perk = { damage: 1, cooldown: 1, speed: 1 };
    }
    addBuff(b) {
        this.buffs = this.buffs.filter(o => o.id !== b.id);
        this.buffs.push({ ...b, left: b.duration });
    }
    hasBuff(id) { return this.buffs.some(b => b.id === id); }
    mult(key) {
        let m = 1;
        for (const b of this.buffs) if (b[key] !== undefined) m *= b[key];
        return m;
    }
    tickBuffs(dt) {
        for (const b of this.buffs) b.left -= dt;
        if (this.buffs.some(b => b.left <= 0)) this.buffs = this.buffs.filter(b => b.left > 0);
    }
    get invisible() { return this.buffs.some(b => b.invisible); }
    get rooted() { return this.buffs.some(b => b.root); }
    play(type, dur) { this.action = { type, t: 0, dur }; }
}

class Hunter extends Entity {
    constructor(x, y, id) {
        const d = HunterClasses[id];
        super(x, y, d.stats, 'hunters');
        this.kind = 'hunter';
        this.typeId = id;
        this.name = d.name;
        this.color = d.color;
        this.abilities = createAbilities(HunterAbilities[id]);
        this.fuel = this.maxFuel = 100;
        this.dashCost = 30;
        this.bleed = 0;          // seconds left before a downed hunter dies
        this.reviveProgress = 0;
        this.jet = false;
        this.kills = 0;
    }
}

class Monster extends Entity {
    constructor(x, y, id) {
        const d = MonsterTypes[id];
        super(x, y, d.stats, 'monster');
        this.kind = 'monster';
        this.typeId = id;
        this.name = d.name;
        this.color = d.color;
        this.flies = !!d.flies;
        this.growth = d.growth;
        this.abilities = createAbilities(MonsterAbilities[id]);
        this.stage = 1;
        this.size = 1;
        this.food = 0;
        this.foodNeeded = 200;
        this.maxPlate = this.maxHealth * 0.5;      // regrowable armour, earned by eating
        this.plate = this.maxPlate * 0.5;
        this.fuel = this.maxFuel = 100;
        this.dashCost = 34;
        this.sneaking = false;
        this.smell = 0;
        this.smellCooldown = 0;
        this.evolving = 0;                         // seconds left in the cocoon
        this.points = 0;
        this.feeding = null;
    }
    get canEvolve() { return this.stage < 3 && this.food >= this.foodNeeded && !this.evolving; }
}

class Wildlife extends Entity {
    constructor(x, y, id) {
        const d = WildlifeTypes[id];
        super(x, y, d, 'wildlife');
        this.kind = 'wildlife';
        this.typeId = id;
        this.name = d.name;
        this.food = d.food;
        this.elite = !!d.elite;
        this.damage = d.damage || 0;
        this.threat = null;
        this.timer = Math.random() * 3;
        this.heading = Math.random() * 6.28;
        this.eaten = 0;
        this.corpseTime = 45;
        this.home = { x, y };
    }
}

const HunterClasses = {
    assault: { id: 'assault', name: 'Assault', role: 'Damage', color: 0xff6a3d, difficulty: 1,
        description: 'Front-line firepower. Stay on target and burn through armour while the team holds the monster down.',
        stats: { maxHealth: 250, speed: 160, armor: 15, radius: 15, height: 38 } },
    trapper: { id: 'trapper', name: 'Trapper', role: 'Control', color: 0x7be05a, difficulty: 2,
        description: 'Ends the chase. Slow the monster with harpoons, then lock it in with the Lockdown Dome.',
        stats: { maxHealth: 220, speed: 170, armor: 10, radius: 14, height: 37 } },
    medic: { id: 'medic', name: 'Medic', role: 'Healer', color: 0x4fc3ff, difficulty: 2,
        description: 'Keeps the squad standing. Heal under fire and bring back anyone who goes down.',
        stats: { maxHealth: 200, speed: 165, armor: 10, radius: 14, height: 37 } },
    support: { id: 'support', name: 'Support', role: 'Utility', color: 0xb98cff, difficulty: 3,
        description: 'Shields allies, hides the team and calls in strikes from orbit.',
        stats: { maxHealth: 230, speed: 155, armor: 12, radius: 15, height: 38 } }
};

// power: damage multiplier that makes one monster a match for four hunters.
const MonsterTypes = {
    cindermaw: { id: 'cindermaw', name: 'Cindermaw', role: 'Brawler', power: 1.8, color: 0xff5a2a, difficulty: 1,
        description: 'Armoured brute with molten blood. Leap in, breathe fire and trample whoever is left.',
        stats: { maxHealth: 500, speed: 150, armor: 20, radius: 35, height: 92 },
        growth: { health: 1.3, damage: 1.25, armor: 1.15, speed: 1.05, size: 1.18 } },
    stormveil: { id: 'stormveil', name: 'Stormveil', role: 'Ranged', power: 1.9, color: 0x4fd8ff, difficulty: 2, flies: true,
        description: 'Storm-caller that floats above the fight and kills from a distance.',
        stats: { maxHealth: 400, speed: 165, armor: 10, radius: 30, height: 96 },
        growth: { health: 1.25, damage: 1.3, armor: 1.1, speed: 1.08, size: 1.15 } },
    duskreaver: { id: 'duskreaver', name: 'Duskreaver', role: 'Assassin', power: 1.25, color: 0xc95cff, difficulty: 3, flies: true,
        description: 'Fragile and fast. Warp in, take one hunter apart and vanish.',
        stats: { maxHealth: 350, speed: 182, armor: 5, radius: 26, height: 84 },
        growth: { health: 1.2, damage: 1.25, armor: 1.1, speed: 1.1, size: 1.14 } },
    cragback: { id: 'cragback', name: 'Cragback', role: 'Tank', power: 3.4, color: 0xffa02e, difficulty: 2,
        description: 'A walking landslide. Wall off the squad, drag one out and flatten them.',
        stats: { maxHealth: 700, speed: 128, armor: 30, radius: 45, height: 96 },
        growth: { health: 1.35, damage: 1.2, armor: 1.2, speed: 1.03, size: 1.18 } }
};

const WildlifeTypes = {
    small: { name: 'Skitterling', maxHealth: 20, food: 15, speed: 135, radius: 11, height: 14 },
    medium: { name: 'Longhorn', maxHealth: 50, food: 30, speed: 125, radius: 16, height: 34 },
    large: { name: 'Mossback', maxHealth: 100, food: 50, speed: 70, radius: 28, height: 44 },
    ridgefang: { name: 'Ridgefang', maxHealth: 200, food: 80, speed: 120, radius: 32, height: 62, damage: 22, elite: true,
        buff: { id: 'elite', name: 'Ridgefang Fury', text: '+25% damage', duration: 120, damage: 1.25, color: 0xff5533 } },
    tuskhulk: { name: 'Tuskhulk', maxHealth: 300, food: 100, speed: 80, radius: 42, height: 78, damage: 20, elite: true,
        buff: { id: 'elite', name: 'Tuskhulk Hide', text: '-20% damage taken', duration: 120, resist: 0.8, color: 0x8f8cff } },
    fernclaw: { name: 'Fernclaw', maxHealth: 180, food: 70, speed: 70, radius: 30, height: 58, damage: 16, elite: true,
        buff: { id: 'elite', name: 'Fernclaw Vigour', text: 'Heals 3 health per second', duration: 120, regen: 3, color: 0x59e08a } }
};
