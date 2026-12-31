let ctx, noise;
export function unlock() { try { ctx ||= new (window.AudioContext || window.webkitAudioContext)(); ctx.resume(); } catch {} }
function tone(f, t = 0.12, { type = 'sine', to = f, v = 0.2, at = 0 } = {}) {
  if (!ctx || ctx.state !== 'running') return; const o = ctx.createOscillator(), g = ctx.createGain(), n = ctx.currentTime + at;
  o.type = type; o.frequency.setValueAtTime(f, n); o.frequency.exponentialRampToValueAtTime(Math.max(20, to), n + t);
  g.gain.setValueAtTime(v, n); g.gain.exponentialRampToValueAtTime(0.0005, n + t); o.connect(g).connect(ctx.destination); o.start(n); o.stop(n + t);
}
function hiss(t = 0.1, v = 0.2, f = 1500, to = f) {
  if (!ctx || ctx.state !== 'running') return;
  if (!noise) { noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate); const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; }
  const s = ctx.createBufferSource(), g = ctx.createGain(), q = ctx.createBiquadFilter(), n = ctx.currentTime; s.buffer = noise; s.loop = true; q.type = 'bandpass';
  q.frequency.setValueAtTime(f, n); q.frequency.exponentialRampToValueAtTime(to, n + t); g.gain.setValueAtTime(v, n); g.gain.exponentialRampToValueAtTime(0.0005, n + t); s.connect(q).connect(g).connect(ctx.destination); s.start(n); s.stop(n + t);
}
export const sfx = {
  putt: p => { tone(320 + 200 * p, 0.09, { type: 'triangle', to: 140, v: 0.2 + 0.2 * p }); hiss(0.05, 0.15 + 0.2 * p, 2400); },
  near: () => { tone(520, 0.16, { type: 'triangle', to: 440, v: 0.16 }); setTimeout(() => tone(400, 0.3, { type: 'triangle', to: 250, v: 0.16 }), 170); },
  lip: s => { const v = Math.min(0.2, s * 0.05); tone(900, 0.05, { type: 'triangle', to: 620, v }); },
  wall: s => { const v = Math.min(0.25, s * 0.02); tone(190, 0.07, { type: 'triangle', to: 110, v }); hiss(0.03, v * 0.7, 900); },
  bumper: () => tone(420, 0.2, { type: 'square', to: 900, v: 0.07 }),
  clack: s => tone(1500, 0.05, { type: 'triangle', to: 900, v: Math.min(0.3, 0.06 + s * 0.03) }),
  cup: () => [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.28, { type: 'triangle', v: 0.17, at: 0.07 * i })),
  pickup: () => [660, 990].forEach((f, i) => tone(f, 0.14, { type: 'square', v: 0.06, at: 0.07 * i })),
  use: () => tone(240, 0.4, { type: 'sawtooth', to: 960, v: 0.08 }),
  boom: () => { hiss(0.8, 0.6, 500, 60); tone(110, 0.7, { to: 28, v: 0.5 }); },
  oob: () => tone(420, 0.5, { type: 'triangle', to: 90, v: 0.15 }),
  portal: () => tone(300, 0.3, { to: 1300, v: 0.12 }),
  boost: () => hiss(0.4, 0.2, 500, 3500),
  fling: () => hiss(0.7, 0.35, 300, 1600),
  turn: () => tone(784, 0.16, { type: 'triangle', v: 0.1 }),
  tick: () => tone(1100, 0.05, { type: 'square', v: 0.05 }),
};
