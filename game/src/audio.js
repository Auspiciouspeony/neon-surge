// NEON SURGE — synthesised sound effects. One file, one job: every sound is
// a small WebAudio oscillator/noise burst made at run time, so the game ships
// no audio files and stays silent (never crashes) where audio is unavailable.
export function createAudio() {
  let ctx = null;
  let muted = false;
  let noiseBuf = null;

  function ensure() {
    if (ctx) return ctx;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
      const len = Math.floor(ctx.sampleRate * 0.4);
      noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = noiseBuf.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    } catch {
      ctx = null;
    }
    return ctx;
  }

  function tone(freq, dur, type, vol, slideTo) {
    const c = ensure();
    if (!c || muted) return;
    try {
      const osc = c.createOscillator();
      const gain = c.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, c.currentTime);
      if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(1, slideTo), c.currentTime + dur);
      gain.gain.setValueAtTime(vol, c.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + dur);
      osc.connect(gain).connect(c.destination);
      osc.start();
      osc.stop(c.currentTime + dur + 0.02);
    } catch { /* a sound never breaks the game */ }
  }

  function noise(dur, vol, filterFreq) {
    const c = ensure();
    if (!c || muted || !noiseBuf) return;
    try {
      const src = c.createBufferSource();
      src.buffer = noiseBuf;
      const filter = c.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = filterFreq;
      const gain = c.createGain();
      gain.gain.setValueAtTime(vol, c.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + dur);
      src.connect(filter).connect(gain).connect(c.destination);
      src.start();
      src.stop(c.currentTime + dur + 0.02);
    } catch { /* a sound never breaks the game */ }
  }

  return {
    unlock() { ensure(); },
    toggleMute() { muted = !muted; return muted; },
    get muted() { return muted; },
    shoot() { tone(880, 0.06, 'square', 0.045, 440); },
    explode() { noise(0.28, 0.22, 900); tone(160, 0.22, 'sawtooth', 0.12, 40); },
    dash() { noise(0.16, 0.14, 2600); },
    hit() { noise(0.35, 0.3, 500); tone(220, 0.3, 'sawtooth', 0.16, 55); },
    power() { tone(523, 0.09, 'sine', 0.12); tone(784, 0.12, 'sine', 0.12, 784); },
    core() { tone(1318, 0.07, 'sine', 0.07, 1760); },
    graze() { tone(1567, 0.05, 'sine', 0.05); },
    wave() { tone(392, 0.12, 'triangle', 0.12); tone(587, 0.16, 'triangle', 0.12); },
    gameOver() { tone(392, 0.25, 'triangle', 0.14, 370); tone(311, 0.3, 'triangle', 0.14, 294); tone(233, 0.5, 'triangle', 0.14, 220); },
  };
}
