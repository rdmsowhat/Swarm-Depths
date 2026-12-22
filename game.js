/* Swarm Depths - a 2D side-scrolling roguelike in plain HTML5 canvas.
 * Procedural platform levels, run/jump/dash, power-ups, swarm enemies,
 * permadeath and meta-progression (localStorage). Keyboard, gamepad, touch. */
(() => {
'use strict';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
let VW = 960; const VH = 540; // [FIT] VW adapts (960..1400) to wide landscape screens; see setVirtualWidth
const TILE = 48;
const LEVEL_H = 14;

// ---------------------------------------------------------------- assets
const ASSET_LIST = {
  p_idle: 'assets/player/character_green_idle.png',
  p_walk_a: 'assets/player/character_green_walk_a.png',
  p_walk_b: 'assets/player/character_green_walk_b.png',
  p_jump: 'assets/player/character_green_jump.png',
  p_hit: 'assets/player/character_green_hit.png',
  e_a: 'assets/enemies/slime_normal_walk_a.png',
  e_b: 'assets/enemies/slime_normal_walk_b.png',
  e_rest: 'assets/enemies/slime_normal_rest.png',
  e_flat: 'assets/enemies/slime_normal_flat.png',
  stone_top: 'assets/tiles/terrain_stone_block_top.png',
  stone_mid: 'assets/tiles/terrain_stone_block_center.png',
  stone_left: 'assets/tiles/terrain_stone_block_left.png',
  stone_right: 'assets/tiles/terrain_stone_block_right.png',
  cloud_l: 'assets/tiles/terrain_stone_cloud_left.png',
  cloud_m: 'assets/tiles/terrain_stone_cloud_middle.png',
  cloud_r: 'assets/tiles/terrain_stone_cloud_right.png',
  door_b: 'assets/tiles/door_closed.png',
  door_t: 'assets/tiles/door_closed_top.png',
  door_ob: 'assets/tiles/door_open.png',
  door_ot: 'assets/tiles/door_open_top.png',
  torch_a: 'assets/tiles/torch_on_a.png',
  torch_b: 'assets/tiles/torch_on_b.png',
  spikes: 'assets/tiles/spikes.png',
  gem_red: 'assets/tiles/gem_red.png',
  gem_blue: 'assets/tiles/gem_blue.png',
  gem_green: 'assets/tiles/gem_green.png',
  gem_yellow: 'assets/tiles/gem_yellow.png',
  star: 'assets/tiles/star.png',
  heart: 'assets/tiles/heart.png',
  coin: 'assets/tiles/coin_gold.png',
  bg: 'assets/bg/background_solid_dirt.png',
  saw: 'assets/tiles/saw.png',
  saw_a: 'assets/enemies/saw_a.png',
  saw_b: 'assets/enemies/saw_b.png',
  bomb: 'assets/tiles/bomb.png',
  bomb_active: 'assets/tiles/bomb_active.png',
};
const IMG = {};
let assetsReady = false;
function loadAssets() {
  const keys = Object.keys(ASSET_LIST);
  let left = keys.length;
  keys.forEach(k => {
    const im = new Image();
    im.onload = () => { IMG[k] = im; if (--left === 0) assetsReady = true; };
    im.onerror = () => { IMG[k] = null; if (--left === 0) assetsReady = true; }; // fallback to drawn shapes
    im.src = ASSET_LIST[k];
  });
}
function drawImg(key, x, y, w, h, flip) {
  const im = IMG[key];
  if (!im) return false;
  if (flip) {
    ctx.save(); ctx.translate(x + w, y); ctx.scale(-1, 1); ctx.drawImage(im, 0, 0, w, h); ctx.restore();
  } else ctx.drawImage(im, x, y, w, h);
  return true;
}

// ---------------------------------------------------------------- rng
function mulberry32(a) {
  return function () {
    a |= 0; a = a + 0x6D2B79F5 | 0;
    let t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}
class RNG {
  constructor(seed) { this.f = mulberry32(seed >>> 0); }
  next() { return this.f(); }
  int(a, b) { return a + Math.floor(this.f() * (b - a + 1)); }
  choice(arr) { return arr[Math.floor(this.f() * arr.length)]; }
  shuffle(arr) { for (let i = arr.length - 1; i > 0; i--) { const j = Math.floor(this.f() * (i + 1)); [arr[i], arr[j]] = [arr[j], arr[i]]; } return arr; }
}

// ---------------------------------------------------------------- level
const EMPTY = 0, SOLID = 1, ONEWAY = 2, SPIKE = 3;
const POWERUPS = {
  vitality:    { name: 'Vitality Gem',  cat: 'Stat boost',     img: 'gem_red',    color: '#ff4d5e', desc: '+20 max HP, heal 40' }, // [C] HP rescaled (1 heart = 20 HP)
  double_jump: { name: 'Double Jump',   cat: 'New ability',    img: 'star',       color: '#ffd84d', desc: 'Jump again in mid-air (rest of run)' },
  speed:       { name: 'Swift Boots',   cat: 'Temporary buff', img: 'gem_blue',   color: '#4db8ff', desc: '+50% speed for 8s' },
  aura:        { name: 'Attack Aura',   cat: 'Temporary buff', img: 'gem_yellow', color: '#ffae3d', desc: 'Damaging aura for 10s' },
  heart:       { name: 'Heart',         cat: 'Heal',           img: 'heart',      color: '#ff6b8a', desc: 'Heal 40 HP' }, // [C] HP rescaled
  blade:       { name: 'Saw Blade',     cat: 'Melee weapon',   img: 'saw',        color: '#d8dde8', desc: 'Press Attack to throw the spinning saw; it returns to your hand' },
  bomb:        { name: 'Bomb',          cat: 'Ranged weapon',  img: 'bomb',       color: '#ff8a3d', desc: 'Press Attack to lob a bomb that explodes on impact, damaging nearby slimes' }, // [E]
};
const WEAPONS = {
  blade: { name: 'Saw Blade', img: 'saw',  color: '#d8dde8', cooldown: 0.38 },
  bomb:  { name: 'Bomb',      img: 'bomb', color: '#ff8a3d', cooldown: 0.6 },
  fire_staff:     { name: 'Fire Staff',      img: null, color: '#ff8a3d', cooldown: 0.45 }, // [PROG]
  electric_staff: { name: 'Electric Staff',  img: null, color: '#7df9ff', cooldown: 0.32 }, // [PROG]
  dagger:         { name: 'Throwing Dagger', img: null, color: '#e6ecf5', cooldown: 0.24 }, // [PROG]
  shuriken:       { name: 'Shuriken',        img: null, color: '#cfd6e0', cooldown: 0.36 }, // [PROG]
  hammer:         { name: 'Hammer',          img: null, color: '#8d99ab', cooldown: 0.8 },  // [PROG]
  short_sword:    { name: 'Short Sword',     img: null, color: '#f2c14e', cooldown: 0.34 }, // [PROG]
};

class Level {
  constructor(seed, floor) {
    this.seed = seed >>> 0;
    this.floor = floor;
    this.rng = new RNG(this.seed + floor * 7919);
    this.stage = window.STAGES ? STAGES.get(floor) : null; // [M] per-floor settings from stages.js
    this.w = this.stage ? this.stage.length : 90 + Math.min(floor, 6) * 8; // [M]
    this.h = LEVEL_H;
    this.tiles = [];
    for (let y = 0; y < this.h; y++) this.tiles.push(new Array(this.w).fill(EMPTY));
    this.ground = new Array(this.w).fill(null);
    this.powerups = [];
    this.swarmSpawns = [];
    this.torches = [];
    this.generate();
  }
  get pixelW() { return this.w * TILE; }
  get pixelH() { return this.h * TILE; }
  tile(tx, ty) {
    if (tx < 0 || tx >= this.w) return SOLID;
    if (ty < 0) return EMPTY;
    if (ty >= this.h) return EMPTY;
    return this.tiles[ty][tx];
  }
  solid(tx, ty) { return this.tile(tx, ty) === SOLID; }
  fillGround(x0, x1, row) {
    for (let x = x0; x < x1; x++) {
      this.ground[x] = row;
      for (let y = row; y < this.h; y++) this.tiles[y][x] = SOLID;
    }
  }
  platform(x0, len, row) {
    for (let x = x0; x < Math.min(this.w - 1, x0 + len); x++) {
      if (row >= 1 && row < this.h - 1 && this.tiles[row][x] === EMPTY) this.tiles[row][x] = ONEWAY;
    }
  }
  generate() {
    const rng = this.rng, w = this.w, floor = this.floor;
    const st = this.stage || {}; // [M]
    let x = 0, row = 10;
    this.fillGround(0, 8, row); x = 8;
    const segments = [[0, 8, row]];
    const endX = w - 8;
    while (x < endX) {
      if (rng.next() < (st.gapChance ?? 0.55)) { // [M]
        let gap = rng.choice(st.gapSizes || (floor < 3 ? [2, 2, 3] : [2, 3, 3])); // [M]
        gap = Math.min(gap, endX - x);
        if (gap >= 2) {
          if (gap === 3 && rng.next() < 0.5) this.platform(x, gap, row - 1);
          x += gap;
          if (x >= endX) break;
        }
      }
      const step = rng.choice([0, 0, -1, -2, 1, 1, 2]);
      row = Math.max(8, Math.min(11, row + step));
      const len = rng.int(4, 9);
      const x1 = Math.min(endX, x + len);
      this.fillGround(x, x1, row);
      segments.push([x, x1, row]);
      if (floor >= (st.spikeMinFloor ?? 2) && x1 - x >= 7 && rng.next() < (st.spikeChance ?? 0.35)) { // [M]
        const sx = rng.int(x + 2, x1 - 3);
        this.tiles[row - 1][sx] = SPIKE; this.tiles[row - 1][sx + 1] = SPIKE;
      }
      if (rng.next() < (st.platformChance ?? 0.6) && x1 - x >= 4) { // [M]
        const plen = rng.int(2, 4);
        const px = rng.int(x, Math.max(x, x1 - plen));
        const prow = row - rng.choice([3, 3, 4]);
        this.platform(px, plen, prow);
        if (rng.next() < 0.6) this.powerups.push({ kind: null, x: (px + plen / 2) * TILE, y: prow * TILE - TILE * 0.55 });
      }
      if (rng.next() < 0.5) this.torches.push([rng.int(x, x1 - 1), row - 1]);
      x = x1;
    }
    this.fillGround(endX, w, row);
    segments.push([endX, w, row]);
    this.exitTx = w - 4;
    this.exitRow = row;
    this.spawnX = 3 * TILE;
    this.spawnFeetY = this.ground[3] * TILE;

    const kinds = ['vitality', 'double_jump', 'speed', 'aura'];
    const inner = segments.slice(1, -1).filter(s => s[1] - s[0] >= 3);
    rng.shuffle(inner);
    inner.slice(0, 6).forEach((s, i) => {
      const kind = i < kinds.length ? kinds[i] : rng.choice(kinds);
      this.powerups.push({ kind, x: (s[0] + s[1]) / 2 * TILE, y: s[2] * TILE - TILE * 0.55 });
    });
    this.powerups.forEach(p => { if (!p.kind) p.kind = rng.choice(kinds); });
    // occasional hearts
    if (inner.length > 6) { const s = inner[6]; this.powerups.push({ kind: 'heart', x: (s[0] + s[1]) / 2 * TILE, y: s[2] * TILE - TILE * 0.55 }); }
    const have = new Set(this.powerups.map(p => p.kind));
    ['vitality', 'double_jump', 'speed'].forEach(k => {
      if (!have.has(k) && inner.length) { const s = inner[0]; this.powerups.push({ kind: k, x: (s[0] + 1) * TILE, y: s[2] * TILE - TILE * 0.55 }); }
    });
    // [BAL] no weapon pickups on the starting stretch any more: a run starts with the Saw (Common) only,
    // and Bomb / other weapons come from treasure chests ([PROG]).
    this.powerups.forEach(p => { p.taken = false; p.baseY = p.y; p.t = rng.next() * 6; });

    const cand = segments.slice(1, -1).filter(s => s[1] - s[0] >= 5);
    rng.shuffle(cand);
    const ngroups = this.stage ? st.enemyGroups : 2 + Math.min(floor, 3); // [M]
    const spawned = {}; // [M] per-type counts, for maxPerFloor
    cand.slice(0, ngroups).forEach(s => {
      const [x0, x1, r] = s;
      const n = this.stage ? rng.int(st.groupSizeMin, st.groupSizeMax) : rng.int(4, 6) + Math.min(floor - 1, 3); // [M]
      const g = [];
      for (let i = 0; i < n; i++) {
        const gx = x0 + 1 + (i % Math.max(1, x1 - x0 - 2));
        g.push([gx * TILE + TILE / 2, r * TILE]);
      }
      g.mob = this.stage ? pickMob(st.pool, floor, rng, spawned, n) : 'slime'; // [M] weighted pick from the stage pool
      this.swarmSpawns.push(g);
    });
  }
  exitRect() { return { x: this.exitTx * TILE + 4, y: (this.exitRow - 2) * TILE, w: TILE - 8, h: TILE * 2 }; }
}

// [M] choose a monster type for a swarm from a stage pool ([{id, weight}] or [id]).
// Respects each mob's spawn.minFloor / spawn.maxPerFloor from mobs.js and skips '_'-prefixed entries.
function pickMob(pool, floor, rng, spawned, n) {
  const reg = window.MobRegistry;
  if (!window.MOBS || !reg) return 'slime';
  const opts = [];
  for (const e of (pool || [])) {
    const id = typeof e === 'string' ? e : e.id;
    if (!reg.isSpawnable(id)) continue;
    const sp = MOBS[id].spawn || {};
    if (floor < (sp.minFloor ?? 1)) continue;
    if (sp.maxPerFloor !== undefined && (spawned[id] || 0) + n > sp.maxPerFloor) continue;
    const wgt = typeof e === 'string' ? (sp.weight ?? 1) : (e.weight ?? sp.weight ?? 1);
    if (wgt > 0) opts.push([id, wgt]);
  }
  let id = 'slime';
  if (opts.length === 1) id = opts[0][0];
  else if (opts.length > 1) {
    let r = rng.next() * opts.reduce((a, o) => a + o[1], 0);
    id = opts[opts.length - 1][0];
    for (const o of opts) { r -= o[1]; if (r < 0) { id = o[0]; break; } }
  }
  spawned[id] = (spawned[id] || 0) + n;
  return id;
}

// [B] pit-safe hit knockback: is there solid ground under the player's feet line within ~1 tile in dir?
const EDGE_GRACE = 0.3; // [B] s after a corrected knockback during which the player can't be knocked or slide off
function groundWithin(p, level, dir, tiles = 1.25) { // [B]
  if (!level) return true;
  const feet = p.y + p.h;
  const ty0 = Math.floor((feet + 2) / TILE);
  const x0 = dir > 0 ? p.x + p.w : p.x;
  // every column from the leading edge out to ~tiles ahead must have ground (the old check returned true
  // as soon as the player's own tile was solid, so it never saw a pit)
  for (let d = 2; d <= tiles * TILE; d += 6) {
    const tx = Math.floor((x0 + dir * d) / TILE);
    if (tx < 0 || tx >= level.w) return true; // level edge walls are solid
    let solid = false;
    for (let k = 0; k < 3; k++) { const t = level.tile(tx, ty0 + k); if (t === SOLID || t === ONEWAY) { solid = true; break; } }
    if (!solid) return false;
  }
  return true;
}
function pitSafeKnockDir(p, dir) { // [B]
  if (!dir || typeof level === 'undefined' || !level) return dir;
  if (groundWithin(p, level, dir)) return dir;
  p.edgeGrace = EDGE_GRACE;
  return groundWithin(p, level, -dir) ? -dir : 0; // push back onto solid ground; boxed in by pits: no horizontal knock
}

// ---------------------------------------------------------------- physics
function moveX(e, dx, level) {
  e.x += dx;
  let blocked = false;
  const tx0 = Math.floor(e.x / TILE), tx1 = Math.floor((e.x + e.w - 0.01) / TILE);
  const ty0 = Math.floor(e.y / TILE), ty1 = Math.floor((e.y + e.h - 0.01) / TILE);
  for (let ty = ty0; ty <= ty1; ty++) for (let tx = tx0; tx <= tx1; tx++) {
    if (level.solid(tx, ty)) {
      if (dx > 0) e.x = tx * TILE - e.w;
      else if (dx < 0) e.x = (tx + 1) * TILE;
      blocked = true;
    }
  }
  return blocked;
}
// [JUMP] ceiling-edge corner nudge: if the player's head clips only the outer <= 8px of a solid ceiling
// and the space beside it (and at the nudged position) is open, slide sideways around the corner.
const CORNER_NUDGE = 8;
function ceilingCornerNudge(e, level) {
  const top = e.y;
  const ty0 = Math.floor(top / TILE), ty1 = Math.floor((top + e.h - 0.01) / TILE);
  const tx0 = Math.floor(e.x / TILE), tx1 = Math.floor((e.x + e.w - 0.01) / TILE);
  const solids = [];
  for (let ty = ty0; ty <= ty1; ty++) for (let tx = tx0; tx <= tx1; tx++) if (level.tile(tx, ty) === SOLID) solids.push([tx, ty]);
  if (!solids.length) return false;
  const clear = (x) => {
    const a0 = Math.floor(x / TILE), a1 = Math.floor((x + e.w - 0.01) / TILE);
    for (let ty = ty0; ty <= ty1; ty++) for (let tx = a0; tx <= a1; tx++) if (level.tile(tx, ty) === SOLID) return false;
    return true;
  };
  const cands = [];
  // nudge right: every clipped solid must be clipped only on the player's left side, by <= 8px
  let right = 0, okR = true;
  for (const [tx] of solids) { const ov = (tx + 1) * TILE - e.x; if (ov <= 0 || ov > CORNER_NUDGE || e.x + e.w <= (tx + 1) * TILE) okR = false; else right = Math.max(right, ov); }
  if (okR && right > 0) cands.push(e.x + right + 0.01);
  // nudge left: clipped only on the player's right side, by <= 8px
  let left = 0, okL = true;
  for (const [tx] of solids) { const ov = e.x + e.w - tx * TILE; if (ov <= 0 || ov > CORNER_NUDGE || e.x >= tx * TILE) okL = false; else left = Math.max(left, ov); }
  if (okL && left > 0) cands.push(e.x - left - 0.01);
  cands.sort((a, b) => Math.abs(a - e.x) - Math.abs(b - e.x));
  for (const nx of cands) if (clear(nx)) { e.x = nx; return true; }
  return false;
}
function moveY(e, dy, level, dropThrough) {
  const prevBottom = e.y + e.h;
  e.y += dy;
  e.onGround = false;
  let hit = null;
  if (dy < 0 && e instanceof Player && ceilingCornerNudge(e, level)) return null; // [JUMP] slid past the ceiling corner
  const tx0 = Math.floor(e.x / TILE), tx1 = Math.floor((e.x + e.w - 0.01) / TILE);
  const ty0 = Math.floor(e.y / TILE), ty1 = Math.floor((e.y + e.h - 0.01) / TILE);
  for (let ty = ty0; ty <= ty1; ty++) for (let tx = tx0; tx <= tx1; tx++) {
    const t = level.tile(tx, ty);
    const top = ty * TILE;
    if (t === SOLID) {
      if (dy > 0) { e.y = top - e.h; e.onGround = true; hit = 'ground'; }
      else if (dy < 0) { e.y = (ty + 1) * TILE; hit = 'ceiling'; }
    } else if (t === ONEWAY && dy > 0 && !dropThrough) {
      if (prevBottom <= top + 6) { e.y = top - e.h; e.onGround = true; hit = 'ground'; }
    }
  }
  return hit;
}
function touchesTile(e, level, kind) {
  const tx0 = Math.floor(e.x / TILE), tx1 = Math.floor((e.x + e.w - 0.01) / TILE);
  const ty0 = Math.floor(e.y / TILE), ty1 = Math.floor((e.y + e.h - 0.01) / TILE);
  for (let ty = ty0; ty <= ty1; ty++) for (let tx = tx0; tx <= tx1; tx++) if (level.tile(tx, ty) === kind) return true;
  return false;
}
function groundAhead(e, level, dir) {
  const fx = e.x + e.w / 2 + dir * (e.w / 2 + TILE * 0.5);
  const tx = Math.floor(fx / TILE);
  const ty = Math.floor((e.y + e.h + 4) / TILE);
  for (let k = 0; k < 3; k++) { const t = level.tile(tx, ty + k); if (t === SOLID || t === ONEWAY) return true; }
  return false;
}
function overlap(a, b) { return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y; }

// ---------------------------------------------------------------- player
const GRAVITY = 2100, MAX_FALL = 1150, RUN_SPEED = 250; // [JUMP] faster terminal fall (was 1100)
const JUMP_VEL = -735, JUMP_CUT = -300; // [JUMP] launch tuned for lighter rise gravity (full jump ~140px); JUMP_CUT no longer slams vy
// [JUMP] jump-feel tuning
const JUMP_MIN_RISE = 0.08;    // s of guaranteed rise after launch, even if Jump was already released (quick taps / buffered hops)
const JUMP_CUT_MULT = 0.55;    // on early release after the min rise, upward speed is scaled by this (once per jump)
const JUMP_CUT_MIN_VY = -260;  // only cut while rising faster than this
const RISE_GRAVITY = 0.92, APEX_GRAVITY = 0.78, FALL_GRAVITY = 1.38; // [JUMP] asymmetric gravity multipliers
const AIR_DECEL = 750;         // [JUMP] mid-air braking when the move input is released (ground stays 2400)
const PLAYER_SCALE = 1.12; // [P] player sprite/hitbox scale (was 1.0: 30x46 hitbox, 64px sprite)

class Player {
  constructor(x, feetY, meta) {
    this.w = 30 * PLAYER_SCALE; this.h = 46 * PLAYER_SCALE; // [P] player drawn +12%, hitbox scaled to match
    this.x = x + 15 - this.w / 2; this.y = feetY - this.h; // [P] keep the old horizontal center and the feet anchored
    this.vx = 0; this.vy = 0; this.onGround = false; this.facing = 1;
    this.maxHp = 50 + (meta.vitality || 0) * 20; // [BAL] 50 HP start (was 100), +20 per Vitality level; grows with LV [PROG], +20 per Vitality level (meta stores levels, old saves OK)
    this.hp = this.maxHp;
    this.speedMult = 1 + 0.06 * (meta.swiftness || 0);
    this.jumpMult = 1 + 0.05 * (meta.spring || 0);
    this.dashCdMult = 1 - 0.12 * (meta.dash || 0);
    this.hasDoubleJump = false; this.airJumps = 0;
    this.speedBuff = 0; this.auraTimer = 0; this.vitalFlash = 0;
    this.taken = [];
    this.coyote = 0; this.jumpBuffer = 0;
    this.jumpMinT = 0; this.jumpCutDone = false; this.jumpActive = false; // [JUMP]
    this.dashTimer = 0; this.dashCd = 0; this.dashDir = 1;
    this.invuln = 0; this.anim = 0; this.alive = true;
    this.jumps = 0; this.dashes = 0;
    // weapons: the player keeps every weapon picked up; one is active at a time
    this.weapons = ['blade']; this.weapon = 'blade'; // [BAL] saw-only start (was no weapon, picked up at the floor start)
    this.attackCd = 0; this.slashTimer = 0; this.slashDir = 1; this.slashHits = null;
    this.throwTimer = 0; this.attacks = 0;
  }
  equipWeapon(kind) {
    if (!this.weapons.includes(kind)) this.weapons.push(kind);
    this.weapon = kind; // newly picked weapon becomes the active one
  }
  switchWeapon() {
    if (this.weapons.length < 2) return false;
    const i = this.weapons.indexOf(this.weapon);
    this.weapon = this.weapons[(i + 1) % this.weapons.length];
    return true;
  }
  get cx() { return this.x + this.w / 2; }
  get cy() { return this.y + this.h / 2; }
  get dashing() { return this.dashTimer > 0; }
  applyPowerup(kind) {
    this.taken.push(kind);
    if (kind === 'vitality') { this.vitalFlash = 1.2; this.maxHp += 20; this.hp = Math.min(this.maxHp, this.hp + 40); } // [C]
    else if (kind === 'double_jump') { this.hasDoubleJump = true; }
    else if (kind === 'speed') { this.speedBuff = 8; }
    else if (kind === 'aura') { this.auraTimer = 10; }
    else if (kind === 'heart') { this.hp = Math.min(this.maxHp, this.hp + 40); } // [C]
    else if (kind === 'blade' || kind === 'bomb') { this.equipWeapon(kind); }
  }
  hurt(dmg, dir) {
    if (this.invuln > 0 || this.dashing || !this.alive) return false;
    if (window.Progress) dmg = Progress.absorb(this, dmg); // [PROG] shield absorbs damage first
    if (window.Inventory) dmg = Inventory.mitigate(dmg); // [INV] gear DEF / block
    this.hp -= dmg; this.invuln = 1.0;
    const inGrace = this.edgeGrace > 0; // [B] grace from an earlier corrected knockback
    dir = pitSafeKnockDir(this, dir); // [B] near a pit edge, knock toward solid ground
    if (window.HpHud) window.HpHud.onHit(); // [C] flash/shake the HP counter
    if (inGrace) { /* [B] edge grace: no new knockback */ } else { this.vx = dir * 260; this.vy = -320; this.jumpActive = false; } // [B] // [JUMP]
    if (this.hp <= 0) { this.hp = 0; this.alive = false; }
    return true;
  }
  update(dt, level, inp) {
    if (!this.alive) return;
    const move = Math.max(-1, Math.min(1, inp.move || 0));
    this.anim += dt * Math.abs(this.vx) / 55;
    for (const k of ['coyote', 'dashCd', 'invuln', 'speedBuff', 'auraTimer', 'vitalFlash', 'attackCd', 'slashTimer', 'throwTimer']) if (this[k] > 0) this[k] = Math.max(0, this[k] - dt);
    if (this.edgeGrace > 0) this.edgeGrace = Math.max(0, this.edgeGrace - dt); // [B]
    if (this.jumpBuffer > 0 && !(this.dashTimer > 0)) this.jumpBuffer = Math.max(0, this.jumpBuffer - dt); // [JUMP] dash doesn't eat a buffered jump
    if (this.jumpMinT > 0) this.jumpMinT = Math.max(0, this.jumpMinT - dt); // [JUMP]
    if (this.onGround) { this.coyote = 0.1; this.airJumps = this.hasDoubleJump ? 1 : 0; }
    if (inp.jumpPressed) this.jumpBuffer = 0.12;
    if (move) this.facing = move > 0 ? 1 : -1;

    if (inp.dashPressed && this.dashCd <= 0 && this.dashTimer <= 0) {
      this.dashTimer = 0.16;
      this.dashCd = 0.55 * this.dashCdMult * (window.Inventory ? Inventory.dashMult() : 1) + 0.16; // [INV] shoes
      this.dashDir = this.facing;
      this.dashes++;
    }
    const speed = RUN_SPEED * this.speedMult * (this.speedBuff > 0 ? 1.5 : 1) * (window.Progress ? Progress.moveMult() : 1) * (window.Inventory ? Inventory.moveMult() : 1); // [PROG] +3%/LV move speed // [INV] shoes
    if (this.dashTimer > 0) {
      this.dashTimer -= dt;
      this.vx = 640 * this.dashDir; this.vy = 0;
    } else {
      const accel = this.onGround ? 2600 : 1700;
      if (move) {
        const target = move * speed;
        if (this.vx < target) this.vx = Math.min(target, this.vx + accel * dt);
        else this.vx = Math.max(target, this.vx - accel * dt);
      } else {
        const decel = this.onGround ? 2400 : AIR_DECEL; // [JUMP] gentle mid-air coasting, crisp ground stops
        if (this.vx > 0) this.vx = Math.max(0, this.vx - decel * dt);
        else if (this.vx < 0) this.vx = Math.min(0, this.vx + decel * dt);
      }
      if (this.jumpBuffer > 0) {
        if (this.coyote > 0) {
          this.vy = JUMP_VEL * this.jumpMult; this.jumpBuffer = 0; this.coyote = 0; this.onGround = false; this.jumps++;
          this.jumpMinT = JUMP_MIN_RISE; this.jumpCutDone = false; this.jumpActive = true; // [JUMP]
        } else if (this.airJumps > 0) {
          this.vy = JUMP_VEL * 0.92 * this.jumpMult; this.airJumps--; this.jumpBuffer = 0; this.jumps++;
          this.jumpMinT = JUMP_MIN_RISE; this.jumpCutDone = false; this.jumpActive = true; // [JUMP]
          spawnParticles(this.cx, this.y + this.h, '#ffd84d', 8);
        }
      }
      // [JUMP] variable-height cut: after a short guaranteed rise, an early release scales upward speed once
      // (instead of slamming vy to JUMP_CUT), so quick taps and already-released buffered jumps stay clean short hops
      if (this.jumpActive && this.vy >= 0) this.jumpActive = false;
      if (this.jumpActive && !this.jumpCutDone && this.jumpMinT <= 0 && !inp.jumpHeld && this.vy < JUMP_CUT_MIN_VY) {
        this.vy *= JUMP_CUT_MULT; this.jumpCutDone = true;
      }
      // [JUMP] asymmetric gravity: lighter rise, apex hang while held, heavier fall
      let g = GRAVITY;
      if (this.vy < -80) g = GRAVITY * RISE_GRAVITY;
      else if (Math.abs(this.vy) <= 80 && inp.jumpHeld && this.jumpActive) g = GRAVITY * APEX_GRAVITY;
      else if (this.vy > 80) g = GRAVITY * FALL_GRAVITY;
      this.vy = Math.min(MAX_FALL, this.vy + g * dt);
    }
    if (this.edgeGrace > 0 && this.onGround && this.vx && !this.dashing && level && !groundWithin(this, level, Math.sign(this.vx), 0.6)) this.vx = 0; // [B] edge grace: don't slide off a ledge
    if (moveX(this, this.vx * dt, level)) this.vx = 0;
    const hit = moveY(this, this.vy * dt, level, !!inp.down);
    if (hit) this.vy = 0;
    if (touchesTile(this, level, SPIKE)) this.hurt(20, -this.facing); // [C] spikes: 1 heart = 20 HP
    if (this.y > level.pixelH + 60) { this.hp = 0; this.alive = false; }
  }
}

// ---------------------------------------------------------------- swarm enemies
// [F] slime blitz tuning (walk/air/leap speeds ~1.5x, faster swarm commitment, eager pounce, less leap/hop hesitation)
const BLITZ = { // [F]
  speedMult: 0.75,     // [BAL] half slime walk/chase speed (was 1.5) // [F] walk speed multiplier (was 1.0); not tied to hitbox size
  detectX: 600,        // [F] was 520
  detectY: 320,        // [F] was 300
  alertTime: 4,        // [F] was 4 s linger after losing sight // [B] blitz trim 6 -> 4 s
  initLeapScale: 0.375,// [F] initial random leapCd rand*0.8 -> rand*0.3
  gapLeapCd: 0.3,      // [F] was 0.7
  gapLeapVx: 345,      // [F] was 230
  pounceRange: 180,    // [F] was 150
  pounceChanceMult: 2.0, // [F] pounce chance multiplier (was 1) // [B] blitz trim 2.75 -> 2.0
  pounceCdMin: 0.6,    // [F] was 1.1
  pounceCdRand: 0.3,   // [F] was 0.6 (post-pounce 0.6-0.9 s)
  pounceVx: 165,       // [BAL] pounce horizontal speed ~0.55x (was 300) // [F] was 200
  hopCd: 0.3,          // [F] wall hop, was 0.8
  airSpeed: 240,       // [F] was 160
  airResponse: 2.5,    // [F] was 1.5
}; // [F]
// [M] the [F] BLITZ tuning above stays the live source for blitz values: copy it onto every
// mob whose behavior profile is 'blitz' (slime, blitz_slime), so tuning BLITZ still works.
(() => { // [M]
  if (!window.MOBS) return;
  for (const id of Object.keys(MOBS)) {
    const d = MOBS[id];
    if (!d || id.startsWith('_')) continue;
    const prof = typeof d.behavior === 'string' ? d.behavior : (d.behavior && d.behavior.profile);
    if (prof === 'blitz' || id === 'blitz_slime') Object.assign(d.behavior = Object.assign({}, MobRegistry.mobBehavior(d)), BLITZ, { profile: 'blitz' });
  }
})(); // [M]
class Enemy {
  constructor(cx, feetY, group, idx, size = 1, gen = 0, hp, mobId) { // [G] optional size/gen/hp for split children // [M] mobId
    this.mobId = mobId || (group && group.mobId) || 'slime'; // [M]
    this.def = window.MobRegistry ? MobRegistry.getMob(this.mobId) : FALLBACK_MOB; // [M]
    this.beh = window.MobRegistry ? MobRegistry.mobBehavior(this.def) : FALLBACK_MOB.behavior; // [M]
    this.diff = (group && group.diff) || {}; // [M] per-floor difficulty scaling from stages.js
    const mst = this.def.stats || {}; // [M]
    this.w = (mst.width || 30) * size; this.h = (mst.height || 26) * size; // [G] // [M]
    this.x = cx - this.w / 2; this.y = feetY - this.h;
    this.vx = 0; this.vy = 0; this.onGround = false;
    this.group = group; this.idx = idx;
    const childSplit = gen > 0 ? (this.def.split || {}) : null; // [M]
    this.hp = hp !== undefined ? hp : (gen > 0 ? (childSplit.hp ?? 1) : (mst.hp ?? 2) + (this.diff.hpBonus || 0)); this.alive = true; // [G] // [M]
    this.gen = gen; this.size = size; // [G]
    this.contactDmg = gen > 0 ? (childSplit.contactDamage ?? 10) : Math.round((mst.contactDamage ?? 20) * (this.diff.damageMult ?? 1)); // [G] // [M]
    // [SCALE] floor scaling matched to the leveled player (curves live in progress.js)
    if (window.Progress && Progress.slimeHpFor) {
      if (gen > 0) this.hp = Progress.slimeChildHp(floor, this.hp);
      else this.hp = Progress.slimeHpFor(floor, this.hp);
      this.contactDmg = Math.round(this.contactDmg * Progress.slimeAtkMult(floor));
    }
    this.leapCd = Math.random() * (this.beh.leapCdInitMax ?? 0.8); // [M]
    this.hitFlash = 0;
    this.anim = Math.random() * 10;
    this.facing = -1;
    this.awake = false;
    this.touchCd = 0;
  }
  get cx() { return this.x + this.w / 2; }
}
// [M] used only if mobs.js failed to load: the original slime values
const FALLBACK_MOB = { stats: { hp: 2, contactDamage: 20, touchCooldown: 0.8, speed: 95, speedVariance: 12, speedVariants: 3 }, // [M]
  behavior: { speedMult: 0.75, detectX: 600, detectY: 320, alertTime: 4, initLeapScale: 0.375, leapCdInitMax: 0.8, gapLeapCd: 0.3, gapLeapVx: 345, gapLeapVy: -560, pounceRange: 180, pounceChanceMult: 2.0, pounceCdMin: 0.6, pounceCdRand: 0.3, pounceVx: 165, pounceVyUp: -720, pounceVy: -520, hopCd: 0.3, hopVy: -640, airSpeed: 240, airResponse: 2.5 }, // [M]
  split: { count: 2, size: 0.5, hp: 1, contactDamage: 10, shards: 0, hopVx: 130, hopVy: -300, grace: 0.3 }, drops: { shards: 1 } }; // [M]
// [NAV] platform-smart chase: when the player is lower, walk to the nearest edge with a safe landing
// [NAV] (or drop through a one-way platform) instead of hopping on top. Re-planned every NAV_REPLAN s by a short tile scan.
const NAV_REPLAN = 0.4, NAV_SAFE_FALL = 6, NAV_SCAN = 10; // [NAV]
function navLanding(level, tx, ty) { // [NAV] first standable row below ty in column tx within a safe fall; -1 = pit / too deep
  for (let r = ty + 1; r <= ty + NAV_SAFE_FALL; r++) { const t = level.tile(tx, r); if (t === SOLID || t === ONEWAY) return r; } // [NAV]
  return -1; // [NAV]
} // [NAV]
function navScan(m, level, feetRow, tx, s) { // [NAV] walk the surface in direction s: {x} safe edge, 'pit', or null (wall / no edge)
  for (let k = 1; k <= NAV_SCAN; k++) { // [NAV]
    const c = tx + s * k; // [NAV]
    if (level.solid(c, feetRow - 1)) return null; // [NAV] wall
    const t = level.tile(c, feetRow); // [NAV]
    if (t === SOLID || t === ONEWAY) continue; // [NAV] still on the surface
    if (navLanding(level, c, feetRow) < 0) return 'pit'; // [NAV] never walk off over a pit
    return { x: (c + 0.5) * TILE + s * TILE * 0.2, k }; // [NAV]
  } // [NAV]
  return null; // [NAV]
} // [NAV]
function navPlan(m, level, player) { // [NAV]
  m.navMode = null; m.navX = null; // [NAV]
  const feetRow = Math.floor((m.y + m.h + 2) / TILE); // [NAV] row the slime stands on
  const pRow = Math.floor((player.y + player.h + 2) / TILE); // [NAV]
  if (pRow <= feetRow) return; // [NAV] player level or above: existing chase / climbing
  m.navDepth = pRow - feetRow; // [NAV]
  const tx = Math.floor(m.cx / TILE); // [NAV]
  const c0 = Math.floor(m.x / TILE), c1 = Math.floor((m.x + m.w - 0.01) / TILE); // [NAV]
  let oneway = true; // [NAV] drop straight through a one-way platform when every footprint column lands safely
  for (let c = c0; c <= c1; c++) { const t = level.tile(c, feetRow); if (t === SOLID || (t !== ONEWAY && t !== EMPTY) || navLanding(level, c, feetRow) < 0) oneway = false; } // [NAV]
  if (oneway && level.tile(tx, feetRow) === ONEWAY) { m.navMode = 'drop'; m.navDropT = 0.18; return; } // [NAV]
  const adx = player.cx - m.cx, toward = adx >= 0 ? 1 : -1; // [NAV]
  const a = navScan(m, level, feetRow, tx, toward); // [NAV]
  if (a === 'pit' && Math.abs(adx) > TILE * 4) return; // [NAV] player is across a pit: keep the existing gap leap
  let best = (a && a !== 'pit') ? { x: a.x, cost: a.k } : null; // [NAV]
  if (Math.abs(adx) < TILE * 4 || !best) { // [NAV] player roughly underneath, or no way down toward him: try the far edge too
    const b = navScan(m, level, feetRow, tx, -toward); // [NAV]
    if (b && b !== 'pit' && (!best || b.k + 1 < best.cost)) best = { x: b.x, cost: b.k + 1 }; // [NAV]
  } // [NAV]
  if (best) { m.navMode = 'edge'; m.navX = best.x; } // [NAV]
  else m.navMode = 'hold'; // [NAV] no safe way down: follow along the surface, never leap off
} // [NAV]
class Swarm {
  constructor(points, mobId, diff) { // [M] mob type + floor difficulty
    this.mobId = mobId || 'slime'; this.diff = diff || {}; // [M]
    this.members = points.map((p, i) => new Enemy(p[0], p[1], this, i));
    this.alert = 0;
  }
  get aliveMembers() { return this.members.filter(m => m.alive); }
  update(dt, level, player) {
    const alive = this.aliveMembers;
    const n = alive.length;
    // group alert: if any member sees the player, the whole swarm joins the chase
    let sees = false;
    let alertT = 0; // [M]
    for (const m of alive) if (Math.abs(m.cx - player.cx) < m.beh.detectX && Math.abs(m.y - player.y) < m.beh.detectY) { sees = true; alertT = Math.max(alertT, m.beh.alertTime); } // [F] // [M] from mobs.js
    if (sees) this.alert = alertT; // [F] // [M]
    else this.alert = Math.max(0, this.alert - dt);
    alive.forEach((m, i) => {
      m.anim += dt * 6;
      if (!m.blitzInit) { m.blitzInit = true; m.leapCd *= (m.beh.initLeapScale ?? 1); } // [F] shorter start hesitation // [M]
      m.leapCd = Math.max(0, m.leapCd - dt);
      m.hitFlash = Math.max(0, m.hitFlash - dt);
      m.touchCd = Math.max(0, m.touchCd - dt);
      if (m.daze > 0) { // [B] dazed by a bomb: no chase, pounce, hop or steering; friction + gravity only
        m.pouncing = false; // [C] a dazed slime is not attacking
        m.daze = Math.max(0, m.daze - dt);
        if (m.onGround) m.vx -= m.vx * Math.min(1, dt * 6);
        m.vy = Math.min(MAX_FALL, m.vy + GRAVITY * dt);
        if (moveX(m, m.vx * dt, level)) m.vx = 0;
        if (moveY(m, m.vy * dt, level, false)) m.vy = 0;
        if (m.y > level.pixelH + 80) m.alive = false;
        return; // [B] (inside forEach callback)
      }
      const chasing = this.alert > 0;
      if (chasing) { m.navT = (m.navT ?? Math.random() * NAV_REPLAN) - dt; if (m.navT <= 0 && m.onGround) { m.navT = NAV_REPLAN; navPlan(m, level, player); } } // [NAV]
      else m.navMode = null; // [NAV]
      const nav = chasing ? m.navMode : null; // [NAV] 'edge' | 'drop' | 'hold' | null
      // formation slot: spread around the player so the swarm surrounds rather than stacks
      const slot = (i - (n - 1) / 2) * 40;
      let targetX = nav === 'edge' ? m.navX : nav === 'drop' ? m.cx : (chasing ? player.cx + slot : m.cx); // [NAV]
      let dir = 0;
      const dx = targetX - m.cx;
      if (chasing && Math.abs(dx) > 10) dir = dx > 0 ? 1 : -1;
      if (dir) m.facing = dir;
      const mst = m.def.stats || {}; // [M]
      const speed = ((mst.speed ?? 95) + (m.idx % (mst.speedVariants || 3)) * (mst.speedVariance ?? 12)) * m.beh.speedMult * (m.diff.speedMult ?? 1); // [F] // [M]
      if (m.onGround) {
        if (dir && !groundAhead(m, level, dir) ) {
          // gap or ledge ahead: leap across toward the player if chasing, otherwise stop
          if (nav === 'edge') m.vx = dir * speed; // [NAV] walk off the planned safe edge (no leap)
          else if (nav === 'hold') m.vx = 0; // [NAV] no safe landing: stop at the edge
          else if (chasing && m.leapCd <= 0) { m.vy = m.beh.gapLeapVy ?? -560; m.vx = dir * m.beh.gapLeapVx; m.leapCd = m.beh.gapLeapCd; /* [F] */ m.onGround = false; }
          else m.vx = 0;
        } else {
          m.vx = dir * speed;
        }
        // leap up toward a player who is above, or pounce when close
        if ((chasing && m.leapCd <= 0 && dir !== 0 || (chasing && m.leapCd <= 0)) && !(nav && m.navDepth >= 2)) { // [NAV] no hopping on top while the player is below
          const above = player.y + player.h < m.y - 30;
          const close = Math.abs(player.cx - m.cx) < m.beh.pounceRange; // [F] // [M]
          if ((above && close) || (close && Math.random() < 0.9 * dt * 1.2 * m.beh.pounceChanceMult)) { // [F]
            m.vy = above ? (m.beh.pounceVyUp ?? -720) : (m.beh.pounceVy ?? -520); // [M]
            m.vx = Math.sign(player.cx - m.cx || 1) * m.beh.pounceVx; // [F] // [M]
            m.leapCd = m.beh.pounceCdMin + Math.random() * m.beh.pounceCdRand; // [F] // [M]
            m.onGround = false;
            m.pouncing = true; // [C] pounce/lunge launched: this slime is now attacking until it lands
          }
        }
      } else {
        // air control toward target
        if (chasing) { const airS = m.pouncing ? m.beh.airSpeed * 0.5 : m.beh.airSpeed; m.vx += (Math.sign(dx) * airS - m.vx) * Math.min(1, dt * m.beh.airResponse); } // [F] // [M] // [BAL] pounces steer toward half air speed; gap leaps keep full air speed so pits are cleared
      }
      // separation from group mates
      for (const o of alive) {
        if (o === m) continue;
        const d = m.cx - o.cx;
        if (Math.abs(d) < 30 && Math.abs(m.y - o.y) < 30) m.vx += (d >= 0 ? 1 : -1) * 90 * dt * 8;
      }
      if (window.SlimeAnim) SlimeAnim.patrol(m, dt, level, chasing, groundAhead); // [ANIM-PATROL] lazy wander while not alert
      m.vy = Math.min(MAX_FALL, m.vy + GRAVITY * dt);
      const blocked = moveX(m, m.vx * dt, level);
      if (blocked) {
        if (m.onGround && chasing && m.leapCd <= 0 && !nav) { m.vy = m.beh.hopVy ?? -640; m.leapCd = m.beh.hopCd; } // hop over obstacles [F] // [M]
        m.vx = 0;
      }
      m.navDropT = Math.max(0, (m.navDropT || 0) - dt); // [NAV]
      const hit = moveY(m, m.vy * dt, level, m.navDropT > 0); // [NAV] drop through the one-way platform briefly
      if (hit) m.vy = 0;
      if (m.onGround) m.pouncing = false; // [C] pounce ends on landing
      if (m.onGround && m.navAir) m.navT = 0; // [NAV] just landed: re-plan right away
      m.navAir = !m.onGround; // [NAV]
      if (m.y > level.pixelH + 80) m.alive = false;
    });
  }
}

// ---------------------------------------------------------------- meta progression
const META_KEY = 'swarmDepths.meta.v1';
const UPGRADES = [
  { key: 'vitality',  name: 'Vitality',   desc: '+20 max HP',           max: 5, base: 8 }, // [C] was '+1 max HP'
  { key: 'swiftness', name: 'Swiftness',  desc: '+6% run speed',       max: 4, base: 6 },
  { key: 'spring',    name: 'Spring',     desc: '+5% jump height',     max: 4, base: 6 },
  { key: 'dash',      name: 'Dash Master', desc: '-12% dash cooldown', max: 3, base: 10 },
];
function loadMeta() {
  let m = {};
  try { m = JSON.parse(localStorage.getItem(META_KEY) || '{}') || {}; } catch (e) { m = {}; }
  const meta = { shards: m.shards | 0, vitality: m.vitality | 0, swiftness: m.swiftness | 0, spring: m.spring | 0, dash: m.dash | 0,
    runs: m.runs | 0, bestFloor: m.bestFloor | 0, totalKills: m.totalKills | 0 };
  for (const k in m) if (!(k in meta)) meta[k] = m[k]; // [HUB] keep hub fields (Trainer/Blacksmith ranks, cosmetics)
  return meta;
}
function saveMeta() { try { localStorage.setItem(META_KEY, JSON.stringify(meta)); } catch (e) { /* storage unavailable */ } }
function upgradeCost(u) { return u.base + (meta[u.key] || 0) * Math.ceil(u.base * 0.75); }
let meta = loadMeta();

// ---------------------------------------------------------------- particles
let particles = [];
function spawnParticles(x, y, color, n) {
  for (let i = 0; i < n; i++) particles.push({ x, y, vx: (Math.random() - 0.5) * 260, vy: -Math.random() * 220, life: 0.5 + Math.random() * 0.3, color });
}
let floaters = [];
function floater(x, y, text, color) { floaters.push({ x, y, text, color, life: 1.4 }); }

// ---------------------------------------------------------------- input
const keys = {};
const pressed = {};
window.addEventListener('keydown', e => {
  if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', ' ', 'Spacebar', 'Tab'].includes(e.key)) e.preventDefault();
  const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
  if (!keys[k]) pressed[k] = true;
  keys[k] = true;
  if (k === 'Enter' || k === ' ') pressed.start = true;
});
window.addEventListener('keyup', e => { const k = e.key.length === 1 ? e.key.toLowerCase() : e.key; keys[k] = false; });
window.addEventListener('blur', () => { for (const k in keys) keys[k] = false; });
function consume(k) { const v = !!pressed[k]; pressed[k] = false; return v; }

// gamepad edge detection
const padPrev = {};
function gamepadState() {
  const out = { move: 0, jump: false, jumpHeld: false, dash: false, down: false, start: false, attack: false, swap: false, any: false };
  const pads = navigator.getGamepads ? navigator.getGamepads() : [];
  for (const gp of pads) {
    if (!gp) continue;
    const ax = gp.axes[0] || 0;
    if (Math.abs(ax) > 0.25) out.move = ax;
    if (gp.buttons[14] && gp.buttons[14].pressed) out.move = -1;
    if (gp.buttons[15] && gp.buttons[15].pressed) out.move = 1;
    const b = i => !!(gp.buttons[i] && gp.buttons[i].pressed);
    out.jumpHeld = out.jumpHeld || b(0);
    const edges = { jump: b(0), dash: b(1) || b(2), start: b(9) || b(0), attack: b(3), swap: b(4) || b(5) };
    for (const k in edges) { if (edges[k] && !padPrev[k]) out[k] = true; padPrev[k] = edges[k]; }
    out.down = out.down || b(13);
  }
  return out;
}

// touch controls
let touchMode = false;
const touch = { joyId: null, joyOX: 0, joyOY: 0, joyDX: 0, joyDY: 0, move: 0, down: false,
  buttons: { jump: { x: 0, y: 0, r: 46, held: false }, dash: { x: 0, y: 0, r: 38, held: false },
             attack: { x: 0, y: 0, r: 40, held: false }, swap: { x: 0, y: 0, r: 26, held: false } },
  jumpPressed: false, dashPressed: false, attackPressed: false, swapPressed: false, pointers: {} };
// [FIT] safe-area insets (notch / Dynamic Island / home bar) in virtual px, supplied by fit.js
function safeIns() { const s = window.SwarmSafe || {}; return { l: s.l || 0, r: s.r || 0, t: s.t || 0, b: s.b || 0 }; }
function layoutTouch() {
  const si = safeIns();
  touch.buttons.jump.x = VW - 90 - si.r; touch.buttons.jump.y = VH - 100 - si.b;
  touch.buttons.dash.x = VW - 190 - si.r; touch.buttons.dash.y = VH - 70 - si.b;
  touch.buttons.attack.x = VW - 110 - si.r; touch.buttons.attack.y = VH - 205 - si.b;
  touch.buttons.swap.x = VW - 215 - si.r; touch.buttons.swap.y = VH - 175 - si.b;
}
// [FIT] called by fit.js when the visible aspect ratio changes (live rotation)
function setVirtualWidth(w) {
  w = Math.max(960, Math.min(1400, w || 960));
  if (Math.abs(w - VW) >= 0.01) VW = w;
  layoutTouch(); // also re-runs when safe-area insets change
}
layoutTouch();
function toVirtual(clientX, clientY) {
  const r = canvas.getBoundingClientRect();
  return { x: (clientX - r.left) / r.width * VW, y: (clientY - r.top) / r.height * VH };
}
function enableTouch() { if (!touchMode) { touchMode = true; } }
const coarse = window.matchMedia && (window.matchMedia('(pointer: coarse)').matches || window.matchMedia('(any-pointer: coarse)').matches);
if (coarse || (navigator.maxTouchPoints > 0 && /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent))) enableTouch();
if (new URLSearchParams(location.search).get('touch') === '1') enableTouch();

const uiButtons = []; // clickable UI rects for menu screens: {x,y,w,h,action}
function uiHit(p) {
  for (const b of uiButtons) if (p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h) return b;
  return null;
}
function pointerDown(id, p) {
  if (window.SwarmHub && SwarmHub.pointerDown(id, p)) return; // [HUB] hub touch controls / modals
  const ub = uiHit(p);
  if (ub) { ub.action(); return; }
  if (state !== 'play') { pressed.start = true; return; }
  if (!touchMode) {
    // mouse click on PC attacks with the equipped weapon
    if (player && player.weapons.length) mouseAttack = true;
    return;
  }
  const names = ['jump', 'dash'];
  if (player && player.weapons.length) names.push('attack');
  if (player && player.weapons.length > 1) names.push('swap');
  for (const name of names) {
    const b = touch.buttons[name];
    if (Math.hypot(p.x - b.x, p.y - b.y) <= b.r + 10) {
      b.held = true; touch.pointers[id] = name;
      if (name === 'jump') touch.jumpPressed = true;
      else if (name === 'dash') touch.dashPressed = true;
      else if (name === 'attack') touch.attackPressed = true;
      else if (name === 'swap') touch.swapPressed = true;
      return;
    }
  }
  if (p.x < VW * 0.45 && touch.joyId === null) {
    touch.joyId = id; touch.joyOX = p.x; touch.joyOY = p.y; touch.joyDX = 0; touch.joyDY = 0;
    touch.pointers[id] = 'joy';
  }
}
function pointerMove(id, p) {
  if (window.SwarmHub && SwarmHub.pointerMove(id, p)) return; // [HUB]
  if (touch.pointers[id] === 'joy') {
    touch.joyDX = p.x - touch.joyOX; touch.joyDY = p.y - touch.joyOY;
    const R = 60;
    touch.move = Math.max(-1, Math.min(1, touch.joyDX / R));
    if (Math.abs(touch.move) < 0.18) touch.move = 0;
    touch.down = touch.joyDY > R * 0.7;
  }
}
function pointerUp(id) {
  if (window.SwarmHub && SwarmHub.pointerUp(id)) return; // [HUB]
  const what = touch.pointers[id];
  delete touch.pointers[id];
  if (what === 'joy') { touch.joyId = null; touch.move = 0; touch.down = false; touch.joyDX = touch.joyDY = 0; }
  else if (what) touch.buttons[what].held = false;
}
if (window.PointerEvent) {
  canvas.addEventListener('pointerdown', e => {
    if (e.pointerType === 'touch' || e.pointerType === 'pen') enableTouch();
    e.preventDefault();
    pointerDown(e.pointerId, toVirtual(e.clientX, e.clientY));
    // [JUMP] keep a touch that claimed a button / joystick routed to the canvas even if the thumb slides off
    if ((e.pointerType === 'touch' || e.pointerType === 'pen') && touch.pointers[e.pointerId]) { try { canvas.setPointerCapture?.(e.pointerId); } catch (err) { /* capture unsupported */ } }
  });
  canvas.addEventListener('pointermove', e => pointerMove(e.pointerId, toVirtual(e.clientX, e.clientY)));
  const up = e => pointerUp(e.pointerId);
  canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up);
  // [JUMP] a captured touch sliding off the canvas is still held; only a real release ends it
  canvas.addEventListener('pointerleave', e => { let cap = false; try { cap = !!canvas.hasPointerCapture?.(e.pointerId); } catch (err) { cap = false; } if (!cap) pointerUp(e.pointerId); });
} else {
  canvas.addEventListener('touchstart', e => { enableTouch(); e.preventDefault(); for (const t of e.changedTouches) pointerDown('t' + t.identifier, toVirtual(t.clientX, t.clientY)); }, { passive: false });
  canvas.addEventListener('touchmove', e => { e.preventDefault(); for (const t of e.changedTouches) pointerMove('t' + t.identifier, toVirtual(t.clientX, t.clientY)); }, { passive: false });
  canvas.addEventListener('touchend', e => { for (const t of e.changedTouches) pointerUp('t' + t.identifier); });
  canvas.addEventListener('mousedown', e => pointerDown('m', toVirtual(e.clientX, e.clientY)));
}

// ---------------------------------------------------------------- game state
let state = 'menu'; // menu | play | dead | clear
let level = null, player = null, swarms = [], floor = 1, runSeed = 0;
let runShards = 0, runKills = 0, runTime = 0, floorsCleared = 0;
let camX = 0, camY = 0;
let message = '', messageT = 0;
let shake = 0;
let menuSel = 0;
let lastSummary = null;
let projectiles = [];
let saw = null; // [A] saw-throw: null = saw is in hand
let mouseAttack = false;

function showMessage(t) { message = t; messageT = 2.2; }

// [M] debug/testing: ?floor=N starts every new run on floor N (clamped to the stage count)
let startFloorM = 1; // [M]
try { // [M]
  const q = parseInt(new URLSearchParams(location.search).get('floor'), 10);
  if (q >= 1) startFloorM = window.STAGES ? Math.min(q, STAGES.count) : q;
} catch (e) { /* no URL */ }
function startRun(seed) {
  runSeed = seed !== undefined ? seed >>> 0 : (Math.random() * 0xFFFFFFFF) >>> 0;
  floor = startFloorM; runShards = 0; runKills = 0; runTime = 0; floorsCleared = 0; // [M] ?floor=N
  meta.runs++; saveMeta();
  if (window.ItemDrops) ItemDrops.reset(); // [H] item drops
  loadFloor(true);
  if (window.Progress) Progress.newRun(); // [PROG] LV 1, 0 shield, Common Saw only
  if (window.Inventory) Inventory.onNewRun(); // [INV] fresh bag (1 Health Potion)
  if (window.SwarmHub) SwarmHub.onRunStart(true); // [HUB] apply Blacksmith / Trainer meta ranks

  state = 'play';
  if (window.Music) Music.runStart(floor); // [S] music: title track -> this floor's battle track
}
function loadFloor(freshPlayer) {
  level = new Level(runSeed, floor);
  const old = player;
  player = new Player(level.spawnX, level.spawnFeetY, meta);
  if (!freshPlayer && old) {
    player.maxHp = old.maxHp; player.hp = Math.min(player.maxHp, old.hp + 20); // [C] floor-clear heal: 1 heart = 20 HP
    player.hasDoubleJump = old.hasDoubleJump; player.taken = old.taken.slice();
    player.weapons = old.weapons.slice(); player.weapon = old.weapon;
    if (window.Progress) Progress.restore(old, player); // [PROG]
  }
  if (window.Progress) { Progress.carry(player, player); Progress.placeChests(level, floor, () => level.rng.next()); } // [PROG] 1-2 chests
  swarms = level.swarmSpawns.map(g => new Swarm(g, g.mob, level.stage && level.stage.difficulty)); // [M]
  if (window.Progress && Progress.onFloorStart) Progress.onFloorStart(floor); // [PROG] boss every 5 floors, after swarms exist
  particles = []; floaters = []; projectiles = []; saw = null; // [A] saw-throw
  if (window.DamageNumbers) DamageNumbers.clear(); // [B]
  camX = 0; camY = level.pixelH - VH;
  if (window.SwarmHub) SwarmHub.onRunStart(false); // [HUB] re-apply meta ranks on later floors
  showMessage('Floor ' + floor + '  -  seed ' + runSeed);
  exitUnlocked = aliveMobCount() === 0; exitLockMsgT = 0; // [GATE] a floor that starts with no mobs is open right away
}
function endRun(victory) {
  victory = !!victory; // [M]
  const earned = runShards + floorsCleared * 5 + Math.floor(runTime / 20);
  meta.shards += earned;
  meta.bestFloor = Math.max(meta.bestFloor, floor);
  meta.totalKills += runKills;
  saveMeta();
  lastSummary = { earned, floor, kills: runKills, victory };
  state = victory ? 'menu' : 'dead'; // [L] floor 12 clear loops back to the title screen (stand-in hub), no win screen
  if (window.Music) Music.title(); // [S] music: death / floor 12 clear -> title track
}
function buyUpgrade(i) {
  const u = UPGRADES[i];
  const cost = upgradeCost(u);
  if ((meta[u.key] || 0) >= u.max || meta.shards < cost) return false;
  meta.shards -= cost; meta[u.key] = (meta[u.key] || 0) + 1; saveMeta();
  return true;
}

// ---------------------------------------------------------------- weapons
// [B] bomb blast: push the slime radially away from the blast point (strong vx + small hop) and daze it.
// Values come from the mob's bombReaction in mobs.js (fallbacks below).
function dazeSlime(m, cx, cy) { // [B]
  const br = (m.def && m.def.bombReaction) || {};
  const kb = br.knockback ?? 420, hop = br.hop ?? -280, daze = br.dazeTime ?? 0.6;
  let dx = m.cx - cx, dy = (m.y + m.h / 2) - cy;
  const len = Math.hypot(dx, dy);
  if (len < 1) { dx = m.facing || 1; dy = 0; }
  const sx = len < 1 ? Math.sign(dx) || 1 : dx / len;
  m.vx = sx * kb;
  m.vy = Math.min(m.vy, hop + Math.min(0, len < 1 ? 0 : dy / len) * 120);
  m.onGround = false;
  m.daze = Math.max(m.daze || 0, daze);
}
function damageEnemy(m, dmg, knockDir) {
  if (!m.alive) return;
  if (window.SwarmHub) dmg = SwarmHub.scaleDamage(dmg); // [HUB] Might + Blacksmith weapon power
  m.hp -= dmg; m.hitFlash = 0.15;
  if (window.DamageNumbers) DamageNumbers.spawn(m.cx, m.y, dmg); // [B]
  m.vx += knockDir * 180;
  if (m.hp <= 0) killEnemy(m);
  else { spawnParticles(m.cx, m.y + m.h / 2, '#ffffff', 4); }
}
function slashRect(p) {
  const reach = 62;
  const x = p.slashDir > 0 ? p.x + p.w - 6 : p.x + 6 - reach;
  return { x, y: p.y - 8, w: reach, h: p.h + 14 };
}
function updateWeapons(dt, inp) {
  const p = player;
  if (!p.alive) return;
  if (inp.swapPressed && (window.Inventory ? Inventory.swapHands() : p.switchWeapon())) showMessage('Switched to ' + WEAPONS[p.weapon].name); // [INV] Q/Tab swaps Right/Left hand
  if (inp.aimShot && window.AimHold) AimHold.beginShot(inp.aimShot); // [AIM] aimed release carries its direction
  if ((inp.attackPressed || inp.aimShot) && p.weapon && p.attackCd <= 0) { // [AIM]
    p.attacks++;
    p.attackCd = WEAPONS[p.weapon].cooldown;
    if (window.Progress) p.attackCd = (p.weapon === 'blade' || p.weapon === 'bomb') ? (WEAPONS[p.weapon].cooldown / Progress.rateMult()) * Progress.rarityRate(p.weapon) : Progress.cooldown(p.weapon); // [PROG] rarity + LV attack rate
    if (window.Progress && Progress.isCustom(p.weapon)) { // [PROG] staffs / dagger / shuriken / hammer / short sword
      Progress.onAttack(p.weapon, (inp.aimShot && inp.aimShot.aim) || null);
    } else
    if (p.weapon === 'blade') {
      // [A] saw-throw: start the wind-up; the saw leaves the hand when it ends.
      // While the saw is out (or winding up) it cannot be thrown again.
      if (!saw) { saw = { phase: 'windup', t: SAW_WINDUP, dir: p.facing, spin: 0, hit: false, trail: [], aim: (inp.aimShot && inp.aimShot.aim) || null }; p.sawWindup = SAW_WINDUP; } // [AIM] aim vector or null (forward)
      else p.attackCd = 0;
    } else {
      // [E] bomb throw: start a wind-up (same length as the saw); the bomb leaves the hand when it ends.
      if (!(p.bombWindup > 0)) { p.bombWindup = BOMB_WINDUP; p.bombDir = p.facing; p.bombAim = (inp.aimShot && inp.aimShot.aim) || null; } // [AIM]
      else p.attackCd = 0;
    }
  }
  if (window.AimHold) AimHold.endShot(); // [AIM]
  updateSaw(dt); // [A] saw-throw
  // thrown bombs
  // [E] bomb throw -----------------------------------------------------
  // Wind-up countdown, then release a lobbed, spinning bomb.
  if (p.bombWindup > 0) {
    p.bombWindup = Math.max(0, p.bombWindup - dt);
    if (p.bombWindup === 0) {
      const dir = p.bombDir || p.facing;
      if (p.bombAim) { // [AIM] aimed bomb: launch speed (|BOMB_VX|,|BOMB_VY|) along the aim vector, same gravity/arc
        const ba = p.bombAim, bspd = Math.hypot(BOMB_VX, BOMB_VY), boff = Math.max(p.w, 24) * 0.5;
        const bdir = Math.abs(ba.x) > 0.05 ? (ba.x > 0 ? 1 : -1) : dir;
        projectiles.push({ x: p.cx + ba.x * boff - 11, y: p.cy + ba.y * boff - 11, w: 22, h: 22,
          vx: ba.x * bspd + p.vx * 0.3, vy: ba.y * bspd, dir: bdir, spin: 0, alive: true, fuse: 2.2 });
        p.bombAim = null;
      } else // [AIM]
      projectiles.push({ x: p.cx + dir * 16 - 11, y: p.y + p.h * 0.5 - 14, w: 22, h: 22,
        vx: dir * BOMB_VX + p.vx * 0.3, vy: BOMB_VY, dir, spin: 0, alive: true, fuse: 2.2 });
      p.throwTimer = 0.5; // hides the hand bomb briefly; a fresh one shows once the 0.6 s cooldown ends
    }
  }
  for (const x of explosions) x.t += dt;
  explosions = explosions.filter(x => x.t < x.life);
  // [E] end (constants/helpers continue below)
  for (const b of projectiles) {
    if (!b.alive) continue;
    b.spin += dt * 10 * b.dir;
    b.fuse -= dt;
    b.vy = Math.min(MAX_FALL, b.vy + BOMB_GRAVITY * dt); // [E] heavier arc
    // horizontal
    b.x += b.vx * dt;
    const tx0 = Math.floor(b.x / TILE), tx1 = Math.floor((b.x + b.w - 0.01) / TILE);
    const ty0 = Math.floor(b.y / TILE), ty1 = Math.floor((b.y + b.h - 0.01) / TILE);
    let wall = false;
    for (let ty = ty0; ty <= ty1; ty++) for (let tx = tx0; tx <= tx1; tx++) if (level.solid(tx, ty)) wall = true;
    // vertical
    if (!wall) {
      b.y += b.vy * dt;
      const ax0 = Math.floor(b.x / TILE), ax1 = Math.floor((b.x + b.w - 0.01) / TILE);
      const ay0 = Math.floor(b.y / TILE), ay1 = Math.floor((b.y + b.h - 0.01) / TILE);
      for (let ty = ay0; ty <= ay1; ty++) for (let tx = ax0; tx <= ax1; tx++) {
        const t = level.tile(tx, ty);
        if (t === SOLID || (t === ONEWAY && b.vy > 0)) wall = true;
      }
    }
    let hitEnemy = false;
    for (const s of swarms) for (const m of s.members) {
      if (m.alive && overlap({ x: b.x - 4, y: b.y - 4, w: b.w + 8, h: b.h + 8 }, m)) { hitEnemy = true; } // [E] direct hit detonates; damage is area
    }
    if (wall || hitEnemy || b.fuse <= 0 || b.y > level.pixelH + 40) {
      b.alive = false;
      // [E] detonate on slime, ground, wall, platform or fuse timeout
      if (b.y <= level.pixelH + 40) explodeBomb(b.x + b.w / 2, b.y + b.h / 2);
    }
  }
  projectiles = projectiles.filter(b => b.alive);
}
// [E] bomb throw ------------------------------------------------------
// The Bomb is thrown with the same wind-up as the Saw Blade, then lobs forward
// in a spinning arc with its lit fuse. It detonates on a slime, the ground, a
// wall or a platform (or when the fuse runs out) and damages every slime in a
// radius around the blast through damageEnemy (so floating damage numbers show).
// It never hurts the player. A fresh bomb appears in the hand after the cooldown.
const BOMB_WINDUP = 0.15;   // seconds, matches SAW_WINDUP
const BOMB_VX = 360;       // forward speed
const BOMB_VY = -380;      // upward launch speed
const BOMB_GRAVITY = 1100; // lands ~5 tiles ahead on flat ground
const BOMB_BLAST_R = 1.75 * TILE; // area-damage radius
const BOMB_DMG = 2;        // direct-hit-level damage across the blast
let explosions = [];
function explodeBomb(cx, cy) {
  if (window.SFX) SFX.play('bombBoom'); // [X2] boom on every bomb detonation
  explosions.push({ x: cx, y: cy, t: 0, life: 0.38 });
  spawnParticles(cx, cy, '#ffb347', 18);
  spawnParticles(cx, cy, '#ff6a2a', 14);
  spawnParticles(cx, cy - 6, '#ffe27a', 10);
  spawnParticles(cx, cy, '#5a4a55', 8);
  shake = Math.max(shake, 0.22);
  // snapshot first: slimes killed here may split ([G]) and push children, which this same blast should not also hit
  const targets = [];
  for (const s of swarms) for (const m of s.members) targets.push(m);
  for (const m of targets) {
    if (!m.alive) continue;
    const mx = m.cx, my = m.y + m.h / 2;
    const d = Math.hypot(mx - cx, my - cy);
    if (d <= BOMB_BLAST_R * (window.Progress ? Progress.bombBlastMult() : 1) + Math.max(m.w, m.h) / 2) { // [PROG]
      damageEnemy(m, window.Progress ? Math.round(Progress.bombDamage() * 10) / 10 : BOMB_DMG, mx < cx ? -1 : 1); // [PROG]
      if (m.alive) dazeSlime(m, cx, cy); // [B] survivors are blasted away and dazed
    }
  }
}
function drawExplosions() {
  for (const x of explosions) {
    const k = x.t / x.life, sx = x.x - camX, sy = x.y - camY;
    const r = 10 + (BOMB_BLAST_R - 4) * (1 - Math.pow(1 - k, 2));
    ctx.save();
    // fireball flash that shrinks
    ctx.globalAlpha = Math.max(0, 1 - k * 1.6) * 0.9;
    ctx.fillStyle = '#ffd35a'; ctx.beginPath(); ctx.arc(sx, sy, r * 0.62, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#fff6c8'; ctx.beginPath(); ctx.arc(sx, sy, r * 0.32, 0, Math.PI * 2); ctx.fill();
    // expanding blast ring marking the damage radius
    ctx.globalAlpha = Math.max(0, 1 - k);
    ctx.strokeStyle = '#ff8a2a'; ctx.lineWidth = 6 * (1 - k) + 1;
    ctx.beginPath(); ctx.arc(sx, sy, r, 0, Math.PI * 2); ctx.stroke();
    ctx.strokeStyle = '#ffe9a0'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(sx, sy, r * 0.86, 0, Math.PI * 2); ctx.stroke();
    ctx.restore();
  }
}
// [E] end bomb throw --------------------------------------------------
// [A] saw-throw ------------------------------------------------------
// The Saw Blade is thrown: short wind-up (held saw pulls back), then the saw
// flies forward spinning, damages the first slime it hits, and returns to the
// hand like a boomerang. The hand is empty while it is out.
const SAW_WINDUP = 0.15;
const SAW_SPEED = 560;
const SAW_RANGE = 300;
const SAW_RETURN_SPEED = 640;
function sawInHand() { return !saw || saw.phase === 'windup'; }
function sawHitsWall(b) {
  const tx0 = Math.floor(b.x / TILE), tx1 = Math.floor((b.x + b.w - 0.01) / TILE);
  const ty0 = Math.floor(b.y / TILE), ty1 = Math.floor((b.y + b.h - 0.01) / TILE);
  for (let ty = ty0; ty <= ty1; ty++) for (let tx = tx0; tx <= tx1; tx++) if (level.solid(tx, ty)) return true;
  return false;
}
function updateSaw(dt) {
  const p = player;
  if (!p.alive) { saw = null; return; }
  if (!saw) return;
  if (saw.phase === 'windup') {
    saw.t -= dt;
    if (saw.t <= 0) {
      const dir = saw.dir;
      const sa = saw.aim; // [AIM]
      saw = { phase: 'out', dir, x: p.cx + dir * 16 - 14, y: p.y + p.h * 0.5 - 14, w: 28, h: 28,
              spin: 0, traveled: 0, hit: false, trail: [] };
      if (sa) { // [AIM] aimed saw: leaves the hand along the aim vector
        saw.ax = sa.x; saw.ay = sa.y; saw.aimed = true;
        saw.dir = Math.abs(sa.x) > 0.05 ? (sa.x > 0 ? 1 : -1) : dir;
        const soff = Math.max(p.w, 24) * 0.5;
        saw.x = p.cx + sa.x * soff - 14; saw.y = p.cy + sa.y * soff - 14;
      }
      if (window.SFX) SFX.play('sawWhoosh'); // [X2] whoosh when the saw leaves the hand (throw only, not the return)
    }
    return;
  }
  saw.spin += dt * 24 * saw.dir;
  saw.trail.push([saw.x + saw.w / 2, saw.y + saw.h / 2]);
  if (saw.trail.length > 7) saw.trail.shift();
  if (saw.phase === 'out') {
    const step = (window.Progress ? Progress.sawSpeed() : SAW_SPEED) * dt; // [PROG]
    const aimMove = !!(saw.aimed && window.AimHold); // [AIM]
    if (aimMove) { if (AimHold.moveSaw(saw, step, sawHitsWall) === 'wall') saw.aimWall = true; } // [AIM] diagonal travel in small substeps, stops at walls
    else { // [AIM]
    saw.x += saw.dir * step;
    saw.traveled += step;
    } // [AIM]
    if (!saw.hit) {
      for (const s of swarms) for (const m of s.members) {
        if (m.alive && overlap(saw, m)) {
          damageEnemy(m, window.Progress ? Math.round(Progress.sawDamage() * 10) / 10 : 2, saw.aimed ? (Math.sign(saw.ax) || saw.dir) : saw.dir); // first slime only // [AIM] // [PROG] rarity + LV damage
          saw.hit = true;
          saw.phase = 'return';
          spawnParticles(saw.x + saw.w / 2, saw.y + saw.h / 2, '#ffffff', 6);
          break;
        }
      }
    }
    if (saw.phase === 'out' && (saw.aimWall || sawHitsWall(saw) || saw.traveled >= (window.Progress ? Progress.sawRange() : SAW_RANGE) || saw.x < -40 || saw.x > level.pixelW + 40 || saw.y < -80 || saw.y > level.pixelH + 80)) { // [AIM] vertical exits
      if (sawHitsWall(saw) && !saw.aimed) saw.x -= saw.dir * step; // [AIM] aimed saw already backed out in moveSaw
      saw.phase = 'return';
    }
  } else if (saw.phase === 'return') {
    const tx = p.cx, ty = p.y + p.h * 0.55;
    const dx = tx - (saw.x + saw.w / 2), dy = ty - (saw.y + saw.h / 2);
    const d = Math.hypot(dx, dy) || 1;
    const sp = Math.min(d, (window.Progress ? Progress.sawReturn() : SAW_RETURN_SPEED) * dt * (1 + Math.min(1, saw.retT = (saw.retT || 0) + dt)));
    saw.x += dx / d * sp;
    saw.y += dy / d * sp;
    if (d < 22) { saw = null; spawnParticles(tx, ty, '#d8dde8', 4); }
  }
}
function drawSaw() {
  if (!saw || saw.phase === 'windup') return;
  // motion trail
  saw.trail.forEach((pt, i) => {
    ctx.globalAlpha = 0.08 + 0.05 * i;
    ctx.fillStyle = '#e8ecf5';
    ctx.beginPath(); ctx.arc(pt[0] - camX, pt[1] - camY, 9, 0, Math.PI * 2); ctx.fill();
  });
  ctx.globalAlpha = 1;
  const cx = saw.x + saw.w / 2 - camX, cy = saw.y + saw.h / 2 - camY;
  ctx.save(); ctx.translate(cx, cy); ctx.rotate(saw.spin);
  if (!drawImg('saw_a', -17, -17, 34, 34)) { ctx.fillStyle = '#cfd5e0'; ctx.beginPath(); ctx.arc(0, 0, 15, 0, Math.PI * 2); ctx.fill(); }
  ctx.restore();
}
// [A] end saw-throw --------------------------------------------------

function drawWeapons() {
  const p = player;
  drawSaw(); // [A] saw-throw
  if (window.Progress) Progress.drawShots(ctx, camX, camY); // [PROG]
  for (const b of projectiles) {
    const cx = b.x + b.w / 2 - camX, cy = b.y + b.h / 2 - camY;
    ctx.save(); ctx.translate(cx, cy); ctx.rotate(b.spin);
    if (!drawImg('bomb_active', -14, -14, 28, 28)) { ctx.fillStyle = '#333'; ctx.beginPath(); ctx.arc(0, 0, 11, 0, Math.PI * 2); ctx.fill(); }
    ctx.restore();
  }
  drawExplosions(); // [E] bomb blasts
}

function killEnemy(m) {
  if (!m.alive) return;
  if (window.SwarmHub && SwarmHub.onKill) SwarmHub.onKill(m); // [HUB] quest tracking
  m.alive = false; runKills++; // [G] every kill (incl. split children) counts
  const child = (m.gen || 0) > 0; // [G]
  const mdef = m.def || FALLBACK_MOB; // [M]
  const shards = child ? (((mdef.split || {}).shards) ?? 0) : ((mdef.drops || {}).shards ?? 1); // [M]
  if (shards > 0) { const g = window.SwarmHub ? SwarmHub.goldPickup(shards) : shards; runShards += g; floater(m.cx, m.y, '+' + g, '#ffe27a'); } // [HUB] Gold Obtained // [G] children drop no shard // [M]
  spawnParticles(m.cx, m.y + m.h / 2, '#9be36b', child ? 6 : 10);
  if (window.ItemDrops) ItemDrops.roll(child ? ((mdef.drops || {}).childItemSource || 'slime_child') : ((mdef.drops || {}).itemSource || 'slime'), floor, m.cx, m.y + m.h); // [H] item drops (no-op while disabled) // [M]
  if (!child && !m.boss) splitSlime(m); // [G] // [PROG] bosses don't split
  if (m.boss && window.Progress && Progress.onBossKilled) Progress.onBossKilled(m); // [PROG] boss rewards right away, even if the player dies on the same frame
  if (window.Progress) Progress.onKill(m); // [PROG] XP for every slime kill (>= 1)
  if (window.SFX) SFX.play('slimeDeath'); // [X] squish on every slime kill (full-size, blitz, split children); pit falls skip killEnemy
  if (window.SlimeAnim) SlimeAnim.onDeath(m); // [ANIM] death squash corpse (visual only)
}

// [G] slime split: a full-size slime killed through killEnemy (saw, bomb, stomp, dash,
// aura, ...) pops into two half-size slimes that hop apart left and right. They join the
// same swarm, have 1 HP, deal 10 contact damage, and just pop when killed. Pit falls set
// alive = false directly, so they never split.
const pendingSplits = []; // [G]
function flushSplits() { for (const c of pendingSplits) c.group.members.push(c); pendingSplits.length = 0; } // [G]

// [GATE] exit gate: the green EXIT door only clears a floor once every mob on it is defeated
let exitUnlocked = false;   // [GATE] per floor: true once the floor has no living mobs
let exitLockMsgT = 0;       // [GATE] rate limit for the locked-exit message
function aliveMobCount() { // [GATE]
  let n = 0;
  for (const s of swarms) for (const m of s.members) {
    if (m.alive) n++;
    else if (m.boss && m.hp > 0) n++; // [GATE] boss knocked into a pit with HP left is rescued by bosses.js, so it still counts
  }
  for (const c of pendingSplits) if (c.alive) n++; // [GATE] split children not yet joined to their swarm
  return n;
}
function splitSlime(m) {
  const sw = m.group;
  if (!sw || !sw.members) return;
  const sp = (m.def && m.def.split) || FALLBACK_MOB.split; // [M] split rules from mobs.js
  if (!sp || !(sp.count > 0)) return; // [M]
  const feetY = m.y + m.h;
  for (let k = 0; k < sp.count; k++) { // [M]
    const dir = k % 2 === 0 ? -1 : 1; // [M]
    const c = new Enemy(m.cx, feetY, sw, m.idx, sp.size ?? 0.5, 1, sp.hp ?? 1, m.mobId); // [M]
    c.vx = dir * (sp.hopVx ?? 130); c.vy = sp.hopVy ?? -300; c.onGround = false; // [M]
    c.facing = dir;
    c.awake = m.awake;
    c.touchCd = sp.grace ?? 0.3; // grace so splitting under the player is not an instant hit // [M]
    c.spawnGrace = sp.grace ?? 0.3; // [G] newborns can't be hit by the dash/aura/stomp that is still in progress // [M]
    pendingSplits.push(c); // [G] joined to the swarm at the end of the frame
  }
  spawnParticles(m.cx, feetY - m.h / 2, '#c8f59a', 8);
  if (window.SFX) SFX.play('slimeSplit'); // [X] bubble pop when a slime actually splits into children
}

function gatherInput() {
  const gp = gamepadState();
  let move = 0;
  if (keys['ArrowLeft'] || keys['a']) move -= 1;
  if (keys['ArrowRight'] || keys['d']) move += 1;
  if (gp.move) move = gp.move;
  if (touchMode && touch.move) move = touch.move;
  const jumpPressed = consume(' ') || consume('ArrowUp') || consume('w') || gp.jump || touch.jumpPressed;
  const jumpHeld = !!(keys[' '] || keys['ArrowUp'] || keys['w'] || gp.jumpHeld || touch.buttons.jump.held);
  const dashPressed = consume('Shift') || consume('k') || gp.dash || touch.dashPressed;
  const attackPressed = consume('j') || consume('x') || consume('f') || gp.attack || touch.attackPressed || mouseAttack;
  const swapPressed = consume('q') || consume('Tab') || gp.swap || touch.swapPressed;
  mouseAttack = false;
  const down = !!(keys['ArrowDown'] || keys['s'] || gp.down || touch.down);
  touch.jumpPressed = false; touch.dashPressed = false; touch.attackPressed = false; touch.swapPressed = false;
  const inp = { move, jumpPressed, jumpHeld, dashPressed, down, attackPressed, swapPressed };
  if (window.AimHold) { inp.aimShot = AimHold.filterInput(inp); if (inp.aimShot) inp.attackPressed = false; } // [AIM] hold-to-aim: taps/aimed releases arrive as inp.aimShot
  return inp;
}

function update(dt) {
  if (window.Inventory && Inventory.beforeUpdate(dt)) return; // [INV] pause gameplay while the inventory is open
  if (messageT > 0) messageT -= dt;
  for (const p of particles) { p.life -= dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 600 * dt; }
  particles = particles.filter(p => p.life > 0);
  for (const f of floaters) { f.life -= dt; f.y -= 30 * dt; }
  floaters = floaters.filter(f => f.life > 0);
  if (window.DamageNumbers) DamageNumbers.update(dt); // [B]
  if (window.ItemDrops && state === 'play') ItemDrops.update(dt, { player, level }); // [H] item drops
  if (window.Progress && state === 'play' && player) Progress.updateChests(dt); // [PROG]
  if (shake > 0) shake -= dt;

  if (window.SwarmHub && SwarmHub.update(dt)) return; // [HUB] village hub owns the frame while active
  if (state === 'menu' || state === 'dead') {
    // keyboard upgrade purchase (death screen only; the title screen has no upgrade cards) [TITLE]
    if (state === 'dead') for (let i = 0; i < UPGRADES.length; i++) if (consume(String(i + 1))) buyUpgrade(i);
    else for (let i = 0; i < UPGRADES.length; i++) consume(String(i + 1));
    const gp = gamepadState();
    if (consume('Enter') || pressed.start || gp.start) { pressed.start = false; if (!(state === 'menu' && window.SwarmHub && SwarmHub.fromTitle())) startRun(); } // [HUB] title Play -> Village Hub
    consume(' ');
    return;
  }
  if (state !== 'play') return;
  runTime += dt;
  const inp = gatherInput();
  consume('Enter'); pressed.start = false;
  const prevVy = player.vy;
  const prevFeet = player.y + player.h; // [C] feet position at end of previous frame (stomp check)
  for (const s of swarms) for (const m of s.members) m.prevTop = m.y; // [C] slime tops at end of previous frame
  player.update(dt, level, inp);
  updateWeapons(dt, inp);

  // power-ups
  for (const p of level.powerups) {
    if (p.taken) continue;
    p.t += dt;
    const py = p.baseY + Math.sin(p.t * 3) * 5;
    const pr = { x: p.x - 16, y: py - 16, w: 32, h: 32 };
    if (overlap(player, pr)) {
      p.taken = true;
      player.applyPowerup(p.kind);
      const info = POWERUPS[p.kind];
      showMessage(info.name + ' (' + info.cat + '): ' + info.desc);
      spawnParticles(p.x, py, info.color, 14);
    }
  }

  // swarms
  for (const s of swarms) s.update(dt, level, player);
  if (window.Progress) Progress.updateBoss(dt); // [PROG] boss AI, telegraphed slam, projectiles
  const auraR = 78;
  for (const s of swarms) for (const m of s.members) {
    if (!m.alive) continue;
    if (m.spawnGrace > 0) { m.spawnGrace -= dt; continue; } // [G] split newborns are briefly harmless and untargetable
    if (false && player.auraTimer > 0) { // [C2] passive Attack Aura no longer damages or kills slimes (contact/proximity must be harmless)
      const d = Math.hypot(m.cx - player.cx, (m.y + m.h / 2) - player.cy);
      if (d < auraR) {
        m.auraAcc = (m.auraAcc || 0) + dt;
        if (m.auraAcc > 0.35) { m.auraAcc = 0; m.hp -= 1; m.hitFlash = 0.15; if (window.DamageNumbers) DamageNumbers.spawn(m.cx, m.y, 1); /* [B] */ if (m.hp <= 0) { killEnemy(m); continue; } }
      }
    }
    if (!overlap(player, m)) continue;
    if (player.dashing) { if (window.DamageNumbers) DamageNumbers.spawn(m.cx, m.y, m.hp, { big: true }); /* [B] */ killEnemy(m); continue; }
    // [C] deliberate stomp only: player falling, and the player's feet were above this slime's top last frame
    // [C] (a slime pouncing or walking into a standing player no longer counts as a stomp)
    const stomp = false; // [C2] stomp removed: jumping or landing on, past or off a slime never damages it (no bounce either)
    if (stomp) {
      m.hp -= 1; m.hitFlash = 0.15;
      if (window.DamageNumbers) DamageNumbers.spawn(m.cx, m.y, 1); // [B]
      if (m.hp <= 0) killEnemy(m);
      player.vy = -520; player.airJumps = player.hasDoubleJump ? 1 : 0;
      continue;
    }
    // [C] no passive contact damage: standing/walking/overlapping slimes do nothing; only a slime mid-pounce hurts the player
    if (m.pouncing && m.touchCd <= 0 && !(m.daze > 0)) { // [B] dazed slimes deal no contact damage // [C] pounce-only
      if (player.hurt(m.contactDmg || 20, player.cx < m.cx ? -1 : 1)) /* [G] children 10 */ { shake = 0.25; m.touchCd = ((m.def && m.def.stats) || {}).touchCooldown ?? 0.8; } // [M] // [C] slime contact/leap: 1 heart = 20 HP
    }
  }
  flushSplits(); // [G] add split children after this frame's hit checks

  if (!player.alive) { endRun(false); return; }

  // [GATE] unlock notification on the frame the last mob dies
  if (exitLockMsgT > 0) exitLockMsgT -= dt;
  if (!exitUnlocked && aliveMobCount() === 0) {
    exitUnlocked = true;
    showMessage('All mobs defeated! Exit unlocked!');
    const gx = level.exitRect();
    spawnParticles(gx.x + gx.w / 2, gx.y + gx.h / 2, '#9dffbe', 18);
  }

  const ex = level.exitRect();
  if (overlap(player, ex) && aliveMobCount() > 0) { // [GATE] locked: stay on this floor
    const rem = aliveMobCount();
    if (exitLockMsgT <= 0) { showMessage('Defeat all mobs first! (' + rem + ' left)'); exitLockMsgT = 1.2; }
  } else if (overlap(player, ex)) {
    floorsCleared++;
    if (window.STAGES && floor >= STAGES.count) { // [M] last stage cleared: the run is won
      if (window.ItemDrops) ItemDrops.roll('floor_clear', floor, player.cx, player.y + player.h); // [H]
      endRun(true);
      return;
    }
    floor++;
    loadFloor(false);
    if (window.ItemDrops) ItemDrops.roll('floor_clear', floor - 1, player.cx, player.y + player.h); // [H] optional floor-clear drop, placed at the next floor's start
    showMessage('Floor cleared! Entering floor ' + floor);
    if (window.Music) Music.floor(floor); // [S] music: switch track only if this floor uses a different one
  }

  // camera follows horizontally (and vertically a little)
  const targetX = player.cx - VW * 0.4;
  camX += (targetX - camX) * Math.min(1, dt * 8);
  camX = Math.max(0, Math.min(level.pixelW - VW, camX));
  const targetY = Math.max(0, Math.min(level.pixelH - VH, player.cy - VH * 0.6));
  camY += (targetY - camY) * Math.min(1, dt * 5);
}

// ---------------------------------------------------------------- rendering
function resize() {
  if (window.SwarmFit) { window.SwarmFit.apply(); return; } // [FIT] fit.js owns canvas sizing (visualViewport aware)
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const ww = window.innerWidth, wh = window.innerHeight;
  const scale = Math.min(ww / VW, wh / VH);
  canvas.style.width = Math.floor(VW * scale) + 'px';
  canvas.style.height = Math.floor(VH * scale) + 'px';
  canvas.width = Math.floor(VW * scale * dpr);
  canvas.height = Math.floor(VH * scale * dpr);
}
window.addEventListener('resize', resize);
window.addEventListener('orientationchange', () => setTimeout(resize, 200));

function text(str, x, y, size, color, align, bold) {
  ctx.font = (bold ? 'bold ' : '') + size + 'px "Trebuchet MS", Verdana, sans-serif';
  ctx.fillStyle = color || '#fff';
  ctx.textAlign = align || 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillText(str, x, y);
}
function panel(x, y, w, h, fill) {
  ctx.fillStyle = fill || 'rgba(10,8,18,0.75)';
  ctx.beginPath();
  if (ctx.roundRect) ctx.roundRect(x, y, w, h, 10); else ctx.rect(x, y, w, h);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.15)'; ctx.lineWidth = 2; ctx.stroke();
}
function button(label, x, y, w, h, action, color) {
  uiButtons.push({ x, y, w, h, action });
  ctx.fillStyle = color || '#3d6fd8';
  ctx.beginPath(); if (ctx.roundRect) ctx.roundRect(x, y, w, h, 8); else ctx.rect(x, y, w, h); ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.35)'; ctx.lineWidth = 2; ctx.stroke();
  text(label, x + w / 2, y + h / 2 + 7, 20, '#fff', 'center', true);
}

