/* Swarm Depths - [HUB] Village Hub.
 * Self-contained: walkable village, 5 NPCs (Blacksmith, Trainer, Tailor, Village Elder, Merchant),
 * Dungeon Portal, NPC modals, cosmetics, persistent meta upgrades, Merchant Buy/Sell, post-boss choice.
 * Talks to game.js only through window.SwarmHubBridge and the "// [HUB]" hook lines.
 * Currency shown to players: "Gold" only.
 */
(() => {
'use strict';
const G = window.SwarmHubBridge;
if (!G) return;
const ctx = G.ctx;
const TILE = G.TILE;
const FONT = '"Trebuchet MS", Verdana, sans-serif';

// ------------------------------------------------------------------ persistence helpers
const STASH_KEY = 'swarm_depths_loot_stash';
const BUY_KEY = 'swarm_depths_hub_purchases';
function readJSON(k, d) { try { const v = JSON.parse(localStorage.getItem(k) || 'null'); return v == null ? d : v; } catch (e) { return d; } }
function writeJSON(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* storage unavailable */ } }
const meta = () => G.meta;
const gold = () => meta().shards | 0;
function addGold(n) { meta().shards = Math.max(0, (meta().shards | 0) + n); G.saveMeta(); }
function spend(n) { if (gold() < n) return false; meta().shards -= n; G.saveMeta(); return true; }

const TIERS = ['Common', 'Rare', 'Epic', 'Legendary'];
const TIER_COL = ['#e2e8f0', '#4d9bff', '#c084fc', '#f59e0b'];
const SELL_VALUE = [8, 20, 45, 100], CONSUMABLE_SELL = 5;
const BUY_MULT = 2.5;

// ------------------------------------------------------------------ catalog (matches inventory.js names)
const WEAPONS = { blade: 'Saw', bomb: 'Bomb', fire_staff: 'Fire Staff', electric_staff: 'Electric Staff', dagger: 'Throwing Dagger', shuriken: 'Shuriken', hammer: 'Hammer', short_sword: 'Short Sword' };
const GEAR = {
  helmet:   { label: 'Helmet',   names: ['Cloth Cap', 'Iron Helm', 'Knight Helm', 'Royal Crown'] },
  overalls: { label: 'Overalls', names: ['Cloth Overalls', 'Leather Overalls', 'Scale Overalls', 'Royal Overalls'] },
  belt:     { label: 'Belt',     names: ['Rope Belt', 'Leather Belt', 'Studded Belt', 'Royal Sash'] },
  shoes:    { label: 'Shoes',    names: ['Cloth Shoes', 'Leather Boots', 'Swift Boots', 'Royal Greaves'] },
  shield:   { label: 'Shield',   names: ['Wooden Buckler', 'Iron Shield', 'Aegis', 'Royal Bulwark'] },
  ring:     { label: 'Ring',     names: ['Copper Ring', 'Silver Ring', 'Gold Ring', 'Royal Signet'] },
  earrings: { label: 'Earrings', names: ['Copper Earrings', 'Silver Earrings', 'Gold Earrings', 'Royal Earrings'] },
  necklace: { label: 'Necklace', names: ['Cord Necklace', 'Silver Amulet', 'Gold Amulet', 'Royal Amulet'] },
};
const CONSUMABLES = { health: { name: 'Health Potion' }, shield: { name: 'Shield Cell' }, elixir: { name: 'Power Elixir' } };

function tierIdx(t) {
  if (typeof t === 'number') return Math.max(0, Math.min(3, t | 0));
  const i = TIERS.findIndex(n => n.toLowerCase() === String(t || '').toLowerCase());
  return i < 0 ? 0 : i;
}
function makeItem(type, kind, tier) {
  tier = tierIdx(tier);
  if (type === 'consumable') return { type, kind, tier: 0, name: CONSUMABLES[kind].name, slot: 'Consumable', rarity: 'Common', consumable: true };
  if (type === 'weapon') return { type, kind, tier, name: TIERS[tier] + ' ' + WEAPONS[kind], slot: 'Weapon', rarity: TIERS[tier] };
  return { type: 'gear', kind, tier, name: TIERS[tier] + ' ' + GEAR[kind].names[tier], slot: GEAR[kind].label, rarity: TIERS[tier] };
}
function normalizeItem(it, i) {
  if (!it || typeof it !== 'object') return null;
  let type = it.type || (it.consumable ? 'consumable' : (WEAPONS[it.kind] ? 'weapon' : (GEAR[it.kind] ? 'gear' : (CONSUMABLES[it.kind] ? 'consumable' : 'gear'))));
  const tier = tierIdx(it.tier != null ? it.tier : it.rarity);
  const consumable = type === 'consumable' || !!it.consumable;
  const slot = it.slot || (consumable ? 'Consumable' : type === 'weapon' ? 'Weapon' : (GEAR[it.kind] ? GEAR[it.kind].label : 'Gear'));
  const name = it.name || (consumable ? (CONSUMABLES[it.kind] || {}).name || 'Consumable' : TIERS[tier] + ' ' + ((WEAPONS[it.kind] || (GEAR[it.kind] && GEAR[it.kind].names[tier])) || it.kind || 'Item'));
  const value = it.value != null ? it.value : (consumable ? CONSUMABLE_SELL : SELL_VALUE[tier]);
  return { id: it.id != null ? it.id : (it.uid != null ? 'uid' + it.uid : 'i' + i), equipped: !!it.equipped, src: it, type, kind: it.kind, tier, name, slot, rarity: consumable ? '-' : TIERS[tier], consumable, value, count: it.count || 1 };
}

// ------------------------------------------------------------------ loot stash (sell)
function readStash() { const s = readJSON(STASH_KEY, []); return Array.isArray(s) ? s : (s && Array.isArray(s.items) ? s.items : []); }
function writeStash(list) {
  const raw = readJSON(STASH_KEY, []);
  if (raw && !Array.isArray(raw) && Array.isArray(raw.items)) { raw.items = list; writeJSON(STASH_KEY, raw); } else writeJSON(STASH_KEY, list);
}
function sellableList() {
  const out = [];
  const inv = window.Inventory;
  if (inv && typeof inv.listSellable === 'function') {
    try { (inv.listSellable() || []).forEach((it, i) => { const n = normalizeItem(it, i); if (n) { n.from = 'inventory'; out.push(n); } }); } catch (e) { /* inventory not ready */ }
  }
  // [MERGE] Inventory.listSellable() already lists the shared 'swarm_depths_loot_stash'; only add the raw stash when Inventory is absent (otherwise every item showed twice)
  if (!(inv && typeof inv.listSellable === 'function')) readStash().forEach((it, i) => { const n = normalizeItem(it, i); if (n) { n.from = 'stash'; n.stashIndex = i; out.push(n); } });
  return out;
}
function removeSold(n) {
  if (n.from === 'inventory') {
    const inv = window.Inventory;
    for (const fn of ['sellItem', 'removeSellable', 'removeItem']) if (inv && typeof inv[fn] === 'function') { try { inv[fn](n.src.id != null ? n.src.id : (n.src.uid != null ? n.src.uid : n.src)); return; } catch (e) { /* fall through */ } }
    return;
  }
  const list = readStash(); list.splice(n.stashIndex, 1); writeStash(list);
}
// snapshot loot carried at the end of a run into the shared stash (standalone play)
function bankRunLoot() {
  const p = G.player; if (!p) return;
  // [LOOT] Inventory already records every weapon / equip / consumable into the shared stash the moment it is picked up.
  // The old end-of-run snapshot appended uid-less copies of the run's weapons, which showed up as phantom duplicates.
  if (window.Inventory && typeof Inventory.listSellable === 'function') return;
  const list = readStash();
  const R = window.Progress && Progress.run;
  for (const k of (p.weapons || [])) {
    if (k === 'blade') continue; // starting Common Saw is not loot
    const it = makeItem('weapon', k, R && R.tiers && R.tiers[k] != null ? R.tiers[k] : 0); it.id = 'w' + Date.now() + Math.random().toString(36).slice(2, 6); list.push(it);
  }
  const inv = window.Inventory;
  if (inv && typeof inv.listSellable !== 'function' && typeof inv.state === 'function') {
    try {
      const st = inv.state();
      for (const g of st.gear || []) { const it = makeItem('gear', g.kind, g.tier); it.id = 'g' + Date.now() + Math.random().toString(36).slice(2, 6); list.push(it); }
      for (const c of Object.keys(st.bag || {})) for (let i = 0; i < st.bag[c]; i++) { if (!CONSUMABLES[c]) continue; const it = makeItem('consumable', c); it.id = 'c' + Date.now() + Math.random().toString(36).slice(2, 6); list.push(it); }
    } catch (e) { /* ignore */ }
  }
  writeStash(list);
}

// ------------------------------------------------------------------ merchant stock
let stock = null;
function rollTier() { const r = Math.random(); return r < 0.45 ? 0 : r < 0.75 ? 1 : r < 0.93 ? 2 : 3; }
function rollStock() {
  const items = [Object.assign(makeItem('consumable', 'health'), { price: 8, sold: false, sid: 'hp' })]; // slot #1: Health Potion always in stock
  const n = 4 + Math.floor(Math.random() * 2); // 4-5 random rotating items
  const gk = Object.keys(GEAR), wk = Object.keys(WEAPONS).filter(k => k !== 'blade');
  for (let i = 0; i < n; i++) {
    const r = Math.random();
    let it;
    if (r < 0.34) it = makeItem('weapon', wk[Math.floor(Math.random() * wk.length)], rollTier());
    else if (r < 0.78) it = makeItem('gear', gk[Math.floor(Math.random() * gk.length)], rollTier());
    else it = makeItem('consumable', Math.random() < 0.5 ? 'shield' : 'elixir');
    it.price = it.consumable ? 8 : Math.round(SELL_VALUE[it.tier] * BUY_MULT);
    it.sold = false; it.sid = 's' + i;
    items.push(it);
  }
  stock = items;
}
function readPurchases() { const s = readJSON(BUY_KEY, []); return Array.isArray(s) ? s : []; }

// ------------------------------------------------------------------ meta upgrades
const SMITH = [
  { key: 'hubSmithPower',  name: 'Weapon Power',   desc: '+8% damage with every weapon', max: 5, base: 15 },
  { key: 'hubSmithTemper', name: 'Saw Temper',     desc: 'Start each run with a better Saw tier', max: 3, base: 40 },
  { key: 'hubSmithReach',  name: 'Saw Reach',      desc: '+10% Saw throw range', max: 4, base: 12 },
  { key: 'hubSmithHoned',  name: 'Honed Edge',     desc: 'Perk: +15% weapon damage', max: 1, base: 60 },
];
const TRAINER = [
  { key: 'vitality',     name: 'Vitality',     desc: '+20 Max HP', max: 5, base: 8 },
  { key: 'fortitude',    name: 'Fortitude',    desc: '+10 Max Shield', max: 5, base: 10 },
  { key: 'might',        name: 'Might',        desc: '+5% Base Damage', max: 5, base: 12 },
  { key: 'swiftness',    name: 'Swiftness',    desc: '+6% Move Speed', max: 4, base: 6 },
  { key: 'goldObtained', name: 'Gold Obtained', desc: '+1% bonus Gold per Gold pickup', max: 10, base: 10 },
];
function cost(u) { return u.base + (meta()[u.key] || 0) * Math.ceil(u.base * 0.75); }
function rankLabel(u) {
  const r = meta()[u.key] || 0;
  if (u.key === 'hubSmithTemper') return TIERS[Math.min(3, r)] + ' Saw start';
  return 'Rank ' + r + '/' + u.max;
}

const OUTFITS = [
  { id: 'classic', name: 'Classic Green',  price: 0,  tint: null },
  { id: 'royal',   name: 'Royal Gold',     price: 40, tint: '#ffd23f' },
  { id: 'crimson', name: 'Crimson Knight', price: 40, tint: '#e23b4e' },
  { id: 'frost',   name: 'Frost Mage',     price: 55, tint: '#6fd3ff' },
  { id: 'shadow',  name: 'Shadow Ninja',   price: 70, tint: '#6b4bd6' },
  // bonus skins (Gold)
  { id: 'neon',      name: 'Neon Cyberpunk Suit', price: 90,  tint: '#2a2f55', skin: 'neon', group: 'bonus' },
  { id: 'biohazard', name: 'Slime Biohazard Suit', price: 90, tint: '#d8e83a', skin: 'biohazard', group: 'bonus' },
  { id: 'wraith',    name: 'Shadow Wraith Cloak', price: 100, tint: '#2b2440', skin: 'wraith', group: 'bonus' },
  { id: 'paladin',   name: 'Golden Paladin Armor', price: 110, tint: '#f2c230', skin: 'paladin', group: 'bonus' },
  { id: 'street',    name: 'Streetwear Hoodie',  price: 80,  tint: '#ff7a3d', skin: 'street', group: 'bonus' },
  { id: 'cursed',    name: 'Cursed Red-Eyed Skin', price: 120, tint: '#1a1020', skin: 'cursed', group: 'bonus' },
  // boss-slayer milestone skins
  { id: 'abyssal',   name: 'Abyssal Champion',  price: 0, tint: '#5a1f1a', skin: 'abyssal', group: 'milestone', floor: 50 },
  { id: 'celestial', name: 'Celestial Warden',  price: 0, tint: '#f4f1ff', skin: 'celestial', group: 'milestone', floor: 100 },
  { id: 'sovereign', name: 'Depths Sovereign',  price: 0, tint: '#1d1730', skin: 'sovereign', group: 'milestone', floor: 150 },
];
function outfitUnlocked(o, owned) { return o.group === 'milestone' ? (meta().bestFloor | 0) >= o.floor || owned.includes(o.id) : owned.includes(o.id); }
function equippedOutfit() {
  const o = OUTFITS.find(x => x.id === meta().hubOutfit) || OUTFITS[0];
  if (o.group === 'milestone' && !outfitUnlocked(o, ownedList('hubOutfits', 'classic'))) return OUTFITS[0];
  return o;
}
const TRAILS = [
  { id: 'none',    name: 'No Trail',      price: 0 },
  { id: 'sparkle', name: 'Sparkle Trail', price: 30, colors: ['#fff7b0', '#ffe27a', '#ffffff'] },
  { id: 'leaves',  name: 'Leaf Trail',    price: 30, colors: ['#7ed957', '#3fae49', '#c8f28a'] },
  { id: 'ember',   name: 'Ember Aura',    price: 45, colors: ['#ff8a2a', '#ffd24d', '#ff4d2a'], aura: true },
  { id: 'frost',   name: 'Frost Aura',    price: 50, colors: ['#bff3ff', '#6fd3ff', '#ffffff'], aura: true },
];
function ownedList(key, base) { const v = meta()[key]; const a = Array.isArray(v) ? v.slice() : []; if (!a.includes(base)) a.unshift(base); return a; }

// ------------------------------------------------------------------ NPCs
const NPCS = [
  { id: 'blacksmith', name: 'Blacksmith',  who: 'Bram',   fx: 0.15, tint: '#ff9a3d', prompt: 'Talk' },
  { id: 'trainer',    name: 'Trainer',     who: 'Nettle', fx: 0.31, tint: '#5fcf6a', prompt: 'Talk' },
  { id: 'tailor',     name: 'Tailor',      who: 'Pip',    fx: 0.47, tint: '#f07ad0', prompt: 'Talk' },
  { id: 'elder',      name: 'Quest Giver', who: 'Guildmaster',  fx: 0.62, tint: '#c9b48a', prompt: 'Quests' },
  { id: 'merchant',   name: 'Merchant',    who: 'Tilly',  fx: 0.77, tint: '#ffd84d', prompt: 'Shop' },
  { id: 'portal',     name: 'Dungeon Portal', who: '',    fx: 0.92, prompt: 'Enter Dungeon' },
];
const TIPS = [
  'The Depths go 150 floors down. Every 5th floor hides a boss!',
  'There are 30 different bosses - each boss floor brings a new one.',
  'Chests come in Wooden, Silver, Gold and Royal tiers. Open them for loot!',
  'Eight weapons wait in the chests: Saw, Bomb, Fire Staff, Electric Staff, Dagger, Shuriken, Hammer and Short Sword.',
  'Beat a boss and you can Continue Deeper or Return to the Village.',
  'Sell spare loot to the Merchant, and buy Health Potions before a run.',
  'Level up to grow Max HP, damage, attack rate and move speed.',
];

// ------------------------------------------------------------------ state
let active = false;
let modal = null; // npc id
let modalTab = 'buy';
let scroll = 0, scrollMax = 0;
let tipIdx = 0;
let toastMsg = '', toastT = 0, toastCol = '#fff';
let time = 0;
const hp = { x: 60, y: 0, vx: 0, vy: 0, w: 33.6, h: 51.5, onGround: false, facing: 1, anim: 0,
  coyote: 0, jumpBuffer: 0, dashTimer: 0, dashCd: 0, dashDir: 1, speedMult: 1, jumpMult: 1, dashCdMult: 1 };
let camX = 0;
let trail = [];
let drag = null;
let bossChoice = null; // { floor }
let bossSeen = null;
let lastRunState = null;
const GRAVITY = 2100, MAX_FALL = 1100, RUN_SPEED = 250, JUMP_VEL = -760, JUMP_CUT = -300;
const PS = 1.12;

const VW = () => G.VW, VH = () => G.VH;
const GROUND = () => VH() - 64;
function worldW() { return VW(); }
function npcX(n) { return n.fx * worldW(); }

function toast(t, c) { toastMsg = t; toastT = 2.2; toastCol = c || '#fff'; }
function sfxBuy() { try { if (window.Progress && Progress.sfx) Progress.sfx('coin'); } catch (e) {} try { beep(); } catch (e) {} }
let actx = null;
function beep(f) {
  try {
    actx = actx || (window.Music && Music.ctx) || new (window.AudioContext || window.webkitAudioContext)();
    const o = actx.createOscillator(), g = actx.createGain();
    o.type = 'triangle'; o.frequency.setValueAtTime(f || 880, actx.currentTime); o.frequency.exponentialRampToValueAtTime((f || 880) * 1.5, actx.currentTime + 0.12);
    g.gain.setValueAtTime(0.12, actx.currentTime); g.gain.exponentialRampToValueAtTime(0.001, actx.currentTime + 0.18);
    o.connect(g); g.connect(actx.destination); o.start(); o.stop(actx.currentTime + 0.2);
  } catch (e) { /* no audio */ }
}

// ------------------------------------------------------------------ flow
function enter() {
  active = true; modal = null; scroll = 0; bossChoice = null;
  G.state = 'play';
  hp.x = 14; hp.y = GROUND() - hp.h; hp.vx = 0; hp.vy = 0; hp.facing = 1; hp.onGround = true;
  hp.speedMult = 1 + 0.06 * (meta().swiftness || 0);
  trail = [];
  clearInput();
  if (!stock) rollStock();
  if (window.Music && Music.playHub) Music.playHub();
}
function clearInput() { for (const k in G.pressed) G.pressed[k] = false; G.touch.jumpPressed = false; G.touch.dashPressed = false; }
function isActive() { return active; }
function fromTitle() { enter(); return true; }
function leaveToRun() {
  active = false; modal = null; bossChoice = null; bossSeen = null;
  G.startRun();
}
function returnFromRun(bank) {
  if (bank) {
    // bank Gold and loot, count the floor reached
    const earned = G.runGold | 0;
    meta().shards = (meta().shards | 0) + earned;
    meta().bestFloor = Math.max(meta().bestFloor | 0, G.floor | 0);
    bankRunLoot();
    G.saveMeta();
    G.lastSummaryRef && 0;
  }
  rollStock(); // new visit -> new random stock
  enter();
  if (bank) toast('Back in the Village! Gold and loot are safe.', '#ffe27a');
}

// track run end (death / victory) to stash loot
function watchRunEnd() {
  const s = G.state;
  if (!active && lastRunState === 'play' && (s === 'dead' || s === 'menu')) { bankRunLoot(); rollStock(); }
  lastRunState = s;
}

// ------------------------------------------------------------------ input
function nearNpc() {
  if (!active) return null;
  let best = null, bd = 1e9;
  for (const n of NPCS) {
    const d = Math.abs((hp.x + hp.w / 2) - npcX(n));
    const r = n.id === 'portal' ? 90 : 80;
    if (d < r && d < bd && Math.abs((hp.y + hp.h) - GROUND()) < 120) { best = n; bd = d; }
  }
  return best;
}
function interact(id) {
  const n = NPCS.find(x => x.id === id);
  if (!n) return false;
  if (!active) enter();
  if (n.id === 'portal') { leaveToRun(); return true; }
  modal = n.id; scroll = 0; if (n.id === 'merchant') modalTab = 'buy';
  if (n.id === 'elder') tipIdx = (tipIdx + 1) % TIPS.length;
  beep(660);
  return true;
}
function closeModal() { modal = null; scroll = 0; drag = null; }

function hubInput() {
  const gp = G.gamepadState();
  let move = 0;
  if (G.keys['ArrowLeft'] || G.keys['a']) move -= 1;
  if (G.keys['ArrowRight'] || G.keys['d']) move += 1;
  if (gp.move) move = gp.move;
  if (G.touchMode && G.touch.move) move = G.touch.move;
  const jumpPressed = G.consume(' ') || G.consume('ArrowUp') || G.consume('w') || gp.jump || G.touch.jumpPressed;
  const jumpHeld = !!(G.keys[' '] || G.keys['ArrowUp'] || G.keys['w'] || gp.jumpHeld || G.touch.buttons.jump.held);
  const dashPressed = G.consume('Shift') || G.consume('k') || gp.dash || G.touch.dashPressed;
  G.touch.jumpPressed = false; G.touch.dashPressed = false; G.touch.attackPressed = false; G.touch.swapPressed = false;
  return { move, jumpPressed, jumpHeld, dashPressed };
}

function updatePlayer(dt, inp) {
  const p = hp;
  const move = Math.max(-1, Math.min(1, inp.move || 0));
  p.anim += dt * Math.abs(p.vx) / 55;
  for (const k of ['coyote', 'jumpBuffer', 'dashCd', 'dashTimer']) if (p[k] > 0) p[k] = Math.max(0, p[k] - dt);
  if (p.onGround) p.coyote = 0.1;
  if (inp.jumpPressed) p.jumpBuffer = 0.12;
  if (move) p.facing = move > 0 ? 1 : -1;
  if (inp.dashPressed && p.dashCd <= 0 && p.dashTimer <= 0) { p.dashTimer = 0.16; p.dashCd = 0.55 * p.dashCdMult + 0.16; p.dashDir = p.facing; }
  const speed = RUN_SPEED * p.speedMult;
  const wasDash = p.dashTimer > 0;
  if (wasDash) { p.vx = 640 * p.dashDir; p.vy = 0; }
  else {
    const accel = p.onGround ? 2600 : 1700;
    if (move) { const t = move * speed; if (p.vx < t) p.vx = Math.min(t, p.vx + accel * dt); else p.vx = Math.max(t, p.vx - accel * dt); }
    else { if (p.vx > 0) p.vx = Math.max(0, p.vx - 2400 * dt); else if (p.vx < 0) p.vx = Math.min(0, p.vx + 2400 * dt); }
    if (p.jumpBuffer > 0 && p.coyote > 0) { p.vy = JUMP_VEL * p.jumpMult; p.jumpBuffer = 0; p.coyote = 0; p.onGround = false; }
    if (!inp.jumpHeld && p.vy < JUMP_CUT) p.vy = JUMP_CUT;
    p.vy = Math.min(MAX_FALL, p.vy + GRAVITY * dt);
  }
  p.x += p.vx * dt;
  p.x = Math.max(4, Math.min(worldW() - p.w - 4, p.x));
  p.y += p.vy * dt;
  const g = GROUND();
  p.onGround = false;
  if (p.y + p.h >= g) { p.y = g - p.h; p.vy = 0; p.onGround = true; }
  // trail particles
  const tr = TRAILS.find(t => t.id === meta().hubTrail);
  if (tr && tr.id !== 'none' && (Math.abs(p.vx) > 30 || tr.aura) && Math.random() < 0.6) {
    trail.push({ x: p.x + p.w / 2 - p.facing * 10 + (Math.random() - 0.5) * 10, y: p.y + p.h - Math.random() * (tr.aura ? 40 : 12), vx: (Math.random() - 0.5) * 30, vy: -20 - Math.random() * 30, life: 0.6, c: tr.colors[Math.floor(Math.random() * tr.colors.length)] });
  }
  for (const t of trail) { t.life -= dt; t.x += t.vx * dt; t.y += t.vy * dt; }
  trail = trail.filter(t => t.life > 0);
}

function update(dt) {
  watchRunEnd();
  trackQuests();
  if (toastT > 0) toastT -= dt;
  // post-boss detection in the dungeon
  if (!active && G.state === 'play') {
    const b = window.Progress && Progress.boss;
    if (b && b.m && !b.m.alive && bossSeen !== b) { bossSeen = b; bossChoice = { floor: G.floor, t: 0 }; }
    if (!b) { /* keep */ }
    if (bossChoice) bossChoice.t += dt;
  } else if (G.state !== 'play') bossChoice = null;
  if (!active) return false;
  syncFort();
  time += dt;
  const esc = G.consume('Escape');
  if (modal) {
    if (esc || G.consume('q')) closeModal();
    G.consume('e'); G.consume('Enter'); G.pressed.start = false; G.consume(' ');
    hp.vx = 0;
    return true;
  }
  if (esc) { /* stay */ }
  const talk = G.consume('e') || G.consume('Enter');
  G.pressed.start = false;
  const inp = hubInput();
  if (talk) { const n = nearNpc(); if (n) { interact(n.id); return true; } }
  updatePlayer(dt, inp);
  return true;
}

// ------------------------------------------------------------------ pointer
function inRect(p, r) { return r && p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h; }
function pointerDown(id, p) {
  if (!active) return false;
  // modal: let registered UI buttons (uiButtons checked right after) handle taps; start drag for scrolling
  if (modal) {
    for (const b of G.uiButtons) if (inRect(p, b)) return false;
    drag = { id, y: p.y, s: scroll };
    return true;
  }
  return false; // touch joystick / jump / dash handled by the game; Talk button is a uiButton
}
function pointerMove(id, p) {
  if (!active || !modal || !drag || drag.id !== id) return false;
  scroll = Math.max(0, Math.min(scrollMax, drag.s - (p.y - drag.y)));
  return true;
}
G.canvas.addEventListener('wheel', e => { if (active && modal && scrollMax > 0) { scroll = Math.max(0, Math.min(scrollMax, scroll + e.deltaY * 0.6)); e.preventDefault(); } }, { passive: false });
function pointerUp(id) { if (drag && drag.id === id) { drag = null; return !!modal; } return false; }

// ------------------------------------------------------------------ drawing helpers
function rr(x, y, w, h, r) { ctx.beginPath(); if (ctx.roundRect) ctx.roundRect(x, y, w, h, r); else ctx.rect(x, y, w, h); }
function txt(s, x, y, size, col, align, bold) { ctx.font = (bold ? 'bold ' : '') + size + 'px ' + FONT; ctx.fillStyle = col || '#fff'; ctx.textAlign = align || 'left'; ctx.textBaseline = 'alphabetic'; ctx.fillText(s, x, y); }
function btn(label, x, y, w, h, action, col, disabled) {
  if (!disabled) G.uiButtons.push({ x, y, w, h, action });
  ctx.fillStyle = disabled ? '#6b6577' : (col || '#3d6fd8');
  rr(x, y, w, h, 9); ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.45)'; ctx.lineWidth = 2; ctx.stroke();
  ctx.fillStyle = 'rgba(0,0,0,0.18)'; ctx.fillRect(x + 3, y + h - 5, w - 6, 3);
  txt(label, x + w / 2, y + h / 2 + Math.min(7, h / 4), Math.min(18, h * 0.45), '#fff', 'center', true);
}
function goldIcon(x, y, s) { if (!G.drawImg('coin', x, y, s, s)) { ctx.fillStyle = '#ffd23f'; ctx.beginPath(); ctx.arc(x + s / 2, y + s / 2, s / 2, 0, Math.PI * 2); ctx.fill(); } }

