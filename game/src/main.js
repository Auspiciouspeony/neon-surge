// NEON SURGE — boot and frame loop. One file, one job: wire the canvas, the
// input, the audio and the world together, run the fixed-step loop, and
// drive the screenshot scenes when `?shot=` is given.
//
// Play it: serve game/ with any static server and open index.html.
//   node serve.ts            (from the repository root)
// Screenshot scenes: index.html?shot=action|surge|over|title&seed=7
//   The scene plays the real rules forward, renders one frame, and sets
//   window.__shotReady so a screenshot driver knows the frame is ready.
import { VIEW_H, VIEW_W } from './config.js';
import { createInput } from './input.js';
import { createAudio } from './audio.js';
import { PHASE_OVER, PHASE_TITLE, createWorld, updateWorld } from './world.js';
import { drawWorld } from './render.js';
import { runShotScene } from './shots.js';

const STEP = 1 / 60;
const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
canvas.width = VIEW_W;
canvas.height = VIEW_H;

const params = new URLSearchParams(window.location.search);
const seedParam = Number(params.get('seed'));
const seed = Number.isFinite(seedParam) ? seedParam >>> 0 : (Date.now() % 2147483647);
const shotName = params.get('shot');

const audio = createAudio();
const input = createInput(canvas);
const world = shotName ? runShotScene(shotName, seed) : createWorld(seed);

// What the screenshot driver and the playtest read.
window.__neon = {
  world,
  get phase() { return world.phase; },
  get score() { return world.score; },
  get lives() { return world.lives; },
  get wave() { return world.wave; },
  get enemies() { return world.enemies.length; },
};

let paused = false;
let last = performance.now();
let acc = 0;
let muted = false;

function drainEvents() {
  for (const event of world.events.splice(0)) {
    if (event === 'shoot') audio.shoot();
    else if (event === 'explode') audio.explode();
    else if (event === 'dash') audio.dash();
    else if (event === 'hit') audio.hit();
    else if (event === 'power') audio.power();
    else if (event === 'core') audio.core();
    else if (event === 'graze') audio.graze();
    else if (event === 'wave') audio.wave();
    else if (event === 'gameover') audio.gameOver();
  }
}

function frame(now) {
  const elapsed = Math.min(0.25, (now - last) / 1000);
  last = now;
  acc += elapsed;
  while (acc >= STEP) {
    const inp = input.read(world.time);
    if (inp.confirm) audio.unlock();
    if (world.phase === PHASE_TITLE && inp.confirm) audio.unlock();
    updateWorld(world, inp, STEP);
    drainEvents();
    acc -= STEP;
  }
  drawWorld(ctx, world, paused);
  requestAnimationFrame(frame);
}

window.addEventListener('keydown', (event) => {
  if (event.code === 'KeyM') {
    muted = audio.toggleMute();
  }
  if (event.code === 'KeyP' && world.phase !== PHASE_TITLE && world.phase !== PHASE_OVER) {
    paused = !paused;
  }
});

if (shotName) {
  // A screenshot scene: render the settled frame once and say so.
  drawWorld(ctx, world, false);
  window.__shotReady = true;
} else {
  document.getElementById('status').textContent =
    'NEON SURGE: steer with WASD or arrows, dash with Space or click. Auto-fire is on.';
  requestAnimationFrame(frame);
}
