// Pure physics: no rendering, no DOM. Every solid is a convex polygon in a (U,V) plane extruded along W.
export const CELL = 2, STEP = 0.7, WALL = 0.5, SLAB = 0.24, BASE = -1.3, KILL_Y = -0.85;
export const R0 = 0.2, R_BIG = 0.42, CUP_R = 0.45, CUP_D = 0.75, G = 18, DT = 1 / 240;
export const MAX_SPEED = 19;
const FRICTION = { grass: 1.7, sand: 10, ice: 0.25, boost: 0.6 };
const DRAG = { grass: 0.3, sand: 1.2, ice: 0.05, boost: 0 };
export const DIRS = { N: [0, -1], S: [0, 1], E: [1, 0], W: [-1, 0] };
const RAMP = { '^': 'N', v: 'S', '>': 'E', '<': 'W' };
const BOOST = { U: 'N', D: 'S', R: 'E', L: 'W' };
const OPP = { N: 'S', S: 'N', E: 'W', W: 'E' };

export function prism(o, U, V, W, poly, w0, w1, kind, extra = {}) {
  let a = 0;
  for (let i = 0; i < poly.length; i++) { const p = poly[i], q = poly[(i + 1) % poly.length]; a += p[0] * q[1] - q[0] * p[1]; }
  if (a < 0) poly = poly.slice().reverse();
  const edges = poly.map((p, i) => {
    const q = poly[(i + 1) % poly.length], dx = q[0] - p[0], dy = q[1] - p[1], l = Math.hypot(dx, dy);
    return { x: p[0], y: p[1], dx: dx / l, dy: dy / l, l, nx: dy / l, ny: -dx / l };
  });
  const c = { o, U, V, W, poly, edges, w0, w1, kind, e: 0.6, ...extra };
  bound(c);
  return c;
}
export function corners(c) {
  const out = [];
  for (const w of [c.w0, c.w1]) for (const [u, v] of c.poly) out.push([0, 1, 2].map(i => c.o[i] + c.U[i] * u + c.V[i] * v + c.W[i] * w));
  return out;
}
function bound(c) {
  c.lo = [1e9, 1e9, 1e9]; c.hi = [-1e9, -1e9, -1e9];
  for (const p of corners(c)) for (let i = 0; i < 3; i++) { c.lo[i] = Math.min(c.lo[i], p[i]); c.hi[i] = Math.max(c.hi[i], p[i]); }
}
const X = [1, 0, 0], Y = [0, 1, 0], Z = [0, 0, 1];
const upright = (poly, y0, y1, kind, extra) => prism([0, 0, 0], X, Z, Y, poly, y0, y1, kind, extra);
const rect = (x0, x1, z0, z1) => [[x0, z0], [x1, z0], [x1, z1], [x0, z1]];

// signed distance + outward normal from point to prism; result in shared `hit`
const hit = { d: 0, x: 0, y: 0, z: 0 };
function closest(c, px, py, pz) {
  const rx = px - c.o[0], ry = py - c.o[1], rz = pz - c.o[2];
  const u = rx * c.U[0] + ry * c.U[1] + rz * c.U[2], v = rx * c.V[0] + ry * c.V[1] + rz * c.V[2], w = rx * c.W[0] + ry * c.W[1] + rz * c.W[2];
  let ms = -1e9, me = null;
  for (const e of c.edges) { const s = (u - e.x) * e.nx + (v - e.y) * e.ny; if (s > ms) { ms = s; me = e; } }
  let dw, nw;
  if (w - c.w1 > c.w0 - w) { dw = w - c.w1; nw = 1; } else { dw = c.w0 - w; nw = -1; }
  let nu = 0, nv = 0, n3 = 0, d;
  if (ms <= 0) {
    if (dw > ms) { d = dw; n3 = nw; } else { d = ms; nu = me.nx; nv = me.ny; }
  } else {
    let best = 1e9, bu = 0, bv = 0;
    for (const e of c.edges) {
      const t = Math.max(0, Math.min(e.l, (u - e.x) * e.dx + (v - e.y) * e.dy));
      const qu = u - e.x - e.dx * t, qv = v - e.y - e.dy * t, dd = qu * qu + qv * qv;
      if (dd < best) { best = dd; bu = qu; bv = qv; }
    }
    if (dw <= 0) { d = Math.sqrt(best) || 1e-9; nu = bu / d; nv = bv / d; }
    else { d = Math.sqrt(best + dw * dw); nu = bu / d; nv = bv / d; n3 = nw * dw / d; }
  }
  hit.d = d;
  hit.x = nu * c.U[0] + nv * c.V[0] + n3 * c.W[0];
  hit.y = nu * c.U[1] + nv * c.V[1] + n3 * c.W[1];
  hit.z = nu * c.U[2] + nv * c.V[2] + n3 * c.W[2];
}

