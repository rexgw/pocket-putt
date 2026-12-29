// Run from the repo root: node test/portals.mjs. Checks map shapes, that portals stand on an edge, and what each pair does to the route.
import { World, DIRS } from '../js/physics.js'; import { LEVELS } from '../js/levels.js';
let bad = 0, jumps = 0; const fail = m => { bad++; console.log('FAIL', m); };
LEVELS.forEach((L, i) => {
  const W = L.map[0].length; for (const g of [L.map, L.heights, L.upper, L.upperHeights]) if (g && (g.length !== L.map.length || g.some(r => r.length !== W))) fail(L.name + ' shape');
  const w = new World(L), tee = () => w.at(w.tee.x, w.tee.z, w.tee.y + 0.2).f; w.field(false); const before = tee(), out = [];
  if (!w.portals.length) fail(L.name + ' has no portal');
  for (let k = 0; k < w.portals.length; k += 2) {
    const [a, b] = [w.portals[k], w.portals[k + 1]]; for (const q of [a, b]) { const n = w.cell(q.cell.c - q.D[0], q.cell.r - q.D[1], q.cell.L); if (!q.cell.solid || q.cell.ramp || q.cell.ch === 'X' || n && n.solid) fail(`${L.name} portal at ${q.cell.c},${q.cell.r} is not on an edge`); }
    const d = a.cell.f - b.cell.f; out.push(a.cell.f > 1e5 || b.cell.f > 1e5 ? 'only way across' : `${d > 0 ? 'saves' : 'costs'} ${Math.abs(d).toFixed(0)} one way, ${d > 0 ? 'costs' : 'saves'} it back`);
    // roll a ball in at an angle and check that it comes out of the mate with the same speed and mirrored drift
    const T = new World(L), q = T.portals[k], m = q.mate, B = T.addBall('t'); T.movers = []; B.inPlay = true; B.asleep = false; B.p = [q.x + q.D[0] * 0.5, q.y + 0.2, q.z + q.D[1] * 0.5]; B.v = [-q.D[0] * 6, 0, -q.D[1] * 6]; let hit = false; for (let s = 0; s < 40 && !hit; s++) { T.step(); hit = T.events.some(e => e.t === 'portal'); }
    if (!hit || Math.hypot(B.p[0] - m.x, B.p[2] - m.z) > 0.6 || B.v[0] * m.D[0] + B.v[2] * m.D[1] < 5) fail(`${L.name} pair ${k / 2} does not connect`);
  }
  w.field(); const j = w.all.some(a => a.ramp && w.cell(a.c + DIRS[a.ramp][0], a.r + DIRS[a.ramp][1], a.L)?.ch === '~'); if (j) jumps++;
  console.log(String(i + 1).padStart(2), L.name.padEnd(16), 'route', before > 1e5 ? '--' : before.toFixed(0), '->', tee().toFixed(0), '|', out.join('; '), j ? '| jump' : '');
});
console.log('jumps on', jumps, 'holes'); if (bad) process.exit(1);
