// Run from the repo root with Node 22 or newer: node test/match.mjs
import { Game } from '../js/game.js'; import { World, MAX_SPEED } from '../js/physics.js';
// full tours with 1..8 random players using every power-up, checking invariants
const used = {}, count = {};
for (let m = 0; m < 6; m++) {
  const n = [1, 2, 4, 6, 8, 12][m]; const G = new Game((t, p, k) => { count[t] = (count[t] || 0) + 1; if (t === 'use') used[k] = (used[k] || 0) + 1; });
  for (let i = 0; i < n; i++) G.join('p' + i, 'P' + i); G.start('all'); let sim = 0, turnT = 0, lastCur, maxTurn = 0;
  while (G.phase !== 'final') {
    G.update(1 / 30); sim += 1 / 30; if (sim > 60 * 60 * 6) throw Error('match never ends at hole ' + G.hi + G.phase);
    if (G.phase === 'aim' && G.canShoot) {
      for (const p of G.players) if (p.held.length && Math.random() < 0.1) G.use(p.id, 0);
      if (G.canShoot && Math.random() < 0.3) { G.aim(G.cur.id, (Math.random() - .5) * .5); G.shoot(G.cur.id, .15 + Math.random() * .75); turnT = sim; }
    }
    maxTurn = Math.max(maxTurn, sim - turnT);
    if (n > 3 && Math.random() < 0.0005) { const p = G.players[1]; p.connected ? G.leave(p.id) : G.join(p.id, p.name); }
    for (const p of G.players) if (p.ball.p.some(Number.isNaN)) throw Error('NaN');
  }
  for (const p of G.players) if (p.scores.length !== G.holes.length || p.scores.some(s => !(s >= 1 && s <= 12)) || p.points.length !== G.holes.length || p.points.some(v => !(v >= 0))) throw Error('bad score ' + p.scores);
  console.log(n, 'players', (sim / 60).toFixed(0) + ' min', 'longest gap', maxTurn.toFixed(0) + 's', G.ranking().map(p => p.name + ':' + G.total(p)).join(' '));
}
console.log(used, count);
{ // the bag holds five, and a sixth box is left on the course
  const G = new Game(); G.join('a', 'A'); G.join('b', 'B'); G.start(0); const p = G.players[0];
  for (let i = 0; i < 5; i++) G.give(p, { active: true }); const box = { active: true }; G.give(p, box);
  if (p.held.length !== 5 || !box.active) throw Error('bag limit is wrong: ' + p.held.length);
  console.log('bag limit ok');
}
{ // Power Shot: only the others, always double the normal maximum, whatever they pull
  const G = new Game(); G.join('a', 'A'); G.join('b', 'B'); G.start(0); while (!G.canShoot) G.update(1 / 60);
  const [a, b] = G.players; a.held = ['power']; G.use('a', 0); if (a.pending.power || !b.pending.power) throw Error('power shot hit the wrong player');
  G.shoot('a', 0.4); while (G.cur !== b || !G.canShoot) G.update(1 / 60);
  G.shoot('b', 0.1); const v = Math.hypot(b.ball.v[0], b.ball.v[2]); if (Math.abs(v - 38) > 0.01) throw Error('locked power is ' + v);
  console.log('power shot ok');
}
{ // Bomb: goes off after the ball stops, moves a rival in range, leaves its owner and distant balls alone
  const G = new Game((t, p, k) => { if (t === 'boom') G.hit = k.map(q => q.id); }); for (const i of 'abcd') G.join(i, i); G.start(0); while (!G.canShoot) G.update(1 / 60);
  const [a, b, c, d] = G.players, w = G.world; a.held = ['bomb']; G.use('a', 0); d.shield = true;
  for (const [p, x, z] of [[b, 1, 3.4], [c, 0, -5.2], [d, -1.2, 3.4]]) w.place(p.ball, x, 0, z);
  while (!G.canShoot) G.update(1 / 60);
  const at = c.ball.p.slice(); if (!G.shoot('a', 0.2)) throw Error('no shot'); let stopped = false, own;
  for (let i = 0; i < 1200 && !G.hit; i++) { G.update(1 / 60); if (G.bombs.length && !stopped) { stopped = true; own = a.ball.p.slice(); if (!a.ball.asleep) throw Error('armed while moving'); } }
  if (G.hit?.join() !== 'b') throw Error('blast hit ' + G.hit); if (d.shield) throw Error('shield not used');
  while (G.phase === 'roll') G.update(1 / 60); if (Math.hypot(a.ball.p[0] - own[0], a.ball.p[2] - own[2]) > 0.01) throw Error('owner moved'); if (Math.hypot(c.ball.p[0] - at[0], c.ball.p[2] - at[2]) > 0.01) throw Error('far ball moved');
  console.log('bomb ok');
}
{ // every power-up is equally likely
  const G = new Game(), n = {}; G.join('a', 'A'); G.join('b', 'B'); G.start(0); const p = G.players[0];
  for (let i = 0; i < 50000; i++) { p.held = []; G.give(p, { active: true }); n[p.held[0]] = (n[p.held[0]] || 0) + 1; }
  const v = Object.values(n); if (v.length !== 11 || Math.min(...v) < 4200 || Math.max(...v) > 4900) throw Error('uneven draw ' + JSON.stringify(n));
  console.log('equal draw ok');
}
{ // blasted balls end up farther from the bomb than they started, walls or not
  let lost = 0, worse = 0, n = 0, gain = 0; for (let h = 0; h < 24; h++) for (let k = 0; k < 12; k++) {
    const G = new Game(); G.join('a', 'A'); G.join('b', 'B'); G.start('all'); G.hi = h; G.startHole(); while (!G.canShoot) G.update(1 / 60);
    const w = G.world, t = w.tee, an = k * Math.PI / 6, x = t.x + Math.cos(an) * 1.3, z = t.z + Math.sin(an) * 1.3; if (!w.free(x, t.y, z, 0.2)) continue; const b = G.players[1].ball; w.place(b, x, t.y, z);
    const d0 = Math.hypot(b.p[0] - t.x, b.p[2] - t.z); G.explode({ x: t.x, y: t.y, z: t.z, owner: 'a' }); let out = false; for (let i = 0; i < 1500 && !w.settled(); i++) { w.step(); if (w.events.splice(0).some(e => e.t === 'oob')) { out = true; break; } }
    if (out) { lost++; continue; } const d = Math.hypot(b.p[0] - t.x, b.p[2] - t.z); n++; gain += d - d0; if (d < d0 - 0.1) worse++;
  }
  console.log(`blast: ${n} trials, average push ${(gain / n / 2).toFixed(1)} tiles, ended closer ${worse}, knocked off the course ${lost}`); if (worse > n * 0.05) throw Error('blasts bounce back');
}
{ // points: finishing pays by par, sabotage pays whoever caused it, most points wins
  const G = new Game(); for (let i = 0; i < 13; i++) { const p = G.join('p' + i, 'P' + i); if (!!p !== i < 12) throw Error('player limit'); }
  if (new Set(G.players.map(p => p.animal)).size !== 12 || new Set(G.players.map(p => p.color)).size !== 12) throw Error('characters repeat');
  G.start(0); while (!G.canShoot) G.update(1 / 60); const [a, b] = G.players; G.world.place(b.ball, 1, 0, 3);
  G.level.par === 2 || (() => { throw Error('par'); })(); a.strokes = 1; G.finish(a, 'cup'); if (G.total(a) !== 500) throw Error('ace'); a.points = []; a.strokes = 2; G.finish(a, 'cup'); if (G.total(a) !== 200) throw Error('par points'); a.points = []; a.strokes = 9; G.finish(a, 'cup'); if (G.total(a) !== 50) throw Error('sunk');
  G.explode({ x: 0.5, y: 0, z: 3, owner: 'p0' }); if (G.total(a) !== 100) throw Error('sabotage ' + G.total(a)); if (G.ranking()[0] !== a) throw Error('ranking');
  console.log('points ok');
}
{ // attacks: 50 for a hit, 100 in total if it sends the rival off, and no stroke for the victim
  const mk = () => { const G = new Game(); G.join('a', 'A'); G.join('b', 'B'); G.start(0); while (!G.canShoot) G.update(1 / 60); return G; }, off = (G, p) => { G.world.events.push({ t: 'oob', id: p.id, x: 0, y: 0, z: 0 }); G.update(1 / 60); };
  let G = mk(), [a, b] = G.players; G.world.place(b.ball, 1, 0, 3); G.explode({ x: 0.5, y: 0, z: 3, owner: 'a' }); if (G.total(a) !== 50) throw Error('hit'); off(G, b); if (G.total(a) !== 100 || b.strokes) throw Error('sent off ' + G.total(a) + ' ' + b.strokes); off(G, b); if (G.total(a) !== 100) throw Error('paid twice');
  G = mk(); [a, b] = G.players; b.held = ['stun']; G.use('b', 0); G.shoot('a', 0.3); off(G, a); if (G.total(b) !== 100 || a.strokes !== 2) throw Error('handicap ' + G.total(b));
  // a bump pays 10, and still 100 in total if it sends the rival off
  G = mk(); [a, b] = G.players; G.world.place(b.ball, a.ball.p[0], 0, a.ball.p[2] - 1.5); G.update(1 / 60); while (!G.canShoot) G.update(1 / 60); G.shoot('a', 0.4, -G.base); for (let i = 0; i < 120 && !G.total(a); i++) G.update(1 / 60); if (G.total(a) !== 10) throw Error('bump ' + G.total(a)); off(G, b); if (G.total(a) !== 100 || b.strokes) throw Error('bumped off ' + G.total(a));
  // COUNTDOWN: only on a rival who is aiming, and a shield stops it
  G = mk(); [a, b] = G.players; a.held = ['rush']; if (G.use('a', 0)) throw Error('rushed self'); b.held = ['rush', 'rush']; a.shield = true; G.use('b', 0); if (a.clock < 29) throw Error('shield'); G.use('b', 0); if (a.clock !== 5) throw Error('rush');
  let t = 0; while (!a.strokes) { G.update(1 / 60); t += 1 / 60; } if (G.phase !== 'wait') throw Error('no pause'); while (G.cur === a) G.update(1 / 60); if (Math.abs(t - 5) > 0.1 || a.strokes !== 1 || a.pending.rush || G.total(b) !== 50) throw Error('late ' + t); if (b.clock !== 30) throw Error('clock');
  for (t = 0; !b.done && t < 900; t += 1 / 30) G.update(1 / 30); if (b.strokes !== 12) throw Error('idle player');
  // a bomb that drops in goes off at the hole
  let at; G = new Game((e, B) => { if (e === 'boom') at = B; }); G.join('a', 'A'); G.join('b', 'B'); G.start(0); while (!G.canShoot) G.update(1 / 60); [a, b] = G.players; const c = G.world.cup; a.held = ['bomb']; G.use('a', 0); G.world.place(b.ball, c.x + 1, c.y, c.z + 1); G.world.place(a.ball, c.x, c.y, c.z + 0.9); G.update(1 / 60); while (!G.canShoot) G.update(1 / 60); G.shoot('a', 0.2, -G.base);
  for (let i = 0; i < 900 && !at; i++) G.update(1 / 60); if (!a.done || !at || Math.hypot(at.x - c.x, at.z - c.z) > 0.01 || G.total(a) < 550) throw Error('sunk bomb ' + a.done + G.total(a));
  console.log('attacks, clock and sunk bomb ok');
}