export class World {
  constructor(level) {
    this.level = level; this.t = 0; this.balls = []; this.events = []; this.tornadoes = [];
    this.rows = level.map.length; this.cols = level.map[0].length;
    // layer 0 stands on the ground; layer 1 is an optional deck of thin slabs that balls can roll under
    this.layers = [[level.map, level.heights], [level.upper, level.upperHeights]].filter(l => l[0]).map(([map, hs], L) => map.map((row, r) => [...row].map((ch, c) => ({
      ch, c, r, L, x: this.cx(c), z: this.cz(r), h: STEP * (+(hs?.[r]?.[c] ?? 0) || 0),
      ramp: RAMP[ch], boost: BOOST[ch], solid: !'.~ '.includes(ch),
      mat: ch === 's' ? 'sand' : ch === 'i' ? 'ice' : BOOST[ch] ? 'boost' : 'grass',
    }))));
    this.cells = this.layers[0]; this.all = this.layers.flat(2);
    this.statics = []; this.movers = []; this.boxes = []; this.spots = []; this.portals = [];
    this.build(); this.field(false); for (const a of this.all) a.walk = a.next; this.field(); // `walk` ignores portals, so the opening aim never gives a shortcut away
  }
  cx(c) { return (c - (this.cols - 1) / 2) * CELL; }
  cz(r) { return (r - (this.rows - 1) / 2) * CELL; }
  cell(c, r, L = 0) { return this.layers[L]?.[r]?.[c]; }
  // the tile under a point: with stacked floors, the highest one that is not above the ball
  at(x, z, y = 1e9) {
    const c = Math.round(x / CELL + (this.cols - 1) / 2), r = Math.round(z / CELL + (this.rows - 1) / 2), u = this.cell(c, r, 1), a = this.cell(c, r);
    if (!u?.solid) return a;
    let h = u.h; if (u.ramp) { const D = DIRS[u.ramp]; h += STEP * (1 + (x - u.x) * D[0] + (z - u.z) * D[1]) / 2; }
    return y > h - 0.12 ? u : a;
  }

