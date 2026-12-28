// Run from the repo root with Node 22 or newer: node test/bot.mjs
import { World, MAX_SPEED, R0 } from '../js/physics.js';
import { LEVELS } from '../js/levels.js';
const only = process.argv[2] ? process.argv[2].split(',').map(Number) : LEVELS.map((_, i) => i);
const N = +(process.argv[3] || 60), RUNS = +(process.argv[4] || 4);
const w0 = {};
function shot(w, start, t0, yaw, pw) { // returns end state
  w.t = t0; w.events.length = 0; const b = w.balls[0]; Object.assign(b, { r: R0, rT: R0, holed: false, flung: false, fx: {}, portalCd: 0 });
  b.p = start.slice(); b.inPlay = true; b.asleep = false; w.launch(b, yaw, MAX_SPEED * pw);
  let n = 0; while (!b.asleep && n++ < 240 * 14) w.step();
  const oob = !b.inPlay; const stuck = !b.asleep;
  return { holed: b.holed, oob, stuck, p: b.p.slice(), t: w.t, bad: b.p.some(Number.isNaN) };
}
const g = () => Math.sqrt(-2 * Math.log(Math.random())) * Math.cos(6.283 * Math.random());
for (const i of only) {
  const L = LEVELS[i], w = new World(L); w.addBall('b');
  if (L.map.some(r => r.length !== L.map[0].length)) { console.log('ROW WIDTH', i, L.name); continue; }
  const res = []; let stuck = 0, oobs = 0, shots = 0, bad = 0;
  for (let run = 0; run < RUNS; run++) {
    const b = w.balls[0]; w.place(b, w.tee.x, w.tee.y, w.tee.z); let p = b.p.slice(), t = Math.random() * 20, s = 0;
    while (s < 15) {
      const base = w.suggestYaw(p[0], p[2]), now = w.progress(p[0], p[2]); let best = null;
      const near = now < 2.5;
      for (let k = 0; k < N; k++) {
        const yaw = k % 3 ? base + g() * (k % 3 === 1 ? 0.15 : 0.7) : Math.random() * 6.283, pw = near ? Math.random() * 0.6 + 0.05 : Math.random();
        const r = shot(w, p, t, yaw, pw); shots++; if (r.stuck) stuck++; if (r.bad) bad++;
        const sc = r.holed ? -1 : r.oob ? now + 1.5 : w.progress(r.p[0], r.p[2]);
        if (!best || sc < best.sc) best = { sc, yaw, pw }; if (r.holed && k > N * .6) break;
      }
      // human error: ~2.5 degrees, 6% power
      const r = shot(w, p, t, best.yaw + g() * 0.045, Math.max(.03, Math.min(1, best.pw * (1 + g() * 0.06)))); s++;
      if (r.holed) break; if (r.oob) { s++; oobs++; } else if (!r.stuck) p = r.p; t = r.t + 3;
    }
    res.push(s);
  }
  console.log(String(i + 1).padStart(2), L.name.padEnd(16), 'par', L.par, 'avg', (res.reduce((a, b) => a + b) / RUNS).toFixed(1), res.join(','), 'field', w.cell(...Object.values((({ c, r }) => ({ c, r }))(w.at(w.tee.x, w.tee.z)))).f.toFixed(1), 'oob', oobs, 'stuck', stuck + '/' + shots, bad ? 'NAN!' : '');
}
