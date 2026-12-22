/* Swarm Depths - [PROG] progression + [BAL] balance module.
 * Saw-only start (Common), weapon rarity tiers (Common/Rare/Epic/Legendary), chests with random loot,
 * XP bar + player LV, percentage level-up scaling, Shield, and 7 chest weapons:
 * Bomb, Fire Staff, Electric Staff, Throwing Dagger, Shuriken, Hammer, Short Sword.
 * Loaded after game.js. Uses window.Progress.bind(api) so it can reach game internals. */
window.Progress = (() => {
'use strict';
let A = null; // api from game.js
const TILE = 48;

// ---------------------------------------------------------------- rarity tiers [PROG]
const RARITY = [
  { name: 'Common',    color: '#e2e8f0', dmg: 1.0,  rate: 1.0,  spd: 1.0 },
  { name: 'Rare',      color: '#3b82f6', dmg: 1.3,  rate: 0.92, spd: 1.1 },
  { name: 'Epic',      color: '#a855f7', dmg: 1.65, rate: 0.85, spd: 1.2 },
  { name: 'Legendary', color: '#f59e0b', dmg: 2.1,  rate: 0.78, spd: 1.3 },
];
const WEAPON_IDS = ['blade', 'bomb', 'fire_staff', 'electric_staff', 'dagger', 'shuriken', 'hammer', 'short_sword'];
const CHEST_WEAPONS = ['bomb', 'fire_staff', 'electric_staff', 'dagger', 'shuriken', 'hammer', 'short_sword'];
const WNAME = { blade: 'Saw', bomb: 'Bomb', fire_staff: 'Fire Staff', electric_staff: 'Electric Staff', dagger: 'Throwing Dagger', shuriken: 'Shuriken', hammer: 'Hammer', short_sword: 'Short Sword' };
const COOLDOWN = { fire_staff: 0.45, electric_staff: 0.32, dagger: 0.24, shuriken: 0.36, hammer: 0.8, short_sword: 0.34 };

// ---------------------------------------------------------------- run state [PROG]
let R = null;
// [LVLSAVE] player level + XP persist across runs, death, Hub returns and reloads (localStorage)
const LVL_KEY = 'swarm_depths_player_level';
function loadLevelSave() {
  try {
    const v = JSON.parse(localStorage.getItem(LVL_KEY) || 'null');
    if (v && typeof v === 'object') {
      const level = Math.max(1, Math.min(9999, v.level | 0));
      const xp = Math.max(0, Math.min(xpNeed(level) - 1, Math.floor(+v.xp || 0)));
      return { level, xp };
    }
  } catch (e) {}
  return { level: 1, xp: 0 };
}
function saveLevel() {
  if (!R) return;
  try { localStorage.setItem(LVL_KEY, JSON.stringify({ level: R.level, xp: R.xp })); } catch (e) { /* storage unavailable */ }
}
function newRun() {
  const saved = loadLevelSave(); // [LVLSAVE] keep level-ups instead of resetting to LV 1
  R = { level: saved.level, xp: saved.xp, xpNext: xpNeed(saved.level), tiers: { blade: 0 }, shield: 0, shieldMax: 50,
        toasts: [], chestLog: [], levelUps: 0, killsXp: 0 };
  const p = A.player();
  if (p) { p.weapons = ['blade']; p.weapon = 'blade'; applyMaxHp(p, true); R.shieldMax = p.maxHp; } // [BAL] saw only at start
}
// [SCALE] smooth power XP curve for heavy leveling: LV1->2 still 6 XP, early levels pop fast,
// then each level costs steadily more so a full 1-150 run lands around LV 85-100 (grinders ~LV 130).
function xpNeed(lv) { return Math.round(6 + (lv - 1) * 4.5 + Math.pow(lv - 1, 1.45) * 1.2); }
// [SCALE] tiered / diminishing percentage growth per level-up (the level being reached):
//   LV 2-20 strong (same as before: +10% HP, +8% DMG), LV 21-50 steady, LV 51-100 gentle, LV 101+ gentle.
// No exponential runaway: LV 100 is ~2.1K HP instead of ~626K.
const HP_GROWTH  = [[20, 0.10], [50, 0.035], [100, 0.018], [Infinity, 0.010]];
const DMG_GROWTH = [[20, 0.08], [50, 0.030], [100, 0.016], [Infinity, 0.010]];
function tieredMult(lv, bands) {
  let m = 1;
  for (let k = 2; k <= lv; k++) { for (const [until, pct] of bands) { if (k <= until) { m *= 1 + pct; break; } } }
  return m;
}
function growthAt(lv, bands) { for (const [until, pct] of bands) { if (lv <= until) return pct; } return 0; }
// [SCALE] compact HUD numbers: 12500 -> 12.5K, 2400000 -> 2.4M (unchanged below 10000)
function fmtNum(n) {
  n = Math.round(n);
  if (Math.abs(n) < 10000) return String(n);
  if (Math.abs(n) < 1e6) return (n / 1e3).toFixed(Math.abs(n) < 1e5 ? 1 : 0).replace(/\.0$/, '') + 'K';
  return (n / 1e6).toFixed(1).replace(/\.0$/, '') + 'M';
}
// [SCALE] enemy floor scaling matched to the expected leveled player (middle-game curve).
// Slimes: floors 1-8 unchanged; HP ramps from floor 9, pounce damage from floor 6.
function slimeHpFor(floor, baseHp) { return floor <= 8 ? baseHp : Math.max(baseHp, Math.round(2 * Math.pow(floor / 5, 0.85))); }
function slimeAtkMult(floor) { return floor <= 5 ? 1 : Math.pow(1 + (floor - 5) / 11, 1.0); }
function slimeChildHp(floor, baseHp) { return floor <= 8 ? baseHp : Math.max(baseHp, Math.round(slimeHpFor(floor, 2) * 0.35)); }
// Bosses (floors 5-150): floor 5 Slime King unchanged (20 HP, original damage).
function bossHpFor(floor) { return Math.round(20 * Math.pow(Math.max(5, floor) / 5, 1.55)); }
function bossAtkMult(floor) { return Math.pow(1 + Math.max(0, floor - 5) / 10, 1.0); }
function tierOf(kind) { return (R && R.tiers[kind] != null) ? R.tiers[kind] : 0; }
function lvl() { return R ? R.level : 1; }
function dmgMult() { return tieredMult(lvl(), DMG_GROWTH) * (window.Inventory ? Inventory.dmgMult() : 1); } // [INV] rings / elixir            // [PROG] +8% damage per level
function rateMult() { return Math.min(1.3, Math.pow(1.03, lvl() - 1)) * (window.Inventory ? Inventory.rateMult() : 1); } // [INV] rings // [PROG] +3% attack rate per level, cap +30%
function moveMult() { return Math.min(1.3, Math.pow(1.03, lvl() - 1)); } // [PROG] +3% move speed per level, cap +30%
function hpMult() { return tieredMult(lvl(), HP_GROWTH); }          // [SCALE] tiered +10% / +3.5% / +1.8% / +1% max HP per level

// max HP = (50 + 20 per Vitality shop level) * 1.10^(LV-1)  [BAL] 50 HP start, shop upgrades stack on the 50 base
function baseMaxHp(p) { const meta = A.meta(); return 50 + (meta.vitality || 0) * 20; }
function applyMaxHp(p, full) {
  const nm = Math.round(baseMaxHp(p) * hpMult());
  const old = p.maxHp;
  p.maxHp = nm;
  if (full) p.hp = nm; else p.hp = Math.min(nm, p.hp + Math.max(0, nm - old));
}

function toast(text, color) { if (!R) return; R.toasts.push({ text, color: color || '#fff', t: 2.4 }); if (R.toasts.length > 3) R.toasts.shift(); }

// ---------------------------------------------------------------- XP [PROG]
function xpFor(m) {
  if ((m.gen || 0) > 0) return 1;            // split children: 1 XP
  const hp = ((m.def && m.def.stats) || {}).hp ?? 2;
  const bonus = (m.diff && m.diff.hpBonus) || 0;
  return (hp + bonus) >= 3 ? 3 : 2;          // normal 2 XP, tougher 3 XP
}
function onKill(m) {
  if (!R) return;
  if (m.boss) return; // [PROG] boss rewards handled in onBossDead
  const x = xpFor(m);
  A.floater(m.cx, m.y - 14, '+' + x + ' XP', '#8be9ff');
  addXp(x);
}
function addXp(x) {
  if (!R) return;
  if (window.Inventory) x = Inventory.scaleXp(x); // [INV] earrings
  R.xp += x; R.killsXp += x;
  let guard = 0;
  while (R.xp >= R.xpNext && guard++ < 500) { R.xp -= R.xpNext; levelUp(); }
  saveLevel(); // [LVLSAVE]
}
function levelUp() {
  const p = A.player();
  R.level++; R.levelUps++;
  R.xpNext = xpNeed(R.level);
  saveLevel(); // [LVLSAVE]
  const oldMax = p.maxHp;
  const nm = Math.round(baseMaxHp(p) * hpMult());
  p.maxHp = nm;
  const gained = nm - oldMax;
  p.hp = Math.min(nm, p.hp + gained + Math.round(nm * 0.2)); // heal the gained HP + ~20% of max HP
  R.shieldMax = nm;
  const hpPct = +(growthAt(R.level, HP_GROWTH) * 100).toFixed(1), dmgPct = +(growthAt(R.level, DMG_GROWTH) * 100).toFixed(1); // [SCALE]
  toast('LEVEL UP! LV ' + R.level + ' \u00b7 +' + hpPct + '% HP \u00b7 +' + dmgPct + '% DMG', '#ffe27a');
  A.particles(p.cx, p.y, '#ffe27a', 22);
  sfx('levelup');
}

// ---------------------------------------------------------------- weapons: stats [PROG]
function sawDamage() { return 2 * RARITY[tierOf('blade')].dmg * dmgMult(); }
function sawSpeed() { return 560 * RARITY[tierOf('blade')].spd; }
function sawRange() { return 300 * (1 + 0.12 * tierOf('blade')); }
function sawReturn() { return 640 * RARITY[tierOf('blade')].spd; }
function cooldownFor(kind, base) { return base * RARITY[tierOf(kind)].rate / rateMult(); }
function rarityRate(kind) { return RARITY[tierOf(kind)].rate; }
function bombDamage() { return 2 * RARITY[tierOf('bomb')].dmg * dmgMult(); }
function bombBlastMult() { return 1 + 0.12 * tierOf('bomb'); }

function weaponLabel(kind) {
  const t = tierOf(kind);
  return WNAME[kind] ? (RARITY[t].name + ' ' + WNAME[kind]) : kind;
}
function weaponColor(kind) { return RARITY[tierOf(kind)].color; }

// give / upgrade a weapon from a chest; returns toast text
function grantWeapon(kind, rolledTier) {
  const p = A.player();
  if (!p.weapons.includes(kind)) {
    p.weapons.push(kind);
    R.tiers[kind] = rolledTier;
    p.weapon = kind; // newest pickup becomes active
    return { text: RARITY[rolledTier].name + ' ' + WNAME[kind] + '!', color: RARITY[rolledTier].color };
  }
  const cur = tierOf(kind);
  if (cur >= 3) { addGold(8); return { text: WNAME[kind] + ' already Legendary! +8 Gold', color: '#ffe27a' }; }
  R.tiers[kind] = cur + 1;
  return { text: RARITY[cur + 1].name + ' ' + WNAME[kind] + '!', color: RARITY[cur + 1].color };
}
function addGold(n) { if (window.Inventory) n = Inventory.scaleGold(n); A.addGold(n); } // [INV] earrings

// rarity roll weighted by floor [PROG]
function rollRarity(floor) {
  const f = Math.max(0, Math.min(149, floor - 1)) / 149;
  const w = [60 - 45 * f, 28 + 2 * f, 10 + 25 * f, 2 + 18 * f];
  let r = Math.random() * (w[0] + w[1] + w[2] + w[3]);
  for (let i = 0; i < 4; i++) { if (r < w[i]) return i; r -= w[i]; }
  return 0;
}

// ---------------------------------------------------------------- chests [PROG]
let chests = [];
function solidBelow(L, tx, ty) { const t = L.tile(tx, ty + 1); return t === 1 || t === 2; }
function placeChests(L, floor, rngNext) {
  chests = [];
  // [PROG] boss setup moved to onFloorStart(), called after the floor's swarms are spawned
  const w = L.w;
  // candidate standing spots: ground segments and one-way / solid platform tops, away from spawn & exit
  const spots = [];
  for (let tx = 9; tx < w - 6; tx++) {
    for (let ty = 1; ty < L.h - 1; ty++) {
      if (L.tile(tx, ty) !== 0) continue;
      if (!solidBelow(L, tx, ty)) continue;
      if (L.tile(tx, ty - 1) === 1) continue;
      const onGround = L.ground[tx] === ty + 1;
      const plat = !onGround;
      // reachable: platforms up to 3 tiles above the ground below are jumpable
      if (plat) { let g = ty + 1; while (g < L.h && L.ground[tx] == null) g++; const gr = L.ground[tx]; if (gr != null && gr - (ty + 1) > 3) continue; }
      // avoid spikes
      if (L.tile(tx, ty) === 3) continue;
      spots.push({ tx, ty, plat });
    }
  }
  const n = rngNext() < 0.5 ? 1 : 2;
  // one chest early in the floor (first ~quarter) so it is easy to find, others later
  for (let tx = 6; tx <= 7; tx++) { const ty = L.ground[tx]; if (ty != null && L.tile(tx, ty - 1) === 0) spots.push({ tx, ty: ty - 1, plat: false, start: true }); } // [PROG] a chest near the start of the floor, in view
  const early = spots.filter(s => s.start || s.tx < 9 + (w - 15) * 0.35);
  const late = spots.filter(s => s.tx >= 9 + (w - 15) * 0.35);
  const pick = (arr) => arr.length ? arr[Math.floor(rngNext() * arr.length)] : null;
  const chosen = [];
  const startSpots = early.filter(s => s.start); const a = pick(startSpots.length ? startSpots : (early.length ? early : spots)); if (a) chosen.push(a);
  if (n === 2) { const b = pick(late.filter(s => !a || Math.abs(s.tx - a.tx) > 6)); if (b) chosen.push(b); }
  for (const s of chosen) chests.push({ x: s.tx * TILE + 6, y: (s.ty + 1) * TILE - 30, w: 36, h: 30, open: false, t: 0, pop: 0, plat: s.plat, tx: s.tx, ty: s.ty, tier: rollChestTier(floor, rngNext) }); // [PROG] chest tier
}
function updateChests(dt) {
  const p = A.player();
  for (const c of chests) {
    c.t += dt;
    if (c.open) { c.pop = Math.min(1, c.pop + dt * 3); continue; }
    if (p.alive && p.x < c.x + c.w + 6 && p.x + p.w > c.x - 6 && p.y < c.y + c.h && p.y + p.h > c.y - 4) openChest(c);
  }
  if (R) for (const t of R.toasts) t.t -= dt;
  if (R) R.toasts = R.toasts.filter(t => t.t > 0);
  updateShots(dt);
  updateSlash(dt);
}
function openChest(c, forced) {
  c.open = true; c.pop = 0;
  sfx('chest');
  A.particles(c.x + c.w / 2, c.y, '#ffd24d', 18);
  A.particles(c.x + c.w / 2, c.y, '#fff3b0', 8);
  const tier = c.tier || 0;
  const tname = CHEST_TIERS[tier].name;
  let results = [];
  let jack = false;
  if (forced) results.push(lootOne(tier, forced === 'saw_upgrade' ? 'saw_upgrade' : forced));
  else if (tier >= 3 && Math.random() < 0.25) { jack = true; results = jackpot(tier); }
  else { const n = chestRollCount(tier); for (let i = 0; i < n; i++) results.push(lootOne(tier)); }
  if (window.Inventory) Inventory.onChestOpened(c, results, tier); // [INV] chance at backpack consumables + armor / accessories
  const list = results.map(r => r.text).join(', ');
  const text = (jack ? 'JACKPOT ' : '') + tname + '! ' + list;
  const color = jack ? '#ffd23f' : CHEST_TIERS[tier].text;
  R.chestLog.push(text);
  toast(text, color);
  A.floater(c.x + c.w / 2, c.y - 10, (jack ? 'JACKPOT! ' : '') + tname + '!', color);
  c.results = results;
}
// True random roll across the pool [PROG]
function rollLoot(forced) {
  const p = A.player();
  const pool = ['gold', 'health', 'xp', 'shield'];
  for (const k of CHEST_WEAPONS) if (!p.weapons.includes(k) || tierOf(k) < 3) pool.push(k);
  if (tierOf('blade') < 3) pool.push('saw_upgrade');
  // owned weapons below Legendary can be upgraded; add an extra "upgrade" entry for any owned weapon
  const upg = p.weapons.filter(k => tierOf(k) < 3);
  if (upg.length) pool.push('upgrade');
  let kind = forced && pool.includes(forced) ? forced : pool[Math.floor(Math.random() * pool.length)];
  if (forced && !pool.includes(forced)) kind = forced;
  const floor = A.floor();
  if (kind === 'gold') { const n = 5 + Math.floor(Math.random() * 8) + Math.floor(floor / 2); addGold(n); return { kind, text: 'Chest: +' + n + ' Gold!', short: '+' + n + ' Gold', color: '#ffe27a' }; }
  if (kind === 'health') { const n = 15 + Math.floor(Math.random() * 6); if (window.Inventory) return Inventory.chestHealth(p, n); /* [INV] */ const before = p.hp; p.hp = Math.min(p.maxHp, p.hp + n); return { kind, text: 'Chest: Health! +' + Math.round(p.hp - before) + ' HP', short: '+' + n + ' HP', color: '#ff8aa0' }; }
  if (kind === 'xp') { const n = 3 + Math.floor(Math.random() * 4); addXp(n); return { kind, text: 'Chest: +' + n + ' XP!', short: '+' + n + ' XP', color: '#8be9ff' }; }
  if (kind === 'shield') { const n = 20 + Math.floor(Math.random() * 6); if (window.Inventory) return Inventory.chestShield(R, n); /* [INV] */ const before = R.shield; R.shield = Math.min(R.shieldMax, R.shield + n); return { kind, text: '+' + n + ' Shield!' + (R.shield === before ? ' (full)' : ''), short: '+' + n + ' Shield', color: '#6fe3ff' }; }
  if (kind === 'saw_upgrade') { const r = grantWeapon('blade', 0); return { kind, text: 'Chest: ' + r.text, short: r.text, color: r.color }; }
  if (kind === 'upgrade') { const k = upg[Math.floor(Math.random() * upg.length)]; const r = grantWeapon(k, 0); return { kind, text: 'Chest: ' + r.text, short: r.text, color: r.color }; }
  if (CHEST_WEAPONS.includes(kind)) {
    const owned = p.weapons.includes(kind);
    const r = grantWeapon(kind, owned ? 0 : rollRarity(floor));
    return { kind, text: 'Chest: ' + r.text, short: r.text, color: r.color };
  }
  addGold(5); return { kind: 'gold', text: 'Chest: +5 Gold!', short: '+5 Gold', color: '#ffe27a' };
}

function drawChest(ctx, c, camX, camY) {
  const x = c.x - camX, y = c.y - camY;
  if (x < -60 || x > 1020) return;
  ctx.save();
  // shadow
  ctx.fillStyle = 'rgba(0,0,0,0.25)'; ctx.beginPath(); ctx.ellipse(x + 18, y + 31, 20, 4, 0, 0, Math.PI * 2); ctx.fill();
  const CT = CHEST_TIERS[c.tier || 0]; // [PROG] chest tier visuals
  const wood = CT.body, woodD = CT.bodyD, gold = CT.trim, goldD = CT.trimD, out = CT.out;
  if (!c.open) { ctx.save(); ctx.globalAlpha = 0.9; const gg = ctx.createRadialGradient(x + 18, y + 16, 6, x + 18, y + 16, 40); gg.addColorStop(0, CT.glow); gg.addColorStop(1, 'rgba(0,0,0,0)'); ctx.fillStyle = gg; ctx.fillRect(x - 24, y - 26, 84, 84); ctx.restore(); }
  ctx.lineWidth = 2; ctx.strokeStyle = out;
  if (!c.open) {
    const bob = Math.sin(c.t * 2.5) * 1.2;
    ctx.translate(0, bob);
    // glow
    const gl = ctx.createRadialGradient(x + 18, y + 16, 4, x + 18, y + 16, 34);
    gl.addColorStop(0, 'rgba(255,220,90,0.35)'); gl.addColorStop(1, 'rgba(255,220,90,0)');
    ctx.fillStyle = gl; ctx.fillRect(x - 18, y - 20, 72, 72);
    // lid (rounded top)
    ctx.fillStyle = wood; ctx.beginPath(); ctx.moveTo(x, y + 13); ctx.lineTo(x, y + 6); ctx.quadraticCurveTo(x + 18, y - 8, x + 36, y + 6); ctx.lineTo(x + 36, y + 13); ctx.closePath(); ctx.fill(); ctx.stroke();
    // body
    ctx.fillStyle = woodD; ctx.fillRect(x, y + 13, 36, 17); ctx.strokeRect(x, y + 13, 36, 17);
    // gold bands
    ctx.fillStyle = gold; ctx.fillRect(x + 5, y + 1, 4, 29); ctx.fillRect(x + 27, y + 1, 4, 29);
    ctx.fillStyle = gold; ctx.fillRect(x, y + 12, 36, 3);
    // lock
    ctx.fillStyle = gold; ctx.fillRect(x + 15, y + 12, 6, 8); ctx.strokeRect(x + 15, y + 12, 6, 8);
    ctx.fillStyle = out; ctx.fillRect(x + 17.5, y + 15, 1.5, 3);
  } else {
    const k = c.pop;
    // glow from inside
    const gl = ctx.createRadialGradient(x + 18, y + 10, 2, x + 18, y + 10, 30 + 10 * k);
    gl.addColorStop(0, 'rgba(255,240,170,' + (0.8 * (1 - k * 0.5)).toFixed(2) + ')'); gl.addColorStop(1, 'rgba(255,220,90,0)');
    ctx.fillStyle = gl; ctx.fillRect(x - 24, y - 30, 84, 70);
    // open lid, tilted back
    ctx.save(); ctx.translate(x, y + 12); ctx.rotate(-1.15 - 0.1 * k);
    ctx.fillStyle = wood; ctx.fillRect(0, -12, 36, 12); ctx.strokeRect(0, -12, 36, 12);
    ctx.fillStyle = gold; ctx.fillRect(5, -12, 4, 12); ctx.fillRect(27, -12, 4, 12);
    ctx.restore();
    // inside
    ctx.fillStyle = '#2a1608'; ctx.fillRect(x + 1, y + 11, 34, 5);
    ctx.fillStyle = woodD; ctx.fillRect(x, y + 14, 36, 16); ctx.strokeRect(x, y + 14, 36, 16);
    ctx.fillStyle = gold; ctx.fillRect(x + 5, y + 14, 4, 16); ctx.fillRect(x + 27, y + 14, 4, 16);
    ctx.fillStyle = goldD; ctx.fillRect(x, y + 13, 36, 2);
    if (k < 1) { // sparkle pop
      ctx.fillStyle = '#fff6c2';
      for (let i = 0; i < 5; i++) { const a = -Math.PI / 2 + (i - 2) * 0.45; const d = 10 + 26 * k; star(ctx, x + 18 + Math.cos(a) * d, y + 8 + Math.sin(a) * d, 3.5 * (1 - k) + 1); }
    }
  }
  if ((c.tier || 0) >= 2) { ctx.fillStyle = (c.tier === 3) ? '#e0203a' : '#a855f7'; ctx.strokeStyle = '#fff'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(x + 18, y + 16); ctx.lineTo(x + 22, y + 21); ctx.lineTo(x + 18, y + 26); ctx.lineTo(x + 14, y + 21); ctx.closePath(); ctx.fill(); }
  if (c.tier === 3) { ctx.strokeStyle = '#ffd23f'; ctx.lineWidth = 2; ctx.strokeRect(x - 2, y + 10, 40, 22); }
  ctx.restore();
}
function star(ctx, x, y, r) { ctx.beginPath(); for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4; const rr = i % 2 ? r * 0.4 : r; ctx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); } ctx.closePath(); ctx.fill(); }
function drawChests(ctx, camX, camY) { for (const c of chests) drawChest(ctx, c, camX, camY); }

