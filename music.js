/* Swarm Depths - [S] background music engine.
 * Loaded after sfx.js, music-map.js and music-xfade.js, before game.js.
 *
 * Uses window.MusicMap when present:
 *   { title: '<id>', hub: '<id>', tracks: { <id>: { ogg, m4a, bpm, loopStart, loopEnd } },
 *     floorTrack(floor) -> '<id>' }
 * Without it, falls back to the lo-fi "poor-but-happy" loop everywhere.
 * Uses window.MusicXfade (equal-power crossfades) when present, otherwise hard switches.
 *
 * Behaviour (game.js calls these with [S] hooks):
 *   Music.title()          title screen / menu / death screen: MusicMap.title
 *   Music.runStart(floor)  run begins: crossfade (defaults.titleToRun) to floorTrack(floor);
 *                          if that is the track already playing (title == floor 1-4 track),
 *                          it keeps playing with no restart and no crossfade.
 *   Music.floor(floor)     floor change: crossfade (defaults.floorSwitch) only if the
 *                          track id changes, otherwise keep playing.
 *   Music.playHub()        future village hub: MusicMap.hub (falls back to title).
 * Nothing loads or plays before the first user gesture (autoplay policy, incl. touch).
 * Web Audio (gapless looping via loopStart/loopEnd) with an HTMLAudio fallback.
 * M key or the small on-screen button toggles mute, saved in localStorage.
 * Tracks load lazily: the first needed track loads first, others on demand.
 * Shares one AudioContext with sfx.js through window.GameAudio.ctx. */
