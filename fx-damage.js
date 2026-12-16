/* Swarm Depths - [B] floating damage numbers.
 * Shows the damage dealt above a slime whenever it is hurt (saw, bomb, stomp,
 * dash, aura). Pooled and capped so it stays cheap. World-space coordinates:
 * draw() subtracts the camera offset, like the game's own floaters. */
(() => {
'use strict';

const CAP = 60;          // max live numbers
const LIFE = 1.0;        // seconds on screen
const RISE = 46;         // px/s upward drift
const BIG = 2;           // damage at or above this is drawn yellow and larger

const pool = [];
const live = [];

function get() {
  return pool.pop() || { x: 0, y: 0, vx: 0, vy: 0, text: '', big: false, t: 0, life: LIFE, size: 20 };
}

const DamageNumbers = {
  spawn(x, y, amount, opts) {
    opts = opts || {};
    const n = Number(amount);
    if (!isFinite(n) || n <= 0) return;
    if (live.length >= CAP) { pool.push(live.shift()); }
    // stack/offset: count recent numbers near this spot and nudge the new one
    let near = 0;
    for (const d of live) if (d.t < 0.45 && Math.abs(d.x - x) < 40 && Math.abs(d.baseY - y) < 40) near++;
    const d = get();
    const side = near % 2 ? 1 : -1;
    d.x = x + (near ? side * (10 + 6 * Math.floor(near / 2)) : 0) + (Math.random() - 0.5) * 6;
    d.baseY = y;
    d.y = y - 16 - near * 14;
    d.vx = (near ? side * 14 : 0) + (Math.random() - 0.5) * 16;
    d.vy = -RISE;
    d.text = String(Math.round(n));
    d.big = opts.big !== undefined ? !!opts.big : n >= BIG;
    if (opts.color) d.color = opts.color; else d.color = null;
    d.t = 0;
    d.life = opts.life || LIFE;
    d.size = d.big ? 26 : 20;
    live.push(d);
    return d;
  },
  update(dt) {
    for (let i = live.length - 1; i >= 0; i--) {
      const d = live[i];
      d.t += dt;
      d.x += d.vx * dt;
      d.y += d.vy * dt;
      d.vy += 22 * dt;           // ease the rise
      d.vx *= Math.max(0, 1 - 3 * dt);
      if (d.t >= d.life) { live.splice(i, 1); pool.push(d); }
    }
  },
  draw(ctx, camX, camY) {
    if (!live.length) return;
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    ctx.miterLimit = 2;
    for (const d of live) {
      const k = d.t / d.life;                  // 0 -> 1
      // pop-in: quick scale up then settle
      let scale = 1;
      if (d.t < 0.12) scale = 0.5 + 0.75 * (d.t / 0.12);
      else if (d.t < 0.24) scale = 1.25 - 0.25 * ((d.t - 0.12) / 0.12);
      const alpha = k < 0.6 ? 1 : Math.max(0, 1 - (k - 0.6) / 0.4);
      const px = Math.round(d.size * scale);
      ctx.globalAlpha = alpha;
      ctx.font = 'bold ' + px + 'px "Arial Black", Arial, sans-serif';
      const sx = d.x - camX, sy = d.y - camY;
      ctx.lineWidth = Math.max(3, px * 0.22);
      ctx.strokeStyle = 'rgba(20, 12, 30, 0.95)';
      ctx.strokeText(d.text, sx + 1, sy + 2);
      ctx.strokeText(d.text, sx, sy);
      ctx.fillStyle = d.color || (d.big ? '#ffe14a' : '#ffffff');
      ctx.fillText(d.text, sx, sy);
    }
    ctx.restore();
  },
  clear() { while (live.length) pool.push(live.pop()); },
  get count() { return live.length; },
  get items() { return live.map(d => ({ x: d.x, y: d.y, text: d.text, big: d.big, t: d.t })); },
};

window.DamageNumbers = DamageNumbers;
})();
