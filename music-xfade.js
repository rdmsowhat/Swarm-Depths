/* [S] music-xfade.js — Swarm Depths music crossfade helpers (GAM-22)
 * Plain script, no modules. Exposes window.MusicXfade.
 *
 * API:
 *   MusicXfade.crossfade(ctx, fromGain, toGain, seconds, targetVol) -> Promise
 *       fromGain fades equal-power down to 0, toGain fades equal-power up to targetVol.
 *       If either gain is null, the other one just fades on its own.
 *   MusicXfade.fadeIn(ctx, gain, seconds, targetVol) -> Promise   (equal-power rise)
 *   MusicXfade.fadeOut(ctx, gain, seconds) -> Promise             (equal-power fall to 0)
 *   MusicXfade.fadeElement(audioEl, toVol, seconds) -> Promise    (HTMLAudio fallback)
 *   MusicXfade.cancelElementFade(audioEl)
 *   MusicXfade.defaults = { floorSwitch: 1.5, titleToRun: 1.0, runEnd: 0.8 }  (seconds)
 *
 * Every fade cancels what's already scheduled on the param (cancelAndHoldAtTime when
 * available) and starts from the param's current value, so interrupting a fade never jumps.
 * Promises resolve from a wall-clock setTimeout, so they settle even if the tab is hidden
 * or the AudioContext is suspended.
 */