// ---------------------------------------------------------------- shield [PROG]
let shieldFlash = 0;
function absorb(p, dmg) {
  if (!R || R.shield <= 0) return dmg;
  const used = Math.min(R.shield, dmg);
  R.shield -= used;
  shieldFlash = 0.35;
  sfx('shield');
  A.particles(p.cx, p.cy, '#6fe3ff', 10);
  A.particles(p.cx, p.cy, '#d8fbff', 6);
  return dmg - used;
}

// ---------------------------------------------------------------- projectiles for new weapons [PROG]
let shots = [];
let bursts = [];
let slash = null; // short sword slash visual
function fire(kind, aim) {
  const p = A.player();
  const t = tierOf(kind);
  const rr = RARITY[t];
  let dx = aim ? aim.x : p.facing, dy = aim ? aim.y : 0;
  const len = Math.hypot(dx, dy) || 1; dx /= len; dy /= len;
  const ox = p.cx + dx * 18, oy = p.cy + dy * 12;
  const mk = (vx, vy, extra) => Object.assign({ kind, x: ox, y: oy, vx, vy, tier: t, t: 0, alive: true, spin: 0, hits: new Set(), trail: [], ang: Math.atan2(vy, vx) }, extra || {});
  if (kind === 'fire_staff') {
    const s = 430 * rr.spd; shots.push(mk(dx * s, dy * s, { r: 8 + 1.5 * t, dmg: 2 * rr.dmg * dmgMult() })); sfx('fire');
  } else if (kind === 'electric_staff') {
    const s = 720 * rr.spd; const n = t >= 3 ? 2 : 1; // Legendary: twin bolts
    for (let i = 0; i < n; i++) { const a = Math.atan2(dy, dx) + (n > 1 ? (i - 0.5) * 0.16 : 0); shots.push(mk(Math.cos(a) * s, Math.sin(a) * s, { r: 7, dmg: 1.5 * rr.dmg * dmgMult(), pierce: t >= 2 ? 1 : 0 })); }
    sfx('zap');
  } else if (kind === 'dagger') {
    const s = 820 * rr.spd; const n = t >= 3 ? 2 : 1;
    for (let i = 0; i < n; i++) { const a = Math.atan2(dy, dx) + (n > 1 ? (i - 0.5) * 0.14 : 0); shots.push(mk(Math.cos(a) * s, Math.sin(a) * s, { r: 8, dmg: 1.5 * rr.dmg * dmgMult() })); }
    sfx('dagger');
  } else if (kind === 'shuriken') {
    const s = 680 * rr.spd; const n = t >= 2 ? (t >= 3 ? 3 : 2) : 1; // Epic 2, Legendary 3 spread
    for (let i = 0; i < n; i++) { const a = Math.atan2(dy, dx) + (n > 1 ? (i - (n - 1) / 2) * 0.2 : 0); shots.push(mk(Math.cos(a) * s, Math.sin(a) * s, { r: 10, dmg: 1.5 * rr.dmg * dmgMult(), pierce: 1 + t + (t >= 2 ? 1 : 0) })); }
    sfx('shuriken');
  } else if (kind === 'hammer') {
    const s = 520 * rr.spd; shots.push(mk(dx * s, dy * s - (aim ? 0 : 160), { r: 15 + 2 * t, dmg: 3 * rr.dmg * dmgMult(), grav: 900, pierce: 1 + t }));
    sfx('hammerthrow');
  }
}
function burst(x, y, kind, tier) {
  bursts.push({ x, y, kind, tier, t: 0, life: 0.28 });
  const cols = kind === 'fire_staff' ? ['#ffb347', '#ff5a1f', '#ffe27a'] : kind === 'electric_staff' ? ['#7df9ff', '#fff36b', '#ffffff'] : ['#e2e8f0', RARITY[tier].color];
  for (const c of cols) A.particles(x, y, c, 6);
}
function tileBlocks(x, y) { const L = A.level(); return L.solid(Math.floor(x / TILE), Math.floor(y / TILE)); }
function updateShots(dt) {
  const L = A.level();
  for (const s of shots) {
    if (!s.alive) continue;
    s.t += dt;
    if (s.grav) s.vy += s.grav * dt;
    s.x += s.vx * dt; s.y += s.vy * dt;
    s.spin += dt * (s.kind === 'hammer' ? 16 : 30);
    s.trail.push([s.x, s.y]); if (s.trail.length > 6) s.trail.shift();
    if (s.kind === 'fire_staff' && Math.random() < 0.8) A.particles(s.x, s.y, Math.random() < 0.5 ? '#ff8a2a' : '#ffd24d', 1);
    if (s.kind === 'electric_staff' && Math.random() < 0.7) A.particles(s.x, s.y, Math.random() < 0.5 ? '#7df9ff' : '#fff36b', 1);
    const inTile = L.tile(Math.floor(s.x / TILE), Math.floor(s.y / TILE));
    if (tileBlocks(s.x, s.y) || ((s.grav || s.kind === 'fire_staff') && s.vy > 0 && inTile === 2) || s.y > L.pixelH + 40 || s.x < -40 || s.x > L.pixelW + 40 || s.t > 3) {
      s.alive = false; burst(s.x, s.y, s.kind, s.tier); if (s.kind === 'hammer') sfx('thud');
      if (s.kind === 'fire_staff' && (tileBlocks(s.x, s.y) || (s.grav && s.vy > 0 && inTile === 2))) fireSplash(s, s.x, s.y, null); // [STAFF] wall/floor/platform impact splash
      continue;
    }
    for (const sw of A.swarms()) for (const m of sw.members) {
      if (!m.alive || s.hits.has(m)) continue;
      if (s.x > m.x - s.r && s.x < m.x + m.w + s.r && s.y > m.y - s.r && s.y < m.y + m.h + s.r) {
        s.hits.add(m);
        const dir = Math.sign(s.vx) || 1;
        A.damageEnemy(m, Math.max(1, Math.round(s.dmg * 10) / 10), dir);
        if (s.kind === 'fire_staff') fireSplash(s, s.x, s.y, m); // [STAFF] splash + 5% burn rolls
        else if (s.kind === 'electric_staff') chainLightning(m, Math.max(1, Math.round(s.dmg * 10) / 10)); // [STAFF] chain lightning
        if (s.kind === 'hammer' && m.alive) { m.vx = dir * (420 + 60 * s.tier); m.vy = Math.min(m.vy, -260); }
        burst(s.x, s.y, s.kind, s.tier);
        if (s.kind === 'hammer') sfx('thud');
        if (s.pierce && s.pierce > 0) s.pierce--; else { s.alive = false; }
        if (!s.alive) break;
      }
    }
  }
  shots = shots.filter(s => s.alive);
  for (const b of bursts) b.t += dt;
  bursts = bursts.filter(b => b.t < b.life);
  updateStaffFx(dt); // [STAFF] burn DoT + effect timers
}

