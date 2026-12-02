// NEON SURGE — the game state and its rules. One file, one job: everything
// that happens in a step (move, dash, shoot, collide, score, wave, die).
// It knows nothing about the canvas or the DOM except the best score it
// keeps in localStorage; render.js draws whatever this file holds.
import {
  COLORS, COMBO_MAX, COMBO_STEP, COMBO_WINDOW, CORE_SCORE, DASH_KILL_BONUS,
  ENEMY_DEFS, GRAZE_SCORE, PLAYER, POWER_DEFS, POWER_DROP_CHANCE, START_LIVES,
  VIEW_H, VIEW_W, WAVE_BONUS, WAVE_BREATHER,
} from './config.js';
import { makeRng } from './random.js';
import { spawnEnemy, updateEnemy, waveRoster } from './enemies.js';

export const PHASE_TITLE = 'title';
export const PHASE_PLAY = 'play';
export const PHASE_OVER = 'over';

const BEST_KEY = 'neon-surge-best';

function loadBest() {
  try {
    return Number(window.localStorage.getItem(BEST_KEY)) || 0;
  } catch { return 0; }
}

export function createWorld(seed) {
  const rng = makeRng(seed >>> 0);
  const stars = [];
  for (let i = 0; i < 170; i++) {
    stars.push({ x: rng.range(0, VIEW_W), y: rng.range(0, VIEW_H), r: rng.range(0.6, 2.2), tw: rng.range(0, Math.PI * 2), tint: rng.pick(['#cfd8ff', '#cfd8ff', '#cfd8ff', '#ffd9f5', '#c9fff2']) });
  }
  // Nebula clouds: big soft colour washes that keep the arena from reading
  // as empty black in a still frame. Fixed at creation from the same seed,
  // so a seeded replay draws the same sky.
  const nebulae = [];
  const nebColors = ['rgba(122,63,255,0.16)', 'rgba(255,93,180,0.12)', 'rgba(63,159,255,0.14)', 'rgba(125,255,138,0.08)'];
  for (let i = 0; i < 5; i++) {
    nebulae.push({ x: rng.range(80, VIEW_W - 80), y: rng.range(80, VIEW_H - 80), r: rng.range(180, 320), color: nebColors[i % nebColors.length] });
  }
  return {
    rng,
    stars,
    nebulae,
    rings: [], // shockwaves: {x, y, r, max, life, maxLife, color}
    phase: PHASE_TITLE,
    time: 0,
    score: 0,
    best: loadBest(),
    lives: START_LIVES,
    wave: 0,
    combo: 0,
    comboTimer: 0,
    multiplier: 1,
    kills: 0,
    grazes: 0,
    dashKills: 0,
    // Wave flow: 'breather' counts down, then the roster spawns over time.
    waveState: 'breather',
    breather: 1.2,
    roster: [],
    spawnTimer: 0,
    surge: false,
    banner: null, // {text, sub, until}
    deathCause: '',
    overAt: 0,
    shake: 0,
    player: freshPlayer(),
    bullets: [],
    enemyBullets: [],
    enemies: [],
    cores: [],
    powers: [],
    particles: [],
    floaters: [], // {x, y, text, color, until}
    effects: { shield: 0, magnet: 0, rapid: 0, overdrive: 0 },
    events: [], // one-step sound cues the main loop drains: 'shoot' | ...
  };
}

function freshPlayer() {
  return {
    x: VIEW_W / 2, y: VIEW_H / 2,
    vx: 0, vy: 0,
    angle: -Math.PI / 2,
    radius: PLAYER.radius,
    alive: true,
    fireTimer: 0,
    dashTimer: 0,
    dashCooldown: 0,
    invuln: 0,
    trail: [],
  };
}

export function startGame(world) {
  world.phase = PHASE_PLAY;
  world.score = 0;
  world.lives = START_LIVES;
  world.wave = 0;
  world.combo = 0;
  world.comboTimer = 0;
  world.multiplier = 1;
  world.kills = 0;
  world.grazes = 0;
  world.dashKills = 0;
  world.waveState = 'breather';
  world.breather = 1.0;
  world.roster = [];
  world.surge = false;
  world.deathCause = '';
  world.player = freshPlayer();
  world.bullets = [];
  world.enemyBullets = [];
  world.enemies = [];
  world.cores = [];
  world.powers = [];
  world.particles = [];
  world.floaters = [];
  world.rings = [];
  world.effects = { shield: 0, magnet: 0, rapid: 0, overdrive: 0 };
  showBanner(world, 'WAVE 1', 'clear the arena');
}