// tinted character sprite cache
const tintCache = {};
// [LOOK] tint a skin-recoloured sprite (same blend as tinted())
function tintLooked(key, base, tint) {
  if (!tint) return base;
  const ck = 'look|' + key + '|' + tint + '|' + (window.Inventory && Inventory.look ? Inventory.look().skin : '');
  if (tintCache[ck]) return tintCache[ck];
  const c = document.createElement('canvas'); c.width = base.naturalWidth || base.width; c.height = base.naturalHeight || base.height;
  const x = c.getContext('2d');
  x.drawImage(base, 0, 0);
  x.globalCompositeOperation = 'source-atop';
  x.globalAlpha = 0.55; x.fillStyle = tint; x.fillRect(0, 0, c.width, c.height);
  tintCache[ck] = c; return c;
}
function tinted(key, tint) {
  if (!tint) return G.IMG[key];
  const ck = key + tint;
  if (tintCache[ck]) return tintCache[ck];
  const im = G.IMG[key]; if (!im) return null;
  const c = document.createElement('canvas'); c.width = im.naturalWidth || im.width; c.height = im.naturalHeight || im.height;
  const x = c.getContext('2d');
  x.drawImage(im, 0, 0);
  x.globalCompositeOperation = 'source-atop';
  x.globalAlpha = 0.55; x.fillStyle = tint; x.fillRect(0, 0, c.width, c.height);
  tintCache[ck] = c; return c;
}
// ---- skin overlays: drawn in sprite space (128x128 art; body bbox x 24..105, y 31..128)
function skinLayer(c, id, t, back) {
  const glow = (col, blur) => { c.shadowColor = col; c.shadowBlur = blur; };
  const noglow = () => { c.shadowBlur = 0; };
  if (id === 'neon') {
    if (back) return;
    c.fillStyle = '#1b1f3b'; rr2(c, 30, 92, 68, 34, 8); c.fill();
    glow('#00f0ff', 10); c.strokeStyle = '#00f0ff'; c.lineWidth = 3; c.beginPath(); c.moveTo(34, 104); c.lineTo(94, 104); c.stroke();
    glow('#ff3df0', 10); c.strokeStyle = '#ff3df0'; c.beginPath(); c.moveTo(40, 116); c.lineTo(88, 116); c.stroke(); noglow();
    // visor
    glow('#00f0ff', 12); c.fillStyle = '#0b0d1f'; rr2(c, 40, 52, 52, 14, 6); c.fill();
    c.strokeStyle = '#00f0ff'; c.lineWidth = 2; c.stroke(); noglow();
    c.fillStyle = '#ff3df0'; c.fillRect(46, 57, 16, 4); c.fillStyle = '#00f0ff'; c.fillRect(68, 57, 18, 4);
    // shoulder pads
    c.fillStyle = '#ff3df0'; rr2(c, 24, 88, 12, 10, 3); c.fill(); rr2(c, 92, 88, 12, 10, 3); c.fill();
  } else if (id === 'biohazard') {
    if (back) {
      for (let i = 0; i < 4; i++) { const a = t * 1.3 + i * 1.6; const bx = 64 + Math.cos(a) * 46, by = 80 + Math.sin(a * 1.3) * 30 - ((t * 12 + i * 9) % 20); c.fillStyle = 'rgba(150,240,80,0.55)'; c.beginPath(); c.arc(bx, by, 4 + (i % 2) * 2, 0, Math.PI * 2); c.fill(); c.strokeStyle = '#4fae2a'; c.lineWidth = 1.5; c.stroke(); }
      return;
    }
    c.fillStyle = 'rgba(235,240,60,0.55)'; rr2(c, 28, 86, 72, 40, 10); c.fill();
    c.fillStyle = '#2a2f1a'; rr2(c, 38, 50, 54, 20, 9); c.fill();
    c.fillStyle = 'rgba(255,255,255,0.25)'; rr2(c, 43, 54, 18, 5, 2); c.fill();
    c.fillStyle = '#3a3f22'; c.fillRect(28, 108, 72, 6);
    // hazard badge
    c.fillStyle = '#1b1b1b'; c.beginPath(); c.arc(64, 100, 6, 0, Math.PI * 2); c.fill(); c.fillStyle = '#e8f04a'; c.beginPath(); c.arc(64, 100, 2, 0, Math.PI * 2); c.fill();
  } else if (id === 'wraith') {
    if (back) {
      for (let i = 0; i < 3; i++) { const a = t * 2 + i * 2.1; c.strokeStyle = 'rgba(170,110,255,' + (0.45 + 0.25 * Math.sin(a)) + ')'; c.lineWidth = 4; c.beginPath(); c.moveTo(30 - i * 6, 120); c.quadraticCurveTo(10 - i * 4 + Math.sin(a) * 8, 90, 22 - i * 5, 60 + Math.cos(a) * 8); c.stroke(); }
      return;
    }
    c.fillStyle = '#221a36';
    c.beginPath(); c.moveTo(26, 124); c.lineTo(30, 60); c.quadraticCurveTo(64, 18, 98, 60); c.lineTo(102, 124);
    for (let x = 102; x > 26; x -= 9.5) c.lineTo(x - 4.75, 116 + ((x / 9) % 2) * 6);
    c.closePath(); c.fill();
    c.fillStyle = '#0c0816'; c.beginPath(); c.ellipse(64, 62, 24, 16, 0, 0, Math.PI * 2); c.fill();
    glow('#c89bff', 8); c.fillStyle = '#d8b4ff'; c.beginPath(); c.arc(56, 62, 3, 0, Math.PI * 2); c.arc(72, 62, 3, 0, Math.PI * 2); c.fill(); noglow();
    c.strokeStyle = '#7a52c9'; c.lineWidth = 2; c.stroke();
  } else if (id === 'paladin') {
    if (back) { const g = c.createRadialGradient(64, 76, 10, 64, 76, 62); const p = 0.35 + 0.15 * Math.sin(t * 3); g.addColorStop(0, 'rgba(255,230,140,' + p + ')'); g.addColorStop(1, 'rgba(255,210,80,0)'); c.fillStyle = g; c.fillRect(0, 0, 128, 128); return; }
    c.fillStyle = '#f2c230'; rr2(c, 30, 88, 68, 32, 6); c.fill(); c.strokeStyle = '#a8780f'; c.lineWidth = 2.5; c.stroke();
    c.fillStyle = '#fff1a8'; c.fillRect(36, 92, 56, 4);
    c.fillStyle = '#d9a51a'; c.beginPath(); c.arc(64, 104, 6, 0, Math.PI * 2); c.fill();
    // helm + plume
    c.fillStyle = '#f6cf45'; c.beginPath(); c.arc(64, 48, 26, Math.PI, 0); c.lineTo(90, 56); c.lineTo(38, 56); c.closePath(); c.fill(); c.strokeStyle = '#a8780f'; c.stroke();
    c.fillStyle = '#e23b4e'; c.beginPath(); c.moveTo(60, 24); c.quadraticCurveTo(84, 8, 92, 30); c.quadraticCurveTo(76, 24, 66, 30); c.closePath(); c.fill();
  } else if (id === 'street') {
    if (back) return;
    c.fillStyle = '#ff7a3d'; rr2(c, 30, 86, 68, 32, 10); c.fill();
    c.fillStyle = '#e85f22'; rr2(c, 40, 104, 48, 10, 4); c.fill();
    c.strokeStyle = '#fff'; c.lineWidth = 2; c.beginPath(); c.moveTo(58, 88); c.lineTo(58, 100); c.moveTo(70, 88); c.lineTo(70, 100); c.stroke();
    // hood
    c.fillStyle = '#ff8f57'; c.beginPath(); c.arc(64, 50, 28, Math.PI * 0.95, Math.PI * 2.05); c.lineTo(92, 70); c.lineTo(36, 70); c.closePath(); c.fill();
    // cap brim
    c.fillStyle = '#2f6fe0'; c.beginPath(); c.arc(64, 42, 24, Math.PI, 0); c.fill(); c.fillRect(80, 38, 22, 6);
    // sneakers
    c.fillStyle = '#ffffff'; rr2(c, 34, 112, 26, 15, 5); c.fill(); rr2(c, 68, 112, 26, 15, 5); c.fill();
    c.fillStyle = '#2f6fe0'; c.fillRect(34, 122, 26, 5); c.fillRect(68, 122, 26, 5);
    c.strokeStyle = '#ff3d6e'; c.lineWidth = 2; c.beginPath(); c.moveTo(40, 117); c.lineTo(52, 117); c.moveTo(74, 117); c.lineTo(86, 117); c.stroke();
  } else if (id === 'cursed') {
    if (back) { const g = c.createRadialGradient(64, 76, 20, 64, 76, 64); g.addColorStop(0, 'rgba(120,0,20,0.35)'); g.addColorStop(1, 'rgba(40,0,10,0)'); c.fillStyle = g; c.fillRect(0, 0, 128, 128); return; }
    c.fillStyle = 'rgba(12,6,16,0.72)'; c.beginPath(); c.ellipse(64, 80, 40, 48, 0, 0, Math.PI * 2); c.fill();
    const fl = 0.75 + 0.25 * Math.sin(t * 7);
    glow('#ff1a2a', 14 * fl); c.fillStyle = '#ff2436';
    c.beginPath(); c.ellipse(54, 60, 6, 3.5, -0.2, 0, Math.PI * 2); c.ellipse(74, 60, 6, 3.5, 0.2, 0, Math.PI * 2); c.fill(); noglow();
    c.fillStyle = '#3a0008'; c.fillRect(53, 59, 2, 3); c.fillRect(73, 59, 2, 3);
  } else if (id === 'abyssal') {
    if (back) { for (let i = 0; i < 4; i++) { const a = t * 3 + i * 1.5; c.fillStyle = i % 2 ? '#ff8a2a' : '#ffd24d'; c.globalAlpha = 0.8; c.beginPath(); c.arc(64 + Math.cos(a) * 44, 110 - ((t * 30 + i * 17) % 60), 3.5, 0, Math.PI * 2); c.fill(); } c.globalAlpha = 1; return; }
    c.fillStyle = '#3a1410'; rr2(c, 28, 86, 72, 36, 6); c.fill();
    glow('#ff6a1a', 10); c.strokeStyle = '#ff7a1f'; c.lineWidth = 3; c.strokeRect(30, 88, 68, 32); noglow();
    c.strokeStyle = '#ffb347'; c.lineWidth = 2; c.beginPath(); c.moveTo(40, 120); c.lineTo(56, 96); c.lineTo(66, 112); c.lineTo(84, 92); c.stroke();
    c.fillStyle = '#3a1410'; c.beginPath(); c.moveTo(36, 52); c.lineTo(42, 30); c.lineTo(52, 46); c.lineTo(64, 24); c.lineTo(76, 46); c.lineTo(86, 30); c.lineTo(92, 52); c.closePath(); c.fill();
    c.strokeStyle = '#ff7a1f'; c.lineWidth = 2; c.stroke();
  } else if (id === 'celestial') {
    if (back) { for (let i = 0; i < 3; i++) { const a = t * 1.6 + i * 2.1; starShape(c, 64 + Math.cos(a) * 40, 34 + Math.sin(a) * 8, 6, '#fff4b0'); } return; }
    c.fillStyle = '#fbfaff'; c.beginPath(); c.moveTo(30, 124); c.lineTo(36, 84); c.quadraticCurveTo(64, 74, 92, 84); c.lineTo(98, 124); c.closePath(); c.fill();
    c.strokeStyle = '#e6bf4a'; c.lineWidth = 3; c.stroke();
    c.fillStyle = '#e6bf4a'; c.fillRect(34, 96, 60, 4);
    glow('#fff4b0', 10); c.strokeStyle = '#ffe680'; c.lineWidth = 3; c.beginPath(); c.ellipse(64, 22, 22, 6, 0, 0, Math.PI * 2); c.stroke(); noglow();
  } else if (id === 'sovereign') {
    if (back) { const g = c.createRadialGradient(64, 76, 14, 64, 76, 66); g.addColorStop(0, 'rgba(150,110,255,0.35)'); g.addColorStop(0.7, 'rgba(60,30,120,0.18)'); g.addColorStop(1, 'rgba(20,10,40,0)'); c.fillStyle = g; c.fillRect(0, 0, 128, 128);
      for (let i = 0; i < 6; i++) { const a = t * 1.2 + i * 1.05; c.fillStyle = i % 2 ? '#ffffff' : '#c9a6ff'; c.beginPath(); c.arc(64 + Math.cos(a) * 52, 76 + Math.sin(a) * 44, 2.2, 0, Math.PI * 2); c.fill(); } return; }
    c.fillStyle = '#15101f'; c.beginPath(); c.moveTo(26, 126); c.lineTo(34, 84); c.lineTo(94, 84); c.lineTo(102, 126); c.closePath(); c.fill();
    c.strokeStyle = '#e6bf4a'; c.lineWidth = 3; c.stroke();
    c.fillStyle = '#e6bf4a'; c.beginPath(); c.moveTo(38, 44); c.lineTo(42, 22); c.lineTo(54, 36); c.lineTo(64, 16); c.lineTo(74, 36); c.lineTo(86, 22); c.lineTo(90, 44); c.closePath(); c.fill();
    c.fillStyle = '#b0306a'; c.beginPath(); c.arc(64, 36, 3.5, 0, Math.PI * 2); c.fill();
  }
}
function rr2(c, x, y, w, h, r) { c.beginPath(); if (c.roundRect) c.roundRect(x, y, w, h, r); else c.rect(x, y, w, h); }
function starShape(c, x, y, r, col) { c.fillStyle = col; c.beginPath(); for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, rr = i % 2 ? r * 0.45 : r; c.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); } c.closePath(); c.fill(); }
// draw a full skinned character: dx,dy = top-left of the sprite box, size = box size
function drawSkinned(c, key, o, dx, dy, size, flip, alpha) {
  const t = performance.now() / 1000;
  c.save();
  if (alpha != null) c.globalAlpha = alpha;
  if (o && o.skin) {
    c.save(); c.translate(dx, dy); if (flip) { c.translate(size, 0); c.scale(-1, 1); } c.scale(size / 128, size / 128);
    skinLayer(c, o.skin, t, true); c.restore();
  }
  const LK = window.Inventory && Inventory.drawLookWorld ? Inventory : null; // [LOOK] saved character Look
  let im;
  if (LK && G.IMG[key]) { const base = LK.lookSkinImage(key, G.IMG[key]); im = base === G.IMG[key] ? tinted(key, o && o.tint) : tintLooked(key, base, o && o.tint); }
  else im = tinted(key, o && o.tint);
  if (LK) LK.drawLookWorld(c, 'back', dx, dy, size, flip, alpha);
  if (im) {
    if (flip) { c.save(); c.translate(dx + size, dy); c.scale(-1, 1); c.drawImage(im, 0, 0, size, size); c.restore(); }
    else c.drawImage(im, dx, dy, size, size);
  } else { c.fillStyle = (o && o.tint) || '#7ad36a'; c.fillRect(dx + size * 0.25, dy + size * 0.2, size * 0.5, size * 0.75); }
  if (LK) LK.drawLookWorld(c, 'front', dx, dy, size, flip, alpha);
  if (o && o.skin) {
    c.save(); c.translate(dx, dy); if (flip) { c.translate(size, 0); c.scale(-1, 1); } c.scale(size / 128, size / 128);
    skinLayer(c, o.skin, t, false); c.restore();
  }
  c.restore();
}
function drawCursedVignette(c) {
  const o = equippedOutfit();
  if (!o || o.skin !== 'cursed') return;
  const W = VW(), H = VH();
  const g = c.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.42, W / 2, H / 2, Math.max(W, H) * 0.72);
  g.addColorStop(0, 'rgba(20,0,6,0)'); g.addColorStop(0.7, 'rgba(50,0,12,0.28)'); g.addColorStop(1, 'rgba(10,0,4,0.62)');
  c.save(); c.fillStyle = g; c.fillRect(0, 0, W, H); c.restore();
}
function spriteKey(p) {
  if (!p.onGround) return 'p_jump';
  if (Math.abs(p.vx) > 20) return Math.floor(p.anim) % 2 ? 'p_walk_a' : 'p_walk_b';
  return 'p_idle';
}
function drawChar(key, tint, x, y, size, flip) {
  const im = tinted(key, tint);
  if (!im) { ctx.fillStyle = tint || '#7ad36a'; ctx.fillRect(x + size * 0.25, y + size * 0.2, size * 0.5, size * 0.75); return; }
  if (flip) { ctx.save(); ctx.translate(x + size, y); ctx.scale(-1, 1); ctx.drawImage(im, 0, 0, size, size); ctx.restore(); }
  else ctx.drawImage(im, x, y, size, size);
}

