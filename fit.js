// Swarm Depths - [FIT] auto fit-to-viewport + [MIN] desktop minimize window.
// Loaded after game.js. The game's own resize() already letterboxes the canvas to
// window.innerWidth/innerHeight; this file re-applies a more robust fit afterwards
// (visualViewport aware, fractional sizes, DPR-accurate backing store) and adds the
// desktop-only minimize control. It never touches gameplay state.
(function () {
  'use strict';
  const canvas = document.getElementById('game');
  const wrap = document.getElementById('wrap');
  if (!canvas || !wrap) return;
  const VW = 960, VH = 540; // matches game.js virtual resolution
  const ASPECT = VW / VH;

  // ---------------------------------------------------------------- [FIT] viewport size
  function viewSize() {
    const vv = window.visualViewport;
    let w = window.innerWidth, h = window.innerHeight;
    // Use the visual viewport when it is smaller (mobile browser chrome / on-screen UI),
    // but ignore pinch-zoom scaling so the game doesn't jump while zoomed.
    if (vv && vv.width > 0 && vv.height > 0 && (!vv.scale || Math.abs(vv.scale - 1) < 0.01)) {
      w = Math.min(w, vv.width); h = Math.min(h, vv.height);
    }
    return { w, h };
  }
  function fitScale(vw, vh) { return Math.min(vw / VW, vh / VH); }
  function dprNow() { return Math.max(1, Math.min(window.devicePixelRatio || 1, 3)); } // [FIT] up to 3x for crisp phones

  function setCanvasSize(cssW, cssH) {
    const dpr = dprNow();
    canvas.style.width = cssW + 'px';
    canvas.style.height = cssH + 'px';
    const bw = Math.max(1, Math.round(cssW * dpr)), bh = Math.max(1, Math.round(cssH * dpr));
    if (canvas.width !== bw) canvas.width = bw;
    if (canvas.height !== bh) canvas.height = bh;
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

  function apply() {
    const { w: vw, h: vh } = viewSize();
    if (minimized && win) {
      const s = fitScale(vw, vh) * 0.4; // [MIN] ~40% of the fitted size, aspect kept
      let cw = VW * s, ch = VH * s;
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
      const s = fitScale(vw, vh);
      setCanvasSize(VW * s, VH * s); // [FIT] fills the limiting dimension, aspect kept, #wrap centers it
    }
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
    const title = document.createElement('span'); title.textContent = 'Swarm Depths  \u2630';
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

  if (isDesktop()) buildMinUi(); // [MIN] hidden entirely on mobile/touch

  // ---------------------------------------------------------------- [FIT] listeners
  window.addEventListener('resize', schedule);
  window.addEventListener('orientationchange', () => { schedule(); setTimeout(apply, 250); setTimeout(apply, 600); });
  window.addEventListener('pageshow', schedule);
  window.addEventListener('load', schedule);
  if (window.visualViewport) {
    window.visualViewport.addEventListener('resize', schedule);
    window.visualViewport.addEventListener('scroll', schedule);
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

  window.SwarmFit = { // [FIT] test hook
    apply, minimize, restore,
    get minimized() { return minimized; },
    get desktopUi() { return !!minBtn; },
  };
})();