// ---------------------------------------------------------------- [STAFF] Fire Staff splash + burn, Electric Staff chain lightning
const FIRE_SPLASH_R = 92;      // px splash radius around a fireball impact (enemy or wall/floor/platform)
const FIRE_SPLASH_FRAC = 0.6;  // splash = 60% of the fireball's hit damage (min 1)
const BURN_CHANCE = 0.05;      // 5% chance per Fire Staff hit (direct or splash)
const BURN_TIME = 3.0, BURN_TICK = 0.6, BURN_FRAC = 0.25; // 3 s, tick every 0.6 s (5 ticks), 25% of hit damage per tick (min 1)
const CHAIN_RANGE = 200;       // px between enemy centres for a lightning jump
const CHAIN_MAX_TARGETS = 6;   // first target + up to 5 jumps
const CHAIN_MIN_DMG = 0.5;     // stop chaining once the next jump would deal < 0.5
let fireBooms = [];  // expanding fireball explosion rings
let arcs = [];       // chain lightning arcs
let staffLevel = null;
const r1 = v => Math.round(v * 10) / 10;
function allEnemies() { const out = []; for (const sw of A.swarms()) for (const m of sw.members) out.push(m); return out; }
function ecy(m) { return m.y + m.h / 2; }
// distance from point to enemy hitbox (0 if inside)
function boxDist(x, y, m) { const dx = Math.max(m.x - x, 0, x - (m.x + m.w)), dy = Math.max(m.y - y, 0, y - (m.y + m.h)); return Math.hypot(dx, dy); }
function fireBoom(x, y) {
  fireBooms.push({ x, y, t: 0, life: 0.36 });
  for (const c of ['#ffb347', '#ff5a1f', '#ffe27a', '#ff7a2a']) A.particles(x, y, c, 8);
}
function tryBurn(m, hitDmg) {
  if (!m.alive || Math.random() >= BURN_CHANCE) return false;
  const tickDmg = Math.max(1, r1(hitDmg * BURN_FRAC));
  if (m.burn) { m.burn.t = BURN_TIME; m.burn.tickDmg = Math.max(m.burn.tickDmg, tickDmg); } // refresh duration
  else m.burn = { t: BURN_TIME, next: BURN_TICK, tickDmg, fx: 0 };
  A.floater(m.cx, m.y - 14, 'BURN!', '#ff8a2a');
  A.particles(m.cx, m.y + m.h * 0.4, '#ff7a2a', 6);
  return true;
}
// primary = directly hit enemy (already took full damage) or null for a wall/floor impact
function fireSplash(s, x, y, primary) {
  const hitDmg = Math.max(1, r1(s.dmg));
  fireBoom(x, y);
  if (primary) tryBurn(primary, hitDmg);
  const splash = Math.max(1, r1(hitDmg * FIRE_SPLASH_FRAC));
  for (const m of allEnemies()) {
    if (!m.alive || m === primary) continue; // primary never takes splash on the same impact
    if (boxDist(x, y, m) > FIRE_SPLASH_R) continue;
    A.damageEnemy(m, splash, Math.sign(m.cx - x) || 1);
    tryBurn(m, hitDmg);
  }
}
function chainLightning(first, dmg) {
  const hit = new Set([first]);
  let cur = first, cd = dmg;
  for (let n = 1; n < CHAIN_MAX_TARGETS; n++) {
    const next = r1(cd * 0.5);
    if (next <= 0) break; // damage decayed below 1-decimal precision
    let best = null, bd = Infinity;
    for (const m of allEnemies()) {
      if (!m.alive || hit.has(m)) continue;
      const d = Math.hypot(m.cx - cur.cx, ecy(m) - ecy(cur));
      if (d <= CHAIN_RANGE + (Math.max(m.w, m.h) + Math.max(cur.w, cur.h)) * 0.25 && d < bd) { bd = d; best = m; }
    }
    if (!best) break;
    arcs.push({ x1: cur.cx, y1: ecy(cur), x2: best.cx, y2: ecy(best), t: 0, life: 0.22, seed: Math.random() * 100 });
    A.particles(best.cx, ecy(best), '#7df9ff', 6); A.particles(best.cx, ecy(best), '#ffffff', 4);
    A.damageEnemy(best, next, Math.sign(best.cx - cur.cx) || 1);
    hit.add(best); cur = best; cd = next;
  }
}
function updateStaffFx(dt) {
  const L = A.level();
  if (L !== staffLevel) { // floor changed: drop leftover staff effects
    staffLevel = L; fireBooms = []; arcs = [];
    for (const m of allEnemies()) if (m.burn) m.burn = null;
  }
  for (const m of allEnemies()) {
    const b = m.burn; if (!b) continue;
    if (!m.alive) { m.burn = null; continue; } // dead enemies drop burn state
    b.t -= dt; b.next -= dt; b.fx += dt;
    while (b.next <= 1e-9 && m.alive) {
      b.next += BURN_TICK;
      A.damageEnemy(m, b.tickDmg, 0);
      A.particles(m.cx, m.y, '#ff9a3a', 3);
    }
    if (!m.alive || b.t <= 1e-9) m.burn = null;
    else if (Math.random() < 0.5) A.particles(m.cx + (Math.random() - 0.5) * m.w, m.y + m.h * 0.3, Math.random() < 0.5 ? '#ff8a2a' : '#ffd24d', 1);
  }
  for (const f of fireBooms) f.t += dt;
  fireBooms = fireBooms.filter(f => f.t < f.life);
  for (const a of arcs) a.t += dt;
  arcs = arcs.filter(a => a.t < a.life);
}
function drawStaffFx(ctx, camX, camY) {
  const now = performance.now() / 1000;
  for (const m of allEnemies()) {
    if (!m.alive || !m.burn) continue;
    const cx = m.cx - camX, cy = ecy(m) - camY, rr = Math.max(m.w, m.h) * 0.75 + 4;
    const fl = 0.75 + 0.25 * Math.sin(now * 22 + m.cx);
    ctx.save();
    const g = ctx.createRadialGradient(cx, cy, rr * 0.2, cx, cy, rr * 1.25);
    g.addColorStop(0, 'rgba(255,140,40,' + (0.38 * fl).toFixed(3) + ')'); g.addColorStop(1, 'rgba(255,80,20,0)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(cx, cy, rr * 1.25, 0, Math.PI * 2); ctx.fill();
    // small flame icon above the enemy
    const ix = cx, iy = m.y - camY - 10 - 2 * fl;
    ctx.fillStyle = '#ff5a1f'; ctx.beginPath(); ctx.moveTo(ix, iy - 9); ctx.quadraticCurveTo(ix + 6, iy - 2, ix + 4, iy + 3); ctx.quadraticCurveTo(ix, iy + 6, ix - 4, iy + 3); ctx.quadraticCurveTo(ix - 6, iy - 2, ix, iy - 9); ctx.fill();
    ctx.fillStyle = '#ffe27a'; ctx.beginPath(); ctx.arc(ix, iy + 1.5, 2.2, 0, Math.PI * 2); ctx.fill();
    // flickering flames rising off the body
    for (let i = 0; i < 3; i++) {
      const ph = (now * 2.2 + i * 0.37 + m.cx * 0.01) % 1;
      const fx = cx + (i - 1) * m.w * 0.28 + Math.sin(now * 9 + i) * 2, fy = m.y - camY + m.h * 0.35 - ph * (m.h * 0.9 + 8);
      ctx.globalAlpha = (1 - ph) * 0.9;
      ctx.fillStyle = i === 1 ? '#ffd24d' : '#ff7a2a';
      ctx.beginPath(); ctx.ellipse(fx, fy, 3.2 * (1 - ph * 0.6), 6 * (1 - ph * 0.5), 0, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
  }
  for (const f of fireBooms) {
    const k = f.t / f.life, x = f.x - camX, y = f.y - camY;
    ctx.save();
    const rad = 10 + (FIRE_SPLASH_R - 10) * Math.sqrt(k);
    const g = ctx.createRadialGradient(x, y, 1, x, y, rad);
    g.addColorStop(0, 'rgba(255,240,170,' + (0.85 * (1 - k)).toFixed(3) + ')'); g.addColorStop(0.6, 'rgba(255,120,30,' + (0.55 * (1 - k)).toFixed(3) + ')'); g.addColorStop(1, 'rgba(255,60,10,0)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, rad, 0, Math.PI * 2); ctx.fill();
    ctx.globalAlpha = 1 - k; ctx.strokeStyle = '#ffb347'; ctx.lineWidth = 5 * (1 - k) + 1;
    ctx.beginPath(); ctx.arc(x, y, rad, 0, Math.PI * 2); ctx.stroke();
    ctx.strokeStyle = '#fff1b0'; ctx.lineWidth = 2 * (1 - k) + 0.5;
    ctx.beginPath(); ctx.arc(x, y, rad * 0.7, 0, Math.PI * 2); ctx.stroke();
    ctx.restore();
  }
  for (const a of arcs) {
    const k = a.t / a.life;
    const x1 = a.x1 - camX, y1 = a.y1 - camY, x2 = a.x2 - camX, y2 = a.y2 - camY;
    const len = Math.hypot(x2 - x1, y2 - y1) || 1, nx = -(y2 - y1) / len, ny = (x2 - x1) / len;
    const segs = Math.max(4, Math.min(12, Math.round(len / 18)));
    const pts = [[x1, y1]];
    for (let i = 1; i < segs; i++) {
      const f = i / segs; const j = Math.sin(a.seed + i * 2.7 + Math.floor(a.t * 60) * 1.3) * 9;
      pts.push([x1 + (x2 - x1) * f + nx * j, y1 + (y2 - y1) * f + ny * j]);
    }
    pts.push([x2, y2]);
    ctx.save(); ctx.globalAlpha = 1 - k * 0.85; ctx.lineJoin = 'miter'; ctx.lineCap = 'round';
    ctx.shadowColor = '#7df9ff'; ctx.shadowBlur = 10;
    ctx.strokeStyle = '#4fc3ff'; ctx.lineWidth = 5;
    ctx.beginPath(); pts.forEach((p, i) => i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])); ctx.stroke();
    ctx.shadowBlur = 0; ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2;
    ctx.beginPath(); pts.forEach((p, i) => i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])); ctx.stroke();
    ctx.restore();
  }
}
function updateSlash(dt) { if (slash) { slash.t += dt; if (slash.t > slash.life) slash = null; } }
function swordSlash(aim) {
  const p = A.player();
  const t = tierOf('short_sword');
  let ang = aim ? Math.atan2(aim.y, aim.x) : (p.facing < 0 ? Math.PI : 0);
  const reach = 62 + 10 * t, half = (0.9 + 0.15 * t);
  const dmg = 2 * RARITY[t].dmg * dmgMult();
  slash = { x: p.cx, y: p.cy, ang, reach, half, t: 0, life: 0.2, tier: t };
  sfx('sword');
  const hit = [];
  for (const sw of A.swarms()) for (const m of sw.members) hit.push(m);
  for (const m of hit) {
    if (!m.alive) continue;
    const mx = m.cx - p.cx, my = (m.y + m.h / 2) - p.cy;
    const d = Math.hypot(mx, my);
    if (d > reach + Math.max(m.w, m.h) / 2) continue;
    let da = Math.atan2(my, mx) - ang; while (da > Math.PI) da -= 2 * Math.PI; while (da < -Math.PI) da += 2 * Math.PI;
    if (Math.abs(da) <= half || d < 20) A.damageEnemy(m, Math.round(dmg * 10) / 10, Math.cos(ang) >= 0 ? 1 : -1);
  }
}
function onAttack(kind, aim) {
  if (kind === 'short_sword') { swordSlash(aim); return true; }
  if (COOLDOWN[kind] != null) { fire(kind, aim); return true; }
  return false;
}
function isCustom(kind) { return COOLDOWN[kind] != null; }
function cooldown(kind) { return cooldownFor(kind, COOLDOWN[kind]); }

