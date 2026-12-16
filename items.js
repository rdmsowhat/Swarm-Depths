/* Swarm Depths - [H] placeholder item drops (post-launch feature, DISABLED).
 * Own module, like fx-damage.js / hud-hp.js. Defines the drop table, example item
 * types and the single on/off flag. While disabled every API call returns at once,
 * so the hooks in game.js (marked // [H]) cost nothing.
 * Enable: set ITEM_DROPS_ENABLED = true below, or open the game with ?drops=1. */
(() => {
'use strict';

// ---------------------------------------------------------------- flag
let ITEM_DROPS_ENABLED = false; // [H] master switch: keep false until the feature ships
try { if (new URLSearchParams(location.search).get('drops') === '1') ITEM_DROPS_ENABLED = true; } catch (e) { /* no URL */ }

const TILE = 48;
const GRAVITY = 1600;
const PICKUP_DELAY = 0.35;  // s before a fresh drop can be picked up (so it is visible)
const LIFE = 20;            // s before an uncollected drop fades away
const SIZE = 26;            // drawn size, px

// ---------------------------------------------------------------- item types
// sprite: a Kenney asset path (loaded by this module), or null to draw a colored shape.
const ITEM_TYPES = {
  health_orb: {
    id: 'health_orb', name: 'Health Orb', sprite: 'assets/tiles/heart.png', color: '#ff6b8a',
    heal: 20,
    onPickup(player, api) {
      // heal through the existing HP system (player.hp / player.maxHp)
      const before = player.hp;
      player.hp = Math.min(player.maxHp, player.hp + this.heal);
      const got = Math.round(player.hp - before);
      api.message(got > 0 ? 'Health Orb: +' + got + ' HP' : 'Health Orb (HP full)');
      return { healed: got };
    },
  },
  coin_pouch: {
    id: 'coin_pouch', name: 'Gold Pouch', sprite: 'assets/tiles/coin_gold.png', color: '#ffd84d', // [G]
    coins: 5,
    onPickup(player, api) {
      coins += this.coins; // stub counter for this session
      // TODO [H]: add to the persistent between-runs coins (hub RPG design, saved like meta shards)
      // TODO [H]: apply the planned "Coin Find" bonus (+5% per rank) here
      api.message('Gold Pouch: +' + this.coins + ' gold'); // [G]
      return { coins: this.coins };
    },
  },
  temp_powerup: {
    id: 'temp_powerup', name: 'Swift Drop', sprite: 'assets/tiles/gem_blue.png', color: '#4db8ff',
    duration: 10,
    onPickup(player, api) {
      // reuses the existing Swift Boots timer (Player.speedBuff, +50% speed)
      player.speedBuff = Math.max(player.speedBuff || 0, this.duration);
      api.message('Swift Drop: +50% speed for ' + this.duration + 's');
      return { speedBuff: this.duration };
    },
  },
};

// ---------------------------------------------------------------- drop table
// chance = probability per roll; sources.enemies = enemy type ids that can drop it
// ('slime' = full-size slime, 'slime_child' = half-size split child, 'floor_clear' =
// optional roll when the exit is reached); sources.floors = inclusive floor range.
const DROP_TABLE = [
  { itemId: 'health_orb',   chance: 0.20, sources: { enemies: ['slime', 'slime_child', 'floor_clear'], floors: { min: 1, max: 99 } } },
  { itemId: 'coin_pouch',   chance: 0.30, sources: { enemies: ['slime', 'slime_child'],               floors: { min: 1, max: 99 } } },
  { itemId: 'temp_powerup', chance: 0.10, sources: { enemies: ['slime', 'floor_clear'],               floors: { min: 2, max: 99 } } },
];
const CHILD_CHANCE_MULT = 0.5; // split children drop half as often

// ---------------------------------------------------------------- state
const drops = [];
let coins = 0;          // TODO [H]: replace with the persistent coins total
const stats = { rolls: 0, spawned: 0, picked: 0 };
let levelRef = null;
let time = 0;
const IMG = {};
let imagesRequested = false;

function requestImages() {
  if (imagesRequested) return;
  imagesRequested = true;
  for (const id of Object.keys(ITEM_TYPES)) {
    const t = ITEM_TYPES[id];
    if (!t.sprite) continue;
    const im = new Image();
    im.onload = () => { IMG[id] = im; };
    im.onerror = () => { IMG[id] = null; };
    im.src = t.sprite;
  }
}

function solidAt(level, x, y) {
  if (!level || typeof level.tile !== 'function') return false;
  const t = level.tile(Math.floor(x / TILE), Math.floor(y / TILE));
  return t === 1 || t === 2; // SOLID or ONEWAY platform
}

function overlaps(a, b) { return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y; }

function spawn(itemId, x, y) {
  const d = { itemId, level: (window.SwarmDepths && window.SwarmDepths.level) || levelRef, x, y: y - SIZE / 2, vx: (Math.random() - 0.5) * 80, vy: -260, onGround: false, t: 0 };
  drops.push(d);
  stats.spawned++;
  return d;
}

function message(text) {
  // reuse the game's floating text if exposed; otherwise silent
  try { if (window.ItemDrops.onMessage) window.ItemDrops.onMessage(text); } catch (e) { /* ignore */ }
}

const ItemDrops = {
  get enabled() { return ITEM_DROPS_ENABLED; },
  setEnabled(v) { ITEM_DROPS_ENABLED = !!v; if (!ITEM_DROPS_ENABLED) drops.length = 0; },
  ITEM_TYPES, DROP_TABLE,

  // Roll the drop table for a dead enemy (or 'floor_clear'). x, y = feet position.
  roll(enemyType, floor, x, y) {
    if (!ITEM_DROPS_ENABLED) return undefined;
    requestImages();
    stats.rolls++;
    const out = [];
    for (const e of DROP_TABLE) {
      const s = e.sources || {};
      if (s.enemies && !s.enemies.includes(enemyType)) continue;
      if (s.floors && (floor < s.floors.min || floor > s.floors.max)) continue;
      let chance = e.chance;
      if (enemyType === 'slime_child') chance *= CHILD_CHANCE_MULT;
      if (Math.random() < chance && ITEM_TYPES[e.itemId]) {
        const d = spawn(e.itemId, x + (out.length ? (out.length % 2 ? 18 : -18) * Math.ceil(out.length / 2) : 0), y);
        out.push(d.itemId);
      }
    }
    return out;
  },

  // Physics (fall and land on ground), lifetime, and pickup against the player.
  update(dt, game) {
    if (!ITEM_DROPS_ENABLED) return;
    if (game && game.level && game.level !== levelRef) { // new floor: drop items left on the old floor
      levelRef = game.level;
      for (let i = drops.length - 1; i >= 0; i--) if (drops[i].level && drops[i].level !== levelRef) drops.splice(i, 1);
    }
    time += dt;
    const level = game && game.level;
    const player = game && game.player;
    for (let i = drops.length - 1; i >= 0; i--) {
      const d = drops[i];
      d.t += dt;
      if (!d.onGround) {
        d.vy += GRAVITY * dt;
        d.x += d.vx * dt;
        const ny = d.y + d.vy * dt;
        const bottom = ny + SIZE / 2;
        if (d.vy > 0 && level) {
          // find the ground surface crossed this step
          const ty = Math.floor(bottom / TILE);
          if (solidAt(level, d.x, ty * TILE + 1) && d.y + SIZE / 2 <= ty * TILE + 8) {
            d.y = ty * TILE - SIZE / 2; d.vy = 0; d.vx = 0; d.onGround = true;
          } else d.y = ny;
        } else d.y = ny;
        if (level && d.y > level.pixelH + 80) { drops.splice(i, 1); continue; } // fell in a pit
      }
      if (d.t >= LIFE) { drops.splice(i, 1); continue; }
      if (player && player.alive && d.t >= PICKUP_DELAY) {
        const r = { x: d.x - SIZE / 2 - 4, y: d.y - SIZE / 2 - 4, w: SIZE + 8, h: SIZE + 8 };
        if (overlaps(player, r)) {
          drops.splice(i, 1);
          stats.picked++;
          const type = ITEM_TYPES[d.itemId];
          try { type.onPickup(player, { message, drops: ItemDrops }); } catch (e) { console.warn('[H] item pickup failed', e); }
        }
      }
    }
  },

  // World-space draw; cam = { x: camX, y: camY }.
  draw(ctx, cam) {
    if (!ITEM_DROPS_ENABLED || !drops.length) return;
    const cx = cam && typeof cam === 'object' ? cam.x : (cam || 0);
    const cy = cam && typeof cam === 'object' ? cam.y : (arguments[2] || 0);
    ctx.save();
    for (const d of drops) {
      const bob = d.onGround ? Math.sin(time * 4 + d.x) * 3 : 0;
      const fade = d.t > LIFE - 3 ? (Math.floor(d.t * 6) % 2 ? 0.35 : 1) : 1; // blink before vanishing
      ctx.globalAlpha = fade;
      const sx = Math.round(d.x - cx), sy = Math.round(d.y - cy + bob);
      // soft glow so drops stand out from the power-ups
      ctx.beginPath(); ctx.arc(sx, sy, SIZE * 0.75, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255,255,255,0.18)'; ctx.fill();
      const im = IMG[d.itemId];
      if (im) ctx.drawImage(im, sx - SIZE / 2, sy - SIZE / 2, SIZE, SIZE);
      else {
        ctx.beginPath(); ctx.arc(sx, sy, SIZE / 2, 0, Math.PI * 2);
        ctx.fillStyle = ITEM_TYPES[d.itemId].color; ctx.fill();
      }
    }
    ctx.restore();
  },

  // New run: clear drops and the run-side stub counter.
  reset() {
    drops.length = 0;
    levelRef = (window.SwarmDepths && window.SwarmDepths.level) || null;
    coins = 0; // TODO [H]: load persistent coins instead of clearing
    stats.rolls = stats.spawned = stats.picked = 0;
  },

  // debug/test views
  get coins() { return coins; },
  get count() { return drops.length; },
  get items() { return drops.map(d => ({ itemId: d.itemId, x: d.x, y: d.y, onGround: d.onGround, t: d.t })); },
  get stats() { return Object.assign({}, stats); },
  spawn, // manual spawn for testing
};

window.ITEM_DROPS_ENABLED = ITEM_DROPS_ENABLED;
Object.defineProperty(window, 'ITEM_DROPS_ENABLED', { get: () => ITEM_DROPS_ENABLED, set: v => ItemDrops.setEnabled(v), configurable: true });
window.ITEM_TYPES = ITEM_TYPES;
window.DROP_TABLE = DROP_TABLE;
window.ItemDrops = ItemDrops;
})();