function drawBackground() {
  const g = ctx.createLinearGradient(0, 0, 0, VH);
  g.addColorStop(0, '#1a1530'); g.addColorStop(1, '#2c2140');
  ctx.fillStyle = g; ctx.fillRect(0, 0, VW, VH);
  // parallax cave silhouettes
  const off = -(camX * 0.3) % 240;
  ctx.fillStyle = 'rgba(60,48,90,0.55)';
  for (let i = -1; i < VW / 240 + 2; i++) {
    const x = off + i * 240;
    ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x + 40, 120 + (i % 3) * 30); ctx.lineTo(x + 80, 0); ctx.fill();
    ctx.beginPath(); ctx.moveTo(x + 120, VH); ctx.lineTo(x + 170, VH - 160); ctx.lineTo(x + 220, VH); ctx.fill();
  }
  const off2 = -(camX * 0.6) % 160;
  ctx.fillStyle = 'rgba(20,16,34,0.6)';
  for (let i = -1; i < VW / 160 + 2; i++) {
    const x = off2 + i * 160;
    ctx.beginPath(); ctx.moveTo(x, VH); ctx.lineTo(x + 50, VH - 90 - (i % 2) * 40); ctx.lineTo(x + 110, VH); ctx.fill();
  }
}

function drawLevel() {
  const tx0 = Math.max(0, Math.floor(camX / TILE)), tx1 = Math.min(level.w - 1, Math.floor((camX + VW) / TILE) + 1);
  const ty0 = Math.max(0, Math.floor(camY / TILE)), ty1 = Math.min(level.h - 1, Math.floor((camY + VH) / TILE) + 1);
  for (let ty = ty0; ty <= ty1; ty++) for (let tx = tx0; tx <= tx1; tx++) {
    const t = level.tiles[ty][tx];
    const x = tx * TILE - camX, y = ty * TILE - camY;
    if (t === SOLID) {
      const above = level.tile(tx, ty - 1);
      let key = 'stone_mid';
      if (above !== SOLID) key = 'stone_top';
      if (!drawImg(key, x, y, TILE, TILE)) {
        ctx.fillStyle = above !== SOLID ? '#6d6a80' : '#4a4758';
        ctx.fillRect(x, y, TILE, TILE);
      }
      if (above !== SOLID) { ctx.fillStyle = 'rgba(120,110,160,0.0)'; }
    } else if (t === ONEWAY) {
      const l = level.tile(tx - 1, ty) === ONEWAY, r = level.tile(tx + 1, ty) === ONEWAY;
      const key = !l ? 'cloud_l' : (!r ? 'cloud_r' : 'cloud_m');
      if (!drawImg(key, x, y, TILE, TILE)) { ctx.fillStyle = '#8a86a0'; ctx.fillRect(x, y, TILE, TILE * 0.5); }
    } else if (t === SPIKE) {
      if (!drawImg('spikes', x, y, TILE, TILE)) {
        ctx.fillStyle = '#c9c9d6';
        for (let i = 0; i < 3; i++) { ctx.beginPath(); ctx.moveTo(x + i * 16, y + TILE); ctx.lineTo(x + i * 16 + 8, y + 12); ctx.lineTo(x + i * 16 + 16, y + TILE); ctx.fill(); }
      }
    }
  }
  // torches
  const flick = Math.floor(performance.now() / 180) % 2 ? 'torch_a' : 'torch_b';
  for (const [tx, ty] of level.torches) {
    const x = tx * TILE - camX, y = ty * TILE - camY;
    if (x < -TILE || x > VW) continue;
    const grd = ctx.createRadialGradient(x + TILE / 2, y + TILE / 2, 4, x + TILE / 2, y + TILE / 2, 90);
    grd.addColorStop(0, 'rgba(255,170,60,0.28)'); grd.addColorStop(1, 'rgba(255,170,60,0)');
    ctx.fillStyle = grd; ctx.fillRect(x - 90, y - 90, TILE + 180, TILE + 180);
    if (!drawImg(flick, x + 8, y + 4, TILE - 16, TILE - 8)) { ctx.fillStyle = '#ffae3d'; ctx.fillRect(x + 20, y + 10, 8, 20); }
  }
  // exit door
  const ex = level.exitRect();
  const dx = level.exitTx * TILE - camX, dy = (level.exitRow - 2) * TILE - camY;
  const gateRem = aliveMobCount(); // [GATE]
  if (gateRem > 0) { // [GATE] locked / sealed door: muted red glow, iron bars and a red cross
    const glow = ctx.createRadialGradient(dx + TILE / 2, dy + TILE, 5, dx + TILE / 2, dy + TILE, 70);
    glow.addColorStop(0, 'rgba(200,60,50,0.28)'); glow.addColorStop(1, 'rgba(200,60,50,0)');
    ctx.fillStyle = glow; ctx.fillRect(dx - 80, dy - 40, TILE + 160, TILE * 2 + 80);
    if (!drawImg('door_ot', dx, dy, TILE, TILE)) { ctx.fillStyle = '#6b3a36'; ctx.fillRect(dx, dy, TILE, TILE); }
    if (!drawImg('door_ob', dx, dy + TILE, TILE, TILE)) { ctx.fillStyle = '#5a2f2c'; ctx.fillRect(dx, dy + TILE, TILE, TILE); }
    ctx.fillStyle = 'rgba(90,20,20,0.5)'; ctx.fillRect(dx + 4, dy + 4, TILE - 8, TILE * 2 - 4); // iron / red tint
    ctx.fillStyle = '#8d99ab'; // iron bars
    for (let i = 0; i < 3; i++) ctx.fillRect(dx + 12 + i * 16, dy + 6, 5, TILE * 2 - 8);
    ctx.fillRect(dx + 8, dy + TILE * 0.6, TILE - 16, 5); ctx.fillRect(dx + 8, dy + TILE * 1.4, TILE - 16, 5);
    ctx.strokeStyle = '#ff5a4a'; ctx.lineWidth = 4; ctx.lineCap = 'round'; // red cross seal
    ctx.beginPath(); ctx.moveTo(dx + 10, dy + 14); ctx.lineTo(dx + TILE - 10, dy + TILE * 2 - 10);
    ctx.moveTo(dx + TILE - 10, dy + 14); ctx.lineTo(dx + 10, dy + TILE * 2 - 10); ctx.stroke();
    text('LOCKED (' + gateRem + ')', dx + TILE / 2, dy - 8, 14, '#ff8b7b', 'center', true);
  } else {
  const glow = ctx.createRadialGradient(dx + TILE / 2, dy + TILE, 5, dx + TILE / 2, dy + TILE, 80);
  glow.addColorStop(0, 'rgba(120,255,160,0.35)'); glow.addColorStop(1, 'rgba(120,255,160,0)');
  ctx.fillStyle = glow; ctx.fillRect(dx - 80, dy - 40, TILE + 160, TILE * 2 + 80);
  if (!drawImg('door_ot', dx, dy, TILE, TILE)) { ctx.fillStyle = '#3b8f5a'; ctx.fillRect(dx, dy, TILE, TILE); }
  if (!drawImg('door_ob', dx, dy + TILE, TILE, TILE)) { ctx.fillStyle = '#2f7a4a'; ctx.fillRect(dx, dy + TILE, TILE, TILE); }
  text('EXIT', dx + TILE / 2, dy - 8, 14, '#9dffbe', 'center', true);
  }

  // power-ups
  for (const p of level.powerups) {
    if (p.taken) continue;
    const info = POWERUPS[p.kind];
    const x = p.x - camX, y = p.baseY + Math.sin(p.t * 3) * 5 - camY;
    if (x < -TILE || x > VW + TILE) continue;
    const gl = ctx.createRadialGradient(x, y, 2, x, y, 30);
    gl.addColorStop(0, info.color + 'aa'); gl.addColorStop(1, info.color + '00');
    ctx.fillStyle = gl; ctx.fillRect(x - 30, y - 30, 60, 60);
    if (!drawImg(info.img, x - 18, y - 18, 36, 36)) { ctx.fillStyle = info.color; ctx.beginPath(); ctx.arc(x, y, 12, 0, Math.PI * 2); ctx.fill(); }
  }
  if (window.Progress) Progress.drawChests(ctx, camX, camY); // [PROG] treasure chests
}

