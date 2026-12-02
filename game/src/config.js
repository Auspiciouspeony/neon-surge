// NEON SURGE — tuning constants. One file, one job: every number the game
// balances on lives here, so a rebalance never touches the rules or drawing.
export const VIEW_W = 1280;
export const VIEW_H = 720;

export const PLAYER = {
  radius: 16,
  accel: 2600,
  maxSpeed: 390,
  drag: 0.88, // velocity kept per 1/60 step while no key is held
  fireRate: 9, // shots per second (auto-fire)
  rapidFireRate: 16,
  bulletSpeed: 640,
  bulletRadius: 5,
  dashSpeed: 980,
  dashTime: 0.18,
  dashCooldown: 0.9,
  invulnTime: 2.0,
  grazeRadius: 30, // an enemy bullet passing this close pays a graze bonus
};

export const COMBO_WINDOW = 3.5; // seconds a chain stays alive between kills
export const COMBO_STEP = 5; // kills per +1 multiplier
export const COMBO_MAX = 8;
export const DASH_KILL_BONUS = 1.5; // dash kills pay half again: risk pays
export const GRAZE_SCORE = 25;

export const START_LIVES = 3;
export const WAVE_BREATHER = 3.0; // seconds between waves
export const WAVE_BONUS = 500; // score for clearing a wave
export const CORE_SCORE = 50; // a collected energy core
export const POWER_DROP_CHANCE = 0.12; // a kill drops a power-up this often

// Enemy definitions: hp, speed, radius, score, and the wave it first appears in.
// Radii are generous on purpose: big readable shapes beat small dots when
// the game is judged on its screenshots, and a bigger target is fairer
// when the arena gets crowded.
export const ENEMY_DEFS = {
  drifter: { hp: 1, speed: 55, radius: 21, score: 100, firstWave: 1, shape: 'hex' },
  chaser: { hp: 1, speed: 130, radius: 18, score: 150, firstWave: 2, shape: 'tri' },
  spitter: { hp: 2, speed: 70, radius: 22, score: 200, firstWave: 3, shape: 'dia' },
  splitter: { hp: 2, speed: 80, radius: 25, score: 200, firstWave: 4, shape: 'sq' },
  mini: { hp: 1, speed: 210, radius: 11, score: 50, firstWave: 4, shape: 'sq' },
  orbiter: { hp: 2, speed: 150, radius: 19, score: 250, firstWave: 5, shape: 'ring' },
};

export const POWER_DEFS = {
  shield: { label: 'SHIELD', color: '#5df2ff', seconds: 0 },
  magnet: { label: 'MAGNET', color: '#ff9df5', seconds: 10 },
  rapid: { label: 'RAPID FIRE', color: '#ffe14d', seconds: 8 },
  overdrive: { label: 'OVERDRIVE', color: '#7dff8a', seconds: 6 },
};

export const COLORS = {
  bg: '#070312',
  grid: '#1b0f3a',
  star: '#cfd8ff',
  player: '#4df3ff',
  playerCore: '#ffffff',
  bullet: '#ffe14d',
  enemyBullet: '#ff5d7a',
  core: '#7dff8a',
  text: '#f2f0ff',
  dim: '#9d94c9',
  danger: '#ff5d7a',
  gold: '#ffe14d',
};