(function () {
  'use strict';

  var HALF_PI = Math.PI / 2;
  var POINTS_PER_SEC = 120; // curve resolution
  var MIN_POINTS = 16;
  var MAX_POINTS = 1024;

  function clamp01(v) {
    v = +v;
    if (!isFinite(v)) return 0;
    return v < 0 ? 0 : v > 1 ? 1 : v;
  }

  function num(v, dflt) {
    v = +v;
    return isFinite(v) ? v : dflt;
  }

  function pointsFor(seconds) {
    var n = Math.ceil(seconds * POINTS_PER_SEC) + 1;
    return Math.max(MIN_POINTS, Math.min(MAX_POINTS, n));
  }

  // Equal-power "out" shape: 1 -> 0 as cos. Equal-power "in" shape: 0 -> 1 as sin.
  function shapeOut(x) { return Math.cos(x * HALF_PI); }
  function shapeIn(x) { return Math.sin(x * HALF_PI); }

  // Cancel anything scheduled and pin the param at its current value.
  function holdNow(ctx, param) {
    var t = ctx.currentTime;
    var v = param.value;
    if (typeof param.cancelAndHoldAtTime === 'function') {
      try { param.cancelAndHoldAtTime(t); } catch (e) { param.cancelScheduledValues(t); }
    } else {
      param.cancelScheduledValues(t);
    }
    // Re-read after cancel/hold; set it explicitly so the curve starts exactly here.
    v = param.value;
    try { param.setValueAtTime(v, t); } catch (e) { /* ignore */ }
    return v;
  }

  function setNow(ctx, param, v) {
    var t = ctx.currentTime;
    if (typeof param.cancelAndHoldAtTime === 'function') {
      try { param.cancelAndHoldAtTime(t); } catch (e) { param.cancelScheduledValues(t); }
    } else {
      param.cancelScheduledValues(t);
    }
    try { param.cancelScheduledValues(t); } catch (e) { /* ignore */ }
    try { param.setValueAtTime(v, t); } catch (e) { try { param.value = v; } catch (e2) {} }
  }

  // Schedule a curve on param from its current value using shape(x), x in [0,1].
  // mode 'out': value = start * cos  (to 0)
  // mode 'in' : value = start + (target - start) * sin   (from start; = target*sin when start==0)
  // mode 'lin': value = start + (target - start) * x
  function schedule(ctx, param, seconds, target, mode) {
    var start = holdNow(ctx, param);
    var n = pointsFor(seconds);
    var curve = new Float32Array(n);
    var i, x;
    for (i = 0; i < n; i++) {
      x = i / (n - 1);
      if (mode === 'out') curve[i] = start * shapeOut(x);
      else if (mode === 'in') curve[i] = start + (target - start) * shapeIn(x);
      else curve[i] = start + (target - start) * x;
    }
    curve[0] = start; // exact, no jump
    curve[n - 1] = (mode === 'out') ? 0 : target;
    try {
      param.setValueCurveAtTime(curve, ctx.currentTime, seconds);
    } catch (e) {
      // Overlap or unsupported: fall back to a linear ramp.
      try {
        param.setValueAtTime(start, ctx.currentTime);
        param.linearRampToValueAtTime(curve[n - 1], ctx.currentTime + seconds);
      } catch (e2) {
        try { param.value = curve[n - 1]; } catch (e3) {}
      }
    }
  }

  function later(seconds) {
    return new Promise(function (resolve) {
      setTimeout(resolve, Math.max(0, seconds) * 1000);
    });
  }

  function validParam(g) {
    return !!(g && g.gain && typeof g.gain.setValueAtTime === 'function');
  }

  function fadeIn(ctx, gain, seconds, targetVol) {
    seconds = num(seconds, 0);
    targetVol = num(targetVol, 1);
    if (!ctx || !validParam(gain)) return Promise.resolve();
    if (seconds <= 0) { setNow(ctx, gain.gain, targetVol); return Promise.resolve(); }
    schedule(ctx, gain.gain, seconds, targetVol, 'in');
    return later(seconds);
  }

  function fadeOut(ctx, gain, seconds) {
    seconds = num(seconds, 0);
    if (!ctx || !validParam(gain)) return Promise.resolve();
    if (seconds <= 0) { setNow(ctx, gain.gain, 0); return Promise.resolve(); }
    schedule(ctx, gain.gain, seconds, 0, 'out');
    return later(seconds);
  }

  function crossfade(ctx, fromGain, toGain, seconds, targetVol) {
    seconds = num(seconds, 0);
    targetVol = num(targetVol, 1);
    var hasFrom = validParam(fromGain);
    var hasTo = validParam(toGain);
    if (!ctx || (!hasFrom && !hasTo)) return Promise.resolve();
    if (!hasFrom) return fadeIn(ctx, toGain, seconds, targetVol);
    if (!hasTo) return fadeOut(ctx, fromGain, seconds);
    if (seconds <= 0) {
      setNow(ctx, fromGain.gain, 0);
      setNow(ctx, toGain.gain, targetVol);
      return Promise.resolve();
    }
    schedule(ctx, fromGain.gain, seconds, 0, 'out');
    schedule(ctx, toGain.gain, seconds, targetVol, 'in');
    return later(seconds);
  }

  // ---- HTMLAudio fallback -------------------------------------------------
  var elFades = typeof WeakMap === 'function' ? new WeakMap() : null;
  var elFadesFallback = [];

  function getElFade(el) {
    if (elFades) return elFades.get(el);
    for (var i = 0; i < elFadesFallback.length; i++) if (elFadesFallback[i].el === el) return elFadesFallback[i].f;
    return null;
  }
  function setElFade(el, f) {
    if (elFades) { if (f) elFades.set(el, f); else elFades.delete(el); return; }
    for (var i = 0; i < elFadesFallback.length; i++) {
      if (elFadesFallback[i].el === el) { if (f) elFadesFallback[i].f = f; else elFadesFallback.splice(i, 1); return; }
    }
    if (f) elFadesFallback.push({ el: el, f: f });
  }

  function cancelElementFade(el) {
    var f = el && getElFade(el);
    if (!f) return;
    clearTimeout(f.timer);
    setElFade(el, null);
    f.resolve(); // interrupted fade's promise settles so callers don't hang
  }

  // Fades audioEl.volume to toVol. Direction picks the equal-power shape
  // (sin when rising, cos when falling), starting from the current volume.
  function fadeElement(audioEl, toVol, seconds) {
    if (!audioEl) return Promise.resolve();
    toVol = clamp01(num(toVol, 1));
    seconds = num(seconds, 0);
    cancelElementFade(audioEl);
    var start = clamp01(num(audioEl.volume, 1));
    if (seconds <= 0 || start === toVol) {
      try { audioEl.volume = toVol; } catch (e) {}
      return Promise.resolve();
    }
    var rising = toVol > start;
    var t0 = Date.now();
    var durMs = seconds * 1000;
    return new Promise(function (resolve) {
      var state = { timer: null, resolve: resolve };
      setElFade(audioEl, state);
      function step() {
        var x = Math.min(1, (Date.now() - t0) / durMs);
        var v;
        if (x >= 1) v = toVol;
        else if (rising) v = start + (toVol - start) * shapeIn(x);
        else v = toVol + (start - toVol) * shapeOut(x);
        try { audioEl.volume = clamp01(v); } catch (e) {}
        if (x >= 1) { setElFade(audioEl, null); resolve(); return; }
        state.timer = setTimeout(step, 16);
      }
      step();
    });
  }

  window.MusicXfade = {
    crossfade: crossfade,
    fadeIn: fadeIn,
    fadeOut: fadeOut,
    fadeElement: fadeElement,
    cancelElementFade: cancelElementFade,
    defaults: { floorSwitch: 1.5, titleToRun: 1.0, runEnd: 0.8 }
  };
})();
