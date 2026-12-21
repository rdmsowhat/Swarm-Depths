/* Swarm Depths - [ANIM] slime animation + [ANIM-PATROL] lazy idle patrol.
 * Loaded before game.js. Visual-only except patrol(), which is the one movement change.
 * Hooks in game.js (all small, marked [ANIM] / [ANIM-PATROL]):
 *   killEnemy()        -> SlimeAnim.onDeath(m)         spawn a visual corpse (dead mob logic untouched)
 *   drawEnemies()      -> SlimeAnim.drawEnemies(...)   animated draw; falls back to old code if absent
 *   Swarm.update()     -> SlimeAnim.patrol(...)        slow wander while not alert
 * Nothing here touches m.w / m.h, pounce, split, contact, knockback, hit flash or daze stars logic. */
(() => {
'use strict';
const TILE = 48;
const TAU = Math.PI * 2;

// ---------------------------------------------------------------- tunables
const IDLE_FPS = 4.5;                 // idle ping-pong a-b-c-b
const IDLE_SEQ = [0, 1, 2, 1];
const IDLE_FADE = 0.3;                // last 30% of each idle step eases (crossfade) into the next
const WALK_FPS = 6;                   // chase walk (same as old m.anim rate)
const PATROL_WALK_FPS_MIN = 3, PATROL_WALK_FPS_MAX = 4;
const WALK_LIFT = 2.5;                // px lift at the walk frame change (x m.size)
const WALK_SQUASH = 0.06;             // scaleY squash on contact (mid-frame)
const WALK_SPREAD = 0.04;
const BLEND_T = 0.08;                 // s to blend scale when idle/walk/air changes
const AIR_SY = 1.04, AIR_SX = 0.97;   // slight stretch in the air
const HOP_MIN = 2.5, HOP_MAX = 5.0;   // s between idle hops
const HOP_DUR = 0.35, HOP_H = 7;      // s, px (x m.size)
const DEATH_SQUASH = 0.12, DEATH_FLAT = 0.15, DEATH_FADE = 0.10;
// [ANIM-PATROL]
const PATROL_SPEED_MIN = 15, PATROL_SPEED_MAX = 22.5; // px/s // [BAL] half idle patrol speed (was 30-45)
const PATROL_LEG_MIN = 1, PATROL_LEG_MAX = 3;       // tiles
const PATROL_PAUSE_MIN = 1, PATROL_PAUSE_MAX = 3;   // s
const PATROL_HOME = 3;                              // tiles from home x

const rnd = (a, b) => a + Math.random() * (b - a);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;

// own image cache (game.js IMG is private to its closure)
const imgs = {};
function img(path) {
  if (!path) return null;
  let im = imgs[path];
  if (!im) { im = new Image(); im.src = path; imgs[path] = im; }
  return im.complete && im.naturalWidth ? im : null;
}
const DEFAULT_IDLE = ['assets/enemies/slime_normal_idle_a.png', 'assets/enemies/slime_normal_idle_b.png', 'assets/enemies/slime_normal_idle_c.png'];
for (const p of DEFAULT_IDLE) img(p);
img('assets/enemies/slime_normal_flat.png');
img('assets/enemies/slime_normal_rest.png');

let lastNow = 0, vt = 0; // visual clock (s), advanced by real frame time
function tick() {
  const now = performance.now();
  let dt = lastNow ? (now - lastNow) / 1000 : 0;
  lastNow = now;
  dt = clamp(dt, 0, 0.05);
  vt += dt;
  return dt;
}

function stateOf(m) {
  if (!m.onGround) return 'air';
  return Math.abs(m.vx) > 10 ? 'walk' : 'idle';
}

function vis(m) {
  let v = m._sa;
  if (!v) {
    v = m._sa = {
      ph: Math.random() * 10,          // per-slime phase offset
      idleT: Math.random() * 10,
      walkT: Math.random() * 2,
      state: stateOf(m), prev: null, blend: 1,
      sx: 1, sy: 1, lift: 0,
      hopIn: rnd(HOP_MIN, HOP_MAX), hopT: -1,
    };
  }
  return v;
}

// returns {sx, sy, lift, shadow} for the current frame and advances visual timers
function pose(m, dt) {
  const v = vis(m);
  const size = m.size || 1;
  const st = stateOf(m);
  if (st !== v.state) { v.prev = { sx: v.sx, sy: v.sy, lift: v.lift }; v.state = st; v.blend = 0; }
  if (v.blend < 1) v.blend = Math.min(1, v.blend + dt / BLEND_T);

  let sx = 1, sy = 1, lift = 0, shadow = 0;
  const patrol = !!m._pt && m._pt.moving;
  if (st === 'walk') {
    const fps = patrol ? lerp(PATROL_WALK_FPS_MIN, PATROL_WALK_FPS_MAX, clamp((Math.abs(m.vx) - PATROL_SPEED_MIN) / (PATROL_SPEED_MAX - PATROL_SPEED_MIN), 0, 1)) : WALK_FPS;
    v.walkT += dt * fps;
    const f = v.walkT - Math.floor(v.walkT);          // 0..1 within a frame
    const h = 0.5 + 0.5 * Math.cos(TAU * f);            // 1 at frame change, 0 mid-frame (contact)
    lift = WALK_LIFT * size * h;
    sy = 1 - WALK_SQUASH * (1 - h);
    sx = 1 + WALK_SPREAD * (1 - h);
    v.hopT = -1;
  } else if (st === 'air') {
    sy = AIR_SY; sx = AIR_SX;
    v.hopT = -1;
  } else {
    v.idleT += dt * IDLE_FPS * ((m.daze > 0) ? 0.6 : 1);
    // idle hop (visual only)
    const canHop = !(m.daze > 0) && !(m.hitFlash > 0);
    if (v.hopT >= 0) {
      v.hopT += dt;
      if (v.hopT >= HOP_DUR + 0.08) { v.hopT = -1; v.hopIn = rnd(HOP_MIN, HOP_MAX); }
    } else if (canHop) {
      v.hopIn -= dt;
      if (v.hopIn <= 0) v.hopT = 0;
    }
    if (!canHop && v.hopT >= 0 && m.daze > 0) v.hopT = -1;
    if (v.hopT >= 0 && v.hopT <= HOP_DUR) {
      const p = v.hopT / HOP_DUR;
      const arc = Math.sin(Math.PI * p);
      lift = HOP_H * size * arc;
      shadow = arc;
      if (p < 0.22) { const k = 1 - p / 0.22; sy *= 1 + 0.08 * k; sx *= 1 - 0.05 * k; }          // stretch at take-off
      else if (p > 0.78) { const k = (p - 0.78) / 0.22; sy *= 1 - 0.10 * k; sx *= 1 + 0.07 * k; } // squash on landing
    } else if (v.hopT > HOP_DUR) { // brief settle squash after landing
      const k = 1 - (v.hopT - HOP_DUR) / 0.08;
      sy *= 1 - 0.08 * k; sx *= 1 + 0.05 * k;
    }
  }
  if (v.blend < 1 && v.prev) {
    const t = v.blend * v.blend * (3 - 2 * v.blend);
    sx = lerp(v.prev.sx, sx, t); sy = lerp(v.prev.sy, sy, t); lift = lerp(v.prev.lift, lift, t);
  }
  v.sx = sx; v.sy = sy; v.lift = lift;
  return { sx, sy, lift, shadow, v };
}

function drawSprite(ctx, im, dx, dy, size, flip, sx, sy, lift, alpha) {
  if (!im) return false;
  const ax = dx + size / 2, ay = dy + size;
  ctx.save();
  if (alpha !== undefined && alpha < 1) ctx.globalAlpha *= alpha;
  ctx.translate(ax, ay - lift);
  ctx.scale(flip ? -sx : sx, sy);
  ctx.drawImage(im, -size / 2, -size, size, size);
  ctx.restore();
  return true;
}

function idleFrames(spr) {
  const idle = spr && spr.idle && spr.idle.length >= 3 ? spr.idle : DEFAULT_IDLE;
  return idle;
}

// ---------------------------------------------------------------- corpses
const corpses = [];
let corpseSwarmRef = null;

function onDeath(m) {
  try {
    const spr = (m.def && m.def.sprite) || null;
    corpses.push({
      cx: m.x + m.w / 2, feet: m.y + m.h, size: m.size || 1,
      drawSize: (spr && spr.drawSize) || 44,
      rest: (spr && spr.rest) || 'assets/enemies/slime_normal_rest.png',
      flat: (spr && spr.flat) || 'assets/enemies/slime_normal_flat.png',
      tint: spr && spr.tint, facing: m.facing, t: 0,
      group: m.group,
    });
    if (corpses.length > 60) corpses.shift();
  } catch (e) { /* visual only */ }
}

function drawCorpses(ctx, camX, camY, dt, swarms) {
  // drop corpses when the floor (swarm list) changes
  if (swarms !== corpseSwarmRef) { corpses.length = 0; corpseSwarmRef = swarms; }
  const total = DEATH_SQUASH + DEATH_FLAT + DEATH_FADE;
  for (let i = corpses.length - 1; i >= 0; i--) {
    const c = corpses[i];
    c.t += dt;
    if (c.t >= total) { corpses.splice(i, 1); continue; }
    const size = c.drawSize * c.size;
    const dx = c.cx - camX - size / 2, dy = c.feet - camY - size + 4 * c.size;
    let sx = 1, sy = 1, alpha = 1, path = c.rest;
    if (c.t < DEATH_SQUASH) {
      const k = c.t / DEATH_SQUASH;
      const e = 1 - (1 - k) * (1 - k);
      sy = lerp(1, 0.4, e); sx = lerp(1, 1.3, e);
    } else {
      path = c.flat;
      if (c.t > DEATH_SQUASH + DEATH_FLAT) alpha = 1 - (c.t - DEATH_SQUASH - DEATH_FLAT) / DEATH_FADE;
    }
    const im = img(path);
    if (!im) continue;
    if (c.tint) ctx.filter = c.tint;
    drawSprite(ctx, im, dx, dy, size, c.facing > 0, sx, sy, 0, Math.max(0, alpha));
    ctx.filter = 'none';
  }
}

// ---------------------------------------------------------------- enemies
function drawEnemies(ctx, swarms, camX, camY, VW, drawDazeStars) {
  const dt = tick();
  drawCorpses(ctx, camX, camY, dt, swarms); // behind live slimes, so split children pop out on top
  for (const s of swarms) for (const m of s.members) {
    if (!m.alive) continue;
    const x = m.x - camX, y = m.y - camY;
    if (x < -TILE || x > VW + TILE) continue;
    const spr = (m.def && m.def.sprite) || null;
    const size = ((spr && spr.drawSize) || 44) * (m.size || 1);
    const dx = x + m.w / 2 - size / 2, dy = y + m.h - size + 4 * (m.size || 1);
    const P = pose(m, dt);
    const v = P.v;
    const flip = m.facing > 0;
    const rest = (spr && spr.rest) || 'assets/enemies/slime_normal_rest.png';
    const walk = (spr && spr.walk && spr.walk.length) ? spr.walk : ['assets/enemies/slime_normal_walk_a.png', 'assets/enemies/slime_normal_walk_b.png'];

    if (m.hitFlash > 0) ctx.filter = 'brightness(2.5)';
    else if (spr && spr.tint) ctx.filter = spr.tint;

    if (P.shadow > 0.01) { // faint ground shadow while idly hopping
      ctx.save();
      ctx.globalAlpha *= 0.22 * P.shadow;
      ctx.fillStyle = '#000';
      ctx.beginPath();
      ctx.ellipse(x + m.w / 2, dy + size - 1, size * 0.36 * (1 - 0.25 * P.shadow), size * 0.07, 0, 0, TAU);
      ctx.fill();
      ctx.restore();
    }

    let drawn = false;
    if (v.state === 'walk') {
      const i = Math.floor(v.walkT) % walk.length;
      drawn = drawSprite(ctx, img(walk[i]), dx, dy, size, flip, P.sx, P.sy, P.lift);
    } else if (v.state === 'air') {
      drawn = drawSprite(ctx, img((spr && spr.air) || rest), dx, dy, size, flip, P.sx, P.sy, P.lift);
    } else {
      const fr = idleFrames(spr);
      const t = v.idleT + v.ph;
      const step = Math.floor(t), f = t - step;
      const a = fr[IDLE_SEQ[step % 4] % fr.length];
      const b = fr[IDLE_SEQ[(step + 1) % 4] % fr.length];
      let k = 0;
      if (f > 1 - IDLE_FADE) { const q = (f - (1 - IDLE_FADE)) / IDLE_FADE; k = q * q * (3 - 2 * q); }
      drawn = drawSprite(ctx, img(a), dx, dy, size, flip, P.sx, P.sy, P.lift);
      if (drawn && k > 0.01 && b !== a) drawSprite(ctx, img(b), dx, dy, size, flip, P.sx, P.sy, P.lift, k);
    }
    if (!drawn) {
      ctx.fillStyle = '#6fcf4f'; ctx.beginPath(); ctx.ellipse(x + m.w / 2, y + m.h / 2, m.w / 2, m.h / 2, 0, 0, TAU); ctx.fill();
    }
    ctx.filter = 'none';
    if (m.daze > 0) drawDazeStars(x + m.w / 2, y - 6 * (m.size || 1), m.size || 1); // [B]
  }
}

// ---------------------------------------------------------------- [ANIM-PATROL]
function wallAhead(m, level, dir) {
  const fx = dir > 0 ? m.x + m.w + 3 : m.x - 3;
  const tx = Math.floor(fx / TILE);
  const ty0 = Math.floor(m.y / TILE), ty1 = Math.floor((m.y + m.h - 0.01) / TILE);
  for (let ty = ty0; ty <= ty1; ty++) if (level.solid(tx, ty)) return true;
  return false;
}
function canGo(m, level, dir, groundAhead) {
  if (!groundAhead(m, level, dir)) return false;
  if (wallAhead(m, level, dir)) return false;
  const p = m._pt;
  if (p && (m.cx + dir * 4 - p.home) * dir > PATROL_HOME * TILE) return false; // stay near home
  return true;
}
function startPause(p) { p.moving = false; p.t = rnd(PATROL_PAUSE_MIN, PATROL_PAUSE_MAX); }
function startLeg(p, m, level, groundAhead) {
  let dir = Math.random() < 0.6 ? -p.dir : p.dir; // usually turn around
  if (!canGo(m, level, dir, groundAhead)) dir = -dir;
  if (!canGo(m, level, dir, groundAhead)) { startPause(p); return; }
  p.dir = dir; p.moving = true; p.leg = rnd(PATROL_LEG_MIN, PATROL_LEG_MAX) * TILE; p.walked = 0;
  m.facing = dir;
}

// Called after separation, before movement integration. Only acts when the swarm is not alert.
function patrol(m, dt, level, chasing, groundAhead) {
  const p = m._pt || (m._pt = { home: m.cx, dir: Math.random() < 0.5 ? -1 : 1, moving: false, t: rnd(0.3, PATROL_PAUSE_MAX), leg: 0, walked: 0, speed: rnd(PATROL_SPEED_MIN, PATROL_SPEED_MAX) });
  if (chasing) { p.moving = false; p.t = Math.max(p.t, 0.5); return; } // chase code owns vx
  if (!m.onGround || m.daze > 0) { p.moving = false; return; }
  if (Math.abs(m.vx) > 80) { p.moving = false; return; } // leave knockback alone
  if (!p.moving) {
    m.vx = 0;
    p.t -= dt;
    if (p.t <= 0) startLeg(p, m, level, groundAhead);
    if (!p.moving) return;
  }
  if (!canGo(m, level, p.dir, groundAhead)) {
    // edge, wall or home limit ahead: stop this leg and pause, then pick a new direction
    m.vx = 0; startPause(p); return;
  }
  m.vx = p.dir * p.speed;
  m.facing = p.dir;
  p.walked += p.speed * dt;
  if (p.walked >= p.leg) { m.vx = 0; startPause(p); }
}

window.SlimeAnim = { drawEnemies, onDeath, patrol, corpses, version: 1 };
})();
