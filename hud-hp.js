/* Swarm Depths - numeric HP counter HUD (Workstream C).
 * Replaces the old heart row in the top-left with "HP 100"-style text.
 * game.js calls HpHud.draw(ctx, player) from drawHUD and HpHud.onHit() from Player.hurt. */
window.HpHud = (() => {
  'use strict';
  const FLASH_T = 0.35;
  let flash = 0;
  let lastDraw = performance.now();

  function onHit() { flash = FLASH_T; }

  function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function draw(ctx, player) {
    if (!player) return;
    const now = performance.now();
    let dt = (now - lastDraw) / 1000;
    lastDraw = now;
    if (!(dt >= 0) || dt > 0.1) dt = 0.016;
    if (flash > 0) flash = Math.max(0, flash - dt);

    const hp = Math.max(0, Math.round(player.hp));
    const maxHp = Math.max(1, Math.round(player.maxHp));
    const frac = Math.max(0, Math.min(1, hp / maxHp));
    const low = frac < 0.3;
    const f = flash / FLASH_T; // 1 right after a hit, 0 when done
    const t = now / 1000;

    // brief shake right after taking a hit
    const sx = f > 0 ? Math.sin(t * 70) * 4 * f : 0;
    const sy = f > 0 ? Math.cos(t * 55) * 2 * f : 0;
    const x = 12 + sx, y = 10 + sy;
    const w = 176, h = 36;

    ctx.save();
    // backing panel; flashes red when hit
    roundRect(ctx, x, y, w, h, 9);
    ctx.fillStyle = f > 0 ? 'rgba(' + Math.round(120 + 100 * f) + ',15,25,' + (0.55 + 0.35 * f).toFixed(2) + ')' : 'rgba(0,0,0,0.5)';
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = f > 0 ? 'rgba(255,90,100,' + (0.5 + 0.5 * f).toFixed(2) + ')' : (low ? 'rgba(255,80,90,0.7)' : 'rgba(255,255,255,0.25)');
    ctx.stroke();

    // small heart icon as a health symbol (not a heart count)
    const heartColor = low ? '#ff4d5e' : '#ff6b8a';
    ctx.fillStyle = f > 0 ? '#ffffff' : heartColor;
    const hx = x + 20, hy = y + 17, s = 7;
    ctx.beginPath();
    ctx.moveTo(hx, hy + s * 0.9);
    ctx.bezierCurveTo(hx - s * 1.6, hy - s * 0.2, hx - s * 0.7, hy - s * 1.4, hx, hy - s * 0.5);
    ctx.bezierCurveTo(hx + s * 0.7, hy - s * 1.4, hx + s * 1.6, hy - s * 0.2, hx, hy + s * 0.9);
    ctx.fill();

    // "HP" label and the number
    ctx.textBaseline = 'alphabetic';
    ctx.textAlign = 'left';
    ctx.font = 'bold 15px "Trebuchet MS", Verdana, sans-serif';
    ctx.fillStyle = '#ddd';
    ctx.fillText('HP', x + 36, y + 24);

    let numColor = '#ffffff';
    if (low) {
      const pulse = 0.5 + 0.5 * Math.sin(t * 8);
      numColor = pulse > 0.5 ? '#ff5a66' : '#ffb347'; // red/orange pulse when under 30%
    }
    if (f > 0.4) numColor = '#ff8a92';
    ctx.font = 'bold 24px "Trebuchet MS", Verdana, sans-serif';
    ctx.fillStyle = numColor;
    const numText = (window.Progress && Progress.fmtNum) ? Progress.fmtNum(hp) : String(hp); // [SCALE] compact
    ctx.fillText(numText, x + 64, y + 26);
    const numW = ctx.measureText(numText).width;
    if (true) { // [BAL] always show max HP (50/50 start)
      ctx.font = 'bold 13px "Trebuchet MS", Verdana, sans-serif';
      ctx.fillStyle = '#bbb';
      ctx.fillText('/ ' + ((window.Progress && Progress.fmtNum) ? Progress.fmtNum(maxHp) : maxHp), x + 68 + numW, y + 25);
    }

    // thin bar along the bottom of the panel showing HP as a fraction of max
    const bx = x + 8, by = y + h - 5, bw = w - 16;
    ctx.fillStyle = 'rgba(255,255,255,0.18)';
    ctx.fillRect(bx, by, bw, 3);
    ctx.fillStyle = f > 0 ? '#ff8a92' : (low ? '#ff5a66' : '#7ee08a');
    ctx.fillRect(bx, by, bw * frac, 3);
    ctx.restore();
  }

  return { draw, onHit };
})();