// ---------------------------------------------------------------- drawing held weapons [PROG]
// draws in hand-local coords; +x is facing direction
function drawHeld(ctx, kind, size) {
  const t = tierOf(kind), rc = RARITY[t].color;
  ctx.save();
  ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  const trim = () => { if (t > 0) { ctx.strokeStyle = rc; ctx.lineWidth = 2; } };
  if (kind === 'fire_staff' || kind === 'electric_staff') {
    const fire = kind === 'fire_staff';
    ctx.rotate(-0.9);
    ctx.strokeStyle = '#2b1a10'; ctx.lineWidth = 5.5;
    ctx.beginPath(); ctx.moveTo(-4, 16); ctx.lineTo(2, -12); ctx.stroke();
    ctx.strokeStyle = fire ? '#9a5a2a' : '#8fa3bf'; ctx.lineWidth = 3.5;
    ctx.beginPath(); ctx.moveTo(-4, 16); ctx.lineTo(2, -12); ctx.stroke();
    if (!fire) { ctx.strokeStyle = '#d6e4f5'; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.moveTo(-3.4, 14); ctx.lineTo(2.4, -11); ctx.stroke(); }
    if (t > 0) { ctx.strokeStyle = rc; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(-2, 6); ctx.lineTo(-1, 1); ctx.stroke(); }
    const gx = 2.5, gy = -16;
    const g = ctx.createRadialGradient(gx, gy, 1, gx, gy, 12); const c0 = fire ? 'rgba(255,170,60,0.9)' : 'rgba(125,249,255,0.9)';
    g.addColorStop(0, c0); g.addColorStop(1, 'rgba(255,255,255,0)'); ctx.fillStyle = g; ctx.beginPath(); ctx.arc(gx, gy, 12, 0, Math.PI * 2); ctx.fill();
    if (fire) {
      ctx.fillStyle = '#ff5a1f'; ctx.beginPath(); ctx.moveTo(gx, gy - 10); ctx.quadraticCurveTo(gx + 7, gy - 2, gx + 4, gy + 4); ctx.quadraticCurveTo(gx, gy + 7, gx - 4, gy + 4); ctx.quadraticCurveTo(gx - 7, gy - 2, gx, gy - 10); ctx.fill();
      ctx.fillStyle = '#ffd24d'; ctx.beginPath(); ctx.arc(gx, gy + 1, 3.2, 0, Math.PI * 2); ctx.fill();
    } else {
      ctx.fillStyle = '#eaff6b'; ctx.beginPath(); ctx.moveTo(gx + 2, gy - 9); ctx.lineTo(gx - 4, gy + 1); ctx.lineTo(gx, gy + 1); ctx.lineTo(gx - 2, gy + 9); ctx.lineTo(gx + 5, gy - 2); ctx.lineTo(gx + 1, gy - 2); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = '#7df9ff'; ctx.lineWidth = 1.5; ctx.stroke();
    }
  } else if (kind === 'dagger') {
    ctx.rotate(-0.5);
    ctx.fillStyle = '#3a2a22'; ctx.fillRect(-3, 4, 6, 9);
    ctx.fillStyle = '#c9a24a'; ctx.fillRect(-7, 2, 14, 3);
    ctx.fillStyle = '#e6ecf5'; ctx.strokeStyle = '#4a5568'; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(-3.5, 2); ctx.lineTo(0, -15); ctx.lineTo(3.5, 2); ctx.closePath(); ctx.fill(); ctx.stroke();
    if (t > 0) { ctx.strokeStyle = rc; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(0, -13); ctx.lineTo(0, 1); ctx.stroke(); }
  } else if (kind === 'shuriken') {
    const time = performance.now() / 1000;
    ctx.rotate(time * 2);
    ctx.fillStyle = '#cfd6e0'; ctx.strokeStyle = '#3b4252'; ctx.lineWidth = 1.5;
    ctx.beginPath();
    for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4; const r = i % 2 ? 4 : 13; ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r); }
    ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#2b2f3a'; ctx.beginPath(); ctx.arc(0, 0, 2.6, 0, Math.PI * 2); ctx.fill();
    if (t > 0) { ctx.strokeStyle = rc; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(0, 0, 5.5, 0, Math.PI * 2); ctx.stroke(); }
  } else if (kind === 'hammer') {
    ctx.rotate(-0.6);
    ctx.strokeStyle = '#2b1a10'; ctx.lineWidth = 5; ctx.beginPath(); ctx.moveTo(0, 16); ctx.lineTo(0, -8); ctx.stroke();
    ctx.strokeStyle = '#9a5a2a'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(0, 16); ctx.lineTo(0, -8); ctx.stroke();
    ctx.fillStyle = '#8d99ab'; ctx.strokeStyle = '#2f3642'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.rect(-12, -18, 24, 12); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#c5cedb'; ctx.fillRect(-10, -17, 20, 3);
    if (t > 0) { ctx.strokeStyle = rc; ctx.lineWidth = 2; ctx.strokeRect(-12, -18, 24, 12); }
  } else if (kind === 'short_sword') {
    ctx.rotate(-0.7);
    ctx.fillStyle = '#6b4226'; ctx.fillRect(-2.5, 6, 5, 9);
    ctx.fillStyle = '#f2c14e'; ctx.fillRect(-8, 3, 16, 3.5);
    ctx.fillStyle = '#e6ecf5'; ctx.strokeStyle = '#4a5568'; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(-3.5, 3); ctx.lineTo(-3, -17); ctx.lineTo(0, -22); ctx.lineTo(3, -17); ctx.lineTo(3.5, 3); ctx.closePath(); ctx.fill(); ctx.stroke();
    if (t > 0) { ctx.strokeStyle = rc; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(0, -19); ctx.lineTo(0, 2); ctx.stroke(); }
  }
  ctx.restore();
}
function drawShots(ctx, camX, camY) {
  drawStaffFx(ctx, camX, camY); // [STAFF] burn glow/flames, fireball explosions, chain arcs
  for (const s of shots) {
    const x = s.x - camX, y = s.y - camY, rc = RARITY[s.tier].color;
    ctx.save();
    if (s.kind === 'fire_staff') {
      for (let i = 0; i < s.trail.length; i++) { ctx.globalAlpha = 0.1 + 0.08 * i; ctx.fillStyle = i > 3 ? '#ffd24d' : '#ff6a2a'; ctx.beginPath(); ctx.arc(s.trail[i][0] - camX, s.trail[i][1] - camY, s.r * (0.4 + 0.1 * i), 0, Math.PI * 2); ctx.fill(); }
      ctx.globalAlpha = 1;
      const g = ctx.createRadialGradient(x, y, 1, x, y, s.r * 2); g.addColorStop(0, 'rgba(255,230,120,0.9)'); g.addColorStop(1, 'rgba(255,90,30,0)');
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, s.r * 2, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#ff6a1f'; ctx.beginPath(); ctx.arc(x, y, s.r, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#ffe27a'; ctx.beginPath(); ctx.arc(x, y, s.r * 0.5, 0, Math.PI * 2); ctx.fill();
    } else if (s.kind === 'electric_staff') {
      ctx.translate(x, y); ctx.rotate(s.ang);
      ctx.strokeStyle = '#7df9ff'; ctx.lineWidth = 5; ctx.lineJoin = 'miter';
      ctx.shadowColor = '#7df9ff'; ctx.shadowBlur = 8;
      ctx.beginPath(); ctx.moveTo(-16, 0); ctx.lineTo(-8, -5); ctx.lineTo(-2, 4); ctx.lineTo(6, -4); ctx.lineTo(14, 0); ctx.stroke();
      ctx.shadowBlur = 0; ctx.strokeStyle = '#fffbd0'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(-16, 0); ctx.lineTo(-8, -5); ctx.lineTo(-2, 4); ctx.lineTo(6, -4); ctx.lineTo(14, 0); ctx.stroke();
    } else if (s.kind === 'dagger') {
      ctx.translate(x, y); ctx.rotate(s.ang);
      ctx.fillStyle = '#3a2a22'; ctx.fillRect(-12, -2, 6, 4); ctx.fillStyle = '#c9a24a'; ctx.fillRect(-6, -4, 2, 8);
      ctx.fillStyle = '#e6ecf5'; ctx.beginPath(); ctx.moveTo(-4, -2.5); ctx.lineTo(9, 0); ctx.lineTo(-4, 2.5); ctx.closePath(); ctx.fill();
    } else if (s.kind === 'shuriken') {
      for (let i = 0; i < s.trail.length; i++) { ctx.globalAlpha = 0.05 * i; ctx.fillStyle = s.tier ? rc : '#dfe6f0'; ctx.beginPath(); ctx.arc(s.trail[i][0] - camX, s.trail[i][1] - camY, 6, 0, Math.PI * 2); ctx.fill(); }
      ctx.globalAlpha = 1;
      ctx.translate(x, y); ctx.rotate(s.spin);
      ctx.fillStyle = '#cfd6e0'; ctx.strokeStyle = '#3b4252'; ctx.lineWidth = 1.5; ctx.beginPath();
      for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4; const r = i % 2 ? 3.5 : 11; ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r); }
      ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#2b2f3a'; ctx.beginPath(); ctx.arc(0, 0, 2.2, 0, Math.PI * 2); ctx.fill();
    } else if (s.kind === 'hammer') {
      ctx.translate(x, y); ctx.rotate(s.spin);
      ctx.strokeStyle = '#9a5a2a'; ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(0, 14); ctx.lineTo(0, -6); ctx.stroke();
      ctx.fillStyle = '#8d99ab'; ctx.strokeStyle = '#2f3642'; ctx.lineWidth = 2; ctx.fillRect(-13, -18, 26, 13); ctx.strokeRect(-13, -18, 26, 13);
    }
    if (s.tier > 0 && s.kind !== 'electric_staff') { ctx.strokeStyle = rc; ctx.globalAlpha = 0.8; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(0, 0, s.r + 3, 0, Math.PI * 2); ctx.stroke(); } // subtle rarity-colored trail accent on the projectile
    ctx.restore();
  }
  for (const b of bursts) {
    const k = b.t / b.life;
    ctx.save(); ctx.globalAlpha = 1 - k;
    ctx.strokeStyle = b.kind === 'fire_staff' ? '#ffb347' : b.kind === 'electric_staff' ? '#7df9ff' : '#ffffff';
    ctx.lineWidth = 3 * (1 - k) + 1;
    ctx.beginPath(); ctx.arc(b.x - camX, b.y - camY, 6 + 20 * k, 0, Math.PI * 2); ctx.stroke();
    if (b.kind === 'electric_staff') { ctx.beginPath(); for (let i = 0; i < 6; i++) { const a = i * Math.PI / 3 + k; const r1 = 4 + 8 * k, r2 = 12 + 22 * k; ctx.moveTo(b.x - camX + Math.cos(a) * r1, b.y - camY + Math.sin(a) * r1); ctx.lineTo(b.x - camX + Math.cos(a + 0.2) * r2, b.y - camY + Math.sin(a + 0.2) * r2); } ctx.stroke(); }
    ctx.restore();
  }
  if (slash) {
    const p = A.player();
    const k = slash.t / slash.life;
    ctx.save(); ctx.translate(p.cx - camX, p.cy - camY); ctx.rotate(slash.ang);
    const a0 = -slash.half + 2 * slash.half * k * 0.6, a1 = slash.half;
    ctx.strokeStyle = slash.tier ? RARITY[slash.tier].color : '#ffffff'; ctx.globalAlpha = 0.9 * (1 - k); ctx.lineWidth = 9 * (1 - k) + 2; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.arc(0, 0, slash.reach * 0.8, a0, a1); ctx.stroke();
    ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 3 * (1 - k) + 1;
    ctx.beginPath(); ctx.arc(0, 0, slash.reach * 0.8, a0, a1); ctx.stroke();
    ctx.restore();
  }
}
// saw tier trim: subtle rarity-colored tint ring drawn ON the held saw sprite only for tier > 0 (not a white ring)
function sawTrim(ctx, ws) {
  const t = tierOf('blade'); if (!t) return;
  ctx.save(); ctx.globalAlpha = 0.85; ctx.strokeStyle = RARITY[t].color; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(0, 0, ws / 2 + 1, 0, Math.PI * 2); ctx.stroke(); ctx.restore();
}

