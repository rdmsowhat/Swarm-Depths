/* Swarm Depths - [M] data-driven monster registry.
 * Loaded before game.js. Each monster type is one entry in window.MOBS:
 *   stats      hp, contactDamage, touchCooldown, speed (+ speedVariance per idx)
 *   behavior   type ('swarm' = the existing slime swarm AI) + its parameters
 *   sprite     walk/rest/flat/air image paths (loaded automatically by game.js)
 *   split      children spawned on death (slime: two half-size children)
 *   drops      shards / gold for the kill, and the [H] item-drop source id
 *   spawn      weight, minFloor, maxPerFloor (used when a stage pool lists the mob)
 * Adding a monster that reuses an existing behavior type = add one entry here
 * (or call registerMob) and list it in a stages.js pool. No game.js edit needed.
 * Entries whose id starts with '_' (or with spawnable:false) are never spawned. */
(() => {
'use strict';

// Behavior profiles: reusable parameter sets for a behavior type.
const BEHAVIORS = { // [M]
  // Original slime swarm values (before the [F] blitz tuning).
  swarm: {
    type: 'swarm',
    speedMult: 1.0, detectX: 520, detectY: 300, alertTime: 4,
    initLeapScale: 1, leapCdInitMax: 0.8,
    gapLeapCd: 0.7, gapLeapVx: 230, gapLeapVy: -560,
    pounceRange: 150, pounceChanceMult: 1, pounceCdMin: 1.1, pounceCdRand: 0.6, pounceVx: 200,
    pounceVyUp: -720, pounceVy: -520,
    hopCd: 0.8, hopVy: -640,
    airSpeed: 160, airResponse: 1.5,
  },
  // [F] slime blitz tuning (walk/air/leap speeds ~1.5x, faster swarm commitment, eager pounce, less leap/hop hesitation).
  // Values mirror the BLITZ block in game.js at the time of the [M] refactor; at merge the live [F] values win.
  blitz: {
    type: 'swarm',
    speedMult: 0.75,     // [BAL] half slime walk speed (was 1.5) // [F] walk speed multiplier (was 1.0)
    detectX: 600,        // [F] was 520
    detectY: 320,        // [F] was 300
    alertTime: 4,        // [F] was 4 s linger after losing sight // [B] blitz trim 6 -> 4 s
    initLeapScale: 0.375,// [F] initial random leapCd rand*0.8 -> rand*0.3
    leapCdInitMax: 0.8,
    gapLeapCd: 0.3,      // [F] was 0.7
    gapLeapVx: 345,      // [F] was 230
    gapLeapVy: -560,
    pounceRange: 180,    // [F] was 150
    pounceChanceMult: 2.0, // [F] pounce chance multiplier (was 1) // [B] blitz trim 2.75 -> 2.0
    pounceCdMin: 0.6,    // [F] was 1.1
    pounceCdRand: 0.3,   // [F] was 0.6
    pounceVx: 165,       // [BAL] ~0.55x pounce horizontal speed (was 300) // [F] was 200
    pounceVyUp: -720, pounceVy: -520,
    hopCd: 0.3,          // [F] wall hop, was 0.8
    hopVy: -640,
    airSpeed: 240,       // [F] was 160
    airResponse: 2.5,    // [F] was 1.5
  },
};

const SLIME_SPRITE = { // [M] Kenney slime frames
  walk: ['assets/enemies/slime_normal_walk_a.png', 'assets/enemies/slime_normal_walk_b.png'],
  rest: 'assets/enemies/slime_normal_rest.png',
  air: 'assets/enemies/slime_normal_rest.png',
  flat: 'assets/enemies/slime_normal_flat.png',
  idle: ['assets/enemies/slime_normal_idle_a.png', 'assets/enemies/slime_normal_idle_b.png', 'assets/enemies/slime_normal_idle_c.png'], // [ANIM] idle loop frames (derived from rest)
  drawSize: 44,
};
const SLIME_SPLIT = { count: 2, size: 0.5, hp: 1, contactDamage: 10, shards: 0, gold: 0, hopVx: 130, hopVy: -300, grace: 0.3 }; // [G] values

const MOBS = {
  // ---------------------------------------------------------------- slime
  slime: {
    name: 'Slime',
    stats: { hp: 2, contactDamage: 20, touchCooldown: 0.8, speed: 119, speedVariance: 0, speedVariants: 3, width: 30, height: 26 }, // [V] every slime uses the fastest speed variant (was speed 95 + up to 2*12 by idx)
    behavior: Object.assign({ profile: 'blitz' }, BEHAVIORS.blitz), // the live game runs every slime with the [F] blitz tuning; game.js copies the live BLITZ block onto profile 'blitz'
    sprite: Object.assign({}, SLIME_SPRITE),
    split: Object.assign({}, SLIME_SPLIT),
    drops: { shards: 1, gold: 0, itemSource: 'slime', childItemSource: 'slime_child' },
    bombReaction: { knockback: 420, hop: -280, dazeTime: 0.6 }, // [B] bomb blast: radial push (px/s), hop, daze seconds // [H] source ids kept for items.js
    spawn: { weight: 1, minFloor: 1, maxPerFloor: Infinity },
  },

  // ---------------------------------------------------------------- blitz slime
  // Same body as the slime, driven by the blitz behavior profile. Listed separately so a stage
  // pool can pick it explicitly and so later tuning can give it its own stats/tint.
  blitz_slime: {
    name: 'Blitz Slime',
    stats: { hp: 2, contactDamage: 20, touchCooldown: 0.8, speed: 119, speedVariance: 0, speedVariants: 3, width: 30, height: 26 }, // [V] every slime uses the fastest speed variant (was speed 95 + up to 2*12 by idx)
    behavior: Object.assign({ profile: 'blitz' }, BEHAVIORS.blitz),
    sprite: Object.assign({}, SLIME_SPRITE),
    split: Object.assign({}, SLIME_SPLIT),
    drops: { shards: 1, gold: 0, itemSource: 'slime', childItemSource: 'slime_child' },
    bombReaction: { knockback: 420, hop: -280, dazeTime: 0.6 }, // [B] bomb blast: radial push (px/s), hop, daze seconds
    spawn: { weight: 1, minFloor: 1, maxPerFloor: Infinity },
  },

  // =====================================================================================
  // _template - EXAMPLE ONLY, never spawned (ids starting with '_' are skipped).
  // To add a monster: copy this entry, rename the key (no leading '_'), fill in the
  // fields, then add { id: 'your_id', weight: N } to the pools in stages.js.
  // Only 'swarm' behavior exists today; a new behavior type needs code in game.js.
  // =====================================================================================
  _template: {
    name: 'Template Monster',
    stats: {
      hp: 3,               // hits to kill (stomp/aura = 1 each, saw = 2)
      contactDamage: 20,   // HP removed from the player on touch (20 = 1 heart)
      touchCooldown: 0.8,  // s between contact hits from this monster
      speed: 80,           // base walk speed, px/s
      speedVariance: 12, speedVariants: 3, // member i walks at speed + (i % variants) * variance
      width: 30, height: 26, // hitbox, px
    },
    behavior: {
      type: 'swarm',       // group alert, formation slots, gap leaps, pounces, wall hops
      speedMult: 1.0,      // multiplier on speed
      detectX: 520, detectY: 300, // player detection box, px
      alertTime: 4,        // s the swarm keeps chasing after losing sight
      leapCdInitMax: 0.8, initLeapScale: 1, // initial leap cooldown = rand * leapCdInitMax * initLeapScale
      gapLeapCd: 0.7, gapLeapVx: 230, gapLeapVy: -560, // leap across a gap/ledge
      pounceRange: 150, pounceChanceMult: 1, pounceCdMin: 1.1, pounceCdRand: 0.6, pounceVx: 200,
      pounceVyUp: -720, pounceVy: -520,     // jump at a player above / pounce when close
      hopCd: 0.8, hopVy: -640,              // hop over a blocking wall
      airSpeed: 160, airResponse: 1.5,      // air control toward the target
    },
    sprite: {
      walk: ['assets/enemies/mouse_walk_a.png', 'assets/enemies/mouse_walk_b.png'], // any image paths; loaded automatically
      rest: 'assets/enemies/mouse_rest.png',
      air: 'assets/enemies/mouse_rest.png',
      drawSize: 44,
      tint: null,          // optional CSS filter, e.g. 'hue-rotate(180deg)', to recolor a sprite
    },
    split: null,           // or { count, size, hp, contactDamage, shards, gold, hopVx, hopVy, grace }
    drops: { shards: 1, gold: 0, itemSource: 'slime' },
    bombReaction: { knockback: 420, hop: -280, dazeTime: 0.6 }, // [B] optional
    spawn: { weight: 1, minFloor: 3, maxPerFloor: 6 },
    spawnable: false,
  },
};

function registerMob(id, def) { // [M]
  if (!id || !def) throw new Error('registerMob(id, def) needs both');
  MOBS[id] = def;
  return def;
}
function getMob(id) { // [M] unknown ids fall back to the slime
  const d = MOBS[id];
  return d && !String(id).startsWith('_') ? d : MOBS.slime;
}
function mobBehavior(def) { // [M] behavior may be an object or the name of a profile
  const b = def && def.behavior;
  if (typeof b === 'string') return Object.assign({}, BEHAVIORS[b] || BEHAVIORS.swarm);
  return Object.assign({}, BEHAVIORS.swarm, b || {});
}
function isSpawnable(id) { return !!MOBS[id] && !String(id).startsWith('_') && MOBS[id].spawnable !== false; }

window.MOBS = MOBS;
window.MOB_BEHAVIORS = BEHAVIORS;
window.MobRegistry = { registerMob, getMob, mobBehavior, isSpawnable, BEHAVIORS };
window.registerMob = registerMob;
})();
