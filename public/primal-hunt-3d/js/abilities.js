/**
 * Every ability in the game. Damage, cooldown and duration follow the balance
 * overhaul; ranges are tuned for the third-person camera (20 units = 1 m).
 *
 * target:  'aim'    fires where the crosshair points
 *          'ground' picks a spot on the ground within range (hold to preview)
 *          'ally'   auto-picks the best friendly target
 *          'self'   needs no target
 */
class Ability {
    constructor(def) {
        Object.assign(this, def);
        this.level = 1;
        this.maxLevel = 3;
        this.current = 0;
    }
    get power() { return this.damage * (1 + (this.level - 1) * 0.25); }
    get reach() { return (this.range || 0) * (1 + (this.level - 1) * 0.12); }
    get time() { return (this.duration || 0) * (1 + (this.level - 1) * 0.18); }
    get fullCooldown() { return this.cooldown * Math.pow(0.88, this.level - 1); }
    get ready() { return this.current <= 0; }
    upgrade() {
        if (this.level >= this.maxLevel) return false;
        this.level++;
        return true;
    }
}

const gun = (over) => (game, user, aim, a) => game.shoot(user, aim, { damage: a.power, kind: 'bullet', speed: 2600, range: a.reach, ...over });

const HunterAbilities = {
    assault: {
        primary: { id: 'assault_rifle', name: 'Assault Rifle', short: 'Rifle', description: 'Steady automatic fire.', target: 'aim', cooldown: 0.25, damage: 5, range: 1500, cast: gun({ color: 0xffc46b, spread: 0.012 }) },
        secondary: { id: 'grenade', name: 'Frag Grenade', short: 'Grenade', description: 'Lobbed explosive with a wide blast.', target: 'ground', cooldown: 10, damage: 25, range: 620, radius: 130,
            cast: (g, u, t, a) => g.lob(u, t, { kind: 'grenade', damage: a.power, blast: a.radius, color: 0xffa040 }) },
        ability1: { id: 'damage_boost', name: 'Adrenaline Rush', short: 'Rush', description: '+30% damage and +15% speed for 5 seconds.', target: 'self', cooldown: 25, duration: 5,
            cast: (g, u, t, a) => { u.addBuff({ id: 'damage_boost', name: 'Adrenaline', duration: a.time, damage: 1.3, speed: 1.15, color: 0xff5533 }); g.fx('buff', { ent: u, color: 0xff5533 }); } },
        ability2: { id: 'rocket', name: 'Rocket Launcher', short: 'Rocket', description: 'Heavy rocket with splash damage.', target: 'aim', cooldown: 18, damage: 45, range: 2000,
            cast: (g, u, t, a) => g.shoot(u, t, { kind: 'rocket', damage: a.power, blast: 120, speed: 1000, range: a.reach, r: 8, color: 0xff7a30 }) }
    },
    trapper: {
        primary: { id: 'smg', name: 'SMG', short: 'SMG', description: 'Very fast fire, best up close.', target: 'aim', cooldown: 0.18, damage: 3, range: 1100, cast: gun({ color: 0x9dff70, spread: 0.022 }) },
        secondary: { id: 'harpoon', name: 'Harpoon', short: 'Harpoon', description: 'Slows the monster by 40%.', target: 'aim', cooldown: 14, damage: 8, duration: 2.5, range: 1100,
            cast: (g, u, t, a) => g.shoot(u, t, { kind: 'harpoon', damage: a.power, speed: 1700, range: a.reach, r: 10, color: 0x59f2ff, onHit: e => e.addBuff({ id: 'slowed', name: 'Harpooned', duration: a.time, speed: 0.6, bad: true, color: 0x59f2ff }) }) },
        ability1: { id: 'trap', name: 'Bear Trap', short: 'Trap', description: 'Holds the monster in place for a moment.', target: 'ground', cooldown: 20, damage: 12, duration: 1.5, range: 420, radius: 50,
            cast: (g, u, t, a) => g.placeTrap(u, t, a) },
        ability2: { id: 'lockdown', name: 'Lockdown Dome', short: 'Dome', description: 'Energy dome that locks everyone inside together.', target: 'self', cooldown: 75, duration: 12, radius: 430,
            cast: (g, u, t, a) => g.deployDome(u, a) }
    },
    medic: {
        primary: { id: 'pistol', name: 'Marksman Pistol', short: 'Pistol', description: 'Accurate at any distance.', target: 'aim', cooldown: 0.45, damage: 6, range: 1900, cast: gun({ color: 0xbfe6ff, spread: 0.002 }) },
        secondary: { id: 'field_mend', name: 'Field Mend', short: 'Mend', description: 'Heals you and everyone nearby.', target: 'self', cooldown: 18, damage: 30, range: 340,
            cast: (g, u, t, a) => g.healBurst(u, a) },
        ability1: { id: 'heal_beam', name: 'Healing Beam', short: 'Heal', description: 'Mends the most wounded ally in reach.', target: 'ally', cooldown: 0.6, damage: 4, range: 620,
            cast: (g, u, t, a) => { g.heal(t.ent, a.power * 1.5, u); g.fx('beam', { from: u, to: t.ent, color: 0x55ff9a }); } },
        ability2: { id: 'revive', name: 'Rapid Revive', short: 'Revive', description: 'Instantly brings back a downed ally in reach.', target: 'self', cooldown: 40, range: 420,
            cast: (g, u, t, a) => g.rapidRevive(u, a) }
    },
    support: {
        primary: { id: 'shotgun', name: 'Shotgun', short: 'Shotgun', description: 'Devastating at close range.', target: 'aim', cooldown: 0.9, damage: 20, range: 620,
            cast: (g, u, t, a) => { for (let i = 0; i < 6; i++) g.shoot(u, t, { kind: 'bullet', damage: a.power / 6, speed: 2200, range: a.reach, spread: 0.075, color: 0xffb050, silent: i > 0 }); } },
        secondary: { id: 'aegis', name: 'Aegis Link', short: 'Aegis', description: 'Absorbs 40 damage for the ally who needs it most.', target: 'ally', cooldown: 15, duration: 3, range: 620, selfOk: true,
            cast: (g, u, t, a) => { t.ent.addBuff({ id: 'shielded', name: 'Shielded', duration: a.time + 2, shield: 40 * (1 + (a.level - 1) * 0.25), color: 0x4db8ff }); g.fx('shield', { ent: t.ent }); g.fx('beam', { from: u, to: t.ent, color: 0x4db8ff }); } },
        ability1: { id: 'ghost_screen', name: 'Ghost Screen', short: 'Ghost', description: 'Hides you and nearby allies for 4 seconds.', target: 'self', cooldown: 40, duration: 4, range: 320,
            cast: (g, u, t, a) => g.cloakAllies(u, a) },
        ability2: { id: 'skyhammer', name: 'Skyhammer', short: 'Hammer', description: 'Bombards an area after a short delay.', target: 'ground', cooldown: 55, damage: 55, range: 1100, radius: 190,
            cast: (g, u, t, a) => g.orbitalStrike(u, t, a) }
    }
};