function drawEnemies() {
  if (window.SlimeAnim) { SlimeAnim.drawEnemies(ctx, swarms, camX, camY, VW, drawDazeStars); return; } // [ANIM] animated slimes (idle loop, walk bob, death corpses)
  for (const s of swarms) for (const m of s.members) {
    if (!m.alive) continue;
    const x = m.x - camX, y = m.y - camY;
    if (x < -TILE || x > VW + TILE) continue;
    let key;
    const spr = (m.def && m.def.sprite) || null; // [M] sprite frames from mobs.js
    if (spr) {
      const walk = spr.walk || [];
      let path;
      if (!m.onGround) path = spr.air || spr.rest;
      else if (Math.abs(m.vx) > 10 && walk.length) path = walk[Math.floor(m.anim) % walk.length];
      else path = spr.rest;
      key = path ? 'mob:' + path : null;
    } else if (!m.onGround) key = 'e_rest';
    else if (Math.abs(m.vx) > 10) key = Math.floor(m.anim) % 2 ? 'e_a' : 'e_b';
    else key = 'e_rest';
    const size = ((spr && spr.drawSize) || 44) * (m.size || 1); // [G] children drawn at half scale // [M]
    const dx = x + m.w / 2 - size / 2, dy = y + m.h - size + 4 * (m.size || 1); // [G]
    if (m.hitFlash > 0) { ctx.filter = 'brightness(2.5)'; }
    else if (spr && spr.tint) ctx.filter = spr.tint; // [M] optional recolor
    if (!drawImg(key, dx, dy, size, size, m.facing > 0)) {
      ctx.fillStyle = '#6fcf4f'; ctx.beginPath(); ctx.ellipse(x + m.w / 2, y + m.h / 2, m.w / 2, m.h / 2, 0, 0, Math.PI * 2); ctx.fill();
    }
    ctx.filter = 'none';
    if (m.daze > 0) drawDazeStars(x + m.w / 2, y - 6 * (m.size || 1), m.size || 1); // [B]
  }
}
// [B] three little stars circling above a dazed slime
function drawDazeStars(cx, topY, size) { // [B]
  const t = performance.now() / 1000 * 5;
  for (let i = 0; i < 3; i++) {
    const a = t + i * Math.PI * 2 / 3;
    const sx = cx + Math.cos(a) * 13 * size, sy = topY - 4 + Math.sin(a) * 4 * size;
    const r = 4.5 * Math.max(0.7, size);
    ctx.save(); ctx.translate(sx, sy); ctx.rotate(a);
    ctx.beginPath();
    for (let k = 0; k < 10; k++) { const rr = k % 2 ? r * 0.45 : r; const ang = -Math.PI / 2 + k * Math.PI / 5; ctx.lineTo(Math.cos(ang) * rr, Math.sin(ang) * rr); }
    ctx.closePath();
    ctx.fillStyle = '#ffe14d'; ctx.strokeStyle = '#b8860b'; ctx.lineWidth = 1.2;
    ctx.fill(); ctx.stroke();
    ctx.restore();
  }
}