  merge(test, emit) {
    const used = new Set();
    for (const a of this.all) {
      if (!test(a) || used.has(a)) continue;
      const ok = b => b && test(b) && !used.has(b) && b.h === a.h;
      let c1 = a.c; while (ok(this.cell(c1 + 1, a.r, a.L))) c1++;
      let r1 = a.r;
      grow: for (;;) { for (let c = a.c; c <= c1; c++) if (!ok(this.cell(c, r1 + 1, a.L))) break grow; r1++; }
      for (let r = a.r; r <= r1; r++) for (let c = a.c; c <= c1; c++) used.add(this.cell(c, r, a.L));
      emit(a, this.cx(a.c) - 1, this.cx(c1) + 1, this.cz(a.r) - 1, this.cz(r1) + 1);
    }
  }
  build() {
    const S = this.statics, L = this.level, under = a => a.L ? a.h - SLAB : BASE;
    this.merge(a => a.solid && !a.ramp, (a, x0, x1, z0, z1) => S.push(upright(rect(x0, x1, z0, z1), under(a), a.h, 'floor', { e: 0.35, L: a.L })));
    this.merge(a => a.ch === 'X', (a, x0, x1, z0, z1) => S.push(upright(rect(x0, x1, z0, z1), a.h - 0.05, a.h + 1, 'obs', { block: true, L: a.L })));
    for (const a of this.all) {
      if (!a.solid) continue;
      if (a.ramp) {
        const [dx, dz] = DIRS[a.ramp];
        S.push(prism([a.x - dx, 0, a.z - dz], [dx, 0, dz], Y, [Math.abs(dz), 0, Math.abs(dx)], a.L ? [[0, a.h - SLAB], [2, a.h + STEP - SLAB], [2, a.h + STEP], [0, a.h]] : [[0, BASE], [2, BASE], [2, a.h + STEP], [0, a.h]], -1, 1, 'floor', { e: 0.35, L: a.L }));
      }
      const { x, z, h } = a, c = { 1: [[-1, -1], [1, -1], [-1, 1]], 2: [[-1, -1], [1, -1], [1, 1]], 3: [[1, -1], [1, 1], [-1, 1]], 4: [[-1, -1], [1, 1], [-1, 1]] }[a.ch];
      if (c) S.push(upright(c.map(p => [x + p[0], z + p[1]]), h - 0.05, h + WALL, 'wall', { wedge: true, L: a.L }));
      if (a.ch === 'o') S.push(upright(Array.from({ length: 16 }, (_, i) => [x + 0.55 * Math.cos(i * Math.PI / 8), z + 0.55 * Math.sin(i * Math.PI / 8)]), h - 0.05, h + 0.8, 'obs', { bumper: true, e: 1, L: a.L }));
      if (a.ch === 'T') this.tee = { x, y: h, z };
      if (a.ch === 'C') this.cup = { x, y: h, z };
      if (a.ch === 'B') this.boxes.push({ x, y: h, z, active: true, blocked: new Set() });
      if (a.ch === '!') this.spots.push({ x, y: h, z });
    }
    this.rails();
    (L.portals || []).forEach((pair, i) => {
      const ends = pair.map(([c, r, dir, fl = 0]) => { const a = this.cell(c, r, fl), [dx, dz] = DIRS[dir]; return { i, dir, D: [dx, dz], cell: a, x: a.x - dx, y: a.h, z: a.z - dz }; });
      ends[0].mate = ends[1]; ends[1].mate = ends[0]; this.portals.push(...ends);
      for (const q of ends) { const [dx, dz] = q.D, ax = Math.abs(dz), az = Math.abs(dx); S.push(upright(rect(q.x - ax - (dx > 0 ? 0.16 : 0), q.x + ax + (dx < 0 ? 0.16 : 0), q.z - az - (dz > 0 ? 0.16 : 0), q.z + az + (dz < 0 ? 0.16 : 0)), q.y - 0.05, q.y + 1.5, 'wall', { portal: true, L: q.cell.L })); }
    });
    for (const [c0, r0, c1, r1, h = 0] of L.fences || []) {
      const x0 = this.cx(c0) - 1, z0 = this.cz(r0) - 1, x1 = this.cx(c1) - 1, z1 = this.cz(r1) - 1, y = h * STEP;
      S.push(upright(rect(x0 - 0.12, x1 + 0.12, z0 - 0.12, z1 + 0.12), y - 0.05, y + WALL, 'wall', { fence: true, L: h >= 2 && L.upper ? 1 : 0 }));
    }
    for (const m of L.movers || []) this.addMover(m);
    this.moveAll();
  }
  rails() {
    // perimeter walls along every floor edge that faces plain void
    const T = 0.3, S = this.statics;
    const isVoid = (c, r, L) => { const b = this.cell(c, r, L); return !b || b.ch === '.'; };
    const edgeH = (b, d) => b.h + (b.ramp === d ? STEP : b.ramp && b.ramp !== OPP[d] ? STEP / 2 : 0);
    // no rail where another floor meets this edge at the same height, or where the deck overhangs on purpose
    const joined = (a, d) => this.layers.some((_, L) => { if (L === a.L) return false; const b = this.cell(a.c + DIRS[d][0], a.r + DIRS[d][1], L); return b?.solid && Math.abs(edgeH(b, OPP[d]) - edgeH(a, d)) < 0.05; });
    for (const d of ['N', 'S', 'E', 'W']) {
      const [dx, dz] = DIRS[d], ax = dz ? 1 : 0, az = dx ? 1 : 0;
      const need = a => a && a.solid && isVoid(a.c + dx, a.r + dz, a.L) && !joined(a, d);
      const foot = a => a.L ? a.h - SLAB : BASE;
      const flat = a => !a.ramp || a.ramp === d || OPP[a.ramp] === d;
      const top = a => a.h + (a.ramp === d ? STEP : 0);
      for (const a of this.all) {
        if (!need(a)) continue;
        if (!flat(a)) {
          const up = DIRS[a.ramp], o = [a.x - up[0] + dx, 0, a.z - up[1] + dz];
          S.push(prism(o, [up[0], 0, up[1]], Y, [dx, 0, dz], a.L ? [[0, a.h - SLAB], [2, a.h + STEP - SLAB], [2, a.h + STEP + WALL], [0, a.h + WALL]] : [[0, BASE], [2, BASE], [2, a.h + STEP + WALL], [0, a.h + WALL]], 0, T, 'wall', { L: a.L }));
          continue;
        }
        const same = b => need(b) && flat(b) && top(b) === top(a);
        if (same(this.cell(a.c - ax, a.r - az, a.L))) continue;
        let e = a, n; while (same(n = this.cell(e.c + ax, e.r + az, a.L))) e = n;
        const e0 = isVoid(a.c - ax + dx, a.r - az + dz, a.L) && isVoid(a.c - ax, a.r - az, a.L) ? T : 0, e1 = isVoid(e.c + ax + dx, e.r + az + dz, a.L) && isVoid(e.c + ax, e.r + az, a.L) ? T : 0;
        const p = ax ? rect(a.x - 1 - e0, e.x + 1 + e1, a.z + dz + (dz < 0 ? -T : 0), a.z + dz + (dz > 0 ? T : 0))
          : rect(a.x + dx + (dx < 0 ? -T : 0), a.x + dx + (dx > 0 ? T : 0), a.z - 1 - e0, e.z + 1 + e1);
        S.push(upright(p, a.L ? top(a) - SLAB : BASE, top(a) + WALL, 'wall', { L: a.L }));
      }
    }
  }
  addMover(m) {
    const cx = this.cx(m.c), cz = this.cz(m.r), y = (m.h || 0) * STEP, M = this.movers, om = 2 * Math.PI / m.period;
    const base = { mover: m, cx, cz, y, L: (m.h || 0) >= 2 && this.level.upper ? 1 : 0 };
    if (m.t === 'slide') M.push(upright(rect(-m.w / 2, m.w / 2, -m.d / 2, m.d / 2), y + 0.02, y + 1, 'obs', { ...base, om }));
    if (m.t === 'spin') for (let i = 0; i < (m.arms || 2); i++)
      M.push(upright(rect(0.0, m.len, -0.17, 0.17), y + 0.04, y + 0.62, 'obs', { ...base, om, a0: i * 2 * Math.PI / (m.arms || 2) }));
    if (m.t === 'mill') for (let i = 0; i < 4; i++) {
      const U = m.axis === 'x' ? [0, 0, 1] : X, W = m.axis === 'x' ? X : Z;
      M.push(prism([cx, y + 2.3, cz], U, Y, W, rect(0.1, 2.2, -0.32, 0.32), -0.14, 0.14, 'obs', { ...base, om, a0: i * Math.PI / 2, U0: U }));
    }
  }
  slidePos(m, t) { const s = Math.sin(2 * Math.PI * t / m.period + (m.phase || 0)) * m.amp; return m.axis === 'x' ? [s, 0] : [0, s]; }
  moveAll() {
    for (const c of this.movers) {
      const m = c.mover, a = c.om * this.t + (c.a0 || 0) + (m.phase || 0), ca = Math.cos(a), sa = Math.sin(a);
      if (m.t === 'slide') { const [x, z] = this.slidePos(m, this.t); c.o = [c.cx + x, 0, c.cz + z]; }
      else if (m.t === 'spin') { c.o = [c.cx, 0, c.cz]; c.U = [ca, 0, sa]; c.V = [-sa, 0, ca]; }
      else { const u = c.U0; c.U = [u[0] * ca, sa, u[2] * ca]; c.V = [-u[0] * sa, ca, -u[2] * sa]; }
      bound(c);
    }
  }
  surfVel(c, x, y, z) {
    const m = c.mover; if (!m) return [0, 0, 0];
    if (m.t === 'slide') { const v = Math.cos(c.om * this.t + (m.phase || 0)) * m.amp * c.om; return m.axis === 'x' ? [v, 0, 0] : [0, 0, v]; }
    if (m.t === 'spin') return [-c.om * (z - c.cz), 0, c.om * (x - c.cx)];
    const u = c.U0, l = (x - c.cx) * u[0] + (z - c.cz) * u[2], dy = y - c.y - 2.3;
    return [-c.om * dy * u[0], c.om * l, -c.om * dy * u[2]];
  }