function showBanner(world, text, sub) {
  world.banner = { text, sub, until: world.time + 2.2 };
}

function addFloater(world, x, y, text, color) {
  // Score popups used to pile on one spot and smear into an unreadable
  // blob (the round-1 surge screenshot). Stagger each new one above the
  // last few, and cap the list so old ones leave before the pile grows.
  const near = world.floaters.filter((f) => Math.abs(f.x - x) < 60 && Math.abs(f.y - y) < 40).length;
  world.floaters.push({ x, y: y - (near % 4) * 20, text, color, until: world.time + 0.9 });
  if (world.floaters.length > 14) world.floaters.splice(0, world.floaters.length - 14);
}

function burst(world, x, y, color, n, speed) {
  for (let i = 0; i < n; i++) {
    const a = world.rng.angle();
    const s = world.rng.range(speed * 0.3, speed);
    world.particles.push({
      x, y,
      vx: Math.cos(a) * s, vy: Math.sin(a) * s,
      life: world.rng.range(0.3, 0.7), max: 0.7,
      size: world.rng.range(2, 5), color,
    });
  }
}

function awardScore(world, base, x, y, label) {
  const pts = Math.round(base * world.multiplier);
  world.score += pts;
  addFloater(world, x, y, `+${pts}${label ? ' ' + label : ''}`, COLORS.gold);
  return pts;
}

function killEnemy(world, index, byDash) {
  const e = world.enemies[index];
  world.enemies.splice(index, 1);
  world.kills++;
  // The combo chain: each kill inside the window raises the chain, and
  // every five kills raise the multiplier. A hit resets it (see hurtPlayer).
  world.combo++;
  world.comboTimer = COMBO_WINDOW;
  world.multiplier = Math.min(COMBO_MAX, 1 + Math.floor(world.combo / COMBO_STEP));
  if (byDash) world.dashKills++;
  const base = e.score * (byDash ? DASH_KILL_BONUS : 1);
  awardScore(world, base, e.x, e.y, byDash ? 'DASH' : '');
  burst(world, e.x, e.y, enemyColor(e.type), e.type === 'splitter' ? 30 : 22, 300);
  // A shockwave ring marks the kill: the frame reads the explosion even
  // after the particles have thinned out.
  world.rings.push({ x: e.x, y: e.y, r: 6, max: e.radius * 3.4 + 26, life: 0.45, maxLife: 0.45, color: enemyColor(e.type) });
  world.events.push('explode');
  if (e.type === 'splitter') {
    for (let i = 0; i < 2; i++) {
      const m = spawnEnemy(world.rng, 'mini', world.wave);
      m.x = e.x + world.rng.range(-14, 14);
      m.y = e.y + world.rng.range(-14, 14);
      world.enemies.push(m);
    }
  }
  // Cores rain from kills; a power-up drops sometimes instead of a core.
  if (world.rng.chance(POWER_DROP_CHANCE)) {
    const kind = world.rng.pick(Object.keys(POWER_DEFS));
    world.powers.push({ x: e.x, y: e.y, vx: world.rng.range(-30, 30), vy: world.rng.range(-30, 30), kind, life: 9 });
  } else {
    const n = e.type === 'orbiter' || e.type === 'spitter' ? 2 : 1;
    for (let i = 0; i < n; i++) {
      world.cores.push({ x: e.x, y: e.y, vx: world.rng.range(-70, 70), vy: world.rng.range(-70, 70), life: 8 });
    }
  }
}

export function enemyColor(type) {
  return {
    drifter: '#8a7dff', chaser: '#ff5d7a', spitter: '#ffb14d',
    splitter: '#5df2ff', mini: '#5df2ff', orbiter: '#ff9df5',
  }[type] || '#ffffff';
}

