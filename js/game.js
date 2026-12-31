// Match rules. No DOM and no networking, so it can be tested headless.
import { World, MAX_SPEED, R0, R_BIG, DT } from './physics.js';
import { LEVELS } from './levels.js';
import { POWERS } from './powers.js';

import { ANIMALS } from './animals.js';
// ---- points. Most points wins; ties go to whoever took fewer strokes.
// An attack that lands pays `hit`, and knocking a rival's ball with your own pays `bump`. If the rival goes off the course because of it, the attacker's total for that attack is `off`.
export const POINTS = { ace: 500, eagle: 400, birdie: 300, par: 200, bogey: 150, double: 100, sunk: 50, hit: 50, bump: 10, off: 100, missed: 100 };
export function finishWord(strokes, par) {
  const d = strokes - par; return strokes === 1 ? ['Hole in one', 'ace'] : d <= -2 ? ['Eagle', 'eagle'] : d === -1 ? ['Birdie', 'birdie'] : d === 0 ? ['Par', 'par'] : d === 1 ? ['Bogey', 'bogey'] : d === 2 ? ['Double bogey', 'double'] : ['Sunk it', 'sunk'];
}
export const FORCED = 2, FUSE = 1.6, BLAST = 7, RUSH = 5; // Power Shot multiple, bomb fuse in seconds, blast radius (a tile is 2), seconds left after a COUNTDOWN
export const LIMIT = 12, CLOCK = 30, MAX_HELD = 5, MAX_PLAYERS = 12;
const pick = a => a[Math.floor(Math.random() * a.length)];

export class Game {
  constructor(on = () => {}) {
    this.on = on; this.players = []; this.phase = 'lobby'; this.course = 0; this.holes = []; this.hi = 0;
    this.world = null; this.cur = null; this.yaw = this.base = 0; this.pull = 0; this.time = 0; this.bombs = []; this.acc = 0; this.log = [];
  }
  get level() { return this.holes[this.hi]; }
  get active() { return this.players.filter(p => p.connected); }
  player(id) { return this.players.find(p => p.id === id); }

