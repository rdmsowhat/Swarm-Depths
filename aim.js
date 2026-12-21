/* [AIM] Hold-to-aim attacks for Swarm Depths (GAM-27).
 * Loaded before game.js. game.js calls the small hooks below (all marked [AIM]);
 * without those hooks nothing here changes the game.
 *
 * Mobile : tap ATTACK = fires forward (on release, <=180 ms). Hold ATTACK ~180 ms =
 *          the button becomes an aim stick; drag to aim, release to fire. Drag back
 *          into the centre dead zone and release = cancel (if you aimed) or forward
 *          (if you never dragged). The move stick keeps working with the other thumb.
 * Desktop: hold J / X / F ~180 ms, or hold the right mouse button, to aim; mouse
 *          position relative to the player (or the arrow keys) picks the direction;
 *          release fires. A quick tap of J / X / F still fires forward.
 * While aiming the game runs at 0.6x speed (subtle slow-mo).
 */
(() => {
'use strict';
const HOLD_MS = 180;        // hold this long to enter aim mode
const DEAD_TOUCH = 22;      // virtual px: drag shorter than this = dead zone (button)
const DEAD_MOUSE = 26;      // virtual px: mouse closer than this to the player = dead zone
const STICK_R = 56;         // drawn aim-stick radius
const SLOWMO = 0.6;
const ATTACK_KEYS = ['j', 'x', 'f'];

const A = {
  api: null,
  held: null,        // { src:'touch'|'key'|'mouse', id, t0, aiming, dx, dy, leftDead, cancelled }
  shot: null,        // queued shot { aim: {x,y}|null }
  lastAim: null,     // aim kept through the wind-up so the held weapon stays pointed
  mouse: null,       // last mouse position, virtual coords
  mouseMoved: false,
  keyAimUsed: false,
  touchOrigin: null, // button centre where the aiming touch started
  keyHeld: {},
  stats: { taps: 0, aimed: 0, cancels: 0 },
};
window.AimHold = A;

const now = () => performance.now();
const norm = (x, y) => { const l = Math.hypot(x, y); return l > 0 ? { x: x / l, y: y / l } : null; };

// ---- bound by game.js: { canvas, VW, VH, toVirtual, touch, isTouch, playing, player, cam, level, solidAt, consts }
A.bind = function (api) {
  A.api = api;
  const c = api.canvas;
  const opts = { capture: true };
  if (window.PointerEvent) {
    c.addEventListener('pointerdown', onDown, opts);
    c.addEventListener('pointermove', onMove, opts);
    c.addEventListener('pointerup', onUp, opts);
    c.addEventListener('pointercancel', onCancel, opts);
  } else {
    c.addEventListener('touchstart', e => { for (const t of e.changedTouches) if (touchDown('t' + t.identifier, api.toVirtual(t.clientX, t.clientY))) { e.preventDefault(); e.stopImmediatePropagation(); } }, { passive: false, capture: true });
    c.addEventListener('touchmove', e => { for (const t of e.changedTouches) touchMove('t' + t.identifier, api.toVirtual(t.clientX, t.clientY)); }, { passive: false, capture: true });
    c.addEventListener('touchend', e => { for (const t of e.changedTouches) touchUp('t' + t.identifier); }, { capture: true });
  }
  c.addEventListener('contextmenu', e => { if (api.playing() && api.player() && api.player().weapons.length) e.preventDefault(); });
  window.addEventListener('keydown', onKeyDown, true);
  window.addEventListener('keyup', onKeyUp, true);
  window.addEventListener('blur', () => { A.held = null; A.keyHeld = {}; });
};

function canAttack() {
  const a = A.api, p = a && a.player();
  return !!(a && a.playing() && p && p.alive && p.weapons.length && p.weapon);
}
function attackButton() { return A.api.touch.buttons.attack; }
function onAttackButton(p) {
  if (!A.api.isTouch()) return false;
  const b = attackButton();
  return Math.hypot(p.x - b.x, p.y - b.y) <= b.r + 10;
}

function onDown(e) {
  const p = A.api.toVirtual(e.clientX, e.clientY);
  if (e.pointerType === 'mouse') {
    A.mouse = p;
    if (e.button === 2 && canAttack() && !A.api.isTouch()) {
      e.preventDefault(); e.stopImmediatePropagation();
      if (!A.held) { A.held = { src: 'mouse', t0: now(), aiming: false, leftDead: false }; A.mouseMoved = false; A.keyAimUsed = false; }
    }
    return;
  }
  if (touchDown(e.pointerId, p)) { e.preventDefault(); e.stopImmediatePropagation(); }
}
function touchDown(id, p) {
  if (!canAttack() || !onAttackButton(p)) return false;
  if (A.held) return true; // a second finger on the button is ignored
  const b = attackButton();
  A.held = { src: 'touch', id, t0: now(), aiming: false, dx: 0, dy: 0, leftDead: false };
  A.touchOrigin = { x: b.x, y: b.y };
  A.keyAimUsed = false;
  return true;
}
function onMove(e) {
  const p = A.api.toVirtual(e.clientX, e.clientY);
  if (e.pointerType === 'mouse') { if (!A.mouse || Math.hypot(p.x - A.mouse.x, p.y - A.mouse.y) > 1) A.mouseMoved = true; A.mouse = p; return; }
  if (touchMove(e.pointerId, p)) e.stopImmediatePropagation();
}
function touchMove(id, p) {
  const h = A.held;
  if (!h || h.src !== 'touch' || h.id !== id) return false;
  h.dx = p.x - A.touchOrigin.x; h.dy = p.y - A.touchOrigin.y;
  if (Math.hypot(h.dx, h.dy) >= DEAD_TOUCH) h.leftDead = true;
  return true;
}
function onUp(e) {
  if (e.pointerType === 'mouse') {
    if (e.button === 2 && A.held && A.held.src === 'mouse') { e.stopImmediatePropagation(); release(); }
    return;
  }
  if (touchUp(e.pointerId)) e.stopImmediatePropagation();
}
function onCancel(e) {
  const h = A.held;
  if (h && h.src === 'touch' && h.id === e.pointerId) { A.held = null; A.stats.cancels++; }
}
function touchUp(id) {
  const h = A.held;
  if (!h || h.src !== 'touch' || h.id !== id) return false;
  release();
  return true;
}

function keyName(e) { return e.key.length === 1 ? e.key.toLowerCase() : e.key; }
function onKeyDown(e) {
  const k = keyName(e);
  if (ATTACK_KEYS.includes(k)) {
    if (!canAttack()) return; // menus: leave keys alone
    e.stopImmediatePropagation();
    if (e.repeat || A.keyHeld[k]) { A.keyHeld[k] = true; return; }
    A.keyHeld[k] = true;
    if (!A.held) { A.held = { src: 'key', key: k, t0: now(), aiming: false, leftDead: false }; A.mouseMoved = false; A.keyAimUsed = false; }
    return;
  }
  if (A.held && A.held.aiming && ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(k)) A.keyAimUsed = true;
}
function onKeyUp(e) {
  const k = keyName(e);
  if (!ATTACK_KEYS.includes(k) || !A.keyHeld[k]) return;
  A.keyHeld[k] = false;
  e.stopImmediatePropagation();
  const h = A.held;
  if (h && h.src === 'key' && !ATTACK_KEYS.some(a => A.keyHeld[a])) release();
}

// current aim direction while aiming, or null when in the dead zone
A.dir = function () {
  const h = A.held;
  if (!h || !h.aiming) return null;
  const keys = A.api.keys || {};
  let kx = 0, ky = 0;
  if (keys['ArrowLeft']) kx -= 1;
  if (keys['ArrowRight']) kx += 1;
  if (keys['ArrowUp']) ky -= 1;
  if (keys['ArrowDown']) ky += 1;
  if (h.src === 'touch') {
    if (Math.hypot(h.dx, h.dy) < DEAD_TOUCH) return (kx || ky) ? norm(kx, ky) : null;
    return norm(h.dx, h.dy);
  }
  // desktop: arrow keys win while any is held (after one was pressed during this aim), else the mouse
  if ((kx || ky) && A.keyAimUsed) return norm(kx, ky);
  const p = A.api.player();
  if (!p || !A.mouse) return null;
  const cam = A.api.cam();
  const mx = A.mouse.x - (p.cx - cam.x), my = A.mouse.y - (p.cy - cam.y);
  if (Math.hypot(mx, my) < DEAD_MOUSE) return null;
  return norm(mx, my);
};

function release() {
  const h = A.held;
  A.held = null;
  if (!h) return;
  if (!h.aiming && now() - h.t0 >= HOLD_MS) h.aiming = true; // [AIM] held past the threshold even if no frame ran in between
  if (!h.aiming) { A.shot = { aim: null }; A.stats.taps++; return; } // quick tap: forward, as before
  // recompute direction for the release moment
  A.held = h;
  const d = A.dir();
  A.held = null;
  if (d) { A.shot = { aim: d }; A.lastAim = { x: d.x, y: d.y, t: now() }; A.stats.aimed++; return; }
  const dragged = h.src === 'touch' ? h.leftDead : (A.mouseMoved || A.keyAimUsed || h.leftDead);
  if (h.src !== 'touch' && !A.mouseMoved && !A.keyAimUsed) { A.shot = { aim: null }; A.stats.taps++; return; } // held still, never aimed: forward
  if (dragged) { A.stats.cancels++; return; } // dragged back to the dead zone: cancel
  A.shot = { aim: null }; A.stats.taps++;
}

A.isAiming = function () { return !!(A.held && A.held.aiming); };
A.timeScale = function () { return A.isAiming() ? SLOWMO : 1; };

// called once per update from game.js with the gathered input; returns the attack to fire (or null)
A.filterInput = function (inp) {
  const h = A.held;
  if (h && !canAttack()) { A.held = null; }
  if (h && !h.aiming && now() - h.t0 >= HOLD_MS) h.aiming = true;
  if (A.isAiming()) {
    // while aiming, the arrow keys steer the aim instead of jumping / dropping through
    inp.jumpPressed = false;
    if (h.src !== 'touch') { inp.jumpHeld = false; inp.down = false; }
    const d = A.dir();
    if (d && Math.abs(d.x) > 0.25) { /* facing follows the aim so the sprite looks that way */ const p = A.api.player(); if (p && !inp.move) p.facing = d.x > 0 ? 1 : -1; }
  }
  const s = A.shot;
  A.shot = null;
  if (s && !canAttack()) return null;
  return s;
};

// the aim used for the current shot (null = forward as before)
A.shotAim = null;
A.beginShot = function (shot) { A.shotAim = shot && shot.aim ? shot.aim : null; };
A.endShot = function () { A.shotAim = null; };

// direction the held weapon should point while aiming / winding up an aimed shot
A.heldDir = function () {
  if (A.isAiming()) return A.dir();
  if (A.lastAim && now() - A.lastAim.t < 450) return A.lastAim;
  return null;
};

// ---------------------------------------------------------------- drawing
A.drawWorld = function (ctx) {
  const a = A.api; if (!a) return;
  const p = a.player(); if (!p || !a.playing()) return;
  const cam = a.cam();
  const aiming = A.isAiming();
  if (!aiming) return;
  const d = A.dir();
  const px = p.cx - cam.x, py = p.cy - cam.y;
  ctx.save();
  if (!d) {
    // dead zone: show a small "release to cancel" marker
    ctx.globalAlpha = 0.8;
    ctx.strokeStyle = '#ff6b7a'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(px, py - p.h * 0.9, 9, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(px - 6, py - p.h * 0.9 - 6); ctx.lineTo(px + 6, py - p.h * 0.9 + 6); ctx.stroke();
    ctx.restore();
    return;
  }
  const weapon = p.weapon;
  const C = a.consts();
  if (weapon !== 'bomb') { // [PROG] saw + staffs/dagger/shuriken/hammer/sword aim straight
    // straight aim line out to the saw's range, stopping at the first wall
    const sx = px + d.x * (p.w * 0.5 + 8), sy = py + d.y * (p.h * 0.3 + 6);
    let len = C.SAW_RANGE;
    for (let t = 8; t <= C.SAW_RANGE; t += 6) {
      if (a.solidAt(p.cx + d.x * (p.w * 0.5 + 8 + t) + cam.x * 0, p.cy + d.y * (p.h * 0.3 + 6 + t))) { len = t; break; }
    }
    const ex = sx + d.x * len, ey = sy + d.y * len;
    ctx.lineCap = 'round';
    ctx.strokeStyle = 'rgba(30,20,40,0.55)'; ctx.lineWidth = 7;
    ctx.setLineDash([12, 9]);
    ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(ex, ey); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,236,150,0.95)'; ctx.lineWidth = 3.5;
    ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(ex, ey); ctx.stroke();
    ctx.setLineDash([]);
    arrowHead(ctx, ex, ey, d, 13, '#ffec96');
  } else {
    // bomb: trajectory preview of the arc, with the launch point and blast marker
    const spd = Math.hypot(C.BOMB_VX, C.BOMB_VY);
    const off = Math.max(p.w, 24) * 0.5;
    let bx = p.cx + d.x * off, by = p.cy + d.y * off; // world coords of bomb centre
    let vx = d.x * spd + p.vx * 0.3, vy = d.y * spd;
    const pts = [[bx - cam.x, by - cam.y]];
    const dt = 1 / 60;
    let end = null;
    for (let i = 0; i < 150; i++) {
      vy = Math.min(1100, vy + C.BOMB_GRAVITY * dt);
      bx += vx * dt; by += vy * dt;
      pts.push([bx - cam.x, by - cam.y]);
      if (a.bombBlocked(bx, by) || by > a.level().pixelH + 40) { end = [bx - cam.x, by - cam.y]; break; }
    }
    ctx.lineCap = 'round';
    for (let i = 0; i < pts.length; i += 3) {
      const k = i / pts.length;
      ctx.globalAlpha = 0.95 - 0.45 * k;
      ctx.fillStyle = 'rgba(30,20,40,0.55)'; ctx.beginPath(); ctx.arc(pts[i][0], pts[i][1], 5.2, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#ffb347'; ctx.beginPath(); ctx.arc(pts[i][0], pts[i][1], 3.4, 0, Math.PI * 2); ctx.fill();
    }
    ctx.globalAlpha = 0.9;
    const e = end || pts[pts.length - 1];
    ctx.strokeStyle = '#ff8a2a'; ctx.lineWidth = 2.5; ctx.setLineDash([6, 5]);
    ctx.beginPath(); ctx.arc(e[0], e[1], C.BOMB_BLAST_R, 0, Math.PI * 2); ctx.stroke();
    ctx.setLineDash([]);
  }
  ctx.restore();
};
function arrowHead(ctx, x, y, d, s, col) {
  const ang = Math.atan2(d.y, d.x);
  ctx.save(); ctx.translate(x, y); ctx.rotate(ang);
  ctx.fillStyle = col; ctx.strokeStyle = 'rgba(30,20,40,0.6)'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(s, 0); ctx.lineTo(-s * 0.6, s * 0.62); ctx.lineTo(-s * 0.6, -s * 0.62); ctx.closePath();
  ctx.fill(); ctx.stroke();
  ctx.restore();
}

// touch: the ATTACK button turns into an aim stick while aiming
A.drawTouch = function (ctx) {
  const h = A.held;
  if (!h || h.src !== 'touch' || !A.api || !A.api.isTouch()) return;
  const o = A.touchOrigin, b = attackButton();
  const heldMs = now() - h.t0;
  ctx.save();
  if (!h.aiming) {
    // hold progress ring while waiting for the 180 ms threshold
    const k = Math.min(1, heldMs / HOLD_MS);
    ctx.globalAlpha = 0.8; ctx.strokeStyle = '#ffe27a'; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.arc(b.x, b.y, b.r + 5, -Math.PI / 2, -Math.PI / 2 + k * Math.PI * 2); ctx.stroke();
    ctx.restore(); return;
  }
  ctx.globalAlpha = 0.35; ctx.fillStyle = '#1a1428';
  ctx.beginPath(); ctx.arc(o.x, o.y, STICK_R + 8, 0, Math.PI * 2); ctx.fill();
  ctx.globalAlpha = 0.85; ctx.strokeStyle = '#ffe27a'; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.arc(o.x, o.y, STICK_R + 8, 0, Math.PI * 2); ctx.stroke();
  ctx.globalAlpha = 0.5; ctx.setLineDash([4, 4]);
  ctx.beginPath(); ctx.arc(o.x, o.y, DEAD_TOUCH, 0, Math.PI * 2); ctx.stroke();
  ctx.setLineDash([]);
  const l = Math.hypot(h.dx, h.dy) || 1, cl = Math.min(l, STICK_R);
  const kx = o.x + h.dx / l * cl, ky = o.y + h.dy / l * cl;
  const d = A.dir();
  if (d) {
    ctx.globalAlpha = 0.9; ctx.strokeStyle = '#ffe27a'; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.moveTo(o.x, o.y); ctx.lineTo(kx, ky); ctx.stroke();
  }
  ctx.globalAlpha = 0.95;
  ctx.fillStyle = d ? 'rgba(230,80,110,0.95)' : 'rgba(120,110,130,0.95)';
  ctx.beginPath(); ctx.arc(kx, ky, 24, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.85)'; ctx.lineWidth = 3; ctx.stroke();
  ctx.restore();
};

// ---------------------------------------------------------------- saw travel along an aim vector
// Moves the saw in small substeps so diagonal travel can't tunnel through thin walls.
A.moveSaw = function (saw, step, sawHitsWall) {
  const n = Math.max(1, Math.ceil(step / 4));
  const s = step / n;
  for (let i = 0; i < n; i++) {
    saw.x += saw.ax * s; saw.y += saw.ay * s; saw.traveled += s;
    if (sawHitsWall(saw)) { saw.x -= saw.ax * s; saw.y -= saw.ay * s; return 'wall'; }
  }
  return null;
};
})();
