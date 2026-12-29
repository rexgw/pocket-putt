// Run from the repo root with Node 22 or newer: node test/match.mjs
import { Game } from '../js/game.js'; import { World, MAX_SPEED } from '../js/physics.js';
// full tours with 1..8 random players using every power-up, checking invariants
const used = {}, count = {};
for (let m = 0; m < 6; m++) {
  const n = [1, 2, 3, 4, 6, 8][m]; const G = new Game((t, p, k) => { count[t] = (count[t] || 0) + 1; if (t === 'use') used[k] = (used[k] || 0) + 1; });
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
  for (const p of G.players) if (p.scores.length !== G.holes.length || p.scores.some(s => !(s >= 1 && s <= 12))) throw Error('bad score ' + p.scores);
  console.log(n, 'players', (sim / 60).toFixed(0) + ' min', 'longest gap', maxTurn.toFixed(0) + 's', G.ranking().map(p => p.name + ':' + G.total(p)).join(' '));
}
console.log(used, count);
{ // the bag holds five, and a sixth box is left on the course
  const G = new Game(); G.join('a', 'A'); G.join('b', 'B'); G.start(0); const p = G.players[0];
  for (let i = 0; i < 5; i++) G.give(p, { active: true }); const box = { active: true }; G.give(p, box);
  if (p.held.length !== 5 || !box.active) throw Error('bag limit is wrong: ' + p.held.length);
  console.log('bag limit ok');
}