function hurtPlayer(world, cause) {
  const p = world.player;
  if (!p.alive || p.invuln > 0 || p.dashTimer > 0) return;
  if (world.effects.shield > 0) {
    // A shield eats the hit instead of a life, and says so.
    world.effects.shield = 0;
    p.invuln = 1.2;
    world.shake = 10;
    addFloater(world, p.x, p.y - 30, 'SHIELD DOWN', COLORS.player);
    world.events.push('hit');
    return;
  }
  world.lives--;
  world.combo = 0;
  world.comboTimer = 0;
  world.multiplier = 1;
  world.deathCause = cause;
  world.shake = 16;
  burst(world, p.x, p.y, COLORS.player, 36, 340);
  world.rings.push({ x: p.x, y: p.y, r: 8, max: 120, life: 0.6, maxLife: 0.6, color: COLORS.player });
  world.events.push('hit');
  if (world.lives <= 0) {
    p.alive = false;
    world.phase = PHASE_OVER;
    world.overAt = world.time;
    if (world.score > world.best) {
      world.best = world.score;
      try { window.localStorage.setItem(BEST_KEY, String(world.best)); } catch { /* best score is a nicety */ }
    }
    world.events.push('gameover');
  } else {
    p.invuln = PLAYER.invulnTime;
  }
}

function startWave(world) {
  world.wave++;
  world.surge = world.wave % 5 === 0;
  world.roster = waveRoster(world.rng, world.wave, world.surge);
  world.spawnTimer = 0;
  world.waveState = 'spawning';
  showBanner(world, world.surge ? `SURGE WAVE ${world.wave}` : `WAVE ${world.wave}`, world.surge ? 'double spawns — double score' : 'clear the arena');
  world.events.push('wave');
}

function nearestEnemy(world, x, y) {
  let best = null;
  let bestD = Infinity;
  for (const e of world.enemies) {
    const d = Math.hypot(e.x - x, e.y - y);
    if (d < bestD) { bestD = d; best = e; }
  }
  return best;
}

function updatePlayer(world, input, dt) {
  const p = world.player;
  if (!p.alive) return;
  p.invuln = Math.max(0, p.invuln - dt);
  p.dashCooldown = Math.max(0, p.dashCooldown - dt);

  // Steering: accelerate toward the keys, drag when none are held.
  const len = Math.hypot(input.mx, input.my) || 1;
  p.vx += (input.mx / len) * PLAYER.accel * dt * (input.mx || input.my ? 1 : 0);
  p.vy += (input.my / len) * PLAYER.accel * dt * (input.mx || input.my ? 1 : 0);
  const drag = Math.pow(PLAYER.drag, dt * 60);
  p.vx *= drag;
  p.vy *= drag;
  const speed = Math.hypot(p.vx, p.vy);
  if (speed > PLAYER.maxSpeed && p.dashTimer <= 0) {
    p.vx = (p.vx / speed) * PLAYER.maxSpeed;
    p.vy = (p.vy / speed) * PLAYER.maxSpeed;
  }

  // Dash: a burst in the steering direction (or the facing direction when
  // standing still), invulnerable while it lasts, and it kills what it
  // passes through — the risk that pays.
  if (input.dash && p.dashCooldown <= 0) {
    const dx = input.mx || input.my ? input.mx / len : Math.cos(p.angle);
    const dy = input.mx || input.my ? input.my / len : Math.sin(p.angle);
    p.vx = dx * PLAYER.dashSpeed;
    p.vy = dy * PLAYER.dashSpeed;
    p.dashTimer = PLAYER.dashTime;
    p.dashCooldown = world.effects.overdrive > 0 ? 0.25 : PLAYER.dashCooldown;
    world.events.push('dash');
    burst(world, p.x, p.y, COLORS.player, 8, 140);
  }
  if (p.dashTimer > 0) p.dashTimer -= dt;

  p.x += p.vx * dt;
  p.y += p.vy * dt;
  p.x = Math.max(16, Math.min(VIEW_W - 16, p.x));
  p.y = Math.max(16, Math.min(VIEW_H - 16, p.y));

  // Facing: the mouse when it moved recently, else the nearest enemy, else
  // the direction of travel.
  let tx = null;
  let ty = null;
  if (input.mouseFresh) { tx = input.mouseX; ty = input.mouseY; }
  else {
    const near = nearestEnemy(world, p.x, p.y);
    if (near) { tx = near.x; ty = near.y; }
  }
  if (tx !== null) {
    p.angle = Math.atan2(ty - p.y, tx - p.x);
  } else if (speed > 40) {
    p.angle = Math.atan2(p.vy, p.vx);
  }

  // Auto-fire at the facing direction.
  p.fireTimer -= dt;
  const rate = world.effects.rapid > 0 ? PLAYER.rapidFireRate : PLAYER.fireRate;
  if (p.fireTimer <= 0 && world.enemies.length > 0) {
    p.fireTimer = 1 / rate;
    const bx = p.x + Math.cos(p.angle) * 20;
    const by = p.y + Math.sin(p.angle) * 20;
    world.bullets.push({
      x: bx, y: by,
      vx: Math.cos(p.angle) * PLAYER.bulletSpeed + p.vx * 0.4,
      vy: Math.sin(p.angle) * PLAYER.bulletSpeed + p.vy * 0.4,
      life: 1.1,
    });
    world.events.push('shoot');
  }

  p.trail.push({ x: p.x, y: p.y });
  if (p.trail.length > 14) p.trail.shift();
}

