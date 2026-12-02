// NEON SURGE — canvas drawing. One file, one job: turn the world into a
// frame. It never changes the world; it only reads it. Every sprite is a
// vector shape drawn twice (a wide faint stroke, then a thin bright one),
// which reads as neon glow without any image asset or shadowBlur cost.
import { COLORS, COMBO_WINDOW, ENEMY_DEFS, PLAYER, POWER_DEFS, VIEW_H, VIEW_W } from './config.js';
import { PHASE_OVER, PHASE_PLAY, PHASE_TITLE, enemyColor } from './world.js';

function neonStroke(ctx, color, width) {
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
}

function tracePath(ctx, points) {
  ctx.beginPath();
  ctx.moveTo(points[0][0], points[0][1]);
  for (let i = 1; i < points.length; i++) ctx.lineTo(points[i][0], points[i][1]);
  ctx.closePath();
}

function drawShape(ctx, points, color, fill) {
  // Wide faint pass, then thin bright pass: the neon look, cheaply.
  tracePath(ctx, points);
  neonStroke(ctx, color, 7);
  ctx.globalAlpha = 0.25;
  ctx.stroke();
  ctx.globalAlpha = 1;
  if (fill) {
    ctx.fillStyle = fill;
    ctx.fill();
  }
  tracePath(ctx, points);
  neonStroke(ctx, color, 1.8);
  ctx.stroke();
}

function polyPoints(cx, cy, radius, sides, rot) {
  const pts = [];
  for (let i = 0; i < sides; i++) {
    const a = rot + (i / sides) * Math.PI * 2;
    pts.push([cx + Math.cos(a) * radius, cy + Math.sin(a) * radius]);
  }
  return pts;
}