// ---------------------------------------------------------------- HUD [PROG]
function roundRect(ctx, x, y, w, h, r) { ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }
function bar(ctx, x, y, w, h, frac, fill, label, labelColor) {
  roundRect(ctx, x, y, w, h, h / 2); ctx.fillStyle = 'rgba(0,0,0,0.55)'; ctx.fill();
  ctx.lineWidth = 2; ctx.strokeStyle = 'rgba(255,255,255,0.3)'; ctx.stroke();
  if (frac > 0) { ctx.save(); roundRect(ctx, x + 2, y + 2, w - 4, h - 4, (h - 4) / 2); ctx.clip(); ctx.fillStyle = fill; ctx.fillRect(x + 2, y + 2, (w - 4) * Math.min(1, frac), h - 4); ctx.fillStyle = 'rgba(255,255,255,0.25)'; ctx.fillRect(x + 2, y + 2, (w - 4) * Math.min(1, frac), (h - 4) * 0.4); ctx.restore(); }
  ctx.font = 'bold 11px "Trebuchet MS", Verdana, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(0,0,0,0.7)'; ctx.strokeText(label, x + w / 2, y + h / 2 + 0.5);
  ctx.fillStyle = labelColor || '#fff'; ctx.fillText(label, x + w / 2, y + h / 2 + 0.5);
}
const HUD_SHIFT = 22; // HP panel moves down to make room for the shield bar on top
function drawHudTop(ctx) {
  if (!R) return;
  const p = A.player();
  if (shieldFlash > 0) shieldFlash -= 1 / 60;
  const x = 12, w = 176;
  bar(ctx, x, 6, w, 18, R.shieldMax ? R.shield / R.shieldMax : 0, shieldFlash > 0 ? '#d8fbff' : '#35c4f0', 'SHIELD ' + fmtNum(R.shield) + '/' + fmtNum(R.shieldMax), '#eafcff');
}
function drawHudBelow(ctx) {
  if (!R) return;
  const x = 12, y = 10 + HUD_SHIFT + 36 + 4, w = 176, h = 18;
  // LV badge + XP bar
  roundRect(ctx, x, y, 44, h, 6); ctx.fillStyle = 'rgba(0,0,0,0.6)'; ctx.fill(); ctx.lineWidth = 2; ctx.strokeStyle = '#ffe27a'; ctx.stroke();
  ctx.font = 'bold 12px "Trebuchet MS", Verdana, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = '#ffe27a';
  ctx.fillText('LV ' + R.level, x + 22, y + h / 2 + 0.5);
  bar(ctx, x + 48, y, w - 48, h, R.xp / R.xpNext, '#5fd35f', 'XP ' + fmtNum(Math.floor(R.xp)) + '/' + fmtNum(R.xpNext), '#fff');
  // toasts (progression messages), stacked under the centre message area
  let ty = 96;
  for (const t of R.toasts) {
    ctx.save(); ctx.globalAlpha = Math.min(1, t.t * 2);
    ctx.font = 'bold 18px "Trebuchet MS", Verdana, sans-serif';
    const tw = ctx.measureText(t.text).width + 32;
    roundRect(ctx, ((window.SwarmDepths && SwarmDepths.VW) || 960) / 2 - tw / 2, ty, tw, 30, 8); // [FIT] live centre ctx.fillStyle = 'rgba(0,0,0,0.65)'; ctx.fill(); ctx.lineWidth = 2; ctx.strokeStyle = t.color; ctx.stroke();
    ctx.fillStyle = t.color; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(t.text, ((window.SwarmDepths && SwarmDepths.VW) || 960) / 2, ty + 15); // [FIT]
    ctx.restore();
    ty += 34;
  }
}