  // walking distance to the cup, used for the default aim, "who is leading", and the test bot
  field(portals = true) {
    const all = this.all, pass = a => a && a.solid && a.ch !== 'X';
    const edge = (a, d) => a.ch === '~' ? null : a.ramp ? a.h + (a.ramp === d ? STEP : OPP[a.ramp] === d ? 0 : STEP / 2) : a.h;
    const cost = a => a.ch === '~' ? 2.5 : a.ch === 'o' ? 2 : 1;
    const fenced = (a, d) => (this.level.fences || []).some(([c0, r0, c1, r1, h = 0]) => Math.abs(h * STEP - a.h) < 0.4 && (c0 === c1
      ? (d === 'E' && a.c === c0 - 1 || d === 'W' && a.c === c0) && a.r >= r0 && a.r < r1
      : (d === 'S' && a.r === r0 - 1 || d === 'N' && a.r === r0) && a.c >= c0 && a.c < c1));
    const can = (a, d) => {
      if (fenced(a, d)) return null;
      const c = a.c + DIRS[d][0], r = a.r + DIRS[d][1], ea = edge(a, d);
      for (let L = this.layers.length - 1; L >= 0; L--) {
        const b = this.cell(c, r, L); if (!b?.solid) continue;
        const eb = edge(b, OPP[d]);
        if (ea !== null && eb !== null && ea < eb - 0.05) { if (L && b.h - a.h > 1) continue; return null; }
        const own = this.cell(c, r, a.L); if (b.L !== a.L && (!own || own.ch === '.') && Math.abs(ea - eb) > 0.05) return null; // a rail is in the way
        return pass(b) ? b : null;
      }
      return null;
    };
    for (const a of all) {
      a.f = a.ch === 'C' ? 0 : 1e6; a.next = null; a.nb = []; if (!pass(a)) continue;
      const nb = {}; for (const d of 'NSEW') { nb[d] = can(a, d); if (nb[d]) a.nb.push([nb[d], cost(nb[d])]); }
      if (!a.ramp && a.ch !== '~') for (const [p, q] of ['NE', 'NW', 'SE', 'SW']) {
        const flat = b => b && b.solid && !b.ramp && b.L === a.L && b.h === a.h && pass(b);
        if (!flat(nb[p]) || !flat(nb[q])) continue; const b = can(nb[p], q);
        if (flat(b) && can(nb[q], p) === b) a.nb.push([b, 1.42]);
      }
      // a ramp that points at a gap: the landing is the first floor in line that is not higher than the lip
      if (a.ramp) { const [dx, dz] = DIRS[a.ramp], lip = a.h + STEP; if (this.cell(a.c + dx, a.r + dz, a.L)?.ch === '~') for (let i = 2; i < 6; i++) { const b = this.layers.map((_, L) => this.cell(a.c + dx * i, a.r + dz * i, L)).reverse().find(b => b?.solid && b.h <= lip + 0.05); if (b && pass(b)) { a.nb.push([b, 1 + i * 0.6, true]); break; } } }
      if (portals) for (const q of this.portals) if (q.cell === a) a.nb.push([q.mate.cell, 0.5, q]);
    }
    for (let ch = true, n = 0; ch && n < 600; n++) { ch = false; for (const a of all) for (const [b, k] of a.nb) if (b.f + k < a.f - 1e-6) { a.f = b.f + k; a.next = b; ch = true; } }
  }
  progress(x, z, y) {
    const a = this.at(x, z, y); if (!a || a.f >= 1e6) return 1e6;
    let best = a.f + Math.hypot(a.x - x, a.z - z) / CELL;
    for (const [b, , warp] of a.nb) { if (warp || b.f > a.f) continue; const d = Math.hypot(b.x - x, b.z - z) / CELL; if (d < 1.45) best = Math.min(best, b.f + d); }
    return best;
  }
  suggestYaw(x, z, y) {
    let a = this.at(x, z, y), n = a;
    for (let i = 0; i < 3 && (n?.walk || n?.next); i++) { const go = n.walk || n.next; const w = n.nb.find(e => e[2]?.D && e[0] === go && !n.walk)?.[2]; if (w) return Math.atan2(w.x - x, -(w.z - z)); const d0 = [go.c - n.c, go.r - n.r]; n = go; const g2 = n.walk || n.next; if (g2 && (g2.c - n.c !== d0[0] || g2.r - n.r !== d0[1])) break; }
    if (!n || n === a) return this.cup ? Math.atan2(this.cup.x - x, -(this.cup.z - z)) : 0;
    return Math.atan2(n.x - x, -(n.z - z));
  }