const MonsterAbilities = {
    cindermaw: {
        primary: { id: 'rend', name: 'Rending Claws', short: 'Rend', description: 'Sweeping melee blows.', target: 'aim', cooldown: 0.7, damage: 12, range: 74, cast: (g, u, t, a) => g.melee(u, a, 1.1) },
        ability1: { id: 'fuse_brand', name: 'Fuse Brand', short: 'Fuse', description: 'Brands hunters with a fuse. It blows up on them seconds later, hurting anyone close by.', target: 'ground', cooldown: 11, damage: 24, range: 1000, radius: 130, duration: 2.6,
            cast: (g, u, t, a) => g.fuseBrand(u, t, a) },
        ability2: { id: 'crater_dive', name: 'Crater Dive', short: 'Dive', description: 'Leaps to a spot, craters it and leaves it burning.', target: 'ground', cooldown: 14, damage: 32, range: 760, radius: 170,
            cast: (g, u, t, a) => g.leap(u, t, a, () => g.burnPatch(u, u.x, u.y, 120, 6)) },
        ability3: { id: 'backdraft', name: 'Backdraft', short: 'Backdraft', description: 'Detonates every fire you have lit, and every hunter who is burning.', target: 'self', cooldown: 9, damage: 20,
            check: (g, u) => (g.flames(u).length ? '' : 'Light something on fire first'), cast: (g, u, t, a) => g.backdraft(u, a) },
        ability4: { id: 'ember_trail', name: 'Ember Trail', short: 'Trail', description: 'Run faster and leave burning ground behind you.', target: 'self', cooldown: 15, damage: 0, duration: 4,
            cast: (g, u, t, a) => g.emberTrail(u, a) }
    },
    stormveil: {
        primary: { id: 'arc_lance', name: 'Arc Lance', short: 'Lance', description: 'Ranged bolt of electricity.', target: 'aim', cooldown: 0.9, damage: 10, range: 1200,
            cast: (g, u, t, a) => g.shoot(u, t, { kind: 'orb', damage: a.power, speed: 1150, range: a.reach, r: 13, color: 0x5fe8ff }) },
        ability1: { id: 'storm_pylon', name: 'Storm Pylon', short: 'Pylon', description: 'Up to three pylons joined by live arcs that shock and slow. Hunters can shoot them down.', target: 'ground', cooldown: 8, damage: 7, range: 800, radius: 50, duration: 16,
            cast: (g, u, t, a) => g.plantPylon(u, t, a) },
        ability2: { id: 'thunderfall', name: 'Thunderfall', short: 'Thunder', description: 'Repeated strikes across an area.', target: 'ground', cooldown: 16, damage: 38, range: 1000, radius: 230, duration: 2.4,
            cast: (g, u, t, a) => g.lightningStorm(u, t, a) },
        ability3: { id: 'updraft', name: 'Updraft', short: 'Updraft', description: 'Throws nearby hunters into the air, where they take extra damage.', target: 'self', cooldown: 13, damage: 14, range: 280,
            cast: (g, u, t, a) => g.updraft(u, a) },
        ability4: { id: 'closing_eye', name: 'Closing Eye', short: 'Eye', description: 'A ring of wind that tightens, then strikes whoever is still inside.', target: 'ground', cooldown: 20, damage: 30, range: 900, radius: 360, duration: 4,
            cast: (g, u, t, a) => g.closingEye(u, t, a) }
    },
    duskreaver: {
        primary: { id: 'twin_scythes', name: 'Twin Scythes', short: 'Scythes', description: 'Rapid slashes.', target: 'aim', cooldown: 0.5, damage: 10, range: 66, cast: (g, u, t, a) => g.melee(u, a, 1.0) },
        ability1: { id: 'echo_step', name: 'Echo Step', short: 'Echo', description: 'Marks this spot. Four seconds later you snap back, cutting everyone in between and recovering most health lost.', target: 'self', cooldown: 13, damage: 28, duration: 4,
            cast: (g, u, t, a) => g.echoStep(u, a) },
        ability2: { id: 'shadow_stitch', name: 'Shadow Stitch', short: 'Stitch', description: 'Sews two hunters together. They share the pain, and pulling apart hurts.', target: 'aim', cooldown: 15, damage: 8, range: 800, duration: 5,
            check: (g, u, t, a) => (g.stitchPair(u, t, a) ? '' : 'Aim at two hunters who are near each other'), cast: (g, u, t, a) => g.shadowStitch(u, t, a) },
        ability3: { id: 'gloom', name: 'Gloom', short: 'Gloom', description: 'A pool of darkness. Inside it you vanish between attacks and your blows heal you.', target: 'self', cooldown: 22, damage: 0, duration: 6, range: 290,
            cast: (g, u, t, a) => g.gloom(u, a) },
        ability4: { id: 'false_shadow', name: 'False Shadow', short: 'Shadow', description: 'Sends out a double while you vanish.', target: 'self', cooldown: 28, duration: 4,
            cast: (g, u, t, a) => g.decoy(u, a) }
    },
    cragback: {
        primary: { id: 'boulder_fists', name: 'Boulder Fists', short: 'Fists', description: 'Slow, brutal blows.', target: 'aim', cooldown: 1.1, damage: 18, range: 86, cast: (g, u, t, a) => g.melee(u, a, 1.3) },
        ability1: { id: 'shed_plates', name: 'Shed Plates', short: 'Shed', description: 'Throws off a quarter of your armour as boulders that stay as cover.', target: 'self', cooldown: 13, damage: 24, range: 250,
            check: (g, u) => (u.plate > u.maxPlate * 0.05 ? '' : 'No armour left to shed'), cast: (g, u, t, a) => g.shedPlates(u, a) },
        ability2: { id: 'fault_line', name: 'Fault Line', short: 'Fault', description: 'Splits the ground in a line of rising stone that throws hunters up.', target: 'aim', cooldown: 12, damage: 24, range: 760,
            cast: (g, u, t, a) => g.faultLine(u, t, a) },
        ability3: { id: 'bedrock', name: 'Bedrock Stance', short: 'Brace', description: 'Brace to shrug off most damage, then release what you took.', target: 'self', cooldown: 16, damage: 14, duration: 2.2, range: 300,
            cast: (g, u, t, a) => g.bedrock(u, a) },
        ability4: { id: 'landslide', name: 'Landslide', short: 'Slide', description: 'Curls up and flattens everyone in the way.', target: 'aim', cooldown: 10, damage: 16, range: 1000,
            cast: (g, u, t, a) => g.roll(u, t, { speed: 640, dist: a.reach, damage: a.power, knock: 340 }) }
    }
};

function createAbilities(defs) {
    const out = {};
    for (const key in defs) out[key] = new Ability(defs[key]);
    return out;
}
