// Swarm Depths - [FIT] auto fit-to-viewport + [MIN] desktop minimize window.
// Loaded after game.js. fit.js is the single owner of canvas sizing: it fits the
// canvas to the *visual* viewport (mobile browser chrome aware), positions #wrap on
// the visual viewport, widens the virtual resolution (VW 960..1400) on wide
// landscape screens so the game fills edge-to-edge without stretching, keeps the
// HUD / touch controls clear of safe-area insets, and adds the desktop-only
// minimize control. It never touches gameplay state.
(function () {
  'use strict';
  const canvas = document.getElementById('game');
  const wrap = document.getElementById('wrap');
  if (!canvas || !wrap) return;
  const BASE_VW = 960, VH = 540; // matches game.js virtual resolution (portrait / 16:9)
  const MAX_VW = 1400;

  // ---------------------------------------------------------------- [FIT] visual viewport rect
  function viewRect() {
    const vv = window.visualViewport;
    let w = window.innerWidth, h = window.innerHeight, left = 0, top = 0;
    const dw = document.documentElement.clientWidth, dh = document.documentElement.clientHeight;
    if (dw > 0) w = Math.min(w, dw);
    if (dh > 0) h = Math.min(h, dh);
    // Use the visual viewport when it is smaller (mobile browser chrome / on-screen UI),
    // but ignore pinch-zoom scaling so the game doesn't jump while zoomed.
    if (vv && vv.width > 0 && vv.height > 0 && (!vv.scale || Math.abs(vv.scale - 1) < 0.01)) {
      if (vv.width < w) { w = vv.width; }
      if (vv.height < h) { h = vv.height; }
      left = vv.offsetLeft || 0; top = vv.offsetTop || 0;
    }
    return { w, h, left, top };
  }
  function viewSize() { const r = viewRect(); return { w: r.w, h: r.h }; }
  function dprNow() { return Math.max(1, Math.min(window.devicePixelRatio || 1, 3)); } // [FIT] up to 3x for crisp phones

  // ---------------------------------------------------------------- [FIT] adaptive virtual width
  // Wide landscape (phones ~19.5:9): widen VW so VW/VH equals the screen aspect -> no side bars, no stretch.
  // Portrait, 16:9 and narrower screens keep VW = 960 (letterboxed as before).
  function wantedVW(vw, vh) {
    if (!(vw > 0 && vh > 0)) return BASE_VW;
    if (vw <= vh) return BASE_VW;
    const aspect = vw / vh;
    if (aspect <= BASE_VW / VH + 0.002) return BASE_VW;
    return Math.max(BASE_VW, Math.min(MAX_VW, VH * aspect));
  }
  let curVW = BASE_VW;
  function syncVirtualWidth(vw, vh) {
    const want = wantedVW(vw, vh);
    curVW = want;
    if (window.SwarmDepths && typeof SwarmDepths.setVirtualWidth === 'function') SwarmDepths.setVirtualWidth(want);
  }
  function fitScale(vw, vh) { return Math.min(vw / curVW, vh / VH); }

  function setCanvasSize(cssW, cssH) {
    const dpr = dprNow();
    canvas.style.width = cssW + 'px';
    canvas.style.height = cssH + 'px';
    const bw = Math.max(1, Math.round(cssW * dpr)), bh = Math.max(1, Math.round(cssH * dpr));
    if (canvas.width !== bw) canvas.width = bw;
    if (canvas.height !== bh) canvas.height = bh;
  }

  // ---------------------------------------------------------------- [FIT] safe-area insets
  let probe = null;
  function safeCss() {
    if (!probe) {
      probe = document.createElement('div');
      probe.id = 'sd-safe-probe';
      probe.style.cssText = 'position:fixed;left:0;top:0;width:0;height:0;visibility:hidden;pointer-events:none;' +
        'padding-top:env(safe-area-inset-top,0px);padding-right:env(safe-area-inset-right,0px);' +
        'padding-bottom:env(safe-area-inset-bottom,0px);padding-left:env(safe-area-inset-left,0px);';
      document.body.appendChild(probe);
    }
    const cs = getComputedStyle(probe);
    const n = v => { const x = parseFloat(v); return x > 0 ? x : 0; };
    return { t: n(cs.paddingTop), r: n(cs.paddingRight), b: n(cs.paddingBottom), l: n(cs.paddingLeft) };
  }
  // Convert CSS insets to virtual px, counting only the part that overlaps the canvas
  // (in portrait the canvas is letterboxed vertically, so the notch usually sits in the bar above it).
  function updateSafe(cssW, cssH, scale) {
    const s = safeCss();
    const r = canvas.getBoundingClientRect();
    const layW = Math.max(window.innerWidth, r.right), layH = Math.max(window.innerHeight, r.bottom);
    const v = {
      l: Math.max(0, s.l - r.left) / scale,
      r: Math.max(0, s.r - (layW - r.right)) / scale,
      t: Math.max(0, s.t - r.top) / scale,
      b: Math.max(0, s.b - (layH - r.bottom)) / scale,
    };
    // clamp to sane values
    for (const k of ['l', 'r', 't', 'b']) v[k] = Math.min(v[k], 120);
    const prev = window.SwarmSafe;
    window.SwarmSafe = v;
    if (window.SwarmDepths && typeof SwarmDepths.setVirtualWidth === 'function' &&
        (!prev || prev.l !== v.l || prev.r !== v.r || prev.t !== v.t || prev.b !== v.b)) {
      // re-layout touch buttons with the new insets (VW unchanged -> only layout runs)
      SwarmDepths.setVirtualWidth(curVW, true);
    }
  }

  // ---------------------------------------------------------------- [MIN] state
  let minimized = false;
  let win = null, bar = null, minBtn = null, restoreBtn = null;
  let pos = null; // { x, y } top-left of the floating window in viewport px
  const BAR_H = 26, FRAME = 3;

  function isDesktop() {
    const q = new URLSearchParams(location.search);
    if (q.get('touch') === '1') return false;
    const mm = s => window.matchMedia && window.matchMedia(s).matches;
    if (mm('(pointer: coarse)')) return false;
    // touch-only device (a coarse pointer and no mouse/trackpad); headless Chrome reports no pointer at all, so don't key on (hover: none)
    if (mm('(any-pointer: coarse)') && !mm('(any-pointer: fine)')) return false;
    if ((navigator.maxTouchPoints || 0) > 0 && /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent)) return false;
    return true;
  }

  function placeWrap(rc) {
    // Pin #wrap to the visual viewport so browser chrome can never clip or offset it.
    wrap.style.left = rc.left + 'px';
    wrap.style.top = rc.top + 'px';
    wrap.style.right = 'auto';
    wrap.style.bottom = 'auto';
    wrap.style.width = rc.w + 'px';
    wrap.style.height = rc.h + 'px';
  }

  function apply() {
    const rc = viewRect();
    const vw = rc.w, vh = rc.h;
    placeWrap(rc);
    if (minimized && win) {
      syncVirtualWidth(vw, vh);
      const s = fitScale(vw, vh) * 0.4; // [MIN] ~40% of the fitted size, aspect kept
      let cw = curVW * s, ch = VH * s;
      // never let the window exceed the viewport
      const maxW = vw - 2 * FRAME, maxH = vh - 2 * FRAME - BAR_H;
      const k = Math.min(1, maxW / cw, maxH / ch);
      cw *= k; ch *= k;
      setCanvasSize(cw, ch);
      win.style.width = (cw + 2 * FRAME) + 'px';
      clampPos(vw, vh);
      win.style.left = pos.x + 'px';
      win.style.top = pos.y + 'px';
    } else {
      syncVirtualWidth(vw, vh);
      const s = fitScale(vw, vh);
      const cssW = curVW * s, cssH = VH * s;
      setCanvasSize(cssW, cssH); // [FIT] fills the limiting dimension, aspect kept, #wrap centers it
      updateSafe(cssW, cssH, s);
    }
    if (window.scrollX || window.scrollY) window.scrollTo(0, 0);
  }
  function clampPos(vw, vh) {
    const ww = win.offsetWidth, wh = win.offsetHeight;
    if (!pos) pos = { x: Math.round((vw - ww) / 2), y: Math.round((vh - wh) / 2) };
    pos.x = Math.max(0, Math.min(pos.x, vw - ww));
    pos.y = Math.max(0, Math.min(pos.y, vh - wh));
  }

  let rafPending = false;
  function schedule() {
    if (rafPending) return;
    rafPending = true;
    requestAnimationFrame(() => { rafPending = false; apply(); });
  }
  // Mobile browsers report stale sizes right after rotation; re-check a few times.
  let settleTimers = [];
  function settle() {
    schedule();
    for (const t of settleTimers) clearTimeout(t);
    settleTimers = [100, 300, 600, 1000].map(ms => setTimeout(apply, ms));
  }

  // ---------------------------------------------------------------- [MIN] DOM
  function injectCss() {
    const st = document.createElement('style');
    st.id = 'sd-fit-css';
    st.textContent = [
      '#sd-min-btn,#sd-restore-btn{font-family:"Trebuchet MS",Verdana,sans-serif;font-weight:bold;cursor:pointer;touch-action:manipulation;user-select:none;-webkit-user-select:none;outline:none;}',
      '#sd-min-btn{position:fixed;top:max(10px,env(safe-area-inset-top));right:56px;width:36px;height:36px;border-radius:12px;border:2px solid #5a3d12;background:linear-gradient(#ffd95a,#f2b233);color:#4a2f08;font-size:22px;line-height:28px;padding:0 0 6px 0;box-shadow:0 3px 0 #b87d14,0 4px 8px rgba(0,0,0,.35);z-index:11;opacity:.9;}',
      '#sd-min-btn:hover{opacity:1;filter:brightness(1.06);}',
      '#sd-min-btn:active{transform:translateY(2px);box-shadow:0 1px 0 #b87d14;}',
      '#sd-minwin{position:fixed;z-index:20;box-sizing:border-box;border:3px solid #f2b233;border-radius:10px;background:#1b1530;box-shadow:0 8px 28px rgba(0,0,0,.6);overflow:hidden;display:none;}',
      '#sd-minwin.on{display:block;}',
      '#sd-minbar{height:26px;box-sizing:border-box;display:flex;align-items:center;justify-content:space-between;padding:0 4px 0 10px;background:linear-gradient(#ffd95a,#f2b233);color:#4a2f08;font:bold 13px "Trebuchet MS",Verdana,sans-serif;cursor:move;user-select:none;-webkit-user-select:none;touch-action:none;}',
      '#sd-restore-btn{height:20px;padding:0 10px;border-radius:7px;border:2px solid #2d7342;background:linear-gradient(#62c47c,#3f9d5a);color:#fff;font-size:12px;line-height:16px;box-shadow:0 2px 0 #2d7342;}',
      '#sd-restore-btn:active{transform:translateY(1px);box-shadow:0 1px 0 #2d7342;}',
      '#sd-minwin canvas{display:block;}'
    ].join('\n');
    document.head.appendChild(st);
  }
  function mkBtn(id, label, title) {
    const b = document.createElement('button');
    b.id = id; b.type = 'button'; b.tabIndex = -1; // [MIN] never take keyboard focus, so keys keep reaching the game
    b.textContent = label; b.title = title; b.setAttribute('aria-label', title);
    const swallow = e => { e.stopPropagation(); };
    b.addEventListener('pointerdown', e => { swallow(e); e.preventDefault(); });
    b.addEventListener('mousedown', e => { swallow(e); e.preventDefault(); });
    return b;
  }
  function buildMinUi() {
    injectCss();
    minBtn = mkBtn('sd-min-btn', '\u2013', 'Minimize game window');
    minBtn.addEventListener('click', e => { e.stopPropagation(); e.preventDefault(); minimize(); });
    document.body.appendChild(minBtn);

    win = document.createElement('div'); win.id = 'sd-minwin';
    bar = document.createElement('div'); bar.id = 'sd-minbar';
    const title = document.createElement('span'); title.textContent = 'Swarm Depths \u2630';
    restoreBtn = mkBtn('sd-restore-btn', 'Restore', 'Restore full-screen fit');
    restoreBtn.addEventListener('click', e => { e.stopPropagation(); e.preventDefault(); restore(); });
    bar.appendChild(title); bar.appendChild(restoreBtn);
    win.appendChild(bar);
    document.body.appendChild(win);

    // drag by the title bar, kept on-screen
    let drag = null;
    bar.addEventListener('pointerdown', e => {
      if (e.target === restoreBtn || restoreBtn.contains(e.target)) return;
      e.preventDefault(); e.stopPropagation();
      drag = { id: e.pointerId, dx: e.clientX - pos.x, dy: e.clientY - pos.y };
      try { bar.setPointerCapture(e.pointerId); } catch (err) {}
    });
    bar.addEventListener('pointermove', e => {
      if (!drag || e.pointerId !== drag.id) return;
      e.preventDefault();
      pos.x = e.clientX - drag.dx; pos.y = e.clientY - drag.dy;
      const { w, h } = viewSize();
      clampPos(w, h);
      win.style.left = pos.x + 'px'; win.style.top = pos.y + 'px';
    });
    const end = e => { if (drag && e.pointerId === drag.id) { drag = null; try { bar.releasePointerCapture(e.pointerId); } catch (err) {} } };
    bar.addEventListener('pointerup', end);
    bar.addEventListener('pointercancel', end);
  }
  function minimize() {
    if (minimized || !win) return;
    minimized = true;
    pos = null; // re-center on each minimize
    win.appendChild(canvas);
    win.classList.add('on');
    minBtn.style.display = 'none';
    apply();
  }
  function restore() {
    if (!minimized) return;
    minimized = false;
    wrap.appendChild(canvas);
    win.classList.remove('on');
    minBtn.style.display = '';
    apply();
  }

  // Expose the hook before the first apply so game.js resize() defers to us.
  window.SwarmFit = {
    apply, minimize, restore,
    get minimized() { return minimized; },
    get desktopUi() { return !!minBtn; },
    get vw() { return curVW; },
  };

  if (isDesktop()) buildMinUi(); // [MIN] hidden entirely on mobile/touch

  // ---------------------------------------------------------------- [FIT] listeners
  window.addEventListener('resize', settle);
  window.addEventListener('orientationchange', settle);
  window.addEventListener('pageshow', settle);
  window.addEventListener('load', schedule);
  if (window.screen && screen.orientation && screen.orientation.addEventListener) {
    screen.orientation.addEventListener('change', settle);
  }
  if (window.visualViewport) {
    window.visualViewport.addEventListener('resize', settle);
    window.visualViewport.addEventListener('scroll', schedule);
  }
  if (window.ResizeObserver) {
    try { new ResizeObserver(schedule).observe(document.documentElement); } catch (e) {}
  }
  // DPR can change when a window moves between monitors / browser zoom
  if (window.matchMedia) {
    try {
      const mq = window.matchMedia('(resolution: ' + (window.devicePixelRatio || 1) + 'dppx)');
      const onDpr = () => { apply(); };
      if (mq.addEventListener) mq.addEventListener('change', onDpr);
    } catch (e) {}
  }
  apply();
})();