function updateBullets(world, dt) {
  for (let i = world.bullets.length - 1; i >= 0; i--) {
    const b = world.bullets[i];
    b.x += b.vx * dt;
    b.y += b.vy * dt;
    b.life -= dt;
    if (b.life <= 0 || b.x < -20 || b.x > VIEW_W + 20 || b.y < -20 || b.y > VIEW_H + 20) {
      world.bullets.splice(i, 1);
    }
  }
  for (let i = world.enemyBullets.length - 1; i >= 0; i--) {
    const b = world.enemyBullets[i];
    b.x += b.vx * dt;
    b.y += b.vy * dt;
    b.life -= dt;
    if (b.life <= 0 || b.x < -20 || b.x > VIEW_W + 20 || b.y < -20 || b.y > VIEW_H + 20) {
      world.enemyBullets.splice(i, 1);
    }
  }
}

function updateCollisions(world) {
  const p = world.player;
  // Bullets vs enemies.
  for (let i = world.bullets.length - 1; i >= 0; i--) {
    const b = world.bullets[i];
    let consumed = false;
    for (let j = world.enemies.length - 1; j >= 0; j--) {
      const e = world.enemies[j];
      const d = Math.hypot(b.x - e.x, b.y - e.y);
      if (d < e.radius + PLAYER.bulletRadius) {
        world.bullets.splice(i, 1);
        consumed = true;
        e.hp--;
        e.flash = 0.09;
        if (e.hp <= 0) killEnemy(world, j, false);
        break;
      }
    }
    if (consumed) continue;
  }
  // Dash kills: anything the dashing ship touches dies.
  if (p.alive && p.dashTimer > 0) {
    for (let j = world.enemies.length - 1; j >= 0; j--) {
      const e = world.enemies[j];
      if (Math.hypot(p.x - e.x, p.y - e.y) < e.radius + p.radius + 6) {
        killEnemy(world, j, true);
      }
    }
  }
  // Enemies vs player.
  if (p.alive && p.invuln <= 0 && p.dashTimer <= 0) {
    for (const e of world.enemies) {
      if (Math.hypot(p.x - e.x, p.y - e.y) < e.radius + p.radius - 2) {
        hurtPlayer(world, `Hit by a ${e.type}`);
        break;
      }
    }
  }
  // Enemy bullets vs player, with a graze bonus for a close pass.
  if (p.alive) {
    for (let i = world.enemyBullets.length - 1; i >= 0; i--) {
      const b = world.enemyBullets[i];
      const d = Math.hypot(b.x - p.x, b.y - p.y);
      if (d < p.radius + 6) {
        world.enemyBullets.splice(i, 1);
        hurtPlayer(world, 'Caught by a spitter orb');
      } else if (!b.grazed && d < PLAYER.grazeRadius + 14 && p.invuln <= 0) {
        b.grazed = true;
        world.grazes++;
        world.score += GRAZE_SCORE;
        addFloater(world, p.x, p.y - 24, `+${GRAZE_SCORE} GRAZE`, COLORS.player);
        world.events.push('graze');
      }
    }
  }
  // Cores and power-ups drift in, and the magnet pulls them.
  for (let i = world.cores.length - 1; i >= 0; i--) {
    const c = world.cores[i];
    c.life -= 1 / 60;
    const d = Math.hypot(p.x - c.x, p.y - c.y) || 1;
    if (world.effects.magnet > 0 && d < 260) {
      c.vx += ((p.x - c.x) / d) * 900 * (1 / 60);
      c.vy += ((p.y - c.y) / d) * 900 * (1 / 60);
    }
    c.x += c.vx * (1 / 60);
    c.y += c.vy * (1 / 60);
    c.vx *= 0.97;
    c.vy *= 0.97;
    if (p.alive && d < p.radius + 12) {
      world.cores.splice(i, 1);
      world.score += CORE_SCORE;
      addFloater(world, c.x, c.y, `+${CORE_SCORE}`, COLORS.core);
      world.events.push('core');
    } else if (c.life <= 0) {
      world.cores.splice(i, 1);
    }
  }
  for (let i = world.powers.length - 1; i >= 0; i--) {
    const pw = world.powers[i];
    pw.life -= 1 / 60;
    pw.x += pw.vx * (1 / 60);
    pw.y += pw.vy * (1 / 60);
    const d = Math.hypot(p.x - pw.x, p.y - pw.y) || 1;
    if (p.alive && d < p.radius + 16) {
      world.powers.splice(i, 1);
      const def = POWER_DEFS[pw.kind];
      if (pw.kind === 'shield') world.effects.shield = 1;
      else world.effects[pw.kind] = def.seconds;
      addFloater(world, pw.x, pw.y, def.label, def.color);
      world.events.push('power');
    } else if (pw.life <= 0) {
      world.powers.splice(i, 1);
    }
  }
}