(() => {
'use strict';

const STORE_KEY = 'swarmDepths.musicMuted'; // [S]
const VOL = { title: 0.55, run: 0.7, hub: 0.5 }; // [S] title/hub a bit quieter than runs
const FALLBACK_ID = 'poor-but-happy';

const AC = window.AudioContext || window.webkitAudioContext;
let ctx = null, master = null, useWebAudio = !!AC;
if (AC) {
  try {
    ctx = new AC();
    master = ctx.createGain();
    master.connect(ctx.destination);
  } catch (e) { ctx = null; master = null; useWebAudio = false; }
}
// [S] shared context so sfx.js plays through the same one
window.GameAudio = window.GameAudio || {};
if (ctx && !window.GameAudio.ctx) window.GameAudio.ctx = ctx;

const probe = document.createElement('audio');
const oggOk = !!(probe.canPlayType && probe.canPlayType('audio/ogg; codecs="vorbis"'));
const ext = oggOk ? 'ogg' : 'm4a';

let muted = false;
try { muted = localStorage.getItem(STORE_KEY) === '1'; } catch (e) {}
if (master) master.gain.value = muted ? 0 : 1;

let unlocked = false;
let mode = 'title';      // 'title' | 'run' | 'hub'
let wantId = null;       // track id that should be playing
let current = null;      // active voice { id, gain, src, el, vol }
const retiring = [];     // voices fading out
let token = 0;           // cancels stale async switches
const buffers = {};      // id -> Promise<AudioBuffer>
const log = [];          // test log of switches

function note(ev, extra) { log.push(Object.assign({ ev, t: Math.round(performance.now()), mode }, extra || {})); if (log.length > 300) log.shift(); }

// ---------------------------------------------------------------- map access
function map() { return window.MusicMap && window.MusicMap.tracks ? window.MusicMap : null; }
function titleId() { const m = map(); return (m && m.title && m.tracks[m.title]) ? m.title : FALLBACK_ID; }
function hubId() { const m = map(); return (m && m.hub && m.tracks[m.hub]) ? m.hub : titleId(); }
function floorId(floor) {
  const m = map();
  if (m && typeof m.floorTrack === 'function') {
    try { const id = m.floorTrack(floor); if (id && m.tracks[id]) return id; } catch (e) {}
  }
  return m ? titleId() : FALLBACK_ID;
}
function trackInfo(id) {
  const m = map();
  if (m && m.tracks[id]) return m.tracks[id];
  return { ogg: 'assets/music/' + id + '.ogg', m4a: 'assets/music/' + id + '.m4a' };
}
function trackUrl(id, e) { const t = trackInfo(id); return t[e] || ('assets/music/' + id + '.' + e); }
function fadeTime(name, dflt) {
  const x = window.MusicXfade;
  if (!x) return 0; // no crossfade helper: hard switch
  const d = x.defaults || {};
  return typeof d[name] === 'number' ? d[name] : dflt;
}

// ---------------------------------------------------------------- loading (lazy)
function decode(ab) {
  return new Promise((res, rej) => { const p = ctx.decodeAudioData(ab, res, rej); if (p && p.then) p.then(res, rej); });
}
function fetchDecode(url) {
  return fetch(url).then(r => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.arrayBuffer(); }).then(decode);
}
function loadBuffer(id) {
  if (!buffers[id]) {
    const other = ext === 'ogg' ? 'm4a' : 'ogg';
    buffers[id] = fetchDecode(trackUrl(id, ext)).catch(() => fetchDecode(trackUrl(id, other))).catch(err => { delete buffers[id]; throw err; });
  }
  return buffers[id];
}
// Loop bounds in seconds inside the decoded buffer. loopStart/loopEnd may be given
// relative to the file; if they fall outside the buffer (e.g. offsets into the
// original untrimmed song) the whole buffer is looped, which is right for the
// pre-trimmed loop files.
function loopBounds(id, buf) {
  const t = trackInfo(id);
  let ls = typeof t.loopStart === 'number' ? t.loopStart : 0;
  let le = typeof t.loopEnd === 'number' ? t.loopEnd : buf.duration;
  if (!(ls >= 0) || !(le > ls) || le > buf.duration + 0.05 || ls >= buf.duration) { ls = 0; le = buf.duration; }
  return { ls, le: Math.min(le, buf.duration) };
}

// ---------------------------------------------------------------- voices
function startVoiceWA(id, buf, vol, fadeInSec) {
  const src = ctx.createBufferSource();
  const gain = ctx.createGain();
  const b = loopBounds(id, buf);
  src.buffer = buf;
  src.loop = true;
  src.loopStart = b.ls;
  src.loopEnd = b.le;
  src.connect(gain);
  gain.connect(master);
  const v = { id, src, gain, vol, wa: true };
  if (fadeInSec > 0 && window.MusicXfade) {
    gain.gain.value = 0;
    src.start(0, b.ls);
    window.MusicXfade.fadeIn(ctx, gain, fadeInSec, vol);
  } else {
    gain.gain.value = vol;
    src.start(0, b.ls);
  }
  return v;
}
function makeEl(id) {
  const a = new Audio(trackUrl(id, ext));
  a.preload = 'auto';
  a.loop = true;
  const t = trackInfo(id);
  // manual loop points for the fallback, only when they sit inside the file
  // [S] Whole-file loops (loopStart 0, loopEnd at the file end) use the element's own
  // gapless loop. Chrome misreports Ogg durations and this server / some hosts can't seek,
  // so the manual timeupdate loop below is only for loops that start after 0.
  const wholeFile = !(typeof t.loopStart === 'number' && t.loopStart > 0.001);
  if (!wholeFile && (typeof t.loopStart === 'number' || typeof t.loopEnd === 'number')) {
    a.loop = false;
    a.addEventListener('timeupdate', () => {
      const d = a.duration;
      const ls = typeof t.loopStart === 'number' ? t.loopStart : 0;
      const le = typeof t.loopEnd === 'number' ? t.loopEnd : d;
      if (!(d > 0) || le > d + 0.05 || !(le > ls)) { if (!a.loop) a.loop = true; return; }
      if (a.currentTime >= le - 0.03) { try { a.currentTime = ls; } catch (e) {} }
    });
    a.addEventListener('ended', () => { try { a.currentTime = 0; a.play().catch(() => {}); } catch (e) {} });
  }
  return a;
}
function startVoiceEl(id, vol, fadeInSec) {
  const a = makeEl(id);
  a.muted = muted;
  const v = { id, el: a, vol, wa: false };
  a.volume = fadeInSec > 0 ? 0 : vol;
  const p = a.play(); if (p && p.catch) p.catch(() => {});
  if (fadeInSec > 0) {
    if (window.MusicXfade && window.MusicXfade.fadeElement) window.MusicXfade.fadeElement(a, vol, fadeInSec);
    else a.volume = vol;
  }
  return v;
}
function stopVoice(v) {
  if (!v) return;
  if (v.wa) { try { v.src.stop(); } catch (e) {} try { v.src.disconnect(); v.gain.disconnect(); } catch (e) {} }
  else if (v.el) { try { if (window.MusicXfade && window.MusicXfade.cancelElementFade) window.MusicXfade.cancelElementFade(v.el); v.el.pause(); v.el.src = ''; } catch (e) {} }
  const i = retiring.indexOf(v); if (i >= 0) retiring.splice(i, 1);
}
function setVoiceVol(v, vol, sec) {
  if (!v) return;
  v.vol = vol;
  if (v.wa) {
    if (sec > 0 && window.MusicXfade) window.MusicXfade.fadeIn(ctx, v.gain, sec, vol);
    else { try { v.gain.gain.cancelScheduledValues(ctx.currentTime); } catch (e) {} v.gain.gain.value = vol; }
  } else if (v.el) {
    if (sec > 0 && window.MusicXfade && window.MusicXfade.fadeElement) window.MusicXfade.fadeElement(v.el, vol, sec);
    else v.el.volume = vol;
  }
}
function fadeOutVoice(v, sec) {
  if (!v) return;
  retiring.push(v);
  let p;
  if (sec <= 0) p = Promise.resolve();
  else if (v.wa && window.MusicXfade) p = window.MusicXfade.fadeOut(ctx, v.gain, sec);
  else if (!v.wa && window.MusicXfade && window.MusicXfade.fadeElement) p = window.MusicXfade.fadeElement(v.el, 0, sec);
  else p = Promise.resolve();
  p.then(() => stopVoice(v));
}

// ---------------------------------------------------------------- switching
function applyWant(id, vol, fadeSec, fadeKind) {
  const changed = wantId !== id;
  wantId = id;
  if (!unlocked) return; // starts on the first gesture
  if (current && current.id === id) {
    // same track: keep playing, no restart. If it was fading out (retiring), revive it.
    const r = retiring.indexOf(current); if (r >= 0) retiring.splice(r, 1);
    if (Math.abs(current.vol - vol) > 0.001 || r >= 0) setVoiceVol(current, vol, fadeSec);
    if (changed || r >= 0) note('keep', { id, fadeKind });
    return;
  }
  const my = ++token;
  const begin = (starter) => {
    if (my !== token) return;
    // stop anything still fading from earlier switches quickly
    const old = current;
    for (const v of retiring.slice()) if (v !== old) stopVoice(v);
    const fade = old ? fadeSec : Math.min(fadeSec, 0.6);
    current = starter(fade);
    if (old) fadeOutVoice(old, fade);
    note(old ? 'switch' : 'start', { from: old ? old.id : null, id, fade: +fade.toFixed(2), fadeKind });
  };
  if (useWebAudio && ctx) {
    loadBuffer(id).then(buf => begin(fade => startVoiceWA(id, buf, vol, fade)))
      .catch(() => { if (my === token) { useWebAudio = false; begin(fade => startVoiceEl(id, vol, fade)); } });
  } else {
    begin(fade => startVoiceEl(id, vol, fade));
  }
}

function volForMode() { return VOL[mode] != null ? VOL[mode] : VOL.run; }

// ---------------------------------------------------------------- public hooks
function title() {
  const from = mode;
  mode = 'title';
  applyWant(titleId(), VOL.title, from === 'title' ? 0.6 : fadeTime('runEnd', 0.8), 'runEnd');
}
function runStart(floor) {
  mode = 'run';
  applyWant(floorId(floor), VOL.run, fadeTime('titleToRun', 1.0), 'titleToRun');
}
function floor(n) {
  if (mode !== 'run') { runStart(n); return; }
  applyWant(floorId(n), VOL.run, fadeTime('floorSwitch', 1.5), 'floorSwitch');
}
function playHub() {
  mode = 'hub';
  applyWant(hubId(), VOL.hub, fadeTime('runEnd', 0.8), 'hub');
}

// ---------------------------------------------------------------- unlock
function unlock() {
  if (ctx && ctx.state !== 'running' && ctx.resume) ctx.resume().catch(() => {});
  if (unlocked) return;
  unlocked = true;
  if (ctx) {
    try { const b = ctx.createBuffer(1, 1, 22050), s = ctx.createBufferSource(); s.buffer = b; s.connect(ctx.destination); s.start(0); } catch (e) {}
  }
  note('unlock');
  // pick up whatever the game is showing right now
  const sd = window.SwarmDepths;
  if (sd && sd.state === 'play') { mode = 'run'; wantId = null; applyWant(floorId(sd.floor), VOL.run, 0.6, 'unlock'); }
  else if (mode === 'hub') { wantId = null; applyWant(hubId(), VOL.hub, 0.6, 'unlock'); }
  else { mode = 'title'; wantId = null; applyWant(titleId(), VOL.title, 0.6, 'unlock'); }
}
for (const ev of ['pointerdown', 'touchend', 'mousedown', 'keydown', 'click']) {
  window.addEventListener(ev, unlock, { capture: true, passive: true });
}
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && unlocked && ctx && ctx.state !== 'running' && ctx.resume) ctx.resume().catch(() => {});
});