  addBall(id) {
    const b = { id, p: [0, 0, 0], v: [0, 0, 0], r: R0, rT: R0, asleep: true, still: 0, ground: false, inPlay: false, holed: false, safe: null, fx: {}, flung: false, portalCd: 0 };
    this.balls.push(b); return b;
  }
  free(x, y, z, r, self) {
    const a = this.at(x, z, y + r); if (!a || !a.solid) return false;
    for (const c of this.statics) if (c.kind !== 'floor') { closest(c, x, y + r, z); if (hit.d < r + 0.02) return false; }
    for (const b of this.balls) if (b !== self && b.inPlay && !b.holed && Math.hypot(b.p[0] - x, b.p[2] - z) < b.r + r + 0.03) return false;
    return Math.abs(x - a.x) < 1 - r * 0.4 && Math.abs(z - a.z) < 1 - r * 0.4;
  }
  place(b, x, y, z) {
    b.lip = null;
    let done = false;
    for (let ring = 0; ring < 7 && !done; ring++) for (let k = 0; k < (ring ? 8 : 1) && !done; k++) {
      const a = k * Math.PI / 4 + Math.PI / 2, px = x + Math.cos(a) * ring * 0.25, pz = z + Math.sin(a) * ring * 0.25;
      const cy = this.at(px, pz, y + b.r); if (ring && (!cy || Math.abs(cy.h - y) > 0.05)) continue;
      if (this.free(px, y, pz, b.r, b)) { b.p = [px, y + b.r, pz]; done = true; }
    }
    if (!done) b.p = [x, y + b.r + 0.5, z];
    b.v = [0, 0, 0]; b.inPlay = true; b.asleep = false; b.still = 0; b.safe = [b.p[0], b.p[1] - b.r, b.p[2]];
  }
  launch(b, yaw, speed) {
    b.v = [Math.sin(yaw) * speed, 0, -Math.cos(yaw) * speed]; b.asleep = false; b.still = 0; b.flung = b.blasted = false;
  }
  settled() { return this.balls.every(b => !b.inPlay || b.holed || b.asleep); }
  settle() { for (const b of this.balls) if (b.inPlay && !b.holed) { b.asleep = true; b.v = [0, 0, 0]; } }