function drawEnemy(ctx, e) {
  const color = enemyColor(e.type);
  const r = e.radius;
  const flash = e.flash > 0 ? '#ffffff' : color;
  if (e.type === 'drifter') {
    drawShape(ctx, polyPoints(e.x, e.y, r, 6, e.angle), flash, 'rgba(138,125,255,0.18)');
  } else if (e.type === 'chaser') {
    const a = Math.atan2(e.vy, e.vx);
    drawShape(ctx, [
      [e.x + Math.cos(a) * r, e.y + Math.sin(a) * r],
      [e.x + Math.cos(a + 2.5) * r * 0.85, e.y + Math.sin(a + 2.5) * r * 0.85],
      [e.x + Math.cos(a - 2.5) * r * 0.85, e.y + Math.sin(a - 2.5) * r * 0.85],
    ], flash, 'rgba(255,93,122,0.18)');
  } else if (e.type === 'spitter') {
    drawShape(ctx, polyPoints(e.x, e.y, r, 4, Math.PI / 4), flash, 'rgba(255,177,77,0.18)');
    ctx.beginPath();
    ctx.arc(e.x, e.y, r * 0.35, 0, Math.PI * 2);
    ctx.fillStyle = flash;
    ctx.fill();
  } else if (e.type === 'splitter' || e.type === 'mini') {
    drawShape(ctx, polyPoints(e.x, e.y, r, 4, e.angle), flash, 'rgba(93,242,255,0.18)');
    ctx.beginPath();
    ctx.moveTo(e.x - r * 0.5, e.y);
    ctx.lineTo(e.x + r * 0.5, e.y);
    ctx.moveTo(e.x, e.y - r * 0.5);
    ctx.lineTo(e.x, e.y + r * 0.5);
    neonStroke(ctx, flash, 1.8);
    ctx.stroke();
  } else if (e.type === 'orbiter') {
    ctx.beginPath();
    ctx.arc(e.x, e.y, r, 0, Math.PI * 2);
    neonStroke(ctx, flash, 7);
    ctx.globalAlpha = 0.25;
    ctx.stroke();
    ctx.globalAlpha = 1;
    ctx.beginPath();
    ctx.arc(e.x, e.y, r, 0, Math.PI * 2);
    neonStroke(ctx, flash, 1.8);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(e.x, e.y, r * 0.45, 0, Math.PI * 2);
    ctx.fillStyle = flash;
    ctx.fill();
  }
  // A second pip of health over the tougher enemies.
  if (ENEMY_DEFS[e.type].hp > 1) {
    ctx.fillStyle = e.hp >= 2 ? color : '#ffffff';
    ctx.beginPath();
    ctx.arc(e.x - 9, e.y - r - 9, 3.5, 0, Math.PI * 2);
    ctx.fill();
    if (e.hp >= 2) {
      ctx.beginPath();
      ctx.arc(e.x + 9, e.y - r - 9, 3.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  // A bright core inside every enemy: a filled centre reads at a glance,
  // where a bare outline looks like a wireframe doodle.
  ctx.beginPath();
  ctx.arc(e.x, e.y, Math.max(3, r * 0.3), 0, Math.PI * 2);
  ctx.fillStyle = flash;
  ctx.fill();
}

function drawPlayer(ctx, world) {
  const p = world.player;
  if (!p.alive) return;
  // Engine trail: a fading ribbon of past positions.
  const trail = p.trail;
  for (let i = 1; i < trail.length; i++) {
    const a = i / trail.length;
    ctx.beginPath();
    ctx.moveTo(trail[i - 1].x, trail[i - 1].y);
    ctx.lineTo(trail[i].x, trail[i].y);
    ctx.strokeStyle = `rgba(77,243,255,${(a * 0.5).toFixed(3)})`;
    ctx.lineWidth = 2 + a * 4;
    ctx.stroke();
  }
  // Blink while invulnerable; the blink itself says "you cannot be hit".
  if (p.invuln > 0 && Math.floor(world.time * 12) % 2 === 0) return;
  const a = p.angle;
  // A soft halo so the ship reads as the brightest thing in the arena.
  ctx.beginPath();
  ctx.arc(p.x, p.y, 30, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(77,243,255,0.07)';
  ctx.fill();
  // Engine flame: a flickering triangle behind the ship while it moves.
  const speed = Math.hypot(p.vx, p.vy);
  if (speed > 60 || p.dashTimer > 0) {
    const flick = 10 + Math.sin(world.time * 42) * 4 + (p.dashTimer > 0 ? 12 : 0);
    const bx = p.x + Math.cos(a + Math.PI) * 10;
    const by = p.y + Math.sin(a + Math.PI) * 10;
    const tip = [bx + Math.cos(a + Math.PI) * flick, by + Math.sin(a + Math.PI) * flick];
    const side1 = [bx + Math.cos(a + Math.PI / 2) * 6, by + Math.sin(a + Math.PI / 2) * 6];
    const side2 = [bx + Math.cos(a - Math.PI / 2) * 6, by + Math.sin(a - Math.PI / 2) * 6];
    drawShape(ctx, [tip, side1, side2], p.dashTimer > 0 ? '#ffffff' : '#ffb14d', 'rgba(255,177,77,0.35)');
  }
  // A proper dart ship, bigger than round 1's: nose, swept wings, notched
  // tail, and a white cockpit dot. Small ships vanish in a screenshot.
  const nose = [p.x + Math.cos(a) * 24, p.y + Math.sin(a) * 24];
  const left = [p.x + Math.cos(a + 2.45) * 18, p.y + Math.sin(a + 2.45) * 18];
  const back = [p.x + Math.cos(a + Math.PI) * 11, p.y + Math.sin(a + Math.PI) * 11];
  const right = [p.x + Math.cos(a - 2.45) * 18, p.y + Math.sin(a - 2.45) * 18];
  drawShape(ctx, [nose, left, back, right], COLORS.player, 'rgba(77,243,255,0.22)');
  ctx.beginPath();
  ctx.arc(p.x, p.y, 4, 0, Math.PI * 2);
  ctx.fillStyle = COLORS.playerCore;
  ctx.fill();
  // A shield ring while a shield charge is held.
  if (world.effects.shield > 0) {
    ctx.beginPath();
    ctx.arc(p.x, p.y, 26 + Math.sin(world.time * 5) * 2, 0, Math.PI * 2);
    neonStroke(ctx, '#5df2ff', 2);
    ctx.globalAlpha = 0.7;
    ctx.stroke();
    ctx.globalAlpha = 1;
  }
  // Dash ghost: a stretched echo while dashing.
  if (p.dashTimer > 0) {
    ctx.beginPath();
    ctx.arc(p.x - Math.cos(a) * 26, p.y - Math.sin(a) * 26, 12, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(77,243,255,0.4)';
    ctx.lineWidth = 2;
    ctx.stroke();
  }
}

function drawHud(ctx, world) {
  // A faint strip behind the top HUD so the score, lives and wave stay
  // readable over bright explosions and nebulae.
  const strip = ctx.createLinearGradient(0, 0, 0, 96);
  strip.addColorStop(0, 'rgba(7,3,18,0.72)');
  strip.addColorStop(1, 'rgba(7,3,18,0)');
  ctx.fillStyle = strip;
  ctx.fillRect(0, 0, VIEW_W, 96);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  // Score, dead centre at the top: the number the whole game is about.
  ctx.fillStyle = COLORS.dim;
  ctx.font = '700 13px "Segoe UI", system-ui, sans-serif';
  ctx.fillText('S C O R E', VIEW_W / 2, 26);
  ctx.fillStyle = COLORS.text;
  ctx.font = '800 38px "Segoe UI", system-ui, sans-serif';
  ctx.fillText(String(world.score).padStart(6, '0'), VIEW_W / 2, 60);
  ctx.fillStyle = COLORS.dim;
  ctx.font = '700 12px "Segoe UI", system-ui, sans-serif';
  ctx.fillText(`BEST ${String(Math.max(world.best, world.score)).padStart(6, '0')}`, VIEW_W / 2, 78);

  // Lives, top-left: little ships, one per life, plus a dash meter.
  ctx.textAlign = 'left';
  ctx.fillStyle = COLORS.dim;
  ctx.font = '700 13px "Segoe UI", system-ui, sans-serif';
  ctx.fillText('LIVES', 24, 26);
  for (let i = 0; i < world.lives; i++) {
    const x = 34 + i * 30;
    const y = 44;
    drawShape(ctx, [[x, y - 9], [x - 8, y + 7], [x, y + 2], [x + 8, y + 7]], COLORS.player, 'rgba(77,243,255,0.25)');
  }
  // Dash meter under the lives.
  const p = world.player;
  const dashReady = p.dashCooldown <= 0;
  const dashFrac = dashReady ? 1 : 1 - p.dashCooldown / PLAYER.dashCooldown;
  ctx.fillStyle = 'rgba(255,255,255,0.14)';
  ctx.fillRect(24, 62, 110, 7);
  ctx.fillStyle = world.effects.overdrive > 0 ? '#7dff8a' : dashReady ? COLORS.player : '#3a6a72';
  ctx.fillRect(24, 62, 110 * dashFrac, 7);
  ctx.fillStyle = COLORS.dim;
  ctx.font = '700 11px "Segoe UI", system-ui, sans-serif';
  ctx.fillText(dashReady ? 'DASH READY — SPACE / CLICK' : 'DASH CHARGING', 24, 86);

  // Wave, top-right, with the enemies still standing under it.
  ctx.textAlign = 'right';
  ctx.fillStyle = COLORS.dim;
  ctx.font = '700 13px "Segoe UI", system-ui, sans-serif';
  ctx.fillText('WAVE', VIEW_W - 24, 26);
  ctx.fillStyle = COLORS.text;
  ctx.font = '800 34px "Segoe UI", system-ui, sans-serif';
  ctx.fillText(world.surge ? `${world.wave} SURGE` : String(world.wave), VIEW_W - 24, 58);
  ctx.fillStyle = COLORS.dim;
  ctx.font = '700 12px "Segoe UI", system-ui, sans-serif';
  const remaining = world.enemies.length + world.roster.length;
  ctx.fillText(world.waveState === 'breather' ? 'GET READY' : `${remaining} HOSTILE${remaining === 1 ? '' : 'S'} LEFT`, VIEW_W - 24, 78);

  // Combo, under the score: the multiplier is the reward for staying alive.
  if (world.multiplier > 1) {
    ctx.textAlign = 'center';
    ctx.fillStyle = COLORS.gold;
    ctx.font = '800 22px "Segoe UI", system-ui, sans-serif';
    ctx.fillText(`COMBO x${world.multiplier}`, VIEW_W / 2, 108);
    ctx.fillStyle = 'rgba(255,225,77,0.35)';
    ctx.fillRect(VIEW_W / 2 - 50, 116, 100 * Math.max(0, world.comboTimer / COMBO_WINDOW), 4);
  }

  // Active power-ups, bottom-left, with their remaining seconds.
  ctx.textAlign = 'left';
  let py = VIEW_H - 24;
  for (const [kind, def] of Object.entries(POWER_DEFS)) {
    const left = kind === 'shield' ? world.effects.shield : world.effects[kind];
    if (left > 0) {
      ctx.fillStyle = def.color;
      ctx.font = '800 14px "Segoe UI", system-ui, sans-serif';
      ctx.fillText(kind === 'shield' ? `◆ ${def.label}` : `◆ ${def.label} ${Math.ceil(left)}s`, 24, py);
      py -= 22;
    }
  }
}

function drawBackground(ctx, world) {
  ctx.fillStyle = COLORS.bg;
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  // Nebula washes first, so the grid and stars sit on colour, not black.
  for (const n of world.nebulae) {
    const g = ctx.createRadialGradient(n.x, n.y, 0, n.x, n.y, n.r);
    g.addColorStop(0, n.color);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(n.x - n.r, n.y - n.r, n.r * 2, n.r * 2);
  }
  // Faint hex-grid floor, drifting slowly with time.
  ctx.strokeStyle = '#241447';
  ctx.lineWidth = 1;
  const step = 64;
  const off = (world.time * 6) % step;
  ctx.beginPath();
  for (let x = -step + off; x <= VIEW_W + step; x += step) {
    ctx.moveTo(x, 0);
    ctx.lineTo(x, VIEW_H);
  }
  for (let y = -step + off; y <= VIEW_H + step; y += step) {
    ctx.moveTo(0, y);
    ctx.lineTo(VIEW_W, y);
  }
  ctx.stroke();
  // Stars, twinkling, a few tinted so the sky is not one flat colour.
  for (const s of world.stars) {
    const a = 0.35 + 0.4 * Math.sin(world.time * 1.5 + s.tw);
    ctx.globalAlpha = a;
    ctx.fillStyle = s.tint;
    ctx.beginPath();
    ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  // A soft vignette so the arena's edges read as a boundary.
  const edge = ctx.createRadialGradient(VIEW_W / 2, VIEW_H / 2, 300, VIEW_W / 2, VIEW_H / 2, 760);
  edge.addColorStop(0, 'rgba(0,0,0,0)');
  edge.addColorStop(1, 'rgba(0,0,0,0.45)');
  ctx.fillStyle = edge;
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
}

function drawBanner(ctx, world) {
  if (!world.banner || world.time > world.banner.until) return;
  const alpha = Math.min(1, (world.banner.until - world.time) * 2);
  ctx.globalAlpha = alpha;
  ctx.textAlign = 'center';
  ctx.fillStyle = world.surge ? '#ff9df5' : COLORS.text;
  ctx.font = '800 52px "Segoe UI", system-ui, sans-serif';
  ctx.fillText(world.banner.text, VIEW_W / 2, VIEW_H / 2 - 60);
  ctx.fillStyle = COLORS.dim;
  ctx.font = '700 18px "Segoe UI", system-ui, sans-serif';
  ctx.fillText(world.banner.sub, VIEW_W / 2, VIEW_H / 2 - 28);
  ctx.globalAlpha = 1;
}

function drawTitle(ctx, world) {
  ctx.fillStyle = 'rgba(7,3,18,0.72)';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#4df3ff';
  ctx.font = '800 84px "Segoe UI", system-ui, sans-serif';
  ctx.fillText('NEON SURGE', VIEW_W / 2, 240);
  ctx.fillStyle = '#ff9df5';
  ctx.font = '800 26px "Segoe UI", system-ui, sans-serif';
  ctx.fillText('— DASH ARENA —', VIEW_W / 2, 282);
  ctx.fillStyle = COLORS.text;
  ctx.font = '400 20px "Segoe UI", system-ui, sans-serif';
  ctx.fillText('Steer with WASD or arrows. Your cannon fires on its own.', VIEW_W / 2, 350);
  ctx.fillText('SPACE or CLICK dashes straight through enemies — dash kills pay extra.', VIEW_W / 2, 382);
  ctx.fillText('Chain kills for a combo multiplier. Graze enemy fire for bonus points.', VIEW_W / 2, 414);
  ctx.fillText('Three lives. Survive the waves — every fifth wave is a SURGE.', VIEW_W / 2, 446);
  const blink = Math.floor(world.time * 2) % 2 === 0;
  if (blink) {
    ctx.fillStyle = COLORS.gold;
    ctx.font = '800 24px "Segoe UI", system-ui, sans-serif';
    ctx.fillText('PRESS ENTER OR CLICK TO START', VIEW_W / 2, 520);
  }
  if (world.best > 0) {
    ctx.fillStyle = COLORS.dim;
    ctx.font = '700 16px "Segoe UI", system-ui, sans-serif';
    ctx.fillText(`BEST SCORE ${world.best}`, VIEW_W / 2, 566);
  }
  ctx.fillStyle = COLORS.dim;
  ctx.font = '400 14px "Segoe UI", system-ui, sans-serif';
  ctx.fillText('M mutes · P pauses · an original arcade game, no coins, no ads', VIEW_W / 2, 680);
}

function drawGameOver(ctx, world) {
  ctx.fillStyle = 'rgba(7,3,18,0.78)';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ff5d7a';
  ctx.font = '800 64px "Segoe UI", system-ui, sans-serif';
  ctx.fillText('GAME OVER', VIEW_W / 2, 210);
  ctx.fillStyle = COLORS.text;
  ctx.font = '700 20px "Segoe UI", system-ui, sans-serif';
  ctx.fillText(world.deathCause || 'The arena got you', VIEW_W / 2, 252);
  ctx.fillStyle = COLORS.dim;
  ctx.font = '700 15px "Segoe UI", system-ui, sans-serif';
  ctx.fillText('FINAL SCORE', VIEW_W / 2, 320);
  ctx.fillStyle = COLORS.gold;
  ctx.font = '800 72px "Segoe UI", system-ui, sans-serif';
  ctx.fillText(String(world.score), VIEW_W / 2, 392);
  ctx.fillStyle = COLORS.text;
  ctx.font = '400 19px "Segoe UI", system-ui, sans-serif';
  ctx.fillText(`Wave ${world.wave}  ·  ${world.kills} kills  ·  ${world.dashKills} dash kills  ·  ${world.grazes} grazes`, VIEW_W / 2, 442);
  ctx.fillText(`Best ${world.best}`, VIEW_W / 2, 474);
  if (world.score >= world.best && world.score > 0) {
    ctx.fillStyle = COLORS.gold;
    ctx.font = '800 20px "Segoe UI", system-ui, sans-serif';
    ctx.fillText('★ NEW BEST ★', VIEW_W / 2, 512);
  }
  const blink = Math.floor(world.time * 2) % 2 === 0;
  if (blink && world.time - world.overAt > 0.8) {
    ctx.fillStyle = COLORS.text;
    ctx.font = '800 22px "Segoe UI", system-ui, sans-serif';
    ctx.fillText('PRESS ENTER OR CLICK TO PLAY AGAIN', VIEW_W / 2, 580);
  }
}

function drawPaused(ctx) {
  ctx.fillStyle = 'rgba(7,3,18,0.66)';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  ctx.textAlign = 'center';
  ctx.fillStyle = COLORS.text;
  ctx.font = '800 56px "Segoe UI", system-ui, sans-serif';
  ctx.fillText('PAUSED', VIEW_W / 2, VIEW_H / 2);
  ctx.fillStyle = COLORS.dim;
  ctx.font = '400 18px "Segoe UI", system-ui, sans-serif';
  ctx.fillText('Press P to resume', VIEW_W / 2, VIEW_H / 2 + 36);
}

export function drawWorld(ctx, world, paused) {
  ctx.save();
  if (world.shake > 0) {
    ctx.translate((Math.random() - 0.5) * world.shake, (Math.random() - 0.5) * world.shake);
  }
  drawBackground(ctx, world);

  // Pickups under the ships.
  for (const c of world.cores) {
    ctx.beginPath();
    ctx.arc(c.x, c.y, 6, 0, Math.PI * 2);
    ctx.fillStyle = COLORS.core;
    ctx.fill();
    ctx.beginPath();
    ctx.arc(c.x, c.y, 10 + Math.sin(world.time * 6) * 2, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(125,255,138,0.5)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }
  for (const pw of world.powers) {
    const def = POWER_DEFS[pw.kind];
    drawShape(ctx, polyPoints(pw.x, pw.y, 13, 4, Math.PI / 4), def.color, 'rgba(255,255,255,0.1)');
    ctx.fillStyle = def.color;
    ctx.font = '800 11px "Segoe UI", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(pw.kind[0].toUpperCase(), pw.x, pw.y + 4);
  }

  for (const e of world.enemies) drawEnemy(ctx, e);

  // Player bullets: bright dashes with a faint halo and a hot core.
  for (const b of world.bullets) {
    ctx.beginPath();
    ctx.moveTo(b.x - b.vx * 0.02, b.y - b.vy * 0.02);
    ctx.lineTo(b.x, b.y);
    ctx.strokeStyle = 'rgba(255,225,77,0.35)';
    ctx.lineWidth = 8;
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(b.x - b.vx * 0.02, b.y - b.vy * 0.02);
    ctx.lineTo(b.x, b.y);
    ctx.strokeStyle = COLORS.bullet;
    ctx.lineWidth = 4.5;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(b.x, b.y, 3.5, 0, Math.PI * 2);
    ctx.fillStyle = '#fff8c9';
    ctx.fill();
  }
  // Enemy orbs: pulsing red rings, easy to tell apart from your own fire.
  for (const b of world.enemyBullets) {
    ctx.beginPath();
    ctx.arc(b.x, b.y, 7 + Math.sin(world.time * 10) * 1.5, 0, Math.PI * 2);
    ctx.strokeStyle = COLORS.enemyBullet;
    ctx.lineWidth = 2.5;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(b.x, b.y, 3, 0, Math.PI * 2);
    ctx.fillStyle = COLORS.enemyBullet;
    ctx.fill();
  }

  drawPlayer(ctx, world);

  // Shockwave rings from kills, expanding and fading.
  for (const ring of world.rings) {
    const a = Math.max(0, ring.life / ring.maxLife);
    ctx.globalAlpha = a * 0.8;
    ctx.beginPath();
    ctx.arc(ring.x, ring.y, ring.r, 0, Math.PI * 2);
    ctx.strokeStyle = ring.color;
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.globalAlpha = a * 0.25;
    ctx.beginPath();
    ctx.arc(ring.x, ring.y, ring.r * 0.7, 0, Math.PI * 2);
    ctx.strokeStyle = ring.color;
    ctx.lineWidth = 7;
    ctx.stroke();
  }
  ctx.globalAlpha = 1;

  // Particles and floating score text.
  for (const pt of world.particles) {
    ctx.globalAlpha = Math.max(0, pt.life / pt.max);
    ctx.fillStyle = pt.color;
    ctx.fillRect(pt.x - pt.size / 2, pt.y - pt.size / 2, pt.size, pt.size);
  }
  ctx.globalAlpha = 1;
  ctx.textAlign = 'center';
  for (const f of world.floaters) {
    const a = Math.max(0, (f.until - world.time) / 0.9);
    ctx.globalAlpha = a;
    ctx.font = '800 17px "Segoe UI", system-ui, sans-serif';
    // A dark outline keeps the popup readable over bright explosions.
    ctx.strokeStyle = 'rgba(7,3,18,0.85)';
    ctx.lineWidth = 4;
    ctx.strokeText(f.text, f.x, f.y - (0.9 - (f.until - world.time)) * 30);
    ctx.fillStyle = f.color;
    ctx.fillText(f.text, f.x, f.y - (0.9 - (f.until - world.time)) * 30);
  }
  ctx.globalAlpha = 1;

  ctx.restore();

  if (world.phase === PHASE_PLAY) {
    drawHud(ctx, world);
    drawBanner(ctx, world);
    // First-wave hint, bottom centre, gone once the player moves.
    if (world.wave <= 1 && world.waveState === 'breather') {
      ctx.textAlign = 'center';
      ctx.fillStyle = COLORS.dim;
      ctx.font = '400 15px "Segoe UI", system-ui, sans-serif';
      ctx.fillText('WASD / arrows to steer · SPACE or click to dash through enemies', VIEW_W / 2, VIEW_H - 16);
    }
  }
  if (world.phase === PHASE_TITLE) drawTitle(ctx, world);
  if (world.phase === PHASE_OVER) drawGameOver(ctx, world);
  if (paused) drawPaused(ctx);
}
