/* Swarm Depths - [S] floor-to-track music map.
 * Plain script (no modules), loaded before music-xfade.js / music.js.
 * Defines window.MusicMap:
 *   title            track id for the start menu / title screen (and floor 0)
 *   hub              track id for the future village hub (not built yet)
 *   tracks[id]       { name, ogg, m4a, bpm, loopStart, loopEnd }  (seconds, inside the file)
 *   floors[i]        track id for floor i+1 (150 entries)
 *   floorTrack(n)    id for floor n; clamps to 1..150; floor 0 / title screen -> title
 *
 * To swap music, edit only the TRACKS table and the FLOORS list below.
 * Every file in assets/music is a pre-trimmed seamless loop, so each track loops
 * over the whole file: loopStart 0, loopEnd = file duration.
 */
(() => {
'use strict';

// ---- edit here: track table -------------------------------------------------
const TRACKS = {
  // Battle tracks (CC0)
  'slay-the-evil':         { name: '8-bit - Slay The Evil',             bpm: 140, loopStart: 0, loopEnd: 82.285714 },
  'fast-fight':            { name: 'Fast fight / battle music (looped)', bpm: 155, loopStart: 0, loopEnd: 24.764989 },
  'boss-fight-2':          { name: 'Boss Fight 2',                       bpm: 130, loopStart: 0, loopEnd: 88.615397 },
  // Title theme (CC0): Juhani Junkala - JRPG Theme [Loop Ready], loop-edited [TITLE]
  'jrpg-theme':             { name: 'JRPG Theme [Loop Ready]',              bpm: 82,  loopStart: 0, loopEnd: 89.302290 },
  // HoliznaCC0 "Happy Lo-Fi" loop (hub only)
  'poor-but-happy':        { name: 'Poor, But Happy',                    bpm: 90,  loopStart: 0, loopEnd: 53.333356 },
};

// ---- edit here: which track plays where -------------------------------------
const TITLE = 'jrpg-theme';       // [TITLE] start menu / title screen: Juhani Junkala "JRPG Theme" (CC0), warm adventurous welcome theme
const HUB = 'poor-but-happy';     // [HUB] village hub only: Holizna "Poor, But Happy" (Music.playHub)
const FLOORS = [];                // [PROG] floors 1..150
for (let f = 1; f <= 150; f++) FLOORS.push(f <= 50 ? 'slay-the-evil' : f <= 100 ? 'fast-fight' : 'boss-fight-2'); // [PROG] 1-50 / 51-100 / 101-150

// ---- wiring (no need to edit) ------------------------------------------------
const tracks = {};
for (const id of Object.keys(TRACKS)) {
  tracks[id] = Object.assign({ ogg: 'assets/music/' + id + '.ogg', m4a: 'assets/music/' + id + '.m4a' }, TRACKS[id]);
}

function floorTrack(floor) {
  const n = Math.floor(Number(floor));
  if (!isFinite(n) || n <= 0) return TITLE;
  if (n % 5 === 0 && n <= FLOORS.length) return 'boss-fight-2'; // [PROG] boss floor every 5 floors
  const i = Math.min(FLOORS.length, n) - 1;
  const id = FLOORS[i];
  return tracks[id] ? id : TITLE;
}

window.MusicMap = { title: TITLE, hub: HUB, tracks, floors: FLOORS.slice(), floorTrack };
})();
