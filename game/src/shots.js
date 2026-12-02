// NEON SURGE — screenshot scenes. One file, one job: play the real game
// forward from a fixed seed with a simple autopilot, so each screenshot is
// a frame a short real game produces, and the same seed always gives the
// same frame. The scenes are driven by `?shot=<name>&seed=7`.
//
//   action  — wave 3 in full flow: combo up, bullets flying, cores on the floor
//   surge   — a wave-5 SURGE: dense enemies, a shield and rapid fire active
//   over    — the player stands still, dies, and the game-over screen shows
//   title   — the title screen, untouched
import { PHASE_OVER, PHASE_PLAY, PHASE_TITLE, createWorld, startGame, updateWorld } from './world.js';
import { PLAYER } from './config.js';

const STEP = 1 / 60;

function blankInput() {
  return { mx: 0, my: 0, dash: false, confirm: false, mouseX: 640, mouseY: 360, mouseFresh: false };
}

// The autopilot: chase the nearest core or enemy, dash through an enemy
// that gets close, and otherwise keep moving so the frame stays busy. It
// also dodges: it never steers into a close enemy unless the dash is ready
// to kill it, and it sidesteps enemy bullets heading for the ship —
// otherwise the denser waves kill it before the screenshot is taken.
function autopilotInput(world) {
  const p = world.player;
  const input = blankInput();
  if (!p.alive) return input;

  // Sidestep an enemy bullet closing in on the ship.
  for (const b of world.enemyBullets) {
    const d = Math.hypot(b.x - p.x, b.y - p.y);
    if (d < 110) {
      const closing = (b.x - p.x) * b.vx + (b.y - p.y) * b.vy;
      if (closing > 0) {
        const bl = Math.hypot(b.vx, b.vy) || 1;
        input.mx = -b.vy / bl;
        input.my = b.vx / bl;
        return input;
      }
    }
  }

  // A close enemy is a dash target: the risk that pays — but only when the
  // dash is actually ready. Without it, back away instead of ramming.
  let threat = null;
  let threatD = 130;
  for (const e of world.enemies) {
    const d = Math.hypot(e.x - p.x, e.y - p.y);
    if (d < threatD) { threatD = d; threat = e; }
  }
  if (threat && threatD < 70 && p.dashCooldown > 0) {
    input.mx = (p.x - threat.x) / threatD;
    input.my = (p.y - threat.y) / threatD;
    return input;
  }
  if (threat && p.dashCooldown <= 0) {
    input.dash = true;
    input.mx = (threat.x - p.x) / threatD;
    input.my = (threat.y - p.y) / threatD;
    input.mouseX = threat.x;
    input.mouseY = threat.y;
    input.mouseFresh = true;
    return input;
  }

  // Otherwise steer toward the nearest core, then the nearest enemy, and
  // aim at it so the auto-fire has something to hit.
  let target = null;
  let targetD = Infinity;
  for (const c of world.cores) {
    const d = Math.hypot(c.x - p.x, c.y - p.y);
    if (d < targetD) { targetD = d; target = c; }
  }
  if (!target || targetD > 320) {
    target = null;
    targetD = Infinity;
    for (const e of world.enemies) {
      const d = Math.hypot(e.x - p.x, e.y - p.y);
      if (d < targetD) { targetD = d; target = e; }
    }
  }
  // Stay in frame: near an edge, the arena's centre outranks any target,
  // so the ship (and its score popups) never end up half off-screen.
  const MARGIN = 150;
  const cx = 640;
  const cy = 360;
  const nearEdge = p.x < MARGIN || p.x > 1280 - MARGIN || p.y < MARGIN || p.y > 720 - MARGIN;
  if (nearEdge) {
    const d = Math.hypot(cx - p.x, cy - p.y) || 1;
    input.mx = (cx - p.x) / d;
    input.my = (cy - p.y) / d;
    if (target) {
      input.mouseX = target.x;
      input.mouseY = target.y;
      input.mouseFresh = true;
    }
    return input;
  }
  if (target && targetD > 24) {
    // Chase the target, but blend in a pull toward the arena's centre so
    // the ship (and the action) stays in frame instead of hugging an edge.
    let mx = (target.x - p.x) / targetD;
    let my = (target.y - p.y) / targetD;
    const cd = Math.hypot(640 - p.x, 360 - p.y) || 1;
    const pull = Math.min(0.45, cd / 900);
    mx += ((640 - p.x) / cd) * pull;
    my += ((360 - p.y) / cd) * pull;
    const ml = Math.hypot(mx, my) || 1;
    input.mx = mx / ml;
    input.my = my / ml;
    input.mouseX = target.x;
    input.mouseY = target.y;
    input.mouseFresh = true;
  } else {
    // No target: drift in a slow circle so the ship never sits still.
    const a = world.time * 0.7;
    input.mx = Math.cos(a);
    input.my = Math.sin(a);
  }
  return input;
}

function stepFor(world, seconds, drive) {
  const steps = Math.round(seconds / STEP);
  for (let i = 0; i < steps; i++) {
    updateWorld(world, drive(world), STEP);
  }
}

function startAndSkipToWave(world, wave, secondsIntoWave) {
  startGame(world);
  // Fast-forward: let the breather pass and the wave spawn, then play.
  stepFor(world, 1.2, () => blankInput());
  for (let w = 1; w < wave; w++) {
    // Clear each wave instantly by removing its enemies, then let the
    // breather run out — the roster, score and combo stay honest.
    world.enemies.length = 0;
    world.enemyBullets.length = 0;
    world.roster.length = 0;
    world.waveState = 'breather';
    world.breather = 0.01;
    stepFor(world, 0.1, () => blankInput());
    stepFor(world, 1.2, () => blankInput());
  }
  stepFor(world, secondsIntoWave, autopilotInput);
}

export function runShotScene(name, seed) {
  const world = createWorld(seed);
  if (name === 'title') {
    // Time 0.2 lands on the blink phase that shows PRESS ENTER TO START.
    world.time = 0.2;
    return world;
  }
  if (name === 'action') {
    // Eight seconds into wave 4: the roster is still mostly alive, so the
    // frame is dense — drifters, chasers, spitters and splitters together —
    // and the combo is usually already running.
    startAndSkipToWave(world, 4, 8);
    return world;
  }
  if (name === 'surge') {
    startAndSkipToWave(world, 5, 8);
    // Hand the player a shield and rapid fire so the frame shows the
    // power-up HUD as well as the dense surge.
    world.effects.shield = 1;
    world.effects.rapid = 6;
    stepFor(world, 1.5, autopilotInput);
    return world;
  }
  if (name === 'over') {
    // The player never moves: wave 1 kills them, and the game-over screen
    // shows the final score. Wait past the restart grace period.
    startGame(world);
    stepFor(world, 40, () => blankInput());
    if (world.phase !== PHASE_OVER) {
      // A stubborn run: force the ending so the shot is the game-over
      // screen, with the cause named.
      world.lives = 1;
      world.player.invuln = 0;
      world.player.x = world.enemies[0] ? world.enemies[0].x : 640;
      world.player.y = world.enemies[0] ? world.enemies[0].y : 360;
      stepFor(world, 3, () => blankInput());
    }
    world.time = world.overAt + 1.5;
    return world;
  }
  // Unknown scene: the title screen.
  return world;
}

export { PHASE_OVER, PHASE_PLAY, PHASE_TITLE, PLAYER };
