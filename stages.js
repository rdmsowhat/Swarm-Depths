/* Swarm Depths - [M] data-driven stage / floor progression.
 * Loaded before game.js. window.STAGES describes every floor:
 *   count        number of stages in a run (clearing the last one wins the run)
 *   bossFloors   floors with a boss (none in the game today)
 *   floors[i]    settings for floor i+1: level length, pit/platform/spike density,
 *                enemy groups and group size, enemy pool with weights, difficulty scaling
 * Floors beyond the last entry reuse the last entry. Editing the count, the ramp or
 * the pools here needs no game.js change.
 *
 * Floors 1-6 reproduce the previous built-in formulas exactly:
 *   length 90 + min(floor,6)*8, gaps [2,2,3] before floor 3 else [2,3,3],
 *   groups 2 + min(floor,3), group size rand(4,6) + min(floor-1,3).
 * Floors 7-12 ramp further (more groups, bigger groups, slightly tougher slimes).
 * Pits stay fair: gap width never exceeds 3 tiles and gap chance stays 0.55. */
(() => {
'use strict';

const base = { // shared defaults for every floor
  gapChance: 0.55,
  platformChance: 0.6,
  spikeChance: 0.35,
  spikeMinFloor: 2,
};

function floorDef(floor, o) {
  return Object.assign({ floor }, base, o);
}

const STAGES = {
  count: 12,
  bossFloors: [],
  floors: [
    // floor, length (tiles), pits, enemy groups, group size, pool, difficulty
    floorDef(1,  { length: 98,  gapSizes: [2, 2, 3], enemyGroups: 3, groupSizeMin: 4, groupSizeMax: 6, pool: [{ id: 'slime', weight: 1 }], difficulty: { hpBonus: 0, damageMult: 1, speedMult: 1 } }),
    floorDef(2,  { length: 106, gapSizes: [2, 2, 3], enemyGroups: 4, groupSizeMin: 5, groupSizeMax: 7, pool: [{ id: 'slime', weight: 1 }], difficulty: { hpBonus: 0, damageMult: 1, speedMult: 1 } }),
    floorDef(3,  { length: 114, gapSizes: [2, 3, 3], enemyGroups: 5, groupSizeMin: 6, groupSizeMax: 8, pool: [{ id: 'slime', weight: 1 }], difficulty: { hpBonus: 0, damageMult: 1, speedMult: 1 } }),
    floorDef(4,  { length: 122, gapSizes: [2, 3, 3], enemyGroups: 5, groupSizeMin: 7, groupSizeMax: 9, pool: [{ id: 'slime', weight: 1 }], difficulty: { hpBonus: 0, damageMult: 1, speedMult: 1 } }),
    floorDef(5,  { length: 130, gapSizes: [2, 3, 3], enemyGroups: 5, groupSizeMin: 7, groupSizeMax: 9, pool: [{ id: 'slime', weight: 1 }], difficulty: { hpBonus: 0, damageMult: 1, speedMult: 1 } }),
    floorDef(6,  { length: 138, gapSizes: [2, 3, 3], enemyGroups: 5, groupSizeMin: 7, groupSizeMax: 9, pool: [{ id: 'slime', weight: 1 }], difficulty: { hpBonus: 0, damageMult: 1, speedMult: 1 } }),
    // ---- beyond the old 6-floor cap: ramp a bit ----
    floorDef(7,  { length: 142, gapSizes: [2, 3, 3], enemyGroups: 6, groupSizeMin: 7, groupSizeMax: 9,  pool: [{ id: 'slime', weight: 1 }], difficulty: { hpBonus: 0, damageMult: 1, speedMult: 1.05 } }),
    floorDef(8,  { length: 146, gapSizes: [2, 3, 3], enemyGroups: 6, groupSizeMin: 8, groupSizeMax: 10, pool: [{ id: 'slime', weight: 1 }], difficulty: { hpBonus: 0, damageMult: 1, speedMult: 1.05 } }),
    floorDef(9,  { length: 150, gapSizes: [2, 3, 3], enemyGroups: 6, groupSizeMin: 8, groupSizeMax: 10, pool: [{ id: 'slime', weight: 1 }], difficulty: { hpBonus: 1, damageMult: 1, speedMult: 1.1 } }),
    floorDef(10, { length: 154, gapSizes: [2, 3, 3], enemyGroups: 7, groupSizeMin: 8, groupSizeMax: 10, pool: [{ id: 'slime', weight: 1 }], difficulty: { hpBonus: 1, damageMult: 1, speedMult: 1.1 } }),
    floorDef(11, { length: 158, gapSizes: [2, 3, 3], enemyGroups: 7, groupSizeMin: 9, groupSizeMax: 11, pool: [{ id: 'slime', weight: 1 }], difficulty: { hpBonus: 1, damageMult: 1, speedMult: 1.15 } }),
    floorDef(12, { length: 162, gapSizes: [2, 3, 3], enemyGroups: 7, groupSizeMin: 9, groupSizeMax: 11, pool: [{ id: 'slime', weight: 1 }], difficulty: { hpBonus: 1, damageMult: 1, speedMult: 1.15 } }),
  ],
};
// [PROG] floors 13-150 generated procedurally
for (let f = 13; f <= 150; f++) {
  const t = (f - 12) / (150 - 12);
  STAGES.floors.push(floorDef(f, {
    length: Math.round(162 + 60 * t),
    gapSizes: [2, 3, 3],
    enemyGroups: Math.min(9, 7 + Math.floor(t * 2 + 0.001)),
    groupSizeMin: Math.min(11, 9 + Math.floor(t * 2 + 0.001)),
    groupSizeMax: Math.min(13, 11 + Math.floor(t * 2 + 0.001)),
    pool: [{ id: 'slime', weight: 1 }],
    difficulty: { hpBonus: 1 + Math.floor(t * 5 + 0.0001), damageMult: 1, speedMult: 1.15 },
  }));
}
STAGES.count = 150; // [PROG] 150-floor run (was 12)

// Settings for a floor number (1-based). Past the table, the last entry is reused.
STAGES.get = function (floor) {
  const list = this.floors;
  const i = Math.max(0, Math.min(list.length - 1, (floor | 0) - 1));
  return list[i];
};
STAGES.isBossFloor = function (floor) { return (this.bossFloors || []).includes(floor); };

window.STAGES = STAGES;
})();
