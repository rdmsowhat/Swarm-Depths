/* Swarm Depths - [INV] Inventory module (self-contained).
 * BAG button + I/B toggle, pause while open, run stats header, character paper-doll with 9 equipment slots
 * (Helmet, Overalls, Belt, Shoes, Right Hand, Left Hand, Ring, Earrings, Necklace), tabs for
 * Weapons / Armor / Accessories / Backpack consumables (Health Potion, Shield Cell, Power Elixir).
 * Armor, shields, belts and accessories drop from chests (tiered Common/Rare/Epic/Legendary).
 * Hooks: see "// [INV]" lines in index.html, game.js and progress.js. Debug hook: window.Inventory. */
window.Inventory = (() => {
'use strict';
const SD = () => window.SwarmDepths;
const PR = () => window.Progress;
const TIERS = [
  { name: 'Common', color: '#e2e8f0' }, { name: 'Rare', color: '#3b82f6' },
  { name: 'Epic', color: '#a855f7' }, { name: 'Legendary', color: '#f59e0b' },
];
const WEAPON_IDS = ['blade', 'bomb', 'fire_staff', 'electric_staff', 'dagger', 'shuriken', 'hammer', 'short_sword'];
const WNAME = { blade: 'Saw', bomb: 'Bomb', fire_staff: 'Fire Staff', electric_staff: 'Electric Staff', dagger: 'Throwing Dagger', shuriken: 'Shuriken', hammer: 'Hammer', short_sword: 'Short Sword' };
const WDESC = {
  blade: 'Throws a spinning saw that returns to your hand.', bomb: 'Lobs a bomb that explodes on impact.',
  fire_staff: 'Shoots a fireball that explodes on impact for splash damage, with a 5% chance to burn enemies over time.', electric_staff: 'Fires fast electric bolts that chain lightning to nearby enemies, dealing half damage on each jump.',
  dagger: 'Quick throwing daggers.', shuriken: 'Spinning stars that pierce slimes.',
  hammer: 'Heavy arcing hammer with big knockback.', short_sword: 'Fast melee slash in front of you.',
};
const WBASE_DMG = { blade: 2, bomb: 2, fire_staff: 2, electric_staff: 1.5, dagger: 1.5, shuriken: 1.5, hammer: 3, short_sword: 2 };
const WBASE_CD = { blade: 0.38, bomb: 0.6, fire_staff: 0.45, electric_staff: 0.32, dagger: 0.24, shuriken: 0.36, hammer: 0.8, short_sword: 0.34 };
const RDMG = [1.0, 1.3, 1.65, 2.1], RRATE = [1.0, 0.92, 0.85, 0.78];

// ---------------------------------------------------------------- gear catalogue [INV]
// slot: helmet | overalls | belt | shoes | shield | ring | earrings | necklace
const GEAR = {
  helmet:    { label: 'Helmet',    names: ['Cloth Cap', 'Iron Helm', 'Knight Helm', 'Royal Crown'],           shield: [10, 18, 28, 40], def: [4, 7, 11, 16] },
  overalls:  { label: 'Overalls',  names: ['Cloth Overalls', 'Leather Overalls', 'Scale Overalls', 'Royal Overalls'], hp: [12, 22, 35, 50], def: [5, 9, 14, 20] },
  belt:      { label: 'Belt',      names: ['Rope Belt', 'Leather Belt', 'Studded Belt', 'Royal Sash'],         hp: [6, 12, 20, 30], def: [3, 5, 8, 12], potion: [10, 20, 30, 45] },
  shoes:     { label: 'Shoes',     names: ['Cloth Shoes', 'Leather Boots', 'Swift Boots', 'Royal Greaves'],    move: [6, 10, 15, 22], dash: [4, 7, 10, 14] },
  shield:    { label: 'Shield',    names: ['Wooden Buckler', 'Iron Shield', 'Aegis', 'Royal Bulwark'],         shield: [12, 22, 34, 50], block: [4, 7, 11, 16] },
  ring:      { label: 'Ring',      names: ['Copper Ring', 'Silver Ring', 'Gold Ring', 'Royal Signet'],         dmg: [4, 7, 11, 16], rate: [3, 5, 8, 12] },
  earrings:  { label: 'Earrings',  names: ['Copper Earrings', 'Silver Earrings', 'Gold Earrings', 'Royal Earrings'], xp: [8, 14, 22, 32], gold: [8, 14, 22, 32] },
  necklace:  { label: 'Necklace',  names: ['Cord Necklace', 'Silver Amulet', 'Gold Amulet', 'Royal Amulet'],   hp: [8, 14, 22, 32], shield: [8, 14, 22, 32], def: [3, 5, 8, 11] },
};
const GEAR_KINDS = Object.keys(GEAR);
const ARMOR_KINDS = ['helmet', 'overalls', 'belt', 'shoes', 'shield'];
const ACC_KINDS = ['ring', 'earrings', 'necklace'];
// paper-doll slots: 4 left column, character centre, 4 right column, 1 below (belt)
const DOLL_SLOTS = [
  { slot: 'helmet', label: 'Helmet', col: 'l' }, { slot: 'overalls', label: 'Body', col: 'l' },
  { slot: 'shoes', label: 'Shoes', col: 'l' }, { slot: 'necklace', label: 'Necklace', col: 'l' },
  { slot: 'right', label: 'Right Hand', col: 'r' }, { slot: 'left', label: 'Left Hand', col: 'r' },
  { slot: 'ring', label: 'Ring', col: 'r' }, { slot: 'earrings', label: 'Earrings', col: 'r' },
  { slot: 'belt', label: 'Belt', col: 'b' },
];
const CONSUMABLES = {
  health: { name: 'Health Potion', color: '#ff6b8a', desc: '+20 HP when used' },
  shield: { name: 'Shield Cell', color: '#4fd6ff', desc: '+20 Shield when used' },
  elixir: { name: 'Power Elixir', color: '#ffb347', desc: '+35% damage for 15s' },
};

// ---------------------------------------------------------------- run state [INV]
let S = null;
function fresh() {
  return { open: false, tab: 'weapons', bag: { health: 1, shield: 0, elixir: 0 }, gear: [], nextUid: 1,
    eq: { helmet: null, overalls: null, belt: null, shoes: null, left: null, ring: null, earrings: null, necklace: null },
    elixirT: 0, hpApplied: 0, shApplied: 0, seenMax: null, sel: 0, dollSel: null, log: [], runId: 0 };
}
S = fresh();
let toastEl = null, toastT = 0;

const player = () => { const s = SD(); return s ? s.player : null; };
const run = () => { const p = PR(); return p ? p.run : null; };
const playing = () => { const s = SD(); return !!s && s.state === 'play'; };
const owned = () => { const p = player(); return (p && p.weapons) ? p.weapons : []; };
const tierOf = (k) => { const p = PR(); return p && p.tierOf ? p.tierOf(k) : 0; };
const gearByUid = (uid) => S.gear.find(g => g.uid === uid) || null;
const equippedIn = (slot) => slot === 'right' ? null : gearByUid(S.eq[slot]);

function gearStatsText(g) {
  const d = GEAR[g.kind], t = g.tier, out = [];
  if (d.hp) out.push('+' + d.hp[t] + ' Max HP');
  if (d.shield) out.push('+' + d.shield[t] + ' Max Shield');
  if (d.def) out.push('+' + d.def[t] + '% DEF');
  if (d.block) out.push('+' + d.block[t] + '% Block');
  if (d.move) out.push('+' + d.move[t] + '% Move');
  if (d.dash) out.push('-' + d.dash[t] + '% Dash CD');
  if (d.potion) out.push('+' + d.potion[t] + '% Potion power');
  if (d.dmg) out.push('+' + d.dmg[t] + '% DMG');
  if (d.rate) out.push('+' + d.rate[t] + '% ATK SPD');
  if (d.xp) out.push('+' + d.xp[t] + '% XP');
  if (d.gold) out.push('+' + d.gold[t] + '% Gold');
  return out.join(' \u00b7 ');
}
function gearSlotOf(g) { return g.kind === 'shield' ? 'left' : g.kind; }
function isEquippedGear(uid) { return Object.values(S.eq).includes(uid); }

// ---------------------------------------------------------------- bonuses [INV]
function bonuses() {
  const b = { hp: 0, shield: 0, def: 0, move: 0, dash: 0, potion: 0, dmg: 0, rate: 0, xp: 0, gold: 0 };
  for (const slot of Object.keys(S.eq)) {
    const g = gearByUid(S.eq[slot]); if (!g) continue;
    const d = GEAR[g.kind], t = g.tier;
    b.hp += d.hp ? d.hp[t] : 0; b.shield += d.shield ? d.shield[t] : 0;
    b.def += (d.def ? d.def[t] : 0) + (d.block ? d.block[t] : 0);
    b.move += d.move ? d.move[t] : 0; b.dash += d.dash ? d.dash[t] : 0; b.potion += d.potion ? d.potion[t] : 0;
    b.dmg += d.dmg ? d.dmg[t] : 0; b.rate += d.rate ? d.rate[t] : 0; b.xp += d.xp ? d.xp[t] : 0; b.gold += d.gold ? d.gold[t] : 0;
  }
  b.def = Math.min(60, b.def);
  return b;
}
// keep max HP / max Shield in sync with equipped gear (progress.js resets them on level-up / floor change)
function syncStats() {
  const p = player(), R = run(); if (!p || !R || !playing()) return;
  const b = bonuses();
  // detect whether progress.js rewrote max HP since our last sync
  if (S.seenMax != null && p.maxHp !== S.seenMax) S.hpApplied = 0; // reset / new base (level-up, new run)
  const base = p.maxHp - S.hpApplied;
  if (b.hp !== S.hpApplied) {
    const diff = b.hp - S.hpApplied;
    p.maxHp = base + b.hp;
    if (diff > 0) p.hp = Math.min(p.maxHp, p.hp + diff); else p.hp = Math.min(p.hp, p.maxHp);
    S.hpApplied = b.hp;
  }
  const wantSh = p.maxHp + b.shield; // base shield max follows max HP [PROG]
  if (R.shieldMax !== wantSh) { R.shieldMax = wantSh; if (R.shield > wantSh) R.shield = wantSh; }
  S.seenMax = p.maxHp;
}
function dmgMult() { const b = bonuses(); return (1 + b.dmg / 100) * (S.elixirT > 0 ? 1.35 : 1); }
function rateMult() { return 1 + bonuses().rate / 100; }
function moveMult() { return 1 + bonuses().move / 100; }
function dashMult() { return 1 - bonuses().dash / 100; }
function mitigate(dmg) { const d = bonuses().def; return d > 0 && dmg > 0 ? Math.max(1, Math.round(dmg * (1 - d / 100) * 10) / 10) : dmg; }
function scaleXp(x) { return Math.max(1, Math.round(x * (1 + bonuses().xp / 100))); }
function scaleGold(n) { return Math.max(0, Math.round(n * (1 + bonuses().gold / 100))); }

// ---------------------------------------------------------------- game hooks [INV]
function beforeUpdate(dt) {
  if (S.open) {
    if (!playing()) close(); // died / left the floor while browsing
    else return true;        // pause gameplay while the bag is open
  }
  if (S.elixirT > 0) S.elixirT = Math.max(0, S.elixirT - dt);
  syncStats();
  trackWeapons();
  updateButton();
  return false;
}
// [MERGE] Hub Merchant purchases -> run inventory: read 'swarm_depths_hub_purchases', grant, then clear.
const HUB_BUY_KEY = 'swarm_depths_hub_purchases';
function grantHubPurchases() {
  let list = [];
  try { list = JSON.parse(localStorage.getItem(HUB_BUY_KEY) || '[]'); } catch (e) { list = []; }
  try { localStorage.removeItem(HUB_BUY_KEY); } catch (e) {}
  if (!Array.isArray(list)) return 0;
  const p = player(), R = PR() && PR().run;
  let n = 0;
  for (const it of list) {
    if (!it || typeof it !== 'object') continue;
    const kind = it.kind;
    const tv = typeof it.tier === 'number' ? it.tier : TIERS.findIndex(t => t.name.toLowerCase() === String(it.tier || it.rarity || '').toLowerCase());
    const tier = Math.max(0, Math.min(3, tv | 0));
    if (it.consumable || it.type === 'consumable' || (!it.type && CONSUMABLES[kind])) {
      if (CONSUMABLES[kind]) { S.bag[kind] = (S.bag[kind] || 0) + 1; n++; }
    } else if (it.type === 'weapon' || (!GEAR[kind] && WEAPON_IDS.includes(kind))) {
      if (p && p.weapons && WEAPON_IDS.includes(kind)) {
        if (!p.weapons.includes(kind)) p.weapons.push(kind);
        if (R && R.tiers) R.tiers[kind] = Math.max(R.tiers[kind] || 0, tier);
        n++;
      }
    } else if (GEAR[kind]) { addGear(kind, tier); n++; }
  }
  if (n) S.log.push('hub purchases granted: ' + n);
  return n;
}
function onNewRun() { const wasOpen = S.open; S = fresh(); S.runId++; restoreStashLoadout(); grantHubPurchases(); applySavedLoadout(); if (wasOpen) close(); render(); } // [LOOT] persisted run loot carries over
function store(kind) { S.bag[kind] = (S.bag[kind] || 0) + 1; stashAdd('consumable', kind, 0); } // [INV] stash

// chest health roll: if already full, keep it as a Health Potion
function chestHealth(p, n, boost) {
  if (p.hp >= p.maxHp) { store('health'); S.log.push('stored health'); toast('Stored Health Potion in Bag!', '#ff8aa0'); return { kind: 'health', text: 'Stored Health Potion in Bag!', color: '#ff8aa0' }; }
  const before = p.hp; p.hp = Math.min(p.maxHp, p.hp + n);
  return { kind: 'health', text: '+' + Math.round(p.hp - before) + ' HP', color: '#ff8aa0' };
}
function chestShield(R, n) {
  syncStats();
  if (R.shield >= R.shieldMax) { store('shield'); S.log.push('stored shield'); toast('Stored Shield Cell in Bag!', '#6fe3ff'); return { kind: 'shield', text: 'Stored Shield Cell in Bag!', color: '#6fe3ff' }; }
  R.shield = Math.min(R.shieldMax, R.shield + n);
  return { kind: 'shield', text: '+' + n + ' Shield', color: '#6fe3ff' };
}
function rollTier(floor, chestTier) {
  const f = Math.max(0, Math.min(149, (floor || 1) - 1)) / 149;
  const w = [60 - 45 * f, 28 + 2 * f, 10 + 25 * f, 2 + 18 * f];
  let r = Math.random() * (w[0] + w[1] + w[2] + w[3]), t = 0;
  for (let i = 0; i < 4; i++) { if (r < w[i]) { t = i; break; } r -= w[i]; }
  if (chestTier === 1) t = Math.max(t, Math.random() < 0.6 ? 1 : 0);
  if (chestTier === 2) t = Math.max(t, Math.random() < 0.7 ? 2 : 1);
  if (chestTier >= 3) t = Math.max(t, Math.random() < 0.5 ? 3 : 2);
  return t;
}
function addGear(kind, tier) {
  const g = { uid: S.nextUid++, kind, tier: Math.max(0, Math.min(3, tier | 0)) };
  g.sid = stashAdd('gear', kind, g.tier); // [INV] stash
  S.gear.push(g);
  return g;
}
function gearName(g) { return TIERS[g.tier].name + ' ' + GEAR[g.kind].names[g.tier]; }
// called at the end of every chest opening: chance at a consumable and/or a gear piece
function onChestOpened(c, results, chestTier) {
  const s = SD(); const floor = s ? s.floor : 1;
  const out = [];
  const ct = chestTier || 0;
  if (Math.random() < 0.30 + 0.05 * ct) {
    const r = Math.random(); const k = r < 0.45 ? 'health' : r < 0.8 ? 'shield' : 'elixir';
    store(k); out.push({ kind: 'bag_' + k, text: CONSUMABLES[k].name + ' (Bag)', color: CONSUMABLES[k].color });
  }
  if (Math.random() < 0.40 + 0.08 * ct) {
    const kind = GEAR_KINDS[Math.floor(Math.random() * GEAR_KINDS.length)];
    const g = addGear(kind, rollTier(floor, ct));
    out.push({ kind: 'gear_' + kind, text: gearName(g) + '!', color: TIERS[g.tier].color, uid: g.uid });
  }
  if (out.length && Array.isArray(results)) for (const o of out) results.push(o);
  if (out.length) toast('Chest bonus: ' + out.map(o => o.text).join(', '), out[out.length - 1].color);
  if (S.open) render();
  return out;
}


// ---------------------------------------------------------------- loot stash + sell shop [INV]
// Collected non-starting loot is persisted to localStorage 'swarm_depths_loot_stash' so the Village Hub
// Merchant can list and buy it (window.Inventory.listSellable / sellItem).
const STASH_KEY = 'swarm_depths_loot_stash';
const SELL_GOLD = [8, 20, 45, 100];
let stash = loadStash();
saveStash(); // [LOOT] write back normalised stash (uids assigned, phantom Hub copies folded)
function loadStash() {
  let st = { next: 1, items: [], weapons: {} };
  try {
    const v = JSON.parse(localStorage.getItem(STASH_KEY) || 'null');
    if (Array.isArray(v)) st = { next: 1, items: v, weapons: {} }; // legacy plain-array stash
    else if (v && Array.isArray(v.items)) st = { next: v.next || 1, items: v.items, weapons: v.weapons || {} };
  } catch (e) {}
  // [LOOT] normalise: every entry gets a uid, legacy Hub end-of-run copies (entries with an 'id', no uid) are folded
  // into the matching Inventory entry instead of showing up as phantom duplicates.
  const out = [], legacy = [];
  let maxN = 0;
  for (const it of st.items) {
    if (!it || typeof it !== 'object') continue;
    const m = typeof it.uid === 'string' && /^s(\d+)$/.exec(it.uid);
    if (m) { maxN = Math.max(maxN, +m[1]); out.push(it); } else legacy.push(it);
  }
  st.next = Math.max(st.next | 0, maxN + 1, 1);
  for (const it of legacy) {
    const type = it.type || (it.consumable ? 'consumable' : WEAPON_IDS.includes(it.kind) ? 'weapon' : 'gear');
    const dup = type !== 'consumable' && out.some(x => x.type === type && x.kind === it.kind && (x.tier | 0) === (it.tier | 0) && !x.legacyKept);
    if (dup) continue;
    const n = { uid: 's' + (st.next++), type, kind: it.kind, tier: it.tier | 0 };
    if (type !== 'consumable') n.legacyKept = true;
    out.push(n);
  }
  for (const it of out) delete it.legacyKept;
  st.items = out;
  // [LOOT] rebuild the per-kind tracked-copy map from the saved runWeapon markers
  const w = {};
  for (const it of out) if (it.type === 'weapon' && it.runWeapon && WEAPON_IDS.includes(it.kind)) w[it.kind] = it.uid;
  st.weapons = w;
  return st;
}
function saveStash() { try { localStorage.setItem(STASH_KEY, JSON.stringify(stash)); } catch (e) {} }
function stashAdd(type, kind, tier) { const it = { uid: 's' + (stash.next++), type, kind, tier: tier | 0 }; stash.items.push(it); saveStash(); return it.uid; }
// [LOOT] which stash copy of each weapon kind belongs to the CURRENT run (rebuilt from it.runWeapon after a reload mid-run)
let runWeapons = {};
let runCarry = new Set(); // weapon kinds carried into this run from earlier runs (already stashed; do not re-add)
function trackWeapons() {
  const p = player(); if (!p || !p.weapons || !playing()) return;
  if (hubActive()) return; // [LOOT] the Hub reuses state 'play'; never treat Hub frames as a run
  saveLoadout(); // [LOADOUT]
  for (const k of p.weapons) {
    if (k === 'blade') continue; // starting weapon
    const t = tierOf(k);
    const uid = runWeapons[k];
    const it = uid != null ? stash.items.find(x => x.uid === uid) : null;
    if (it) { if (t > it.tier) { it.tier = t; saveStash(); } continue; }
    if (uid != null) { delete runWeapons[k]; } // sold during the run
    if (runCarry.has(k)) { // carried-over copy already in the stash: only sync upgrades
      const c = stash.items.filter(x => x.type === 'weapon' && x.kind === k).sort((a, b) => b.tier - a.tier)[0];
      if (c && t > c.tier) { c.tier = t; saveStash(); }
      continue;
    }
    const n = { uid: 's' + (stash.next++), type: 'weapon', kind: k, tier: t | 0, runWeapon: true };
    stash.items.push(n); runWeapons[k] = n.uid; saveStash();
  }
}
function hubActive() { try { return !!(window.SwarmHub && SwarmHub.isActive && SwarmHub.isActive()); } catch (e) { return false; } }
function stashName(it) {
  if (it.type === 'weapon') return TIERS[it.tier].name + ' ' + WNAME[it.kind];
  if (it.type === 'gear') return TIERS[it.tier].name + ' ' + GEAR[it.kind].names[it.tier];
  return CONSUMABLES[it.kind].name;
}
function stashSlot(it) { return it.type === 'weapon' ? 'weapon' : it.type === 'gear' ? gearSlotOf({ kind: it.kind }) : 'backpack'; }
function isEquippedStash(it) {
  if (!playing()) return false;
  const p = player();
  if (it.type === 'weapon') { if (p && p.weapon === it.kind) return true; const L = S.eq.left; return !!(L && L.type === 'weapon' && L.kind === it.kind); }
  if (it.type === 'gear') { const g = S.gear.find(x => x.sid === it.uid); return !!g && isEquippedGear(g.uid); }
  return false;
}
function listSellable() {
  trackWeapons();
  return stash.items.map(it => ({ uid: it.uid, name: stashName(it), slot: stashSlot(it), tier: it.type === 'consumable' ? null : TIERS[it.tier].name,
    sellGold: it.type === 'consumable' ? 5 : SELL_GOLD[it.tier], equipped: isEquippedStash(it) }));
}
function sellItem(uid) {
  const idx = stash.items.findIndex(x => x.uid === uid); if (idx < 0) return null;
  const it = stash.items[idx];
  stash.items.splice(idx, 1);
  if (it.type === 'weapon') {
    if (runWeapons[it.kind] === it.uid) delete runWeapons[it.kind];
    if (stash.weapons[it.kind] === it.uid) delete stash.weapons[it.kind];
    const p = player();
    const left = stash.items.some(x => x.type === 'weapon' && x.kind === it.kind);
    if (p && p.weapons && !left && it.kind !== 'blade') {
      p.weapons = p.weapons.filter(k => k !== it.kind);
      if (p.weapon === it.kind) p.weapon = 'blade'; // [LOOT] starter Saw is never sold: never weaponless; [LOADOUT] sold active weapon -> Saw
      if (!p.weapons.includes(p.weapon)) p.weapon = 'blade';
      const L = S.eq.left; if (L && L.type === 'weapon' && L.kind === it.kind) S.eq.left = null;
    }
    if (!left) runCarry.delete(it.kind);
  } else if (it.type === 'gear') {
    const g = S.gear.find(x => x.sid === it.uid);
    if (g) { for (const slot of Object.keys(S.eq)) if (S.eq[slot] === g.uid) S.eq[slot] = null; }
    S.gear = S.gear.filter(x => x.sid !== it.uid);
    syncStatsSafe();
  } else if (it.type === 'consumable') {
    if (S.bag[it.kind] > 0) S.bag[it.kind]--;
  }
  saveStash();
  if (loadoutLive && inLiveRun()) saveLoadout(); else pruneLoadout(); // [LOADOUT] sold gear / weapon leaves the saved loadout too
  if (S.open) render();
  return { gold: it.type === 'consumable' ? 5 : SELL_GOLD[it.tier], name: stashName(it) };
}
function syncStatsSafe() { try { syncStats(); } catch (e) { /* not in a run */ } }
// [LOOT] carry persisted weapons + equips from earlier runs into this run's inventory (unequipped; starter Saw stays equipped)
function restoreStashLoadout() {
  runWeapons = {}; runCarry = new Set();
  const p = player(), R = run();
  for (const it of stash.items) {
    if (it.type === 'weapon') {
      delete it.runWeapon;
      if (!WEAPON_IDS.includes(it.kind) || it.kind === 'blade') continue;
      runCarry.add(it.kind);
      if (p && p.weapons && !p.weapons.includes(it.kind)) p.weapons.push(it.kind);
      if (R && R.tiers) R.tiers[it.kind] = Math.max(R.tiers[it.kind] || 0, it.tier | 0);
    } else if (it.type === 'gear' && GEAR[it.kind]) {
      if (!S.gear.some(g => g.sid === it.uid)) S.gear.push({ uid: S.nextUid++, kind: it.kind, tier: Math.max(0, Math.min(3, it.tier | 0)), sid: it.uid });
    }
  }
  // consumables in the stash come back into the Bag too
  const bag = { health: 0, shield: 0, elixir: 0 };
  for (const it of stash.items) if (it.type === 'consumable' && it.kind in bag) bag[it.kind]++;
  for (const k of Object.keys(bag)) S.bag[k] = Math.max(S.bag[k] || 0, bag[k]);
  stash.weapons = {};
  saveStash();
}

// ---------------------------------------------------------------- [LOADOUT] active weapon + equipped gear persist across runs, death, Hub and reloads
// Saved to localStorage 'swarm_depths_loadout' as { weapon, gear: { slot: stash uid }, left: {type:'weapon',kind} | {type:'gear',sid} }.
// Gear is referenced by its persistent stash uid so it survives the per-run inventory uid reset.
const LOADOUT_KEY = 'swarm_depths_loadout';
const GEAR_SLOTS = ['helmet', 'overalls', 'belt', 'shoes', 'ring', 'earrings', 'necklace'];
let loadout = loadLoadout();
let loadoutLive = false; // true once a run has restored the loadout this session (S.eq then mirrors the saved loadout)
function loadLoadout() {
  const L = { weapon: 'blade', gear: {}, left: null };
  try {
    const v = JSON.parse(localStorage.getItem(LOADOUT_KEY) || 'null');
    if (v && typeof v === 'object') {
      if (WEAPON_IDS.includes(v.weapon)) L.weapon = v.weapon;
      if (v.gear && typeof v.gear === 'object') for (const s of GEAR_SLOTS) if (typeof v.gear[s] === 'string') L.gear[s] = v.gear[s];
      if (v.left && typeof v.left === 'object') L.left = v.left;
    }
  } catch (e) {}
  return L;
}
function writeLoadout() { try { localStorage.setItem(LOADOUT_KEY, JSON.stringify(loadout)); } catch (e) {} }
function inLiveRun() { return playing() && !hubActive(); }
// snapshot the live equipment (only meaningful while a run is live)
function saveLoadout() {
  if (!loadoutLive || !inLiveRun()) return;
  const p = player(); if (!p) return;
  const L = { weapon: WEAPON_IDS.includes(p.weapon) ? p.weapon : 'blade', gear: {}, left: null };
  for (const s of GEAR_SLOTS) { const g = gearByUid(S.eq[s]); if (g && g.sid) L.gear[s] = g.sid; }
  const lf = S.eq.left;
  if (lf && lf.type === 'weapon') L.left = { type: 'weapon', kind: lf.kind };
  else if (lf) { const g = gearByUid(lf); if (g && g.sid) L.left = { type: 'gear', sid: g.sid }; }
  if (JSON.stringify(L) !== JSON.stringify(loadout)) { loadout = L; writeLoadout(); }
}
const stashHas = (sid) => stash.items.some(x => x.uid === sid && x.type === 'gear');
const ownsWeaponKind = (k) => k === 'blade' || stash.items.some(x => x.type === 'weapon' && x.kind === k);
// drop saved references to items that are no longer owned
function pruneLoadout() {
  let ch = false;
  for (const s of GEAR_SLOTS) if (loadout.gear[s] && !stashHas(loadout.gear[s])) { delete loadout.gear[s]; ch = true; }
  if (loadout.left) {
    const lf = loadout.left;
    if (lf.type === 'gear' ? !stashHas(lf.sid) : !(WEAPON_IDS.includes(lf.kind) && ownsWeaponKind(lf.kind))) { loadout.left = null; ch = true; }
  }
  if (!ownsWeaponKind(loadout.weapon)) { loadout.weapon = 'blade'; ch = true; }
  if (ch) writeLoadout();
}
// called from onNewRun after the stash loot has been carried into this run
function applySavedLoadout() {
  pruneLoadout();
  const p = player(), R = run();
  for (const s of GEAR_SLOTS) {
    const sid = loadout.gear[s]; if (!sid) continue;
    const g = S.gear.find(x => x.sid === sid); if (!g) continue;
    if (gearSlotOf(g) !== s) continue;
    S.eq[s] = g.uid;
  }
  const lf = loadout.left;
  if (lf) {
    if (lf.type === 'gear') { const g = S.gear.find(x => x.sid === lf.sid); if (g && g.kind === 'shield') S.eq.left = g.uid; }
    else if (lf.type === 'weapon' && p && p.weapons && p.weapons.includes(lf.kind)) S.eq.left = { type: 'weapon', kind: lf.kind };
  }
  if (p) {
    let w = loadout.weapon;
    if (!WEAPON_IDS.includes(w) || !(p.weapons || []).includes(w)) w = 'blade';
    if (S.eq.left && S.eq.left.type === 'weapon' && S.eq.left.kind === w && w !== 'blade') { /* keep as saved */ }
    p.weapon = w;
  }
  loadoutLive = true;
  saveLoadout();
}
// what the character is wearing right now (live run) or what is saved (Hub / title / after reload)
function currentLoadoutView() {
  if (loadoutLive && inLiveRun()) {
    const p = player(); const gear = {};
    for (const s of GEAR_SLOTS) { const g = gearByUid(S.eq[s]); if (g) gear[s] = { kind: g.kind, tier: g.tier }; }
    let left = null; const lf = S.eq.left;
    if (lf && lf.type === 'weapon') left = { type: 'weapon', kind: lf.kind, tier: tierOf(lf.kind) };
    else if (lf) { const g = gearByUid(lf); if (g) left = { type: 'gear', kind: g.kind, tier: g.tier }; }
    return { weapon: p ? p.weapon : 'blade', gear, left };
  }
  pruneLoadout();
  const gear = {};
  for (const s of GEAR_SLOTS) { const it = loadout.gear[s] && stash.items.find(x => x.uid === loadout.gear[s]); if (it) gear[s] = { kind: it.kind, tier: it.tier | 0 }; }
  let left = null; const lf = loadout.left;
  if (lf && lf.type === 'gear') { const it = stash.items.find(x => x.uid === lf.sid); if (it) left = { type: 'gear', kind: it.kind, tier: it.tier | 0 }; }
  else if (lf && lf.type === 'weapon') { const w = stash.items.filter(x => x.type === 'weapon' && x.kind === lf.kind).sort((a, b) => b.tier - a.tier)[0]; left = { type: 'weapon', kind: lf.kind, tier: w ? w.tier | 0 : 0 }; }
  return { weapon: loadout.weapon, gear, left };
}
// ---------------------------------------------------------------- equip / use [INV]
function equipWeapon(kind, hand) {
  const p = player(); if (!p || !owned().includes(kind)) return false;
  hand = hand || 'right';
  if (hand === 'left') {
    if (p.weapon === kind) { // move from right hand: swap with whatever is in the left hand
      const L = S.eq.left;
      if (L && L.type === 'weapon' && L.kind !== kind) p.weapon = L.kind;
      else { const other = owned().find(k => k !== kind); if (other) p.weapon = other; else return false; }
    }
    S.eq.left = { type: 'weapon', kind };
  } else {
    const L = S.eq.left;
    if (L && L.type === 'weapon' && L.kind === kind) S.eq.left = (p.weapon !== kind) ? { type: 'weapon', kind: p.weapon } : null;
    p.weapon = kind;
  }
  sfx('equip'); saveLoadout(); render(); return true;
}
function equipGear(uid) {
  const g = gearByUid(uid); if (!g) return false;
  const slot = gearSlotOf(g);
  if (slot === 'left' && S.eq.left && S.eq.left.type === 'weapon') S.eq.left = null;
  S.eq[slot] = uid;
  syncStats(); sfx('equip'); saveLoadout(); render(); return true;
}
// debug equip(id): weapon id -> right hand; 'kind:tier' or uid -> gear
function equip(id) {
  if (typeof id === 'number') return equipGear(id);
  if (WEAPON_IDS.includes(id)) return equipWeapon(id, 'right');
  if (typeof id === 'string' && id.includes(':')) { const [k, t] = id.split(':'); const g = S.gear.find(x => x.kind === k && x.tier === (+t)); return g ? equipGear(g.uid) : false; }
  const g = S.gear.find(x => x.kind === id); return g ? equipGear(g.uid) : false;
}
function unequip(slot) {
  if (slot === 'right') return false;
  if (slot === 'left') S.eq.left = null; else S.eq[slot] = null;
  syncStats(); saveLoadout(); render(); return true;
}
function swapHands() {
  const p = player(); if (!p) return false;
  const L = S.eq.left;
  if (L && L.type === 'weapon' && owned().includes(L.kind) && L.kind !== p.weapon) {
    const cur = p.weapon; p.weapon = L.kind; S.eq.left = { type: 'weapon', kind: cur };
    sfx('equip'); saveLoadout(); if (S.open) render(); return true;
  }
  return p.switchWeapon ? p.switchWeapon() : false;
}
function leftIsWeapon() { return !!(S.eq.left && S.eq.left.type === 'weapon'); }
function canUse(item) {
  const p = player(), R = run(); if (!p || !R) return { ok: false, hint: '' };
  if (!S.bag[item]) return { ok: false, hint: 'None left' };
  if (item === 'health' && p.hp >= p.maxHp) return { ok: false, hint: 'HP is full' };
  if (item === 'shield' && R.shield >= R.shieldMax) return { ok: false, hint: 'Shield is full' };
  return { ok: true, hint: '' };
}
function use(item) {
  const p = player(), R = run(); if (!p || !R || !CONSUMABLES[item]) return false;
  const c = canUse(item); if (!c.ok) { toast(CONSUMABLES[item].name + ': ' + c.hint, '#ffd27a'); return false; }
  const pot = 1 + bonuses().potion / 100;
  S.bag[item]--;
  { const si = stash.items.findIndex(x => x.type === 'consumable' && x.kind === item); if (si >= 0) { stash.items.splice(si, 1); saveStash(); } } // [INV] used consumables leave the stash
  if (item === 'health') { const n = Math.round(20 * pot); const b = p.hp; p.hp = Math.min(p.maxHp, p.hp + n); toast('Health Potion! +' + Math.round(p.hp - b) + ' HP', '#ff8aa0'); }
  else if (item === 'shield') { const n = Math.round(20 * pot); syncStats(); const b = R.shield; R.shield = Math.min(R.shieldMax, R.shield + n); toast('Shield Cell! +' + Math.round(R.shield - b) + ' Shield', '#6fe3ff'); }
  else { S.elixirT = 15; toast('Power Elixir! +35% DMG for 15s', '#ffb347'); }
  sfx('use'); render(); return true;
}

// ---------------------------------------------------------------- audio [INV]
let actx = null;
function sfx(name) {
  try {
    if (!actx) actx = (window.Music && Music.ctx) || new (window.AudioContext || window.webkitAudioContext)();
    const c = actx; if (c.state === 'suspended') c.resume().catch(() => {});
    const o = c.createOscillator(), g = c.createGain(), t = c.currentTime;
    const f = name === 'use' ? [520, 980] : name === 'equip' ? [700, 1100] : [440, 660];
    o.type = 'triangle'; o.frequency.setValueAtTime(f[0], t); o.frequency.exponentialRampToValueAtTime(f[1], t + 0.12);
    g.gain.setValueAtTime(0.12, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
    o.connect(g); g.connect(c.destination); o.start(t); o.stop(t + 0.18);
  } catch (e) { /* audio unavailable */ }
}

// ---------------------------------------------------------------- DOM UI [INV]
let root = null, panel = null, btn = null, built = false;
const FONT = '"Trebuchet MS", Verdana, sans-serif';
function css() {
  const st = document.createElement('style'); st.id = 'inv-css';
  st.textContent = [
    '#inv-btn{position:fixed;z-index:12;font:bold 14px ' + FONT + ';color:#4a2f08;background:linear-gradient(#ffd95a,#f2b233);border:2px solid #5a3d12;border-radius:12px;box-shadow:0 3px 0 #b87d14,0 4px 8px rgba(0,0,0,.35);padding:0 10px;height:34px;min-width:52px;cursor:pointer;touch-action:manipulation;display:none;}',
    '#inv-btn:active{transform:translateY(2px);}',
    '#inv-root{position:fixed;inset:0;z-index:30;display:none;align-items:center;justify-content:center;background:rgba(8,6,16,.62);font-family:' + FONT + ';color:#fff;touch-action:manipulation;}',
    '#inv-root.on{display:flex;}',
    '#inv-panel{box-sizing:border-box;width:min(96vw,980px);height:min(94vh,94dvh,560px);display:flex;flex-direction:column;background:linear-gradient(#26204a,#1b1530);border:3px solid #f2b233;border-radius:18px;box-shadow:0 10px 40px rgba(0,0,0,.6), inset 0 0 0 2px #5a3d12;overflow:hidden;}',
    '.inv-head{display:flex;align-items:center;gap:8px;padding:6px 10px;background:linear-gradient(#ffd95a,#f2b233);color:#4a2f08;font-weight:bold;}',
    '.inv-head h2{margin:0;font-size:18px;flex:0 0 auto;}',
    '.inv-stats{display:flex;flex-wrap:wrap;gap:4px 6px;flex:1 1 auto;justify-content:center;}',
    '.inv-chip{background:#1b1530;color:#fff;border:2px solid #5a3d12;border-radius:10px;padding:1px 8px;font-size:12px;white-space:nowrap;}',
    '.inv-chip b{color:#ffe27a;}',
    '#inv-close{flex:0 0 auto;font:bold 16px ' + FONT + ';width:34px;height:30px;border-radius:10px;border:2px solid #7a1d1d;background:linear-gradient(#ff7a7a,#e23b4e);color:#fff;cursor:pointer;}',
    '.inv-body{flex:1 1 auto;display:flex;min-height:0;gap:8px;padding:8px;}',
    '.inv-doll{flex:0 0 40%;display:grid;grid-template-columns:1fr 1.25fr 1fr;grid-template-rows:repeat(4,1fr) auto;gap:5px;background:rgba(0,0,0,.25);border:2px solid #3b3266;border-radius:14px;padding:6px;min-width:0;}',
    '.inv-slot{position:relative;display:flex;flex-direction:column;align-items:center;justify-content:center;box-sizing:border-box;border:2px solid #5b4f8f;border-radius:10px;background:#15112a;cursor:pointer;min-height:0;overflow:hidden;padding:2px;text-align:center;}',
    '.inv-slot .lbl{font-size:10px;color:#bfb6e6;line-height:1.1;}',
    '.inv-slot .nm{font-size:11px;font-weight:bold;line-height:1.1;}',
    '.inv-slot.empty .nm{color:#6f6699;font-weight:normal;}',
    '.inv-slot.sel{outline:3px solid #fff;}',
    '.inv-char{grid-column:2;grid-row:1/5;display:flex;flex-direction:column;align-items:center;justify-content:center;position:relative;}',
    '.inv-char canvas{width:100%;max-width:120px;height:auto;image-rendering:auto;}',
    '.inv-char .pw{font-size:10px;color:#ffb347;font-weight:bold;}',
    '.inv-slot canvas{width:auto;height:52%;max-height:34px;min-height:18px;aspect-ratio:1;flex:0 0 auto;}',
    '.inv-slot.belt canvas{height:26px;}',
    '.inv-slot.belt{grid-column:1/4;grid-row:5;flex-direction:row;gap:8px;padding:3px 8px;}',
    '.inv-right{flex:1 1 auto;display:flex;flex-direction:column;min-width:0;min-height:0;}',
    '.inv-tabs{display:flex;gap:5px;margin-bottom:6px;}',
    '.inv-tab{flex:1;font:bold 13px ' + FONT + ';padding:5px 2px;border-radius:10px;border:2px solid #5a3d12;background:#2c2550;color:#ffe27a;cursor:pointer;}',
    '.inv-tab.on{background:linear-gradient(#ffd95a,#f2b233);color:#4a2f08;}',
    '.inv-list{flex:1 1 auto;overflow-y:auto;display:flex;flex-direction:column;gap:5px;padding-right:3px;touch-action:pan-y;-webkit-overflow-scrolling:touch;}',
    '.inv-item{display:flex;align-items:center;gap:8px;border:2px solid #3b3266;border-radius:12px;background:#221c3e;padding:5px 8px;cursor:pointer;}',
    '.inv-item.locked{opacity:.5;cursor:default;border-style:dashed;}',
    '.inv-item.sel{outline:3px solid #ffe27a;}',
    '.inv-ico{flex:0 0 38px;height:38px;border-radius:9px;background:#15112a;border:2px solid #5b4f8f;display:flex;align-items:center;justify-content:center;}',
    '.inv-ico canvas{width:34px;height:34px;background:transparent;}',
    '#inv-root canvas{background:transparent;}',
    '.inv-char{background:radial-gradient(circle at 50% 55%, rgba(242,178,51,.18), rgba(0,0,0,0) 70%);border-radius:14px;}',
    '.inv-main{flex:1 1 auto;min-width:0;}',
    '.inv-name{font-weight:bold;font-size:14px;}',
    '.inv-tier{display:inline-block;font-size:10px;font-weight:bold;border-radius:7px;padding:0 6px;margin-left:5px;color:#1b1530;vertical-align:middle;}',
    '.inv-sub{font-size:11px;color:#cfc8ee;line-height:1.25;}',
    '.inv-badge{font-size:10px;font-weight:bold;border-radius:7px;padding:1px 6px;background:#3f9d5a;color:#fff;margin-left:4px;}',
    '.inv-badge.l{background:#3b82f6;}',
    '.inv-actions{display:flex;gap:4px;flex:0 0 auto;}',
    '.inv-actions button,.inv-use{font:bold 12px ' + FONT + ';border-radius:9px;border:2px solid #5a3d12;background:linear-gradient(#ffd95a,#f2b233);color:#4a2f08;padding:4px 8px;cursor:pointer;}',
    '.inv-actions button.alt{background:#2c2550;color:#ffe27a;border-color:#5b4f8f;}',
    '.inv-use[disabled]{background:#4a4560;color:#aaa;border-color:#333;cursor:default;}',
    '.inv-count{font-weight:bold;background:#e23b4e;border:2px solid #fff;border-radius:10px;padding:0 6px;font-size:12px;}',
    '.inv-foot{font-size:11px;color:#bfb6e6;text-align:center;padding:2px 6px 5px;}',
    '.inv-look-sec{border:2px solid #3b3266;border-radius:12px;background:#221c3e;padding:6px 8px;margin-bottom:6px;}',
    '.inv-look-title{font-weight:bold;color:#ffe27a;font-size:13px;margin-bottom:4px;}',
    '.inv-look-row{display:flex;flex-wrap:wrap;gap:6px;align-items:center;}',
    '.inv-swatch{position:relative;width:46px;height:40px;border-radius:10px;border:2px solid #5b4f8f;cursor:pointer;padding:0;}',
    '.inv-swatch span{position:absolute;left:0;right:0;bottom:0;font:bold 8px ' + FONT + ';color:#fff;text-shadow:0 1px 2px #000,0 0 3px #000;text-align:center;}',
    '.inv-swatch.on{border-color:#ffe27a;box-shadow:0 0 0 2px #f2b233;}',
    '.inv-opt{font:bold 12px ' + FONT + ';border-radius:9px;border:2px solid #5b4f8f;background:#2c2550;color:#e8e2ff;padding:4px 9px;cursor:pointer;}',
    '.inv-opt.on{background:linear-gradient(#ffd95a,#f2b233);color:#4a2f08;border-color:#5a3d12;}',
    '#inv-toast{position:fixed;z-index:40;left:50%;top:auto;bottom:6%;transform:translateX(-50%);font:bold 16px ' + FONT + ';background:rgba(27,21,48,.92);border:2px solid #f2b233;border-radius:12px;padding:6px 16px;color:#fff;display:none;pointer-events:none;max-width:90vw;text-align:center;}',
    '@media (max-height:480px){#inv-panel{height:96vh;height:96dvh;border-radius:14px}.inv-head h2{font-size:15px}.inv-chip{font-size:11px;padding:0 6px}.inv-name{font-size:13px}.inv-slot .nm{font-size:10px}.inv-foot{display:none;}.inv-doll{flex-basis:42%;}}',
  ].join('\n');
  document.head.appendChild(st);
}
function build() {
  if (built) return; built = true;
  css();
  btn = document.createElement('button'); btn.id = 'inv-btn'; btn.type = 'button'; btn.tabIndex = -1;
  btn.textContent = 'BAG'; btn.title = 'Inventory (I / B)'; btn.setAttribute('aria-label', 'Open inventory');
  btn.addEventListener('pointerdown', e => { e.stopPropagation(); });
  btn.addEventListener('click', e => { e.stopPropagation(); e.preventDefault(); toggle(); });
  document.body.appendChild(btn);
  root = document.createElement('div'); root.id = 'inv-root';
  root.innerHTML = '<div id="inv-panel" role="dialog" aria-label="Inventory"><div class="inv-head"><h2>INVENTORY</h2><div class="inv-stats" id="inv-stats"></div><button id="inv-close" aria-label="Close inventory">\u2715</button></div>' +
    '<div class="inv-body"><div class="inv-doll" id="inv-doll"></div><div class="inv-right"><div class="inv-tabs" id="inv-tabs"></div><div class="inv-list" id="inv-list"></div></div></div>' +
    '<div class="inv-foot">Tap an item to equip \u00b7 I / B / Esc to close \u00b7 Arrows + Enter to select \u00b7 Q / Tab swaps hands</div></div>';
  document.body.appendChild(root);
  panel = root.querySelector('#inv-panel');
  root.addEventListener('pointerdown', e => { e.stopPropagation(); if (e.target === root) close(); });
  root.querySelector('#inv-close').addEventListener('click', e => { e.stopPropagation(); close(); });
  toastEl = document.createElement('div'); toastEl.id = 'inv-toast'; document.body.appendChild(toastEl);
  window.addEventListener('resize', placeButton);
}
function placeButton() {
  if (!btn) return;
  const cv = document.getElementById('game'); if (!cv) return;
  const r = cv.getBoundingClientRect();
  // top-right of the canvas, just under the Gold / Kills HUD row; left of Mute / Minimize
  const scale = r.height / 540;
  let top = r.top + 50 * scale, right = window.innerWidth - r.right + 10 * scale;
  // keep clear of the Mute button (top-right) and the desktop Minimize button
  const mute = document.getElementById('music-toggle');
  if (mute) { const m = mute.getBoundingClientRect(); if (m.height && top < m.bottom + 6) top = m.bottom + 6; } // sit just below the Mute button
  btn.style.top = Math.round(top) + 'px';
  btn.style.right = Math.round(right) + 'px';
}
function updateButton() {
  if (!btn) return;
  const show = playing() && !S.open;
  if ((btn.style.display === 'block') !== show) { btn.style.display = show ? 'block' : 'none'; if (show) placeButton(); }
}

function toast(text, color) {
  if (!toastEl) return;
  toastEl.textContent = text; toastEl.style.color = color || '#fff'; toastEl.style.borderColor = color || '#f2b233';
  toastEl.style.display = 'block';
  clearTimeout(toastT); toastT = setTimeout(() => { toastEl.style.display = 'none'; }, 2200);
}

// icon drawing (small canvas sprites)
function iconCanvas(draw) {
  const c = document.createElement('canvas'); c.width = 68; c.height = 68;
  const x = c.getContext('2d'); x.scale(2, 2); x.translate(17, 17); x.lineJoin = 'round'; x.lineCap = 'round';
  draw(x); return c;
}
let playerImg = null;
function drawWeaponIcon(x, kind, tier) {
  const rc = TIERS[tier || 0].color;
  const P = PR();
  if (P && P.isCustom && P.isCustom(kind) && P.drawHeld) { x.save(); x.scale(1.15, 1.15); P.drawHeld(x, kind, 24); x.restore(); return; }
  const img = IMG(kind === 'blade' ? 'saw' : 'bomb');
  if (img) x.drawImage(img, -14, -14, 28, 28); else { x.fillStyle = '#ccc'; x.beginPath(); x.arc(0, 0, 12, 0, Math.PI * 2); x.fill(); }
  if (kind === 'blade' && tier > 0) { x.strokeStyle = rc; x.lineWidth = 2; x.beginPath(); x.arc(0, 0, 14, 0, Math.PI * 2); x.stroke(); }
}
const imgCache = {};
function IMG(key) {
  const src = { saw: 'assets/tiles/saw.png', bomb: 'assets/tiles/bomb.png' }[key];
  if (!src) return null;
  if (!imgCache[key]) { const i = new Image(); i.src = src; imgCache[key] = i; }
  return imgCache[key].complete && imgCache[key].naturalWidth ? imgCache[key] : null;
}
function drawGearIcon(x, kind, tier, locked) {
  const col = locked ? '#55506e' : TIERS[tier].color;
  x.lineWidth = 2; x.strokeStyle = '#1a1428';
  const fill = (c) => { x.fillStyle = locked ? '#3a3555' : c; };
  if (kind === 'helmet') { fill('#b8c2d6'); x.beginPath(); x.arc(0, 2, 12, Math.PI, 0); x.lineTo(14, 6); x.lineTo(-14, 6); x.closePath(); x.fill(); x.stroke(); fill(col); x.fillRect(-13, 3, 26, 4); }
  else if (kind === 'overalls') { fill('#3d7bd6'); x.fillRect(-10, -12, 20, 25); x.strokeRect(-10, -12, 20, 25); x.clearRect(-5, -13, 10, 7); fill(col); x.fillRect(-10, 0, 20, 4); x.fillStyle = '#ffe27a'; x.fillRect(-7, -6, 3, 3); x.fillRect(4, -6, 3, 3); }
  else if (kind === 'belt') { fill('#8a5a2b'); x.fillRect(-15, -5, 30, 10); x.strokeRect(-15, -5, 30, 10); fill(col); x.fillRect(-5, -7, 10, 14); x.strokeRect(-5, -7, 10, 14); }
  else if (kind === 'shoes') { fill('#c0392b'); for (const s of [-1, 1]) { x.beginPath(); x.moveTo(s * 8 - 4, -10); x.lineTo(s * 8 + 3, -10); x.lineTo(s * 8 + 3, 6); x.lineTo(s * 8 + (s > 0 ? 8 : -8), 6); x.lineTo(s * 8 + (s > 0 ? 8 : -8), 11); x.lineTo(s * 8 - 4, 11); x.closePath(); x.fill(); x.stroke(); } fill(col); x.fillRect(-13, 9, 11, 3); x.fillRect(2, 9, 11, 3); }
  else if (kind === 'shield') { fill('#9a6a3a'); x.beginPath(); x.moveTo(0, -14); x.lineTo(12, -9); x.lineTo(11, 4); x.quadraticCurveTo(8, 12, 0, 15); x.quadraticCurveTo(-8, 12, -11, 4); x.lineTo(-12, -9); x.closePath(); x.fill(); x.stroke(); x.strokeStyle = col; x.lineWidth = 2.5; x.stroke(); x.fillStyle = col; x.beginPath(); x.arc(0, 0, 3.5, 0, Math.PI * 2); x.fill(); }
  else if (kind === 'ring') { x.strokeStyle = locked ? '#55506e' : '#f2c14e'; x.lineWidth = 4; x.beginPath(); x.arc(0, 3, 9, 0, Math.PI * 2); x.stroke(); x.fillStyle = col; x.strokeStyle = '#1a1428'; x.lineWidth = 1.5; x.beginPath(); x.moveTo(0, -14); x.lineTo(6, -8); x.lineTo(0, -3); x.lineTo(-6, -8); x.closePath(); x.fill(); x.stroke(); }
  else if (kind === 'earrings') { x.strokeStyle = locked ? '#55506e' : '#f2c14e'; x.lineWidth = 2.5; for (const s of [-1, 1]) { x.beginPath(); x.arc(s * 7, -6, 3, 0, Math.PI * 2); x.stroke(); x.beginPath(); x.moveTo(s * 7, -3); x.lineTo(s * 7, 3); x.stroke(); x.fillStyle = col; x.beginPath(); x.moveTo(s * 7, 2); x.lineTo(s * 7 + 4, 8); x.lineTo(s * 7, 14); x.lineTo(s * 7 - 4, 8); x.closePath(); x.fill(); } }
  else if (kind === 'necklace') { x.strokeStyle = locked ? '#55506e' : '#f2c14e'; x.lineWidth = 2.5; x.beginPath(); x.arc(0, -4, 12, 0.15 * Math.PI, 0.85 * Math.PI); x.stroke(); x.fillStyle = col; x.strokeStyle = '#1a1428'; x.lineWidth = 1.5; x.beginPath(); x.moveTo(0, 3); x.lineTo(6, 9); x.lineTo(0, 15); x.lineTo(-6, 9); x.closePath(); x.fill(); x.stroke(); }
  else if (kind === 'health') { fill('#ff6b8a'); x.fillRect(-8, -6, 16, 19); x.strokeRect(-8, -6, 16, 19); fill('#ddd'); x.fillRect(-4, -13, 8, 7); x.fillStyle = '#fff'; x.fillRect(-2, -2, 4, 11); x.fillRect(-5.5, 1.5, 11, 4); }
  else if (kind === 'shieldcell') { fill('#35c4f0'); x.beginPath(); x.moveTo(-7, -13); x.lineTo(7, -13); x.lineTo(7, 9); x.lineTo(0, 14); x.lineTo(-7, 9); x.closePath(); x.fill(); x.stroke(); x.fillStyle = '#eaff6b'; x.beginPath(); x.moveTo(1, -9); x.lineTo(-4, 1); x.lineTo(0, 1); x.lineTo(-1, 9); x.lineTo(5, -2); x.lineTo(1, -2); x.closePath(); x.fill(); }
  else if (kind === 'elixir') { fill('#ff9f3d'); x.beginPath(); x.moveTo(-3, -13); x.lineTo(3, -13); x.lineTo(3, -5); x.lineTo(10, 9); x.quadraticCurveTo(11, 14, 6, 14); x.lineTo(-6, 14); x.quadraticCurveTo(-11, 14, -10, 9); x.lineTo(-3, -5); x.closePath(); x.fill(); x.stroke(); fill('#ddd'); x.fillRect(-4, -15, 8, 4); }
}
// [INV] paper-doll idle bounce: ~2.75 Hz hop with squash-and-stretch, weapons bob in hand, pulsing ground shadow.
let dollRAF = 0, dollFrames = 0, dollLastHop = 0;
const DOLL_HZ = 2.75;
function dollPose(t) {
  const ph = (t * DOLL_HZ) % 1;                 // 0..1 within one bounce
  const hop = Math.abs(Math.sin(Math.PI * ph));  // 0 on the ground, 1 at the top
  const land = Math.pow(1 - hop, 6);             // squash only near the ground contact

  return { hop, sy: 1 - 0.10 * land + 0.05 * hop, sx: 1 + 0.08 * land - 0.035 * hop, land };
}

// ---------------------------------------------------------------- character look / customize [INV]
const LOOK_KEY = 'swarm_depths_char_look';
const SKINS = [
  { id: 'mint', name: 'Mint Alien', base: null },
  { id: 'light', name: 'Light', base: [255, 219, 184] },
  { id: 'tan', name: 'Warm Tan', base: [226, 170, 120] },
  { id: 'brown', name: 'Medium Brown', base: [170, 116, 76] },
  { id: 'deep', name: 'Deep Brown', base: [110, 72, 48] },
  { id: 'lavender', name: 'Lavender', base: [196, 160, 240] },
];
const FACES = [
  { id: 'happy', name: 'Happy Smile' }, { id: 'determined', name: 'Determined' }, { id: 'shades', name: 'Cool Shades' },
  { id: 'wink', name: 'Wink' }, { id: 'fierce', name: 'Fierce' }, { id: 'starry', name: 'Starry' },
];
const HAIRS = [
  { id: 'bald', name: 'Bald' }, { id: 'spiky', name: 'Spiky' }, { id: 'curly', name: 'Curly' }, { id: 'long', name: 'Long' },
  { id: 'mohawk', name: 'Mohawk' }, { id: 'ponytail', name: 'Ponytail' }, { id: 'pigtails', name: 'Pigtails' }, { id: 'buzz', name: 'Buzz' },
];
const HAIR_COLORS = [
  { id: 'black', name: 'Black', c: '#23202b', d: '#121016' }, { id: 'brown', name: 'Brown', c: '#7a4a26', d: '#4e2d14' },
  { id: 'blonde', name: 'Blonde', c: '#f2d16b', d: '#c4a23c' }, { id: 'red', name: 'Red', c: '#d6502c', d: '#9a3318' },
  { id: 'cyan', name: 'Cyan', c: '#3fd8e6', d: '#1f9aa8' }, { id: 'pink', name: 'Pink', c: '#ff7ac3', d: '#c94a92' },
  { id: 'purple', name: 'Purple', c: '#9b5de5', d: '#6c3aa8' }, { id: 'silver', name: 'Silver', c: '#cfd6e0', d: '#9aa3b2' },
];
const LOOK_DEFAULT = { skin: 'mint', face: 'happy', hair: 'bald', hairColor: 'brown', hideHelmet: false };
let LOOK = loadLook();
function loadLook() {
  const l = Object.assign({}, LOOK_DEFAULT);
  try { const v = JSON.parse(localStorage.getItem(LOOK_KEY) || 'null'); if (v && typeof v === 'object') Object.assign(l, v); } catch (e) {}
  if (!SKINS.some(o => o.id === l.skin)) l.skin = 'mint';
  if (!FACES.some(o => o.id === l.face)) l.face = 'happy';
  if (!HAIRS.some(o => o.id === l.hair)) l.hair = 'bald';
  if (!HAIR_COLORS.some(o => o.id === l.hairColor)) l.hairColor = 'brown';
  l.hideHelmet = !!l.hideHelmet;
  return l;
}
function saveLook() { try { localStorage.setItem(LOOK_KEY, JSON.stringify(LOOK)); } catch (e) {} }
function setLook(key, val) {
  if (key === 'hideHelmet') LOOK.hideHelmet = !!val;
  else if (key === 'skin' && SKINS.some(o => o.id === val)) LOOK.skin = val;
  else if (key === 'face' && FACES.some(o => o.id === val)) LOOK.face = val;
  else if (key === 'hair' && HAIRS.some(o => o.id === val)) LOOK.hair = val;
  else if (key === 'hairColor' && HAIR_COLORS.some(o => o.id === val)) LOOK.hairColor = val;
  else return false;
  saveLook(); skinCache = {};
  if (S.open) { render(); drawCharacter(); }
  return true;
}
let skinCache = {};
function skinSprite() {
  if (!playerImg || !playerImg.complete || !playerImg.naturalWidth) return null;
  const sk = SKINS.find(o => o.id === LOOK.skin) || SKINS[0];
  if (!sk.base) return playerImg;
  if (skinCache[sk.id]) return skinCache[sk.id];
  const c = document.createElement('canvas'); c.width = playerImg.naturalWidth; c.height = playerImg.naturalHeight;
  const g = c.getContext('2d'); g.drawImage(playerImg, 0, 0);
  try {
    const im = g.getImageData(0, 0, c.width, c.height), d = im.data;
    for (let i = 0; i < d.length; i += 4) {
      const rr = d[i], gg = d[i + 1], bb = d[i + 2];
      if (d[i + 3] < 20) continue;
      if (gg > rr + 30 && gg > 120 && bb > rr + 20 && gg >= bb) {
        const lum = (0.3 * rr + 0.59 * gg + 0.11 * bb) / 196;
        d[i] = Math.min(255, sk.base[0] * lum); d[i + 1] = Math.min(255, sk.base[1] * lum); d[i + 2] = Math.min(255, sk.base[2] * lum);
      }
    }
    g.putImageData(im, 0, 0);
  } catch (e) { return playerImg; }
  skinCache[sk.id] = c;
  return c;
}
function drawFace(x, X, Y, k) {
  const eye = (ex, ey, r) => { x.beginPath(); x.arc(X(ex), Y(ey), r * k, 0, Math.PI * 2); x.fill(); };
  const ink = '#2b2438';
  if (LOOK.face === 'happy') return; // original sprite face
  x.save(); x.lineCap = 'round'; x.lineJoin = 'round';
  const sk = SKINS.find(o => o.id === LOOK.skin);
  const skinCol = sk && sk.base ? 'rgb(' + sk.base.map(v => Math.round(v * 0.98)).join(',') + ')' : '#5dd4aa';
  x.fillStyle = skinCol;
  x.beginPath(); x.ellipse(X(63), Y(81), 19 * k, 7.5 * k, 0, 0, Math.PI * 2); x.fill();
  x.beginPath(); x.ellipse(X(63), Y(89), 7 * k, 3.5 * k, 0, 0, Math.PI * 2); x.fill();
  x.fillStyle = ink; x.strokeStyle = ink; x.lineWidth = 1.8 * k;
  const smile = (w, d) => { x.beginPath(); x.moveTo(X(63 - w), Y(88)); x.quadraticCurveTo(X(63), Y(88 + d), X(63 + w), Y(88)); x.stroke(); };
  if (LOOK.face === 'determined') {
    eye(53, 81, 3.2); eye(73, 81, 3.2);
    x.lineWidth = 2.2 * k; x.beginPath(); x.moveTo(X(47), Y(73)); x.lineTo(X(58), Y(76)); x.moveTo(X(79), Y(73)); x.lineTo(X(68), Y(76)); x.stroke();
    x.beginPath(); x.moveTo(X(58), Y(89)); x.lineTo(X(68), Y(89)); x.stroke();
  } else if (LOOK.face === 'shades') {
    x.fillStyle = '#15121f';
    x.fillRect(X(45), Y(76), 15 * k, 9 * k); x.fillRect(X(66), Y(76), 15 * k, 9 * k);
    x.fillRect(X(59), Y(78), 8 * k, 2 * k); x.fillRect(X(40), Y(77), 6 * k, 2 * k); x.fillRect(X(80), Y(77), 6 * k, 2 * k);
    x.fillStyle = 'rgba(255,255,255,.55)'; x.fillRect(X(48), Y(78), 3 * k, 4 * k); x.fillRect(X(69), Y(78), 3 * k, 4 * k);
    x.strokeStyle = ink; smile(5, 4);
  } else if (LOOK.face === 'wink') {
    eye(53, 81, 3.4);
    x.lineWidth = 2.2 * k; x.beginPath(); x.moveTo(X(69), Y(81)); x.quadraticCurveTo(X(73), Y(78), X(78), Y(81)); x.stroke();
    smile(6, 5);
  } else if (LOOK.face === 'fierce') {
    eye(53, 81, 3); eye(73, 81, 3);
    x.lineWidth = 2.4 * k; x.beginPath(); x.moveTo(X(47), Y(74)); x.lineTo(X(58), Y(78)); x.moveTo(X(79), Y(74)); x.lineTo(X(68), Y(78)); x.stroke();
    x.beginPath(); x.moveTo(X(57), Y(90)); x.lineTo(X(69), Y(89)); x.stroke();
    x.fillStyle = '#fff'; x.beginPath(); x.moveTo(X(58), Y(90)); x.lineTo(X(60), Y(93)); x.lineTo(X(62), Y(90)); x.fill();
  } else if (LOOK.face === 'starry') {
    const star = (cx, cy, r) => { x.beginPath(); for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, q = i % 2 ? r * 0.45 : r; x.lineTo(X(cx) + Math.cos(a) * q * k, Y(cy) + Math.sin(a) * q * k); } x.closePath(); x.fill(); };
    x.fillStyle = '#ffd23f'; star(53, 80, 5.2); star(73, 80, 5.2);
    x.strokeStyle = ink; x.lineWidth = 1.8 * k; smile(6, 5);
  }
  x.restore();
}
function drawHair(x, X, Y, k, hc, front) {
  if (LOOK.hair === 'bald') return;
  const st = LOOK.hair;
  x.save(); x.lineJoin = 'round'; x.lineCap = 'round';
  x.fillStyle = hc.c; x.strokeStyle = hc.d; x.lineWidth = 1.6 * k;
  const P = (pts) => { x.beginPath(); pts.forEach(([a, b], i) => i ? x.lineTo(X(a), Y(b)) : x.moveTo(X(a), Y(b))); x.closePath(); x.fill(); x.stroke(); };
  const C = (cx, cy, r) => { x.beginPath(); x.arc(X(cx), Y(cy), r * k, 0, Math.PI * 2); x.fill(); x.stroke(); };
  if (!front) {
    if (st === 'long') { x.beginPath(); x.moveTo(X(36), Y(60)); x.quadraticCurveTo(X(30), Y(100), X(36), Y(112)); x.lineTo(X(90), Y(112)); x.quadraticCurveTo(X(96), Y(100), X(90), Y(60)); x.closePath(); x.fill(); x.stroke(); }
    if (st === 'ponytail') { x.beginPath(); x.moveTo(X(84), Y(50)); x.quadraticCurveTo(X(104), Y(58), X(100), Y(84)); x.quadraticCurveTo(X(98), Y(96), X(92), Y(92)); x.quadraticCurveTo(X(94), Y(72), X(80), Y(58)); x.closePath(); x.fill(); x.stroke(); }
    if (st === 'pigtails') { C(33, 62, 9); C(93, 62, 9); x.beginPath(); x.ellipse(X(31), Y(76), 6 * k, 10 * k, 0.2, 0, Math.PI * 2); x.fill(); x.stroke(); x.beginPath(); x.ellipse(X(95), Y(76), 6 * k, 10 * k, -0.2, 0, Math.PI * 2); x.fill(); x.stroke(); }
  } else {
    if (st === 'spiky') P([[37, 58], [40, 40], [47, 50], [52, 32], [59, 47], [66, 31], [72, 47], [80, 38], [82, 52], [89, 56], [84, 62], [42, 62]]);
    else if (st === 'curly') { for (const [cx, cy, r] of [[40, 56, 8], [48, 47, 9], [59, 43, 10], [70, 44, 9], [80, 49, 9], [87, 57, 8]]) C(cx, cy, r); }
    else if (st === 'long' || st === 'ponytail' || st === 'pigtails') {
      x.beginPath(); x.moveTo(X(37), Y(62)); x.quadraticCurveTo(X(40), Y(36), X(63), Y(36)); x.quadraticCurveTo(X(86), Y(36), X(89), Y(62)); x.lineTo(X(80), Y(58)); x.quadraticCurveTo(X(70), Y(66), X(60), Y(58)); x.quadraticCurveTo(X(50), Y(66), X(44), Y(58)); x.closePath(); x.fill(); x.stroke();
    } else if (st === 'mohawk') P([[55, 58], [54, 30], [60, 38], [63, 24], [67, 38], [72, 30], [71, 58]]);
    else if (st === 'buzz') { x.globalAlpha = 0.9; x.beginPath(); x.moveTo(X(39), Y(58)); x.quadraticCurveTo(X(42), Y(38), X(63), Y(37)); x.quadraticCurveTo(X(84), Y(38), X(87), Y(58)); x.quadraticCurveTo(X(63), Y(52), X(39), Y(58)); x.closePath(); x.fill(); x.stroke(); }
  }
  x.restore();
}
function drawCrownHelmet(x, X, Y, k, tier) {
  const rc = TIERS[tier].color;
  x.save(); x.lineJoin = 'round';
  x.fillStyle = '#aab4c8'; x.strokeStyle = '#3a3550'; x.lineWidth = 1.6 * k;
  x.beginPath(); x.moveTo(X(42), Y(50)); x.quadraticCurveTo(X(44), Y(28), X(63), Y(27)); x.quadraticCurveTo(X(82), Y(28), X(84), Y(50)); x.closePath(); x.fill(); x.stroke();
  x.fillStyle = rc; x.beginPath(); x.moveTo(X(40), Y(49)); x.lineTo(X(86), Y(49)); x.lineTo(X(85), Y(55)); x.quadraticCurveTo(X(63), Y(58), X(41), Y(55)); x.closePath(); x.fill(); x.stroke();
  x.fillStyle = 'rgba(255,255,255,.45)'; x.beginPath(); x.ellipse(X(54), Y(37), 4 * k, 6 * k, -0.4, 0, Math.PI * 2); x.fill();
  x.restore();
}
// [LOOK] World rendering of the saved Look (Inventory > Look tab): skin tone, face/eyes, hair style + colour.
// Before this, LOOK was only drawn on the Inventory paper doll, so the hub / dungeon player ignored it.
const lookWorldCache = {};
function lookIsDefault() { return LOOK.skin === 'mint' && LOOK.face === 'happy' && LOOK.hair === 'bald'; }
function lookSkinImage(key, im) {
  const sk = SKINS.find(o => o.id === LOOK.skin) || SKINS[0];
  if (!sk.base || !im) return im;
  const ck = LOOK.skin + '|' + key;
  if (lookWorldCache[ck]) return lookWorldCache[ck];
  const w = im.naturalWidth || im.width, h = im.naturalHeight || im.height;
  if (!w || !h) return im;
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d'); g.drawImage(im, 0, 0);
  try {
    const px = g.getImageData(0, 0, w, h), d = px.data;
    for (let i = 0; i < d.length; i += 4) {
      const rr = d[i], gg = d[i + 1], bb = d[i + 2];
      if (d[i + 3] < 20) continue;
      if (gg > rr + 30 && gg > 120 && bb > rr + 20 && gg >= bb) {
        const lum = (0.3 * rr + 0.59 * gg + 0.11 * bb) / 196;
        d[i] = Math.min(255, sk.base[0] * lum); d[i + 1] = Math.min(255, sk.base[1] * lum); d[i + 2] = Math.min(255, sk.base[2] * lum);
      }
    }
    g.putImageData(px, 0, 0);
  } catch (e) { return im; }
  lookWorldCache[ck] = c;
  return c;
}
// dx,dy = top-left of the drawn sprite box, size = box size (the 128px art maps onto it). part: 'back' (behind body) | 'front' (face + hair on top)
function drawLookWorld(c, part, dx, dy, size, flip, alpha) {
  if (lookIsDefault() && part === 'back' && LOOK.hair === 'bald') return;
  if (LOOK.face === 'happy' && LOOK.hair === 'bald' && LOOK.skin === 'mint') return;
  const k = size / 128;
  const X = (sx) => sx, Y = (sy) => sy;
  const hc = HAIR_COLORS.find(o => o.id === LOOK.hairColor) || HAIR_COLORS[1];
  c.save();
  if (alpha != null) c.globalAlpha *= alpha;
  c.translate(dx, dy); if (flip) { c.translate(size, 0); c.scale(-1, 1); } c.scale(k, k);
  if (part === 'back') drawHair(c, X, Y, 1, hc, false);
  else { drawFace(c, X, Y, 1); drawHair(c, X, Y, 1, hc, true); }
  c.restore();
}
function drawCharacter(t) {
  const c = document.getElementById('inv-char-canvas'); if (!c) return;
  const x = c.getContext('2d'); x.clearRect(0, 0, c.width, c.height);
  if (!playerImg) { playerImg = new Image(); playerImg.src = 'assets/player/character_green_idle.png'; playerImg.onload = () => { if (S.open) drawCharacter(); }; }
  const W = c.width, H = c.height;
  if (t == null) t = performance.now() / 1000;
  const pose = S.open ? dollPose(t) : { hop: 0, sy: 1, sx: 1, land: 1 };
  dollLastHop = pose.hop;
  const gx = W * 0.5, top = H * 0.12, s = W * 0.76 / 64; // sprite is 64px
  const feetY = top + 62 * s;
  // ground shadow (stays put, shrinks and fades as he hops up)
  x.save();
  x.fillStyle = 'rgba(0,0,0,' + (0.42 - 0.22 * pose.hop).toFixed(3) + ')';
  x.beginPath(); x.ellipse(gx, feetY + 3 * s, (24 - 7 * pose.hop) * s, (6 - 1.8 * pose.hop) * s, 0, 0, Math.PI * 2); x.fill();
  x.restore();
  // body transform: hop up + squash/stretch anchored at the feet
  const hopPx = 11 * s * pose.hop;
  x.save();
  x.translate(gx, feetY - hopPx);
  x.scale(pose.sx, pose.sy);
  x.translate(-gx, -feetY);
  const spr = skinSprite() || playerImg;
  const X = (sx) => W * 0.12 + sx * (W * 0.76 / 128), Y = (sy) => H * 0.12 + sy * (H * 0.76 / 128), kk = W * 0.76 / 128;
  const hc = HAIR_COLORS.find(o => o.id === LOOK.hairColor) || HAIR_COLORS[1];
  drawHair(x, X, Y, kk, hc, false); // [INV] back hair layer
  if (spr && (spr.naturalWidth || spr.width)) x.drawImage(spr, W * 0.12, H * 0.12, W * 0.76, H * 0.76);
  const p = player();
  if (p) {
    // gear tints drawn onto the character (helmet / overalls / belt / shoes), tier-coloured trim
    const g = (slot) => gearByUid(S.eq[slot]);
    let it;
    drawFace(x, X, Y, kk); // [INV] custom face
    drawHair(x, X, Y, kk, hc, true); // [INV] front hair on the crown (above the eyes)
    if ((it = g('helmet')) && !LOOK.hideHelmet) drawCrownHelmet(x, X, Y, kk, it.tier); // [INV] open-face helmet high on the crown
    if ((it = g('overalls'))) { x.fillStyle = 'rgba(61,123,214,.75)'; x.fillRect(gx - 14 * s, top + 36 * s, 28 * s, 16 * s); x.strokeStyle = TIERS[it.tier].color; x.lineWidth = 2; x.strokeRect(gx - 14 * s, top + 36 * s, 28 * s, 16 * s); }
    if ((it = g('belt'))) { x.fillStyle = '#8a5a2b'; x.fillRect(gx - 15 * s, top + 40 * s, 30 * s, 5 * s); x.fillStyle = TIERS[it.tier].color; x.fillRect(gx - 3 * s, top + 39 * s, 6 * s, 7 * s); }
    if ((it = g('shoes'))) { x.fillStyle = '#c0392b'; x.fillRect(gx - 15 * s, top + 56 * s, 12 * s, 6 * s); x.fillRect(gx + 3 * s, top + 56 * s, 12 * s, 6 * s); x.fillStyle = TIERS[it.tier].color; x.fillRect(gx - 15 * s, top + 60 * s, 12 * s, 2 * s); x.fillRect(gx + 3 * s, top + 60 * s, 12 * s, 2 * s); }
    // weapons bob a little extra in his hands (slightly behind the body's rhythm, like they're being gripped loosely)
    const wb = Math.sin(2 * Math.PI * (t * DOLL_HZ - 0.12)) * 2.2 * s;
    const hand = (kind, hx, hy, flip) => {
      x.save(); x.translate(hx, hy + wb); if (flip) x.scale(-1, 1); x.scale(s * 1.1, s * 1.1);
      const img = IMG(kind === 'blade' ? 'saw' : kind === 'bomb' ? 'bomb' : null);
      const P = PR();
      if (P && P.isCustom && P.isCustom(kind)) { P.drawHeld(x, kind, 24); }
      else if (img) x.drawImage(img, -12, -12, 24, 24);
      x.restore();
    };
    if (p.weapon) hand(p.weapon, gx + 19 * s, top + 40 * s, false);
    const L = S.eq.left;
    if (L) {
      if (L.type === 'weapon') hand(L.kind, gx - 19 * s, top + 40 * s, true);
      else { const sg = gearByUid(L); if (sg) { x.save(); x.translate(gx - 19 * s, top + 41 * s + wb); x.scale(s * 1.0, s * 1.0); drawGearIcon(x, 'shield', sg.tier); x.restore(); } }
    }
    const ring = g('ring'); if (ring) { x.save(); x.translate(gx + 19 * s, top + 47 * s + wb * 0.5); x.scale(s * 0.45, s * 0.45); drawGearIcon(x, 'ring', ring.tier); x.restore(); }
  }
  x.restore();
  dollFrames++;
}
function dollLoop() {
  dollRAF = 0;
  if (!S.open) return;
  drawCharacter(performance.now() / 1000);
  dollRAF = requestAnimationFrame(dollLoop);
}
function startDollAnim() { if (!dollRAF && S.open) dollRAF = requestAnimationFrame(dollLoop); }
function stopDollAnim() { if (dollRAF) cancelAnimationFrame(dollRAF); dollRAF = 0; }

// ---------------------------------------------------------------- render panel [INV]
let focusables = [];
function esc(s) { return String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }
function render() {
  if (!built || !S.open) return;
  syncStats();
  const p = player(), R = run(), s = SD();
  const lv = R ? R.level : 1;
  const dmgB = Math.round((Math.pow(1.08, lv - 1) - 1) * 100), rateB = Math.round((Math.min(1.3, Math.pow(1.03, lv - 1)) - 1) * 100), mvB = rateB;
  const gb = bonuses();
  const gold = goldValue();
  const chips = [
    '<span class="inv-chip"><b>LV</b> ' + lv + '</span>',
    '<span class="inv-chip"><b>XP</b> ' + (R ? Math.floor(R.xp) + ' / ' + R.xpNext : '-') + '</span>',
    '<span class="inv-chip"><b>HP</b> ' + (p ? Math.round(p.hp) + ' / ' + Math.round(p.maxHp) : '-') + '</span>',
    '<span class="inv-chip"><b>Shield</b> ' + (R ? Math.round(R.shield) + ' / ' + Math.round(R.shieldMax) : '-') + '</span>',
    '<span class="inv-chip"><b>Gold</b> ' + gold + '</span>',
    '<span class="inv-chip"><b>Floor</b> ' + (s ? s.floor : 1) + ' / ' + ((window.STAGES && STAGES.count) || 150) + '</span>',
    '<span class="inv-chip">LV bonus: +' + dmgB + '% DMG \u00b7 +' + rateB + '% ATK SPD \u00b7 +' + mvB + '% MOVE</span>',
    '<span class="inv-chip">Gear: +' + gb.hp + ' HP \u00b7 +' + gb.shield + ' SH \u00b7 ' + gb.def + '% DEF \u00b7 +' + gb.dmg + '% DMG \u00b7 +' + gb.move + '% MOVE</span>',
  ];
  root.querySelector('#inv-stats').innerHTML = chips.join('');
  renderDoll();
  renderTabs();
  renderList();
}
let goldValue = () => { const s = SD(); return s && s.gold != null ? s.gold : 0; };
function renderDoll() {
  const doll = root.querySelector('#inv-doll');
  const p = player();
  let html = '';
  const slotHtml = (d) => {
    let name = '', tier = -1, icon = null, empty = true;
    if (d.slot === 'right') { if (p && p.weapon) { const t = tierOf(p.weapon); name = WNAME[p.weapon]; tier = t; empty = false; icon = (x) => drawWeaponIcon(x, p.weapon, t); } }
    else if (d.slot === 'left') {
      const L = S.eq.left;
      if (L && L.type === 'weapon') { const t = tierOf(L.kind); name = WNAME[L.kind]; tier = t; empty = false; icon = (x) => drawWeaponIcon(x, L.kind, t); }
      else if (L) { const g = gearByUid(L); if (g) { name = GEAR.shield.names[g.tier]; tier = g.tier; empty = false; icon = (x) => drawGearIcon(x, 'shield', g.tier); } }
    } else { const g = gearByUid(S.eq[d.slot]); if (g) { name = GEAR[g.kind].names[g.tier]; tier = g.tier; empty = false; icon = (x) => drawGearIcon(x, g.kind, g.tier); } }
    const cls = 'inv-slot' + (d.slot === 'belt' ? ' belt' : '') + (empty ? ' empty' : '') + (S.dollSel === d.slot ? ' sel' : '');
    const style = tier >= 0 ? 'border-color:' + TIERS[tier].color + ';' : '';
    return { html: '<div class="' + cls + '" style="' + style + '" data-slot="' + d.slot + '" title="' + (empty ? d.label + ' (empty)' : 'Tap to unequip') + '"><canvas width="56" height="56" data-ico="' + d.slot + '"></canvas><div><div class="lbl">' + d.label + '</div><div class="nm"' + (tier >= 0 ? ' style="color:' + TIERS[tier].color + '"' : '') + '>' + (empty ? '\u2014 empty \u2014' : esc(name) + '<br><span style="font-size:9px">' + TIERS[tier].name + '</span>') + '</div></div></div>', icon };
  };
  const icons = {};
  const L = DOLL_SLOTS.filter(d => d.col === 'l'), Rr = DOLL_SLOTS.filter(d => d.col === 'r'), B = DOLL_SLOTS.find(d => d.col === 'b');
  for (let i = 0; i < 4; i++) { const a = slotHtml(L[i]); html += a.html.replace('class="inv-slot', 'style="grid-column:1;grid-row:' + (i + 1) + '" class="inv-slot'); icons[L[i].slot] = a.icon; }
  html += '<div class="inv-char"><canvas id="inv-char-canvas" width="200" height="200"></canvas>' + (S.elixirT > 0 ? '<div class="pw">Power Elixir ' + Math.ceil(S.elixirT) + 's</div>' : '') + '</div>';
  for (let i = 0; i < 4; i++) { const a = slotHtml(Rr[i]); html += a.html.replace('class="inv-slot', 'style="grid-column:3;grid-row:' + (i + 1) + '" class="inv-slot'); icons[Rr[i].slot] = a.icon; }
  const b = slotHtml(B); html += b.html; icons.belt = b.icon;
  doll.innerHTML = html;
  doll.querySelectorAll('canvas[data-ico]').forEach(cv => { const f = icons[cv.dataset.ico]; const x = cv.getContext('2d'); x.scale(cv.width / 34, cv.height / 34); x.translate(17, 17); x.lineJoin = 'round'; if (f) f(x); });
  doll.querySelectorAll('.inv-slot').forEach(el => el.addEventListener('click', e => { e.stopPropagation(); const slot = el.dataset.slot; S.dollSel = slot; onSlotTap(slot); }));
  drawCharacter();
}
function onSlotTap(slot) {
  if (slot === 'right') { S.tab = 'weapons'; S.sel = 0; render(); return; }
  const filled = slot === 'left' ? !!S.eq.left : !!S.eq[slot];
  if (filled) { unequip(slot); toast('Unequipped ' + DOLL_SLOTS.find(d => d.slot === slot).label, '#ffe27a'); return; }
  S.tab = (slot === 'left') ? 'weapons' : ACC_KINDS.includes(slot) ? 'accessories' : 'armor';
  S.sel = 0; render();
}
const TABS = [['weapons', 'Weapons'], ['armor', 'Armor'], ['accessories', 'Accessories'], ['backpack', 'Backpack'], ['look', 'Look']]; // [INV] Look = customize
function renderTabs() {
  const t = root.querySelector('#inv-tabs');
  const bagN = S.bag.health + S.bag.shield + S.bag.elixir;
  t.innerHTML = TABS.map(([k, n]) => '<button class="inv-tab' + (S.tab === k ? ' on' : '') + '" data-tab="' + k + '">' + n + (k === 'backpack' && bagN ? ' (' + bagN + ')' : '') + '</button>').join('');
  t.querySelectorAll('.inv-tab').forEach(b => b.addEventListener('click', e => { e.stopPropagation(); S.tab = b.dataset.tab; S.sel = 0; render(); }));
}
function weaponStats(kind) {
  const t = tierOf(kind), lv = run() ? run().level : 1;
  const dm = ((window.Progress && Progress.levelDmgMult) ? Progress.levelDmgMult() : Math.pow(1.08, lv - 1)) * dmgMult(); // [SCALE] tiered level curve
  const rm = Math.min(1.3, Math.pow(1.03, lv - 1)) * rateMult();
  const dmg = Math.round(WBASE_DMG[kind] * RDMG[t] * dm * 10) / 10;
  const cd = Math.round(WBASE_CD[kind] * RRATE[t] / rm * 100) / 100;
  return 'DMG ' + dmg + ' \u00b7 CD ' + cd.toFixed(2) + 's';
}

function lookHtml() {
  const sec = (title, body) => '<div class="inv-look-sec"><div class="inv-look-title">' + title + '</div><div class="inv-look-row">' + body + '</div></div>';
  const skinSw = SKINS.map(o => '<button class="inv-swatch' + (LOOK.skin === o.id ? ' on' : '') + '" data-look="skin" data-val="' + o.id + '" title="' + o.name + '" style="background:' + (o.base ? 'rgb(' + o.base.join(',') + ')' : '#5dd4aa') + '"><span>' + o.name + '</span></button>').join('');
  const faces = FACES.map(o => '<button class="inv-opt' + (LOOK.face === o.id ? ' on' : '') + '" data-look="face" data-val="' + o.id + '">' + o.name + '</button>').join('');
  const hairs = HAIRS.map(o => '<button class="inv-opt' + (LOOK.hair === o.id ? ' on' : '') + '" data-look="hair" data-val="' + o.id + '">' + o.name + '</button>').join('');
  const hcol = HAIR_COLORS.map(o => '<button class="inv-swatch' + (LOOK.hairColor === o.id ? ' on' : '') + '" data-look="hairColor" data-val="' + o.id + '" title="' + o.name + '" style="background:' + o.c + '"><span>' + o.name + '</span></button>').join('');
  const helm = '<button class="inv-opt' + (LOOK.hideHelmet ? ' on' : '') + '" data-look="hideHelmet" data-val="' + (LOOK.hideHelmet ? '0' : '1') + '">' + (LOOK.hideHelmet ? 'Helmet hidden (stats still active)' : 'Helmet shown') + '</button><span class="inv-sub">Hiding the helmet keeps its stats and lets your hair show.</span>';
  return sec('Skin Tone', skinSw) + sec('Face / Eyes', faces) + sec('Hair Style', hairs) + sec('Hair Color', hcol) + sec('Helmet Visual', helm);
}
function renderList() {
  const list = root.querySelector('#inv-list');
  const p = player();
  focusables = [];
  let html = '';
  if (S.tab === 'look') { html = lookHtml(); }
  else if (S.tab === 'weapons') {
    for (const k of WEAPON_IDS) {
      const has = owned().includes(k);
      if (!has) { html += '<div class="inv-item locked" data-locked="' + k + '"><div class="inv-ico"><canvas width="68" height="68"></canvas></div><div class="inv-main"><div class="inv-name">???</div><div class="inv-sub">Find in chests</div></div></div>'; continue; }
      const t = tierOf(k);
      const inR = p && p.weapon === k, inL = S.eq.left && S.eq.left.type === 'weapon' && S.eq.left.kind === k;
      const idx = focusables.length; focusables.push({ type: 'weapon', kind: k });
      html += '<div class="inv-item" data-f="' + idx + '" data-weapon="' + k + '" style="border-color:' + TIERS[t].color + '"><div class="inv-ico"><canvas width="68" height="68" data-w="' + k + '" data-t="' + t + '"></canvas></div>' +
        '<div class="inv-main"><div class="inv-name">' + esc(WNAME[k]) + '<span class="inv-tier" style="background:' + TIERS[t].color + '">' + TIERS[t].name + '</span>' + (inR ? '<span class="inv-badge">Equipped</span>' : '') + (inL ? '<span class="inv-badge l">Left Hand</span>' : '') + '</div>' +
        '<div class="inv-sub">' + weaponStats(k) + ' \u00b7 ' + WDESC[k] + '</div></div>' +
        '<div class="inv-actions"><button data-eq="' + k + '" data-hand="right">Equip R</button><button class="alt" data-eq="' + k + '" data-hand="left">Equip L</button></div></div>';
    }
    // shields can go in the left hand too
    const shields = S.gear.filter(g => g.kind === 'shield');
    if (shields.length) {
      html += '<div class="inv-sub" style="padding:2px 4px;font-weight:bold;color:#ffe27a">Shields (Left Hand)</div>';
      for (const g of shields) html += gearRow(g);
    }
  } else if (S.tab === 'armor' || S.tab === 'accessories') {
    const kinds = S.tab === 'armor' ? ARMOR_KINDS : ACC_KINDS;
    const items = S.gear.filter(g => kinds.includes(g.kind));
    if (!items.length) html += '<div class="inv-sub" style="padding:10px;text-align:center">No ' + (S.tab === 'armor' ? 'armor' : 'accessories') + ' yet. Open chests to find ' + kinds.map(k => GEAR[k].label + (k === 'shield' ? 's' : k === 'earrings' ? '' : 's')).join(', ') + '!</div>';
    for (const kind of kinds) for (const g of items.filter(x => x.kind === kind).sort((a, b) => b.tier - a.tier)) html += gearRow(g);
  } else {
    for (const k of ['health', 'shield', 'elixir']) {
      const c = CONSUMABLES[k], n = S.bag[k] || 0, cu = canUse(k);
      const idx = focusables.length; focusables.push({ type: 'use', item: k });
      const eff = bonuses().potion;
      const desc = k === 'elixir' ? c.desc : '+' + Math.round(20 * (1 + eff / 100)) + (k === 'health' ? ' HP' : ' Shield') + ' when used' + (eff ? ' (Belt +' + eff + '%)' : '');
      html += '<div class="inv-item' + (n ? '' : ' locked') + '" data-f="' + idx + '" data-item="' + k + '"><div class="inv-ico"><canvas width="68" height="68" data-c="' + k + '"></canvas></div>' +
        '<div class="inv-main"><div class="inv-name">' + c.name + ' <span class="inv-count">x' + n + '</span></div><div class="inv-sub">' + desc + (n && !cu.ok ? ' \u00b7 <b style="color:#ffd27a">' + cu.hint + '</b>' : '') + '</div></div>' +
        '<div class="inv-actions"><button class="inv-use" data-use="' + k + '"' + (cu.ok ? '' : ' disabled') + '>Use</button></div></div>';
    }
  }
  list.innerHTML = html;
  list.querySelectorAll('canvas[data-w]').forEach(cv => { const x = cv.getContext('2d'); x.scale(2, 2); x.translate(17, 17); drawWeaponIcon(x, cv.dataset.w, +cv.dataset.t); });
  list.querySelectorAll('canvas[data-g]').forEach(cv => { const x = cv.getContext('2d'); x.scale(2, 2); x.translate(17, 17); drawGearIcon(x, cv.dataset.g, +cv.dataset.t); });
  list.querySelectorAll('canvas[data-c]').forEach(cv => { const x = cv.getContext('2d'); x.scale(2, 2); x.translate(17, 17); drawGearIcon(x, cv.dataset.c === 'shield' ? 'shieldcell' : cv.dataset.c, 0); });
  list.querySelectorAll('.inv-item[data-f]').forEach(el => el.addEventListener('click', e => {
    e.stopPropagation(); S.sel = +el.dataset.f;
    if (e.target.closest('button')) return;
    activate(focusables[S.sel]);
  }));
  list.querySelectorAll('button[data-eq]').forEach(b => b.addEventListener('click', e => { e.stopPropagation(); equipWeapon(b.dataset.eq, b.dataset.hand); toast((b.dataset.hand === 'left' ? 'Left Hand: ' : 'Equipped ') + WNAME[b.dataset.eq], TIERS[tierOf(b.dataset.eq)].color); }));
  list.querySelectorAll('button[data-gear]').forEach(b => b.addEventListener('click', e => {
    e.stopPropagation(); const uid = +b.dataset.gear;
    if (b.dataset.act === 'unequip') { const g = gearByUid(uid); unequip(gearSlotOf(g)); }
    else if (b.dataset.act === 'left') { const g = gearByUid(uid); S.eq.left = { type: 'weapon', kind: g.kind }; }
    else equipGear(uid);
  }));
  list.querySelectorAll('button[data-use]').forEach(b => b.addEventListener('click', e => { e.stopPropagation(); use(b.dataset.use); }));
  list.querySelectorAll('[data-look]').forEach(b => b.addEventListener('click', e => { e.stopPropagation(); const key = b.dataset.look; setLook(key, key === 'hideHelmet' ? b.dataset.val === '1' : b.dataset.val); sfx('equip'); }));
  list.querySelectorAll('button[data-wl]').forEach(b => b.addEventListener('click', e => { e.stopPropagation(); }));
  if (S.sel >= focusables.length) S.sel = Math.max(0, focusables.length - 1);
  const selEl = list.querySelector('.inv-item[data-f="' + S.sel + '"]');
  if (selEl) { selEl.classList.add('sel'); }
}
function gearRow(g) {
  const eq = isEquippedGear(g.uid);
  const idx = focusables.length; focusables.push({ type: 'gear', uid: g.uid });
  return '<div class="inv-item" data-f="' + idx + '" data-gear-uid="' + g.uid + '" style="border-color:' + TIERS[g.tier].color + '"><div class="inv-ico"><canvas width="68" height="68" data-g="' + g.kind + '" data-t="' + g.tier + '"></canvas></div>' +
    '<div class="inv-main"><div class="inv-name">' + esc(GEAR[g.kind].names[g.tier]) + '<span class="inv-tier" style="background:' + TIERS[g.tier].color + '">' + TIERS[g.tier].name + '</span>' + (eq ? '<span class="inv-badge">Equipped</span>' : '') + '</div>' +
    '<div class="inv-sub">' + esc(GEAR[g.kind].label) + ' \u00b7 ' + gearStatsText(g) + '</div></div>' +
    '<div class="inv-actions"><button data-gear="' + g.uid + '" data-act="' + (eq ? 'unequip' : 'equip') + '">' + (eq ? 'Unequip' : 'Equip') + '</button></div></div>';
}
function activate(f) {
  if (!f) return;
  if (f.type === 'weapon') { equipWeapon(f.kind, 'right'); toast('Equipped ' + WNAME[f.kind], TIERS[tierOf(f.kind)].color); }
  else if (f.type === 'gear') { if (isEquippedGear(f.uid)) { const g = gearByUid(f.uid); unequip(gearSlotOf(g)); } else equipGear(f.uid); }
  else if (f.type === 'use') use(f.item);
}

// ---------------------------------------------------------------- open / close [INV]
function open() {
  build();
  if (!playing() || S.open) return false;
  S.open = true; S.sel = 0;
  root.classList.add('on');
  placeButton(); updateButton();
  render(); sfx('open');
  startDollAnim(); // [INV] paper-doll idle bounce
  return true;
}
function close() {
  if (!S.open) { if (root) root.classList.remove('on'); return false; }
  S.open = false;
  stopDollAnim(); // [INV] stop the paper-doll bounce
  if (root) root.classList.remove('on');
  // drop any keys held while browsing so the player doesn't jump/attack on resume
  try { for (const k of [' ', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'j', 'x', 'f', 'Enter']) SD().release(k); } catch (e) {}
  updateButton();
  return true;
}
function toggle() { return S.open ? close() : open(); }

window.addEventListener('keydown', e => {
  const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
  if (k === 'i' || k === 'b') {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (S.open || playing()) { e.preventDefault(); e.stopImmediatePropagation(); if (!e.repeat) toggle(); }
    return;
  }
  if (!S.open) return;
  if (k === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); close(); return; }
  const tabs = TABS.map(t => t[0]);
  if (k === 'ArrowDown' || k === 'ArrowUp') { e.preventDefault(); S.sel = Math.max(0, Math.min(focusables.length - 1, S.sel + (k === 'ArrowDown' ? 1 : -1))); render(); }
  else if (k === 'ArrowRight' || k === 'ArrowLeft') { e.preventDefault(); const i = tabs.indexOf(S.tab); S.tab = tabs[(i + (k === 'ArrowRight' ? 1 : tabs.length - 1)) % tabs.length]; S.sel = 0; render(); }
  else if (k === 'Enter' || k === ' ') { e.preventDefault(); activate(focusables[S.sel]); }
  else if (k === 'l' && S.tab === 'weapons') { const f = focusables[S.sel]; if (f && f.type === 'weapon') equipWeapon(f.kind, 'left'); }
  if (['i', 'b', 'm'].includes(k)) return;
  e.stopImmediatePropagation(); // keep gameplay keys from reaching the game while browsing
}, true);


if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', build); else build();
// refresh panel periodically while open (stats / elixir timer)
setInterval(() => { if (S.open) { if (!playing()) close(); else render(); } else updateButton(); }, 250);

// ---------------------------------------------------------------- [GEARVIS] equipped gear drawn on the player sprite (dungeon + Village Hub)
// Coordinates are in the 128x128 sprite box of the Kenney character (glass dome top ~31, face/eyes ~80, collar ~94,
// torso ~100-112, feet ~112-127). Tier colours accent every piece so rarity is readable at game zoom.
const TIER_FILL = ['#cfd8e6', '#3f8cff', '#b061ff', '#ffb52e'];
const TIER_DARK = ['#7d8799', '#1f4fa8', '#6a2bb0', '#b86e00'];
const TIER_LITE = ['#ffffff', '#a9ccff', '#e2c4ff', '#ffe7a3'];
const OUTLINE = '#2a2238';
function gvStyle(c, tier, fill) {
  const t = Math.max(0, Math.min(3, tier | 0));
  c.fillStyle = fill || TIER_FILL[t]; c.strokeStyle = OUTLINE; c.lineWidth = 2.6; c.lineJoin = 'round'; c.lineCap = 'round';
}
function gvRR(c, x, y, w, h, r) { c.beginPath(); if (c.roundRect) c.roundRect(x, y, w, h, r); else c.rect(x, y, w, h); }
function gvCape(c, tier) { // overalls' back layer: short tier-coloured cape behind the body
  const t = tier | 0;
  gvStyle(c, t, TIER_DARK[t]);
  c.beginPath(); c.moveTo(46, 93); c.quadraticCurveTo(30, 104, 28, 122); c.quadraticCurveTo(40, 118, 46, 122);
  c.quadraticCurveTo(56, 116, 62, 122); c.lineTo(62, 96); c.closePath(); c.fill(); c.stroke();
}
function gvOveralls(c, tier) {
  const t = tier | 0;
  gvStyle(c, t);
  gvRR(c, 41, 99, 46, 15, 4); c.fill(); c.stroke();
  // shoulder straps
  c.lineWidth = 4.5; c.strokeStyle = TIER_FILL[t];
  c.beginPath(); c.moveTo(47, 100); c.lineTo(50, 93); c.moveTo(81, 100); c.lineTo(78, 93); c.stroke();
  c.strokeStyle = OUTLINE; c.lineWidth = 1.4;
  // chest pocket + buttons in tier accent
  c.fillStyle = TIER_DARK[t]; gvRR(c, 58, 103, 12, 8, 2); c.fill();
  c.fillStyle = TIER_LITE[t]; c.beginPath(); c.arc(48, 103, 2.2, 0, Math.PI * 2); c.arc(80, 103, 2.2, 0, Math.PI * 2); c.fill();
  c.fillStyle = 'rgba(255,255,255,.35)'; c.fillRect(44, 106, 3, 6);
}
function gvBelt(c, tier) {
  const t = tier | 0;
  gvStyle(c, t, '#7a4a22');
  gvRR(c, 38, 108, 52, 6.5, 2); c.fill(); c.stroke();
  gvStyle(c, t); gvRR(c, 58.5, 106.5, 11, 9.5, 2); c.fill(); c.stroke();
  c.fillStyle = TIER_DARK[t]; c.fillRect(62, 109.5, 4, 3.5);
  if (t >= 2) { c.fillStyle = TIER_LITE[t]; for (const x of [44, 51, 77, 84]) { c.beginPath(); c.arc(x, 111.2, 1.6, 0, Math.PI * 2); c.fill(); } }
}
function gvShoes(c, tier) {
  const t = tier | 0;
  for (const [x, w] of [[33, 24], [69, 25]]) {
    gvStyle(c, t);
    c.beginPath(); c.moveTo(x, 113); c.lineTo(x + w, 113); c.lineTo(x + w + 1, 122);
    c.quadraticCurveTo(x + w + 1, 126.5, x + w - 4, 126.5); c.lineTo(x + 2, 126.5); c.quadraticCurveTo(x - 1, 126.5, x - 1, 122); c.closePath();
    c.fill(); c.stroke();
    c.fillStyle = '#3a2a22'; gvRR(c, x - 1.5, 123.5, w + 3, 3.5, 1.5); c.fill();
    c.fillStyle = TIER_LITE[t]; c.fillRect(x + 3, 115, w - 7, 2.2); // cuff trim
  }
}
function gvHelmet(c, tier) {
  const t = tier | 0;
  gvStyle(c, t);
  // dome cap sitting on top of the glass helmet
  c.beginPath(); c.moveTo(33, 52); c.bezierCurveTo(33, 22, 95, 22, 95, 52); c.closePath(); c.fill(); c.stroke();
  // brim
  gvRR(c, 27, 48, 74, 8, 4); c.fill(); c.stroke();
  c.fillStyle = TIER_DARK[t]; gvRR(c, 29, 52.5, 70, 3, 1.5); c.fill();
  // crest ridge + shine
  c.fillStyle = TIER_LITE[t]; c.beginPath(); c.ellipse(50, 36, 4.5, 7, -0.45, 0, Math.PI * 2); c.fill();
  if (t === 3) { // crown points for Legendary
    gvStyle(c, t);
    c.beginPath(); c.moveTo(40, 30); c.lineTo(43, 17); c.lineTo(52, 26); c.lineTo(64, 12); c.lineTo(76, 26); c.lineTo(85, 17); c.lineTo(88, 30); c.closePath(); c.fill(); c.stroke();
    c.fillStyle = '#ff4d6d'; c.beginPath(); c.arc(64, 23, 2.6, 0, Math.PI * 2); c.fill();
  } else if (t >= 1) { // small plume
    c.fillStyle = t === 1 ? '#ff5a6e' : '#ffe066'; c.strokeStyle = OUTLINE; c.lineWidth = 2;
    c.beginPath(); c.moveTo(64, 25); c.quadraticCurveTo(78, 8, 90, 16); c.quadraticCurveTo(78, 18, 70, 27); c.closePath(); c.fill(); c.stroke();
  } else {
    c.fillStyle = TIER_DARK[0]; c.beginPath(); c.arc(64, 26, 3, 0, Math.PI * 2); c.fill();
  }
}
function gvEarrings(c, tier) {
  const t = tier | 0;
  for (const x of [27, 101]) {
    c.strokeStyle = OUTLINE; c.lineWidth = 4; c.beginPath(); c.arc(x, 85, 4.2, 0, Math.PI * 2); c.stroke();
    c.strokeStyle = TIER_FILL[t]; c.lineWidth = 2.2; c.beginPath(); c.arc(x, 85, 4.2, 0, Math.PI * 2); c.stroke();
    c.fillStyle = TIER_LITE[t]; c.beginPath(); c.arc(x - 1, 83.5, 1.3, 0, Math.PI * 2); c.fill();
  }
}
function gvNecklace(c, tier) {
  const t = tier | 0;
  c.strokeStyle = OUTLINE; c.lineWidth = 4.2; c.beginPath(); c.moveTo(45, 95); c.quadraticCurveTo(64, 108, 83, 95); c.stroke();
  c.strokeStyle = t === 0 ? '#d9b36a' : TIER_LITE[t]; c.lineWidth = 2.2; c.beginPath(); c.moveTo(45, 95); c.quadraticCurveTo(64, 108, 83, 95); c.stroke();
  gvStyle(c, t);
  c.beginPath(); c.moveTo(64, 100); c.lineTo(70, 107); c.lineTo(64, 114); c.lineTo(58, 107); c.closePath(); c.fill(); c.stroke();
  c.fillStyle = TIER_LITE[t]; c.beginPath(); c.arc(62.5, 105.5, 1.5, 0, Math.PI * 2); c.fill();
}
function gvShield(c, tier) {
  const t = tier | 0;
  c.save(); c.translate(24, 103);
  gvStyle(c, t, t === 0 ? '#b9824a' : TIER_FILL[t]);
  c.beginPath(); c.moveTo(-13, -15); c.lineTo(13, -15); c.lineTo(13, 2); c.quadraticCurveTo(12, 14, 0, 19); c.quadraticCurveTo(-12, 14, -13, 2); c.closePath(); c.fill(); c.stroke();
  c.strokeStyle = TIER_DARK[t]; c.lineWidth = 2; c.beginPath(); c.moveTo(0, -12); c.lineTo(0, 14); c.moveTo(-10, -3); c.lineTo(10, -3); c.stroke();
  c.fillStyle = TIER_LITE[t]; c.beginPath(); c.arc(0, -3, 3.2, 0, Math.PI * 2); c.fill(); c.strokeStyle = OUTLINE; c.lineWidth = 1.4; c.stroke();
  c.restore();
}
function gvRing(c, tier) {
  const t = tier | 0;
  c.save(); c.translate(101, 103);
  c.strokeStyle = OUTLINE; c.lineWidth = 6; c.beginPath(); c.arc(0, 1, 5, 0, Math.PI * 2); c.stroke();
  c.strokeStyle = t === 0 ? '#d08a45' : '#f2c14e'; c.lineWidth = 3.4; c.beginPath(); c.arc(0, 1, 5, 0, Math.PI * 2); c.stroke();
  gvStyle(c, t); c.beginPath(); c.moveTo(0, -10); c.lineTo(4.5, -5.5); c.lineTo(0, -1.5); c.lineTo(-4.5, -5.5); c.closePath(); c.fill(); c.stroke();
  c.restore();
}
function gvLeftWeapon(c, kind) {
  c.save(); c.translate(22, 98); c.scale(-1, 1); c.rotate(0.15);
  const P = PR();
  if (P && P.isCustom && P.isCustom(kind)) P.drawHeld(c, kind, 26);
  else { const img = IMG(kind === 'blade' ? 'saw' : kind === 'bomb' ? 'bomb' : null); if (img) c.drawImage(img, -13, -13, 26, 26); }
  c.restore();
}
function gvHeldWeapon(c, kind) {
  // same anchor as the in-run held weapon: hand at sprite ~(98, 86) when facing right
  c.save(); c.translate(98, 86); c.rotate(kind === 'blade' ? -0.35 : 0.15);
  const P = PR();
  if (P && P.isCustom && P.isCustom(kind)) P.drawHeld(c, kind, 42);
  else { const img = IMG(kind === 'blade' ? 'saw' : kind === 'bomb' ? 'bomb' : null); if (img) c.drawImage(img, -21, -21, 42, 42); else if (kind === 'blade' || kind === 'bomb') { c.fillStyle = kind === 'blade' ? '#d8dde8' : '#333'; c.beginPath(); c.arc(0, 0, 14, 0, Math.PI * 2); c.fill(); } }
  c.restore();
}
// drawGearOnSprite(ctx, dx, dy, size, flip, opts)
//   dx,dy,size: the sprite box exactly as the character sprite was drawn; flip: facing left.
//   opts.weapon: also draw this weapon in hand (Hub); opts.gear = false: skip gear.
function drawGearOnSprite(c, dx, dy, size, flip, opts) {
  opts = opts || {};
  let v; try { v = currentLoadoutView(); } catch (e) { return; }
  const g = opts.gear === false ? {} : v.gear;
  c.save();
  c.translate(dx, dy);
  if (flip) { c.translate(size, 0); c.scale(-1, 1); }
  c.scale(size / 128, size / 128);
  if (g.overalls) gvCape(c, g.overalls.tier);
  if (v.left && v.left.type === 'gear' && opts.gear !== false) gvShield(c, v.left.tier);
  if (g.overalls) gvOveralls(c, g.overalls.tier);
  if (g.belt) gvBelt(c, g.belt.tier);
  if (g.shoes) gvShoes(c, g.shoes.tier);
  if (g.necklace) gvNecklace(c, g.necklace.tier);
  if (g.earrings) gvEarrings(c, g.earrings.tier);
  if (g.helmet && !LOOK.hideHelmet) gvHelmet(c, g.helmet.tier);
  if (v.left && v.left.type === 'weapon') gvLeftWeapon(c, v.left.kind);
  if (opts.weapon && v.weapon) gvHeldWeapon(c, v.weapon);
  if (g.ring) gvRing(c, g.ring.tier);
  c.restore();
}
// dungeon hook: player box -> sprite box (same placement as game.js drawPlayer)
function drawOnPlayer(c, p, camX, camY, PS) {
  if (!p) return;
  PS = PS || 1;
  const size = 64 * PS;
  drawGearOnSprite(c, p.x - camX + p.w / 2 - size / 2, p.y - camY + p.h - size + 4 * PS, size, p.facing < 0, {});
}

return {
  open, close, toggle, isOpen: () => S.open,
  equip, use,
  state: () => {
    const p = player(), R = run(), b = bonuses();
    return { open: S.open, tab: S.tab, bag: Object.assign({}, S.bag), elixirT: Math.round(S.elixirT * 10) / 10,
      gear: S.gear.map(g => ({ uid: g.uid, kind: g.kind, tier: g.tier, name: gearName(g), equipped: isEquippedGear(g.uid) })),
      equipped: { right: p ? p.weapon : null, helmet: S.eq.helmet, overalls: S.eq.overalls, belt: S.eq.belt, shoes: S.eq.shoes, left: S.eq.left && S.eq.left.type === 'weapon' ? 'weapon:' + S.eq.left.kind : S.eq.left, ring: S.eq.ring, earrings: S.eq.earrings, necklace: S.eq.necklace },
      ownedWeapons: owned().slice(), bonuses: b,
      hp: p ? p.hp : null, maxHp: p ? p.maxHp : null, shield: R ? R.shield : null, shieldMax: R ? R.shieldMax : null, log: S.log.slice() };
  },
  // hooks
  beforeUpdate, onNewRun, chestHealth, chestShield, onChestOpened, dmgMult, rateMult, moveMult, dashMult, mitigate, scaleXp, scaleGold,
  swapHands, leftIsWeapon,
  listSellable, sellItem, stash: () => JSON.parse(JSON.stringify(stash)),
  // test helpers
  look: () => Object.assign({}, LOOK), setLook, // [INV] customize
  lookSkinImage, drawLookWorld, lookIsDefault, // [LOOK] world rendering of the saved Look
  dollAnim: () => ({ running: !!dollRAF, frames: dollFrames, hop: Math.round(dollLastHop * 1000) / 1000, hz: DOLL_HZ }), // [INV] test hook
  giveGear(kind, tier) { const g = addGear(kind, tier || 0); if (S.open) render(); return g.uid; },
  giveItem(kind, n) { if (CONSUMABLES[kind]) S.bag[kind] += (n || 1); if (S.open) render(); },
  equipLeft: (kind) => equipWeapon(kind, 'left'),
  drawGearOnSprite, drawOnPlayer, loadout: () => JSON.parse(JSON.stringify(currentLoadoutView())), savedLoadout: () => JSON.parse(JSON.stringify(loadout)), // [GEARVIS][LOADOUT]
  setTab(t) { S.tab = t; S.sel = 0; render(); },
};


})();