  step(dt = DT) {
    this.t += dt;
    if (this.movers.length) this.moveAll();
    for (const b of this.balls) if (b.inPlay && !b.holed) this.stepBall(b, dt);
    this.pairs();
  }
  // through the front of one ring and out of the front of the other, with speed and angle carried over
  warp(b) {
    const p = b.p, v = b.v;
    for (const q of this.portals) {
      const rx = p[0] - q.x, rz = p[2] - q.z, [dx, dz] = q.D, front = rx * dx + rz * dz, into = -(v[0] * dx + v[2] * dz); if (front > b.r + 0.06 || front < -0.3 || into <= 0) continue;
      const side = rx * dz - rz * dx, up = p[1] - q.y; if (Math.abs(side) > 0.76 || up < -0.1 || up > 1.5) continue;
      const m = q.mate, [ex, ez] = m.D, sv = v[0] * dz - v[2] * dx, o = b.r + 0.08, k = Math.max(b.r - 0.76, Math.min(0.76 - b.r, side));
      this.events.push({ t: 'portal', id: b.id, x: q.x, y: q.y + 0.7, z: q.z }, { t: 'portal', x: m.x, y: m.y + 0.7, z: m.z });
      p[0] = m.x + ex * o - ez * k; p[2] = m.z + ez * o + ex * k; p[1] = m.y + Math.max(b.r, up); v[0] = ex * into - ez * sv; v[2] = ez * into + ex * sv; b.portalCd = 0.1; b.still = 0; return true;
    }
  }
  stepBall(b, dt) {
    if (Math.abs(b.rT - b.r) > 1e-4) { const d = Math.max(-0.5 * dt, Math.min(0.5 * dt, b.rT - b.r)); b.r += d; if (d > 0) b.p[1] += d; b.asleep = false; b.still = 0; }
    const p = b.p, v = b.v, r = b.r, ghost = b.fx.ghost;
    for (const T of this.tornadoes) this.tornado(b, T);
    if (b.asleep) {
      for (const c of this.movers) if (!ghost && this.near(c, p, r)) { closest(c, p[0], p[1], p[2]); if (hit.d < r) { b.asleep = false; b.still = 0; break; } }
      if (b.asleep) return;
    }
    if (b.portalCd > 0) b.portalCd -= dt;
    v[1] -= G * dt;
    p[0] += v[0] * dt; p[1] += v[1] * dt; p[2] += v[2] * dt;
    if (this.portals.length && b.portalCd <= 0) this.warp(b);
    b.ground = false; let gn = null, moverTouch = false;
    // over the hole there is no floor, only the rim, the side walls and gravity
    const C = this.cup, open = Math.hypot(p[0] - C.x, p[2] - C.z) < CUP_R && p[1] > C.y - 0.7 && p[1] < C.y + r + 0.1;
    const cand = []; for (const L of [this.statics, this.movers]) for (const c of L) if (!(ghost && c.kind === 'obs') && !(open && c.kind === 'floor') && this.near(c, p, r + 0.05)) cand.push(c);
    for (let k = 0; k < 6; k++) {
      let best = null, d = r - 1e-6, nx, ny, nz;
      for (const c of cand) { closest(c, p[0], p[1], p[2]); if (hit.d < d) { d = hit.d; best = c; nx = hit.x; ny = hit.y; nz = hit.z; } }
      if (!best) break;
      p[0] += nx * (r - d); p[1] += ny * (r - d); p[2] += nz * (r - d);
      const s = this.surfVel(best, p[0] - nx * r, p[1] - ny * r, p[2] - nz * r);
      const vn = (v[0] - s[0]) * nx + (v[1] - s[1]) * ny + (v[2] - s[2]) * nz;
      if (best.mover) moverTouch = true;
      if (vn < 0) {
        let e = best.e; if (ny > 0.5 && vn > -1.3) e = 0; if (b.blasted && (ny < 0.5 || best.kind !== 'floor') && !best.bumper) e = 0; // a blasted ball thuds into walls instead of bouncing back
        let j = -(1 + e) * vn; if (best.bumper && ny < 0.5) j = -vn + Math.max(7, -vn * 0.9);
        v[0] += j * nx; v[1] += j * ny; v[2] += j * nz;
        if (vn < -1 && ny < 0.6) this.events.push({ t: best.bumper ? 'bumper' : 'wall', s: -vn, x: p[0], y: p[1], z: p[2], ref: best });
        else if (vn < -2.5) this.events.push({ t: 'land', s: -vn, x: p[0], y: p[1], z: p[2] });
      }
      if (ny > 0.5) { b.ground = true; if (!gn || ny < gn[1]) gn = [nx, ny, nz]; }
    }
    if (b.lip && !open) { const D = Math.hypot(p[0] - C.x, p[2] - C.z); if (D > CUP_R + 0.2) { const [x, z] = b.lip, c = (x * v[0] + z * v[2]) / (Math.hypot(x, z) * Math.hypot(v[0], v[2]) || 1); b.lip = null; this.events.push({ t: 'near', id: b.id, turn: Math.acos(Math.max(-1, Math.min(1, c))) * 57.3 }); } }
    if (open) { b.lip ||= [v[0], v[2]]; const n = this.rim(b); if (n && n[1] > 0.5) { b.ground = true; gn = n; } if (b.holed) return; }
    const cell = this.at(p[0], p[2], p[1] - r + 0.05);
    if (b.ground) {
      const m = cell?.mat || 'grass', slick = b.fx.ice, sp = Math.hypot(v[0], v[1], v[2]);
      const mu = slick ? 0.35 : FRICTION[m], dr = slick ? 0.04 : DRAG[m];
      const slope = G * gn[1] * Math.sqrt(Math.max(0, 1 - gn[1] * gn[1]));
      if (cell?.boost) { const D = DIRS[cell.boost], along = v[0] * D[0] + v[2] * D[1]; if (along < 15) { v[0] += D[0] * 45 * dt; v[2] += D[1] * 45 * dt; } if (!b.boosting) { b.boosting = true; this.events.push({ t: 'boost', x: p[0], y: p[1], z: p[2] }); } } else b.boosting = false;
      if (sp > 1e-6) { const k = Math.max(0, 1 - (mu * dt + dr * sp * dt) / sp); v[0] *= k; v[1] *= k; v[2] *= k; }
      if (sp < 0.14 && slope < mu + 0.4 && !cell?.boost && !moverTouch) { b.still += dt; if (b.still > 0.18) { b.asleep = true; v[0] = v[1] = v[2] = 0; } } else b.still = 0;
      if (b.fx.magnet) this.magnet(b, dt);
    } else b.still = 0;
    for (const x of this.boxes) {
      const near = Math.hypot(p[0] - x.x, p[2] - x.z) < r + 0.5 && p[1] - x.y > -0.3 && p[1] - x.y < 1.1;
      if (!near) x.blocked.delete(b.id); else if (x.active && !x.blocked.has(b.id)) this.events.push({ t: 'box', box: x, id: b.id });
    }
    if (p[1] < KILL_Y) { this.events.push({ t: 'oob', id: b.id, x: p[0], z: p[2] }); b.asleep = true; b.v = [0, 0, 0]; b.inPlay = false; }
  }
  near(c, p, r) { return p[0] + r > c.lo[0] && p[0] - r < c.hi[0] && p[1] + r > c.lo[1] && p[1] - r < c.hi[1] && p[2] + r > c.lo[2] && p[2] - r < c.hi[2]; }
  // The ball touches the nearest point of the rim, or the side wall once its middle is below the edge. A slow ball tips in,
  // a fast one clips the far edge and hops out, and an off-centre one curls round the lip.
  rim(b) {
    const C = this.cup, p = b.p, v = b.v, r = b.r, x = p[0] - C.x, z = p[2] - C.z, d = Math.hypot(x, z) || 1e-6, ux = x / d, uz = z / d, y = p[1] - C.y; let n = null;
    if (y < -Math.min(r, 0.2)) { b.holed = b.asleep = true; b.lip = null; this.events.push({ t: 'cup', id: b.id }); return null; }
    if (y > 0) { const gap = CUP_R - d, e = Math.hypot(gap, y); if (e < r) { n = [-ux * gap / e, y / e, -uz * gap / e]; const k = r - e; p[0] += n[0] * k; p[1] += n[1] * k; p[2] += n[2] * k; } }
    else if (d > CUP_R - r) { n = [-ux, 0, -uz]; const k = d - Math.max(0, CUP_R - r); p[0] -= ux * k; p[2] -= uz * k; }
    if (!n) return null;
    const vn = v[0] * n[0] + v[1] * n[1] + v[2] * n[2];
    if (vn < 0) { const j = -(1 + (vn < -1.3 ? 0.3 : 0)) * vn; v[0] += j * n[0]; v[1] += j * n[1]; v[2] += j * n[2]; if (vn < -1.2) this.events.push({ t: 'lip', s: -vn }); }
    return n;
  }
  // the Magnet Cup power-up is the only thing that pulls a ball
  magnet(b, dt) {
    const C = this.cup, dx = C.x - b.p[0], dz = C.z - b.p[2], d = Math.hypot(dx, dz) || 1e-6, v = b.v; if (d > 4.5 || Math.abs(b.p[1] - b.r - C.y) > 0.3) return;
    const a = (6 + 26 * (1 - d / 4.5)) * dt, k = 1 - (d < 0.9 ? 9 : 1.6) * dt; v[0] = (v[0] + dx / d * a) * k; v[2] = (v[2] + dz / d * a) * k; b.still = 0;
  }
  tornado(b, T) {
    if (b.id === T.owner || b.flung || Math.hypot(b.p[0] - T.x, b.p[2] - T.z) > 1.05 + b.r || b.p[1] < T.y - 0.4 || b.p[1] > T.y + 2.5) return;
    b.flung = true;
    if (T.shielded?.(b.id)) return;
    const a = this.rand() * 6.283, s = 4 + this.rand() * 5;
    b.v = [Math.cos(a) * s, 6.5, Math.sin(a) * s]; b.asleep = false; b.still = 0;
    this.events.push({ t: 'fling', id: b.id, owner: T.owner, x: b.p[0], y: b.p[1], z: b.p[2] });
  }
  rand() { return Math.random(); }
  pairs() {
    const B = this.balls;
    for (let i = 0; i < B.length; i++) for (let j = i + 1; j < B.length; j++) {
      const a = B[i], b = B[j];
      if (!a.inPlay || !b.inPlay || a.holed || b.holed || a.asleep && b.asleep || a.fx.ghost || b.fx.ghost) continue;
      const d = [0, 1, 2].map(k => b.p[k] - a.p[k]), l = Math.hypot(...d), rr = a.r + b.r;
      if (l >= rr || l < 1e-6) continue;
      const n = d.map(q => q / l), ma = a.r * a.r, mb = b.r * b.r, tot = ma + mb;
      let vn = 0;
      for (let k = 0; k < 3; k++) { a.p[k] -= n[k] * (rr - l) * mb / tot; b.p[k] += n[k] * (rr - l) * ma / tot; vn += (b.v[k] - a.v[k]) * n[k]; }
      a.asleep = b.asleep = false; a.still = b.still = 0;
      if (vn < 0) { const J = -1.92 * vn * ma * mb / tot; for (let k = 0; k < 3; k++) { a.v[k] -= J / ma * n[k]; b.v[k] += J / mb * n[k]; } if (vn < -0.6) this.events.push({ t: 'clack', ids: [a.id, b.id], s: -vn, x: a.p[0], y: a.p[1], z: a.p[2] }); }
    }
  }
}
