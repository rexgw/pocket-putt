// Rolls balls at the hole at many speeds and offsets and prints what happens. Run from the repo root: node test/hole.mjs
import { World, R0, CUP_R } from '../js/physics.js';
const w = new World({ name: 'flat', par: 2, map: ['#########', '#########', '#########', '#########', '####C####', '#########', '#########', '#########', '####T####'] }); w.addBall('b'); const b = w.balls[0], C = w.cup;
export function roll(speed, off, fx = {}, r = R0) { // speed is the speed at the edge of the hole
  const p = [C.x + off, C.y + r, C.z + CUP_R + 0.25], path = []; Object.assign(b, { r, rT: r, holed: false, inPlay: true, asleep: false, still: 0, fx, flung: false, portalCd: 0, p, v: [0, 0, -speed] }); w.events.length = 0; let hang = false, n = 0;
  while (!b.asleep && n++ < 240 * 6) { w.step(); path.push([b.p[0] - C.x, b.p[2] - C.z, b.p[1] - C.y]); if (path.at(-1)[1] < 0.6 && Math.hypot(path.at(-1)[0], path.at(-1)[1]) > 1.4) break; }
  const dx = b.v[0], dz = b.v[2]; return { in: b.holed, turn: path.length > 60 ? Math.round(Math.abs(Math.atan2(path[Math.min(path.length - 1, 90)][0] - path[Math.min(path.length - 2, 70)][0], -(path[Math.min(path.length - 1, 90)][1] - path[Math.min(path.length - 2, 70)][1]))) * 57.3) : 0, path, n, lost: !b.inPlay };
}
if (process.argv[1]?.endsWith('hole.mjs')) {
  const offs = [0, 0.1, 0.2, 0.3, 0.4, 0.44, 0.5]; console.log('speed  ' + offs.map(o => String(o).padStart(6)).join('') + '   (offset from the middle; the hole is ' + CUP_R + ' wide each way)');
  for (const s of [0.8, 1.2, 1.6, 2, 2.5, 3, 3.5, 4, 4.5, 5, 6, 7, 9]) console.log(String(s).padEnd(7) + offs.map(o => { const r = roll(s, o); return (r.in ? 'in' : r.turn > 4 ? 'lip' + r.turn : Math.hypot(...r.path.at(-1).slice(0, 2)) < 1.3 ? 'short' : 'past').padStart(6); }).join(''));
}
