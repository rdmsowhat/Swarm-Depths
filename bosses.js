/* [BOSS30] Swarm Depths - 30 unique bosses, one per boss floor (5, 10, ..., 150).
 * Self-contained: defines window.SwarmBosses. Hooked from progress.js with the // [BOSS30] lines:
 *   bossDef()      -> SwarmBosses.def(floor)
 *   updateBoss()   -> SwarmBosses.update(dt, boss, A)
 *   drawBossWorld()-> SwarmBosses.drawWorld(ctx, camX, camY, boss)
 *   drawBossHud()  -> SwarmBosses.drawHud(ctx, boss)
 * Fairness rules kept: the boss body only hurts while mid-attack (pounce / charge / dash slash);
 * every big hit is preceded by a visible telegraph; defeat rewards stay in progress.js onBossDead().
 */
window.SwarmBosses = (() => {
  const TILE = 48;
  const fmtN = n => (window.Progress && window.Progress.fmtNum) ? window.Progress.fmtNum(n) : String(n); // [SCALE] compact numbers
  const SD = () => window.SwarmDepths;
  // ---------------------------------------------------------------- roster
  const ROSTER = [
    { floor: 5,   name: 'Slime King',         mech: 'pounce_summon',   tag: 'Royal Pounce + Slime Summons', body: '#3fbf5a', dark: '#1f7a35', accent: '#ffd23f', style: 'crown_gold',        tint: 0.0 },
    { floor: 10,  name: 'Magma Titan',        mech: 'lava_slam',       tag: 'Lava Bombs + Ground Slam',     body: '#e2532b', dark: '#8e2a12', accent: '#ffb02e', style: 'horns_magma',       tint: 0.5 },
    { floor: 15,  name: 'Storm Jelly',        mech: 'bolt_volley',     tag: 'Lightning Bolt Volley',        body: '#3fd0e6', dark: '#1d7f99', accent: '#fff36b', style: 'bolt_crest',        tint: 0.45 },
    { floor: 20,  name: 'Frost Monarch',      mech: 'frost_fan',       tag: '3-Way Frost Fan + Slow',       body: '#7cc4f5', dark: '#3a78b8', accent: '#e8f8ff', style: 'crown_ice',         tint: 0.45 },
    { floor: 25,  name: 'Venom Broodmother',  mech: 'acid_pools',      tag: 'Acid Pools',                   body: '#8e4fc9', dark: '#4f2a78', accent: '#9be33a', style: 'spider_legs',       tint: 0.45 },
    { floor: 30,  name: 'Shadow Phantom',     mech: 'blink_orbs',      tag: 'Blink Teleport + Dark Orbs',   body: '#4a3a6b', dark: '#241c3a', accent: '#c77dff', style: 'void_eyes',         tint: 0.55 },
    { floor: 35,  name: 'Boomerang Bandit',   mech: 'boomerang',       tag: 'Boomerang Blade Throw',        body: '#d9a45b', dark: '#7a5220', accent: '#3ad1c8', style: 'bandana',           tint: 0.5 },
    { floor: 40,  name: 'Orbital Sentinel',   mech: 'orbit_shield',    tag: 'Orbiting Shield Orbs',         body: '#5f7fa8', dark: '#2d4366', accent: '#bfe3ff', style: 'orbit_moons',       tint: 0.5 },
    { floor: 45,  name: 'Seismic Crusher',    mech: 'seismic_ring',    tag: 'Seismic Shockwave Rings',      body: '#9a8c78', dark: '#52483a', accent: '#ffd27a', style: 'stone_plates',      tint: 0.5 },
    { floor: 50,  name: 'Meteor Warlock',     mech: 'meteor_shower',   tag: 'Meteor Shower',                body: '#6b3fb5', dark: '#341d63', accent: '#ff8a3d', style: 'wizard_hat',        tint: 0.5 },
    { floor: 55,  name: 'Laser Lancer',       mech: 'sweep_beam',      tag: 'Sweeping Beam',                body: '#e0417a', dark: '#7d1c42', accent: '#ff5fa8', style: 'lance_crest',       tint: 0.5 },
    { floor: 60,  name: 'Spiral Siren',       mech: 'spiral_nova',     tag: 'Spiral Bullet Nova',           body: '#2fb5a0', dark: '#146356', accent: '#ffe27a', style: 'shell_spiral',      tint: 0.5 },
    { floor: 65,  name: 'Ironhorn Charger',   mech: 'bull_charge',     tag: 'Bull-Rush Charge',             body: '#8c6a4a', dark: '#4a3320', accent: '#d8dde6', style: 'iron_helm',         tint: 0.5 },
    { floor: 70,  name: 'Bouncefire Imp',     mech: 'bounce_fire',     tag: 'Bouncing Fireballs',           body: '#f08a24', dark: '#8a3f08', accent: '#ffe066', style: 'imp_horns',         tint: 0.45 },
    { floor: 75,  name: 'Tempest Djinn',      mech: 'tornado',         tag: 'Tornado Push / Pull',          body: '#7fd4c1', dark: '#2f7d6e', accent: '#ffffff', style: 'wind_turban',       tint: 0.5 },
    { floor: 80,  name: 'Burrowing Devourer', mech: 'burrow_ambush',   tag: 'Burrow Ambush',                body: '#a8703c', dark: '#5a3616', accent: '#fff1c0', style: 'mandibles',         tint: 0.5 },
    { floor: 85,  name: 'Mirror Trickster',   mech: 'mirror_clone',    tag: 'Mirror Decoy Clones',          body: '#c9d6e8', dark: '#6d7f99', accent: '#ff7ad9', style: 'mirror_mask',       tint: 0.5 },
    { floor: 90,  name: 'Totem Shaman',       mech: 'heal_totem',      tag: 'Healing Totem Crystal',        body: '#6fae4a', dark: '#365f22', accent: '#ffcf5a', style: 'feather_totem',     tint: 0.5 },
    { floor: 95,  name: 'Mortar Marshal',     mech: 'mortar_cluster',  tag: 'Mortar Cluster Bombs',         body: '#5c6b3a', dark: '#2e381b', accent: '#ffb02e', style: 'army_helm',         tint: 0.5 },
    { floor: 100, name: 'Glacier Behemoth',   mech: 'ice_pillars',     tag: 'Ice Spike Pillars',            body: '#a8e4ff', dark: '#4f95c9', accent: '#ffffff', style: 'crystal_spikes',    tint: 0.45 },
    { floor: 105, name: 'Berserker Brute',    mech: 'berserk',         tag: 'Berserk Below 50% HP',         body: '#c0392b', dark: '#641a12', accent: '#ffdd57', style: 'rage_horns',        tint: 0.5 },
    { floor: 110, name: 'Chainstorm Eel',     mech: 'chain_lightning', tag: 'Chain-Lightning Arcs',         body: '#2f5fd0', dark: '#162f70', accent: '#a8f0ff', style: 'eel_fins',          tint: 0.5 },
    { floor: 115, name: 'Gravity Warden',     mech: 'gravity_vortex',  tag: 'Gravity Vortex Pull',          body: '#3a2f6b', dark: '#1b1440', accent: '#b48cff', style: 'orbit_rings',       tint: 0.55 },
    { floor: 120, name: 'Quillspike Ravager', mech: 'quill_burst',     tag: 'Razor Quill Burst',            body: '#b58a4a', dark: '#5e421c', accent: '#f4e3b2', style: 'quills',            tint: 0.5 },
    { floor: 125, name: 'Miasma Crawler',     mech: 'toxic_trail',     tag: 'Toxic Cloud Trail',            body: '#7aa83a', dark: '#3b5a17', accent: '#d6ff6b', style: 'gas_mask',          tint: 0.5 },
    { floor: 130, name: 'Solar Seraph',       mech: 'solar_flare',     tag: 'Solar Flare Pulse',            body: '#ffd23f', dark: '#b8860b', accent: '#fff7c0', style: 'sun_halo',          tint: 0.4 },
    { floor: 135, name: 'Prism Golem',        mech: 'prism_split',     tag: 'Crystal Prism Split-Shots',    body: '#e0b0ff', dark: '#7a4fa8', accent: '#7afff0', style: 'prism_crown',       tint: 0.45 },
    { floor: 140, name: 'Phantom Blade',      mech: 'phantom_slash',   tag: 'Phantom Dash Slash',           body: '#3c4a5a', dark: '#1b232d', accent: '#8fffe0', style: 'katana_scarf',      tint: 0.55 },
    { floor: 145, name: 'Aegis Twin',         mech: 'twin_shield',     tag: 'Twin-Phase Shield Barrier',    body: '#d0d6e0', dark: '#6b7380', accent: '#4aa3ff', style: 'twin_shields',      tint: 0.45 },
    { floor: 150, name: 'Abyss Sovereign',    mech: 'abyss_phases',    tag: 'Multi-Phase Finale',           body: '#2a1040', dark: '#120520', accent: '#ff3d7f', style: 'abyss_crown',       tint: 0.6 },
  ];
  const BY_FLOOR = {};
  for (const r of ROSTER) BY_FLOOR[r.floor] = r;

  function def(floor) {
    const idx = Math.floor(floor / 5) - 1;
    const r = BY_FLOOR[floor] || ROSTER[Math.max(0, Math.min(ROSTER.length - 1, idx))];
    const hp = (window.Progress && window.Progress.bossHpFor) ? window.Progress.bossHpFor(floor) : Math.round(20 + (floor - 5) * (80 / 145) + idx * 0.5); // [SCALE]
    return { name: r.name.toUpperCase(), display: r.name, floor, hp, cycle: 0, body: r.body, dark: r.dark, accent: r.accent,
             attack: r.mech, mech: r.mech, tag: r.tag, style: r.style, tint: r.tint, proj: null, boss30: true };
  }

  // ---------------------------------------------------------------- state
  let S = null, curBoss = null;
  const stats = { uses: {}, hits: 0, dmgDealt: 0 };
  function reset(b) {
    curBoss = b;
    S = { t: 0, cd: 1.8, st: 'idle', stT: 0, shots: [], zones: [], fx: [], clones: [], helpers: [],
          orbit: [], orbitAng: 0, orbitOn: false, shield: 0, shieldHits: 0, phaseNo: 1, slowT: 0, hidden: false,
          lastHp: b.m.hp, chargeDir: 1, beamA: 0, beamSweep: 0, vortexX: 0, slamLanded: true, spiralA: 0, spiralN: 0,
          tornX: 0, tornDir: 1, trailT: 0, sub: 0, dashDir: 1, burrowX: 0, used: new Set(), flash: 0 };
  }
  function use(id) { S.used.add(id); stats.uses[id] = (stats.uses[id] || 0) + 1; }

  const P = () => A_.player();
  let A_ = null;
  function sfx(n) { try { if (window.SFX && SFX.play) SFX.play(n); } catch (e) {} }
  function particles(x, y, c, n) { try { A_.particles(x, y, c, n); } catch (e) {} }
  function groundY(L, x) {
    const tx = Math.max(0, Math.min(L.w - 1, Math.floor(x / TILE)));
    let row = L.ground ? L.ground[tx] : null;
    if (row == null) { for (let ty = 0; ty < L.h; ty++) if (L.solid(tx, ty)) { row = ty; break; } }
    return (row == null ? 9 : row) * TILE;
  }
  function clampX(L, m, x) { return Math.max(TILE, Math.min(L.pixelW - m.w - TILE, x)); }
  function hurtP(dmg, dir, kind) {
    const p = P();
    if (!p || !p.alive) return;
    // [SCALE] boss attack damage scales with floor (x1 on floor 5) to match the leveled player's HP
    if (window.Progress && window.Progress.bossAtkMult && curBoss && curBoss.def) dmg = Math.round(dmg * window.Progress.bossAtkMult(curBoss.def.floor));
    if (p.hurt(dmg, dir || 1)) { stats.hits++; stats.dmgDealt += dmg; if (kind) stats.lastHit = kind; }
  }
  function shot(kind, x, y, vx, vy, o) {
    S.shots.push(Object.assign({ kind, x, y, vx, vy, grav: 0, dmg: 9, r: 8, t: 0, life: 5, bounce: 0, spin: 0 }, o || {}));
  }
  function zone(kind, o) { S.zones.push(Object.assign({ kind, t: 0 }, o)); }
  function fx(kind, o) { S.fx.push(Object.assign({ kind, t: 0, life: 0.4 }, o)); }

  // helpers (small slimes) - same rules as the original Slime King summons
  function spawnHelpers(b, n) {
    const m = b.m;
    for (let i = 0; i < n; i++) {
      const c = Object.create(Object.getPrototypeOf(m)); Object.assign(c, m);
      c.boss = false; c.bossDef = null; c.size = 0.7; c.w = 30 * 0.7; c.h = 26 * 0.7;
      c.x = m.cx + (i ? 60 : -60) - c.w / 2; c.y = m.y + m.h - c.h;
      c.hp = 1; c.gen = 1; c.alive = true; c.vx = (i ? 1 : -1) * 120; c.vy = -300; c.pouncing = false; c._pt = null; c.spawnGrace = 0.3; c.maxHpBoss = undefined; c.b30hidden = false;
      b.group.members.push(c);
    }
    particles(m.cx, m.y, b.def.accent, 12);
  }

  // [BOSS30] pit safety for all 30 bosses -------------------------------------
  // Arena = the contiguous run of solid floor columns around the boss spawn point.
  function colSolid(L, tx) {
    if (tx < 0 || tx >= L.w) return false;
    if (L.ground) return L.ground[tx] != null;
    for (let ty = 0; ty < L.h; ty++) if (L.solid(tx, ty)) return true;
    return false;
  }
  function arenaOf(b, L) {
    const m = b.m;
    if (m.b30Arena && m.b30Arena.L === L) return m.b30Arena;
    const sx = m.bossSpawnX != null ? m.bossSpawnX : m.x, sy = m.bossSpawnY != null ? m.bossSpawnY : m.y;
    let tx = Math.max(0, Math.min(L.w - 1, Math.floor((sx + m.w / 2) / TILE)));
    if (!colSolid(L, tx)) { for (let d = 1; d < L.w; d++) { if (colSolid(L, tx - d)) { tx -= d; break; } if (colSolid(L, tx + d)) { tx += d; break; } } }
    let lo = tx, hi = tx;
    while (colSolid(L, lo - 1)) lo--;
    while (colSolid(L, hi + 1)) hi++;
    const row = L.ground && L.ground[tx] != null ? L.ground[tx] : Math.round((sy + m.h) / TILE);
    m.b30Arena = { L, left: lo * TILE, right: (hi + 1) * TILE, floorY: row * TILE, sx, sy };
    return m.b30Arena;
  }
  function rescueBoss(b, L) { // hard safety net: fell below the arena floor -> back to the spawn point
    const m = b.m, a = arenaOf(b, L);
    m.alive = true; m.x = a.sx; m.y = a.sy; m.vx = 0; m.vy = 0; m.onGround = true; m.pouncing = false;
    m.b30hidden = false; if (S) S.hidden = false;
    stats.rescued = (stats.rescued || 0) + 1;
  }
  function fellBelowArena(m, L, a) { return m.y > L.pixelH + 20 || (m.y + m.h) > Math.max(a.floorY, a.sy + m.h) + TILE * 2.5; }
  function keepInArena(b, L) { // clamp x to solid arena bounds; stop ground-walkers at pit edges
    const m = b.m, a = arenaOf(b, L);
    const lo = Math.max(a.left, TILE), hi = Math.min(a.right, L.pixelW - TILE) - m.w;
    if (hi < lo) return;
    if (m.x < lo) { m.x = lo; if (m.vx < 0) m.vx = 0; }
    if (m.x > hi) { m.x = hi; if (m.vx > 0) m.vx = 0; }
    if (m.onGround && !S.hidden) { // ground-walking: don't step over the edge toward a pit
      if (m.vx > 0 && m.x >= hi - 2) m.vx = 0;
      if (m.vx < 0 && m.x <= lo + 2) m.vx = 0;
    }
  }

  // ---------------------------------------------------------------- telegraph helpers
  function startTel(name, dur) { S.st = 'tel:' + name; S.stT = dur; }
  function startAct(name, dur) { S.st = 'act:' + name; S.stT = dur; }
  function endAct(cd) { S.st = 'idle'; S.cd = cd; const m = curBoss.m; m.pouncing = false; }

  // ---------------------------------------------------------------- mechanics
  // Each mechanic: { cd, pick(b,p,L), tel:{name:dur}, begin(name,b,p,L), act(name,dt,b,p,L), tick(dt,b,p,L) }
  const M = {};

  // 5 Slime King: telegraphed pounce + slime summons
  M.pounce_summon = {
    cd: 3.0,
    pick: () => 'pounce',
    tel: { pounce: 0.8 },
    begin(n, b, p) { const m = b.m, dir = Math.sign(p.cx - m.cx) || 1; m.vy = -640; m.vx = dir * Math.min(260, Math.max(90, Math.abs(p.cx - m.cx) * 0.75)); m.onGround = false; m.pouncing = true; S.slamLanded = false; startAct('pounce', 3); sfx('thud'); use('pounce'); },
    act(n, dt, b, p) { const m = b.m; if ((m.onGround && !S.slamLanded) || S.stT <= 0) { S.slamLanded = true; particles(m.cx, m.y + m.h, b.def.accent, 16);
        if (Math.abs(p.cx - m.cx) < m.w * 0.9 + 30 && Math.abs((p.y + p.h) - (m.y + m.h)) < 40) hurtP(16, p.cx < m.cx ? -1 : 1, 'slam'); endAct(2.4); } },
    tick(dt, b, p) { S.sumT = (S.sumT == null ? 4 : S.sumT) - dt; if (S.sumT <= 0) { S.sumT = 6.5; spawnHelpers(b, Math.random() < 0.5 ? 1 : 2); use('summon'); } },
  };

  // 10 Magma Titan: arcing lava bombs that leave burning patches + ground slam
  M.lava_slam = {
    cd: 3.2,
    pick: () => (S.sub = 1 - (S.sub || 0)) ? 'lava' : 'slam',
    tel: { lava: 0.6, slam: 0.9 },
    begin(n, b, p) {
      const m = b.m;
      if (n === 'lava') {
        const dir = Math.sign(p.cx - m.cx) || 1, dist = Math.abs(p.cx - m.cx);
        for (let k = 0; k < 2; k++) { const vx = dir * Math.min(380, Math.max(120, dist * (0.6 + k * 0.35))); shot('lava', m.cx, m.y + 6, vx, -460 - k * 40, { grav: 900, dmg: 10, r: 10, patch: true }); }
        use('lava'); sfx('fire'); endAct(2.6);
      } else { m.vy = -560; m.vx = 0; m.onGround = false; m.pouncing = true; S.slamLanded = false; startAct('slam', 3); use('slam'); }
    },
    act(n, dt, b, p) { const m = b.m; if (n !== 'slam') return;
      if ((m.onGround && !S.slamLanded) || S.stT <= 0) { S.slamLanded = true; m.pouncing = false;
        for (const d of [-1, 1]) zone('wave', { x: m.cx, y: m.y + m.h, dir: d, spd: 300, r: 16, dmg: 12, life: 1.6, color: '#ff8a2a' });
        particles(m.cx, m.y + m.h, '#ffb02e', 20); endAct(2.8); } },
  };

  // 15 Storm Jelly: lightning bolt volley (3 bolts, staggered)
  M.bolt_volley = {
    cd: 3.0, pick: () => 'volley', tel: { volley: 0.6 },
    begin() { startAct('volley', 0.7); S.sub = 0; use('volley'); if (curBoss.m.onGround) { curBoss.m.vy = -380; curBoss.m.onGround = false; } },
    act(n, dt, b, p) { const m = b.m; const fired = Math.floor((0.7 - S.stT) / 0.2);
      while (S.sub <= fired && S.sub < 3) { const d = Math.hypot(p.cx - m.cx, p.cy - (m.y + m.h / 2)) || 1; const a = Math.atan2(p.cy - (m.y + m.h / 2), p.cx - m.cx) + (S.sub - 1) * 0.16;
        shot('shock', m.cx, (m.y + m.h / 2), Math.cos(a) * 400, Math.sin(a) * 400, { dmg: 9, r: 8 }); S.sub++; sfx('zap'); }
      if (S.stT <= 0) endAct(2.4); },
  };

  // 20 Frost Monarch: 3-way frost fan, hits slow the player
  M.frost_fan = {
    cd: 2.8, pick: () => 'fan', tel: { fan: 0.7 },
    begin(n, b, p) { const m = b.m; const a = Math.atan2(p.cy - (m.y + m.h / 2), p.cx - m.cx);
      for (let k = -1; k <= 1; k++) shot('ice', m.cx, (m.y + m.h / 2), Math.cos(a + k * 0.24) * 330, Math.sin(a + k * 0.24) * 330, { dmg: 8, r: 8, slow: 2.0 });
      use('fan'); endAct(2.4); },
    tick(dt, b, p) { if (S.slowT > 0) { S.slowT -= dt; p.vx *= 0.55; } },
  };

  // 25 Venom Broodmother: lobs acid globs that leave acid pools on the floor
  M.acid_pools = {
    cd: 3.4, pick: () => 'acid', tel: { acid: 0.7 },
    begin(n, b, p, L) { const m = b.m; const dir = Math.sign(p.cx - m.cx) || 1;
      for (let k = 0; k < 3; k++) { const tx = p.cx + dir * (k - 1) * 90; const T = 0.9; shot('acid', m.cx, m.y + 4, (tx - m.cx) / T, -0.5 * 1000 * T, { grav: 1000, dmg: 8, r: 9, pool: true }); }
      use('acid'); endAct(2.8); },
  };

  // 30 Shadow Phantom: blink teleport beside the player, then fires dark orbs
  M.blink_orbs = {
    cd: 3.6, pick: () => 'blink', tel: { blink: 0.6 },
    begin(n, b, p, L) { const m = b.m; particles(m.cx, (m.y + m.h / 2), b.def.accent, 14);
      const side = p.cx > L.pixelW / 2 ? -1 : 1; m.x = clampX(L, m, p.cx + side * 230 - m.w / 2);
      particles(m.cx, (m.y + m.h / 2), b.def.accent, 14); use('blink'); startAct('orbs', 0.5); S.sub = 0; },
    act(n, dt, b, p) { const m = b.m; if (!S.sub && S.stT < 0.35) { S.sub = 1; const a = Math.atan2(p.cy - (m.y + m.h / 2), p.cx - m.cx);
        for (const k of [-1, 0, 1]) shot('dark', m.cx, (m.y + m.h / 2), Math.cos(a + k * 0.2) * 280, Math.sin(a + k * 0.2) * 280, { dmg: 9, r: 9 }); use('orbs'); }
      if (S.stT <= 0) endAct(2.8); },
  };

  // 35 Boomerang Bandit: throws a spinning blade that flies out and returns
  M.boomerang = {
    cd: 3.2, pick: () => 'boom', tel: { boom: 0.6 },
    begin(n, b, p) { const m = b.m; const dir = Math.sign(p.cx - m.cx) || 1;
      shot('blade', m.cx, (m.y + m.h / 2) - 6, dir * 420, 0, { dmg: 10, r: 14, life: 3.2, boom: true, out: 0.85, pierce: true, hitCd: 0 });
      use('boom'); endAct(2.8); },
  };

  // 40 Orbital Sentinel: orbiting shield orbs circle the boss (and it fires a slow bolt between orbits)
  M.orbit_shield = {
    cd: 4.0, pick: () => 'orbit', tel: { orbit: 0.7 },
    begin() { S.orbitOn = true; S.orbitT = 6.5; S.orbitN = 3; use('orbit'); endAct(3.5); },
    tick(dt, b, p) { const m = b.m;
      if (S.orbitOn) { S.orbitT -= dt; S.orbitAng += dt * 2.6; if (S.orbitT <= 0) S.orbitOn = false;
        const R = m.w * 0.75 + 14;
        for (let i = 0; i < S.orbitN; i++) { const a = S.orbitAng + i * Math.PI * 2 / S.orbitN; const ox = m.cx + Math.cos(a) * R, oy = (m.y + m.h / 2) + Math.sin(a) * R * 0.8;
          if (Math.hypot(p.cx - ox, p.cy - oy) < 14 + p.w / 2) hurtP(10, p.cx < ox ? -1 : 1, 'orbit'); } }
      S.boltT = (S.boltT == null ? 2.5 : S.boltT) - dt;
      if (S.boltT <= 0) { S.boltT = 3.2; const a = Math.atan2(p.cy - (m.y + m.h / 2), p.cx - m.cx); shot('orb', m.cx, (m.y + m.h / 2), Math.cos(a) * 230, Math.sin(a) * 230, { dmg: 8, r: 9 }); }
    },
  };

  // 45 Seismic Crusher: hops and slams, sending shockwave rings along the ground both ways (jump over them)
  M.seismic_ring = {
    cd: 3.6, pick: () => 'quake', tel: { quake: 0.9 },
    begin(n, b) { const m = b.m; m.vy = -520; m.vx = 0; m.onGround = false; m.pouncing = true; S.slamLanded = false; startAct('quake', 3); use('quake'); },
    act(n, dt, b) { const m = b.m; if ((m.onGround && !S.slamLanded) || S.stT <= 0) { S.slamLanded = true; m.pouncing = false;
        for (const d of [-1, 1]) { zone('wave', { x: m.cx, y: m.y + m.h, dir: d, spd: 340, r: 18, dmg: 12, life: 2.2, color: '#ffd27a' });
          zone('wave', { x: m.cx - d * 70, y: m.y + m.h, dir: d, spd: 340, r: 14, dmg: 10, life: 2.0, color: '#c9a36a', delay: 0.25 }); }
        particles(m.cx, m.y + m.h, '#ffd27a', 22); endAct(3.0); } },
  };

  // 50 Meteor Warlock: marks spots on the ground, meteors fall from above
  M.meteor_shower = {
    cd: 4.2, pick: () => 'meteor', tel: { meteor: 0.6 },
    begin(n, b, p, L) { for (let k = 0; k < 4; k++) { const x = p.cx + (k - 1.5) * 110 + (Math.random() - 0.5) * 30; zone('meteor', { x, gy: groundY(L, x), warn: 1.1 + k * 0.25, dmg: 12, r: 30 }); }
      use('meteor'); endAct(3.4); },
  };

  // 55 Laser Lancer: thin telegraph line, then a sweeping beam
  M.sweep_beam = {
    cd: 4.6, pick: () => 'beam', tel: { beam: 1.0 },
    begin(n, b, p) { const m = b.m; const a = Math.atan2(p.cy - (m.y + m.h / 2), p.cx - m.cx); S.beamSweep = Math.sign(p.cx - m.cx) || 1; S.beamA = a - S.beamSweep * 0.55; startAct('beam', 1.3); use('beam'); },
    act(n, dt, b, p) { const m = b.m; S.beamA += S.beamSweep * dt * 0.85;
      // distance from player to beam ray
      const dx = p.cx - m.cx, dy = p.cy - (m.y + m.h / 2); const proj = dx * Math.cos(S.beamA) + dy * Math.sin(S.beamA);
      const perp = Math.abs(-dx * Math.sin(S.beamA) + dy * Math.cos(S.beamA));
      if (proj > 0 && perp < 16 + p.h / 3) hurtP(12, Math.sign(dx) || 1, 'beam');
      if (S.stT <= 0) endAct(3.2); },
  };

  // 60 Spiral Siren: rotating spiral of bullets
  M.spiral_nova = {
    cd: 5.0, pick: () => 'spiral', tel: { spiral: 0.8 },
    begin() { startAct('spiral', 2.2); S.spiralN = 0; S.spiralA = Math.random() * 6; use('spiral'); },
    act(n, dt, b) { const m = b.m; const want = Math.floor((2.2 - S.stT) / 0.11);
      while (S.spiralN <= want && S.spiralN < 20) { for (const o of [0, Math.PI]) shot('pearl', m.cx, (m.y + m.h / 2), Math.cos(S.spiralA + o) * 220, Math.sin(S.spiralA + o) * 220, { dmg: 8, r: 7, life: 4 }); S.spiralA += 0.5; S.spiralN++; }
      if (S.stT <= 0) endAct(3.0); },
  };

  // 65 Ironhorn Charger: paws the ground (telegraph line), then bull-rushes across the floor
  M.bull_charge = {
    cd: 3.8, pick: () => 'charge', tel: { charge: 0.9 },
    begin(n, b, p) { const m = b.m; S.chargeDir = Math.sign(p.cx - m.cx) || 1; startAct('charge', 1.3); m.pouncing = true; use('charge'); sfx('thud'); },
    act(n, dt, b, p, L) { const m = b.m; m.vx = S.chargeDir * 560; m.pouncing = true;
      const wall = m.x <= TILE + 2 || m.x + m.w >= L.pixelW - TILE - 2;
      if (S.stT <= 0 || wall) { m.vx = 0; particles(m.cx + S.chargeDir * m.w / 2, m.y + m.h, '#d8dde6', 14); endAct(2.6); } },
  };

  // 70 Bouncefire Imp: fireballs that bounce along the ground
  M.bounce_fire = {
    cd: 3.0, pick: () => 'bounce', tel: { bounce: 0.6 },
    begin(n, b, p) { const m = b.m; const dir = Math.sign(p.cx - m.cx) || 1;
      shot('fire', m.cx, (m.y + m.h / 2), dir * 300, -260, { grav: 1100, dmg: 10, r: 10, bounce: 4, life: 4.5 });
      shot('fire', m.cx, (m.y + m.h / 2), dir * 210, -420, { grav: 1100, dmg: 10, r: 10, bounce: 4, life: 4.5 });
      use('bounce'); sfx('fire'); endAct(2.6); },
  };

  // 75 Tempest Djinn: summons a tornado that travels the floor, pushing and pulling the player
  M.tornado = {
    cd: 5.0, pick: () => 'tornado', tel: { tornado: 0.8 },
    begin(n, b, p, L) { const m = b.m; const dir = Math.sign(p.cx - m.cx) || 1; zone('tornado', { x: m.cx + dir * 40, gy: 0, dir, spd: 170, life: 5.0, w: 46, pull: 0 });
      use('tornado'); endAct(4.0); },
  };

  // 80 Burrowing Devourer: dives underground, travels under the player, warns, then bursts up
  M.burrow_ambush = {
    cd: 4.0, pick: () => 'burrow', tel: { burrow: 0.6 },
    begin(n, b) { S.hidden = true; b.m.b30hidden = true; startAct('under', 1.4); use('burrow'); particles(b.m.cx, b.m.y + b.m.h, '#a8703c', 16); },
    act(n, dt, b, p, L) { const m = b.m;
      if (n === 'under') { const tx = clampX(L, m, p.cx - m.w / 2); m.x += (tx - m.x) * Math.min(1, dt * 3.5); m.vx = 0;
        if (S.stT <= 0) { S.burrowX = m.cx; startAct('emerge', 0.9); } }
      else if (n === 'emerge') { m.vx = 0; if (S.stT <= 0) { S.hidden = false; m.b30hidden = false; m.vy = -700; m.onGround = false; m.pouncing = true; S.slamLanded = false;
          particles(m.cx, m.y + m.h, '#a8703c', 24); startAct('rise', 2.5); use('emerge'); } }
      else if (n === 'rise') { if (m.onGround && !S.slamLanded) { S.slamLanded = true; m.pouncing = false;
          if (Math.abs(p.cx - m.cx) < m.w * 0.8 + 20 && Math.abs((p.y + p.h) - (m.y + m.h)) < 60) hurtP(16, p.cx < m.cx ? -1 : 1, 'burrow'); endAct(2.4); }
        else if (S.stT <= 0) endAct(2.4); } },
  };

  // 85 Mirror Trickster: spawns mirror decoy clones that fire harmless-looking but real shards
  M.mirror_clone = {
    cd: 5.0, pick: () => 'clone', tel: { clone: 0.6 },
    begin(n, b, p, L) { const m = b.m; S.clones = [];
      for (const d of [-1, 1]) { const x = clampX(L, m, m.cx + d * 200 - m.w / 2) + m.w / 2; S.clones.push({ x, feet: groundY(L, x), life: 6, fireT: 1.2 + (d > 0 ? 0.5 : 0) }); }
      particles(m.cx, (m.y + m.h / 2), '#ff7ad9', 12); use('clone'); endAct(4.0); },
    tick(dt, b, p) { for (const c of S.clones) { c.life -= dt; c.fireT -= dt; if (c.fireT <= 0 && c.life > 0.5) { c.fireT = 2.0; const a = Math.atan2(p.cy - (c.feet - 30), p.cx - c.x);
          shot('shard', c.x, c.feet - 30, Math.cos(a) * 260, Math.sin(a) * 260, { dmg: 7, r: 7 }); use('cloneShot'); } }
      S.clones = S.clones.filter(c => c.life > 0); },
  };

  // 90 Totem Shaman: plants a healing totem crystal that regenerates the boss until it expires
  M.heal_totem = {
    cd: 4.0, pick: () => 'totem', tel: { totem: 0.6 },
    begin(n, b, p, L) { const m = b.m; const x = clampX(L, m, m.cx + (Math.sign(m.cx - p.cx) || 1) * 150 - m.w / 2) + m.w / 2;
      S.zones = S.zones.filter(z => z.kind !== 'totem'); zone('totem', { x, gy: groundY(L, x), life: 7 }); use('totem'); endAct(3.0);
      const a = Math.atan2(p.cy - (m.y + m.h / 2), p.cx - m.cx); shot('leaf', m.cx, (m.y + m.h / 2), Math.cos(a) * 280, Math.sin(a) * 280, { dmg: 8, r: 8 }); },
    tick(dt, b) { const m = b.m; const t = S.zones.find(z => z.kind === 'totem'); if (t && m.hp < m.maxHpBoss) { m.hp = Math.min(m.maxHpBoss, m.hp + m.maxHpBoss * 0.025 * dt); S.healed = (S.healed || 0) + 1; } },
  };

  // 95 Mortar Marshal: lobs a cluster of shells high overhead that land on marked spots
  M.mortar_cluster = {
    cd: 4.4, pick: () => 'mortar', tel: { mortar: 0.7 },
    begin(n, b, p, L) { const m = b.m; for (let k = 0; k < 5; k++) { const x = p.cx + (k - 2) * 80; zone('mortar', { x, gy: groundY(L, x), warn: 1.3 + (k % 2) * 0.3, dmg: 10, r: 34, sx: m.cx, sy: m.y }); }
      use('mortar'); endAct(3.6); },
  };

  // 100 Glacier Behemoth: ice spike pillars erupt from the ground in sequence under marked spots
  M.ice_pillars = {
    cd: 4.2, pick: () => 'pillars', tel: { pillars: 0.7 },
    begin(n, b, p, L) { const dir = Math.sign(p.cx - b.m.cx) || 1; for (let k = 0; k < 4; k++) { const x = p.cx + dir * (k - 1) * 85; zone('pillar', { x, gy: groundY(L, x), warn: 0.9 + k * 0.3, up: 0.7, dmg: 12 }); }
      use('pillars'); endAct(3.4); },
  };

  // 105 Berserker Brute: leaps and throws axes; below 50% HP goes berserk (faster, more often)
  M.berserk = {
    cd: 3.0, pick: () => (Math.random() < 0.5 ? 'leap' : 'axe'), tel: { leap: 0.7, axe: 0.5 },
    begin(n, b, p) { const m = b.m;
      if (n === 'leap') { const dir = Math.sign(p.cx - m.cx) || 1; m.vy = -620; m.vx = dir * Math.min(300, Math.max(100, Math.abs(p.cx - m.cx) * 0.8)); m.onGround = false; m.pouncing = true; S.slamLanded = false; startAct('leap', 3); use('leap'); }
      else { const dir = Math.sign(p.cx - m.cx) || 1; const rage = m.hp < m.maxHpBoss * 0.5; for (let k = 0; k < (rage ? 3 : 2); k++) shot('axe', m.cx, m.y + 6, dir * (260 + k * 60), -380 + k * 60, { grav: 800, dmg: 10, r: 11, spin: 1 }); use('axe'); endAct(2.4); } },
    act(n, dt, b, p) { const m = b.m; if ((m.onGround && !S.slamLanded) || S.stT <= 0) { S.slamLanded = true; m.pouncing = false; particles(m.cx, m.y + m.h, '#ffdd57', 14);
        if (Math.abs(p.cx - m.cx) < m.w * 0.9 + 30 && Math.abs((p.y + p.h) - (m.y + m.h)) < 40) hurtP(16, p.cx < m.cx ? -1 : 1, 'leap'); endAct(2.2); } },
    tick(dt, b) { const rage = b.m.hp < b.m.maxHpBoss * 0.5; S.rage = rage; if (rage) { use('berserk'); S.cd -= dt * 0.6; } },
  };

  // 110 Chainstorm Eel: chain-lightning arcs jump across marked nodes on the floor
  M.chain_lightning = {
    cd: 4.4, pick: () => 'chain', tel: { chain: 0.9 },
    begin(n, b, p, L) { const dir = Math.sign(p.cx - b.m.cx) || 1; const nodes = []; for (let k = 0; k < 4; k++) { const x = p.cx - dir * 120 + dir * k * 90; nodes.push({ x, gy: groundY(L, x) }); }
      zone('chain', { nodes, warn: 0.9, live: 0.45, dmg: 12 }); use('chain'); sfx('zap'); endAct(3.4); },
  };

  // 115 Gravity Warden: opens a gravity vortex on the floor that pulls the player in; core damages
  M.gravity_vortex = {
    cd: 5.5, pick: () => 'vortex', tel: { vortex: 0.8 },
    begin(n, b, p, L) { const x = p.cx + (Math.sign(b.m.cx - p.cx) || 1) * 160; zone('vortex', { x, gy: groundY(L, x), life: 4.0, r: 260 }); use('vortex'); endAct(4.2); },
  };

  // 120 Quillspike Ravager: bristles, then bursts razor quills in all directions
  M.quill_burst = {
    cd: 3.6, pick: () => 'quills', tel: { quills: 0.8 },
    begin(n, b) { const m = b.m; const N = 12; const off = Math.random() * 0.5; for (let k = 0; k < N; k++) { const a = off + k * Math.PI * 2 / N; if (Math.sin(a) > 0.92) continue; shot('quill', m.cx, (m.y + m.h / 2), Math.cos(a) * 300, Math.sin(a) * 300, { dmg: 9, r: 6, life: 3.5 }); }
      use('quills'); endAct(3.0); },
  };

  // 125 Miasma Crawler: drifts around leaving a trail of toxic clouds
  M.toxic_trail = {
    cd: 2.6, pick: () => 'drift', tel: { drift: 0.4 },
    begin(n, b, p) { startAct('drift', 3.0); S.trailDir = Math.sign(p.cx - b.m.cx) || 1; use('drift'); },
    act(n, dt, b, p, L) { const m = b.m; m.vx = S.trailDir * 120; S.trailT -= dt;
      if (S.trailT <= 0) { S.trailT = 0.45; zone('toxic', { x: m.cx, gy: m.y + m.h, life: 4.0, r: 30, dmg: 8 }); use('toxic'); }
      if (m.x <= TILE + 2 || m.x + m.w >= L.pixelW - TILE - 2) S.trailDir *= -1;
      if (S.stT <= 0) { m.vx = 0; endAct(2.2); } },
  };

  // 130 Solar Seraph: charges up (glowing ring), then releases an expanding solar flare pulse (jump it)
  M.solar_flare = {
    cd: 4.2, pick: () => 'flare', tel: { flare: 1.0 },
    begin(n, b) { const m = b.m; zone('pulse', { x: m.cx, y: m.y + m.h - 10, r: 10, spd: 330, max: 520, dmg: 12, hgt: 46 }); use('flare'); endAct(3.4); },
  };

  // 135 Prism Golem: fires prism crystals that split into three shards mid-flight
  M.prism_split = {
    cd: 3.4, pick: () => 'prism', tel: { prism: 0.7 },
    begin(n, b, p) { const m = b.m; const a = Math.atan2(p.cy - (m.y + m.h / 2), p.cx - m.cx); for (const k of [-0.18, 0.18]) shot('prism', m.cx, (m.y + m.h / 2), Math.cos(a + k) * 250, Math.sin(a + k) * 250, { dmg: 9, r: 10, split: 0.7 });
      use('prism'); endAct(2.8); },
  };

  // 140 Phantom Blade: vanishes, reappears with a slash line telegraph, then dash-slashes through
  M.phantom_slash = {
    cd: 3.8, pick: () => 'slash', tel: { slash: 0.5 },
    begin(n, b, p, L) { const m = b.m; particles(m.cx, (m.y + m.h / 2), b.def.accent, 12); const side = Math.sign(m.cx - p.cx) || 1;
      m.x = clampX(L, m, p.cx + side * 260 - m.w / 2); S.dashDir = -side; S.hidden = false; particles(m.cx, (m.y + m.h / 2), b.def.accent, 12); startAct('aim', 0.7); use('slash'); },
    act(n, dt, b, p, L) { const m = b.m;
      if (n === 'aim') { m.vx = 0; if (S.stT <= 0) { startAct('dash', 0.55); m.pouncing = true; use('dash'); } }
      else { m.vx = S.dashDir * 820; m.pouncing = true; if (S.stT <= 0 || m.x <= TILE + 2 || m.x + m.w >= L.pixelW - TILE - 2) { m.vx = 0; fx('slashline', { x: m.cx, y: (m.y + m.h / 2), life: 0.3 }); endAct(2.4); } } },
  };

  // 145 Aegis Twin: raises a twin shield barrier (blocks most damage) and fires bolts; barrier drops, then it is exposed
  M.twin_shield = {
    cd: 3.0, pick: () => (S.shield > 0 ? 'bolts' : 'barrier'), tel: { barrier: 0.6, bolts: 0.5 },
    begin(n, b, p) { const m = b.m;
      if (n === 'barrier') { S.shield = 5.0; S.phaseNo = 1; use('barrier'); }
      const a = Math.atan2(p.cy - (m.y + m.h / 2), p.cx - m.cx); for (const k of [-0.12, 0.12]) shot('bolt2', m.cx, (m.y + m.h / 2), Math.cos(a + k) * 320, Math.sin(a + k) * 320, { dmg: 9, r: 7 }); use('bolts'); endAct(2.6); },
    tick(dt, b) { const m = b.m;
      if (S.shield > 0) { S.shield -= dt; if (m.hp < S.lastHp) { const lost = S.lastHp - m.hp; m.hp = Math.min(m.maxHpBoss, m.hp + lost * 0.75); S.shieldHits++; }
        if (S.shield <= 0) { S.phaseNo = 2; fx('shatter', { x: m.cx, y: (m.y + m.h / 2), life: 0.5 }); use('shieldDrop'); } }
      else if (S.phaseNo === 2) { S.exposed = (S.exposed || 0) + dt; if (S.exposed > 5) { S.phaseNo = 1; S.exposed = 0; } S.cd -= dt * 0.25; }
      S.lastHp = m.hp; },
  };

  // 150 Abyss Sovereign: multi-phase finale. P1 dark orbs + summons, P2 (<66%) meteor rain + vortex, P3 (<33%) spiral nova + phantom dash + berserk pace
  M.abyss_phases = {
    cd: 3.0,
    pick(b) { const f = b.m.hp / b.m.maxHpBoss; const ph = f > 0.66 ? 1 : f > 0.33 ? 2 : 3; S.phaseNo = ph;
      S.sub = (S.sub + 1) % 6; const seq = ph === 1 ? ['orbs', 'leap', 'orbs'] : ph === 2 ? ['meteor', 'vortex', 'leap'] : ['spiral', 'slash', 'meteor']; return seq[S.sub % 3]; },
    tel: { orbs: 0.6, leap: 0.8, meteor: 0.6, vortex: 0.8, spiral: 0.8, slash: 0.6 },
    begin(n, b, p, L) { const m = b.m;
      if (n === 'orbs') { const a = Math.atan2(p.cy - (m.y + m.h / 2), p.cx - m.cx); for (const k of [-2, -1, 0, 1, 2]) shot('dark', m.cx, (m.y + m.h / 2), Math.cos(a + k * 0.2) * 280, Math.sin(a + k * 0.2) * 280, { dmg: 9, r: 9 }); spawnHelpers(b, 1); use('orbs'); endAct(2.4); }
      else if (n === 'leap') M.pounce_summon.begin('pounce', b, p);
      else if (n === 'meteor') M.meteor_shower.begin('meteor', b, p, L);
      else if (n === 'vortex') M.gravity_vortex.begin('vortex', b, p, L);
      else if (n === 'spiral') M.spiral_nova.begin('spiral', b, p, L);
      else if (n === 'slash') M.phantom_slash.begin('slash', b, p, L); },
    act(n, dt, b, p, L) { if (n === 'leap') M.pounce_summon.act('pounce', dt, b, p); else if (n === 'spiral') M.spiral_nova.act('spiral', dt, b); else if (n === 'aim' || n === 'dash') M.phantom_slash.act(n, dt, b, p, L); else endAct(2); },
    tick(dt, b) { if (S.phaseNo === 3) S.cd -= dt * 0.35; },
  };

  // ---------------------------------------------------------------- projectiles & zones
  function updateShots(dt, b, p, L) {
    for (const s of S.shots) {
      s.t += dt; s.spin += dt * 10;
      if (s.boom) { s.out -= dt; if (s.out <= 0) { const dx = b.m.cx - s.x, dy = (b.m.y + b.m.h / 2) - s.y, d = Math.hypot(dx, dy) || 1; s.vx = dx / d * 440; s.vy = dy / d * 440; if (d < 40) s.dead = true; } }
      if (s.split != null) { s.split -= dt; if (s.split <= 0) { s.split = null; const a = Math.atan2(s.vy, s.vx); for (const k of [-0.45, 0, 0.45]) shot('shard', s.x, s.y, Math.cos(a + k) * 300, Math.sin(a + k) * 300, { dmg: 7, r: 6 }); s.dead = true; use('prismSplit'); continue; } }
      if (s.grav) s.vy += s.grav * dt;
      const py = s.y; s.x += s.vx * dt; s.y += s.vy * dt;
      if (!Number.isFinite(s.x) || !Number.isFinite(s.y)) { s.dead = true; continue; } // guard bad shots
      const tx = Math.floor(s.x / TILE), ty = Math.floor(s.y / TILE);
      if (s.bounce > 0 && s.vy > 0) {
        const gy = groundY(L, s.x);
        if (s.y + s.r >= gy && py + s.r <= gy + 12 && !L.solid(tx, Math.floor((gy - 4) / TILE))) { s.y = gy - s.r; s.vy = -Math.abs(s.vy) * 0.72 - 60; s.bounce--; }
      }
      const solid = L.solid(tx, ty);
      if (s.y > L.pixelH + 40 || s.t > s.life || s.x < 0 || s.x > L.pixelW) { s.dead = true; continue; }
      if (solid && !(s.bounce > 0 && s.vy < 0)) {
        s.dead = true; particles(s.x, s.y, '#ffb347', 6);
        if (s.pool) { const gy = groundY(L, s.x); zone('acid', { x: s.x, gy: Math.min(gy, Math.floor(s.y / TILE) * TILE + TILE), life: 4.5, r: 38, dmg: 8, tick: 0 }); use('acidPool'); }
        if (s.patch) { const gy = groundY(L, s.x); zone('fire', { x: s.x, gy, life: 2.5, r: 30, dmg: 8, tick: 0 }); }
        continue;
      }
      if (s.pool && s.vy > 0) { const gy = groundY(L, s.x); if (s.y >= gy - 2) { s.dead = true; zone('acid', { x: s.x, gy, life: 4.5, r: 38, dmg: 8, tick: 0 }); use('acidPool'); particles(s.x, gy, '#9be33a', 8); continue; } }
      if (s.patch && s.vy > 0) { const gy = groundY(L, s.x); if (s.y >= gy - 2) { s.dead = true; zone('fire', { x: s.x, gy, life: 2.5, r: 30, dmg: 8, tick: 0 }); continue; } }
      if (s.hitCd > 0) s.hitCd -= dt;
      if (p.alive && Math.abs(p.cx - s.x) < p.w / 2 + s.r && Math.abs(p.cy - s.y) < p.h / 2 + s.r && !(s.pierce && s.hitCd > 0)) {
        const before = p.hp;
        hurtP(s.dmg, s.vx >= 0 ? 1 : -1, s.kind);
        if (s.slow && p.hp < before) S.slowT = s.slow;
        if (s.pierce) s.hitCd = 0.8; else s.dead = true;
        particles(s.x, s.y, '#ffffff', 8);
      }
    }
    S.shots = S.shots.filter(s => !s.dead);
  }

  function updateZones(dt, b, p, L) {
    for (const z of S.zones) {
      z.t += dt;
      const feet = p.y + p.h;
      if (z.kind === 'acid' || z.kind === 'fire' || z.kind === 'toxic') {
        if (z.t > z.life) { z.dead = true; continue; }
        z.tick -= dt;
        const inX = Math.abs(p.cx - z.x) < z.r + p.w / 3;
        const inY = z.kind === 'toxic' ? Math.abs(p.cy - (z.gy - 20)) < 40 : Math.abs(feet - z.gy) < 26;
        if (p.alive && inX && inY && z.tick <= 0) { const before = p.hp; hurtP(z.dmg, p.cx < z.x ? -1 : 1, z.kind); if (p.hp < before || p.invuln > 0) z.tick = 0.9; }
      } else if (z.kind === 'wave') {
        if (z.delay > 0) { z.delay -= dt; continue; }
        z.x += z.dir * z.spd * dt;
        if (z.t > z.life + (z.delay || 0) || z.x < 0 || z.x > L.pixelW) { z.dead = true; continue; }
        z.gy = groundY(L, z.x);
        if (p.alive && Math.abs(p.cx - z.x) < z.r + p.w / 2 && feet > z.gy - 30 && p.y < z.gy) hurtP(z.dmg, z.dir, 'wave');
      } else if (z.kind === 'meteor' || z.kind === 'mortar') {
        if (!z.fell) { if (z.t >= z.warn) { z.fell = true; z.ft = 0; } }
        else { z.ft += dt; if (!z.hit && z.ft >= 0.25) { z.hit = true; particles(z.x, z.gy, z.kind === 'meteor' ? '#ff8a3d' : '#ffb02e', 16);
            if (p.alive && Math.abs(p.cx - z.x) < z.r + p.w / 3 && Math.abs(feet - z.gy) < 60) hurtP(z.dmg, p.cx < z.x ? -1 : 1, z.kind); }
          if (z.ft > 0.6) z.dead = true; }
      } else if (z.kind === 'pillar') {
        if (z.t > z.warn + z.up) { z.dead = true; continue; }
        if (z.t > z.warn && p.alive && Math.abs(p.cx - z.x) < 20 + p.w / 3 && feet > z.gy - 90 && p.y < z.gy) hurtP(z.dmg, p.cx < z.x ? -1 : 1, 'pillar');
      } else if (z.kind === 'chain') {
        if (z.t > z.warn + z.live) { z.dead = true; continue; }
        if (z.t > z.warn && p.alive) { const xs = z.nodes.map(n => n.x); const lo = Math.min(...xs), hi = Math.max(...xs);
          const gy = z.nodes[0].gy; if (p.cx > lo - 20 && p.cx < hi + 20 && feet > gy - 70) hurtP(z.dmg, 1, 'chain'); }
      } else if (z.kind === 'tornado') {
        z.x += z.dir * z.spd * dt; z.gy = groundY(L, z.x);
        if (z.t > z.life || z.x < TILE || z.x > L.pixelW - TILE) { z.dead = true; continue; }
        if (p.alive) { const d = p.cx - z.x;
          if (Math.abs(d) < 200) { const pull = Math.abs(d) < 70 ? 1 : -0.6; p.vx += -Math.sign(d) * pull * 900 * dt * (Math.abs(d) < 70 ? 1 : 1); }
          if (Math.abs(d) < 26 && Math.abs(feet - z.gy) < 150) hurtP(8, Math.sign(d) || 1, 'tornado'); }
      } else if (z.kind === 'vortex') {
        if (z.t > z.life) { z.dead = true; continue; }
        if (p.alive) { const d = p.cx - z.x; if (Math.abs(d) < z.r) p.vx += -Math.sign(d) * 520 * dt * (1 - Math.abs(d) / z.r) * 2;
          if (Math.abs(d) < 24 && Math.abs(feet - z.gy) < 80) hurtP(10, Math.sign(d) || 1, 'vortex'); }
      } else if (z.kind === 'pulse') {
        z.r += z.spd * dt; if (z.r > z.max) { z.dead = true; continue; }
        if (p.alive) for (const sd of [-1, 1]) { const rx = z.x + sd * z.r; if (Math.abs(p.cx - rx) < 18 + p.w / 3 && feet > z.y - z.hgt) hurtP(z.dmg, sd, 'pulse'); }
      } else if (z.kind === 'totem') { if (z.t > z.life) z.dead = true; }
    }
    S.zones = S.zones.filter(z => !z.dead);
    for (const f of S.fx) { f.t += dt; if (f.t > f.life) f.dead = true; }
    S.fx = S.fx.filter(f => !f.dead);
  }

  // ---------------------------------------------------------------- main update
  function update(dt, b, A) {
    A_ = A;
    if (!b) { curBoss = null; S = null; return; }
    if (b !== curBoss || !S) reset(b);
    const m = b.m, p = A.player(), L = A.level(), def = b.def;
    // [BOSS30] pit safety: a boss that fell into a pit (alive=false with HP left) is rescued, never lost to a pit
    const arena = arenaOf(b, L);
    if (!m.alive && m.hp > 0) rescueBoss(b, L);
    if (!m.alive) { S.shots = []; S.zones = []; S.clones = []; S.orbitOn = false; S.hidden = false; m.b30hidden = false; return; }
    if (fellBelowArena(m, L, arena)) rescueBoss(b, L);
    if (!p.alive) { keepInArena(b, L); return; }
    S.t += dt;
    const mech = M[def.mech] || M.pounce_summon;
    const dxp = p.cx - m.cx, dist = Math.abs(dxp);
    const engaged = dist < 640;
    const attacking = m.pouncing && S.st.startsWith('act:');
    if (!attacking) m.pouncing = false; // no passive contact damage
    if (S.hidden) { m.pouncing = false; m.vx = 0; }

    // gentle approach when idle
    if (S.st === 'idle' && !S.hidden && m.onGround) {
      const want = def.mech === 'bull_charge' || def.mech === 'phantom_slash' ? 0 : 150;
      if (engaged && dist > want + 40) m.vx = (Math.sign(dxp) || 1) * (S.rage ? 130 : 70); else if (dist < want - 60) m.vx = -(Math.sign(dxp) || 1) * 50;
    }

    if (S.st === 'idle') {
      if (engaged) { S.cd -= dt; if (S.cd <= 0 && (m.onGround || S.hidden)) { const n = mech.pick(b, p, L); S.pick = n; startTel(n, (mech.tel && mech.tel[n]) || 0.7); m.vx = 0; } }
    } else if (S.st.startsWith('tel:')) {
      const n = S.st.slice(4); m.vx = 0; S.stT -= dt;
      if (n === 'charge') S.chargeDir = Math.sign(dxp) || S.chargeDir;
      if (S.stT <= 0) { S.st = 'idle'; mech.begin(n, b, p, L); }
    } else if (S.st.startsWith('act:')) {
      const n = S.st.slice(4); S.stT -= dt;
      mech.act(n, dt, b, p, L);
    }
    if (mech.tick) mech.tick(dt, b, p, L);
    updateShots(dt, b, p, L);
    updateZones(dt, b, p, L);
    keepInArena(b, L); // [BOSS30] pit safety
    if (fellBelowArena(m, L, arena)) rescueBoss(b, L); // [BOSS30] pit safety
  }

  // ---------------------------------------------------------------- drawing
  function drawAdorn(ctx, style, m, cx, y, def, t) {
    const top = y + 2, w = m.w, h = m.h, cy = y + h * 0.5;
    ctx.lineWidth = 2.5; ctx.strokeStyle = def.dark;
    const tri = (x1, y1, x2, y2, x3, y3, fill) => { ctx.fillStyle = fill; ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.lineTo(x3, y3); ctx.closePath(); ctx.fill(); ctx.stroke(); };
    const crown = (col) => { ctx.fillStyle = col; ctx.beginPath(); ctx.moveTo(cx - 22, top + 6); ctx.lineTo(cx - 22, top - 12); ctx.lineTo(cx - 11, top - 2); ctx.lineTo(cx, top - 20); ctx.lineTo(cx + 11, top - 2); ctx.lineTo(cx + 22, top - 12); ctx.lineTo(cx + 22, top + 6); ctx.closePath(); ctx.fill(); ctx.stroke(); };
    switch (style) {
      case 'crown_gold': crown('#ffd23f'); ctx.fillStyle = '#e23b4e'; ctx.beginPath(); ctx.arc(cx, top - 4, 3.5, 0, 7); ctx.fill(); break;
      case 'horns_magma': for (const s of [-1, 1]) { ctx.fillStyle = '#3a1a10'; ctx.beginPath(); ctx.moveTo(cx + s * 14, top + 8); ctx.quadraticCurveTo(cx + s * 36, top - 6, cx + s * 32, top - 28); ctx.quadraticCurveTo(cx + s * 24, top - 8, cx + s * 8, top + 4); ctx.closePath(); ctx.fill(); }
        ctx.strokeStyle = '#ffb02e'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(cx - 14, cy + 10); ctx.lineTo(cx - 4, cy + 2); ctx.lineTo(cx - 8, cy + 16); ctx.moveTo(cx + 8, cy + 4); ctx.lineTo(cx + 16, cy + 14); ctx.stroke(); break;
      case 'bolt_crest': ctx.strokeStyle = '#fff36b'; ctx.lineWidth = 3; ctx.beginPath(); ctx.ellipse(cx, top - 12, 26, 7, 0, 0, 7); ctx.stroke();
        ctx.fillStyle = '#fff36b'; ctx.beginPath(); ctx.moveTo(cx - 4, top - 34); ctx.lineTo(cx + 6, top - 34); ctx.lineTo(cx + 1, top - 26); ctx.lineTo(cx + 7, top - 26); ctx.lineTo(cx - 5, top - 14); ctx.lineTo(cx - 1, top - 24); ctx.lineTo(cx - 7, top - 24); ctx.closePath(); ctx.fill(); break;
      case 'crown_ice': crown('#dff4ff'); for (const s of [-1, 1]) tri(cx + s * 26, top + 12, cx + s * 34, top - 12, cx + s * 40, top + 14, '#bfe9ff'); break;
      case 'spider_legs': ctx.strokeStyle = '#2a1440'; ctx.lineWidth = 4; for (const s of [-1, 1]) for (let k = 0; k < 3; k++) { ctx.beginPath(); ctx.moveTo(cx + s * w * 0.35, cy + k * 8 - 4); ctx.quadraticCurveTo(cx + s * (w * 0.55 + 10), cy - 18 + k * 12, cx + s * (w * 0.6 + 18), y + h - 2 + k * 2); ctx.stroke(); }
        ctx.fillStyle = '#9be33a'; for (const s of [-1, 0, 1]) { ctx.beginPath(); ctx.arc(cx + s * 16, top + 2 - (s === 0 ? 6 : 0), 7, 0, 7); ctx.fill(); } break;
      case 'void_eyes': ctx.fillStyle = 'rgba(30,10,50,0.55)'; ctx.beginPath(); ctx.ellipse(cx, cy - 4, w * 0.42, h * 0.36, 0, 0, 7); ctx.fill();
        ctx.fillStyle = '#e0aaff'; ctx.shadowColor = '#c77dff'; ctx.shadowBlur = 12; for (const s of [-1, 1]) { ctx.beginPath(); ctx.ellipse(cx + s * 11, cy - 4, 6, 10, 0, 0, 7); ctx.fill(); } ctx.shadowBlur = 0; break;
      case 'bandana': ctx.fillStyle = '#3ad1c8'; ctx.fillRect(cx - w * 0.36, top + 8, w * 0.72, 9); tri(cx + w * 0.34, top + 8, cx + w * 0.52, top + 2, cx + w * 0.46, top + 22, '#3ad1c8');
        ctx.fillStyle = '#222'; ctx.beginPath(); ctx.ellipse(cx - 10, cy - 2, 7, 5, 0, 0, 7); ctx.fill(); break;
      case 'orbit_moons': for (let i = 0; i < 3; i++) { const a = t * 1.5 + i * 2.09; ctx.fillStyle = '#bfe3ff'; ctx.beginPath(); ctx.arc(cx + Math.cos(a) * (w * 0.62), cy - 10 + Math.sin(a) * 14, 6, 0, 7); ctx.fill(); ctx.stroke(); }
        ctx.fillStyle = '#d8e6f5'; ctx.fillRect(cx - 16, top + 2, 32, 8); break;
      case 'stone_plates': ctx.fillStyle = '#6e6252'; for (const s of [-1, 1]) { ctx.fillRect(cx + s * w * 0.42 - 10, cy - 6, 20, 24); }
        ctx.fillStyle = '#8a7c68'; ctx.fillRect(cx - 20, top - 2, 40, 10); break;
      case 'wizard_hat': tri(cx - 22, top + 6, cx + 4, top - 40, cx + 22, top + 6, '#4a2a8a'); ctx.fillStyle = '#ff8a3d'; ctx.fillRect(cx - 20, top, 40, 6); ctx.fillStyle = '#ffe27a'; ctx.beginPath(); ctx.arc(cx + 1, top - 16, 3, 0, 7); ctx.fill(); break;
      case 'lance_crest': ctx.strokeStyle = '#ffd0e4'; ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(cx + 10, top + 4); ctx.lineTo(cx + 40, top - 34); ctx.stroke();
        ctx.fillStyle = '#ff5fa8'; ctx.beginPath(); ctx.moveTo(cx - 6, top + 4); ctx.lineTo(cx, top - 24); ctx.lineTo(cx + 6, top + 4); ctx.closePath(); ctx.fill(); break;
      case 'shell_spiral': ctx.strokeStyle = '#ffe27a'; ctx.lineWidth = 3; ctx.beginPath(); for (let a = 0; a < 12; a += 0.3) { const r = 2 + a * 1.6; const px = cx + Math.cos(a + t) * r, py = top - 16 + Math.sin(a + t) * r * 0.7; if (a === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py); } ctx.stroke(); break;
      case 'iron_helm': ctx.fillStyle = '#aeb6c2'; ctx.beginPath(); ctx.arc(cx, top + 12, 24, Math.PI, 0); ctx.fill(); ctx.stroke(); ctx.fillRect(cx - 3, top - 18, 6, 30); ctx.fillStyle = '#e0413a'; ctx.fillRect(cx - 3, top - 30, 6, 14);
        for (const s of [-1, 1]) tri(cx + s * 22, top + 8, cx + s * 44, top - 2, cx + s * 24, top + 16, '#f1e6c8'); break;
      case 'imp_horns': for (const s of [-1, 1]) tri(cx + s * 12, top + 6, cx + s * 18, top - 20, cx + s * 24, top + 4, '#5a1a08');
        ctx.fillStyle = '#ff7a1a'; for (let k = -2; k <= 2; k++) tri(cx + k * 9 - 5, cy + h * 0.42, cx + k * 9, cy + h * 0.42 + 12 + Math.sin(t * 8 + k) * 4, cx + k * 9 + 5, cy + h * 0.42, k % 2 ? '#ffd24d' : '#ff7a1a'); break;
      case 'wind_turban': ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.ellipse(cx, top + 6, 26, 12, 0, 0, 7); ctx.fill(); ctx.stroke(); ctx.fillStyle = '#3aa0ff'; ctx.beginPath(); ctx.arc(cx, top - 2, 5, 0, 7); ctx.fill();
        ctx.strokeStyle = 'rgba(255,255,255,0.7)'; ctx.lineWidth = 3; ctx.beginPath(); ctx.ellipse(cx, y + h + 2, w * 0.6, 8, 0, 0, 7); ctx.stroke(); break;
      case 'mandibles': ctx.fillStyle = '#fff1c0'; for (const s of [-1, 1]) { ctx.beginPath(); ctx.moveTo(cx + s * 6, cy + 12); ctx.quadraticCurveTo(cx + s * 30, cy + 20, cx + s * 22, cy - 4); ctx.quadraticCurveTo(cx + s * 18, cy + 12, cx + s * 6, cy + 12); ctx.fill(); ctx.stroke(); }
        ctx.fillStyle = '#5a3616'; ctx.beginPath(); ctx.ellipse(cx, top + 4, 20, 7, 0, 0, 7); ctx.fill(); break;
      case 'mirror_mask': ctx.fillStyle = '#f4f8ff'; ctx.beginPath(); ctx.ellipse(cx, cy - 4, 20, 16, 0, 0, 7); ctx.fill(); ctx.stroke(); ctx.strokeStyle = '#ff7ad9'; ctx.beginPath(); ctx.moveTo(cx, cy - 18); ctx.lineTo(cx, cy + 10); ctx.stroke();
        ctx.fillStyle = '#333'; for (const s of [-1, 1]) { ctx.beginPath(); ctx.arc(cx + s * 8, cy - 6, 3, 0, 7); ctx.fill(); } break;
      case 'feather_totem': for (let k = -1; k <= 1; k++) { ctx.fillStyle = k === 0 ? '#ffcf5a' : '#e2453a'; ctx.beginPath(); ctx.ellipse(cx + k * 10, top - 12 - (k === 0 ? 6 : 0), 4, 16, k * 0.3, 0, 7); ctx.fill(); }
        ctx.fillStyle = '#ffcf5a'; ctx.fillRect(cx + w * 0.45, cy - 30, 5, 60); break;
      case 'army_helm': ctx.fillStyle = '#3f4a26'; ctx.beginPath(); ctx.arc(cx, top + 10, 26, Math.PI, 0); ctx.fill(); ctx.stroke(); ctx.fillRect(cx - 32, top + 8, 64, 6);
        ctx.fillStyle = '#2b2b2b'; ctx.fillRect(cx + 16, top - 28, 14, 30); break;
      case 'crystal_spikes': for (let k = -2; k <= 2; k++) tri(cx + k * 11 - 6, top + 8, cx + k * 11, top - 10 - (2 - Math.abs(k)) * 9, cx + k * 11 + 6, top + 8, '#e6f8ff'); break;
      case 'rage_horns': for (const s of [-1, 1]) { ctx.fillStyle = '#f4e3b2'; ctx.beginPath(); ctx.moveTo(cx + s * 12, top + 6); ctx.lineTo(cx + s * 40, top + 2); ctx.lineTo(cx + s * 30, top - 22); ctx.closePath(); ctx.fill(); ctx.stroke(); }
        ctx.strokeStyle = '#ffdd57'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(cx - 16, cy - 12); ctx.lineTo(cx - 4, cy - 6); ctx.moveTo(cx + 16, cy - 12); ctx.lineTo(cx + 4, cy - 6); ctx.stroke(); break;
      case 'eel_fins': ctx.fillStyle = '#a8f0ff'; ctx.beginPath(); ctx.moveTo(cx - 6, top + 6); ctx.quadraticCurveTo(cx - 30, top - 26, cx + 10, top - 30); ctx.quadraticCurveTo(cx + 2, top - 10, cx + 8, top + 6); ctx.closePath(); ctx.fill(); ctx.stroke();
        for (const s of [-1, 1]) tri(cx + s * w * 0.45, cy, cx + s * (w * 0.45 + 22), cy - 14, cx + s * (w * 0.45 + 18), cy + 12, '#a8f0ff'); break;
      case 'orbit_rings': ctx.strokeStyle = '#b48cff'; ctx.lineWidth = 3; ctx.save(); ctx.translate(cx, cy); ctx.rotate(t * 0.8); ctx.beginPath(); ctx.ellipse(0, 0, w * 0.68, h * 0.22, 0, 0, 7); ctx.stroke(); ctx.rotate(1.2); ctx.beginPath(); ctx.ellipse(0, 0, w * 0.6, h * 0.18, 0, 0, 7); ctx.stroke(); ctx.restore();
        ctx.fillStyle = '#0a0518'; ctx.beginPath(); ctx.arc(cx, cy - 2, 9, 0, 7); ctx.fill(); break;
      case 'quills': ctx.strokeStyle = '#f4e3b2'; ctx.lineWidth = 3; for (let k = 0; k < 9; k++) { const a = Math.PI + 0.25 + k * (Math.PI - 0.5) / 8; ctx.beginPath(); ctx.moveTo(cx + Math.cos(a) * w * 0.4, cy + Math.sin(a) * h * 0.4); ctx.lineTo(cx + Math.cos(a) * (w * 0.4 + 20), cy + Math.sin(a) * (h * 0.4 + 20)); ctx.stroke(); } break;
      case 'gas_mask': ctx.fillStyle = '#3a3f2a'; ctx.beginPath(); ctx.arc(cx, cy + 4, 16, 0, 7); ctx.fill(); ctx.fillStyle = '#d6ff6b'; for (const s of [-1, 1]) { ctx.beginPath(); ctx.arc(cx + s * 8, cy - 4, 6, 0, 7); ctx.fill(); }
        ctx.fillStyle = '#555'; ctx.fillRect(cx - 6, cy + 10, 12, 14); break;
      case 'sun_halo': ctx.strokeStyle = '#fff7c0'; ctx.lineWidth = 3; ctx.shadowColor = '#ffd23f'; ctx.shadowBlur = 14; ctx.beginPath(); ctx.ellipse(cx, top - 16, 26, 7, 0, 0, 7); ctx.stroke(); ctx.shadowBlur = 0;
        ctx.fillStyle = '#fff'; for (const s of [-1, 1]) { ctx.beginPath(); ctx.ellipse(cx + s * (w * 0.5 + 12), cy - 6, 22, 9, s * -0.4, 0, 7); ctx.fill(); } break;
      case 'prism_crown': { const cols = ['#ff7ad9', '#7afff0', '#fff27a']; for (let k = -1; k <= 1; k++) tri(cx + k * 14 - 7, top + 6, cx + k * 14, top - 22 + Math.abs(k) * 8, cx + k * 14 + 7, top + 6, cols[k + 1]); break; }
      case 'katana_scarf': ctx.strokeStyle = '#dfe8f0'; ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(cx - w * 0.4, cy + 16); ctx.lineTo(cx + w * 0.55, top - 30); ctx.stroke();
        ctx.fillStyle = '#8fffe0'; ctx.beginPath(); ctx.moveTo(cx - w * 0.3, cy - 2); ctx.quadraticCurveTo(cx - w * 0.7, cy + 6 + Math.sin(t * 5) * 6, cx - w * 0.9, cy - 8 + Math.sin(t * 5) * 8); ctx.lineTo(cx - w * 0.3, cy + 6); ctx.fill(); break;
      case 'twin_shields': for (const s of [-1, 1]) { ctx.fillStyle = '#4aa3ff'; ctx.beginPath(); ctx.moveTo(cx + s * (w * 0.5 + 4), cy - 20); ctx.lineTo(cx + s * (w * 0.5 + 24), cy - 14); ctx.lineTo(cx + s * (w * 0.5 + 20), cy + 14); ctx.lineTo(cx + s * (w * 0.5 + 4), cy + 24); ctx.closePath(); ctx.fill(); ctx.stroke(); }
        ctx.fillStyle = '#ffd23f'; ctx.fillRect(cx - 18, top + 2, 36, 6); break;
      case 'abyss_crown': crown('#ff3d7f');
        ctx.fillStyle = '#1a0828'; for (const s of [-1, 1]) { ctx.beginPath(); ctx.moveTo(cx + s * w * 0.4, cy); ctx.quadraticCurveTo(cx + s * (w * 0.8), cy - 50 + Math.sin(t * 4) * 6, cx + s * (w * 0.95), cy - 10); ctx.quadraticCurveTo(cx + s * (w * 0.7), cy + 4, cx + s * w * 0.4, cy + 18); ctx.fill(); }
        ctx.fillStyle = '#ff3d7f'; ctx.shadowColor = '#ff3d7f'; ctx.shadowBlur = 12; for (const s of [-1, 1]) { ctx.beginPath(); ctx.ellipse(cx + s * 11, cy - 4, 5, 9, 0, 0, 7); ctx.fill(); } ctx.shadowBlur = 0; break;
    }
  }

  function drawWorld(ctx, camX, camY, b) {
    if (!S || b !== curBoss) { if (b && b.m.alive) { /* state begins on first update */ } }
    const t = performance.now() / 1000;
    if (b && b.m.alive && S && b === curBoss) {
      const m = b.m, def = b.def;
      const x = m.x - camX, y = m.y - camY, cx = m.cx - camX;
      ctx.save();
      if (S.hidden) {
        // underground: draw a moving dirt mound
        const gy = m.y + m.h - camY;
        ctx.fillStyle = '#7a4e26'; ctx.beginPath(); ctx.ellipse(cx, gy, m.w * 0.55, 14, 0, Math.PI, 0); ctx.fill();
        ctx.fillStyle = '#a8703c'; for (let k = -2; k <= 2; k++) { ctx.beginPath(); ctx.arc(cx + k * 14, gy - 4 - (2 - Math.abs(k)) * 3, 5, 0, 7); ctx.fill(); }
      } else {
        // body tint + glow outline
        if (def.tint > 0) { ctx.globalAlpha = def.tint; ctx.fillStyle = def.body; ctx.beginPath(); ctx.ellipse(cx, y + m.h * 0.55, m.w * 0.5, m.h * 0.48, 0, 0, 7); ctx.fill(); ctx.globalAlpha = 1; }
        ctx.strokeStyle = def.accent; ctx.lineWidth = 3; ctx.globalAlpha = 0.8; ctx.beginPath(); ctx.ellipse(cx, y + m.h * 0.55, m.w * 0.52, m.h * 0.5, 0, 0, 7); ctx.stroke(); ctx.globalAlpha = 1;
        if (S.rage) { ctx.strokeStyle = '#ff3b2f'; ctx.lineWidth = 4; ctx.globalAlpha = 0.5 + 0.4 * Math.sin(t * 12); ctx.beginPath(); ctx.ellipse(cx, y + m.h * 0.55, m.w * 0.6, m.h * 0.58, 0, 0, 7); ctx.stroke(); ctx.globalAlpha = 1; }
        if (S.slowT > 0) { ctx.fillStyle = 'rgba(180,230,255,0.35)'; ctx.beginPath(); ctx.ellipse(P_cx(camX), 0, 0, 0, 0, 0, 7); ctx.fill(); }
        drawAdorn(ctx, def.style, m, cx, y, def, t);
        // telegraphs on the boss
        if (S.st.startsWith('tel:')) {
          const n = S.st.slice(4);
          ctx.globalAlpha = 0.55 + 0.4 * Math.sin(performance.now() / 60);
          ctx.fillStyle = '#ff4040'; ctx.font = 'bold 26px "Trebuchet MS", Verdana, sans-serif'; ctx.textAlign = 'center';
          ctx.fillText('!', cx, y - 40);
          ctx.strokeStyle = '#ff4040'; ctx.lineWidth = 3; ctx.beginPath(); ctx.ellipse(cx, y + m.h + 2, m.w * 0.9 + 30, 8, 0, 0, 7); ctx.stroke();
          if (n === 'charge') { ctx.setLineDash([12, 8]); ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(cx, y + m.h - 8); ctx.lineTo(cx + S.chargeDir * 700, y + m.h - 8); ctx.stroke(); ctx.setLineDash([]); }
          ctx.globalAlpha = 1;
        }
        if (S.st === 'act:aim') { ctx.setLineDash([10, 8]); ctx.strokeStyle = '#8fffe0'; ctx.lineWidth = 5; ctx.beginPath(); ctx.moveTo(cx, y + m.h * 0.5); ctx.lineTo(cx + S.dashDir * 600, y + m.h * 0.5); ctx.stroke(); ctx.setLineDash([]); }
        if (S.st === 'act:beam' || (S.st === 'tel:beam')) {
          const a = S.st === 'tel:beam' ? Math.atan2(P().cy - (m.y + m.h / 2), P().cx - m.cx) : S.beamA;
          ctx.strokeStyle = S.st === 'tel:beam' ? 'rgba(255,80,120,0.7)' : '#ff5fa8'; ctx.lineWidth = S.st === 'tel:beam' ? 2 : 14;
          if (S.st === 'tel:beam') ctx.setLineDash([8, 8]);
          ctx.beginPath(); ctx.moveTo(cx, (m.y + m.h / 2) - camY); ctx.lineTo(cx + Math.cos(a) * 1200, (m.y + m.h / 2) - camY + Math.sin(a) * 1200); ctx.stroke(); ctx.setLineDash([]);
          if (S.st === 'act:beam') { ctx.strokeStyle = '#fff'; ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(cx, (m.y + m.h / 2) - camY); ctx.lineTo(cx + Math.cos(a) * 1200, (m.y + m.h / 2) - camY + Math.sin(a) * 1200); ctx.stroke(); }
        }
        // orbiting shield orbs
        if (S.orbitOn) { const R = m.w * 0.75 + 14; for (let i = 0; i < S.orbitN; i++) { const a = S.orbitAng + i * Math.PI * 2 / S.orbitN; const ox = cx + Math.cos(a) * R, oy = (m.y + m.h / 2) - camY + Math.sin(a) * R * 0.8;
            ctx.fillStyle = '#bfe3ff'; ctx.strokeStyle = '#2d4366'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(ox, oy, 13, 0, 7); ctx.fill(); ctx.stroke(); } }
        // twin shield barrier
        if (S.shield > 0) { ctx.strokeStyle = '#4aa3ff'; ctx.lineWidth = 5; ctx.globalAlpha = 0.6 + 0.3 * Math.sin(t * 8); ctx.beginPath(); ctx.arc(cx, (m.y + m.h / 2) - camY, m.w * 0.75, 0, 7); ctx.stroke();
          ctx.strokeStyle = '#bfe3ff'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(cx, (m.y + m.h / 2) - camY, m.w * 0.82, 0, 7); ctx.stroke(); ctx.globalAlpha = 1; }
      }
      ctx.restore();
      // mirror clones
      for (const c of S.clones) { const cxx = c.x - camX, fy = c.feet - camY; ctx.save(); ctx.globalAlpha = 0.55 * Math.min(1, c.life);
        ctx.fillStyle = '#c9d6e8'; ctx.beginPath(); ctx.ellipse(cxx, fy - m.h * 0.45, m.w * 0.45, m.h * 0.45, 0, 0, 7); ctx.fill();
        ctx.strokeStyle = '#ff7ad9'; ctx.lineWidth = 3; ctx.stroke(); ctx.fillStyle = '#f4f8ff'; ctx.beginPath(); ctx.ellipse(cxx, fy - m.h * 0.55, 16, 13, 0, 0, 7); ctx.fill(); ctx.restore(); }
    }
    if (!S) return;
    // zones
    for (const z of S.zones) {
      const zx = z.x - camX; ctx.save();
      if (z.kind === 'acid' || z.kind === 'fire') { const gy = z.gy - camY; ctx.globalAlpha = Math.min(1, (z.life - z.t) * 1.5) * 0.85;
        ctx.fillStyle = z.kind === 'acid' ? '#9be33a' : '#ff6a1f'; ctx.beginPath(); ctx.ellipse(zx, gy - 3, z.r, 9, 0, 0, 7); ctx.fill();
        ctx.fillStyle = z.kind === 'acid' ? '#d8ff8a' : '#ffd24d'; for (let k = -1; k <= 1; k++) { ctx.beginPath(); ctx.arc(zx + k * z.r * 0.5, gy - 8 - Math.abs(Math.sin(t * 6 + k)) * 6, 4, 0, 7); ctx.fill(); } }
      else if (z.kind === 'toxic') { const gy = z.gy - camY; ctx.globalAlpha = Math.min(0.7, (z.life - z.t) * 0.4);
        ctx.fillStyle = '#a8e04a'; for (let k = 0; k < 4; k++) { ctx.beginPath(); ctx.arc(zx + Math.cos(k * 1.7 + t) * 12, gy - 22 + Math.sin(k * 2.1 + t * 1.3) * 10, z.r * 0.6, 0, 7); ctx.fill(); } }
      else if (z.kind === 'wave') { if (z.delay > 0) { ctx.restore(); continue; } const gy = (z.gy || 0) - camY; ctx.fillStyle = z.color; ctx.beginPath(); ctx.moveTo(zx - 16, gy); ctx.lineTo(zx, gy - 30); ctx.lineTo(zx + 16, gy); ctx.closePath(); ctx.fill();
        ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.stroke(); }
      else if (z.kind === 'meteor' || z.kind === 'mortar') { const gy = z.gy - camY;
        if (!z.fell) { ctx.strokeStyle = z.kind === 'meteor' ? '#ff8a3d' : '#ff4040'; ctx.lineWidth = 3; ctx.globalAlpha = 0.5 + 0.4 * Math.sin(t * 14); ctx.beginPath(); ctx.ellipse(zx, gy - 2, z.r, 8, 0, 0, 7); ctx.stroke(); ctx.globalAlpha = 1;
          ctx.fillStyle = ctx.strokeStyle; ctx.beginPath(); ctx.arc(zx, gy - 2, 4, 0, 7); ctx.fill(); }
        else { const k = Math.min(1, z.ft / 0.25); const fy = gy - 420 * (1 - k); ctx.fillStyle = z.kind === 'meteor' ? '#ff6a1f' : '#3a3a3a'; ctx.beginPath(); ctx.arc(zx, fy - 10, 13, 0, 7); ctx.fill();
          if (z.kind === 'meteor') { ctx.fillStyle = '#ffd24d'; ctx.beginPath(); ctx.arc(zx, fy - 10, 6, 0, 7); ctx.fill(); }
          if (z.hit) { ctx.globalAlpha = Math.max(0, 1 - (z.ft - 0.25) / 0.35); ctx.fillStyle = '#ffb347'; ctx.beginPath(); ctx.arc(zx, gy - 16, z.r * 0.9, 0, 7); ctx.fill(); } } }
      else if (z.kind === 'pillar') { const gy = z.gy - camY;
        if (z.t < z.warn) { ctx.strokeStyle = '#bfe9ff'; ctx.lineWidth = 3; ctx.globalAlpha = 0.5 + 0.4 * Math.sin(t * 14); ctx.beginPath(); ctx.ellipse(zx, gy - 2, 22, 6, 0, 0, 7); ctx.stroke(); }
        else { const k = Math.min(1, (z.t - z.warn) / 0.15); ctx.fillStyle = '#dff6ff'; ctx.strokeStyle = '#5aa7e0'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(zx - 16, gy); ctx.lineTo(zx - 6, gy - 90 * k); ctx.lineTo(zx + 2, gy - 70 * k); ctx.lineTo(zx + 8, gy - 100 * k); ctx.lineTo(zx + 16, gy); ctx.closePath(); ctx.fill(); ctx.stroke(); } }
      else if (z.kind === 'chain') { const pts = z.nodes.map(n => ({ x: n.x - camX, y: n.gy - camY - 34 }));
        if (z.t < z.warn) { ctx.fillStyle = '#a8f0ff'; ctx.globalAlpha = 0.5 + 0.4 * Math.sin(t * 14); for (const q of pts) { ctx.beginPath(); ctx.arc(q.x, q.y + 30, 8, 0, 7); ctx.fill(); } }
        else { ctx.strokeStyle = '#a8f0ff'; ctx.lineWidth = 5; ctx.shadowColor = '#fff'; ctx.shadowBlur = 10; ctx.beginPath(); pts.forEach((q, i) => { const yy = q.y + (i % 2 ? 18 : -18); if (i === 0) ctx.moveTo(q.x, yy); else ctx.lineTo(q.x, yy); }); ctx.stroke(); ctx.shadowBlur = 0; } }
      else if (z.kind === 'tornado') { const gy = z.gy - camY; ctx.strokeStyle = 'rgba(255,255,255,0.85)'; ctx.lineWidth = 3;
        for (let k = 0; k < 7; k++) { const yy = gy - 8 - k * 20; const ww = z.w * (0.4 + k * 0.14); ctx.beginPath(); ctx.ellipse(zx + Math.sin(t * 10 + k) * 6, yy, ww, 6, 0, 0, 7); ctx.stroke(); } }
      else if (z.kind === 'vortex') { const gy = z.gy - camY - 30; ctx.save(); ctx.translate(zx, gy); ctx.rotate(t * 4); for (let k = 0; k < 3; k++) { ctx.strokeStyle = k % 2 ? '#b48cff' : '#5a3fa0'; ctx.lineWidth = 4; ctx.beginPath(); ctx.ellipse(0, 0, 40 - k * 10, 26 - k * 6, k, 0, 5); ctx.stroke(); }
        ctx.fillStyle = '#0a0518'; ctx.beginPath(); ctx.arc(0, 0, 12, 0, 7); ctx.fill(); ctx.restore();
        ctx.strokeStyle = 'rgba(180,140,255,0.35)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.ellipse(zx, z.gy - camY, z.r, 10, 0, 0, 7); ctx.stroke(); }
      else if (z.kind === 'pulse') { const yy = z.y - camY; for (const sd of [-1, 1]) { const rx = zx + sd * z.r; ctx.fillStyle = '#ffd23f'; ctx.shadowColor = '#fff7c0'; ctx.shadowBlur = 14; ctx.fillRect(rx - 7, yy - z.hgt, 14, z.hgt); ctx.shadowBlur = 0; } }
      else if (z.kind === 'totem') { const gy = z.gy - camY; ctx.fillStyle = '#6b4a2a'; ctx.fillRect(zx - 10, gy - 26, 20, 26); ctx.fillStyle = '#ffcf5a'; ctx.shadowColor = '#ffcf5a'; ctx.shadowBlur = 12;
        ctx.beginPath(); ctx.moveTo(zx, gy - 62); ctx.lineTo(zx + 12, gy - 44); ctx.lineTo(zx, gy - 26); ctx.lineTo(zx - 12, gy - 44); ctx.closePath(); ctx.fill(); ctx.shadowBlur = 0;
        if (b && b.m.alive) { ctx.strokeStyle = 'rgba(255,207,90,0.6)'; ctx.lineWidth = 2; ctx.setLineDash([6, 6]); ctx.beginPath(); ctx.moveTo(zx, gy - 44); ctx.lineTo(b.m.cx - camX, (b.m.y + b.m.h / 2) - camY); ctx.stroke(); ctx.setLineDash([]); }
        ctx.fillStyle = '#fff'; ctx.font = 'bold 14px sans-serif'; ctx.textAlign = 'center'; ctx.fillText('+', zx, gy - 40); }
      ctx.restore();
    }
    // burrow emerge warning
    if (b && S.hidden && S.st === 'act:emerge') { const cx = b.m.cx - camX, gy = b.m.y + b.m.h - camY; ctx.save(); ctx.strokeStyle = '#ff4040'; ctx.lineWidth = 3; ctx.globalAlpha = 0.5 + 0.5 * Math.sin(t * 20);
      ctx.beginPath(); ctx.ellipse(cx, gy, b.m.w * 0.8, 10, 0, 0, 7); ctx.stroke(); ctx.restore(); }
    // shots
    for (const s of S.shots) {
      const x = s.x - camX, y = s.y - camY; ctx.save(); ctx.translate(x, y);
      const k = s.kind;
      if (k === 'lava') { ctx.fillStyle = '#ff5a1f'; ctx.beginPath(); ctx.arc(0, 0, s.r, 0, 7); ctx.fill(); ctx.fillStyle = '#ffd24d'; ctx.beginPath(); ctx.arc(0, 0, s.r * 0.5, 0, 7); ctx.fill(); }
      else if (k === 'shock') { ctx.strokeStyle = '#fff36b'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(-10, 0); ctx.lineTo(-4, -5); ctx.lineTo(2, 4); ctx.lineTo(10, -2); ctx.stroke(); }
      else if (k === 'ice') { ctx.rotate(Math.atan2(s.vy, s.vx)); ctx.fillStyle = '#dff6ff'; ctx.strokeStyle = '#5aa7e0'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(10, 0); ctx.lineTo(-6, -5); ctx.lineTo(-6, 5); ctx.closePath(); ctx.fill(); ctx.stroke(); }
      else if (k === 'acid') { ctx.fillStyle = '#9be33a'; ctx.beginPath(); ctx.arc(0, 0, s.r, 0, 7); ctx.fill(); }
      else if (k === 'blade') { ctx.rotate(s.spin * 2); ctx.fillStyle = '#d8dde6'; ctx.strokeStyle = '#3ad1c8'; ctx.lineWidth = 2; for (let i = 0; i < 4; i++) { ctx.rotate(Math.PI / 2); ctx.beginPath(); ctx.moveTo(0, -3); ctx.lineTo(16, 0); ctx.lineTo(0, 3); ctx.closePath(); ctx.fill(); ctx.stroke(); } }
      else if (k === 'axe') { ctx.rotate(s.spin); ctx.strokeStyle = '#6b4a2a'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(0, 10); ctx.lineTo(0, -8); ctx.stroke(); ctx.fillStyle = '#cfd6df'; ctx.beginPath(); ctx.arc(0, -6, 9, -0.6, 0.6 + Math.PI); ctx.fill(); }
      else if (k === 'fire') { ctx.fillStyle = '#ff7a1a'; ctx.beginPath(); ctx.arc(0, 0, s.r, 0, 7); ctx.fill(); ctx.fillStyle = '#ffe066'; ctx.beginPath(); ctx.arc(0, 0, s.r * 0.5, 0, 7); ctx.fill(); }
      else if (k === 'quill') { ctx.rotate(Math.atan2(s.vy, s.vx)); ctx.fillStyle = '#f4e3b2'; ctx.fillRect(-10, -2, 20, 4); }
      else if (k === 'prism') { ctx.rotate(s.spin); ctx.fillStyle = '#e0b0ff'; ctx.strokeStyle = '#7afff0'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(0, -11); ctx.lineTo(9, 0); ctx.lineTo(0, 11); ctx.lineTo(-9, 0); ctx.closePath(); ctx.fill(); ctx.stroke(); }
      else if (k === 'shard') { ctx.rotate(s.spin); ctx.fillStyle = '#7afff0'; ctx.fillRect(-6, -6, 12, 12); }
      else if (k === 'leaf') { ctx.rotate(s.spin); ctx.fillStyle = '#6fae4a'; ctx.beginPath(); ctx.ellipse(0, 0, 10, 5, 0, 0, 7); ctx.fill(); }
      else if (k === 'pearl') { ctx.fillStyle = '#ffe27a'; ctx.beginPath(); ctx.arc(0, 0, s.r, 0, 7); ctx.fill(); ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(-2, -2, 2, 0, 7); ctx.fill(); }
      else if (k === 'orb') { ctx.fillStyle = '#bfe3ff'; ctx.beginPath(); ctx.arc(0, 0, s.r, 0, 7); ctx.fill(); }
      else if (k === 'bolt2') { ctx.fillStyle = '#4aa3ff'; ctx.fillRect(-9, -3, 18, 6); }
      else { ctx.fillStyle = '#6a3fa0'; ctx.beginPath(); ctx.arc(0, 0, s.r, 0, 7); ctx.fill(); ctx.fillStyle = '#c77dff'; ctx.beginPath(); ctx.arc(0, 0, s.r * 0.45, 0, 7); ctx.fill(); }
      ctx.restore();
    }
  }
  function P_cx() { return 0; }

  function drawHud(ctx, b) {
    if (!b || !b.m.alive) return;
    const m = b.m, def = b.def;
    const VW = (SD() && SD().VW) || 960;
    const w = Math.min(440, VW - 40), x = VW / 2 - w / 2, y = 88, h = 20;
    const rr = (x, y, w, h, r) => { ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); };
    ctx.save();
    rr(x, y, w, h, h / 2); ctx.fillStyle = 'rgba(0,0,0,0.6)'; ctx.fill(); ctx.lineWidth = 2; ctx.strokeStyle = def.accent || '#fff'; ctx.stroke();
    const frac = Math.max(0, m.hp / m.maxHpBoss);
    if (frac > 0) { ctx.save(); rr(x + 2, y + 2, w - 4, h - 4, (h - 4) / 2); ctx.clip(); ctx.fillStyle = '#e23b4e'; ctx.fillRect(x + 2, y + 2, (w - 4) * frac, h - 4); ctx.restore(); }
    if (S && S.shield > 0) { ctx.strokeStyle = '#4aa3ff'; ctx.lineWidth = 3; rr(x - 3, y - 3, w + 6, h + 6, h / 2 + 3); ctx.stroke(); }
    let label = def.name + '  \u00b7  FLOOR ' + def.floor + '   ' + fmtN(Math.max(0, Math.ceil(m.hp))) + '/' + fmtN(m.maxHpBoss);
    ctx.font = 'bold 11px "Trebuchet MS", Verdana, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(0,0,0,0.7)'; ctx.strokeText(label, VW / 2, y + h / 2 + 0.5); ctx.fillStyle = '#fff'; ctx.fillText(label, VW / 2, y + h / 2 + 0.5);
    // mechanic tag line
    let tag = def.tag || '';
    if (S && def.mech === 'abyss_phases') tag += '  \u00b7  PHASE ' + S.phaseNo + '/3';
    if (S && def.mech === 'twin_shield') tag += S.shield > 0 ? '  \u00b7  SHIELDED' : '  \u00b7  EXPOSED';
    if (S && S.rage) tag += '  \u00b7  ENRAGED';
    ctx.font = 'bold 11px "Trebuchet MS", Verdana, sans-serif';
    const tw = ctx.measureText(tag).width + 16;
    rr(VW / 2 - tw / 2, y + h + 3, tw, 16, 8); ctx.fillStyle = 'rgba(0,0,0,0.55)'; ctx.fill();
    ctx.fillStyle = def.accent || '#ffe27a'; ctx.fillText(tag, VW / 2, y + h + 11);
    ctx.restore();
  }

  // hide burrowed boss body: wrap slime drawing once
  function hookDraw() {
    const SA = window.SlimeAnim;
    if (!SA || SA.__b30 || typeof SA.drawEnemies !== 'function') return;
    const orig = SA.drawEnemies;
    SA.drawEnemies = function (ctx, swarms) { const hid = []; for (const s of swarms) for (const m of s.members) if (m.b30hidden && m.alive) { m.alive = false; hid.push(m); }
      try { return orig.apply(this, arguments); } finally { for (const m of hid) m.alive = true; } };
    SA.__b30 = true;
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', hookDraw); else setTimeout(hookDraw, 0);

  return {
    ROSTER, def, update, drawWorld, drawHud, hookDraw,
    get state() { return S; },
    get stats() { return stats; },
    debug() { if (!S) return null; return { st: S.st, shots: S.shots.length, zones: S.zones.map(z => z.kind), clones: S.clones.length, orbitOn: S.orbitOn, shield: S.shield, hidden: S.hidden, phaseNo: S.phaseNo, rage: !!S.rage, slowT: S.slowT, used: [...S.used], healed: S.healed || 0, shieldHits: S.shieldHits }; },
  };
})();