  join(id, name) {
    let p = this.player(id);
    name = String(name || '').replace(/[<>&"']/g, '').trim().slice(0, 12) || 'Player';
    if (p) { p.connected = true; p.away = 0; p.name = name; this.on('players'); return p; }
    if (this.players.length >= MAX_PLAYERS) return null;
    const a = pick(ANIMALS.filter(a => !this.players.some(q => q.animal === a.id)));
    p = { id, name, animal: a.id, color: a.color, points: [], bonus: [], connected: true, away: 0, scores: [], held: [], pending: {}, strokes: 0, done: false, clock: CLOCK, shield: false };
    if (this.phase !== 'lobby') { // late joiner: missed holes count as par + 2 and pay like a double bogey
      p.points = this.holes.slice(0, this.hi).map(() => POINTS.missed);
      p.scores = this.holes.slice(0, this.hi).map(h => h.par + 2);
      if (this.world) p.ball = this.world.addBall(id);
      if (this.phase === 'holeEnd') { p.scores[this.hi] = this.level.par + 2; p.points[this.hi] = POINTS.missed; p.done = true; }
    }
    this.players.push(p); this.on('players'); return p;
  }
  leave(id) { const p = this.player(id); if (!p) return; p.connected = false; if (this.phase === 'lobby') this.players = this.players.filter(q => q !== p); this.on('players'); }
  choose(id, a) { const p = this.player(id), n = ANIMALS.find(q => q.id === a); if (!p || !n || this.phase !== 'lobby' || this.players.some(q => q !== p && q.animal === a)) return; p.animal = n.id; p.color = n.color; this.on('players'); }
  award(p, n, why) { if (!p) return; p.points[this.hi] = (p.points[this.hi] || 0) + n; p.bonus.push([why, n]); this.on('points', p, n, why); }
  // `o` landed an attack on p: pay now, and remember who did it in case the ball leaves the course
  attack(o, p, verb, n = POINTS.hit) { this.award(this.player(o), n, `${verb} ${p.name}`); p.ball.by = o; p.ball.paid = n; }
  leader() { return this.active[0]; }

  start(course) {
    if (!this.active.length) return false;
    this.players = this.active.slice();
    this.course = course; this.holes = LEVELS.filter(l => course === 'all' || l.set === course); this.hi = 0;
    for (const p of this.players) { p.scores = []; p.points = []; p.held = []; p.shield = false; }
    this.startHole(); return true;
  }
  startHole() {
    const w = this.world = new World(this.level); this.bombs = [];
    for (const p of this.players) Object.assign(p, { bonus: [], strokes: 0, done: false, pending: {}, clock: CLOCK, ball: w.addBall(p.id), result: null, away: 0 });
    const k = this.hi % this.players.length; this.order = [...this.players.slice(k), ...this.players.slice(0, k)].map(p => p.id);
    this.cur = null; this.phase = 'intro'; this.time = 0; this.on('hole');
  }
  toLobby() { this.phase = 'lobby'; this.world = null; this.cur = null; this.players = this.active.slice(); for (const p of this.players) { p.held = []; p.scores = []; p.points = []; } this.on('lobby'); }

  nextTurn() {
    const w = this.world;
    for (const p of this.players) if (!this.order.includes(p.id)) this.order.push(p.id);
    const left = this.players.filter(p => !p.done);
    if (!left.length || (this.active.length && !left.some(p => p.connected))) {
      for (const p of left) { p.done = true; p.strokes = LIMIT; p.result = 'away'; }
      return this.endHole();
    }
    // power-up boxes come back before every turn; a ball parked on one has to roll off first
    for (const x of w.boxes) if (!x.active) { x.active = true; for (const b of w.balls) if (b.inPlay && !b.holed && Math.hypot(b.p[0] - x.x, b.p[2] - x.z) < b.r + 0.55) x.blocked.add(b.id); }
    for (const T of w.tornadoes) T.turns--;
    w.tornadoes = w.tornadoes.filter(T => T.turns > 0);
    for (const b of w.balls) b.by = null, b.inPlay && !b.holed && (b.blasted = false, b.safe = [b.p[0], b.p[1] - b.r, b.p[2]]);
    if (this.cur) delete this.cur.pending.rush;
    const i = this.cur ? this.order.indexOf(this.cur.id) : -1;
    for (let k = 1; k <= this.order.length; k++) {
      const p = this.player(this.order[(i + k + this.order.length) % this.order.length]);
      if (p && !p.done && p.connected) { this.cur = p; break; }
      if (k === this.order.length) { this.phase = 'wait'; this.time = 0; return; }
    }
    const p = this.cur, b = p.ball;
    if (!b.inPlay) w.place(b, w.tee.x, w.tee.y, w.tee.z);
    this.look(w.suggestYaw(b.p[0], b.p[2], b.p[1])); this.pull = 0; this.phase = 'aim'; this.time = 0; p.away = 0; p.clock = CLOCK; // a fresh clock for every stroke
    this.on('turn', p);
  }
  look(yaw) { this.base = this.yaw = yaw; }
  // turn the camera (and the aim with it)
  aim(id, d) { if (this.phase === 'aim' && this.cur?.id === id && Number.isFinite(d)) this.look(this.base + Math.max(-1, Math.min(1, d))); }
  // slingshot: v is the pull length 0..1, a is the shot angle relative to the camera. Letting go at 0 puts the aim back.
  setPull(id, v, a = 0) { if (this.phase !== 'aim' || this.cur?.id !== id) return; this.pull = Math.max(0, Math.min(1, +v || 0)); if (this.pull >= 0.03 && this.cur.pending.power) this.pull = 1; this.yaw = this.base + (this.pull && Number.isFinite(a) ? a : 0); }
  get canShoot() { return this.phase === 'aim' && this.world.settled() && !this.bombs.length; }
  // what the arrow shows (and what a shot uses), stun wobble included
  get aimYaw() { const t = this.now || 0; return this.yaw + (this.cur?.pending.stun ? 0.34 * Math.sin(t * 2.3) + 0.17 * Math.sin(t * 4.1 + 1) : 0); }
  get aimPull() { const t = this.now || 0; return this.pull && this.cur?.pending.stun && !this.cur.pending.power ? Math.max(0.03, Math.min(1, this.pull * (1 + 0.35 * Math.sin(t * 5.3)))) : this.pull; }
  shoot(id, v, a = 0) {
    if (this.cur?.id !== id || !this.canShoot) return false;
    this.setPull(id, v, a); if (this.pull < 0.03) { this.pull = 0; return false; }
    const p = this.cur, b = p.ball, w = this.world, pow = Math.pow(this.aimPull, 1.25);
    const speed = p.pending.power ? MAX_SPEED * FORCED : 0.5 + (MAX_SPEED - 0.5) * pow;
    b.fx = p.pending; p.pending = {}; p.strokes++;
    for (const q of w.balls) q.flung = false;
    w.launch(b, this.aimYawFrom(b.fx), speed);
    this.phase = 'roll'; this.time = 0; this.pull = 0; this.bumped = new Set(); this.close = false; this.on('shot', p, pow); return true;
  }
  aimYawFrom(fx) { const t = this.now || 0; return this.yaw + (fx.stun ? 0.34 * Math.sin(t * 2.3) + 0.17 * Math.sin(t * 4.1 + 1) : 0); }

  give(p, box) {
    if (p.held.length >= MAX_HELD) return;
    box.active = false;
    const pool = Object.keys(POWERS).filter(k => this.players.length > 1 || POWERS[k].solo);
    const k = pick(pool); p.held.push(k); this.on('pickup', p, k, box);
  }
  // used against `p`: true means a shield soaked it up
  blocked(p) { if (!p.shield) return false; p.shield = false; this.on('blocked', p); return true; }
  use(id, slot) {
    const p = this.player(id), k = p?.held[slot], w = this.world; if (!k || !['aim', 'roll'].includes(this.phase)) return false;
    const others = this.players.filter(q => q !== p && !q.done), no = m => { this.on('refuse', p, m); return false; };
    const prog = q => w.progress(q.ball.p[0], q.ball.p[2], q.ball.p[1]);
    const onCourse = others.filter(q => q.ball.inPlay && !q.ball.holed);
    if (['ghost', 'magnet', 'bomb'].includes(k) && p.done) return no('You already finished this hole');
    if (['ghost', 'magnet', 'bomb'].includes(k) && p.pending[k] || k === 'bomb' && p.ball.fx.bomb && this.phase === 'roll' && this.cur === p) return no(`${POWERS[k].name} is already active`);
    if (k === 'swap' && !this.canShoot) return no('Wait for the balls to stop');
    if (k === 'swap' && !onCourse.length) return no('Nobody else is on the course yet');
    if (k === 'swap' && (p.done || !p.ball.inPlay)) return no('Your ball has to be on the course');
    if (['stun', 'size', 'ice', 'power'].includes(k) && !others.length) return no('Nobody left to use it on');
    if (k === 'shield' && p.shield) return no('Your shield is already up');
    const c = this.cur;
    if (k === 'rush') {
      if (c === p) return no('Save it for a rival\'s turn');
      if (this.phase !== 'aim' || !c.connected) return no('Wait until a rival is aiming');
      if (c.clock <= RUSH) return no(`${c.name} is almost out of time already`);
    }
    const hit = [];
    if (k === 'rush' && !this.blocked(c)) { c.clock = RUSH; c.pending.rush = id; hit.push(c); }
    if (['stun', 'size', 'ice', 'power'].includes(k)) for (const q of others) if (!this.blocked(q)) { q.pending[k] = id; hit.push(q); } // remembers who did it
    if (k === 'ghost' || k === 'magnet') p.pending[k] = true;
    if (k === 'shield') p.shield = true;
    if (k === 'tornado') {
      const free = w.spots.filter(s => !w.tornadoes.some(T => T.x === s.x && T.z === s.z)), s = pick(free.length ? free : w.spots);
      for (const b of w.balls) b.flung = false;
      w.tornadoes.push({ ...s, owner: id, turns: Math.max(2, this.players.filter(q => !q.done && q.connected).length + 1), shielded: i => this.blocked(this.player(i)) });
    }
    if (k === 'swap') {
      const open = onCourse.filter(q => !q.shield);
      if (!open.length) this.blocked(pick(onCourse));
      else {
        const q = pick(open), a = p.ball, b = q.ball, pa = a.p, pb = b.p; hit.push(q);
        a.p = [pb[0], pb[1] - b.r + a.r, pb[2]]; b.p = [pa[0], pa[1] - a.r + b.r, pa[2]];
        for (const c of [a, b]) { c.asleep = false; c.still = 0; c.safe = [c.p[0], c.p[1] - c.r, c.p[2]]; }
        if (this.cur) this.look(w.suggestYaw(this.cur.ball.p[0], this.cur.ball.p[2], this.cur.ball.p[1]));
      }
    }
    if (k === 'bomb') { if (this.phase === 'roll' && this.cur === p) p.ball.fx.bomb = true; else p.pending.bomb = true; } // used mid-roll, it arms the shot in progress
    p.held.splice(slot, 1); this.on('use', p, k, hit); return true;
  }
  explode(B) {
    const hit = [];
    for (const p of this.players) {
      const b = p.ball; if (p.id === B.owner || !b.inPlay || b.holed) continue;
      const dx = b.p[0] - B.x, dz = b.p[2] - B.z, d = Math.hypot(dx, dz) || 0.01; if (d > BLAST || Math.abs(b.p[1] - B.y) > 1.5 || this.blocked(p)) continue;
      const s = 11 * (1 - 0.65 * d / BLAST); hit.push(p); b.v = [dx / d * s, 1.8, dz / d * s]; b.asleep = false; b.still = 0; b.blasted = true;
    }
    this.on('boom', B, hit); for (const q of hit) this.attack(B.owner, q, 'Blasted');
  }

  finish(p, result) { p.done = true; p.result = result; if (result !== 'cup') { p.strokes = LIMIT; p.ball.inPlay = false; } p.pending = {}; let w = null; if (result === 'cup') { w = finishWord(p.strokes, this.level.par); this.award(p, POINTS[w[1]], w[0]); } this.on('done', p, result, w); }
  endHole() {
    for (const p of this.players) { p.scores[this.hi] = Math.min(LIMIT, p.strokes); p.points[this.hi] ||= 0; }
    this.phase = 'holeEnd'; this.time = 0; this.cur = null; this.on('holeEnd');
  }
  next() { if (this.phase !== 'holeEnd') return; if (++this.hi >= this.holes.length) { this.hi--; this.phase = 'final'; this.on('final'); } else this.startHole(); }
  total(p) { return p.points.reduce((a, b) => a + (b || 0), 0); }
  strokesOf(p) { return p.scores.reduce((a, b) => a + (b || 0), 0); }
  ranking() { return this.players.slice().sort((a, b) => this.total(b) - this.total(a) || this.strokesOf(a) - this.strokesOf(b)); }

  update(dt) {
    dt = Math.min(dt, 0.1); this.now = (this.now || 0) + dt; this.time += dt;
    const w = this.world; if (!w || this.phase === 'final' || this.phase === 'lobby') return;
    for (const p of this.players) p.ball.rT = p.pending.size || p.ball.fx.size ? R_BIG : R0;
    for (const B of this.bombs) B.fuse -= dt;
    for (const B of this.bombs.filter(B => B.fuse <= 0)) this.explode(B);
    this.bombs = this.bombs.filter(B => B.fuse > 0);
    this.acc += dt; while (this.acc >= DT) { w.step(DT); this.acc -= DT; }
    for (const e of w.events.splice(0)) {
      const p = e.id && this.player(e.id);
      if (e.t === 'box') { if (e.box.active) this.give(p, e.box); }
      else if (e.t === 'cup') { this.finish(p, 'cup'); }
      else if (e.t === 'near') { if (this.phase === 'roll' && p === this.cur && !this.close) { this.close = true; this.on('near', p, e.turn); } } // once per shot
      else if (e.t === 'oob') {
        const own = this.phase === 'roll' && p === this.cur; if (own) p.strokes++;
        // whoever caused it ends up with `off` points: a hit has already paid part of that, a handicap has paid nothing yet
        const due = new Map(); if (own) for (const k of ['power', 'stun', 'ice', 'size', 'rush']) if (p.ball.fx[k]) due.set(p.ball.fx[k], POINTS.off);
        if (p.ball.by) due.set(p.ball.by, POINTS.off - p.ball.paid);
        for (const [o, n] of due) this.award(this.player(o), n, `Sent ${p.name} off`);
        e.by = [...due.keys()].map(o => this.player(o)).filter(Boolean); p.ball.by = null;
        this.on('oob', p, own, e);
        w.place(p.ball, ...p.ball.safe); p.ball.flung = true;
      } else {
        if (e.t === 'fling' && e.owner) this.attack(e.owner, p, 'Flung');
        if (e.t === 'clack' && this.phase === 'roll' && e.s > 1.2 && e.ids.includes(this.cur.id)) { const q = this.player(e.ids.find(i => i !== this.cur.id)); if (q && !this.bumped.has(q.id)) { this.bumped.add(q.id); this.attack(this.cur.id, q, 'Bumped', POINTS.bump); } }
        this.on('fx', e);
      }
    }
    if (this.phase === 'intro' && this.time > 4.5) return this.nextTurn();
    if (this.phase === 'wait' && this.time > 1) return this.nextTurn();
    if (this.phase === 'aim') {
      const p = this.cur;
      if (p.done) return this.nextTurn();
      if (!p.connected) { p.away += dt; if (p.away > 12) this.nextTurn(); return; }
      if (!w.settled()) { if (this.time > 25) w.settle(); return; }
      if (!this.bombs.length) { p.clock -= dt; if (p.clock <= 0) { // too slow: it costs a stroke and the turn
        p.strokes++; if (p.pending.rush) this.award(this.player(p.pending.rush), POINTS.hit, `Timed out ${p.name}`); this.on('late', p);
        if (p.strokes >= LIMIT) this.finish(p, 'limit'); this.phase = 'wait'; this.time = -1; this.pull = 0; // a beat before the next player's clock starts
      } }
    }
    if (this.phase === 'roll' && this.time > 0.35 && (w.settled() || this.time > 16)) {
      if (!w.settled()) w.settle();
      const p = this.cur, b = p.ball;
      if (this.bombs.length) return;
      if (b.fx.bomb) { // the ball has stopped, or dropped in: now it is a bomb
        const c = w.cup, at = b.holed ? [c.x, c.y, c.z] : [b.p[0], b.p[1] - b.r, b.p[2]]; b.fx = {}; if (b.inPlay || b.holed) { this.bombs.push({ x: at[0], y: at[1], z: at[2], fuse: FUSE, owner: p.id }); this.time = 0; this.on('armed', p); return; }
      }
      b.fx = {};
      if (!p.done && p.strokes >= LIMIT) this.finish(p, 'limit');
      this.linger = (this.linger || 0) + dt; if (this.linger < (p.done ? 1.6 : 0.6)) return; this.linger = 0;
      this.nextTurn();
    }
    if (this.phase === 'holeEnd' && this.time > 9) this.next();
  }
}