// ---------------------------------------------------------------- WebAudio SFX [PROG]
let actx = null;
function ac() {
  if (window.Music && Music.ctx) return Music.ctx;
  if (!actx) { try { actx = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { return null; } }
  if (actx.state === 'suspended') actx.resume().catch(() => {});
  return actx;
}
const sfxLog = [];
function tone(c, type, f0, f1, dur, vol, delay) {
  const o = c.createOscillator(), g = c.createGain(), t = c.currentTime + (delay || 0);
  o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  o.connect(g); g.connect(c.destination); o.start(t); o.stop(t + dur + 0.02);
}
function noise(c, dur, vol, hp, delay) {
  const n = Math.floor(c.sampleRate * dur), buf = c.createBuffer(1, n, c.sampleRate), d = buf.getChannelData(0);
  for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n);
  const s = c.createBufferSource(); s.buffer = buf;
  const f = c.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = hp || 800;
  const g = c.createGain(); g.gain.value = vol;
  s.connect(f); f.connect(g); g.connect(c.destination);
  s.start(c.currentTime + (delay || 0));
}
function sfx(name) {
  sfxLog.push(name); if (sfxLog.length > 100) sfxLog.shift();
  const c = ac(); if (!c) return;
  try {
    if (name === 'fire') { noise(c, 0.18, 0.25, 600); tone(c, 'sawtooth', 300, 900, 0.15, 0.08); }
    else if (name === 'zap') { tone(c, 'square', 1800, 300, 0.12, 0.07); noise(c, 0.08, 0.18, 3000); }
    else if (name === 'dagger') { noise(c, 0.12, 0.22, 2500); tone(c, 'triangle', 1400, 700, 0.08, 0.05); }
    else if (name === 'shuriken') { noise(c, 0.16, 0.18, 3500); tone(c, 'sine', 2400, 1600, 0.12, 0.05); }
    else if (name === 'hammerthrow') { noise(c, 0.2, 0.2, 400); }
    else if (name === 'thud') { tone(c, 'sine', 160, 50, 0.18, 0.35); noise(c, 0.06, 0.2, 200); }
    else if (name === 'sword') { noise(c, 0.14, 0.25, 1800); tone(c, 'triangle', 900, 1800, 0.1, 0.04); }
    else if (name === 'chest') { tone(c, 'triangle', 520, 780, 0.1, 0.12); tone(c, 'triangle', 780, 1180, 0.16, 0.12, 0.09); noise(c, 0.08, 0.1, 1500); }
    else if (name === 'shield') { tone(c, 'sine', 1200, 600, 0.14, 0.12); tone(c, 'triangle', 600, 900, 0.1, 0.08); }
    else if (name === 'levelup') { [523, 659, 784, 1046].forEach((f, i) => tone(c, 'square', f, f, 0.12, 0.06, i * 0.08)); }
  } catch (e) { /* audio unavailable */ }
}

// ---------------------------------------------------------------- floor carry [PROG]
function carry(old, p) {
  p.progShield = R ? R.shield : 0;
}
function restore(old, p) {
  if (!R) return;
  R.shieldMax = p.maxHp;
  R.shield = Math.min(R.shieldMax, old && old.progShield != null ? old.progShield : R.shield);
}
function freshFloor(p) { if (R) { R.shieldMax = p.maxHp; } }


// ================================================================ [PROG] chest tiers
const CHEST_TIERS = [
  { name: 'Wooden Chest', body: '#a8642c', bodyD: '#7a4418', trim: '#8d99ab', trimD: '#5b6573', glow: 'rgba(255,220,90,0.25)', out: '#3a2210', text: '#e8d3b0' },
  { name: 'Silver Chest', body: '#7b5536', bodyD: '#5a3b22', trim: '#dfe7f0', trimD: '#8e9bab', glow: 'rgba(90,170,255,0.45)', out: '#2a3040', text: '#dfe7f0' },
  { name: 'Gold Chest',   body: '#c8922a', bodyD: '#9a6a16', trim: '#ffe27a', trimD: '#c9921a', glow: 'rgba(190,110,255,0.45)', out: '#4a2e08', text: '#ffe27a' },
  { name: 'Royal Boss Chest', body: '#d9a520', bodyD: '#a8740f', trim: '#fff1a8', trimD: '#d4a017', glow: 'rgba(230,40,70,0.55)', out: '#5a0f1a', text: '#ff8aa0' },
];
function rollChestTier(floor, rng) {
  const f = Math.max(0, Math.min(149, floor - 1)) / 149;
  const w = [75 - 50 * f, 18 + 22 * f, 6 + 20 * f, 1 + 8 * f];
  let r = rng() * (w[0] + w[1] + w[2] + w[3]);
  for (let i = 0; i < 4; i++) { if (r < w[i]) return i; r -= w[i]; }
  return 0;
}
function chestRollCount(tier) {
  if (tier === 0) return 1;
  if (tier === 1) return Math.random() < 0.5 ? 1 : 2;
  if (tier === 2) return 2;
  return Math.random() < 0.5 ? 2 : 3;
}
function boostedRarity(floor, tier) {
  let t = rollRarity(floor);
  if (tier === 1) t = Math.max(t, Math.random() < 0.6 ? 1 : 0);
  if (tier === 2) t = Math.max(t, Math.random() < 0.7 ? 2 : 1);
  if (tier >= 3) t = Math.max(t, Math.random() < 0.5 ? 3 : 2);
  return t;
}
// one reward roll with chest-tier boosts
function lootOne(tier, forceKind) {
  const p = A.player();
  const pool = ['gold', 'health', 'xp', 'shield'];
  for (const k of CHEST_WEAPONS) if (!p.weapons.includes(k) || tierOf(k) < 3) pool.push(k);
  if (tierOf('blade') < 3) pool.push('saw_upgrade');
  const upg = p.weapons.filter(k => tierOf(k) < 3);
  if (upg.length) pool.push('upgrade');
  let kind = forceKind || pool[Math.floor(Math.random() * pool.length)];
  const floor = A.floor();
  const boost = [1, 1.35, 1.75, 2.0][tier] || 1;
  if (kind === 'gold') { const n = Math.round((5 + Math.floor(Math.random() * 8) + Math.floor(floor / 6)) * boost); addGold(n); return { kind, text: '+' + n + ' Gold', color: '#ffe27a' }; }
  if (kind === 'health') { const n = Math.round((15 + Math.floor(Math.random() * 6)) * boost); if (window.Inventory) return Inventory.chestHealth(p, n); /* [INV] full HP -> store Health Potion */ const before = p.hp; p.hp = Math.min(p.maxHp, p.hp + n); return { kind, text: '+' + Math.round(p.hp - before) + ' HP', color: '#ff8aa0' }; }
  if (kind === 'xp') { const n = Math.round((3 + Math.floor(Math.random() * 4)) * boost); addXp(n); return { kind, text: '+' + n + ' XP', color: '#8be9ff' }; }
  if (kind === 'shield') { const n = Math.round((20 + Math.floor(Math.random() * 6)) * boost); if (window.Inventory) return Inventory.chestShield(R, n); /* [INV] full Shield -> store Shield Cell */ R.shield = Math.min(R.shieldMax, R.shield + n); return { kind, text: '+' + n + ' Shield', color: '#6fe3ff' }; }
  const rt = boostedRarity(floor, tier);
  if (kind === 'saw_upgrade') { const r = upOrGive('blade', rt); return { kind, text: r.text, color: r.color }; }
  if (kind === 'upgrade') { const k = upg.length ? upg[Math.floor(Math.random() * upg.length)] : 'blade'; const r = grantWeapon(k, 0); return { kind, text: r.text, color: r.color }; }
  if (CHEST_WEAPONS.includes(kind)) { const r = upOrGive(kind, rt); return { kind, text: r.text, color: r.color }; }
  addGold(5); return { kind: 'gold', text: '+5 Gold', color: '#ffe27a' };
}
function upOrGive(kind, rolledTier) {
  const p = A.player();
  if (!p.weapons.includes(kind)) {
    p.weapons.push(kind); R.tiers[kind] = rolledTier; p.weapon = kind;
    return { text: RARITY[rolledTier].name + ' ' + WNAME[kind] + '!', color: RARITY[rolledTier].color };
  }
  const cur = tierOf(kind);
  if (cur >= 3) { addGold(8); return { text: WNAME[kind] + ' already Legendary (+8 Gold)', color: '#ffe27a' }; }
  const nt = Math.min(3, Math.max(cur + 1, rolledTier));
  R.tiers[kind] = nt;
  return { text: RARITY[nt].name + ' ' + WNAME[kind] + '!', color: RARITY[nt].color };
}
function jackpot(tier) {
  const out = [];
  out.push(lootOne(tier, 'gold'));
  out.push(lootOne(tier, 'health'));
  out.push(lootOne(tier, 'shield'));
  out.push(lootOne(tier, 'xp'));
  const p = A.player();
  const missing = CHEST_WEAPONS.filter(k => !p.weapons.includes(k));
  let r;
  if (missing.length) { const k = missing[Math.floor(Math.random() * missing.length)]; p.weapons.push(k); R.tiers[k] = Math.random() < 0.5 ? 3 : 2; p.weapon = k; r = { text: RARITY[R.tiers[k]].name + ' ' + WNAME[k] + '!', color: RARITY[R.tiers[k]].color }; }
  else { const up = p.weapons.filter(k => tierOf(k) < 3); if (up.length) { const k = up[Math.floor(Math.random() * up.length)]; R.tiers[k] = Math.min(3, tierOf(k) + 1 + (tierOf(k) === 0 ? 1 : 0)); r = { text: RARITY[tierOf(k)].name + ' ' + WNAME[k] + '!', color: RARITY[tierOf(k)].color }; } else { addGold(25); r = { text: '+25 Gold', color: '#ffe27a' }; } }
  out.push(r);
  return out;
}

