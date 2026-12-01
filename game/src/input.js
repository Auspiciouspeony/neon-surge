// NEON SURGE — keyboard and mouse input. One file, one job: it turns raw
// browser events into one plain object the world reads each step
// ({mx, my, dash, mouseX, mouseY, mouseFresh, anyKey}), in the game's own
// 1280x720 coordinates, so the rules never touch the DOM.
import { VIEW_H, VIEW_W } from './config.js';

export function createInput(canvas) {
  const keys = new Set();
  const mouse = { x: VIEW_W / 2, y: VIEW_H / 2, down: false, movedAt: -10 };
  let dashQueued = false;
  let anyKeyQueued = false;
  let now = 0;

  const KEYMAP = {
    ArrowUp: 'up', KeyW: 'up',
    ArrowDown: 'down', KeyS: 'down',
    ArrowLeft: 'left', KeyA: 'left',
    ArrowRight: 'right', KeyD: 'right',
    Space: 'dash',
  };

  function toGameCoords(event) {
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((event.clientX - rect.left) / rect.width) * VIEW_W,
      y: ((event.clientY - rect.top) / rect.height) * VIEW_H,
    };
  }

  window.addEventListener('keydown', (event) => {
    const action = KEYMAP[event.code];
    if (action) {
      event.preventDefault();
      if (action === 'dash' && !event.repeat) dashQueued = true;
      keys.add(action);
    }
    if (event.code === 'Enter' || event.code === 'KeyM' || event.code === 'KeyP') {
      anyKeyQueued = true;
    }
    if (event.code === 'Enter') keys.add('confirm');
  });
  window.addEventListener('keyup', (event) => {
    const action = KEYMAP[event.code];
    if (action) keys.delete(action);
    if (event.code === 'Enter') keys.delete('confirm');
  });
  canvas.addEventListener('mousemove', (event) => {
    const p = toGameCoords(event);
    mouse.x = p.x;
    mouse.y = p.y;
    mouse.movedAt = now;
  });
  canvas.addEventListener('mousedown', (event) => {
    const p = toGameCoords(event);
    mouse.x = p.x;
    mouse.y = p.y;
    mouse.down = true;
    mouse.movedAt = now;
    if (event.button === 0) dashQueued = true;
    anyKeyQueued = true;
  });
  canvas.addEventListener('mouseup', () => {
    mouse.down = false;
  });
  canvas.addEventListener('contextmenu', (event) => event.preventDefault());

  return {
    // Read the current input for one step at time `t` (seconds since boot).
    // Dash and confirm are edge-triggered: reading them consumes the press.
    read(t) {
      now = t;
      const mx = (keys.has('right') ? 1 : 0) - (keys.has('left') ? 1 : 0);
      const my = (keys.has('down') ? 1 : 0) - (keys.has('up') ? 1 : 0);
      const out = {
        mx, my,
        dash: dashQueued,
        confirm: keys.has('confirm') || anyKeyQueued,
        mouseX: mouse.x,
        mouseY: mouse.y,
        // The mouse aims only while it has moved recently; otherwise the
        // ship auto-aims at the nearest enemy (keyboard-only play works).
        mouseFresh: t - mouse.movedAt < 2,
      };
      dashQueued = false;
      anyKeyQueued = false;
      return out;
    },
    // A scripted driver (the screenshot scenes) writes straight here.
    inject(partial) {
      if (partial.dash) dashQueued = true;
      if (partial.confirm) anyKeyQueued = true;
      if (partial.mouseX !== undefined) { mouse.x = partial.mouseX; mouse.y = partial.mouseY; mouse.movedAt = now; }
    },
  };
}