function updateParticles(world, dt) {
  for (let i = world.particles.length - 1; i >= 0; i--) {
    const pt = world.particles[i];
    pt.x += pt.vx * dt;
    pt.y += pt.vy * dt;
    pt.vx *= 0.96;
    pt.vy *= 0.96;
    pt.life -= dt;
    if (pt.life <= 0) world.particles.splice(i, 1);
  }
  for (let i = world.floaters.length - 1; i >= 0; i--) {
    if (world.time > world.floaters[i].until) world.floaters.splice(i, 1);
  }
  for (let i = world.rings.length - 1; i >= 0; i--) {
    const ring = world.rings[i];
    ring.life -= dt;
    const done = Math.max(0, 1 - ring.life / ring.maxLife);
    ring.r = 6 + (ring.max - 6) * done;
    if (ring.life <= 0) world.rings.splice(i, 1);
  }
  world.shake = Math.max(0, world.shake - dt * 40);
}

// One fixed step (dt = 1/60). Returns nothing; the main loop drains events.
export function updateWorld(world, input, dt) {
  world.time += dt;
  for (const key of Object.keys(world.effects)) {
    // A shield is a charge, not a timer: it lasts until it eats a hit.
    if (key === 'shield') continue;
    if (typeof world.effects[key] === 'number' && world.effects[key] > 0) {
      world.effects[key] = Math.max(0, world.effects[key] - dt);
    }
  }
  if (world.phase === PHASE_TITLE) {
    if (input.confirm) startGame(world);
    updateParticles(world, dt);
    return;
  }
  if (world.phase === PHASE_OVER) {
    if (world.time - world.overAt > 0.8 && input.confirm) startGame(world);
    updateParticles(world, dt);
    return;
  }

  // Combo decay.
  if (world.comboTimer > 0) {
    world.comboTimer -= dt;
    if (world.comboTimer <= 0) {
      world.combo = 0;
      world.multiplier = 1;
    }
  }

  // Wave flow: breather, then spawn the roster a few at a time, then wait
  // for the arena to clear before the next breather.
  if (world.waveState === 'breather') {
    world.breather -= dt;
    if (world.breather <= 0) startWave(world);
  } else if (world.waveState === 'spawning') {
    world.spawnTimer -= dt;
    if (world.roster.length > 0 && world.spawnTimer <= 0) {
      world.spawnTimer = 0.32;
      const n = Math.min(world.roster.length, world.surge ? 4 : 3);
      for (let i = 0; i < n; i++) {
        const type = world.roster.shift();
        world.enemies.push(spawnEnemy(world.rng, type, world.wave));
      }
    }
    if (world.roster.length === 0) world.waveState = 'fighting';
  } else if (world.waveState === 'fighting') {
    if (world.enemies.length === 0 && world.enemyBullets.length === 0) {
      world.score += WAVE_BONUS;
      addFloater(world, VIEW_W / 2, 120, `WAVE CLEAR +${WAVE_BONUS}`, COLORS.gold);
      world.waveState = 'breather';
      world.breather = WAVE_BREATHER;
    }
  }

  updatePlayer(world, input, dt);
  for (const e of [...world.enemies]) {
    updateEnemy(e, world.player, dt, (x, y, vx, vy) => {
      world.enemyBullets.push({ x, y, vx, vy, life: 6, grazed: false });
    });
  }
  updateBullets(world, dt);
  updateCollisions(world);
  updateParticles(world, dt);
}