// ================================================================ [PROG] bosses every 5 floors
const BOSS_TYPES = [
  { name: 'Slime King',       body: '#3fbf5a', dark: '#1f7a35', accent: '#ffd23f', attack: 'summon',  proj: null },
  { name: 'Magma Titan',      body: '#e2532b', dark: '#8e2a12', accent: '#ffb02e', attack: 'lob',     proj: 'lava' },
  { name: 'Storm Jelly',      body: '#3fd0e6', dark: '#1d7f99', accent: '#fff36b', attack: 'bolt',    proj: 'shock' },
  { name: 'Frost Monarch',    body: '#7cc4f5', dark: '#3a78b8', accent: '#e8f8ff', attack: 'spread',  proj: 'ice' },
  { name: 'Venom Broodmother', body: '#8e4fc9', dark: '#4f2a78', accent: '#9be33a', attack: 'summonlob', proj: 'acid' },
  { name: 'Shadow Phantom',   body: '#4a3a6b', dark: '#241c3a', accent: '#c77dff', attack: 'blink',   proj: 'dark' },
];
const BOSS_PREFIX = ['', 'Elder ', 'Abyssal ', 'Apex ', 'Overlord '];
function bossDef(floor) {
  if (window.SwarmBosses) return SwarmBosses.def(floor); // [BOSS30] 30 unique bosses
  const idx = Math.floor(floor / 5) - 1; // floor 5 -> 0
  const base = BOSS_TYPES[((idx % 6) + 6) % 6];
  const cycle = Math.floor(idx / 6); // 0 for floors 5..30, 1 for 35..60 ...
  const prefix = BOSS_PREFIX[Math.min(cycle, BOSS_PREFIX.length - 1)];
  const hp = bossHpFor(floor); // [SCALE]
  return Object.assign({}, base, { name: (prefix + base.name).toUpperCase(), cycle, hp, floor });
}
let boss = null; // { m, def, ... }
let bossShots = [];
let bossDead = false;
function cloneEnemy(src) { const c = Object.create(Object.getPrototypeOf(src)); Object.assign(c, src); return c; }
function setupBoss(floor) {
  boss = null; bossShots = []; bossDead = false;
  if (floor % 5 !== 0) return;
  const sws = A.swarms();
  let src = null, group = null;
  for (const s of sws) { if (s.members.length) { src = s.members[0]; group = s; break; } }
  if (!src) return;
  const L = A.level();
  const def = bossDef(floor);
  const m = cloneEnemy(src);
  const size = 2.3;
  const feetY = (L.ground[L.exitTx - 6] != null ? L.ground[L.exitTx - 6] : L.exitRow) * TILE;
  m.size = size; m.w = 30 * size; m.h = 26 * size;
  m.x = (L.exitTx - 6) * TILE - m.w / 2; m.y = feetY - m.h;
  m.bossSpawnX = m.x; m.bossSpawnY = m.y; // [BOSS30] pit safety: arena spawn point for the boss rescue net
  m.hp = def.hp; m.maxHpBoss = def.hp; m.alive = true; m.gen = 0; m.boss = true; m.bossDef = def;
  m.vx = 0; m.vy = 0; m.pouncing = false; m.leapCd = 1; m.daze = 0; m.hitFlash = 0; m.touchCd = 0; m.awake = true;
  m.contactDmg = Math.round(20 * bossAtkMult(floor)); // [SCALE]
  m._pt = null;
  group.members.push(m);
  boss = { m, def, group, tel: 0, cd: 2.2, summonT: 6, atkT: 3.5, blinkT: 5, phase: 'idle', slamLanded: true };
}
function spawnHelpers(n) {
  if (!boss) return;
  const m = boss.m;
  for (let i = 0; i < n; i++) {
    const c = cloneEnemy(m);
    c.boss = false; c.bossDef = null; c.size = 0.7; c.w = 30 * 0.7; c.h = 26 * 0.7;
    c.x = m.cx + (i ? 60 : -60) - c.w / 2; c.y = m.y + m.h - c.h;
    c.hp = 1; c.gen = 1; c.alive = true; c.vx = (i ? 1 : -1) * 120; c.vy = -300; c.pouncing = false; c._pt = null; c.spawnGrace = 0.3; c.maxHpBoss = undefined;
    boss.group.members.push(c);
  }
  A.particles(m.cx, m.y, boss.def.accent, 12);
}
function bossShoot(kind, dx, dy, speed, grav, dmg, r) {
  const m = boss.m;
  bossShots.push({ kind, x: m.cx, y: m.y + m.h * 0.35, vx: dx * speed, vy: dy * speed, grav, dmg, r, t: 0, spin: 0 });
}
function updateBoss(dt) {
  if (window.SwarmBosses) return SwarmBosses.update(dt, boss, A); // [BOSS30]
  if (!boss) return;
  const m = boss.m, p = A.player(), L = A.level(), def = boss.def;
  if (!m.alive) {
    if (!bossDead) onBossDead();
  } else if (p.alive) {
    const dxp = p.cx - m.cx, dist = Math.abs(dxp);
    const engaged = dist < 620;
    // telegraph -> slam leap
    if (boss.phase !== 'leap') m.pouncing = false; // [PROG] boss only hurts during its telegraphed slam leap (no AI pounce, no passive touch)
    if (boss.phase === 'telegraph') m.vx = 0;
    if (boss.phase === 'idle') {
      m.bossTel = false;
      if (engaged) {
        boss.cd -= dt;
        if (boss.cd <= 0 && m.onGround) { boss.phase = 'telegraph'; boss.tel = 0.8; m.vx = 0; }
      }
    }
    if (boss.phase === 'telegraph') {
      m.bossTel = true; m.vx = 0;
      boss.tel -= dt;
      if (boss.tel <= 0) {
        boss.phase = 'leap'; m.bossTel = false;
        const dir = Math.sign(dxp) || 1;
        m.vy = -640; m.vx = dir * Math.min(170, Math.max(80, dist * 0.6)); m.onGround = false; m.pouncing = true; // telegraphed slam: only this hurts
        boss.slamLanded = false;
        sfx('thud');
      }
    } else if (boss.phase === 'leap') {
      if (m.onGround && !boss.slamLanded) {
        boss.slamLanded = true; boss.phase = 'idle'; boss.cd = 2.6 + Math.random() * 1.2;
        A.particles(m.cx, m.y + m.h, def.accent, 16);
        // slam shockwave: damages only if player is close on the ground when it lands (part of the telegraphed slam)
        if (Math.abs(p.cx - m.cx) < m.w * 0.9 + 30 && Math.abs((p.y + p.h) - (m.y + m.h)) < 40) p.hurt(20, p.cx < m.cx ? -1 : 1);
      }
    }
    // special attacks
    if (engaged) {
      boss.atkT -= dt;
      if (boss.atkT <= 0) {
        boss.atkT = Math.max(2.2, 4.2 - def.cycle * 0.4);
        const dir = Math.sign(dxp) || 1;
        const extra = def.cycle; // upgraded variants add projectiles
        if (def.attack === 'summon' || def.attack === 'summonlob') { spawnHelpers(Math.random() < 0.5 ? 1 : 2); }
        if (def.proj) {
          const d = Math.hypot(dxp, (p.cy - m.cy)) || 1;
          const ax = dxp / d, ay = (p.cy - (m.y + m.h * 0.35)) / d;
          if (def.attack === 'lob' || def.attack === 'summonlob') {
            bossShoot(def.proj, dir, 0, 0, 900, 10, 10); const s = bossShots[bossShots.length - 1]; s.vx = dir * Math.min(320, Math.max(120, dist * 0.7)); s.vy = -420;
            if (extra > 0) { bossShoot(def.proj, dir, 0, 0, 900, 10, 10); const s2 = bossShots[bossShots.length - 1]; s2.vx = dir * Math.min(380, Math.max(160, dist * 0.9)); s2.vy = -360; }
          } else if (def.attack === 'bolt') {
            bossShoot(def.proj, ax, ay, 380, 0, 10, 8);
            if (extra > 0) bossShoot(def.proj, ax, ay, 320, 0, 10, 8);
            if (m.onGround) { m.vy = -420; m.onGround = false; } // quick hop (not a pounce: harmless)
          } else if (def.attack === 'spread') {
            const base = Math.atan2(ay, ax);
            for (let k = -1 - (extra > 0 ? 1 : 0); k <= 1 + (extra > 0 ? 1 : 0); k++) bossShoot(def.proj, Math.cos(base + k * 0.22), Math.sin(base + k * 0.22), 340, 0, 10, 8);
          } else if (def.attack === 'blink') {
            bossShoot(def.proj, ax, ay, 300, 0, 10, 9);
            bossShoot(def.proj, ax, ay, 300, 0, 10, 9); const s2 = bossShots[bossShots.length - 1]; s2.vy += 60; s2.vy0 = true;
            bossShots[bossShots.length - 2].vy -= 60;
            // short blink-dash toward the player (harmless unless mid-pounce)
            const nx = m.x + dir * Math.min(140, Math.max(0, dist - 120));
            if (nx > TILE && nx < L.pixelW - m.w - TILE) { A.particles(m.cx, m.cy, def.accent, 10); m.x = nx; A.particles(m.cx, m.cy, def.accent, 10); }
          }
          sfx(def.proj === 'shock' ? 'zap' : 'fire');
        }
      }
    }
  }
  // boss projectiles
  for (const s of bossShots) {
    s.t += dt; s.spin += dt * 8;
    if (s.grav) s.vy += s.grav * dt;
    s.x += s.vx * dt; s.y += s.vy * dt;
    if (L.solid(Math.floor(s.x / TILE), Math.floor(s.y / TILE)) || s.y > L.pixelH + 40 || s.t > 5) { s.dead = true; A.particles(s.x, s.y, '#ffb347', 6); continue; }
    if (p.alive && Math.abs(p.cx - s.x) < p.w / 2 + s.r && Math.abs(p.cy - s.y) < p.h / 2 + s.r) {
      s.dead = true; p.hurt(s.dmg, s.vx >= 0 ? 1 : -1); A.particles(s.x, s.y, '#ffffff', 8);
    }
  }
  bossShots = bossShots.filter(s => !s.dead);
}
function onBossDead() {
  bossDead = true;
  const m = boss.m, floor = boss.def.floor;
  const xp = 10 + Math.floor(floor / 5) * 2;
  addXp(xp);
  const gold = 15 + Math.floor(floor / 2);
  addGold(gold);
  A.floater(m.cx, m.y - 10, '+' + xp + ' XP', '#8be9ff');
  A.floater(m.cx + 30, m.y + 10, '+' + gold + ' Gold', '#ffe27a');
  // boss chest: at least Silver, scaling up with floor
  const tier = floor < 25 ? 1 + (Math.random() < 0.3 ? 1 : 0) : floor < 75 ? 2 + (Math.random() < 0.35 ? 1 : 0) : (Math.random() < 0.6 ? 3 : 2);
  const tx = Math.max(2, Math.min(A.level().w - 3, Math.floor(m.cx / TILE)));
  let ty = Math.floor((m.y + m.h) / TILE) - 1;
  chests.push({ x: m.cx - 18, y: (ty + 1) * TILE - 30, w: 36, h: 30, open: false, t: 0, pop: 0, tier, boss: true });
  toast(boss.def.name + ' defeated! +' + xp + ' XP, +' + gold + ' Gold', '#ffe27a');
  sfx('levelup');
}
function drawBossWorld(ctx, camX, camY) {
  if (window.SwarmBosses) return SwarmBosses.drawWorld(ctx, camX, camY, boss); // [BOSS30]
  if (boss && boss.m.alive) {
    const m = boss.m, def = boss.def;
    const x = m.x - camX, y = m.y - camY;
    ctx.save();
    // color palette overlay on the giant slime
    ctx.globalAlpha = def.name.includes('SLIME KING') ? 0 : 0.45;
    ctx.fillStyle = def.body;
    ctx.beginPath(); ctx.ellipse(m.cx - camX, y + m.h * 0.55, m.w * 0.5, m.h * 0.48, 0, 0, Math.PI * 2); ctx.fill();
    ctx.globalAlpha = 1;
    // telegraph marker
    if (m.bossTel) {
      ctx.globalAlpha = 0.5 + 0.4 * Math.sin(performance.now() / 60);
      ctx.strokeStyle = '#ff4040'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.ellipse(m.cx - camX, y + m.h + 2, m.w * 0.9 + 30, 8, 0, 0, Math.PI * 2); ctx.stroke();
      ctx.fillStyle = '#ff4040'; ctx.font = 'bold 26px "Trebuchet MS", Verdana, sans-serif'; ctx.textAlign = 'center';
      ctx.fillText('!', m.cx - camX, y - 34);
      ctx.globalAlpha = 1;
    }
    // accessories
    const cx = m.cx - camX, top = y + 2;
    ctx.lineWidth = 2; ctx.strokeStyle = '#5a3b00';
    const acc = def.attack;
    if (def.name.includes('SLIME KING') || def.name.includes('FROST MONARCH')) {
      ctx.fillStyle = def.name.includes('FROST') ? '#dff4ff' : '#ffd23f';
      ctx.beginPath(); ctx.moveTo(cx - 20, top + 6); ctx.lineTo(cx - 20, top - 12); ctx.lineTo(cx - 10, top - 2); ctx.lineTo(cx, top - 18); ctx.lineTo(cx + 10, top - 2); ctx.lineTo(cx + 20, top - 12); ctx.lineTo(cx + 20, top + 6); ctx.closePath(); ctx.fill(); ctx.stroke();
      if (def.name.includes('FROST')) { ctx.fillStyle = '#bfe9ff'; for (const s of [-1, 1]) { ctx.beginPath(); ctx.moveTo(cx + s * 26, top + 12); ctx.lineTo(cx + s * 34, top - 10); ctx.lineTo(cx + s * 40, top + 14); ctx.closePath(); ctx.fill(); } }
    } else if (acc === 'lob') { // horns
      ctx.fillStyle = '#3a1a10'; for (const s of [-1, 1]) { ctx.beginPath(); ctx.moveTo(cx + s * 14, top + 8); ctx.quadraticCurveTo(cx + s * 34, top - 6, cx + s * 30, top - 26); ctx.quadraticCurveTo(cx + s * 24, top - 8, cx + s * 8, top + 4); ctx.closePath(); ctx.fill(); }
      ctx.fillStyle = '#ffb02e'; ctx.beginPath(); ctx.arc(cx, y + m.h * 0.6, 6, 0, Math.PI * 2); ctx.fill();
    } else if (acc === 'bolt') { // lightning halo
      ctx.strokeStyle = '#fff36b'; ctx.lineWidth = 3; ctx.beginPath(); ctx.ellipse(cx, top - 12, 26, 7, 0, 0, Math.PI * 2); ctx.stroke();
    } else if (acc === 'summonlob') { // spore pods
      ctx.fillStyle = '#9be33a'; for (const s of [-1, 0, 1]) { ctx.beginPath(); ctx.arc(cx + s * 16, top + 2 - (s === 0 ? 6 : 0), 7, 0, Math.PI * 2); ctx.fill(); }
    } else if (acc === 'blink') { // glowing eyes
      ctx.fillStyle = '#e0aaff'; for (const s of [-1, 1]) { ctx.beginPath(); ctx.ellipse(cx + s * 10, y + m.h * 0.45, 6, 9, 0, 0, Math.PI * 2); ctx.fill(); }
    }
    if (def.cycle > 0) { ctx.strokeStyle = def.accent; ctx.lineWidth = 3; ctx.beginPath(); ctx.ellipse(cx, y + m.h * 0.55, m.w * 0.52, m.h * 0.5, 0, 0, Math.PI * 2); ctx.stroke(); }
    ctx.restore();
  }
  for (const s of bossShots) {
    const x = s.x - camX, y = s.y - camY;
    ctx.save(); ctx.translate(x, y);
    if (s.kind === 'lava') { ctx.fillStyle = '#ff5a1f'; ctx.beginPath(); ctx.arc(0, 0, s.r, 0, Math.PI * 2); ctx.fill(); ctx.fillStyle = '#ffd24d'; ctx.beginPath(); ctx.arc(0, 0, s.r * 0.5, 0, Math.PI * 2); ctx.fill(); }
    else if (s.kind === 'shock') { ctx.strokeStyle = '#fff36b'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(-10, 0); ctx.lineTo(-4, -5); ctx.lineTo(2, 4); ctx.lineTo(10, -2); ctx.stroke(); ctx.strokeStyle = '#7df9ff'; ctx.lineWidth = 1.5; ctx.stroke(); }
    else if (s.kind === 'ice') { ctx.rotate(Math.atan2(s.vy, s.vx)); ctx.fillStyle = '#dff6ff'; ctx.strokeStyle = '#5aa7e0'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(10, 0); ctx.lineTo(-6, -5); ctx.lineTo(-6, 5); ctx.closePath(); ctx.fill(); ctx.stroke(); }
    else if (s.kind === 'acid') { ctx.fillStyle = '#9be33a'; ctx.beginPath(); ctx.arc(0, 0, s.r, 0, Math.PI * 2); ctx.fill(); ctx.fillStyle = '#d8ff8a'; ctx.beginPath(); ctx.arc(-2, -2, 3, 0, Math.PI * 2); ctx.fill(); }
    else { ctx.fillStyle = '#6a3fa0'; ctx.beginPath(); ctx.arc(0, 0, s.r, 0, Math.PI * 2); ctx.fill(); ctx.fillStyle = '#c77dff'; ctx.beginPath(); ctx.arc(0, 0, s.r * 0.45, 0, Math.PI * 2); ctx.fill(); }
    ctx.restore();
  }
}
function drawBossHud(ctx) {
  if (window.SwarmBosses) return SwarmBosses.drawHud(ctx, boss); // [BOSS30]
  if (!boss || !boss.m.alive) return;
  const m = boss.m;
  const w = 380, x = ((window.SwarmDepths && SwarmDepths.VW) || 960) / 2 - w / 2, y = 90, h = 20; // [FIT] live centre
  bar(ctx, x, y, w, h, m.hp / m.maxHpBoss, '#e23b4e', boss.def.name + '  \u00b7  FLOOR ' + boss.def.floor + '   ' + fmtNum(Math.max(0, Math.ceil(m.hp))) + '/' + fmtNum(m.maxHpBoss), '#fff');
}

