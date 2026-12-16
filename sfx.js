/* Swarm Depths - [X] sound effects (GAM-19).
 * window.SFX.play('slimeDeath')  squishy squelch when a slime dies (killEnemy)
 * window.SFX.play('slimeSplit')  bubble pop when a slime splits (splitSlime)
 * Web Audio when available (decoded buffers, overlapping voices), HTMLAudio fallback.
 * Audio unlocks on the first user gesture (touch / click / key) for mobile.
 * Each sound: at most 4 voices at once, slight random pitch (+/-6%), moderate volume.
 * Files: assets/sfx/<name>.ogg and .mp3 (mp3 for iOS Safari).
 * SFX.log records every play request ({name, t, played}) for testing. */
(() => {
'use strict';
const SOUNDS = { // [X]
  slimeDeath: { base: 'assets/sfx/slime_death', volume: 0.7 },
  slimeSplit: { base: 'assets/sfx/slime_split', volume: 0.6 },
  bombBoom: { base: 'assets/sfx/bomb_boom', volume: 0.5 },    // [X2] bomb detonation boom (ducked under the squish spam)
  sawWhoosh: { base: 'assets/sfx/saw_whoosh', volume: 0.6 },  // [X2] saw throw whoosh
};
const MAX_VOICES = 4;      // [X] per sound
const PITCH_VAR = 0.06;    // [X] +/-6% playback rate

const AC = window.AudioContext || window.webkitAudioContext;
let ctx = null, shared = false;
// [X] reuse a shared audio context if another module (e.g. music) exposes one
function findShared() {
  for (const k of ['GameAudio', 'AudioHub', 'SharedAudio']) {
    const h = window[k];
    if (h && h.ctx && typeof h.ctx.createBufferSource === 'function') return h.ctx;
  }
  if (window.Music && window.Music.ctx && typeof window.Music.ctx.createBufferSource === 'function') return window.Music.ctx;
  return null;
}
const buffers = {};    // name -> AudioBuffer
const voices = {};     // name -> [ {src, end} ]
const htmlPool = {};   // name -> [HTMLAudioElement]
let unlocked = false;
const canPlay = {};    // ext support
const probe = document.createElement('audio');
const oggOk = !!(probe.canPlayType && probe.canPlayType('audio/ogg; codecs="vorbis"'));
const ext = oggOk ? 'ogg' : 'mp3';

function ensureCtx() { // [X]
  if (ctx) return ctx;
  const s = findShared();
  if (s) { ctx = s; shared = true; return ctx; }
  if (!AC) return null;
  try { ctx = new AC(); } catch (e) { ctx = null; }
  return ctx;
}

function loadBuffers() { // [X]
  if (!ctx || !window.fetch) return;
  for (const name of Object.keys(SOUNDS)) {
    if (buffers[name] !== undefined) continue;
    buffers[name] = null;
    const tryLoad = (e, fallback) => fetch(SOUNDS[name].base + '.' + e)
      .then(r => { if (!r.ok) throw new Error(r.status); return r.arrayBuffer(); })
      .then(ab => new Promise((res, rej) => { const p = ctx.decodeAudioData(ab, res, rej); if (p && p.then) p.then(res, rej); }))
      .then(buf => { buffers[name] = buf; })
      .catch(() => { if (fallback) tryLoad(fallback, null); });
    tryLoad(ext, ext === 'ogg' ? 'mp3' : null);
  }
}

function unlock() { // [X] first-gesture unlock (iOS needs a sound started inside the gesture)
  const c = ensureCtx();
  if (c) {
    if (c.state === 'suspended' && c.resume) c.resume().catch(() => {});
    try {
      const b = c.createBuffer(1, 1, 22050), s = c.createBufferSource();
      s.buffer = b; s.connect(c.destination); s.start(0);
    } catch (e) {}
    loadBuffers();
  }
  if (!unlocked) {
    unlocked = true;
    // prime HTMLAudio fallback elements inside the gesture too
    for (const name of Object.keys(SOUNDS)) {
      const pool = getHtmlPool(name);
      for (const a of pool) { try { a.muted = true; const p = a.play(); if (p && p.then) p.then(() => { a.pause(); a.currentTime = 0; a.muted = false; }).catch(() => { a.muted = false; }); else a.muted = false; } catch (e) { a.muted = false; } }
    }
  }
}
for (const ev of ['pointerdown', 'touchstart', 'touchend', 'mousedown', 'click', 'keydown']) {
  window.addEventListener(ev, unlock, { capture: true, passive: true });
}

function getHtmlPool(name) {
  if (!htmlPool[name]) {
    htmlPool[name] = [];
    for (let i = 0; i < MAX_VOICES; i++) {
      const a = new Audio(SOUNDS[name].base + '.' + ext);
      a.preload = 'auto';
      htmlPool[name].push(a);
    }
  }
  return htmlPool[name];
}

const log = []; // [X] test log

function play(name) { // [X]
  const def = SOUNDS[name];
  if (!def) return false;
  const rate = 1 + (Math.random() * 2 - 1) * PITCH_VAR;
  let played = false, via = 'none';
  const c = ctx;
  const buf = buffers[name];
  if (c && buf && c.state === 'running') {
    const now = c.currentTime;
    const list = (voices[name] = (voices[name] || []).filter(v => v.end > now));
    if (list.length >= MAX_VOICES) { try { const old = list.shift(); old.src.stop(); } catch (e) {} }
    const src = c.createBufferSource(), g = c.createGain();
    src.buffer = buf; src.playbackRate.value = rate; g.gain.value = def.volume;
    src.connect(g); g.connect(c.destination);
    src.start(0);
    list.push({ src, end: now + buf.duration / rate });
    played = true; via = 'webaudio';
  } else {
    // HTMLAudio fallback (or buffer not decoded yet)
    const pool = getHtmlPool(name);
    let a = pool.find(x => x.paused || x.ended);
    if (!a) { a = pool[0]; pool.push(pool.shift()); } // steal the oldest
    try {
      a.pause(); a.currentTime = 0; a.volume = def.volume; a.playbackRate = rate;
      const p = a.play(); if (p && p.catch) p.catch(() => {});
      played = true; via = 'htmlaudio';
    } catch (e) {}
    if (c && c.state !== 'running' && c.resume) c.resume().catch(() => {});
  }
  log.push({ name, t: Math.round(performance.now()), played, via, rate: +rate.toFixed(3) });
  if (log.length > 500) log.shift();
  return played;
}

window.SFX = { // [X]
  play, log,
  get unlocked() { return unlocked; },
  get contextState() { return ctx ? ctx.state : null; },
  get usesSharedContext() { return shared; },
  counts() { const o = {}; for (const e of log) o[e.name] = (o[e.name] || 0) + 1; return o; },
  resetLog() { log.length = 0; },
  sounds: Object.keys(SOUNDS),
};
})();