function drawPlayer() {
  const p = player;
  const x = p.x - camX, y = p.y - camY;
  if (p.auraTimer > 0) {
    ctx.strokeStyle = 'rgba(255,180,60,' + (0.5 + 0.3 * Math.sin(performance.now() / 80)) + ')';
    ctx.lineWidth = 4;
    ctx.beginPath(); ctx.arc(x + p.w / 2, y + p.h / 2, 78, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = 'rgba(255,160,40,0.12)'; ctx.fill();
  }
  const LK = window.Inventory && Inventory.drawLookWorld ? Inventory : null; // [LOOK] saved character Look (skin / face / hair)
  if (p.dashing) {
    for (let i = 1; i <= 3; i++) {
      ctx.globalAlpha = 0.25 / i * 2;
      drawImg('p_jump', x + p.w / 2 - 32 * PLAYER_SCALE - p.dashDir * i * 14 * PLAYER_SCALE, y + p.h - 60 * PLAYER_SCALE, 64 * PLAYER_SCALE, 64 * PLAYER_SCALE, p.facing < 0); // [P] dash trail scaled
    }
    ctx.globalAlpha = 1;
  }
  let key = 'p_idle';
  if (!p.onGround) key = 'p_jump';
  else if (Math.abs(p.vx) > 20) key = Math.floor(p.anim) % 2 ? 'p_walk_a' : 'p_walk_b';
  if (p.invuln > 0 && Math.floor(p.invuln * 12) % 2 === 0) key = 'p_hit';
  const size = 64 * PLAYER_SCALE; // [P] sprite +12%
  if (p.invuln > 0) ctx.globalAlpha = 0.7;
  const psx = x + p.w / 2 - size / 2, psy = y + p.h - size + 4 * PLAYER_SCALE; // [LOOK]
  if (LK) LK.drawLookWorld(ctx, 'back', psx, psy, size, p.facing < 0); // [LOOK] back hair behind the body
  const lookIm = LK && IMG[key] ? LK.lookSkinImage(key, IMG[key]) : null; // [LOOK] skin tone
  let drewBody;
  if (lookIm && lookIm !== IMG[key]) {
    if (p.facing < 0) { ctx.save(); ctx.translate(psx + size, psy); ctx.scale(-1, 1); ctx.drawImage(lookIm, 0, 0, size, size); ctx.restore(); }
    else ctx.drawImage(lookIm, psx, psy, size, size);
    drewBody = true;
  } else drewBody = drawImg(key, psx, psy, size, size, p.facing < 0); // [P]
  if (!drewBody) {
    ctx.fillStyle = '#7ad36a'; ctx.fillRect(x, y, p.w, p.h);
  }
  if (LK && drewBody) LK.drawLookWorld(ctx, 'front', psx, psy, size, p.facing < 0); // [LOOK] custom face + front hair
  ctx.globalAlpha = 1;
  if (p.speedBuff > 0) { ctx.strokeStyle = 'rgba(80,180,255,0.7)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.ellipse(x + p.w / 2, y + p.h + 2 * PLAYER_SCALE, 22 * PLAYER_SCALE, 5 * PLAYER_SCALE, 0, 0, Math.PI * 2); ctx.stroke(); } // [P]
  drawPowerupCues(p, x, y, size);
}

// Visual cues on the character for active power-ups
function drawPowerupCues(p, x, y, size) {
  const t = performance.now() / 1000;
  const PS = PLAYER_SCALE; // [P] scale cues anchored to the sprite
  const cx = x + p.w / 2, top = y + p.h - size + 4 * PS; // [P]
  // Swift Boots: blue tint over the sprite + speed streaks behind when moving
  if (p.speedBuff > 0) {
    ctx.save(); ctx.globalAlpha = 0.35; ctx.globalCompositeOperation = 'lighter';
    ctx.filter = 'sepia(1) hue-rotate(170deg) saturate(5)';
    drawImg(p.onGround ? 'p_idle' : 'p_jump', cx - size / 2, top, size, size, p.facing < 0);
    ctx.restore();
    if (Math.abs(p.vx) > 40) {
      ctx.strokeStyle = 'rgba(110,200,255,0.75)'; ctx.lineWidth = 3;
      for (let i = 0; i < 3; i++) {
        const sy = y + p.h - (36 - i * 14) * PS, sx = cx - Math.sign(p.vx) * (24 + ((t * 300 + i * 17) % 20)) * PS; // [P] anchored from the feet
        ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(sx - Math.sign(p.vx) * 22 * PS, sy); ctx.stroke(); // [P]
      }
    }
  }
  // Double Jump: small golden wings/sparkle at the back while airborne jumps remain
  if (p.hasDoubleJump && p.airJumps > 0 && !p.onGround) {
    ctx.fillStyle = 'rgba(255,216,77,0.8)';
    for (const side of [-1, 1]) {
      ctx.beginPath(); ctx.ellipse(cx + side * 20 * PS, y + p.h - p.h / PS * 0.55, 12 * PS, 6 * PS, side * -0.5, 0, Math.PI * 2); ctx.fill(); // [P]
    }
  }
  // Vitality: short red glow right after pickup
  if (p.vitalFlash > 0) {
    ctx.save(); ctx.globalAlpha = Math.min(1, p.vitalFlash) * 0.3; ctx.fillStyle = '#ff4d5e';
    ctx.beginPath(); ctx.arc(cx, y + p.h / 2, 34 * PS, 0, Math.PI * 2); ctx.fill(); ctx.restore(); // [P]
  }
  // Active weapon held in the character's front hand (no icon, no ring).
  // Only the active weapon is shown; switching swaps the sprite in hand.
  if (p.weapon && WEAPONS[p.weapon] && !(p.weapon === 'bomb' && p.throwTimer > 0.05)
      && !(p.weapon === 'blade' && !sawInHand())) { // [A] saw-throw: hand empty while saw is out
    const f = p.facing < 0 ? -1 : 1;
    const isBlade = p.weapon === 'blade';
    const ws = (isBlade ? 24 : 22) * PS; // [P] held weapon scaled with the sprite
    const windup = isBlade && saw && saw.phase === 'windup' ? 1 - Math.max(0, saw.t) / SAW_WINDUP : 0; // [A] saw-throw
    const hx = cx + f * 17 * PS - f * 16 * PS * windup, hy = y + p.h - p.h / PS * 0.42 + (p.onGround && Math.abs(p.vx) > 20 ? Math.sin(t * 18) * 1.5 * PS : 0); // [P] hand anchored from the feet
    const slashing = isBlade && p.slashTimer > 0;
    ctx.save();
    ctx.translate(hx, hy);
    // [E] bomb wind-up: pull the held bomb back, mirroring the saw's pull-back
    const bombWu = !isBlade && p.bombWindup > 0 ? 1 - p.bombWindup / BOMB_WINDUP : 0;
    if (bombWu > 0) ctx.translate(-f * 16 * PS * bombWu, 0); // [P]
    if (f < 0) ctx.scale(-1, 1);
    // blade tilts forward like it's gripped; spins while slashing. Bomb sits in the palm.
    ctx.rotate(isBlade ? (windup > 0 ? -0.35 + 1.4 * windup : -0.35) : 0.15); // [A] saw-throw: pull back on wind-up
    if (bombWu > 0) ctx.rotate(-1.4 * bombWu); // [E] bomb wind-up: tilt back like the saw
    const aimD = window.AimHold ? AimHold.heldDir() : null; // [AIM] point the held weapon along the aim
    if (aimD) { const base = isBlade ? -0.35 : 0.15; ctx.rotate((f < 0 ? Math.atan2(aimD.y, -aimD.x) : Math.atan2(aimD.y, aimD.x)) + (isBlade ? 0.35 : -0.15) ); }
    if (window.Progress && Progress.isCustom(p.weapon)) { Progress.drawHeld(ctx, p.weapon, ws); } // [PROG] actual staff/dagger/shuriken/hammer/sword sprite in hand
    else if (!drawImg(WEAPONS[p.weapon].img, -ws / 2, -ws / 2, ws, ws)) {
      ctx.fillStyle = WEAPONS[p.weapon].color; ctx.beginPath(); ctx.arc(0, 0, ws / 2 - 2, 0, Math.PI * 2); ctx.fill();
    } else if (isBlade && window.Progress) Progress.sawTrim(ctx, ws); // [PROG] rarity trim on the held saw
    ctx.restore();
  }
  // Icons floating above the head, one per active power-up, with a timer ring for timed buffs
  const icons = [];
  if (p.hasDoubleJump) icons.push(['star', null, '#ffd84d']);
  if (p.speedBuff > 0) icons.push(['gem_blue', p.speedBuff / 8, '#4db8ff']);
  if (p.auraTimer > 0) icons.push(['gem_yellow', p.auraTimer / 10, '#ffae3d']);
  const s = 20 * PS, gap = 6 * PS, bob = Math.sin(t * 4) * 2 * PS; // [P] head icons scaled
  let ix = cx - (icons.length * s + (icons.length - 1) * gap) / 2;
  const iy = top - s - 4 * PS + bob; // [P]
  for (const [img, frac, col, active] of icons) {
    ctx.fillStyle = 'rgba(0,0,0,0.45)'; ctx.beginPath(); ctx.arc(ix + s / 2, iy + s / 2, s / 2 + 3 * PS, 0, Math.PI * 2); ctx.fill(); // [P]
    if (active) { ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.arc(ix + s / 2, iy + s / 2, s / 2 + 3 * PS, 0, Math.PI * 2); ctx.stroke(); } // [P]
    if (frac !== null) {
      ctx.strokeStyle = col; ctx.lineWidth = 2.5; ctx.beginPath();
      ctx.arc(ix + s / 2, iy + s / 2, s / 2 + 3 * PS, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * frac); ctx.stroke(); // [P]
    }
    if (!drawImg(img, ix, iy, s, s)) { ctx.fillStyle = col; ctx.fillRect(ix + 4 * PS, iy + 4 * PS, s - 8 * PS, s - 8 * PS); } // [P]
    ix += s + gap;
  }
}

function drawHUD() {
  const si = safeIns(); // [FIT] keep HUD clear of notch / home bar
  // numeric HP counter in the top-left (replaces the heart row); see hud-hp.js
  ctx.save(); ctx.translate(si.l, si.t); // [FIT]
  if (window.Progress) Progress.drawHudTop(ctx); // [PROG] shield bar on top
  ctx.save(); if (window.Progress) ctx.translate(0, Progress.HUD_SHIFT); // [PROG] HP panel sits below the shield bar
  if (window.HpHud) window.HpHud.draw(ctx, player); // [C]
  else text('HP ' + Math.max(0, Math.round(player.hp)), 16, 34, 24, '#fff', 'left', true); // [C] fallback
  ctx.restore();
  ctx.restore();
  ctx.save(); ctx.translate(0, si.t); // [FIT]
  text('Floor ' + floor + ' / ' + (window.STAGES ? STAGES.count : 150), VW / 2, 32, 20, '#fff', 'center', true); // [PROG] Floor X / 150
  { // [GATE] remaining-mobs pill beside the Floor label
    const rem = aliveMobCount();
    const label = rem > 0 ? 'Mobs: ' + rem : 'EXIT OPEN';
    ctx.font = 'bold 20px "Trebuchet MS", Verdana, sans-serif';
    const fw = ctx.measureText('Floor ' + floor + ' / ' + (window.STAGES ? STAGES.count : 150)).width;
    const pw = ctx.measureText(label).width + 18, ph = 22;
    const px = VW / 2 + fw / 2 + 12, py = 13;
    ctx.fillStyle = 'rgba(0,0,0,0.55)'; ctx.beginPath();
    ctx.moveTo(px + ph / 2, py); ctx.arcTo(px + pw, py, px + pw, py + ph, ph / 2); ctx.arcTo(px + pw, py + ph, px, py + ph, ph / 2);
    ctx.arcTo(px, py + ph, px, py, ph / 2); ctx.arcTo(px, py, px + pw, py, ph / 2); ctx.closePath(); ctx.fill();
    ctx.lineWidth = 1.5; ctx.strokeStyle = rem > 0 ? '#ff8b7b' : '#9dffbe'; ctx.stroke();
    text(label, px + pw / 2, py + 16, 13, rem > 0 ? '#ffb39f' : '#9dffbe', 'center', true);
  }
  ctx.restore();
  ctx.save(); ctx.translate(-si.r, si.t); // [FIT]
  drawImg('coin', VW - 150, 12, 26, 26);
  text(String(runShards), VW - 118, 32, 20, '#ffe27a', 'left', true);
  text('Kills ' + runKills, VW - 70, 32, 16, '#ddd', 'left');
  ctx.restore();
  // status
  let sy = window.Progress ? 92 : 52; // [PROG] status badges below shield / HP / LV+XP stack
  ctx.save(); ctx.translate(si.l, si.t); // [FIT]
  if (window.Progress) Progress.drawHudBelow(ctx); // [PROG] LV + XP bar + toasts
  ctx.restore();
  ctx.save(); ctx.translate(0, si.t); // [FIT]
  if (window.Progress) Progress.drawBossHud(ctx); // [PROG] boss HP bar
  ctx.restore();
  ctx.save(); ctx.translate(si.l, si.t); // [FIT]
  const badge = (label, color) => { panel(12, sy, ctx.measureText(label).width + 40, 24, 'rgba(0,0,0,0.45)'); ctx.fillStyle = color; ctx.fillRect(18, sy + 6, 12, 12); text(label, 36, sy + 17, 14, '#fff'); sy += 28; };
  ctx.font = '14px "Trebuchet MS", Verdana, sans-serif';
  if (player.hasDoubleJump) badge('Double Jump', '#ffd84d');
  if (player.speedBuff > 0) badge('Speed ' + player.speedBuff.toFixed(1) + 's', '#4db8ff');
  if (player.auraTimer > 0) badge('Aura ' + player.auraTimer.toFixed(1) + 's', '#ffae3d');
  if (player.weapon) { if (window.Progress) badge(Progress.weaponLabel(player.weapon), Progress.weaponColor(player.weapon)); else badge(WEAPONS[player.weapon].name, WEAPONS[player.weapon].color); } // [PROG] rarity + name text (no icon)
  ctx.restore();
  // dash cooldown
  ctx.save(); ctx.translate(si.l, -si.b); // [FIT]
  const cd = Math.max(0, player.dashCd);
  text(cd > 0 ? 'Dash ' + cd.toFixed(1) + 's' : 'Dash ready', 16, VH - (touchMode ? 150 : 14), 14, cd > 0 ? '#aaa' : '#9dffbe');
  ctx.restore();
  if (messageT > 0) {
    ctx.save(); ctx.translate(0, si.t); // [FIT]
    ctx.globalAlpha = Math.min(1, messageT);
    ctx.font = 'bold 18px "Trebuchet MS", Verdana, sans-serif';
    const w = ctx.measureText(message).width + 36;
    panel(VW / 2 - w / 2, 50, w, 34, 'rgba(0,0,0,0.6)');
    text(message, VW / 2, 74, 18, '#fff', 'center', true);
    ctx.globalAlpha = 1;
    ctx.restore();
  }
  // progress bar
  const prog = Math.min(1, player.x / (level.exitTx * TILE));
  ctx.save(); ctx.translate(0, si.t); // [FIT]
  ctx.fillStyle = 'rgba(255,255,255,0.15)'; ctx.fillRect(VW / 2 - 120, 40, 240, 5);
  ctx.fillStyle = '#9dffbe'; ctx.fillRect(VW / 2 - 120, 40, 240 * prog, 5);
  ctx.restore();
}

function drawTouchControls() {
  if (!touchMode || state !== 'play') return;
  ctx.save();
  ctx.globalAlpha = 0.55;
  // joystick
  const active = touch.joyId !== null;
  const si = safeIns(); // [FIT]
  const ox = active ? touch.joyOX : 120 + si.l, oy = active ? touch.joyOY : VH - 110 - si.b;
  ctx.fillStyle = 'rgba(255,255,255,0.18)'; ctx.beginPath(); ctx.arc(ox, oy, 62, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.6)'; ctx.lineWidth = 3; ctx.stroke();
  const kx = ox + Math.max(-60, Math.min(60, touch.joyDX)), ky = oy + Math.max(-30, Math.min(30, touch.joyDY)) * 0.5;
  ctx.fillStyle = 'rgba(255,255,255,0.55)'; ctx.beginPath(); ctx.arc(kx, ky, 28, 0, Math.PI * 2); ctx.fill();
  // buttons
  const btns = [['jump', 'JUMP', 'rgba(90,170,255,0.75)'], ['dash', 'DASH', 'rgba(255,170,60,0.75)']];
  if (player && player.weapons.length) btns.push(['attack', 'ATTACK', 'rgba(230,80,110,0.8)']);
  if (player && player.weapons.length > 1) btns.push(['swap', 'SWAP', 'rgba(200,200,220,0.7)']);
  for (const [name, label, col] of btns) {
    const b = touch.buttons[name];
    ctx.globalAlpha = b.held ? 0.9 : 0.6;
    ctx.fillStyle = col; ctx.beginPath(); ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.7)'; ctx.lineWidth = 3; ctx.stroke();
    ctx.globalAlpha = 1;
    text(label, b.x, b.y + 6, name === 'jump' ? 18 : (name === 'attack' ? 14 : (name === 'swap' ? 12 : 15)), '#fff', 'center', true);
    if (name === 'attack' && player.weapon && WEAPONS[player.weapon].img) drawImg(WEAPONS[player.weapon].img, b.x - 11, b.y - 32, 22, 22);
  }
  ctx.restore();
}

function drawUpgradeShop(top) {
  text('Gold: ' + meta.shards, VW / 2, top, 22, '#ffe27a', 'center', true); // [G]
  text('Permanent upgrades (kept between runs)', VW / 2, top + 26, 15, '#ccc', 'center');
  const w = 200, h = 92, gap = 16;
  const total = UPGRADES.length * w + (UPGRADES.length - 1) * gap;
  UPGRADES.forEach((u, i) => {
    const x = VW / 2 - total / 2 + i * (w + gap), y = top + 40;
    const lvl = meta[u.key] || 0;
    const cost = upgradeCost(u);
    const maxed = lvl >= u.max;
    const afford = !maxed && meta.shards >= cost;
    panel(x, y, w, h, afford ? 'rgba(40,70,120,0.85)' : 'rgba(20,18,30,0.8)');
    uiButtons.push({ x, y, w, h, action: () => buyUpgrade(i) });
    text(u.name + '  [' + (i + 1) + ']', x + w / 2, y + 24, 17, '#fff', 'center', true);
    text(u.desc, x + w / 2, y + 46, 14, '#ccc', 'center');
    text('Lv ' + lvl + '/' + u.max, x + w / 2, y + 66, 14, '#ddd', 'center');
    text(maxed ? 'MAX' : 'Cost ' + cost, x + w / 2, y + 85, 14, maxed ? '#9dffbe' : (afford ? '#ffe27a' : '#887'), 'center', true);
  });
}

function drawTitleScreen() { // [TITLE] clean welcome screen: logo, tagline, record, PLAY (-> Village Hub), music toggle. No upgrade cards.
  drawBackground();
  const vg = ctx.createRadialGradient(VW / 2, VH * 0.42, 80, VW / 2, VH * 0.5, Math.max(VW, VH) * 0.75);
  vg.addColorStop(0, 'rgba(8,6,16,0.25)'); vg.addColorStop(1, 'rgba(4,3,10,0.78)');
  ctx.fillStyle = vg; ctx.fillRect(0, 0, VW, VH);
  const cx = VW / 2;
  // logo with soft glow + drop shadow
  ctx.save();
  ctx.shadowColor = 'rgba(255,200,70,0.55)'; ctx.shadowBlur = 28; ctx.shadowOffsetY = 4;
  text('SWARM DEPTHS', cx, 150, 78, '#ffe27a', 'center', true);
  ctx.restore();
  text('SWARM DEPTHS', cx, 150, 78, '#ffe27a', 'center', true);
  // divider
  ctx.strokeStyle = 'rgba(255,226,122,0.45)'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(cx - 230, 176); ctx.lineTo(cx - 20, 176); ctx.moveTo(cx + 20, 176); ctx.lineTo(cx + 230, 176); ctx.stroke();
  ctx.fillStyle = '#ffe27a'; ctx.save(); ctx.translate(cx, 176); ctx.rotate(Math.PI / 4); ctx.fillRect(-5, -5, 10, 10); ctx.restore();
  text('A side-scrolling roguelike  -  descend, gear up, and face the Depths', cx, 208, 20, '#e6e0f0', 'center');
  if (lastSummary && lastSummary.victory) text('Back from the Depths after ' + lastSummary.floor + ' floors  -  earned ' + lastSummary.earned + ' gold.', cx, 236, 15, '#9dffbe', 'center');
  // record pill
  const rec = 'Best floor: ' + (meta.bestFloor | 0) + '      Runs: ' + (meta.runs | 0) + '      Gold: ' + (meta.shards | 0);
  ctx.font = 'bold 16px "Trebuchet MS", Verdana, sans-serif';
  const rw = ctx.measureText(rec).width + 44;
  panel(cx - rw / 2, 250, rw, 32, 'rgba(14,11,24,0.7)');
  text(rec, cx, 271, 16, '#ffe9a8', 'center', true);
  // PLAY button is drawn by hub.js at y 318 (220x54, centred) and enters the Village Hub
  if (window.SwarmHub) SwarmHub.menuButtons(false, 'PLAY');
  else button('PLAY', cx - 110, 318, 220, 54, () => startRun(), '#3f9d5a');
  const pulse = 0.65 + 0.35 * Math.sin(performance.now() / 450);
  ctx.globalAlpha = pulse;
  text(touchMode ? 'Tap PLAY to enter the Village' : 'Press  Enter  or click  PLAY  to enter the Village', cx, 404, 16, '#ffffff', 'center', true);
  ctx.globalAlpha = 1;
  text('Visit the Forge, Trainer, Tailor, Quest Giver and Merchant in the Village before you descend.', cx, 434, 15, '#c9c2d8', 'center');
  text(touchMode
    ? 'In the Depths: left side = joystick to run    JUMP / DASH / ATTACK buttons on the right'
    : 'In the Depths:  Move A/D or Arrows    Jump Space/W/Up    Dash Shift/K    Attack J/X or click    Swap Q    Bag I/B    Music M',
    cx, 470, 14, '#a9a2b8', 'center');
  text('Art: Kenney - New Platformer Pack (CC0)', cx, 520, 12, '#777', 'center');
  text('Music by Juhani Junkala \u00b7 Ansimuz \u00b7 Xythe \u00b7 HydroGene \u00b7 HoliznaCC0', VW - 12, 532, 11, '#6f6a7a', 'right'); // [TITLE] music credits
}

function drawMenu(dead) {
  if (!dead) { drawTitleScreen(); return; } // [TITLE]
  drawBackground();
  ctx.fillStyle = 'rgba(0,0,0,0.35)'; ctx.fillRect(0, 0, VW, VH);
  {
    const won = !!(lastSummary && lastSummary.victory); // [M]
    text(won ? 'DEPTHS CLEARED!' : 'YOU DIED', VW / 2, 80, 56, won ? '#9dffbe' : '#ff5d6c', 'center', true); // [M]
    if (lastSummary) text((won ? 'Cleared all ' + lastSummary.floor + ' floors' : 'Reached floor ' + lastSummary.floor) + '   Kills ' + lastSummary.kills + '   Earned ' + lastSummary.earned + ' gold', VW / 2, 112, 20, '#fff', 'center'); // [M] // [G]
    text(won ? 'You escaped the Swarm Depths. Gold and upgrades carry on.' : 'Permadeath: the run is over, but gold and upgrades carry on.', VW / 2, 138, 15, '#ccc', 'center'); // [M] // [G]
  }
  drawUpgradeShop(dead ? 170 : (lastSummary && lastSummary.victory ? 172 : 160)); // [L]
  const label = 'NEW RUN'; // [TITLE]
  if (window.SwarmHub) SwarmHub.menuButtons(dead, label); // [HUB] title: PLAY -> hub; death: Dungeon + Return to Hub
  else button(label, VW / 2 - 110, 318, 220, 54, () => startRun(), '#3f9d5a'); // [HUB]
  const ctl = touchMode
    ? 'Touch: left side = joystick to run   JUMP / DASH / ATTACK buttons on the right   Tap a card to buy'
    : 'Move: A/D or Arrows   Jump: Space/W/Up   Dash: Shift/K   Attack: J/X or click   Swap weapon: Q   Drop: S/Down   Buy: 1-4';
  text(ctl, VW / 2, 410, 15, '#eee', 'center');
  text('Defeat all mobs to unlock the green EXIT door. Dash through slimes or hit them with your weapons.', VW / 2, 436, 15, '#bbb', 'center'); // [C2]
  if (!touchMode) text('Gamepad: stick run, A jump, B/X dash, Y attack, LB/RB swap weapon', VW / 2, 492, 13, '#999', 'center');
  text('Power-ups: Vitality Gem (stat)  -  Double Jump (ability)  -  Swift Boots & Attack Aura (timed buffs)', VW / 2, 460, 15, '#bbb', 'center');
  text('Weapons: Saw Blade (thrown, returns to hand)  -  Bomb (thrown, arcs forward). Keep both; the newest pickup is active.', VW / 2, 478, 14, '#bbb', 'center');
  text('Runs: ' + meta.runs + '    Best floor: ' + meta.bestFloor + '    Total kills: ' + meta.totalKills, VW / 2, 511, 14, '#999', 'center');
  text('Art: Kenney - New Platformer Pack (CC0)', VW / 2, 526, 12, '#777', 'center');
  text('Music by Ansimuz \u00b7 Xythe \u00b7 HydroGene', VW - 12, 532, 11, '#6f6a7a', 'right'); // [M2] music credits
}

function render() {
  uiButtons.length = 0;
  const dpr = canvas.width / VW;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  if (window.SwarmHub && SwarmHub.isActive()) { SwarmHub.render(); return; } // [HUB]
  if (state === 'menu') { drawMenu(false); return; }
  if (state === 'dead') { drawMenu(true); return; }
  ctx.save();
  if (shake > 0) ctx.translate((Math.random() - 0.5) * 10, (Math.random() - 0.5) * 10);
  drawBackground();
  drawLevel();
  drawEnemies();
  if (window.Progress) Progress.drawBossWorld(ctx, camX, camY); // [PROG] boss palette, crown, telegraph, projectiles
  drawPlayer();
  if (window.SwarmHub) SwarmHub.drawDungeonCosmetics(ctx); // [HUB] equipped outfit tint / trail in the dungeon
  if (window.Inventory && Inventory.drawOnPlayer && state === 'play') Inventory.drawOnPlayer(ctx, player, camX, camY, PLAYER_SCALE); // [GEARVIS] equipped gear on the player sprite
  drawWeapons();
  if (window.AimHold && state === 'play') AimHold.drawWorld(ctx); // [AIM] aim line / bomb arc preview
  for (const p of particles) { ctx.globalAlpha = Math.max(0, p.life * 1.5); ctx.fillStyle = p.color; ctx.fillRect(p.x - camX - 3, p.y - camY - 3, 6, 6); }
  ctx.globalAlpha = 1;
  for (const f of floaters) { ctx.globalAlpha = Math.min(1, f.life); text(f.text, f.x - camX, f.y - camY, 16, f.color, 'center', true); }
  ctx.globalAlpha = 1;
  if (window.DamageNumbers) DamageNumbers.draw(ctx, camX, camY); // [B]
  if (window.ItemDrops) ItemDrops.draw(ctx, { x: camX, y: camY }); // [H] item drops
  ctx.restore();
  drawHUD();
  drawTouchControls();
  if (window.AimHold && state === 'play') AimHold.drawTouch(ctx); // [AIM] attack button as aim stick
  if (window.SwarmHub && state === 'play') SwarmHub.drawDungeonOverlay(ctx); // [HUB] post-boss Continue / Return to Village choice
}

// ---------------------------------------------------------------- loop
let last = performance.now();
function frame(now) {
  let dt = Math.min(0.033, (now - last) / 1000);
  last = now;
  if (window.AimHold) dt *= AimHold.timeScale(); // [AIM] subtle slow-mo (0.6x) while aiming
  // fixed substeps for stable physics
  const steps = 2;
  for (let i = 0; i < steps; i++) update(dt / steps);
  render();
  requestAnimationFrame(frame);
}

// [M] load every sprite path referenced by mobs.js (keyed 'mob:<path>')
if (window.MOBS) { // [M]
  for (const id of Object.keys(MOBS)) {
    const spr = MOBS[id] && MOBS[id].sprite;
    if (!spr) continue;
    for (const p of [].concat(spr.walk || [], spr.rest || [], spr.air || [], spr.flat || [])) {
      if (typeof p === 'string' && !ASSET_LIST['mob:' + p]) ASSET_LIST['mob:' + p] = p;
    }
  }
}
// [AIM] bind the hold-to-aim module to this game's internals
if (window.AimHold) AimHold.bind({
  canvas, VW, VH, toVirtual, touch, keys,
  isTouch: () => touchMode,
  playing: () => state === 'play',
  player: () => player,
  cam: () => ({ x: camX, y: camY }),
  level: () => level,
  solidAt: (wx, wy) => !!level && level.solid(Math.floor(wx / TILE), Math.floor(wy / TILE)),
  bombBlocked: (bx, by) => { // bomb is 22x22 centred on (bx, by); walls, ground and platforms (falling) block it
    if (!level) return false;
    const x0 = bx - 11, y0 = by - 11;
    const tx0 = Math.floor(x0 / TILE), tx1 = Math.floor((x0 + 21.99) / TILE), ty0 = Math.floor(y0 / TILE), ty1 = Math.floor((y0 + 21.99) / TILE);
    for (let ty = ty0; ty <= ty1; ty++) for (let tx = tx0; tx <= tx1; tx++) { const t = level.tile(tx, ty); if (t === SOLID || t === ONEWAY) return true; }
    return false;
  },
  consts: () => ({ SAW_RANGE: window.Progress ? Progress.sawRange() : SAW_RANGE, BOMB_VX, BOMB_VY, BOMB_GRAVITY, BOMB_BLAST_R }), // [PROG]
});
loadAssets();
resize();
requestAnimationFrame(frame);

// ---------------------------------------------------------------- debug/test hook
window.SwarmDepths = {
  get state() { return state; },
  get player() { return player; },
  get level() { return level; },
  get swarms() { return swarms; },
  get meta() { return meta; },
  get floor() { return floor; },
  get touchMode() { return touchMode; },
  get camX() { return camX; },
  get projectiles() { return projectiles; },
  get camY() { return camY; },
  get VW() { return VW; }, get VH() { return VH; }, setVirtualWidth, // [FIT] test hook / live virtual width
  get touchButtons() { return JSON.parse(JSON.stringify(touch.buttons)); }, // [FIT] test hook
  startRun, buyUpgrade, enableTouch,
  gotoFloor(n) { floor = Math.max(1, n | 0); loadFloor(false); state = 'play'; if (window.Music) Music.floor(floor); }, // [M] debug: jump to a floor // [S] music
  killEnemy, // [M] debug/testing
  aliveMobs: () => aliveMobCount(), // [GATE] test hook: living mobs on this floor (incl. boss, summons, split children)
  get exitUnlocked() { return exitUnlocked; }, // [GATE]
  get stageCount() { return window.STAGES ? STAGES.count : null; }, // [M]
  press(k) { pressed[k] = true; keys[k] = true; },
  release(k) { keys[k] = false; },
  step(dt) { update(dt); },
  get aim() { return window.AimHold ? { aiming: AimHold.isAiming(), dir: AimHold.dir(), stats: Object.assign({}, AimHold.stats), held: AimHold.held && AimHold.held.src } : null; }, // [AIM]
  get saw() { return saw; }, // [AIM]
  get progress() { return window.Progress || null; }, // [PROG] debug/testing
  get gold() { return runShards; }, // [INV] Gold collected this run
  resetMeta() { meta = { shards: 0, vitality: 0, swiftness: 0, spring: 0, dash: 0, runs: 0, bestFloor: 0, totalKills: 0 }; saveMeta(); },
};

// [PROG] bind the progression module (chests, XP/LV, rarity tiers, shield, new weapons) to game internals
if (window.Progress) Progress.bind({
  player: () => player, level: () => level, swarms: () => swarms, meta: () => meta, floor: () => floor,
  damageEnemy: (m, d, k) => damageEnemy(m, d, k), particles: (x, y, c, n) => spawnParticles(x, y, c, n),
  floater: (x, y, t, c) => floater(x, y, t, c), addGold: (n) => { runShards += window.SwarmHub ? SwarmHub.goldPickup(n) : n; }, // [HUB] Gold Obtained
});

// [HUB] bridge: lets hub.js (window.SwarmHub) reach this closure's internals and drawing helpers
window.SwarmHubBridge = { // [HUB]
  canvas, ctx, IMG, drawImg, TILE, keys, pressed, touch, consume, uiButtons, gamepadState, safeIns,
  text, panel, button, startRun, saveMeta, loadMeta,
  get VW() { return VW; }, get VH() { return VH; }, get state() { return state; }, set state(v) { state = v; },
  get meta() { return meta; }, set meta(v) { meta = v; }, get player() { return player; }, get camX() { return camX; }, get camY() { return camY; },
  get touchMode() { return touchMode; }, enableTouch, get lastSummary() { return lastSummary; }, get runGold() { return runShards; },
  get floor() { return floor; }, UPGRADES, upgradeCost,
}; // [HUB]
})();
