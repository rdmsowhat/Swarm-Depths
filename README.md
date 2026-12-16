# Swarm Depths - side-scrolling roguelike (web build)

A browser-playable 2D side-scrolling roguelike in plain HTML5 canvas + JavaScript.
No install, no build step, no network needed. Works in desktop and mobile browsers.

## Run it

The game loads images, so serve the folder over HTTP (opening index.html directly
from disk may fail in some browsers):

```bash
cd roguelike-web
python3 -m http.server 8765
```

- **PC:** open http://localhost:8765/ in Chrome, Firefox, Edge or Safari.
- **Phone:** put the phone on the same Wi-Fi as the computer, find the computer's
  LAN IP (e.g. `ip addr` or `ipconfig`), and open http://<computer-ip>:8765/ on the
  phone. Turn the phone sideways (landscape) for the best view. Touch controls
  appear automatically on touch devices; add `?touch=1` to the URL to force them on.

To host it online, upload the folder contents to any static web host.

## Controls

### Desktop (keyboard)
| Action | Keys |
|---|---|
| Run left / right | A / D or Left / Right arrows |
| Jump (hold for higher jump) | Space, W or Up arrow |
| Double jump (after picking up the ability) | press Jump again in mid-air |
| Dash | Shift or K |
| Attack with equipped weapon | J, X, F or left mouse click |
| Switch weapon (when you hold both) | Q or Tab |
| Drop through a one-way platform | S or Down arrow |
| Start / new run (menu) | Enter or Space |
| Buy permanent upgrades (menu) | 1, 2, 3, 4 or click a card |

### Desktop (gamepad)
Left stick or D-pad to run, A to jump, B or X to dash, Y to attack, LB or RB to switch weapon, D-pad down to drop through platforms, Start to begin a run.

### Phone / touch
- **Virtual joystick**: touch and drag on the left side of the screen to run; drag down to drop through platforms.
- **JUMP** button (bottom right), **DASH** button (next to it).
- **ATTACK** button (above JUMP) appears once you have picked up a weapon.
- **SWAP** button (left of ATTACK) appears once you hold both weapons and switches the active weapon.
- Menus: tap START RUN / NEW RUN, tap an upgrade card to buy it.

## How to play
- Each run generates a new side-scrolling floor (new random seed) with platforms, gaps and later spikes.
- Reach the green **EXIT** door at the right end to clear the floor and descend to the next, harder floor.
- Power-ups:
  - **Vitality Gem** (red gem) - stat boost: +20 max HP and heal 40.
  - **Double Jump** (star) - new ability for the rest of the run.
  - **Swift Boots** (blue gem) - temporary buff: +50% speed for 8 s.
  - **Attack Aura** (yellow gem) - temporary buff: damages nearby enemies for 10 s.
  - Hearts heal 40 HP.
- Health: you start each run with **100 HP** (plus 20 per Vitality upgrade level). A numeric
  **HP** counter in the top-left shows your current HP and updates as you take damage or heal; it flashes
  red and shakes when you are hit, and turns red/orange when you are below 30% HP. Slime contact and
  spikes each cost 20 HP. Clearing a floor restores 20 HP.
- Weapons (pickups on the starting stretch of every floor, so floor 1 always has both):
  - **Saw Blade** (melee): Attack slashes in the facing direction with a visible arc. Each slash deals 2 damage (a slime has 2 HP) with a 0.38 s cooldown.
  - **Bomb** (ranged): Attack winds up (0.15 s, like the Saw Blade) and lobs a lit, spinning bomb in a forward arc, landing about 5 tiles ahead on flat ground. It explodes on contact with a slime, the ground, a wall or a platform (or when its fuse runs out), dealing 2 damage to every slime within about 1.75 tiles, with floating damage numbers. The blast never hurts the player. A fresh bomb appears in the hand after the 0.6 s cooldown.
  - You keep every weapon you pick up for the rest of the run (also across floors). The most recently picked up weapon becomes active; switch with Q / Tab, LB / RB, or the SWAP touch button.
  - Equipped weapons show as small icons above the head, in the same style as the power-up icons; the active weapon has a white ring.
- **Swarm enemies**: groups of slimes spawn together. When one spots you the whole group
  gives chase, spreads into formation slots around you instead of stacking, leaps across
  gaps and jumps up at you. Stomp them from above, dash through them, or use weapons to kill them.
- **Permadeath**: losing all HP (or falling into a pit) ends the run.
- **Meta-progression**: shards earned during the run (1 per kill, plus floor and time
  bonuses) are saved in the browser (localStorage) and buy permanent upgrades between
  runs: Vitality, Swiftness, Spring, Dash Master.

## Item drops (placeholder, disabled)
- Post-launch feature, **off by default**. All logic lives in `items.js` (loaded before `game.js`);
  `game.js` only has small hooks marked `// [H]`: roll a drop when a slime dies (`killEnemy`),
  an optional roll when a floor is cleared, `update`/`draw` in the game loop, and `reset` on a new run.
- Turn it on: set `ITEM_DROPS_ENABLED = true` in `items.js`, or open the game with `?drops=1` to test.
  While off, every hook returns immediately and nothing drops.
- `ITEM_TYPES`: **Health Orb** (heart, heals 20 HP), **Coin Pouch** (coin, +5 to a stub coin counter;
  TODO: the planned persistent coins), **Swift Drop** (blue gem, +50% speed for 10 s, reusing Swift Boots).
- `DROP_TABLE`: entries `{ itemId, chance, sources: { enemies: [...], floors: { min, max } } }`.
  Enemy ids are `slime`, `slime_child` (half chance) and `floor_clear`.
- API: `ItemDrops.roll(enemyType, floor, x, y)`, `ItemDrops.update(dt, { player, level })`,
  `ItemDrops.draw(ctx, { x: camX, y: camY })`, `ItemDrops.reset()`. Drops pop out, fall to the ground,
  are picked up on touch after 0.35 s, and fade after 20 s.
- Test capture: `screenshot-item-drops-test.png` (with `?drops=1`).

## Files
- `index.html`, `game.js` - the game
- `fx-damage.js`, `hud-hp.js`, `items.js` - damage numbers, HP counter, item-drop placeholder (disabled)
- `assets/` - Kenney CC0 art, `assets/CREDITS`
- `screenshot-desktop.png`, `screenshot-phone.png` - gameplay captures

## Credits
Art: Kenney - New Platformer Pack (https://kenney.nl/assets/new-platformer-pack), CC0 1.0.
See assets/CREDITS.