// ---------------------------------------------------------------- mute
let btn = null;
function renderBtn() {
  if (!btn) return;
  btn.textContent = muted ? '\u266A\u0338' : '\u266A';
  btn.setAttribute('aria-label', muted ? 'Unmute music' : 'Mute music');
  btn.setAttribute('aria-pressed', muted ? 'true' : 'false');
  btn.style.opacity = muted ? '0.55' : '0.85';
}
function setMuted(m) {
  muted = !!m;
  try { localStorage.setItem(STORE_KEY, muted ? '1' : '0'); } catch (e) {}
  if (master) {
    const t = ctx.currentTime;
    try { master.gain.cancelScheduledValues(t); master.gain.setTargetAtTime(muted ? 0 : 1, t, 0.03); }
    catch (e) { master.gain.value = muted ? 0 : 1; }
  }
  if (current && current.el) current.el.muted = muted;
  for (const v of retiring) if (v.el) v.el.muted = muted;
  renderBtn();
  note('mute', { muted });
}
function toggleMute() { setMuted(!muted); }
window.addEventListener('keydown', e => {
  if (e.repeat) return;
  const k = e.key && e.key.length === 1 ? e.key.toLowerCase() : e.key;
  if (k === 'm' && !e.ctrlKey && !e.metaKey && !e.altKey) toggleMute();
});
function makeButton() {
  if (btn || !document.body) return;
  btn = document.createElement('button');
  btn.id = 'music-toggle'; // [S]
  btn.type = 'button';
  const s = btn.style;
  s.position = 'fixed'; s.top = 'max(8px, env(safe-area-inset-top))'; s.right = 'max(8px, env(safe-area-inset-right))';
  s.width = '40px'; s.height = '40px'; s.borderRadius = '20px'; s.border = '1px solid rgba(255,255,255,0.35)';
  s.background = 'rgba(13,11,20,0.55)'; s.color = '#fff'; s.fontSize = '20px'; s.lineHeight = '38px';
  s.padding = '0'; s.zIndex = '10'; s.cursor = 'pointer'; s.touchAction = 'manipulation';
  s.webkitTapHighlightColor = 'transparent'; s.userSelect = 'none';
  const swallow = e => { e.stopPropagation(); };
  btn.addEventListener('pointerdown', swallow);
  btn.addEventListener('mousedown', swallow);
  btn.addEventListener('touchstart', swallow, { passive: true });
  btn.addEventListener('click', e => { e.stopPropagation(); e.preventDefault(); unlock(); toggleMute(); });
  document.body.appendChild(btn);
  renderBtn();
}
if (document.body) makeButton(); else document.addEventListener('DOMContentLoaded', makeButton);

window.Music = { // [S]
  title, runStart, floor, playHub,
  onMenu: title, onRunEnd: title,
  toggleMute, setMuted,
  get muted() { return muted; },
  get unlocked() { return unlocked; },
  get ctx() { return ctx; },
  get mode() { return mode; },
  get currentTrack() { return current ? current.id : null; },
  get wantedTrack() { return wantId; },
  get backend() { return useWebAudio && ctx ? 'webaudio' : 'htmlaudio'; },
  get contextState() { return ctx ? ctx.state : null; },
  state() {
    return { mode, current: current ? current.id : null, wanted: wantId, muted, unlocked,
      ctx: ctx ? ctx.state : null, backend: useWebAudio && ctx ? 'webaudio' : 'htmlaudio',
      retiring: retiring.map(v => v.id), loaded: Object.keys(buffers),
      position: current && current.wa ? null : (current && current.el ? current.el.currentTime : null) };
  },
  log,
};
})();
