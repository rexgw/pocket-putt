// Run from the repo root: node test/portals.mjs. Checks map shapes and shows what each portal and jump does to the route.
import { World, DIRS } from '../js/physics.js'; import { LEVELS } from '../js/levels.js';
let bad = 0; const n = { short: 0, trap: 0, jumps: 0 };
LEVELS.forEach((L, i) => {
  const W = L.map[0].length; for (const g of [L.map, L.heights, L.upper, L.upperHeights]) if (g && (g.length !== L.map.length || g.some(r => r.length !== W))) { bad++; console.log('SHAPE', i + 1, L.name, g.map(r => r.length).join()); }
  const w = new World(L); w.field('pqk'); const out = [], tee = w.at(w.tee.x, w.tee.z, w.tee.y + .2).f;
  for (const [a, b] of ['pP', 'qQ', 'kK']) if (w.portals[a]) { if (!w.portals[b]?.dir) { bad++; console.log('NO EXIT', L.name, b); continue; } const f = w.portals[a].cell.f, t = w.portals[b].cell.f, d = f - t; out.push(`${a}: ${f > 1e5 ? 'only way' : (d > 0 ? 'saves ' : 'costs ') + Math.abs(d).toFixed(0)}`); d > 0 ? n.short++ : n.trap++; }
  const j = w.all.filter(a => a.ramp && w.cell(a.c + DIRS[a.ramp][0], a.r + DIRS[a.ramp][1], a.L)?.ch === '~').length; if (j) n.jumps++;
  w.field(); console.log(String(i + 1).padStart(2), L.name.padEnd(16), 'route', tee > 1e5 ? 'portal only' : tee.toFixed(0), '->', w.at(w.tee.x, w.tee.z, w.tee.y + .2).f.toFixed(0), '|', out.join(', ') || '-', j ? '| jump' : '');
});
console.log(n); if (bad) process.exit(1);