// ------------------------------------------------------------------ village art
function drawSky() {
  const W = VW(), H = VH();
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, '#6cc6ff'); g.addColorStop(0.6, '#bfe9ff'); g.addColorStop(1, '#fff2c4');
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  // sun
  ctx.fillStyle = 'rgba(255,236,140,0.55)'; ctx.beginPath(); ctx.arc(W * 0.82, 80, 54, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#ffe680'; ctx.beginPath(); ctx.arc(W * 0.82, 80, 36, 0, Math.PI * 2); ctx.fill();
  // clouds
  ctx.fillStyle = 'rgba(255,255,255,0.9)';
  for (let i = 0; i < 5; i++) {
    const cx = ((i * 260 + time * 8) % (W + 200)) - 100, cy = 50 + (i % 3) * 34;
    ctx.beginPath(); ctx.arc(cx, cy, 18, 0, Math.PI * 2); ctx.arc(cx + 22, cy - 8, 24, 0, Math.PI * 2); ctx.arc(cx + 48, cy, 18, 0, Math.PI * 2); ctx.fill();
  }
  // hills
  const gy = GROUND();
  ctx.fillStyle = '#8fd36b';
  ctx.beginPath(); ctx.moveTo(0, gy);
  for (let x = 0; x <= W; x += 20) ctx.lineTo(x, gy - 90 - Math.sin(x / 140) * 30 - Math.sin(x / 57) * 10);
  ctx.lineTo(W, gy); ctx.fill();
  ctx.fillStyle = '#6fbf57';
  ctx.beginPath(); ctx.moveTo(0, gy);
  for (let x = 0; x <= W; x += 20) ctx.lineTo(x, gy - 45 - Math.sin(x / 90 + 1) * 18);
  ctx.lineTo(W, gy); ctx.fill();
}
function tree(x, base, s) {
  ctx.fillStyle = '#8a5a2b'; ctx.fillRect(x - 6 * s, base - 50 * s, 12 * s, 50 * s);
  ctx.fillStyle = '#3fae49';
  ctx.beginPath(); ctx.arc(x, base - 70 * s, 30 * s, 0, Math.PI * 2); ctx.arc(x - 22 * s, base - 52 * s, 22 * s, 0, Math.PI * 2); ctx.arc(x + 22 * s, base - 52 * s, 22 * s, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#5cc85a'; ctx.beginPath(); ctx.arc(x - 8 * s, base - 78 * s, 14 * s, 0, Math.PI * 2); ctx.fill();
}
function drawGround() {
  const W = VW(), H = VH(), gy = GROUND();
  ctx.fillStyle = '#9a6636'; ctx.fillRect(0, gy + 12, W, H - gy);
  ctx.fillStyle = '#7a4d24'; for (let x = 0; x < W; x += 48) { ctx.fillRect(x + 8, gy + 30, 18, 6); ctx.fillRect(x + 26, gy + 48, 14, 5); }
  ctx.fillStyle = '#6cc24a'; ctx.fillRect(0, gy, W, 14);
  ctx.fillStyle = '#8ade5f'; ctx.fillRect(0, gy, W, 5);
  // cobblestone path
  ctx.fillStyle = '#cfc3a8'; ctx.fillRect(0, gy + 4, W, 9);
  ctx.strokeStyle = '#a89a7e'; ctx.lineWidth = 1.5;
  for (let x = 0; x < W; x += 22) { ctx.strokeRect(x + ((Math.floor(x / 22) % 2) * 4), gy + 4, 18, 9); }
}
function sign(x, y, label, w) {
  ctx.fillStyle = '#7a4d24'; ctx.fillRect(x - 3, y, 6, 40);
  ctx.fillStyle = '#c89050'; rr(x - w / 2, y - 24, w, 26, 5); ctx.fill();
  ctx.strokeStyle = '#5a3414'; ctx.lineWidth = 2; ctx.stroke();
  txt(label, x, y - 6, 13, '#3b2208', 'center', true);
}
function lantern(x, base) {
  ctx.fillStyle = '#4a3320'; ctx.fillRect(x - 2, base - 70, 4, 70);
  ctx.fillRect(x - 2, base - 72, 18, 4);
  const fl = 0.7 + 0.3 * Math.sin(time * 6 + x);
  ctx.fillStyle = 'rgba(255,210,90,' + (0.25 * fl) + ')'; ctx.beginPath(); ctx.arc(x + 14, base - 60, 16, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#ffd35a'; rr(x + 9, base - 68, 11, 15, 3); ctx.fill();
  ctx.strokeStyle = '#4a3320'; ctx.lineWidth = 1.5; ctx.stroke();
}
function house(x, base, w, h, wall, roof, label) {
  const x0 = x - w / 2;
  // wall
  ctx.fillStyle = wall; rr(x0, base - h, w, h, 4); ctx.fill();
  ctx.strokeStyle = '#5a3414'; ctx.lineWidth = 3; ctx.stroke();
  // timber
  ctx.fillStyle = '#8a5a2b'; ctx.fillRect(x0, base - h, 6, h); ctx.fillRect(x0 + w - 6, base - h, 6, h);
  // roof
  ctx.fillStyle = roof; ctx.beginPath(); ctx.moveTo(x0 - 12, base - h); ctx.lineTo(x, base - h - 46); ctx.lineTo(x0 + w + 12, base - h); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = '#3b2208'; ctx.lineWidth = 3; ctx.stroke();
  // door
  ctx.fillStyle = '#7a4d24'; rr(x - 13, base - 40, 26, 40, 8); ctx.fill();
  ctx.fillStyle = '#ffd35a'; ctx.beginPath(); ctx.arc(x + 7, base - 20, 2.5, 0, Math.PI * 2); ctx.fill();
  // windows
  for (const s of [-1, 1]) { ctx.fillStyle = '#bfe9ff'; ctx.fillRect(x + s * 36 - 10, base - h + 18, 20, 18); ctx.strokeStyle = '#5a3414'; ctx.lineWidth = 2; ctx.strokeRect(x + s * 36 - 10, base - h + 18, 20, 18); }
  if (false && label) { ctx.fillStyle = '#fff4d6'; rr(x - 46, base - h - 2, 92, 18, 4); ctx.fill(); txt(label, x, base - h + 12, 12, '#5a3414', 'center', true); }
}
function stall(x, base) {
  const w = 120;
  ctx.fillStyle = '#a86b36'; ctx.fillRect(x - w / 2, base - 44, w, 44);
  ctx.strokeStyle = '#5a3414'; ctx.lineWidth = 3; ctx.strokeRect(x - w / 2, base - 44, w, 44);
  ctx.fillStyle = '#7a4d24'; ctx.fillRect(x - w / 2 - 4, base - 50, w + 8, 8);
  // posts + awning stripes
  ctx.fillStyle = '#7a4d24'; ctx.fillRect(x - w / 2 - 2, base - 118, 5, 70); ctx.fillRect(x + w / 2 - 3, base - 118, 5, 70);
  for (let i = 0; i < 8; i++) { ctx.fillStyle = i % 2 ? '#fff4d6' : '#e8554f'; ctx.fillRect(x - w / 2 - 8 + i * ((w + 16) / 8), base - 122, (w + 16) / 8, 22); }
  ctx.fillStyle = '#e8554f'; for (let i = 0; i < 8; i++) { if (i % 2) continue; ctx.beginPath(); ctx.arc(x - w / 2 - 8 + (i + 0.5) * ((w + 16) / 8), base - 100, (w + 16) / 16, 0, Math.PI); ctx.fill(); }
  ctx.fillStyle = '#fff4d6'; for (let i = 0; i < 8; i++) { if (!(i % 2)) continue; ctx.beginPath(); ctx.arc(x - w / 2 - 8 + (i + 0.5) * ((w + 16) / 8), base - 100, (w + 16) / 16, 0, Math.PI); ctx.fill(); }
  // goods on counter
  goldIcon(x - 36, base - 66, 16); goldIcon(x - 22, base - 64, 14);
  ctx.fillStyle = '#ff6b8a'; rr(x + 8, base - 68, 12, 18, 4); ctx.fill();
  ctx.fillStyle = '#4fd6ff'; rr(x + 26, base - 66, 12, 16, 3); ctx.fill();
}
function portal(x, base) {
  // stone cave gate
  ctx.fillStyle = '#8d8aa0'; ctx.beginPath(); ctx.moveTo(x - 52, base); ctx.lineTo(x - 52, base - 70); ctx.arc(x, base - 70, 52, Math.PI, 0); ctx.lineTo(x + 52, base); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = '#4b4860'; ctx.lineWidth = 4; ctx.stroke();
  const pulse = 0.6 + 0.4 * Math.sin(time * 3);
  const g = ctx.createRadialGradient(x, base - 50, 6, x, base - 50, 46);
  g.addColorStop(0, 'rgba(200,255,255,0.95)'); g.addColorStop(0.5, 'rgba(90,200,255,' + (0.8 * pulse + 0.1) + ')'); g.addColorStop(1, 'rgba(110,60,220,0.9)');
  ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(x - 34, base); ctx.lineTo(x - 34, base - 68); ctx.arc(x, base - 68, 34, Math.PI, 0); ctx.lineTo(x + 34, base); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(160,240,255,' + pulse + ')'; ctx.lineWidth = 3;
  for (let i = 0; i < 3; i++) { const a = time * 2 + i * 2.1; ctx.beginPath(); ctx.arc(x + Math.cos(a) * 14, base - 55 + Math.sin(a) * 20, 4 + i, 0, Math.PI * 2); ctx.stroke(); }
}

function drawNpc(n, base) {
  const x = npcX(n);
  const bob = Math.sin(time * 3 + n.fx * 20) * 3;
  if (n.id !== 'portal') {
    ctx.fillStyle = 'rgba(0,0,0,0.35)'; ctx.beginPath(); ctx.ellipse(x, base + 2, 24, 5, 0, 0, Math.PI * 2); ctx.fill();
    drawNpcChar(n, x, base, bob * 0.6, npcX(n) < hp.x ? -1 : 1);
  }
  // nameplate
  const label = n.name;
  ctx.font = 'bold 13px ' + FONT;
  const w = ctx.measureText(label).width + 16;
  const ny = base - (n.id === 'portal' ? 160 : 172);
  const ncol = NEON[n.id].col;
  ctx.fillStyle = 'rgba(10,6,24,0.82)'; rr(x - w / 2, ny - 15, w, 20, 6); ctx.fill();
  neonRect(x - w / 2, ny - 15, w, 20, 6, ncol, 1.5);
  txt(label, x, ny, 13, '#f4f0ff', 'center', true);
  return ny;
}

function drawPrompt(n, base) {
  const x = npcX(n);
  const bob = Math.sin(time * 5) * 3;
  const label = (G.touchMode ? 'Tap ' : '[E] ') + n.prompt;
  ctx.font = 'bold 15px ' + FONT;
  const w = ctx.measureText(label).width + 20;
  const y = base - (n.id === 'portal' ? 188 : 200) + bob;
  const pcol = NEON[n.id].col;
  ctx.fillStyle = 'rgba(10,6,24,0.92)'; rr(x - w / 2, y - 20, w, 26, 8); ctx.fill();
  neonRect(x - w / 2, y - 20, w, 26, 8, pcol, 2);
  ctx.beginPath(); ctx.moveTo(x - 6, y + 6); ctx.lineTo(x + 6, y + 6); ctx.lineTo(x, y + 13); ctx.closePath(); ctx.fillStyle = 'rgba(10,6,24,0.92)'; ctx.fill();
  txt(label, x, y - 2, 15, '#ffffff', 'center', true);
}

function drawHubPlayer() {
  const p = hp;
  for (const t of trail) { ctx.globalAlpha = Math.max(0, t.life / 0.6); ctx.fillStyle = t.c; ctx.beginPath(); ctx.arc(t.x, t.y, 3.5, 0, Math.PI * 2); ctx.fill(); }
  ctx.globalAlpha = 1;
  ctx.fillStyle = 'rgba(0,0,0,0.18)'; ctx.beginPath(); ctx.ellipse(p.x + p.w / 2, GROUND() + 2, 20, 5, 0, 0, Math.PI * 2); ctx.fill();
  const size = 64 * PS;
  const outfit = equippedOutfit();
  if (p.dashTimer > 0) {
    for (let i = 1; i <= 3; i++) { drawSkinned(ctx, 'p_jump', outfit, p.x + p.w / 2 - size / 2 - p.dashDir * i * 14, p.y + p.h - size + 4 * PS, size, p.facing < 0, 0.3 / i * 1.5); }
  }
  drawSkinned(ctx, spriteKey(p), outfit, p.x + p.w / 2 - size / 2, p.y + p.h - size + 4 * PS, size, p.facing < 0);  if (window.Inventory && Inventory.drawGearOnSprite) Inventory.drawGearOnSprite(ctx, p.x + p.w / 2 - size / 2, p.y + p.h - size + 4 * PS, size, p.facing < 0, { weapon: true }); // [GEARVIS]
}

function drawTouch() {
  if (!G.touchMode || modal) return;
  const t = G.touch, si = G.safeIns();
  ctx.save(); ctx.globalAlpha = 0.55;
  const a = t.joyId !== null;
  const ox = a ? t.joyOX : 120 + si.l, oy = a ? t.joyOY : VH() - 110 - si.b;
  ctx.fillStyle = 'rgba(255,255,255,0.25)'; ctx.beginPath(); ctx.arc(ox, oy, 62, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.7)'; ctx.lineWidth = 3; ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,0.65)'; ctx.beginPath(); ctx.arc(ox + Math.max(-60, Math.min(60, t.joyDX)), oy + Math.max(-30, Math.min(30, t.joyDY)) * 0.5, 28, 0, Math.PI * 2); ctx.fill();
  for (const [name, label, col] of [['jump', 'JUMP', 'rgba(90,170,255,0.8)'], ['dash', 'DASH', 'rgba(255,170,60,0.8)']]) {
    const b = t.buttons[name];
    ctx.globalAlpha = b.held ? 0.9 : 0.65;
    ctx.fillStyle = col; ctx.beginPath(); ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.8)'; ctx.lineWidth = 3; ctx.stroke();
    ctx.globalAlpha = 1; txt(label, b.x, b.y + 6, name === 'jump' ? 18 : 15, '#fff', 'center', true);
  }
  ctx.restore();
}

function drawHud() {
  const si = G.safeIns();
  ctx.fillStyle = 'rgba(60,36,12,0.7)'; rr(VW() / 2 - 110 + si.l * 0, 12 + si.t, 220, 34, 10); ctx.fill();
  txt('VILLAGE HUB', VW() / 2, 36 + si.t, 20, '#ffe9a8', 'center', true);
  // Gold counter top-right
  const gx = VW() - 170 - si.r, gy = 12 + si.t;
  ctx.fillStyle = 'rgba(60,36,12,0.7)'; rr(gx, gy, 156, 34, 10); ctx.fill();
  goldIcon(gx + 8, gy + 5, 24);
  txt('Gold: ' + gold(), gx + 40, gy + 24, 18, '#ffe27a', 'left', true);
  if (!G.touchMode) txt('Move WASD / Arrows   Click to walk   Talk E / Enter', 16 + si.l, VH() - 12 - si.b, 13, '#cfc6ff', 'left', true);
  if (toastT > 0) {
    ctx.globalAlpha = Math.min(1, toastT * 2);
    ctx.font = 'bold 17px ' + FONT;
    const w = ctx.measureText(toastMsg).width + 36;
    ctx.fillStyle = 'rgba(40,26,12,0.85)'; rr(VW() / 2 - w / 2, 56 + si.t, w, 32, 9); ctx.fill();
    txt(toastMsg, VW() / 2, 78 + si.t, 17, toastCol, 'center', true);
    ctx.globalAlpha = 1;
  }
}

// ------------------------------------------------------------------ modals
function modalRect() {
  const si = G.safeIns();
  const w = Math.min(VW() - 40 - si.l - si.r, 760), h = VH() - 30 - si.t - si.b;
  return { x: (VW() - w) / 2, y: (VH() - h) / 2, w, h };
}
function drawModalFrame(title, sub) {
  const m = modalRect();
  ctx.fillStyle = 'rgba(10,8,18,0.55)'; ctx.fillRect(0, 0, VW(), VH());
  ctx.fillStyle = '#fff4d6'; rr(m.x, m.y, m.w, m.h, 16); ctx.fill();
  ctx.strokeStyle = '#7a4d24'; ctx.lineWidth = 5; ctx.stroke();
  ctx.fillStyle = '#c89050'; rr(m.x + 6, m.y + 6, m.w - 12, 46, 12); ctx.fill();
  txt(title, m.x + 20, m.y + 37, 24, '#3b2208', 'left', true);
  if (sub) txt(sub, m.x + 22 + ctx.measureText(title).width * 1.35, m.y + 36, 14, '#5a3414', 'left');
  goldIcon(m.x + m.w - 190, m.y + 15, 26);
  txt('Gold: ' + gold(), m.x + m.w - 158, m.y + 36, 18, '#3b2208', 'left', true);
  // close X
  const cx = m.x + m.w - 44, cy = m.y + 12;
  G.uiButtons.push({ x: cx, y: cy, w: 34, h: 34, action: closeModal });
  ctx.fillStyle = '#e8554f'; rr(cx, cy, 34, 34, 8); ctx.fill();
  txt('X', cx + 17, cy + 24, 20, '#fff', 'center', true);
  return m;
}
function rowBg(x, y, w, h, col) { ctx.fillStyle = col || '#fffdf4'; rr(x, y, w, h, 10); ctx.fill(); ctx.strokeStyle = '#d8b77a'; ctx.lineWidth = 2; ctx.stroke(); }

function drawUpgradeRows(m, list, top, accent) {
  const rh = 62, x = m.x + 16, w = m.w - 32;
  list.forEach((u, i) => {
    const y = top + i * (rh + 8);
    const r = meta()[u.key] || 0, c = cost(u), maxed = r >= u.max, afford = !maxed && gold() >= c;
    rowBg(x, y, w, rh);
    txt(u.name, x + 14, y + 26, 19, '#3b2208', 'left', true);
    txt(u.desc, x + 14, y + 48, 14, '#6b4a22', 'left');
    txt(rankLabel(u), x + w - 250, y + 36, 15, accent || '#3f7d3a', 'right', true);
    // pips
    for (let k = 0; k < u.max; k++) { ctx.fillStyle = k < r ? '#f2b233' : '#e2d3b0'; ctx.beginPath(); ctx.arc(x + w - 232 + k * 12, y + 31, 4, 0, Math.PI * 2); ctx.fill(); }
    btn(maxed ? 'MAX' : 'Buy  ' + c + ' Gold', x + w - 160, y + 12, 148, 38, () => {
      if ((meta()[u.key] || 0) >= u.max) return;
      if (!spend(cost(u))) { toast('Not enough Gold', '#ff8a8a'); return; }
      meta()[u.key] = (meta()[u.key] || 0) + 1; G.saveMeta(); beep(990); toast(u.name + ' upgraded!', '#9dffbe');
    }, afford ? '#3f9d5a' : '#8a8478', maxed);
  });
  return top + list.length * (rh + 8);
}

function outfitAction(o) {
  const owned = ownedList('hubOutfits', 'classic');
  if (o.group === 'milestone') {
    if (!outfitUnlocked(o, owned)) { toast('Clear Floor ' + o.floor + ' to unlock ' + o.name, '#ffd98a'); return; }
    meta().hubOutfit = o.id; G.saveMeta(); beep(880); return;
  }
  buyOrEquip('hubOutfits', 'hubOutfit', o, 'classic');
}
function drawOutfitCard(o, cx, y, cw, owned, eq) {
  const ch = 124;
  const unlocked = outfitUnlocked(o, owned), on = eq === o.id && unlocked;
  rowBg(cx, y, cw, ch, on ? '#e3f7d8' : unlocked ? '#fffdf4' : '#ece4d0');
  ctx.save(); ctx.beginPath(); ctx.rect(cx + 2, y + 2, cw - 4, 66); ctx.clip();
  drawSkinned(ctx, 'p_idle', o, cx + cw / 2 - 32, y - 2, 64, false, unlocked ? 1 : 0.45);
  ctx.restore();
  ctx.font = 'bold 12px ' + FONT;
  let nm = o.name;
  if (ctx.measureText(nm).width > cw - 8) { ctx.font = 'bold 11px ' + FONT; }
  txt(nm, cx + cw / 2, y + 80, ctx.measureText(nm).width > cw - 8 ? 10 : 12, '#3b2208', 'center', true);
  let label, col, dis = false;
  if (on) { label = 'Equipped'; col = '#8a8478'; dis = true; }
  else if (o.group === 'milestone') {
    if (unlocked) { label = 'Equip'; col = '#3d6fd8'; }
    else { label = 'Clear Floor ' + o.floor; col = '#6b6577'; }
  } else if (unlocked) { label = 'Equip'; col = '#3d6fd8'; }
  else { label = o.price + ' Gold'; col = gold() >= o.price ? '#3f9d5a' : '#8a8478'; }
  if (o.group === 'milestone' && !unlocked) txt('Best: Floor ' + (meta().bestFloor | 0), cx + cw / 2, y + 92, 10, '#8a5a2b', 'center');
  btn(label, cx + 6, y + 94, cw - 12, 26, () => outfitAction(o), col, dis);
  if (!unlocked && o.group === 'milestone') { // lock badge
    ctx.fillStyle = '#5a4a30'; c_lock(cx + cw - 16, y + 14);
  }
}
function c_lock(x, y) {
  ctx.save(); ctx.fillStyle = '#5a4a30'; rr(x - 7, y - 2, 14, 11, 2); ctx.fill();
  ctx.strokeStyle = '#5a4a30'; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.arc(x, y - 3, 4.5, Math.PI, 0); ctx.stroke();
  ctx.fillStyle = '#ffd98a'; ctx.fillRect(x - 1.5, y + 2, 3, 4); ctx.restore();
}
function drawCosmetics(m, top) {
  const x = m.x + 16, w = m.w - 32;
  const owned = ownedList('hubOutfits', 'classic'), ownedT = ownedList('hubTrails', 'none');
  const eq = meta().hubOutfit || 'classic', eqT = meta().hubTrail || 'none';
  const viewTop = top, viewBot = m.y + m.h - 12, viewH = viewBot - viewTop;
  ctx.save();
  ctx.beginPath(); ctx.rect(m.x + 4, viewTop, m.w - 8, viewH); ctx.clip();
  const cols = 5, gap = 8, cw = (w - (cols - 1) * gap) / cols, ch = 124, rg = 10;
  const groups = [
    ['Hero Outfits', OUTFITS.filter(o => !o.group)],
    ['Bonus Skins', OUTFITS.filter(o => o.group === 'bonus')],
    ['Boss-Slayer Milestone Skins', OUTFITS.filter(o => o.group === 'milestone')],
  ];
  let y = viewTop + 4 - scroll;
  for (const [title, list] of groups) {
    txt(title, x + 4, y + 16, 17, '#3b2208', 'left', true);
    y += 24;
    list.forEach((o, i) => {
      const cx = x + (i % cols) * (cw + gap), cy = y + Math.floor(i / cols) * (ch + rg);
      if (cy + ch > viewTop - 5 && cy < viewBot + 5) drawOutfitCard(o, cx, cy, cw, owned, eq);
    });
    y += Math.ceil(list.length / cols) * (ch + rg) + 6;
  }
  txt('Trails & Auras', x + 4, y + 16, 17, '#3b2208', 'left', true);
  y += 24;
  const tw = cw;
  TRAILS.forEach((t, i) => {
    const cx = x + i * (tw + 8);
    const has = ownedT.includes(t.id), on = eqT === t.id;
    rowBg(cx, y, tw, 96, on ? '#e3f7d8' : '#fffdf4');
    const cols2 = t.colors || ['#d8cdb0'];
    for (let k = 0; k < 6; k++) { ctx.fillStyle = cols2[k % cols2.length]; ctx.beginPath(); ctx.arc(cx + tw / 2 - 25 + k * 10, y + 30 + Math.sin(time * 4 + k) * 6, 5, 0, Math.PI * 2); ctx.fill(); }
    txt(t.name, cx + tw / 2, y + 58, 12, '#3b2208', 'center', true);
    btn(on ? 'Equipped' : has ? 'Equip' : t.price + ' Gold', cx + 6, y + 62, tw - 12, 28, () => buyOrEquip('hubTrails', 'hubTrail', t, 'none'), on ? '#8a8478' : has ? '#3d6fd8' : (gold() >= t.price ? '#3f9d5a' : '#8a8478'), on);
  });
  y += 100;
  ctx.restore();
  const contentH = (y + scroll) - viewTop;
  scrollMax = Math.max(0, contentH - viewH);
  scroll = Math.min(scroll, scrollMax);
  if (scrollMax > 0) {
    const bh = Math.max(30, viewH * viewH / contentH);
    ctx.fillStyle = 'rgba(122,77,36,0.5)'; rr(m.x + m.w - 12, viewTop + (viewH - bh) * scroll / scrollMax, 5, bh, 3); ctx.fill();
    if (scroll < scrollMax - 1) txt('scroll for more', m.x + m.w / 2, m.y + m.h - 2, 0.1, 'rgba(0,0,0,0)', 'center');
  }
}
function buyOrEquip(listKey, eqKey, o, base) {
  const owned = ownedList(listKey, base);
  if (!owned.includes(o.id)) {
    if (!spend(o.price)) { toast('Not enough Gold', '#ff8a8a'); return; }
    owned.push(o.id); beep(990); toast('Unlocked ' + o.name + '!', '#9dffbe');
  }
  meta()[listKey] = owned; meta()[eqKey] = o.id; G.saveMeta();
}

function drawElder(m, top) {
  const x = m.x + 20, w = m.w - 40;
  rowBg(x, top, w, 96, '#fffdf4');
  txt('Elder Odo says:', x + 14, top + 26, 16, '#6b4a22', 'left', true);
  txt('"' + TIPS[tipIdx] + '"', x + 14, top + 58, 18, '#3b2208', 'left', true);
  btn('Next Tip', x + w - 130, top + 54, 116, 34, () => { tipIdx = (tipIdx + 1) % TIPS.length; }, '#3d6fd8');
  const sy = top + 110;
  txt('Your Records', x + 4, sy + 18, 18, '#3b2208', 'left', true);
  const stats = [['Best Floor', meta().bestFloor | 0], ['Total Gold', gold()], ['Runs', meta().runs | 0], ['Total Kills', meta().totalKills | 0]];
  const cw = (w - 3 * 10) / 4;
  stats.forEach((s, i) => {
    const cx = x + i * (cw + 10);
    rowBg(cx, sy + 28, cw, 80, '#fff8e3');
    txt(String(s[1]), cx + cw / 2, sy + 72, 28, s[0] === 'Total Gold' ? '#c8901a' : '#3b2208', 'center', true);
    txt(s[0], cx + cw / 2, sy + 96, 14, '#6b4a22', 'center', true);
  });
  txt('Tip ' + (tipIdx + 1) + ' / ' + TIPS.length, x + 4, sy + 132, 13, '#6b4a22', 'left');
}

function itemIcon(it, x, y, s) {
  ctx.fillStyle = '#f1e4c4'; rr(x, y, s, s, 8); ctx.fill();
  ctx.strokeStyle = it.consumable ? '#b8a27a' : TIER_COL[it.tier]; ctx.lineWidth = 3; ctx.stroke();
  if (it.type === 'weapon') {
    const img = { blade: 'saw', bomb: 'bomb' }[it.kind];
    if (!(img && G.drawImg(img, x + 6, y + 6, s - 12, s - 12))) {
      ctx.fillStyle = TIER_COL[it.tier]; ctx.beginPath(); ctx.arc(x + s / 2, y + s / 2, s * 0.28, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#3b2208'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(x + s * 0.3, y + s * 0.7); ctx.lineTo(x + s * 0.7, y + s * 0.3); ctx.stroke();
    }
  } else if (it.consumable) {
    const col = { health: '#ff6b8a', shield: '#4fd6ff', elixir: '#ffb347' }[it.kind] || '#ff6b8a';
    ctx.fillStyle = col; rr(x + s * 0.3, y + s * 0.28, s * 0.4, s * 0.5, 5); ctx.fill();
    ctx.fillStyle = '#8a5a2b'; ctx.fillRect(x + s * 0.4, y + s * 0.16, s * 0.2, s * 0.14);
  } else {
    ctx.fillStyle = TIER_COL[it.tier];
    if (it.kind === 'ring') { ctx.lineWidth = 5; ctx.strokeStyle = TIER_COL[it.tier]; ctx.beginPath(); ctx.arc(x + s / 2, y + s / 2 + 2, s * 0.22, 0, Math.PI * 2); ctx.stroke(); }
    else if (it.kind === 'helmet') { ctx.beginPath(); ctx.arc(x + s / 2, y + s * 0.55, s * 0.26, Math.PI, 0); ctx.closePath(); ctx.fill(); }
    else { rr(x + s * 0.28, y + s * 0.25, s * 0.44, s * 0.5, 4); ctx.fill(); }
  }
}

function drawMerchant(m, top) {
  const x = m.x + 16, w = m.w - 32;
  // tabs
  const tabW = 200;
  btn('Buy (Random Stock)', x, top, tabW, 36, () => { modalTab = 'buy'; scroll = 0; }, modalTab === 'buy' ? '#3f9d5a' : '#a08a62');
  btn('Sell (Your Loot)', x + tabW + 10, top, tabW, 36, () => { modalTab = 'sell'; scroll = 0; }, modalTab === 'sell' ? '#3f9d5a' : '#a08a62');
  const listTop = top + 46;
  const listBottom = m.y + m.h - 14;
  const viewH = listBottom - listTop;
  ctx.save();
  ctx.beginPath(); ctx.rect(m.x + 4, listTop, m.w - 8, viewH); ctx.clip();
  const rh = 58;
  let rows = [];
  if (modalTab === 'buy') {
    if (!stock) rollStock();
    rows = stock;
  } else rows = sellableList();
  if (modalTab === 'sell') {
    const total = rows.reduce((a, r) => a + r.value * r.count, 0);
    txt(rows.length ? rows.length + ' item' + (rows.length === 1 ? '' : 's') + ' to sell' : '', x + 4, listTop + 22 - scroll, 15, '#3b2208', 'left', true);
    txt('Saved between runs  -  your starter Saw is never sold', x + 150, listTop + 22 - scroll, 13, '#6b4a22', 'left');
    btn('Sell All  (+' + total + ' Gold)', x + w - 210, listTop - scroll, 210, 32, () => sellAll(), rows.length ? '#c8762a' : '#8a8478', !rows.length);
  } else {
    txt('Fresh stock every visit', x + 4, listTop + 22 - scroll, 15, '#3b2208', 'left', true);
    btn('Restock for 10 Gold', x + w - 210, listTop - scroll, 210, 32, () => { if (!spend(10)) { toast('Not enough Gold', '#ff8a8a'); return; } rollStock(); beep(700); toast('New stock rolled in!', '#9dffbe'); }, gold() >= 10 ? '#3d6fd8' : '#8a8478');
  }
  let y = listTop + 40 - scroll;
  if (modalTab === 'sell' && !rows.length) { txt('No loot to sell yet. Bring back gear and weapons from the Depths!', x + w / 2, y + 40, 16, '#6b4a22', 'center'); }
  rows.forEach((it) => {
    rowBg(x, y, w, rh - 6, it.sold ? '#ece4d0' : '#fffdf4');
    itemIcon(it, x + 6, y + 5, rh - 16);
    txt(it.name, x + rh - 2, y + 22, 16, '#3b2208', 'left', true);
    const tierTxt = it.consumable ? 'Consumable' : it.rarity + '  -  ' + it.slot;
    txt(it.consumable ? 'Consumable' : tierTxt, x + rh - 2, y + 42, 13, it.consumable ? '#6b4a22' : TIER_COL[it.tier] === '#e2e8f0' ? '#6b7280' : TIER_COL[it.tier], 'left', true);
    if (modalTab === 'buy') {
      txt(it.price + ' Gold', x + w - 270, y + 33, 16, '#a8741a', 'right', true);
      btn(it.sold ? 'Sold' : 'Buy', x + w - 130, y + 9, 118, 34, () => buyStock(it), it.sold ? '#8a8478' : gold() >= it.price ? '#3f9d5a' : '#8a8478', it.sold);
    } else {
      txt(it.value * it.count + ' Gold', x + w - 270, y + 33, 16, '#a8741a', 'right', true);
      btn('Sell', x + w - 130, y + 9, 118, 34, () => sellOne(it), '#c8762a');
      if (it.equipped) txt('Equipped', x + w - 150, y + 33, 13, '#2f7d4a', 'right', true); // [LOOT]
    }
    y += rh;
  });
  ctx.restore();
  const contentH = 40 + Math.max(1, rows.length) * rh;
  scrollMax = Math.max(0, contentH - viewH);
  scroll = Math.min(scroll, scrollMax);
  if (scrollMax > 0) {
    const bh = Math.max(30, viewH * viewH / contentH);
    ctx.fillStyle = 'rgba(122,77,36,0.5)'; rr(m.x + m.w - 12, listTop + (viewH - bh) * scroll / scrollMax, 5, bh, 3); ctx.fill();
  }
}
function buyStock(it) {
  if (it.sold) return;
  if (!spend(it.price)) { toast('Not enough Gold', '#ff8a8a'); return; }
  it.sold = !it.consumable; // consumables stay in stock
  const list = readPurchases();
  const rec = { id: 'p' + Date.now() + Math.random().toString(36).slice(2, 6), type: it.type, kind: it.kind, tier: it.tier, name: it.name, slot: it.slot, rarity: it.rarity, consumable: !!it.consumable };
  list.push(rec); writeJSON(BUY_KEY, list);
  // [MERGE] purchases are delivered by Inventory.onNewRun() at the start of the next run (reads + clears swarm_depths_hub_purchases)
  beep(1040); toast('Bought ' + it.name + ' for ' + it.price + ' Gold!', '#9dffbe');
}
function sellOne(it) {
  removeSold(it);
  addGold(it.value * it.count);
  beep(1200); toast('Sold ' + it.name + ' for ' + it.value * it.count + ' Gold!', '#ffe27a');
}
function sellAll() {
  const rows = sellableList(); if (!rows.length) return;
  const total = rows.reduce((a, r) => a + r.value * r.count, 0);
  for (let i = rows.length - 1; i >= 0; i--) removeSold(rows[i]);
  addGold(total);
  beep(1300); toast('Sold ' + rows.length + ' items for ' + total + ' Gold!', '#ffe27a');
}

function drawModal() {
  const n = NPCS.find(x => x.id === modal);
  const titles = { blacksmith: 'Blacksmith  -  Weapon Upgrades', trainer: 'Trainer  -  Stat Boosts', tailor: 'Tailor  -  Cosmetics', elder: 'Quest Giver  -  Guild Quests', merchant: 'Merchant  -  Shop' };
  const m = drawModalFrame(titles[modal] || n.name);
  const top = m.y + 62;
  if (modal === 'blacksmith') drawUpgradeRows(m, SMITH, top, '#b8551a');
  else if (modal === 'trainer') drawUpgradeRows(m, TRAINER, top, '#3f7d3a');
  else if (modal === 'tailor') drawCosmetics(m, top);
  else if (modal === 'elder') drawQuests(m, top);
  else if (modal === 'merchant') drawMerchant(m, top);
}


// ================================================================== NEON ABYSS HUB ART
const NEON = {
  blacksmith: { sign: 'FORGE', col: '#ff8a2a' },
  trainer:    { sign: 'TRAIN', col: '#5dff7a' },
  tailor:     { sign: 'SKINS', col: '#ff5fd2' },
  elder:      { sign: 'QUESTS',  col: '#4fe3ff' },
  merchant:   { sign: 'SHOP',  col: '#ffd23f' },
  portal:     { sign: 'ABYSS', col: '#c86bff' },
};
function neonText(s, x, y, size, col, blur) {
  ctx.save(); ctx.font = 'bold ' + size + 'px ' + FONT; ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
  ctx.shadowColor = col; ctx.shadowBlur = blur == null ? 16 : blur; ctx.fillStyle = col;
  ctx.fillText(s, x, y); ctx.fillText(s, x, y);
  ctx.shadowBlur = 4; ctx.fillStyle = '#ffffff'; ctx.globalAlpha = 0.85; ctx.fillText(s, x, y);
  ctx.restore();
}
function neonRect(x, y, w, h, r, col, lw) {
  ctx.save(); ctx.shadowColor = col; ctx.shadowBlur = 14; ctx.strokeStyle = col; ctx.lineWidth = lw || 2.5;
  rr(x, y, w, h, r); ctx.stroke(); ctx.restore();
}
function neonSign(x, y, label, col, w) {
  const flick = (Math.sin(time * 13 + x) > -0.92) ? 1 : 0.45;
  ctx.save(); ctx.globalAlpha = flick;
  ctx.fillStyle = 'rgba(12,8,26,0.92)'; rr(x - w / 2, y - 17, w, 32, 7); ctx.fill();
  neonRect(x - w / 2, y - 17, w, 32, 7, col, 2.5);
  neonText(label, x, y + 6, 18, col);
  ctx.restore();
  ctx.strokeStyle = '#3a3358'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(x - w / 2 + 10, y - 17); ctx.lineTo(x - w / 2 + 10, y - 40); ctx.moveTo(x + w / 2 - 10, y - 17); ctx.lineTo(x + w / 2 - 10, y - 40); ctx.stroke();
}
function drawNeonBackdrop() {
  const W = VW(), H = VH(), base = GROUND();
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, '#07051a'); g.addColorStop(0.45, '#150d33'); g.addColorStop(0.8, '#221245'); g.addColorStop(1, '#120a26');
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = 'rgba(70,40,120,0.18)';
  for (let i = 0; i < 26; i++) { const x = (i * 97) % W, y = 40 + ((i * 53) % 220); ctx.beginPath(); ctx.ellipse(x, y, 50 + (i % 4) * 14, 22 + (i % 3) * 8, 0, 0, Math.PI * 2); ctx.fill(); }
  ctx.fillStyle = '#0c0820';
  for (let x = -20; x < W + 40; x += 70) { const h = 40 + ((x * 7) % 50 + 50) % 50; ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x + 22, 0); ctx.lineTo(x + 11, h); ctx.closePath(); ctx.fill(); }
  const archBase = base - 20;
  for (let i = -1; i < W / 190 + 1; i++) {
    const x = i * 190 + 20;
    ctx.fillStyle = '#1b1340';
    ctx.fillRect(x, 120, 26, archBase - 120); ctx.fillRect(x + 164, 120, 26, archBase - 120);
    ctx.beginPath(); ctx.moveTo(x, 130); ctx.lineTo(x, 110); ctx.arc(x + 95, 110, 95, Math.PI, 0); ctx.lineTo(x + 190, 130); ctx.lineTo(x + 164, 130); ctx.arc(x + 95, 110, 69, 0, Math.PI, true); ctx.lineTo(x + 26, 130); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#261a55'; ctx.fillRect(x + 4, 130, 4, archBase - 130); ctx.fillRect(x + 168, 130, 4, archBase - 130);
    const col = i % 2 ? '#ff4fd8' : '#33e6ff';
    ctx.save(); ctx.globalAlpha = 0.55; ctx.shadowColor = col; ctx.shadowBlur = 10; ctx.strokeStyle = col; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(x + 95, 110, 69, Math.PI, 0); ctx.stroke(); ctx.restore();
  }
  ctx.save(); ctx.globalAlpha = 0.35; ctx.strokeStyle = '#6a4cff'; ctx.lineWidth = 1.5;
  for (let x = 40; x < W; x += 190) { ctx.beginPath(); ctx.moveTo(x, base - 190); ctx.lineTo(x + 40, base - 190); ctx.lineTo(x + 50, base - 175); ctx.lineTo(x + 110, base - 175); ctx.stroke(); }
  ctx.restore();
  for (let row = 0; row < 2; row++) {
    const y0 = 26 + row * 22;
    ctx.strokeStyle = '#2a2348'; ctx.lineWidth = 2;
    ctx.beginPath();
    for (let x = 0; x <= W; x += 8) { const y = y0 + Math.sin((x / W) * Math.PI * 4 + row) * 10 + 10; if (x === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y); }
    ctx.stroke();
    for (let x = 20; x < W; x += 46) {
      const y = y0 + Math.sin((x / W) * Math.PI * 4 + row) * 10 + 10;
      const cols = ['#ffd36b', '#ff5fd2', '#4fe3ff', '#7dff9a'];
      const col = cols[(Math.floor(x / 46) + row) % 4];
      const tw = 0.75 + 0.25 * Math.sin(time * 3 + x * 0.1);
      ctx.strokeStyle = '#2a2348'; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, y + 8); ctx.stroke();
      ctx.save(); ctx.globalAlpha = tw; ctx.shadowColor = col; ctx.shadowBlur = 14; ctx.fillStyle = col; ctx.beginPath(); ctx.arc(x, y + 12, 4.5, 0, Math.PI * 2); ctx.fill(); ctx.restore();
    }
  }
  const beams = [['#ff5fd2', 0.12], ['#4fe3ff', 0.48], ['#ffb347', 0.8]];
  for (const [col, fx] of beams) {
    const sx = W * fx + Math.sin(time * 0.4 + fx * 9) * 30;
    const bg = ctx.createLinearGradient(sx, 0, sx + 120, base);
    bg.addColorStop(0, col + '55'); bg.addColorStop(1, col + '00');
    ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.fillStyle = bg;
    ctx.beginPath(); ctx.moveTo(sx - 14, 0); ctx.lineTo(sx + 14, 0); ctx.lineTo(sx + 150, base); ctx.lineTo(sx + 20, base); ctx.closePath(); ctx.fill(); ctx.restore();
  }
  ctx.save(); ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 40; i++) {
    const sp = 8 + (i % 5) * 4;
    const x = ((i * 137) % W + Math.sin(time * 0.6 + i) * 14 + W) % W;
    const y = base - 20 - (((i * 71) + time * sp) % (base - 40));
    const col = ['#ff5fd2', '#4fe3ff', '#ffd23f', '#8d6bff'][i % 4];
    ctx.globalAlpha = 0.35 + 0.35 * Math.sin(time * 2 + i);
    ctx.fillStyle = col; ctx.shadowColor = col; ctx.shadowBlur = 8;
    ctx.beginPath(); ctx.arc(x, y, 1.6 + (i % 3) * 0.6, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
}
function drawNeonFloor() {
  const W = VW(), H = VH(), base = GROUND();
  const g = ctx.createLinearGradient(0, base, 0, H);
  g.addColorStop(0, '#1c1438'); g.addColorStop(1, '#0a0718');
  ctx.fillStyle = g; ctx.fillRect(0, base, W, H - base);
  ctx.strokeStyle = 'rgba(120,90,200,0.28)'; ctx.lineWidth = 1.5;
  for (let x = 0; x <= W; x += 56) { ctx.beginPath(); ctx.moveTo(x, base); ctx.lineTo(x - 30, H); ctx.stroke(); }
  for (let k = 0; k < 4; k++) { const y = base + 10 + k * k * 5 + k * 6; ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); }
  ctx.save(); ctx.shadowColor = '#7a5cff'; ctx.shadowBlur = 12; ctx.strokeStyle = '#8f74ff'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(0, base); ctx.lineTo(W, base); ctx.stroke(); ctx.restore();
  for (const n of NPCS) {
    const col = NEON[n.id].col, x = npcX(n);
    const rg = ctx.createLinearGradient(0, base, 0, H);
    rg.addColorStop(0, col + '88'); rg.addColorStop(1, col + '00');
    ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.fillStyle = rg;
    ctx.beginPath(); ctx.moveTo(x - 50, base); ctx.lineTo(x + 50, base); ctx.lineTo(x + 70, H); ctx.lineTo(x - 70, H); ctx.closePath(); ctx.fill(); ctx.restore();
  }
}
function boothBack(x, base, col, w) {
  ctx.fillStyle = 'rgba(20,14,44,0.9)'; rr(x - w / 2, base - 150, w, 150, 10); ctx.fill();
  ctx.strokeStyle = '#2e2460'; ctx.lineWidth = 3; ctx.stroke();
  neonRect(x - w / 2 + 5, base - 145, w - 10, 140, 8, col, 1.5);
}
function counter(x, base, col, w, top) {
  ctx.fillStyle = '#1a1333'; rr(x - w / 2, base - 46, w, 46, 5); ctx.fill();
  ctx.fillStyle = top || '#2a2050'; rr(x - w / 2 - 5, base - 52, w + 10, 9, 3); ctx.fill();
  ctx.save(); ctx.shadowColor = col; ctx.shadowBlur = 12; ctx.strokeStyle = col; ctx.lineWidth = 2.5;
  ctx.beginPath(); ctx.moveTo(x - w / 2 + 6, base - 30); ctx.lineTo(x + w / 2 - 6, base - 30); ctx.stroke(); ctx.restore();
  ctx.fillStyle = 'rgba(255,255,255,0.05)'; ctx.fillRect(x - w / 2 + 4, base - 44, w - 8, 10);
}
function drawStation(n, base) {
  const x = npcX(n), col = NEON[n.id].col, w = 128;
  if (n.id === 'portal') { drawRift(x, base); neonSign(x, base - 236, 'ABYSS', col, 92); return; }
  boothBack(x, base, col, w);
  if (n.id === 'blacksmith') {
    ctx.fillStyle = '#2a2050'; ctx.fillRect(x - 54, base - 128, 44, 5);
    for (let i = 0; i < 3; i++) { ctx.save(); ctx.translate(x - 48 + i * 16, base - 112); ctx.rotate(0.2); ctx.fillStyle = '#9aa3b8'; ctx.fillRect(-2, -12, 4, 26); ctx.fillStyle = '#ff8a2a'; ctx.fillRect(-6, 8, 12, 4); ctx.restore(); }
    const fg = ctx.createRadialGradient(x + 36, base - 92, 4, x + 36, base - 92, 30); fg.addColorStop(0, 'rgba(255,170,60,0.9)'); fg.addColorStop(1, 'rgba(255,80,20,0)');
    ctx.fillStyle = fg; ctx.fillRect(x + 4, base - 124, 64, 64);
    ctx.fillStyle = '#0f0a22'; rr(x + 20, base - 112, 34, 40, 6); ctx.fill();
    ctx.fillStyle = '#ff7a1f'; ctx.beginPath(); ctx.arc(x + 37, base - 86, 10 + Math.sin(time * 8) * 2, Math.PI, 0); ctx.fill();
    ctx.fillStyle = '#4b4f66'; ctx.beginPath(); ctx.moveTo(x - 30, base - 52); ctx.lineTo(x + 26, base - 52); ctx.lineTo(x + 34, base - 60); ctx.lineTo(x + 14, base - 64); ctx.lineTo(x + 12, base - 72); ctx.lineTo(x - 20, base - 72); ctx.lineTo(x - 18, base - 62); ctx.closePath(); ctx.fill();
    for (let i = 0; i < 5; i++) { const t = (time * 1.5 + i * 0.2) % 1; ctx.fillStyle = 'rgba(255,' + (180 - i * 20) + ',60,' + (1 - t) + ')'; ctx.fillRect(x - 4 + Math.sin(i * 2 + time * 5) * 14, base - 74 - t * 30, 3, 3); }
  } else if (n.id === 'trainer') {
    ctx.strokeStyle = '#4a4270'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(x - 40, base - 146); ctx.lineTo(x - 40 + Math.sin(time * 2) * 4, base - 118); ctx.stroke();
    ctx.save(); ctx.translate(x - 40, base - 118); ctx.rotate(Math.sin(time * 2) * 0.08);
    ctx.fillStyle = '#b8323c'; rr(-11, 0, 22, 50, 9); ctx.fill(); ctx.fillStyle = '#5dff7a'; ctx.fillRect(-11, 20, 22, 4); ctx.restore();
    ctx.save(); ctx.globalAlpha = 0.75 + 0.15 * Math.sin(time * 5); ctx.fillStyle = 'rgba(60,255,140,0.18)'; rr(x + 8, base - 132, 48, 36, 4); ctx.fill(); neonRect(x + 8, base - 132, 48, 36, 4, '#5dff7a', 1.5); ctx.restore();
    ctx.strokeStyle = '#5dff7a'; ctx.lineWidth = 2; ctx.beginPath(); for (let i = 0; i <= 20; i++) { const px = x + 12 + i * 2, py = base - 114 - Math.sin(i * 0.6 + time * 4) * 8; if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py); } ctx.stroke();
    ctx.fillStyle = '#8a90a8'; ctx.fillRect(x - 20, base - 60, 30, 4); ctx.fillStyle = '#3a3f55'; ctx.fillRect(x - 24, base - 66, 7, 16); ctx.fillRect(x + 7, base - 66, 7, 16);
  } else if (n.id === 'tailor') {
    ctx.save(); ctx.shadowColor = '#ff5fd2'; ctx.shadowBlur = 14; ctx.fillStyle = '#3a2a66'; rr(x + 18, base - 136, 38, 80, 18); ctx.fill(); ctx.strokeStyle = '#ff5fd2'; ctx.lineWidth = 3; ctx.stroke(); ctx.restore();
    const mg = ctx.createLinearGradient(x + 18, base - 130, x + 56, base - 60); mg.addColorStop(0, 'rgba(180,220,255,0.55)'); mg.addColorStop(0.5, 'rgba(255,150,230,0.25)'); mg.addColorStop(1, 'rgba(120,90,220,0.45)');
    ctx.fillStyle = mg; rr(x + 23, base - 131, 28, 70, 14); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.35)'; ctx.beginPath(); ctx.moveTo(x + 28, base - 124); ctx.lineTo(x + 34, base - 124); ctx.lineTo(x + 27, base - 80); ctx.lineTo(x + 24, base - 84); ctx.fill();
    ctx.strokeStyle = '#8a80b8'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(x - 56, base - 124); ctx.lineTo(x + 8, base - 124); ctx.stroke();
    const cols = ['#ff5fd2', '#4fe3ff', '#ffd23f', '#7dff9a'];
    for (let i = 0; i < 4; i++) { const hx = x - 50 + i * 15, sw = Math.sin(time * 2 + i) * 1.5; ctx.strokeStyle = '#cfc8f0'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(hx, base - 124); ctx.lineTo(hx, base - 118); ctx.stroke(); ctx.fillStyle = cols[i]; ctx.beginPath(); ctx.moveTo(hx - 6 + sw, base - 116); ctx.lineTo(hx + 6 + sw, base - 116); ctx.lineTo(hx + 9 + sw, base - 86); ctx.lineTo(hx - 9 + sw, base - 86); ctx.closePath(); ctx.fill(); }
  } else if (n.id === 'elder') {
    for (let s = 0; s < 2; s++) { const sy = base - 128 + s * 30; ctx.fillStyle = '#2a2050'; ctx.fillRect(x - 56, sy + 22, 112, 4);
      for (let i = 0; i < 8; i++) { const bx = x - 52 + i * 14, bh = 14 + ((i * 7 + s * 3) % 8); const bc = ['#4fe3ff', '#ffb347', '#ff5fd2', '#7dff9a'][(i + s) % 4]; ctx.save(); ctx.globalAlpha = 0.9; ctx.shadowColor = bc; ctx.shadowBlur = 6; ctx.fillStyle = bc; rr(bx, sy + 22 - bh, 8, bh, 2); ctx.fill(); ctx.restore(); ctx.fillStyle = '#ddd'; ctx.fillRect(bx + 2, sy + 18 - bh, 4, 4); } }
  } else if (n.id === 'merchant') {
    ctx.save(); ctx.globalAlpha = 0.8; ctx.fillStyle = 'rgba(255,210,63,0.14)'; rr(x - 50, base - 134, 100, 26, 4); ctx.fill(); neonRect(x - 50, base - 134, 100, 26, 4, '#ffd23f', 1.5); ctx.restore();
    neonText('BUY  /  SELL', x, base - 116, 12, '#ffd23f', 8);
    ctx.fillStyle = '#6b4a2a'; ctx.fillRect(x - 56, base - 76, 26, 24); ctx.strokeStyle = '#3b2614'; ctx.lineWidth = 2; ctx.strokeRect(x - 56, base - 76, 26, 24);
    ctx.fillStyle = '#7a5630'; ctx.fillRect(x + 32, base - 72, 24, 20); ctx.strokeRect(x + 32, base - 72, 24, 20);
    ctx.fillStyle = '#ff6b8a'; rr(x - 18, base - 72, 11, 18, 4); ctx.fill(); ctx.fillStyle = '#4fd6ff'; rr(x - 2, base - 70, 11, 16, 3); ctx.fill();
    goldIcon(x + 14, base - 68, 14);
  }
  neonSign(x, base - 222, NEON[n.id].sign, col, 92);
}
function drawStationFront(n, base) {
  if (n.id === 'portal') return;
  const col = NEON[n.id].col;
  counter(npcX(n), base, col, 124, n.id === 'elder' ? '#3a2a1e' : '#2a2050');
  if (n.id === 'elder') { const x = npcX(n); ctx.fillStyle = '#ffcf7a'; ctx.fillRect(x - 40, base - 64, 10, 12); ctx.fillStyle = '#9ff7ff'; ctx.fillRect(x + 30, base - 66, 9, 14); }
  if (n.id === 'merchant') { const x = npcX(n); goldIcon(x - 44, base - 68, 16); ctx.fillStyle = '#ffb347'; rr(x + 36, base - 70, 10, 17, 3); ctx.fill(); }
}
function drawRift(x, base) {
  ctx.fillStyle = '#1a1338'; ctx.beginPath(); ctx.moveTo(x - 60, base); ctx.lineTo(x - 60, base - 80); ctx.arc(x, base - 80, 60, Math.PI, 0); ctx.lineTo(x + 60, base); ctx.lineTo(x + 44, base); ctx.lineTo(x + 44, base - 80); ctx.arc(x, base - 80, 44, 0, Math.PI, true); ctx.lineTo(x - 44, base); ctx.closePath(); ctx.fill();
  ctx.save(); ctx.shadowColor = '#c86bff'; ctx.shadowBlur = 16; ctx.strokeStyle = '#c86bff'; ctx.lineWidth = 2.5;
  ctx.beginPath(); ctx.moveTo(x - 60, base); ctx.lineTo(x - 60, base - 80); ctx.arc(x, base - 80, 60, Math.PI, 0); ctx.lineTo(x + 60, base); ctx.stroke(); ctx.restore();
  ctx.save();
  ctx.beginPath(); ctx.moveTo(x - 44, base); ctx.lineTo(x - 44, base - 80); ctx.arc(x, base - 80, 44, Math.PI, 0); ctx.lineTo(x + 44, base); ctx.closePath(); ctx.clip();
  const g = ctx.createRadialGradient(x, base - 70, 4, x, base - 70, 60); g.addColorStop(0, '#ffffff'); g.addColorStop(0.25, '#6ff3ff'); g.addColorStop(0.6, '#a23bff'); g.addColorStop(1, '#1a0533');
  ctx.fillStyle = g; ctx.fillRect(x - 50, base - 150, 100, 150);
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 4; i++) {
    ctx.strokeStyle = i % 2 ? 'rgba(255,95,210,0.8)' : 'rgba(80,240,255,0.8)'; ctx.lineWidth = 3;
    ctx.beginPath();
    for (let k = 0; k <= 30; k++) { const a = k / 30 * Math.PI * 4 + time * (1.5 + i * 0.4) + i; const r = 4 + k * 1.4; const px = x + Math.cos(a) * r * 0.8, py = base - 70 + Math.sin(a) * r; if (k === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py); }
    ctx.stroke();
  }
  ctx.restore();
  ctx.save(); ctx.shadowColor = '#6ff3ff'; ctx.shadowBlur = 10; ctx.strokeStyle = 'rgba(200,250,255,0.9)'; ctx.lineWidth = 1.5;
  for (let i = 0; i < 3; i++) { const a = time * 3 + i * 2.1; let px = x + Math.cos(a) * 46, py = base - 80 + Math.sin(a) * 60; ctx.beginPath(); ctx.moveTo(px, py); for (let k = 0; k < 4; k++) { px += (Math.random() - 0.5) * 16 + 4 * Math.cos(a); py += (Math.random() - 0.5) * 16; ctx.lineTo(px, py); } ctx.stroke(); }
  ctx.restore();
}
function eyes(x, y, look, col) { ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.ellipse(x - 6, y, 4.5, 5.5, 0, 0, Math.PI * 2); ctx.ellipse(x + 6, y, 4.5, 5.5, 0, 0, Math.PI * 2); ctx.fill(); ctx.fillStyle = col || '#1a1020'; ctx.beginPath(); ctx.arc(x - 6 + look * 1.8, y + 0.5, 2.4, 0, Math.PI * 2); ctx.arc(x + 6 + look * 1.8, y + 0.5, 2.4, 0, Math.PI * 2); ctx.fill(); }
function drawNpcChar(n, x, base, bob, look) {
  const t = time + n.fx * 10;
  ctx.save();
  ctx.translate(x, base + bob);
  if (look < 0) ctx.scale(-1, 1);
  const breathe = Math.sin(t * 2.2) * 1.2;
  if (n.id === 'blacksmith') {
    ctx.fillStyle = '#3a2a22'; rr(-20, -22, 14, 22, 4); ctx.fill(); rr(6, -22, 14, 22, 4); ctx.fill();
    ctx.fillStyle = '#d9824b'; rr(-24, -58 + breathe, 48, 40, 12); ctx.fill();
    ctx.fillStyle = '#5a3a24'; rr(-17, -52 + breathe, 34, 36, 5); ctx.fill();
    ctx.fillStyle = '#8a5a34'; ctx.fillRect(-17, -40 + breathe, 34, 3);
    ctx.fillStyle = '#e8a06a'; ctx.beginPath(); ctx.arc(0, -72 + breathe, 19, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#4a2a18'; ctx.beginPath(); ctx.arc(0, -66 + breathe, 15, 0.15, Math.PI - 0.15); ctx.fill();
    eyes(0, -76 + breathe, 1);
    ctx.fillStyle = '#4a2a18'; ctx.fillRect(-12, -84 + breathe, 9, 3); ctx.fillRect(3, -84 + breathe, 9, 3);
    ctx.fillStyle = '#2b2b33'; ctx.fillRect(-19, -90 + breathe, 38, 5);
    ctx.fillStyle = '#7fe7ff'; ctx.beginPath(); ctx.arc(-8, -88 + breathe, 6, 0, Math.PI * 2); ctx.arc(8, -88 + breathe, 6, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#ffb347'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(-8, -88 + breathe, 6, 0, Math.PI * 2); ctx.arc(8, -88 + breathe, 6, 0, Math.PI * 2); ctx.stroke();
    ctx.save(); ctx.translate(24, -46 + breathe); ctx.rotate(-0.5 + Math.sin(t * 3) * 0.25);
    ctx.fillStyle = '#e8a06a'; rr(-4, -2, 9, 16, 4); ctx.fill();
    ctx.fillStyle = '#6b4423'; ctx.fillRect(-2, -26, 5, 28); ctx.fillStyle = '#8d93a8'; rr(-11, -34, 24, 11, 2); ctx.fill(); ctx.restore();
  } else if (n.id === 'trainer') {
    const hop = Math.abs(Math.sin(t * 4)) * 4;
    ctx.translate(0, -hop);
    ctx.fillStyle = '#2b3a55'; rr(-14, -26, 11, 26, 4); ctx.fill(); rr(3, -26, 11, 26, 4); ctx.fill();
    ctx.fillStyle = '#f2f2f2'; rr(-15, -8, 13, 8, 3); ctx.fill(); rr(2, -8, 13, 8, 3); ctx.fill();
    ctx.fillStyle = '#3fcf6a'; rr(-16, -60 + breathe, 32, 36, 8); ctx.fill();
    ctx.fillStyle = '#f1c39a'; rr(-24, -56 + breathe, 8, 26, 4); ctx.fill(); rr(16, -56 + breathe - Math.sin(t * 4) * 4, 8, 26, 4); ctx.fill();
    ctx.fillStyle = '#f1c39a'; ctx.beginPath(); ctx.arc(0, -74 + breathe, 17, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#3a2418'; ctx.beginPath(); ctx.arc(0, -80 + breathe, 17, Math.PI, 0); ctx.fill();
    ctx.beginPath(); ctx.ellipse(-18, -66 + breathe + Math.sin(t * 4) * 2, 5, 12, 0.3, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#ff4f6d'; ctx.fillRect(-17, -84 + breathe, 34, 5);
    eyes(0, -73 + breathe, 1, '#1f5a34');
    ctx.strokeStyle = '#a05a3a'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(1, -66 + breathe, 5, 0.2, Math.PI - 0.2); ctx.stroke();
  } else if (n.id === 'tailor') {
    ctx.fillStyle = '#3b2a4a'; rr(-10, -20, 8, 20, 3); ctx.fill(); rr(2, -20, 8, 20, 3); ctx.fill();
    ctx.fillStyle = '#c850a8'; ctx.beginPath(); ctx.moveTo(-12, -56 + breathe); ctx.lineTo(12, -56 + breathe); ctx.lineTo(22, -18); ctx.lineTo(-22, -18); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#f3c9a6'; ctx.beginPath(); ctx.arc(0, -72 + breathe, 16, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#5a2d6e'; ctx.beginPath(); ctx.ellipse(0, -80 + breathe, 18, 6, 0, Math.PI, 0); ctx.fill();
    ctx.fillStyle = '#8a3f9e'; ctx.beginPath(); ctx.ellipse(2, -88 + breathe, 17, 7, -0.1, 0, Math.PI * 2); ctx.fill(); ctx.fillRect(0, -97 + breathe, 3, 5);
    ctx.fillStyle = '#ffe27a'; ctx.beginPath(); ctx.moveTo(-10, -58 + breathe); ctx.lineTo(10, -58 + breathe); ctx.lineTo(0, -48 + breathe); ctx.closePath(); ctx.fill();
    eyes(0, -72 + breathe, 1, '#6a2a7a');
    ctx.fillStyle = '#ff8ab8'; ctx.beginPath(); ctx.arc(-10, -66 + breathe, 3, 0, Math.PI * 2); ctx.arc(10, -66 + breathe, 3, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#fff1a8'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(-12, -54 + breathe); ctx.quadraticCurveTo(0, -40 + breathe, 14, -52 + breathe); ctx.stroke();
    ctx.save(); ctx.translate(18, -44 + breathe); ctx.rotate(Math.sin(t * 2) * 0.2); ctx.fillStyle = '#f3c9a6'; ctx.beginPath(); ctx.arc(0, 0, 4.5, 0, Math.PI * 2); ctx.fill(); ctx.restore();
  } else if (n.id === 'elder') {
    ctx.fillStyle = '#2d4f8a'; ctx.beginPath(); ctx.moveTo(-14, -70 + breathe); ctx.lineTo(14, -70 + breathe); ctx.lineTo(24, 0); ctx.lineTo(-24, 0); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#ffcf7a'; ctx.fillRect(-3, -68 + breathe, 6, 66);
    ctx.fillStyle = '#e9c7a8'; ctx.beginPath(); ctx.arc(0, -84 + breathe, 16, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#f4f4f8'; ctx.beginPath(); ctx.moveTo(-14, -82 + breathe); ctx.quadraticCurveTo(-12, -50 + breathe + Math.sin(t * 1.5) * 2, 0, -46 + breathe); ctx.quadraticCurveTo(12, -50 + breathe, 14, -82 + breathe); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#2a2030'; ctx.beginPath(); ctx.arc(-5, -84 + breathe, 2, 0, Math.PI * 2); ctx.arc(6, -84 + breathe, 2, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(-9, -89 + breathe); ctx.lineTo(-1, -90 + breathe); ctx.moveTo(3, -90 + breathe); ctx.lineTo(11, -89 + breathe); ctx.stroke();
    ctx.fillStyle = '#23386a'; ctx.beginPath(); ctx.moveTo(-18, -92 + breathe); ctx.lineTo(0, -116 + breathe); ctx.lineTo(18, -92 + breathe); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = '#8a5a2b'; ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(26, 0); ctx.lineTo(28, -100 + breathe); ctx.stroke();
    ctx.save(); ctx.shadowColor = '#4fe3ff'; ctx.shadowBlur = 16; ctx.fillStyle = '#9ff7ff'; ctx.beginPath(); ctx.arc(28, -106 + breathe, 7 + Math.sin(t * 3), 0, Math.PI * 2); ctx.fill(); ctx.restore();
  } else if (n.id === 'merchant') {
    ctx.fillStyle = '#3a2a1a'; rr(-16, -18, 12, 18, 4); ctx.fill(); rr(4, -18, 12, 18, 4); ctx.fill();
    ctx.fillStyle = '#f0c040'; rr(-22, -56 + breathe, 44, 40, 14); ctx.fill();
    ctx.fillStyle = '#7a2f8a'; ctx.beginPath(); ctx.moveTo(-22, -54 + breathe); ctx.lineTo(-8, -56 + breathe); ctx.lineTo(-10, -18); ctx.lineTo(-24, -20); ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.moveTo(22, -54 + breathe); ctx.lineTo(8, -56 + breathe); ctx.lineTo(10, -18); ctx.lineTo(24, -20); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#f2c9a0'; ctx.beginPath(); ctx.ellipse(0, -72 + breathe, 19, 17, 0, 0, Math.PI * 2); ctx.fill();
    eyes(0, -76 + breathe, 1, '#4a2a10');
    ctx.fillStyle = '#5a2a10'; ctx.beginPath(); ctx.arc(0, -66 + breathe, 7, 0.1, Math.PI - 0.1); ctx.fill(); ctx.fillStyle = '#fff'; ctx.fillRect(-5, -66 + breathe, 10, 2);
    ctx.fillStyle = '#3a2010'; ctx.beginPath(); ctx.ellipse(-8, -70 + breathe, 6, 2.5, 0, 0, Math.PI * 2); ctx.ellipse(8, -70 + breathe, 6, 2.5, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#b8342f'; ctx.beginPath(); ctx.moveTo(-14, -86 + breathe); ctx.lineTo(-11, -104 + breathe); ctx.lineTo(13, -104 + breathe); ctx.lineTo(15, -86 + breathe); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = '#ffd23f'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(1, -104 + breathe); ctx.quadraticCurveTo(14 + Math.sin(t * 3) * 3, -100 + breathe, 18 + Math.sin(t * 3) * 4, -88 + breathe); ctx.stroke();
    const ca = t * 4; ctx.save(); ctx.translate(28, -50 + breathe + Math.sin(t * 2) * 3); ctx.scale(Math.abs(Math.cos(ca)) * 0.8 + 0.2, 1); ctx.fillStyle = '#ffd23f'; ctx.beginPath(); ctx.arc(0, 0, 6, 0, Math.PI * 2); ctx.fill(); ctx.restore();
  }
  ctx.restore();
}


// ------------------------------------------------------------------ quests
const QUEST_KEY = 'swarm_depths_quests';
const QUESTS = [
  { id: 'slay20',   name: 'Slay 20 Slimes',          stat: 'kills',  target: 20, reward: 30 },
  { id: 'chest5',   name: 'Open 5 Chests',           stat: 'chests', target: 5,  reward: 40 },
  { id: 'boss',     name: 'Defeat a Boss (Floor 5+)', stat: 'bosses', target: 1,  reward: 60 },
  { id: 'floor10',  name: 'Reach Floor 10',          stat: 'floor',  target: 10, reward: 80 },
  { id: 'floor25',  name: 'Reach Floor 25',          stat: 'floor',  target: 25, reward: 150 },
  { id: 'floor50',  name: 'Reach Floor 50',          stat: 'floor',  target: 50, reward: 300 },
];
function questData() {
  const q = readJSON(QUEST_KEY, {}) || {};
  return { kills: q.kills | 0, chests: q.chests | 0, bosses: q.bosses | 0, floor: q.floor | 0, claimed: q.claimed && typeof q.claimed === 'object' ? q.claimed : {}, accepted: q.accepted && typeof q.accepted === 'object' ? q.accepted : {} }; // [QUESTFIX] accepted map
}
function questSave(q) { writeJSON(QUEST_KEY, q); }
function questProgress(qd, q) { return Math.min(q.target, qd[q.stat] | 0); }
function questReady(qd, q) { return !qd.claimed[q.id] && questProgress(qd, q) >= q.target; }
function anyQuestReady() { const qd = questData(); return QUESTS.some(q => questReady(qd, q)); }
function onKill(m) { if (m && m.boss) return; const q = questData(); q.kills++; questSave(q); }
let seenChests = new WeakSet();
function trackQuests() {
  if (active || G.state !== 'play') return;
  const q = questData(); let changed = false;
  const f = G.floor | 0;
  if (f > q.floor) { q.floor = f; changed = true; }
  const cs = window.Progress && Progress.chests;
  if (cs) for (const c of cs) if (c.open && !seenChests.has(c)) { seenChests.add(c); q.chests++; changed = true; }
  const b = window.Progress && Progress.boss;
  if (b && b.m && !b.m.alive && !b.hubQuestCounted) { b.hubQuestCounted = true; if ((b.def.floor || f) >= 5) { q.bosses++; changed = true; } }
  if (changed) questSave(q);
}
function claimQuest(id) {
  const q = questData(), def = QUESTS.find(x => x.id === id);
  if (!def || !questReady(q, def)) return false;
  q.claimed[id] = true; questSave(q);
  addGold(def.reward); beep(1200); toast('Quest complete! +' + def.reward + ' Gold', '#ffe27a');
  return true;
}
function acceptQuest(id) { // [QUESTFIX] Accept Quest -> Active -> Claim Gold
  const q = questData(), def = QUESTS.find(x => x.id === id);
  if (!def || q.claimed[id] || q.accepted[id]) return false;
  q.accepted[id] = true; questSave(q);
  beep(880); toast('Quest accepted: ' + def.name, '#9dffb0');
  return true;
}
function questAccepted(qd, q) { return !!qd.accepted[q.id] || questProgress(qd, q) > 0; } // legacy saves with progress count as accepted
function drawQuests(m, top) {
  const x = m.x + 16, w = m.w - 32;
  const qd = questData();
  const viewTop = top, viewBot = m.y + m.h - 12, viewH = viewBot - viewTop;
  ctx.save(); ctx.beginPath(); ctx.rect(m.x + 4, viewTop, m.w - 8, viewH); ctx.clip();
  txt('Guildmaster: "Take a quest, delve deep, and claim your Gold!"', x + 4, viewTop + 18 - scroll, 15, '#3b2208', 'left', true);
  txt('Best Floor ' + (meta().bestFloor | 0) + '   Runs ' + (meta().runs | 0), x + w - 4, viewTop + 18 - scroll, 13, '#6b4a22', 'right');
  const rh = 66;
  let y = viewTop + 30 - scroll;
  for (const q of QUESTS) {
    const cur = questProgress(qd, q), done = cur >= q.target, claimed = !!qd.claimed[q.id];
    rowBg(x, y, w, rh - 8, claimed ? '#ece4d0' : done ? '#e3f7d8' : '#fffdf4');
    txt(q.name, x + 14, y + 24, 17, '#3b2208', 'left', true);
    ctx.font = 'bold 17px ' + FONT;
    txt('+' + q.reward + ' Gold', x + 26 + ctx.measureText(q.name).width, y + 24, 14, '#a8741a', 'left', true);
    const bw = w - 250, bx = x + 14, by = y + 34;
    ctx.fillStyle = '#e2d3b0'; rr(bx, by, bw, 14, 7); ctx.fill();
    ctx.fillStyle = done ? '#3f9d5a' : '#3d9be0'; if (cur > 0) { rr(bx, by, Math.max(14, bw * cur / q.target), 14, 7); ctx.fill(); }
    txt(cur + ' / ' + q.target, bx + bw + 10, by + 12, 13, '#3b2208', 'left', true);
    const acc = questAccepted(qd, q); // [QUESTFIX]
    if (claimed) btn('Claimed', x + w - 150, y + 12, 136, 34, null, '#8a8478', true);
    else if (done) btn('Claim Gold', x + w - 150, y + 12, 136, 34, () => claimQuest(q.id), '#c8762a');
    else if (acc) btn('Active', x + w - 150, y + 12, 136, 34, null, '#3d7fb8', true);
    else btn('Accept Quest', x + w - 150, y + 12, 136, 34, () => acceptQuest(q.id), '#3f9d5a');
    if (acc && !claimed && !done) { txt('Accepted', x + w - 150 + 68, y + 56, 11, '#2d6a9f', 'center', true); }
    y += rh;
  }
  ctx.restore();
  scrollMax = Math.max(0, (y + scroll) - viewTop - viewH + 4);
  scroll = Math.min(scroll, scrollMax);
  if (scrollMax > 0) { const bh = Math.max(30, viewH * viewH / (viewH + scrollMax)); ctx.fillStyle = 'rgba(122,77,36,0.5)'; rr(m.x + m.w - 12, viewTop + (viewH - bh) * scroll / scrollMax, 5, bh, 3); ctx.fill(); }
}
function drawQuestMark(base) {
  if (!anyQuestReady()) return;
  const n = NPCS.find(q => q.id === 'elder'), x = npcX(n);
  const bob = Math.sin(time * 4) * 4;
  const y = base - 256 + bob;
  ctx.save(); ctx.shadowColor = '#ffe14d'; ctx.shadowBlur = 16;
  ctx.fillStyle = '#ffe14d'; ctx.beginPath(); ctx.arc(x, y, 15, 0, Math.PI * 2); ctx.fill(); ctx.restore();
  ctx.strokeStyle = '#5a3a00'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(x, y, 15, 0, Math.PI * 2); ctx.stroke();
  txt('!', x, y + 8, 24, '#5a3a00', 'center', true);
}

// ------------------------------------------------------------------ render
function render() {
  const dpr = G.canvas.width / VW();
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const W = VW(), base = GROUND();
  drawNeonBackdrop();
  for (const n of NPCS) drawStation(n, base);
  const near = nearNpc();
  for (const n of NPCS) drawNpc(n, base);
  if (!modal) drawQuestMark(base);
  drawNeonFloor();
  for (const n of NPCS) drawStationFront(n, base);
  drawHubPlayer();
  if (near && !modal) drawPrompt(near, base);
  drawCursedVignette(ctx);
  drawHud();
  drawTouch();
  // Talk / Enter button
  if (near && !modal) {
    const si = G.safeIns();
    const label = near.id === 'portal' ? 'Enter Dungeon' : (near.id === 'merchant' ? 'Shop' : 'Talk');
    const bw = 170, bh = 58;
    const bx = VW() / 2 - bw / 2 + (G.touchMode ? 60 : 0), by = VH() - bh - 22 - si.b;
    btn(label, bx, by, bw, bh, () => interact(near.id), near.id === 'portal' ? '#7a4fd0' : '#e08a2a');
  }
  if (modal) drawModal();
}

// ------------------------------------------------------------------ menus
function menuButtons(dead, label) {
  if (!dead) {
    btn('PLAY', VW() / 2 - 110, 318, 220, 54, () => enter(), '#3f9d5a');
    return;
  }
  btn('DUNGEON', VW() / 2 - 230, 318, 220, 54, () => { active = false; G.startRun(); }, '#3f9d5a');
  btn('RETURN TO HUB', VW() / 2 + 10, 318, 220, 54, () => { rollStock(); enter(); }, '#c8762a');
}

// ------------------------------------------------------------------ dungeon hooks
function syncFort() {
  if (active || G.state !== 'play') return;
  const R = window.Progress && Progress.run, p = G.player;
  if (!R || !p) return;
  const extra = 10 * (meta().fortitude || 0);
  if (extra && R.shieldMax === p.maxHp) R.shieldMax = p.maxHp + extra;
}
function onRunStart(fresh) {
  const m = meta();
  const p = G.player;
  if (!p) return;
  if (fresh) {
    active = false; modal = null; bossChoice = null; bossSeen = null;
    // Might
    p.hubAppliedFresh = true;
  }
  const R = window.Progress && Progress.run;
  if (R) {
    const extra = 10 * (m.fortitude || 0);
    R.shieldMax = p.maxHp + extra; R.hubFortApplied = extra;
    const temper = Math.min(3, m.hubSmithTemper || 0);
    if (fresh && temper > 0) R.tiers.blade = Math.max(R.tiers.blade || 0, temper);
  }
}
function scaleDamage(d) {
  const m = meta();
  const mult = (1 + 0.05 * (m.might || 0)) * (1 + 0.08 * (m.hubSmithPower || 0)) * ((m.hubSmithHoned || 0) > 0 ? 1.15 : 1);
  return Math.round(d * mult * 10) / 10;
}
function goldPickup(n) {
  n = Math.max(0, n | 0);
  const rank = meta().goldObtained || 0;
  if (!rank || !n) return n;
  const bonus = n * rank * 0.01;
  let add = Math.floor(bonus);
  if (Math.random() < bonus - add - 1e-9) add++;
  return n + add;
}
// wrap saw range for Saw Reach
if (window.Progress && typeof Progress.sawRange === 'function') {
  const orig = Progress.sawRange.bind(Progress);
  Progress.sawRange = () => orig() * (1 + 0.10 * (meta().hubSmithReach || 0));
}

// dungeon cosmetics: tint overlay + trail
let dt2 = [];
function drawDungeonCosmetics(c) {
  const p = G.player; if (!p) return;
  const outfit = equippedOutfit();
  const x = p.x - G.camX, y = p.y - G.camY;
  const size = 64 * PS;
  const tr = TRAILS.find(t => t.id === meta().hubTrail);
  if (tr && tr.id !== 'none' && (Math.abs(p.vx) > 30 || tr.aura) && Math.random() < 0.6) {
    dt2.push({ x: p.cx - p.facing * 10, y: p.y + p.h - Math.random() * (tr.aura ? 40 : 10), life: 0.6, c: tr.colors[Math.floor(Math.random() * 3)] });
  }
  for (const t of dt2) { t.life -= 1 / 60; c.globalAlpha = Math.max(0, t.life / 0.6); c.fillStyle = t.c; c.beginPath(); c.arc(t.x - G.camX, t.y - G.camY, 3.5, 0, Math.PI * 2); c.fill(); }
  c.globalAlpha = 1;
  dt2 = dt2.filter(t => t.life > 0);
  if (outfit && (outfit.tint || outfit.skin)) {
    drawSkinned(c, spriteKey(p), outfit, x + p.w / 2 - size / 2, y + p.h - size + 4 * PS, size, p.facing < 0, p.invuln > 0 ? 0.7 : 1);
  }
}

function drawDungeonOverlay() {
  if (!active && G.state === 'play') drawCursedVignette(ctx);
  if (!bossChoice || active || G.state !== 'play') return;
  const si = G.safeIns();
  const w = 470, h = 64;
  const x = VW() / 2 - w / 2, y = VH() - h - 16 - si.b - (G.touchMode ? 0 : 0);
  const yy = G.touchMode ? 150 + si.t : y;
  ctx.fillStyle = 'rgba(40,26,12,0.85)'; rr(x, yy, w, h, 12); ctx.fill();
  ctx.strokeStyle = '#ffd98a'; ctx.lineWidth = 2; ctx.stroke();
  txt('Boss defeated! What next?', x + w / 2, yy + 20, 15, '#ffe9a8', 'center', true);
  btn('Continue Deeper', x + 12, yy + 26, 215, 32, () => { bossChoice = null; }, '#3f9d5a');
  btn('Return to Village Hub', x + w - 227, yy + 26, 215, 32, () => returnFromRun(true), '#c8762a');
}

// ------------------------------------------------------------------ public API
window.SwarmHub = {
  enter, isActive, interact, startRun: () => { if (!active) enter(); leaveToRun(); },
  fromTitle, menuButtons, update, render, pointerDown, pointerMove, pointerUp,
  onRunStart, scaleDamage, goldPickup, drawDungeonCosmetics, drawDungeonOverlay,
  closeModal, onKill, claimQuest, acceptQuest, returnToHub:  () => returnFromRun(true),
  state() {
    const n = nearNpc();
    return { active, modal, modalTab, gold: gold(), player: { x: Math.round(hp.x), y: Math.round(hp.y), onGround: hp.onGround, vx: Math.round(hp.vx) },
      near: n ? n.id : null, npcs: NPCS.map(x => ({ id: x.id, name: x.name, x: Math.round(npcX(x)) })),
      stock: (stock || []).map(s => ({ name: s.name, slot: s.slot, rarity: s.rarity, price: s.price, sold: s.sold })),
      sellable: sellableList().map(s => ({ name: s.name, slot: s.slot, rarity: s.rarity, value: s.value })),
      purchases: readPurchases(), stash: readStash(), bossChoice: !!bossChoice, quests: (() => { const qd = questData(); return QUESTS.map(q => ({ id: q.id, name: q.name, cur: questProgress(qd, q), target: q.target, reward: q.reward, ready: questReady(qd, q), claimed: !!qd.claimed[q.id], accepted: questAccepted(qd, q) })); })(), outfit: equippedOutfit().id, scroll, scrollMax, meta: JSON.parse(JSON.stringify(meta())),
      music: window.Music ? Music.wantedTrack : null, gameState: G.state, VW: VW(), VH: VH(), toast: toastMsg };
  },
};

// ================================================================== UNDERCITY 2.5D TOWN (Diablo-4-style hub)
// Overrides the flat side-scroller hub: walkable 3/4 top-down industrial undercity town with camera follow,
// 4-way movement, collision, Y-sorted depth, districts around a central plaza, minimap. All modals unchanged.
const TW = 1500, TH = 880;
const HUB_SCALE = 0.585; // world zoom so the town reads big but several districts stay in view
let hubCam = { x: 0, y: 0 };
let walkTarget = null, walkStuck = 0, lastFeet = null;
let hubTap = null; // pending tap {x,y} screen coords resolved in update
const DISTRICTS = {
  blacksmith: { x: 60,  y: 110, w: 310, h: 190, label: 'FORGE',  nx: 215, ny: 372 },
  elder:      { x: 590, y: 96,  w: 320, h: 180, label: 'QUESTS', nx: 750, ny: 348 },
  trainer:    { x: 1110, y: 110, w: 310, h: 190, label: 'TRAIN', nx: 1265, ny: 372 },
  tailor:     { x: 70,  y: 560, w: 310, h: 180, label: 'SKINS',  nx: 225, ny: 812 },
  merchant:   { x: 600, y: 580, w: 320, h: 180, label: 'SHOP',   nx: 760, ny: 832 },
  portal:     { x: 1300, y: 330, w: 180, h: 270, label: 'ABYSS', nx: 1250, ny: 470 },
};
const TOWN_NPC = {
  blacksmith: { x: 215, y: 334 }, trainer: { x: 1265, y: 334 }, elder: { x: 750, y: 310 },
  tailor: { x: 225, y: 776 }, merchant: { x: 760, y: 796 },
};
// solid props (collision + y-sorted draw)
const PROPS = [
  { t: 'crates',  x: 410, y: 330 }, { t: 'barrel', x: 444, y: 346 },
  { t: 'crates',  x: 1070, y: 330 }, { t: 'barrel', x: 1040, y: 346 },
  { t: 'barrel',  x: 420, y: 790 }, { t: 'barrel', x: 448, y: 806 }, { t: 'crates', x: 960, y: 800 },
  { t: 'sandbags', x: 1236, y: 330 }, { t: 'sandbags', x: 1236, y: 610 },
  { t: 'lamp', x: 500, y: 420 }, { t: 'lamp', x: 1000, y: 420 }, { t: 'lamp', x: 500, y: 640 }, { t: 'lamp', x: 1000, y: 640 },
  { t: 'brazier', x: 640, y: 490 }, { t: 'brazier', x: 870, y: 490 },
  { t: 'vent', x: 560, y: 520 },
  { t: 'crates', x: 1300, y: 760 }, { t: 'barrel', x: 1340, y: 780 },
];
const LAMPS = PROPS.filter(p => p.t === 'lamp' || p.t === 'brazier').map(p => ({ x: p.x, y: p.y - (p.t === 'lamp' ? 120 : 34), r: p.t === 'lamp' ? 190 : 150 }));
function propBox(p) {
  if (p.t === 'crates') return { x: p.x - 30, y: p.y - 16, w: 60, h: 22 };
  if (p.t === 'barrel') return { x: p.x - 15, y: p.y - 12, w: 30, h: 16 };
  if (p.t === 'sandbags') return { x: p.x - 40, y: p.y - 12, w: 80, h: 20 };
  if (p.t === 'vent') return { x: p.x - 44, y: p.y - 26, w: 88, h: 40 };
  if (p.t === 'pillar') return { x: p.x - 26, y: p.y - 18, w: 52, h: 24 };
  return { x: p.x - 9, y: p.y - 8, w: 18, h: 12 };
}
const SOLIDS = [];
(function buildSolids() {
  // [WALK] south stalls (SKINS / SHOP) keep a walk-through entrance corridor along their painted cobble path
  // so the player can walk straight south from the plaza onto the entrance mat in front of the stall.
  const CORRIDOR = { tailor: 120, merchant: 120 };
  for (const k in DISTRICTS) { const d = DISTRICTS[k];
    if (CORRIDOR[k]) {
      const cw = CORRIDOR[k], cx = d.nx;
      SOLIDS.push({ x: d.x, y: d.y, w: (cx - cw / 2) - d.x, h: d.h });
      SOLIDS.push({ x: cx + cw / 2, y: d.y, w: (d.x + d.w) - (cx + cw / 2), h: d.h });
    } else SOLIDS.push({ x: d.x, y: d.y, w: d.w, h: d.h });
  }
  for (const p of PROPS) SOLIDS.push(propBox(p));
  // perimeter walls
  SOLIDS.push({ x: -200, y: -200, w: TW + 400, h: 200 + 60 });
  SOLIDS.push({ x: -200, y: TH - 14, w: TW + 400, h: 400 });
  SOLIDS.push({ x: -200, y: 0, w: 200 + 40, h: TH });
  SOLIDS.push({ x: TW - 40, y: 0, w: 400, h: TH });
})();
function feetX() { return hp.x + hp.w / 2; }
function feetY() { return hp.y + hp.h; }
function setFeet(fx, fy) { hp.x = fx - hp.w / 2; hp.y = fy - hp.h; }
function footBox(fx, fy) { return { x: fx - 13, y: fy - 12, w: 26, h: 12 }; }
function hitBox(a, b) { return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y; }
function blocked(fx, fy) { const fb = footBox(fx, fy); for (const s of SOLIDS) if (hitBox(fb, s)) return true; return false; }

// ------------------------------------------------ positions: npcX becomes world x
npcX = function (n) { const d = DISTRICTS[n.id]; return n.id === 'portal' ? d.nx : TOWN_NPC[n.id].x; };
function npcWY(n) { return n.id === 'portal' ? DISTRICTS.portal.ny : TOWN_NPC[n.id].y; }
function spotOf(n) { const d = DISTRICTS[n.id]; return { x: d.nx, y: d.ny }; } // entrance mat

nearNpc = function () {
  if (!active) return null;
  let best = null, bd = 1e9;
  const px = feetX(), py = feetY();
  for (const n of NPCS) {
    const s = spotOf(n);
    const d = Math.hypot(px - s.x, (py - s.y) * 1.15);
    const r = n.id === 'portal' ? 105 : 92;
    const dn = n.id === 'portal' ? 1e9 : Math.hypot(px - npcX(n), py - npcWY(n));
    const dd = Math.min(d, dn);
    if (dd < r && dd < bd) { best = n; bd = dd; }
  }
  return best;
};

enter = function () {
  active = true; modal = null; scroll = 0; bossChoice = null;
  G.state = 'play';
  setFeet(755, 470);
  hp.vx = 0; hp.vy = 0; hp.facing = 1; hp.onGround = true;
  hp.speedMult = 1 + 0.06 * (meta().swiftness || 0);
  trail = []; walkTarget = null; hubTap = null;
  clearInput();
  updateCam(true);
  if (!stock) rollStock();
  if (window.Music && Music.playHub) Music.playHub();
};

function hubAxis() {
  let mx = 0, my = 0;
  if (G.keys['ArrowLeft'] || G.keys['a']) mx -= 1;
  if (G.keys['ArrowRight'] || G.keys['d']) mx += 1;
  if (G.keys['ArrowUp'] || G.keys['w']) my -= 1;
  if (G.keys['ArrowDown'] || G.keys['s']) my += 1;
  const gp = G.gamepadState();
  if (gp.move) mx = gp.move;
  const t = G.touch;
  if (G.touchMode && t.joyId !== null) {
    const jx = t.joyDX / 60, jy = t.joyDY / 60;
    if (Math.abs(jx) > 0.18) mx = Math.max(-1, Math.min(1, jx));
    if (Math.abs(jy) > 0.18) my = Math.max(-1, Math.min(1, jy));
  }
  G.touch.jumpPressed = false; G.touch.dashPressed = false; G.touch.attackPressed = false; G.touch.swapPressed = false;
  return { mx, my };
}

function moveFeet(dx, dy) {
  let fx = feetX(), fy = feetY();
  if (dx) { if (!blocked(fx + dx, fy)) fx += dx; }
  if (dy) { if (!blocked(fx, fy + dy)) fy += dy; }
  setFeet(fx, fy);
}

function updateTownPlayer(dt) {
  const p = hp;
  const a = hubAxis();
  let mx = a.mx, my = a.my;
  if (mx || my) walkTarget = null;
  if (!mx && !my && walkTarget) {
    const dx = walkTarget.x - feetX(), dy = walkTarget.y - feetY(), d = Math.hypot(dx, dy);
    if (d < 8) walkTarget = null;
    else {
      mx = dx / d; my = dy / d;
      if (walkTarget.npc) { const n = nearNpc(); if (n && n.id === walkTarget.npc) { walkTarget = null; mx = my = 0; } }
      if (lastFeet && Math.hypot(feetX() - lastFeet.x, feetY() - lastFeet.y) < 0.3) { walkStuck += dt; if (walkStuck > 0.45) { walkTarget = null; walkStuck = 0; } } else walkStuck = 0;
    }
  }
  lastFeet = { x: feetX(), y: feetY() };
  const len = Math.hypot(mx, my);
  if (len > 1) { mx /= len; my /= len; }
  const speed = 235 * p.speedMult;
  const tvx = mx * speed, tvy = my * speed;
  const k = Math.min(1, dt * 14);
  p.vx += (tvx - p.vx) * k; p.vy += (tvy - p.vy) * k;
  if (Math.abs(p.vx) < 2) p.vx = 0; if (Math.abs(p.vy) < 2) p.vy = 0;
  if (mx) p.facing = mx > 0 ? 1 : -1;
  if (!mx && my) { /* keep facing */ }
  p.anim += dt * Math.hypot(p.vx, p.vy) / 55;
  p.walkUp = my < -0.1;
  moveFeet(p.vx * dt, p.vy * dt);
  p.onGround = true;
  const tr = TRAILS.find(t => t.id === meta().hubTrail);
  if (tr && tr.id !== 'none' && (Math.hypot(p.vx, p.vy) > 30 || tr.aura) && Math.random() < 0.6) {
    trail.push({ x: feetX() - p.facing * 10 + (Math.random() - 0.5) * 10, y: feetY() - Math.random() * (tr.aura ? 40 : 12), vx: (Math.random() - 0.5) * 30, vy: -20 - Math.random() * 30, life: 0.6, c: tr.colors[Math.floor(Math.random() * tr.colors.length)] });
  }
  for (const t of trail) { t.life -= dt; t.x += t.vx * dt; t.y += t.vy * dt; }
  trail = trail.filter(t => t.life > 0);
}

function viewSize() { return { w: VW() / HUB_SCALE, h: VH() / HUB_SCALE }; }
function updateCam(snap) {
  const v = viewSize();
  const tx = Math.max(0, Math.min(TW - v.w, feetX() - v.w / 2));
  const ty = Math.max(0, Math.min(TH - v.h, feetY() - v.h / 2 - 20));
  if (snap) { hubCam.x = tx; hubCam.y = ty; }
  else { hubCam.x += (tx - hubCam.x) * 0.12; hubCam.y += (ty - hubCam.y) * 0.12; }
}

update = function (dt) {
  watchRunEnd();
  trackQuests();
  if (toastT > 0) toastT -= dt;
  if (!active && G.state === 'play') {
    const b = window.Progress && Progress.boss;
    if (b && b.m && !b.m.alive && bossSeen !== b) { bossSeen = b; bossChoice = { floor: G.floor, t: 0 }; }
    if (bossChoice) bossChoice.t += dt;
  } else if (G.state !== 'play') bossChoice = null;
  if (!active) return false;
  syncFort();
  time += dt;
  const esc = G.consume('Escape');
  if (modal) {
    if (esc || G.consume('q')) closeModal();
    G.consume('e'); G.consume('Enter'); G.pressed.start = false; G.consume(' ');
    hp.vx = 0; hp.vy = 0; hubTap = null;
    return true;
  }
  const talk = G.consume('e') || G.consume('Enter');
  G.pressed.start = false; G.consume(' ');
  if (talk) { const n = nearNpc(); if (n) { interact(n.id); return true; } }
  if (hubTap) {
    const tap = hubTap; hubTap = null;
    const wx = tap.x / HUB_SCALE + hubCam.x, wy = tap.y / HUB_SCALE + hubCam.y;
    let hit = null;
    for (const n of NPCS) {
      const d = DISTRICTS[n.id], s = spotOf(n);
      const inB = wx >= d.x - 10 && wx <= d.x + d.w + 10 && wy >= d.y - 120 && wy <= d.y + d.h + 30;
      const inS = Math.hypot(wx - s.x, wy - s.y) < 70;
      const inN = n.id !== 'portal' && Math.hypot(wx - npcX(n), wy - npcWY(n) + 40) < 50;
      if (inB || inS || inN) { hit = n; break; }
    }
    if (hit) {
      const near = nearNpc();
      if (near && near.id === hit.id) { interact(hit.id); return true; }
      const s = spotOf(hit);
      walkTarget = { x: s.x, y: s.y, npc: hit.id }; walkStuck = 0;
    } else {
      walkTarget = { x: wx, y: wy }; walkStuck = 0;
    }
  }
  updateTownPlayer(dt);
  // auto-interact when tap-walking to a stall
  updateCam(false);
  return true;
};

function talkBtnRect() {
  const si = G.safeIns();
  const bw = 170, bh = 58;
  return { x: VW() / 2 - bw / 2 + (G.touchMode ? 60 : 0), y: VH() - bh - 22 - si.b, w: bw, h: bh };
}
pointerDown = function (id, p) {
  if (!active) return false;
  if (modal) {
    for (const b of G.uiButtons) if (inRect(p, b)) return false;
    if (!inRect(p, modalRect())) { closeModal(); return true; } // [QUESTFIX] tap outside closes the modal
    drag = { id, y: p.y, s: scroll };
    return true;
  }
  for (const b of G.uiButtons) if (inRect(p, b)) return false; // Talk / Enter button
  if (G.touchMode && p.x < VW() * 0.45) return false; // floating joystick handled by the game
  hubTap = { x: p.x, y: p.y };
  return true;
};

// ==================================================================== town art
function rnd(i) { const s = Math.sin(i * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); }
function flick(seed, rate) { // occasional subtle flicker, never strobing
  const t = time * (rate || 1) + seed * 7.3;
  const n = Math.sin(t * 1.7) * Math.sin(t * 0.37 + 1.3) * Math.sin(t * 2.9 + seed);
  return n > 0.86 ? 0.55 : n > 0.8 ? 0.82 : 1;
}
function pool(x, y, r, col, a) {
  const g = ctx.createRadialGradient(x, y, 2, x, y, r);
  g.addColorStop(0, col.replace('A', String(a))); g.addColorStop(0.55, col.replace('A', String(a * 0.45))); g.addColorStop(1, col.replace('A', '0'));
  ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.fillStyle = g; ctx.beginPath(); ctx.ellipse(x, y, r, r * 0.72, 0, 0, Math.PI * 2); ctx.fill(); ctx.restore();
}
const SODIUM = 'rgba(226,160,78,A)';

// cobblestone path segments connecting plaza to districts: [x0,y0,x1,y1,width]
const PATHS = [
  [215, 372, 215, 440, 90], [215, 440, 640, 440, 90],
  [750, 348, 750, 420, 90],
  [1265, 372, 1265, 440, 90], [1265, 440, 860, 440, 90],
  [640, 440, 640, 560, 90], [860, 440, 860, 560, 90],
  [225, 812, 225, 560, 90], [225, 560, 640, 560, 90],
  [760, 832, 760, 600, 90],
  [900, 530, 1250, 470, 90],
];
function drawCobblePath(x0, y0, x1, y1, w) {
  const dx = x1 - x0, dy = y1 - y0, L = Math.hypot(dx, dy), ang = Math.atan2(dy, dx);
  ctx.save(); ctx.translate(x0, y0); ctx.rotate(ang);
  ctx.fillStyle = '#23272c'; ctx.fillRect(-w * 0.1, -w / 2 - 5, L + w * 0.2, w + 10);
  const sw = 30, sh = 20;
  for (let i = -1; i < L / sw + 1; i++) for (let j = 0; j < Math.ceil(w / sh); j++) {
    const ox = i * sw + (j % 2) * sw / 2, oy = -w / 2 + j * sh;
    if (oy > w / 2 - 4) continue;
    const v = rnd(i * 13 + j * 7 + Math.round(x0));
    const g = 44 + Math.floor(v * 18);
    ctx.fillStyle = 'rgb(' + g + ',' + (g + 3) + ',' + (g + 7) + ')';
    rr(ox + 1.5, oy + 1.5, sw - 3 - (v > 0.93 ? 6 : 0), sh - 3, 3); ctx.fill();
    ctx.fillStyle = 'rgba(150,160,170,0.10)'; ctx.fillRect(ox + 3, oy + 2.5, sw - 8, 2);
  }
  ctx.restore();
}
let groundTex = null;
function drawTownGround() {
  // base damp concrete
  ctx.fillStyle = '#181c22'; ctx.fillRect(0, 0, TW, TH);
  // concrete slab grid / expansion joints
  ctx.strokeStyle = 'rgba(8,10,13,0.75)'; ctx.lineWidth = 3;
  for (let x = 0; x <= TW; x += 160) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, TH); ctx.stroke(); }
  for (let y = 0; y <= TH; y += 160) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(TW, y); ctx.stroke(); }
  ctx.strokeStyle = 'rgba(120,130,140,0.06)'; ctx.lineWidth = 1.5;
  for (let x = 3; x <= TW; x += 160) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, TH); ctx.stroke(); }
  // stains, grime patches, cracks
  for (let i = 0; i < 90; i++) {
    const x = rnd(i) * TW, y = rnd(i + 200) * TH, r = 20 + rnd(i + 400) * 70;
    ctx.fillStyle = i % 3 ? 'rgba(8,9,11,0.22)' : 'rgba(60,48,34,0.10)';
    ctx.beginPath(); ctx.ellipse(x, y, r, r * 0.55, rnd(i + 9) * 3, 0, Math.PI * 2); ctx.fill();
  }
  ctx.strokeStyle = 'rgba(6,7,9,0.7)'; ctx.lineWidth = 1.6;
  for (let i = 0; i < 46; i++) {
    let x = rnd(i + 50) * TW, y = rnd(i + 90) * TH;
    ctx.beginPath(); ctx.moveTo(x, y);
    for (let k = 0; k < 5; k++) { x += (rnd(i * 7 + k) - 0.5) * 50; y += (rnd(i * 11 + k + 3) - 0.3) * 36; ctx.lineTo(x, y); }
    ctx.stroke();
  }
  // paths
  for (const p of PATHS) drawCobblePath(p[0], p[1], p[2], p[3], p[4]);
  // central plaza: circular worn stone ring
  ctx.save();
  ctx.fillStyle = '#20242a'; ctx.beginPath(); ctx.ellipse(755, 530, 230, 140, 0, 0, Math.PI * 2); ctx.fill();
  for (let ring = 0; ring < 4; ring++) {
    const R = 60 + ring * 44, n = 10 + ring * 8;
    for (let i = 0; i < n; i++) {
      const a = i / n * Math.PI * 2 + ring * 0.3;
      const x = 755 + Math.cos(a) * R, y = 530 + Math.sin(a) * R * 0.62;
      const v = rnd(ring * 31 + i), g = 46 + Math.floor(v * 16);
      ctx.save(); ctx.translate(x, y); ctx.rotate(a + Math.PI / 2);
      ctx.fillStyle = 'rgb(' + g + ',' + (g + 3) + ',' + (g + 7) + ')'; rr(-17, -9, 34, 18, 3); ctx.fill();
      ctx.fillStyle = 'rgba(160,170,180,0.09)'; ctx.fillRect(-14, -8, 28, 2);
      ctx.restore();
    }
  }
  ctx.strokeStyle = 'rgba(10,12,14,0.8)'; ctx.lineWidth = 4; ctx.beginPath(); ctx.ellipse(755, 530, 232, 142, 0, 0, Math.PI * 2); ctx.stroke();
  ctx.restore();
  // metal grates
  for (const [gx, gy] of [[560, 440], [950, 440], [420, 520], [1100, 560], [560, 640], [950, 660]]) drawGrate(gx, gy);
  // oil stains
  for (const [ox, oy, s] of [[560, 500, 1], [960, 600, 0.8], [900, 420, 0.7], [330, 640, 0.9]]) {
    ctx.fillStyle = 'rgba(4,5,7,0.45)'; ctx.beginPath(); ctx.ellipse(ox, oy, 40 * s, 20 * s, 0.3, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(70,80,100,0.08)'; ctx.beginPath(); ctx.ellipse(ox - 6, oy - 3, 22 * s, 9 * s, 0.3, 0, Math.PI * 2); ctx.fill();
  }
  // entrance mats (painted hazard-edged worn plates) in front of each stall
  for (const n of NPCS) {
    const s = spotOf(n), near = nearNpc();
    const hot = near && near.id === n.id;
    ctx.save();
    ctx.fillStyle = '#2b2a26'; rr(s.x - 52, s.y - 22, 104, 44, 5); ctx.fill();
    ctx.strokeStyle = hot ? 'rgba(232,178,90,0.95)' : 'rgba(150,120,60,0.55)'; ctx.lineWidth = hot ? 3 : 2; rr(s.x - 52, s.y - 22, 104, 44, 5); ctx.stroke();
    ctx.save(); ctx.beginPath(); rr(s.x - 50, s.y - 20, 100, 40, 4); ctx.clip();
    ctx.fillStyle = 'rgba(170,140,60,0.35)';
    for (let i = -60; i < 70; i += 16) { ctx.beginPath(); ctx.moveTo(s.x + i, s.y - 22); ctx.lineTo(s.x + i + 7, s.y - 22); ctx.lineTo(s.x + i - 3, s.y + 22); ctx.lineTo(s.x + i - 10, s.y + 22); ctx.closePath(); ctx.fill(); }
    ctx.restore();
    ctx.fillStyle = 'rgba(24,28,34,0.85)'; ctx.fillRect(s.x - 34, s.y - 11, 68, 22);
    txt(DISTRICTS[n.id].label, s.x, s.y + 6, 14, hot ? '#f0c98a' : '#b9a27a', 'center', true);
    if (hot) pool(s.x, s.y, 90, SODIUM, 0.22 + 0.05 * Math.sin(time * 3));
    ctx.restore();
  }
}
function drawGrate(x, y) {
  ctx.fillStyle = '#0e1013'; rr(x - 34, y - 20, 68, 40, 3); ctx.fill();
  ctx.strokeStyle = '#3a3f45'; ctx.lineWidth = 3; rr(x - 34, y - 20, 68, 40, 3); ctx.stroke();
  ctx.strokeStyle = '#2c3137'; ctx.lineWidth = 2;
  for (let i = -28; i <= 28; i += 8) { ctx.beginPath(); ctx.moveTo(x + i, y - 17); ctx.lineTo(x + i, y + 17); ctx.stroke(); }
  ctx.beginPath(); ctx.moveTo(x - 31, y); ctx.lineTo(x + 31, y); ctx.stroke();
}
const PUDDLES = [[560, 600, 64, 26], [950, 400, 56, 22], [930, 660, 70, 26], [380, 480, 50, 22], [1100, 700, 60, 24], [760, 400, 46, 18], [140, 440, 56, 22]];
function drawPuddles(reflects) {
  for (const [x, y, rx, ry] of PUDDLES) {
    if (!rx) continue;
    ctx.fillStyle = '#0d1217'; ctx.beginPath(); ctx.ellipse(x, y, rx, ry, 0.1, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#141d26'; ctx.beginPath(); ctx.ellipse(x, y, rx * 0.86, ry * 0.8, 0.1, 0, Math.PI * 2); ctx.fill();
    // reflection of nearby light
    for (const L of reflects) {
      const d = Math.hypot(L.x - x, L.y - y);
      if (d < L.r) {
        ctx.save(); ctx.globalAlpha = 0.35 * (1 - d / L.r); ctx.fillStyle = '#d9a35a';
        for (let k = 0; k < 4; k++) { const yy = y - ry * 0.5 + k * ry * 0.32 + Math.sin(time * 1.5 + k + x) * 1.2; const ww = rx * (0.5 - k * 0.08); ctx.fillRect(x - ww / 2 + Math.sin(time + k) * 3, yy, ww, 2); }
        ctx.restore();
      }
    }
    ctx.strokeStyle = 'rgba(140,160,180,0.12)'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.ellipse(x, y, rx * 0.95, ry * 0.9, 0.1, Math.PI * 1.05, Math.PI * 1.6); ctx.stroke();
  }
}

// ------------------------------------------------------------ background walls / perimeter
function drawPerimeter() {
  // north wall: towering concrete with rivets, pipes, alcoves
  const g = ctx.createLinearGradient(0, 0, 0, 70);
  g.addColorStop(0, '#0c0e12'); g.addColorStop(1, '#1b2027');
  ctx.fillStyle = g; ctx.fillRect(0, 0, TW, 70);
  ctx.fillStyle = '#232930'; ctx.fillRect(0, 60, TW, 12);
  // riveted panels
  ctx.strokeStyle = 'rgba(0,0,0,0.5)'; ctx.lineWidth = 2;
  for (let x = 0; x < TW; x += 220) { ctx.strokeRect(x + 6, 4, 208, 54); ctx.fillStyle = '#3a3f45'; for (const rx of [x + 14, x + 206]) for (const ry of [12, 50]) { ctx.beginPath(); ctx.arc(rx, ry, 2.5, 0, Math.PI * 2); ctx.fill(); } }
  // arched sewer alcoves
  for (let x = 110; x < TW; x += 440) {
    ctx.fillStyle = '#07090b'; ctx.beginPath(); ctx.moveTo(x - 48, 70); ctx.lineTo(x - 48, 34); ctx.arc(x, 34, 48, Math.PI, 0); ctx.lineTo(x + 48, 70); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = '#2e343b'; ctx.lineWidth = 5; ctx.stroke();
    ctx.fillStyle = '#10151a'; for (let b = -36; b <= 36; b += 18) ctx.fillRect(x + b - 2, 20, 4, 50);
    ctx.fillStyle = '#10151a'; ctx.fillRect(x - 40, 40, 80, 4);
  }
  // ventilation fans slowly spinning
  for (let x = 330; x < TW; x += 440) {
    ctx.fillStyle = '#0a0c0f'; ctx.beginPath(); ctx.arc(x, 34, 24, 0, Math.PI * 2); ctx.fill();
    ctx.save(); ctx.translate(x, 34); ctx.rotate(time * 0.8 + x);
    ctx.fillStyle = '#343a41';
    for (let b = 0; b < 4; b++) { ctx.rotate(Math.PI / 2); ctx.beginPath(); ctx.ellipse(11, 0, 11, 4.5, 0.4, 0, Math.PI * 2); ctx.fill(); }
    ctx.restore();
    ctx.strokeStyle = '#454c54'; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(x, 34, 25, 0, Math.PI * 2); ctx.stroke();
    ctx.strokeStyle = 'rgba(90,98,106,0.6)'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(x - 24, 34); ctx.lineTo(x + 24, 34); ctx.moveTo(x, 10); ctx.lineTo(x, 58); ctx.stroke();
  }
  // horizontal rusted pipe along the wall with valve wheels
  ctx.fillStyle = '#4a3426'; ctx.fillRect(0, 76, TW, 12);
  ctx.fillStyle = '#6a4a32'; ctx.fillRect(0, 77, TW, 3);
  ctx.fillStyle = 'rgba(20,12,8,0.6)'; for (let x = 40; x < TW; x += 180) ctx.fillRect(x, 74, 8, 16);
  for (let x = 130; x < TW; x += 360) {
    ctx.save(); ctx.translate(x, 82); ctx.rotate(time * 0.15);
    ctx.strokeStyle = '#7a3a2a'; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(0, 0, 11, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(-11, 0); ctx.lineTo(11, 0); ctx.moveTo(0, -11); ctx.lineTo(0, 11); ctx.stroke(); ctx.restore();
  }
  // side walls
  ctx.fillStyle = '#14181d'; ctx.fillRect(0, 0, 44, TH); ctx.fillRect(TW - 44, 0, 44, TH);
  ctx.fillStyle = '#1e242b'; ctx.fillRect(36, 0, 8, TH); ctx.fillRect(TW - 44, 0, 8, TH);
  ctx.fillStyle = '#0f1216'; ctx.fillRect(0, TH - 54, TW, 54);
  ctx.fillStyle = '#232930'; ctx.fillRect(0, TH - 54, TW, 6);
  // catwalk railing silhouette along the north
  ctx.strokeStyle = 'rgba(8,10,12,0.9)'; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(0, 96); ctx.lineTo(TW, 96); ctx.stroke();
  ctx.lineWidth = 2; for (let x = 10; x < TW; x += 26) { ctx.beginPath(); ctx.moveTo(x, 90); ctx.lineTo(x, 104); ctx.stroke(); }
}

// ------------------------------------------------------------ building helpers
function shadowBlob(x, y, w, h) { ctx.fillStyle = 'rgba(0,0,0,0.38)'; ctx.beginPath(); ctx.ellipse(x + w / 2 + 14, y + h - 4, w * 0.58, 26, 0, 0, Math.PI * 2); ctx.fill(); }
function rivets(x, y, w, h, step) {
  ctx.fillStyle = 'rgba(150,150,150,0.35)';
  for (let i = x + 6; i < x + w - 4; i += step) { ctx.beginPath(); ctx.arc(i, y + 5, 1.8, 0, Math.PI * 2); ctx.fill(); ctx.beginPath(); ctx.arc(i, y + h - 5, 1.8, 0, Math.PI * 2); ctx.fill(); }
}
function concreteWall(x, y, w, h, base) {
  const g = ctx.createLinearGradient(0, y, 0, y + h);
  g.addColorStop(0, '#232930'); g.addColorStop(1, base || '#171b21');
  ctx.fillStyle = g; ctx.fillRect(x, y, w, h);
  // block seams
  ctx.strokeStyle = 'rgba(0,0,0,0.35)'; ctx.lineWidth = 1.5;
  for (let j = 1; j < h / 26; j++) { ctx.beginPath(); ctx.moveTo(x, y + j * 26); ctx.lineTo(x + w, y + j * 26); ctx.stroke(); }
  for (let j = 0; j < h / 26; j++) for (let i = (j % 2) * 30; i < w; i += 60) { ctx.beginPath(); ctx.moveTo(x + i, y + j * 26); ctx.lineTo(x + i, y + Math.min(h, (j + 1) * 26)); ctx.stroke(); }
  // grime streaks & damp base
  for (let i = 0; i < w / 40; i++) { const sx = x + 10 + i * 40 + rnd(i + x) * 20; ctx.fillStyle = 'rgba(0,0,0,0.18)'; ctx.fillRect(sx, y + 4, 3 + rnd(i) * 4, h * (0.3 + rnd(i + 3) * 0.6)); }
  const dg = ctx.createLinearGradient(0, y + h - 30, 0, y + h); dg.addColorStop(0, 'rgba(0,0,0,0)'); dg.addColorStop(1, 'rgba(0,0,0,0.45)');
  ctx.fillStyle = dg; ctx.fillRect(x, y + h - 30, w, 30);
  ctx.strokeStyle = '#0b0d10'; ctx.lineWidth = 3; ctx.strokeRect(x, y, w, h);
}
function roofTop(x, y, w, d, col, rust) {
  // 3/4 roof: top face drawn above the wall top, slightly inset back edge
  ctx.fillStyle = col; ctx.beginPath(); ctx.moveTo(x + 16, y - d); ctx.lineTo(x + w - 16, y - d); ctx.lineTo(x + w + 6, y); ctx.lineTo(x - 6, y); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = '#0b0d10'; ctx.lineWidth = 3; ctx.stroke();
  ctx.save(); ctx.beginPath(); ctx.moveTo(x + 16, y - d); ctx.lineTo(x + w - 16, y - d); ctx.lineTo(x + w + 6, y); ctx.lineTo(x - 6, y); ctx.closePath(); ctx.clip();
  ctx.strokeStyle = 'rgba(0,0,0,0.28)'; ctx.lineWidth = 2;
  for (let i = x - 10; i < x + w + 10; i += 14) { ctx.beginPath(); ctx.moveTo(i + 8, y - d); ctx.lineTo(i, y); ctx.stroke(); }
  if (rust) for (let i = 0; i < 6; i++) { ctx.fillStyle = 'rgba(110,60,32,' + (0.18 + rnd(i + x) * 0.2) + ')'; ctx.beginPath(); ctx.ellipse(x + rnd(i * 3 + x) * w, y - rnd(i + 2) * d, 14 + rnd(i) * 20, 6 + rnd(i + 5) * 6, 0, 0, Math.PI * 2); ctx.fill(); }
  ctx.fillStyle = 'rgba(255,255,255,0.05)'; ctx.fillRect(x - 6, y - 6, w + 12, 6);
  ctx.restore();
}
function stencilSign(x, y, label, w, flickSeed) {
  // weathered painted steel plate, hung by chains
  const h = 36;
  ctx.strokeStyle = '#2a2d31'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(x - w / 2 + 12, y - h); ctx.lineTo(x - w / 2 + 12, y - h - 22); ctx.moveTo(x + w / 2 - 12, y - h); ctx.lineTo(x + w / 2 - 12, y - h - 22); ctx.stroke();
  const g = ctx.createLinearGradient(0, y - h, 0, y);
  g.addColorStop(0, '#3a3d40'); g.addColorStop(1, '#26282b');
  ctx.fillStyle = g; rr(x - w / 2, y - h, w, h, 3); ctx.fill();
  ctx.strokeStyle = '#15171a'; ctx.lineWidth = 2.5; ctx.stroke();
  ctx.fillStyle = '#8a8d90'; for (const sx of [x - w / 2 + 6, x + w / 2 - 6]) for (const sy of [y - h + 6, y - 6]) { ctx.beginPath(); ctx.arc(sx, sy, 2, 0, Math.PI * 2); ctx.fill(); }
  // rust patches
  ctx.fillStyle = 'rgba(120,62,30,0.35)'; ctx.beginPath(); ctx.ellipse(x - w * 0.32, y - 8, 10, 5, 0.3, 0, Math.PI * 2); ctx.fill(); ctx.beginPath(); ctx.ellipse(x + w * 0.36, y - h + 8, 8, 4, 0, 0, Math.PI * 2); ctx.fill();
  const f = flickSeed == null ? 1 : flick(flickSeed, 1);
  ctx.save(); ctx.globalAlpha = 0.55 + 0.45 * f;
  ctx.font = 'bold 21px ' + FONT; ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = 'rgba(0,0,0,0.6)'; ctx.fillText(label, x + 1.5, y - 9 + 1.5);
  ctx.fillStyle = '#e2c28a'; ctx.fillText(label, x, y - 9);
  ctx.restore();
  // stencil breaks
  ctx.fillStyle = '#2f3134'; ctx.fillRect(x - w * 0.2, y - h + 2, 2, h - 4);
}
function cagedLamp(x, y, seed, scale) {
  const s = scale || 1, f = flick(seed || 0, 1.3);
  ctx.save(); ctx.translate(x, y); ctx.scale(s, s);
  ctx.fillStyle = '#2b2e32'; ctx.fillRect(-10, -8, 20, 6);
  pool(0, 6, 46, SODIUM, 0.35 * f);
  ctx.fillStyle = 'rgba(240,196,120,' + (0.95 * f) + ')'; ctx.beginPath(); ctx.ellipse(0, 6, 6, 8, 0, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#3b3e42'; ctx.lineWidth = 1.6;
  ctx.beginPath(); ctx.moveTo(-8, -2); ctx.lineTo(-9, 12); ctx.quadraticCurveTo(0, 20, 9, 12); ctx.lineTo(8, -2); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(0, -2); ctx.lineTo(0, 17); ctx.moveTo(-8.5, 6); ctx.lineTo(8.5, 6); ctx.stroke();
  ctx.restore();
}

// ------------------------------------------------------------ district buildings (drawn with base = bottom edge)
function drawForge(d) {
  const { x, y, w, h } = d, bot = y + h;
  shadowBlob(x, y, w, h);
  roofTop(x, y, w, 70, '#3a3330', true);
  // chimney
  ctx.fillStyle = '#2a2522'; ctx.fillRect(x + w - 80, y - 130, 40, 70); ctx.fillStyle = '#3d3430'; ctx.fillRect(x + w - 84, y - 134, 48, 10);
  concreteWall(x, y, w, h, '#16191e');
  // corrugated iron awning over the front
  ctx.save();
  ctx.beginPath(); ctx.moveTo(x - 14, y + 70); ctx.lineTo(x + w + 14, y + 70); ctx.lineTo(x + w + 22, y + 112); ctx.lineTo(x - 22, y + 112); ctx.closePath();
  const ag = ctx.createLinearGradient(0, y + 70, 0, y + 112); ag.addColorStop(0, '#4a4038'); ag.addColorStop(1, '#2e2824'); ctx.fillStyle = ag; ctx.fill();
  ctx.clip();
  for (let i = x - 22; i < x + w + 22; i += 11) { ctx.fillStyle = 'rgba(0,0,0,0.28)'; ctx.fillRect(i, y + 66, 4, 50); ctx.fillStyle = 'rgba(255,255,255,0.05)'; ctx.fillRect(i + 4, y + 66, 2, 50); }
  for (let i = 0; i < 8; i++) { ctx.fillStyle = 'rgba(128,66,34,0.35)'; ctx.beginPath(); ctx.ellipse(x + rnd(i + 5) * w, y + 80 + rnd(i + 8) * 28, 12, 4, 0, 0, Math.PI * 2); ctx.fill(); }
  ctx.restore();
  ctx.strokeStyle = '#14100e'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(x - 22, y + 112); ctx.lineTo(x + w + 22, y + 112); ctx.stroke();
  // awning posts
  ctx.fillStyle = '#3a2c22'; ctx.fillRect(x - 16, y + 112, 7, bot - y - 112); ctx.fillRect(x + w + 9, y + 112, 7, bot - y - 112);
  // glowing coal forge hearth
  const fx = x + 62, fy = bot - 16;
  ctx.fillStyle = '#2b2622'; ctx.fillRect(fx - 44, fy - 86, 88, 86); ctx.strokeStyle = '#0d0b0a'; ctx.lineWidth = 3; ctx.strokeRect(fx - 44, fy - 86, 88, 86);
  ctx.fillStyle = '#3a3330'; for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) { if ((r + c) % 2) continue; ctx.fillRect(fx - 42 + c * 21, fy - 84 + r * 12, 19, 10); }
  const glow = 0.8 + 0.2 * Math.sin(time * 6);
  ctx.fillStyle = '#080605'; ctx.beginPath(); ctx.moveTo(fx - 30, fy); ctx.lineTo(fx - 30, fy - 44); ctx.arc(fx, fy - 44, 30, Math.PI, 0); ctx.lineTo(fx + 30, fy); ctx.closePath(); ctx.fill();
  const hg = ctx.createRadialGradient(fx, fy - 20, 3, fx, fy - 20, 40); hg.addColorStop(0, 'rgba(255,220,130,' + glow + ')'); hg.addColorStop(0.5, 'rgba(240,120,30,0.85)'); hg.addColorStop(1, 'rgba(120,30,10,0)');
  ctx.fillStyle = hg; ctx.fillRect(fx - 44, fy - 70, 88, 70);
  for (let i = 0; i < 4; i++) { const fl = Math.sin(time * 9 + i * 1.7) * 4; ctx.fillStyle = i % 2 ? '#ffd27a' : '#ff8a2a'; ctx.beginPath(); ctx.moveTo(fx - 18 + i * 11, fy - 4); ctx.quadraticCurveTo(fx - 22 + i * 11 + fl, fy - 26, fx - 14 + i * 11, fy - 34 - fl); ctx.quadraticCurveTo(fx - 8 + i * 11, fy - 20, fx - 8 + i * 11, fy - 4); ctx.fill(); }
  pool(fx, fy - 10, 170, 'rgba(240,140,50,A)', 0.32 * glow);
  // rising embers
  for (let i = 0; i < 9; i++) { const t = (time * 0.5 + i / 9) % 1; ctx.fillStyle = 'rgba(255,' + (170 - i * 8) + ',70,' + (1 - t) + ')'; ctx.fillRect(fx - 16 + Math.sin(i * 2 + time * 3) * 18 + i * 3, fy - 30 - t * 90, 3, 3); }
  // chimney smoke
  for (let i = 0; i < 5; i++) { const t = (time * 0.25 + i / 5) % 1; ctx.fillStyle = 'rgba(90,90,95,' + (0.28 * (1 - t)) + ')'; ctx.beginPath(); ctx.arc(x + w - 60 + Math.sin(time + i) * 10 + t * 26, y - 136 - t * 70, 8 + t * 18, 0, Math.PI * 2); ctx.fill(); }
  // anvil
  const ax = x + 180, ay = bot - 14;
  ctx.fillStyle = '#3b2a1c'; ctx.fillRect(ax - 16, ay - 22, 32, 22);
  ctx.fillStyle = '#4b4f57'; ctx.beginPath(); ctx.moveTo(ax - 34, ay - 40); ctx.lineTo(ax + 22, ay - 40); ctx.lineTo(ax + 40, ay - 32); ctx.lineTo(ax + 16, ay - 27); ctx.lineTo(ax + 12, ay - 22); ctx.lineTo(ax - 20, ay - 22); ctx.lineTo(ax - 18, ay - 28); ctx.lineTo(ax - 30, ay - 32); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#6a6f78'; ctx.fillRect(ax - 32, ay - 40, 52, 3);
  // hanging tools on a rack
  ctx.fillStyle = '#3b2f24'; ctx.fillRect(x + 226, y + 124, 80, 5);
  for (let i = 0; i < 4; i++) { ctx.save(); ctx.translate(x + 236 + i * 19, y + 130); ctx.rotate(Math.sin(time * 1.2 + i) * 0.04 + (i % 2 ? 0.1 : -0.05)); ctx.fillStyle = '#5a3e26'; ctx.fillRect(-2, 0, 4, 30); ctx.fillStyle = '#8d93a0'; if (i % 2) { ctx.fillRect(-9, 26, 18, 8); } else { ctx.beginPath(); ctx.moveTo(-3, 24); ctx.lineTo(3, 24); ctx.lineTo(5, 40); ctx.lineTo(-5, 40); ctx.fill(); } ctx.restore(); }
  cagedLamp(x + w - 40, y + 126, 2);
  stencilSign(x + w / 2, y + 60, 'FORGE', 120, 1);
}
function drawTownQuestBoard(d) { // [QUESTFIX] was drawQuests(d): shadowed the Quest Board modal's drawQuests(m, top)
  const { x, y, w, h } = d, bot = y + h;
  shadowBlob(x, y, w, h);
  roofTop(x, y, w, 60, '#33302c', true);
  concreteWall(x, y, w, h, '#171a1f');
  // metal frame bounty board with cork
  const bx = x + 30, by = y + 50, bw = w - 60, bh = 140;
  ctx.fillStyle = '#3b3f44'; ctx.fillRect(bx - 8, by - 8, bw + 16, bh + 16);
  ctx.fillStyle = '#6b4e30'; ctx.fillRect(bx, by, bw, bh);
  ctx.fillStyle = 'rgba(0,0,0,0.15)'; for (let i = 0; i < 40; i++) ctx.fillRect(bx + rnd(i) * bw, by + rnd(i + 7) * bh, 2, 2);
  rivets(bx - 8, by - 8, bw + 16, bh + 16, 30);
  // pinned posters
  for (let i = 0; i < 6; i++) {
    const px = bx + 12 + (i % 3) * 86, py = by + 12 + Math.floor(i / 3) * 62;
    ctx.save(); ctx.translate(px + 32, py + 24); ctx.rotate((rnd(i + 3) - 0.5) * 0.16);
    ctx.fillStyle = i % 2 ? '#c9b896' : '#bfae8c'; ctx.fillRect(-32, -24, 64, 50);
    ctx.fillStyle = '#3a2c1c'; ctx.font = 'bold 8px ' + FONT; ctx.textAlign = 'center'; ctx.fillText(i % 2 ? 'WANTED' : 'BOUNTY', 0, -13);
    ctx.fillStyle = '#5a4632'; ctx.fillRect(-12, -8, 24, 18); ctx.fillStyle = '#8a7358'; ctx.fillRect(-24, 14, 48, 2); ctx.fillRect(-18, 18, 36, 2);
    ctx.fillStyle = '#a3261e'; ctx.beginPath(); ctx.arc(0, -21, 3, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }
  // fluttering notes
  for (let i = 0; i < 3; i++) { const nx = bx + 60 + i * 80, ny = by + bh - 20; const fl = Math.sin(time * 3 + i) * 3; ctx.fillStyle = '#d8c9a4'; ctx.beginPath(); ctx.moveTo(nx, ny - 18); ctx.lineTo(nx + 22, ny - 18); ctx.lineTo(nx + 22 + fl, ny + 8); ctx.lineTo(nx + fl, ny + 8); ctx.closePath(); ctx.fill(); ctx.fillStyle = '#a3261e'; ctx.beginPath(); ctx.arc(nx + 11, ny - 16, 2.5, 0, Math.PI * 2); ctx.fill(); }
  // hooded lamp above board
  const lx = x + w / 2;
  ctx.fillStyle = '#2a2d31'; ctx.fillRect(lx - 2, y + 4, 4, 20);
  ctx.fillStyle = '#2f3338'; ctx.beginPath(); ctx.moveTo(lx - 22, y + 32); ctx.lineTo(lx + 22, y + 32); ctx.lineTo(lx + 10, y + 20); ctx.lineTo(lx - 10, y + 20); ctx.closePath(); ctx.fill();
  const f = flick(4, 1);
  ctx.fillStyle = 'rgba(240,196,120,' + 0.9 * f + ')'; ctx.beginPath(); ctx.ellipse(lx, y + 36, 7, 5, 0, 0, Math.PI * 2); ctx.fill();
  const lg = ctx.createLinearGradient(0, y + 36, 0, by + bh); lg.addColorStop(0, 'rgba(226,160,78,' + 0.28 * f + ')'); lg.addColorStop(1, 'rgba(226,160,78,0)');
  ctx.fillStyle = lg; ctx.beginPath(); ctx.moveTo(lx - 16, y + 36); ctx.lineTo(lx + 16, y + 36); ctx.lineTo(lx + 120, by + bh); ctx.lineTo(lx - 120, by + bh); ctx.closePath(); ctx.fill();
  stencilSign(x + w / 2, y + 44 - 6, 'QUESTS', 124, 3);
}
function drawTrain(d) {
  const { x, y, w, h } = d, bot = y + h;
  shadowBlob(x, y, w, h);
  // chain-link fence backing
  ctx.fillStyle = '#1a1e23'; ctx.fillRect(x, y - 20, w, 30);
  ctx.strokeStyle = 'rgba(120,130,140,0.35)'; ctx.lineWidth = 1;
  ctx.save(); ctx.beginPath(); ctx.rect(x, y - 70, w, 90); ctx.clip();
  for (let i = -90; i < w + 90; i += 12) { ctx.beginPath(); ctx.moveTo(x + i, y - 70); ctx.lineTo(x + i + 90, y + 20); ctx.stroke(); ctx.beginPath(); ctx.moveTo(x + i, y + 20); ctx.lineTo(x + i + 90, y - 70); ctx.stroke(); }
  ctx.restore();
  ctx.fillStyle = '#3a3f45'; ctx.fillRect(x, y - 74, w, 5);
  for (let i = 0; i <= w; i += 110) ctx.fillRect(x + i - 3, y - 76, 6, 96);
  roofTop(x, y + 20, w, 40, '#35383b', true);
  concreteWall(x, y + 20, w, h - 20, '#171a1f');
  // heavy steel rack
  ctx.fillStyle = '#3d434a'; ctx.fillRect(x + 20, y + 60, 10, bot - y - 70); ctx.fillRect(x + w - 30, y + 60, 10, bot - y - 70); ctx.fillRect(x + 20, y + 58, w - 40, 8);
  rivets(x + 20, y + 58, w - 40, 8, 24);
  // hanging heavy bag
  const hx = x + 90;
  ctx.strokeStyle = '#6a6e74'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(hx, y + 66); ctx.lineTo(hx + Math.sin(time * 1.6) * 3, y + 92); ctx.stroke();
  ctx.save(); ctx.translate(hx, y + 92); ctx.rotate(Math.sin(time * 1.6) * 0.07);
  const bg = ctx.createLinearGradient(-18, 0, 18, 0); bg.addColorStop(0, '#3a2a22'); bg.addColorStop(0.5, '#6a4632'); bg.addColorStop(1, '#2e211a');
  ctx.fillStyle = bg; rr(-19, 0, 38, 84, 14); ctx.fill();
  ctx.strokeStyle = '#1c1510'; ctx.lineWidth = 2; ctx.stroke();
  ctx.fillStyle = '#8a7a5a'; ctx.fillRect(-19, 18, 38, 4); ctx.fillRect(-19, 62, 38, 4);
  ctx.restore();
  // target dummy
  const dx = x + 235;
  ctx.fillStyle = '#3b2f24'; ctx.fillRect(dx - 4, y + 120, 8, bot - y - 130);
  ctx.fillStyle = '#9a8460'; rr(dx - 20, y + 96, 40, 54, 12); ctx.fill();
  ctx.fillStyle = '#b59a70'; ctx.beginPath(); ctx.arc(dx, y + 86, 14, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#7a2a22'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(dx, y + 122, 12, 0, Math.PI * 2); ctx.stroke(); ctx.beginPath(); ctx.arc(dx, y + 122, 6, 0, Math.PI * 2); ctx.stroke();
  // weights
  ctx.fillStyle = '#2b2f34'; for (let i = 0; i < 3; i++) { ctx.beginPath(); ctx.arc(x + 150 + i * 16, bot - 22, 9, 0, Math.PI * 2); ctx.fill(); ctx.strokeStyle = '#4a5058'; ctx.lineWidth = 2; ctx.stroke(); }
  cagedLamp(x + w / 2 + 20, y + 74, 5);
  stencilSign(x + w / 2, y + 44, 'TRAIN', 120, 5);
}
function drawSkins(d) {
  const { x, y, w, h } = d, bot = y + h;
  shadowBlob(x, y, w, h);
  roofTop(x, y, w, 50, '#3a322a', false);
  concreteWall(x, y, w, h, '#181b20');
  // canvas tarp & stitched leather awning
  ctx.save();
  ctx.beginPath(); ctx.moveTo(x - 16, y + 40); ctx.lineTo(x + w + 16, y + 40); ctx.lineTo(x + w + 26, y + 96); ctx.lineTo(x - 26, y + 96); ctx.closePath();
  ctx.fillStyle = '#6b5a40'; ctx.fill(); ctx.clip();
  for (let i = 0; i < 9; i++) { ctx.fillStyle = i % 2 ? 'rgba(120,70,50,0.55)' : 'rgba(150,130,96,0.55)'; ctx.fillRect(x - 26 + i * ((w + 52) / 9), y + 38, (w + 52) / 9, 60); }
  ctx.strokeStyle = 'rgba(230,210,170,0.35)'; ctx.setLineDash([4, 4]); ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(x - 26, y + 88); ctx.lineTo(x + w + 26, y + 88); ctx.stroke(); ctx.setLineDash([]);
  ctx.restore();
  // scalloped leather edge, gently swaying
  for (let i = 0; i < 9; i++) { const ww = (w + 52) / 9; ctx.fillStyle = i % 2 ? '#6e4432' : '#8a7654'; ctx.beginPath(); ctx.arc(x - 26 + (i + 0.5) * ww, y + 96, ww / 2, 0, Math.PI); ctx.fill(); }
  ctx.fillStyle = '#3a2c20'; ctx.fillRect(x - 18, y + 96, 6, bot - y - 96); ctx.fillRect(x + w + 12, y + 96, 6, bot - y - 96);
  // pipe clothing rack with hanging cloaks
  ctx.strokeStyle = '#5a5f66'; ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(x + 26, y + 118); ctx.lineTo(x + 190, y + 118); ctx.stroke();
  ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(x + 30, y + 118); ctx.lineTo(x + 30, bot - 10); ctx.moveTo(x + 186, y + 118); ctx.lineTo(x + 186, bot - 10); ctx.stroke();
  const cols = ['#6e3a4a', '#3e5566', '#6a5a34', '#44503a', '#5a4460'];
  for (let i = 0; i < 5; i++) {
    const hx = x + 44 + i * 29, sw = Math.sin(time * 1.6 + i) * 2;
    ctx.strokeStyle = '#a8a090'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(hx, y + 118); ctx.lineTo(hx, y + 126); ctx.stroke();
    ctx.fillStyle = cols[i]; ctx.beginPath(); ctx.moveTo(hx - 7, y + 126); ctx.lineTo(hx + 7, y + 126); ctx.lineTo(hx + 12 + sw, y + 186); ctx.lineTo(hx - 12 + sw, y + 186); ctx.closePath(); ctx.fill();
    ctx.fillStyle = 'rgba(0,0,0,0.25)'; ctx.fillRect(hx + 2, y + 130, 4, 54);
    ctx.fillStyle = '#b8a070'; ctx.fillRect(hx - 6, y + 140, 12, 3);
  }
  // mirror
  ctx.fillStyle = '#3a2f24'; rr(x + 220, y + 110, 50, 96, 22); ctx.fill();
  const mg = ctx.createLinearGradient(x + 224, y + 114, x + 266, y + 200); mg.addColorStop(0, '#7d8a92'); mg.addColorStop(0.5, '#4d5a64'); mg.addColorStop(1, '#38424a');
  ctx.fillStyle = mg; rr(x + 226, y + 116, 38, 84, 18); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.18)'; ctx.beginPath(); ctx.moveTo(x + 234, y + 124); ctx.lineTo(x + 240, y + 124); ctx.lineTo(x + 232, y + 176); ctx.lineTo(x + 228, y + 170); ctx.fill();
  // warm desk lamp on counter side
  ctx.strokeStyle = '#2e2a26'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(x + 296, bot - 12); ctx.lineTo(x + 296, bot - 50); ctx.lineTo(x + 282, bot - 60); ctx.stroke();
  const f = flick(7, 0.8); ctx.fillStyle = '#4a3a28'; ctx.beginPath(); ctx.moveTo(x + 270, bot - 56); ctx.lineTo(x + 294, bot - 56); ctx.lineTo(x + 288, bot - 68); ctx.lineTo(x + 276, bot - 68); ctx.fill();
  pool(x + 282, bot - 40, 70, SODIUM, 0.4 * f);
  // buzzing muted sign
  const bz = (Math.sin(time * 23) > 0.93) ? 0.6 : 1;
  ctx.save(); ctx.globalAlpha = bz; stencilSign(x + w / 2, y + 34, 'SKINS', 116, null); ctx.restore();
}
function drawShop(d) {
  const { x, y, w, h } = d, bot = y + h;
  shadowBlob(x, y, w, h);
  roofTop(x, y, w, 56, '#34373a', true);
  concreteWall(x, y, w, h, '#171a1f');
  // reinforced roll-up shutter, partly raised
  const sx = x + 40, sw = w - 80, sy = y + 50, sh = 120;
  ctx.fillStyle = '#0b0d10'; ctx.fillRect(sx, sy, sw, sh);
  const shutH = 34;
  const sg = ctx.createLinearGradient(sx, 0, sx + sw, 0); sg.addColorStop(0, '#3a3f45'); sg.addColorStop(0.5, '#4a5058'); sg.addColorStop(1, '#34393f');
  ctx.fillStyle = sg; ctx.fillRect(sx, sy, sw, shutH);
  ctx.strokeStyle = 'rgba(0,0,0,0.45)'; ctx.lineWidth = 2; for (let j = sy + 7; j < sy + shutH; j += 7) { ctx.beginPath(); ctx.moveTo(sx, j); ctx.lineTo(sx + sw, j); ctx.stroke(); }
  ctx.fillStyle = 'rgba(120,64,34,0.35)'; ctx.beginPath(); ctx.ellipse(sx + 40, sy + 20, 18, 8, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#2a2e33'; ctx.fillRect(sx - 8, sy - 6, 8, sh + 6); ctx.fillRect(sx + sw, sy - 6, 8, sh + 6);
  // shelf with glinting potion bottles
  ctx.fillStyle = '#3a2c20'; ctx.fillRect(sx + 10, sy + 84, sw - 20, 6); ctx.fillRect(sx + 10, sy + 112, sw - 20, 6);
  const pc = ['#b83a3a', '#3a7ab8', '#4a9a5a', '#b89a3a', '#8a4ab0', '#b85a3a'];
  for (let r = 0; r < 2; r++) for (let i = 0; i < 8; i++) {
    const px = sx + 18 + i * ((sw - 40) / 8), py = sy + 84 + r * 28;
    ctx.fillStyle = pc[(i + r * 2) % pc.length]; rr(px, py - 18, 12, 18, 4); ctx.fill();
    ctx.fillStyle = '#6b5236'; ctx.fillRect(px + 4, py - 22, 4, 5);
    const gl = (Math.sin(time * 2.5 + i * 1.3 + r) + 1) / 2;
    ctx.fillStyle = 'rgba(255,255,255,' + (0.15 + gl * 0.5) + ')'; ctx.fillRect(px + 2, py - 15, 2, 10);
  }
  // counter
  ctx.fillStyle = '#3e2f22'; ctx.fillRect(sx - 6, bot - 40, sw + 12, 40); ctx.fillStyle = '#56402c'; ctx.fillRect(sx - 10, bot - 46, sw + 20, 8);
  ctx.strokeStyle = '#1c140e'; ctx.lineWidth = 2; ctx.strokeRect(sx - 6, bot - 40, sw + 12, 40);
  // hanging scale
  const scx = x + w - 26;
  ctx.strokeStyle = '#7a7050'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(scx, y + 60); ctx.lineTo(scx, y + 80); ctx.moveTo(scx - 20, y + 80); ctx.lineTo(scx + 20, y + 80); ctx.stroke();
  const tilt = Math.sin(time * 1.3) * 2;
  ctx.beginPath(); ctx.moveTo(scx - 20, y + 80); ctx.lineTo(scx - 20, y + 96 + tilt); ctx.moveTo(scx + 20, y + 80); ctx.lineTo(scx + 20, y + 96 - tilt); ctx.stroke();
  ctx.fillStyle = '#8a7a48'; ctx.beginPath(); ctx.ellipse(scx - 20, y + 98 + tilt, 11, 4, 0, 0, Math.PI); ctx.fill(); ctx.beginPath(); ctx.ellipse(scx + 20, y + 98 - tilt, 11, 4, 0, 0, Math.PI); ctx.fill();
  // crates
  drawCrate(x + 20, bot - 2, 34); drawCrate(x + w - 18, bot - 2, 30);
  stencilSign(x + w / 2, y + 42, 'SHOP', 112, 9);
}
function drawCrate(x, base, s) {
  ctx.fillStyle = 'rgba(0,0,0,0.35)'; ctx.beginPath(); ctx.ellipse(x + 4, base, s * 0.7, 6, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#5a432c'; ctx.fillRect(x - s / 2, base - s, s, s);
  ctx.fillStyle = '#6b5136'; ctx.fillRect(x - s / 2, base - s, s, 4);
  ctx.strokeStyle = '#2e2114'; ctx.lineWidth = 2.5; ctx.strokeRect(x - s / 2, base - s, s, s);
  ctx.beginPath(); ctx.moveTo(x - s / 2, base - s); ctx.lineTo(x + s / 2, base); ctx.moveTo(x + s / 2, base - s); ctx.lineTo(x - s / 2, base); ctx.stroke();
  ctx.fillStyle = '#3d3a34'; for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) ctx.fillRect(x + a * s / 2 - 3, base - s / 2 + b * s / 2 - 3, 6, 6);
}
function drawBarrel(x, base) {
  ctx.fillStyle = 'rgba(0,0,0,0.35)'; ctx.beginPath(); ctx.ellipse(x + 4, base, 20, 6, 0, 0, Math.PI * 2); ctx.fill();
  const g = ctx.createLinearGradient(x - 16, 0, x + 16, 0); g.addColorStop(0, '#3a2a1c'); g.addColorStop(0.45, '#6a4a2e'); g.addColorStop(1, '#33241a');
  ctx.fillStyle = g; rr(x - 16, base - 40, 32, 40, 6); ctx.fill();
  ctx.strokeStyle = '#1e150e'; ctx.lineWidth = 2; ctx.stroke();
  ctx.fillStyle = '#4a4d50'; ctx.fillRect(x - 16, base - 33, 32, 4); ctx.fillRect(x - 16, base - 12, 32, 4);
  ctx.fillStyle = '#7a5838'; ctx.beginPath(); ctx.ellipse(x, base - 39, 14, 4, 0, 0, Math.PI * 2); ctx.fill();
}
function drawSandbags(x, base) {
  for (let r = 0; r < 2; r++) for (let i = 0; i < 3 - r; i++) {
    const bx = x - 30 + i * 28 + r * 14, by = base - r * 13;
    ctx.fillStyle = r ? '#6a6048' : '#5e5640'; rr(bx - 15, by - 14, 30, 14, 6); ctx.fill();
    ctx.strokeStyle = '#2e2a1e'; ctx.lineWidth = 1.5; ctx.stroke();
  }
}
function drawLampPost(x, base, seed) {
  ctx.fillStyle = 'rgba(0,0,0,0.4)'; ctx.beginPath(); ctx.ellipse(x + 8, base, 22, 7, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#2e3135'; ctx.fillRect(x - 9, base - 10, 18, 10);
  const g = ctx.createLinearGradient(x - 4, 0, x + 4, 0); g.addColorStop(0, '#2a2d30'); g.addColorStop(0.5, '#4a4a46'); g.addColorStop(1, '#26282a');
  ctx.fillStyle = g; ctx.fillRect(x - 4, base - 124, 8, 116);
  ctx.fillStyle = 'rgba(120,62,30,0.45)'; ctx.fillRect(x - 3, base - 60, 3, 26);
  ctx.fillStyle = '#2e3135'; ctx.fillRect(x - 3, base - 128, 26, 5);
  cagedLamp(x + 20, base - 124, seed, 1.3);
}
function drawBrazier(x, base, seed) {
  ctx.fillStyle = 'rgba(0,0,0,0.4)'; ctx.beginPath(); ctx.ellipse(x + 4, base, 24, 7, 0, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#2a2c2f'; ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(x - 14, base); ctx.lineTo(x - 6, base - 22); ctx.moveTo(x + 14, base); ctx.lineTo(x + 6, base - 22); ctx.moveTo(x, base); ctx.lineTo(x, base - 22); ctx.stroke();
  ctx.fillStyle = '#3a3632'; ctx.beginPath(); ctx.moveTo(x - 22, base - 36); ctx.lineTo(x + 22, base - 36); ctx.lineTo(x + 14, base - 20); ctx.lineTo(x - 14, base - 20); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = '#15130f'; ctx.lineWidth = 2; ctx.stroke();
  const f = flick(seed, 1.7);
  for (let i = 0; i < 4; i++) { const fl = Math.sin(time * 8 + i * 1.9 + seed) * 4; ctx.fillStyle = ['#ffcf7a', '#f09a3a', '#e0702a', '#ffdca0'][i]; ctx.globalAlpha = 0.85 * f; ctx.beginPath(); ctx.moveTo(x - 14 + i * 8, base - 34); ctx.quadraticCurveTo(x - 16 + i * 8 + fl, base - 52, x - 10 + i * 8, base - 60 - fl - (i === 1 ? 8 : 0)); ctx.quadraticCurveTo(x - 4 + i * 8, base - 46, x - 6 + i * 8, base - 34); ctx.fill(); }
  ctx.globalAlpha = 1;
  pool(x, base - 30, 150, SODIUM, 0.3 * f);
}
function drawVent(x, base) {
  // central steam vent / drainage grate centerpiece with rusty streetlamp beside
  ctx.fillStyle = 'rgba(0,0,0,0.35)'; ctx.beginPath(); ctx.ellipse(x, base + 2, 60, 16, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#2a2e33'; ctx.beginPath(); ctx.ellipse(x, base - 8, 52, 26, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#0d0f12'; ctx.beginPath(); ctx.ellipse(x, base - 12, 44, 21, 0, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#3d434a'; ctx.lineWidth = 3;
  for (let i = -36; i <= 36; i += 9) { const hh = Math.sqrt(Math.max(0, 1 - (i / 44) ** 2)) * 19; ctx.beginPath(); ctx.moveTo(x + i, base - 12 - hh); ctx.lineTo(x + i, base - 12 + hh); ctx.stroke(); }
  ctx.strokeStyle = '#4a4038'; ctx.lineWidth = 3; ctx.beginPath(); ctx.ellipse(x, base - 10, 52, 26, 0, 0, Math.PI * 2); ctx.stroke();
  steam(x, base - 16, 1.4, 0);
}
function steam(x, y, s, seed) {
  for (let i = 0; i < 6; i++) {
    const t = (time * 0.3 + i / 6 + seed) % 1;
    ctx.fillStyle = 'rgba(170,180,190,' + (0.22 * (1 - t) * Math.min(1, t * 6)) + ')';
    ctx.beginPath(); ctx.arc(x + Math.sin(time * 1.2 + i * 2 + seed) * 10 * s + t * 14, y - t * 80 * s, (5 + t * 16) * s, 0, Math.PI * 2); ctx.fill();
  }
}
function drawPillar(x, base) {
  ctx.fillStyle = 'rgba(0,0,0,0.4)'; ctx.beginPath(); ctx.ellipse(x + 10, base, 40, 12, 0, 0, Math.PI * 2); ctx.fill();
  const g = ctx.createLinearGradient(x - 28, 0, x + 28, 0); g.addColorStop(0, '#14171c'); g.addColorStop(0.5, '#262c33'); g.addColorStop(1, '#12151a');
  ctx.fillStyle = g; ctx.fillRect(x - 26, base - 250, 52, 250);
  ctx.fillStyle = '#2b3138'; ctx.fillRect(x - 32, base - 22, 64, 22); ctx.fillRect(x - 32, base - 256, 64, 12);
  ctx.fillStyle = '#4a4f55'; for (let j = 0; j < 6; j++) { ctx.beginPath(); ctx.arc(x - 20, base - 40 - j * 36, 2.2, 0, Math.PI * 2); ctx.fill(); ctx.beginPath(); ctx.arc(x + 20, base - 40 - j * 36, 2.2, 0, Math.PI * 2); ctx.fill(); }
  ctx.fillStyle = 'rgba(0,0,0,0.25)'; ctx.fillRect(x + 8, base - 240, 4, 200);
  ctx.strokeStyle = '#0b0d10'; ctx.lineWidth = 2; ctx.strokeRect(x - 26, base - 250, 52, 250);
}
function drawAbyss(d) {
  const { x, y, w, h } = d;
  shadowBlob(x, y, w, h);
  // heavy riveted industrial blast-door frame set into the east wall, descending stairs
  const cx = x + w / 2;
  ctx.fillStyle = '#23272c'; ctx.fillRect(x - 20, y - 40, w + 40, h + 40);
  ctx.fillStyle = '#2e333a'; ctx.fillRect(x - 10, y - 30, w + 20, 20);
  rivets(x - 20, y - 40, w + 40, h + 40, 26);
  // doorway
  const dx = x + 26, dw = w - 52, dy = y + 20, dh = h - 30;
  ctx.fillStyle = '#050507'; ctx.fillRect(dx, dy, dw, dh);
  // descending steps fading into dark
  for (let i = 0; i < 8; i++) {
    const t = i / 8, sy = dy + dh - 14 - i * 22, inset = i * 5;
    const g = 40 - i * 4;
    ctx.fillStyle = 'rgb(' + g + ',' + (g + 2) + ',' + (g + 4) + ')';
    ctx.fillRect(dx + 8 + inset, sy, dw - 16 - inset * 2, 16);
    ctx.fillStyle = 'rgba(160,150,140,' + (0.18 - i * 0.02) + ')'; ctx.fillRect(dx + 8 + inset, sy, dw - 16 - inset * 2, 3);
  }
  // blast door leaves slid open
  const lg = ctx.createLinearGradient(x, 0, x + 30, 0); lg.addColorStop(0, '#3a3d40'); lg.addColorStop(1, '#26292c');
  ctx.fillStyle = lg; ctx.fillRect(x - 4, dy - 6, 30, dh + 6); ctx.fillRect(x + w - 26, dy - 6, 30, dh + 6);
  ctx.strokeStyle = '#121416'; ctx.lineWidth = 2; ctx.strokeRect(x - 4, dy - 6, 30, dh + 6); ctx.strokeRect(x + w - 26, dy - 6, 30, dh + 6);
  ctx.fillStyle = '#6a6d70'; for (let j = 0; j < 6; j++) { ctx.beginPath(); ctx.arc(x + 11, dy + 10 + j * 42, 3, 0, Math.PI * 2); ctx.fill(); ctx.beginPath(); ctx.arc(x + w - 11, dy + 10 + j * 42, 3, 0, Math.PI * 2); ctx.fill(); }
  // hazard chevrons, weathered
  for (const hx of [x - 18, x + w - 2]) {
    ctx.save(); ctx.beginPath(); ctx.rect(hx, dy, 20, dh); ctx.clip();
    ctx.fillStyle = '#8a7428'; ctx.fillRect(hx, dy, 20, dh);
    ctx.fillStyle = '#1a1a1a'; for (let j = dy - 20; j < dy + dh; j += 28) { ctx.beginPath(); ctx.moveTo(hx, j); ctx.lineTo(hx + 20, j + 12); ctx.lineTo(hx + 20, j + 26); ctx.lineTo(hx, j + 14); ctx.fill(); }
    ctx.fillStyle = 'rgba(20,20,20,0.35)'; for (let i = 0; i < 6; i++) ctx.fillRect(hx + rnd(i + hx) * 16, dy + rnd(i * 3) * dh, 5, 12);
    ctx.restore();
  }
  // muted crimson/rust glow from the depths
  const rg = ctx.createRadialGradient(cx, dy + dh * 0.55, 6, cx, dy + dh * 0.55, 150);
  rg.addColorStop(0, 'rgba(150,40,30,' + (0.45 + 0.08 * Math.sin(time * 1.5)) + ')'); rg.addColorStop(1, 'rgba(120,30,24,0)');
  ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.fillStyle = rg; ctx.fillRect(cx - 160, dy - 80, 320, dh + 160); ctx.restore();
  // rising mist from the depths
  for (let i = 0; i < 7; i++) { const t = (time * 0.18 + i / 7) % 1; ctx.fillStyle = 'rgba(150,120,120,' + (0.2 * (1 - t)) + ')'; ctx.beginPath(); ctx.ellipse(cx + Math.sin(time * 0.8 + i) * 30, dy + dh - 10 - t * 120, 30 + t * 30, 12 + t * 10, 0, 0, Math.PI * 2); ctx.fill(); }
  // slow spinning warning beacon (muted amber/red)
  const bx = cx, by = y - 22;
  ctx.fillStyle = '#22252a'; ctx.fillRect(bx - 12, by + 8, 24, 8);
  const ph = (time * 1.2) % (Math.PI * 2), inten = 0.45 + 0.55 * Math.max(0, Math.cos(ph));
  ctx.fillStyle = 'rgba(200,90,40,' + inten + ')'; rr(bx - 9, by - 12, 18, 20, 5); ctx.fill();
  ctx.strokeStyle = '#15171a'; ctx.lineWidth = 2; ctx.stroke();
  pool(bx, by, 120, 'rgba(190,80,40,A)', 0.28 * inten);
  stencilSign(cx, y + 12, 'ABYSS', 112, 11);
}

// ------------------------------------------------------------ props dispatch
function drawProp(p) {
  if (p.t === 'crates') { drawCrate(p.x - 12, p.y + 4, 36); drawCrate(p.x + 18, p.y + 6, 30); drawCrate(p.x + 2, p.y - 28, 28); }
  else if (p.t === 'barrel') drawBarrel(p.x, p.y + 4);
  else if (p.t === 'sandbags') drawSandbags(p.x, p.y + 6);
  else if (p.t === 'lamp') drawLampPost(p.x, p.y, p.x);
  else if (p.t === 'brazier') drawBrazier(p.x, p.y, p.x * 0.1);
  else if (p.t === 'vent') drawVent(p.x, p.y);
  else if (p.t === 'pillar') drawPillar(p.x, p.y);
}

// ------------------------------------------------------------ characters in town
function drawTownNpc(n) {
  if (n.id === 'portal') return;
  const x = npcX(n), base = npcWY(n);
  const bob = Math.sin(time * 3 + n.fx * 20) * 3;
  ctx.fillStyle = 'rgba(0,0,0,0.4)'; ctx.beginPath(); ctx.ellipse(x, base + 2, 24, 6, 0, 0, Math.PI * 2); ctx.fill();
  // subtle warm rim light so characters pop against the dark
  pool(x, base - 40, 60, SODIUM, 0.12);
  drawNpcChar(n, x, base, bob * 0.6, npcX(n) < feetX() ? -1 : 1);
}
function drawNameplate(n) {
  const label = n.name;
  ctx.font = 'bold 13px ' + FONT;
  const w = ctx.measureText(label).width + 16;
  let x, ny;
  if (n.id === 'portal') { x = DISTRICTS.portal.x + DISTRICTS.portal.w / 2; ny = DISTRICTS.portal.y + DISTRICTS.portal.h + 26; }
  else { x = npcX(n); ny = npcWY(n) - 116; }
  ctx.fillStyle = 'rgba(14,15,17,0.88)'; rr(x - w / 2, ny - 15, w, 20, 3); ctx.fill();
  ctx.strokeStyle = '#6e6048'; ctx.lineWidth = 1.5; ctx.stroke();
  txt(label, x, ny, 13, '#e6d3a8', 'center', true);
}
function drawTownPrompt(n) {
  const x = feetX(), y0 = feetY() - 92 + Math.sin(time * 5) * 3;
  const label = (G.touchMode ? 'Tap ' : '[E] ') + n.prompt;
  ctx.font = 'bold 15px ' + FONT;
  const w = ctx.measureText(label).width + 20;
  ctx.fillStyle = 'rgba(16,16,18,0.94)'; rr(x - w / 2, y0 - 20, w, 26, 4); ctx.fill();
  ctx.strokeStyle = '#c9a05a'; ctx.lineWidth = 2; ctx.stroke();
  txt(label, x, y0 - 2, 15, '#f4e6c4', 'center', true);
}
function drawTownPlayer() {
  const p = hp, fx = feetX(), fy = feetY();
  for (const t of trail) { ctx.globalAlpha = Math.max(0, t.life / 0.6); ctx.fillStyle = t.c; ctx.beginPath(); ctx.arc(t.x, t.y, 3.5, 0, Math.PI * 2); ctx.fill(); }
  ctx.globalAlpha = 1;
  ctx.fillStyle = 'rgba(0,0,0,0.42)'; ctx.beginPath(); ctx.ellipse(fx, fy, 22, 7, 0, 0, Math.PI * 2); ctx.fill();
  const size = 64 * PS;
  const outfit = equippedOutfit();
  const moving = Math.hypot(p.vx, p.vy) > 20;
  const bobY = moving ? Math.abs(Math.sin(p.anim * 1.2)) * -3 : 0;
  if (Math.hypot(p.vx, p.vy) > 400) {
    for (let i = 1; i <= 3; i++) drawSkinned(ctx, 'p_jump', outfit, fx - size / 2 - p.dashDir * i * 14, fy - size + 4 * PS, size, p.facing < 0, 0.3 / i * 1.5);
  }
  const key = moving ? (Math.floor(p.anim) % 2 ? 'p_walk_a' : 'p_walk_b') : 'p_idle';
  drawSkinned(ctx, key, outfit, fx - size / 2, fy - size + 6 * PS + bobY, size, p.facing < 0);  if (window.Inventory && Inventory.drawGearOnSprite) Inventory.drawGearOnSprite(ctx, fx - size / 2, fy - size + 6 * PS + bobY, size, p.facing < 0, { weapon: true }); // [GEARVIS] equipped gear + held weapon
}
function drawTownQuestMark() {
  if (!anyQuestReady()) return;
  const d = DISTRICTS.elder;
  const x = d.x + d.w / 2, bob = Math.sin(time * 4) * 4;
  const y = d.y - 112 + bob;
  ctx.save(); ctx.shadowColor = '#ffe14d'; ctx.shadowBlur = 16;
  ctx.fillStyle = '#ffe14d'; ctx.beginPath(); ctx.arc(x, y, 15, 0, Math.PI * 2); ctx.fill(); ctx.restore();
  ctx.strokeStyle = '#5a3a00'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(x, y, 15, 0, Math.PI * 2); ctx.stroke();
  txt('!', x, y + 8, 24, '#5a3a00', 'center', true);
}

// ------------------------------------------------------------ atmosphere
function drawOverhead() {
  // hanging cables & chains swaying gently, overhead pipes with steam at joints (drawn above characters, translucent)
  ctx.save();
  ctx.globalAlpha = 0.8;
  for (let i = 0; i < 5; i++) {
    const x0 = 120 + i * 360, sag = 40 + (i % 3) * 16, sw = Math.sin(time * 0.7 + i) * 6;
    ctx.strokeStyle = '#0a0b0d'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(x0, -10); ctx.quadraticCurveTo(x0 + 180 + sw, sag * 2, x0 + 360, -10); ctx.stroke();
  }
  ctx.restore();
  // overhead pipes crossing the very top (screen-space feel, world anchored north)
  const py = 150;
  ctx.save(); ctx.globalAlpha = 0.92;
  ctx.fillStyle = '#2a221c'; ctx.fillRect(0, py, TW, 18);
  ctx.fillStyle = '#4a382a'; ctx.fillRect(0, py + 2, TW, 4);
  ctx.fillStyle = '#1e2a2e'; ctx.fillRect(0, py + 26, TW, 12);
  ctx.fillStyle = '#33454c'; ctx.fillRect(0, py + 27, TW, 3);
  for (let x = 60; x < TW; x += 260) { ctx.fillStyle = '#1a1512'; ctx.fillRect(x, py - 3, 12, 24); ctx.fillStyle = '#151d20'; ctx.fillRect(x + 120, py + 23, 10, 18); }
  ctx.restore();
  for (let x = 180; x < TW; x += 260) steam(x, py + 18, 0.8, x * 0.01);
  // hanging chains
  for (let x = 300; x < TW; x += 420) {
    const sw = Math.sin(time * 0.9 + x) * 0.06;
    ctx.save(); ctx.translate(x, py + 38); ctx.rotate(sw);
    ctx.strokeStyle = '#3a3d40'; ctx.lineWidth = 2;
    for (let j = 0; j < 7; j++) { ctx.beginPath(); ctx.ellipse(0, j * 9 + 4, 3, 5, 0, 0, Math.PI * 2); ctx.stroke(); }
    ctx.fillStyle = '#2c2f32'; ctx.fillRect(-7, 66, 14, 8);
    ctx.restore();
  }
}
function drawAtmosphere() {
  const v = viewSize();
  // ambient teal/steel shadow tint
  ctx.fillStyle = 'rgba(20,34,44,0.18)'; ctx.fillRect(hubCam.x, hubCam.y, v.w, v.h);
  // low fog / steam drifting
  for (let i = 0; i < 9; i++) {
    const x = ((i * 330 + time * (8 + i * 2)) % (TW + 400)) - 200, y = 260 + (i * 137) % 860;
    const g = ctx.createRadialGradient(x, y, 10, x, y, 240);
    g.addColorStop(0, 'rgba(120,135,145,0.10)'); g.addColorStop(1, 'rgba(120,135,145,0)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.ellipse(x, y, 260, 90, 0, 0, Math.PI * 2); ctx.fill();
  }
  // drifting dust motes
  for (let i = 0; i < 50; i++) {
    const x = hubCam.x + ((i * 137 + time * (4 + i % 4)) % v.w), y = hubCam.y + ((i * 71 + Math.sin(time * 0.5 + i) * 20 + v.h) % v.h);
    ctx.fillStyle = 'rgba(220,200,160,' + (0.12 + 0.12 * Math.sin(time * 1.5 + i)) + ')'; ctx.beginPath(); ctx.arc(x, y, 1.2 + (i % 3) * 0.4, 0, Math.PI * 2); ctx.fill();
  }
  // occasional drips
  for (let i = 0; i < 4; i++) {
    const t = (time * 0.7 + i * 0.27) % 1;
    if (t < 0.6) { const x = 260 + i * 420, y = 170 + t / 0.6 * 60; ctx.fillStyle = 'rgba(150,180,200,0.55)'; ctx.fillRect(x, y, 2, 6); }
    else { const x = 260 + i * 420, r = (t - 0.6) * 30; ctx.strokeStyle = 'rgba(150,180,200,' + (0.5 - (t - 0.6)) + ')'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.ellipse(x + 1, 236, r, r * 0.4, 0, 0, Math.PI * 2); ctx.stroke(); }
  }
  // vignette
  const g = ctx.createRadialGradient(hubCam.x + v.w / 2, hubCam.y + v.h / 2, v.h * 0.45, hubCam.x + v.w / 2, hubCam.y + v.h / 2, v.w * 0.7);
  g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,0.55)');
  ctx.fillStyle = g; ctx.fillRect(hubCam.x, hubCam.y, v.w, v.h);
}

function drawMinimap() {
  const si = G.safeIns();
  const mw = 150, mh = 106, mx = 14 + si.l, my = 12 + si.t;
  ctx.save();
  ctx.globalAlpha = 0.86;
  ctx.fillStyle = '#0e1114'; rr(mx, my, mw, mh, 5); ctx.fill();
  ctx.strokeStyle = '#5a4a32'; ctx.lineWidth = 2; ctx.stroke();
  const pad = 8, sx = (mw - pad * 2) / TW, sy = (mh - pad * 2) / TH;
  const X = wx => mx + pad + wx * sx, Y = wy => my + pad + wy * sy;
  ctx.strokeStyle = 'rgba(150,130,95,0.45)'; ctx.lineWidth = 3;
  for (const p of PATHS) { ctx.beginPath(); ctx.moveTo(X(p[0]), Y(p[1])); ctx.lineTo(X(p[2]), Y(p[3])); ctx.stroke(); }
  ctx.fillStyle = 'rgba(150,130,95,0.3)'; ctx.beginPath(); ctx.ellipse(X(755), Y(530), 230 * sx, 140 * sy, 0, 0, Math.PI * 2); ctx.fill();
  ctx.font = 'bold 8px ' + FONT; ctx.textAlign = 'center';
  for (const k in DISTRICTS) {
    const d = DISTRICTS[k];
    ctx.fillStyle = k === 'portal' ? '#7a2e26' : '#3a3f45'; ctx.fillRect(X(d.x), Y(d.y), d.w * sx, d.h * sy);
    ctx.strokeStyle = '#8a7654'; ctx.lineWidth = 1; ctx.strokeRect(X(d.x), Y(d.y), d.w * sx, d.h * sy);
    ctx.fillStyle = '#d8c39a'; ctx.fillText(d.label, X(d.x + d.w / 2), Y(d.y + d.h / 2) + 3);
  }
  for (const n of NPCS) { if (n.id === 'portal') continue; ctx.fillStyle = '#e8b25a'; ctx.beginPath(); ctx.arc(X(npcX(n)), Y(npcWY(n)), 1.8, 0, Math.PI * 2); ctx.fill(); }
  if (anyQuestReady()) { const d = DISTRICTS.elder; ctx.fillStyle = '#ffe14d'; ctx.beginPath(); ctx.arc(X(d.x + d.w) - 2, Y(d.y) + 2, 3, 0, Math.PI * 2); ctx.fill(); }
  // player
  ctx.fillStyle = '#ffffff'; ctx.strokeStyle = '#000'; ctx.lineWidth = 1;
  ctx.beginPath(); ctx.arc(X(feetX()), Y(feetY()), 3.2, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  // camera view rect
  const v = viewSize(); ctx.strokeStyle = 'rgba(255,255,255,0.25)'; ctx.strokeRect(X(hubCam.x), Y(hubCam.y), v.w * sx, v.h * sy);
  ctx.restore();
}

drawTouch = function () {
  if (!G.touchMode || modal) return;
  const t = G.touch, si = G.safeIns();
  ctx.save(); ctx.globalAlpha = 0.55;
  const a = t.joyId !== null;
  const ox = a ? t.joyOX : 120 + si.l, oy = a ? t.joyOY : VH() - 110 - si.b;
  ctx.fillStyle = 'rgba(255,255,255,0.22)'; ctx.beginPath(); ctx.arc(ox, oy, 62, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.7)'; ctx.lineWidth = 3; ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,0.65)'; ctx.beginPath(); ctx.arc(ox + Math.max(-60, Math.min(60, t.joyDX)), oy + Math.max(-60, Math.min(60, t.joyDY)), 28, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
};

render = function () {
  const dpr = G.canvas.width / VW();
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.fillStyle = '#0a0c0f'; ctx.fillRect(0, 0, VW(), VH());
  updateCam(false);
  ctx.save();
  ctx.scale(HUB_SCALE, HUB_SCALE);
  ctx.translate(-hubCam.x, -hubCam.y);
  drawTownGround();
  drawPerimeter();
  // light pools on the wet ground
  for (const L of LAMPS) pool(L.x, L.y + 110, L.r, SODIUM, 0.26 * flick(L.x, 1));
  const fd = DISTRICTS.blacksmith; pool(fd.x + 62, fd.y + fd.h + 10, 200, 'rgba(240,140,50,A)', 0.22);
  drawPuddles(LAMPS.map(L => ({ x: L.x, y: L.y + 100, r: L.r })));
  const near = nearNpc();
  // y-sorted drawables
  const list = [];
  for (const k in DISTRICTS) { const d = DISTRICTS[k]; list.push({ y: d.y + d.h, f: () => { if (k === 'blacksmith') drawForge(d); else if (k === 'elder') drawTownQuestBoard(d); else if (k === 'trainer') drawTrain(d); else if (k === 'tailor') drawSkins(d); else if (k === 'merchant') drawShop(d); else drawAbyss(d); } }); }
  for (const p of PROPS) list.push({ y: p.y, f: () => drawProp(p) });
  for (const n of NPCS) if (n.id !== 'portal') list.push({ y: npcWY(n), f: () => drawTownNpc(n) });
  list.push({ y: feetY(), f: drawTownPlayer });
  list.sort((a, b) => a.y - b.y);
  for (const it of list) it.f();
  for (const n of NPCS) drawNameplate(n);
  if (!modal) drawTownQuestMark();
  drawOverhead();
  drawAtmosphere();
  ctx.restore();
  if (near && !modal) drawTownPrompt(near);
  drawCursedVignette(ctx);
  drawHud();
  drawMinimap();
  drawTouch();
  if (near && !modal) {
    const r = talkBtnRect();
    const label = near.id === 'portal' ? 'Enter Dungeon' : (near.id === 'merchant' ? 'Shop' : 'Talk');
    btn(label, r.x, r.y, r.w, r.h, () => interact(near.id), near.id === 'portal' ? '#6e3a30' : '#8a5a2a');
  }
  if (modal) drawModal();
};


// rebind exported hooks to the 2.5D town overrides
Object.assign(window.SwarmHub, { enter, update, render, pointerDown, fromTitle: () => { enter(); return true; }, startRun: () => { if (!active) enter(); leaveToRun(); } });
})();