return {
  bind(api) { A = api; },
  newRun, placeChests, updateChests, drawChests, onKill, addXp,
  absorb, onAttack, isCustom, cooldown,
  sawDamage, sawSpeed, sawRange, sawReturn, rarityRate, bombDamage, bombBlastMult, rateMult, moveMult,
  drawHeld, drawShots, sawTrim, drawHudTop, drawHudBelow, HUD_SHIFT,
  weaponLabel, weaponColor, tierOf, carry, restore, freshFloor,
  grantWeapon, rollLoot,
  get run() { return R; },
  get chests() { return chests; },
  get shots() { return shots; },
  get staffFx() { return { fireBooms, arcs, FIRE_SPLASH_R, BURN_CHANCE, CHAIN_RANGE }; }, // [STAFF] debug/testing
  sfxLog,
  onBossKilled(m) { if (boss && boss.m === m && !bossDead) onBossDead(); },
  onFloorStart(floor) { setupBoss(floor); }, // [PROG] call AFTER swarms are created
  updateBoss, drawBossWorld, drawBossHud, setupBoss, bossDef, CHEST_TIERS,
  get boss() { return boss; },
  get bossShots() { return bossShots; },
  openChestDebug(i, forced) { const c = chests[i || 0]; if (c && !c.open) openChest(c, forced); return R.chestLog; },
  RARITY, WNAME,
  // [SCALE] scaling curves (used by game.js slimes, bosses.js damage, inventory.js stat text, tests)
  savedLevel: loadLevelSave, // [LVLSAVE]
  xpNeed, hpMult, dmgMult, fmtNum, slimeHpFor, slimeAtkMult, slimeChildHp, bossHpFor, bossAtkMult,
  levelDmgMult() { return tieredMult(lvl(), DMG_GROWTH); },
};
})();
