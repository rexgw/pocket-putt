import { Game, COLORS, LIMIT } from './game.js';
import { Renderer, loadKit } from './render.js';
import { World } from './physics.js';
import { LEVELS, SETS } from './levels.js';
import { POWERS, icon } from './powers.js';
import { hostRoom, makeCode } from './net.js';
import { sfx, unlock } from './sound.js';
import qrcode from '../vendor/qrcode.mjs';

const $ = s => document.querySelector(s), show = (s, v) => { $(s).hidden = !v; };
let code = sessionStorage.getItem('putt-code') || makeCode(), course = 0, over = false, dirty = true, lastSent = '', room;
await Promise.all([loadKit(), document.fonts.load('20px "Lilita One"'), document.fonts.load('20px Rubik')]);
const G = new Game(event), R = new Renderer($('#c'));
const demo = () => R.load(new World(LEVELS[[3, 9, 17, 18, 21][course === 'all' ? 4 : course]]));
demo();

function event(t, p, k, x) {
  dirty = true;
  if (t === 'hole') { R.load(G.world); over = false; show('#lobby', false); show('#hud', true); show('#board', false); toast(null, `Hole ${G.hi + 1}: ${G.level.name}`, `Par ${G.level.par}`, 3400); }
  if (t === 'lobby') { show('#lobby', true); show('#hud', false); show('#board', false); demo(); }
  if (t === 'turn') { over = false; sfx.turn(); room.send(p.id, { t: 'buzz', ms: 120 }); }
  if (t === 'shot') { over = false; sfx.putt(k); }
  if (t === 'pickup') { sfx.pickup(); R.spark(x.x, x.y + 0.8, x.z, '#ffc531', 18, 4); toast(k, `${p.name} found ${POWERS[k].name}`, ''); room.send(p.id, { t: 'got', k }); }
  if (t === 'use') { sfx.use(); const who = POWERS[k].who === 'others' || k === 'swap' ? x.length ? 'Hits ' + x.map(q => q.name).join(', ') : 'Every shield held' : POWERS[k].text; toast(k, `${p.name} used ${POWERS[k].name}`, who, 3600); for (const q of x) if (q !== p) room.send(q.id, { t: 'hit', k, by: p.name }); }
  if (t === 'blocked') { toast('shield', `${p.name}'s shield blocked it`, ''); room.send(p.id, { t: 'note', m: 'Your shield blocked a hit' }); }
  if (t === 'refuse') room.send(p.id, { t: 'note', m: k });
  if (t === 'armed') sfx.tick();
  if (t === 'boom') { sfx.boom(); R.boom(p.x, p.y + 0.3, p.z); const o = G.player(p.owner); toast('bomb', `${o.name}'s ball blew up`, k.length ? 'Blasted ' + k.map(q => q.name).join(', ') : 'Nobody was close enough'); for (const q of k) room.send(q.id, { t: 'hit', k: 'bomb', by: o.name }); }
  if (t === 'oob') { sfx.oob(); R.spark(x.x, -0.6, x.z, R.th.oob, 26, 5, 0.12); toast(null, `${p.name} is out`, k ? 'Plus one stroke, back to the last spot' : 'Back to the last spot, no penalty', 2200); }
  if (t === 'done' && k === 'cup') { const c = G.world.cup, d = p.strokes - G.level.par; sfx.cup(); R.confetti(c.x, c.y, c.z, p.color); toast(null, p.strokes === 1 ? 'Hole in one!' : ['Eagle', 'Birdie', 'Par', 'Bogey', 'Double bogey'][Math.max(-2, d) + 2] || `${d} over par`, `${p.name}, ${p.strokes} ${p.strokes === 1 ? 'stroke' : 'strokes'}`, 2600); }
  if (t === 'done' && k !== 'cup') toast(null, `${p.name} picks up`, k === 'time' ? 'Out of time on this hole' : `${LIMIT} strokes is the limit`, 2600);
  if (t === 'fx') {
    if (p.t === 'bumper') { sfx.bumper(); if (p.ref) p.ref.bump = 1; } else if (p.t === 'wall') { if (p.s > 1.5) sfx.wall(p.s); if (p.s > 6) R.spark(p.x, p.y, p.z, '#ffffff', 5, 2.5, 0.05, 0.35); }
    else if (p.t === 'land') { if (p.s > 3) sfx.wall(p.s); } else if (p.t === 'portal') { sfx.portal(); R.spark(p.x, p.y + 0.2, p.z, '#c9a0ff', 18, 4); } else sfx[p.t]?.(p.s);
  }
  if (t === 'holeEnd') board(false); if (t === 'final') board(true);
}
function toast(k, h, s, ms = 2400) {
  const e = document.createElement('div'); e.className = 'toast'; if (k) { e.innerHTML = `<div class="ib" style="background:${POWERS[k].color}">${icon(k, 40)}</div>`; }
  const d = document.createElement('div'), a = document.createElement('h3'), b = document.createElement('p'); a.textContent = h; b.textContent = s; d.append(a); if (s) d.append(b); e.append(d); $('#toast').append(e); while ($('#toast').children.length > 3) $('#toast').firstChild.remove(); setTimeout(() => e.remove(), ms);
}
const dot = c => `<span class="dot" style="background:${c}"></span>`;
const rel = n => n === 0 ? 'E' : n > 0 ? '+' + n : String(n);
function board(final) {
  const r = G.ranking(), H = G.holes, n = G.hi + 1, par = H.slice(0, n).reduce((a, h) => a + h.par, 0), low = r.length ? G.total(r[0]) : 0, tie = r.filter(p => G.total(p) === low);
  $('#board').innerHTML = `<div class="panel"><h2>${final ? tie.length > 1 ? 'Tie: ' + tie.map(p => p.name).join(' and ') : `${r[0]?.name || ''} wins` : 'After hole ' + n}</h2><p class="sub">${final ? 'Lowest total takes it' : n < H.length ? `Next: ${H[n].name}, par ${H[n].par}` : 'Final scores next'}</p>
  <table><tr><th>Hole</th>${H.map((h, i) => `<th>${i + 1}</th>`).join('')}<th>Total</th><th></th></tr><tr><th>Par</th>${H.map(h => `<th>${h.par}</th>`).join('')}<th>${par}</th><th></th></tr>
  ${r.map(p => `<tr><td class="nm">${dot(p.color)}${p.name}</td>${H.map((h, i) => { const s = p.scores[i]; return `<td class="${s < h.par ? 'u' : s > h.par ? 'o' : ''}">${s ?? ''}</td>`; }).join('')}<td class="t">${G.total(p)}</td><td>${rel(G.total(p) - par)}</td></tr>`).join('')}</table>
  <div class="acts">${final ? '<button class="btn" id="again">Play again</button>' : `<button class="btn" id="next">${n < H.length ? 'Next hole' : 'Final scores'}</button>`}</div></div>`;
  show('#board', true); if (final) { show('#hud', false); sfx.cup(); $('#again').onclick = () => G.toLobby(); } else $('#next').onclick = () => G.next();
}
function start() { unlock(); if (G.phase === 'lobby') G.start(course); }
function setCourse(c) { if (G.phase !== 'lobby' || !(c === 'all' || SETS[c])) return; course = c; dirty = true; demo(); }

function lobby() {
  $('#who').innerHTML = G.players.map(p => `<span class="chip">${dot(p.color)}${p.name}</span>`).join('');
  const L = [...SETS.map((s, i) => [i, s.name, s.level + ', 6 holes', s.blurb]), ['all', 'Grand Tour', `All ${LEVELS.length} holes`, 'Easy to hard, start to finish']];
  $('#sets').innerHTML = L.map(([i, n, l, b]) => `<button class="panel set" data-c="${i}" aria-pressed="${i === course}"><h3>${n}</h3><span>${l}</span><p>${b}</p></button>`).join('');
  for (const b of $('#sets').children) b.onclick = () => setCourse(b.dataset.c === 'all' ? 'all' : +b.dataset.c);
  const k = G.active.length; $('#go').disabled = !k; $('#go').textContent = k ? `Start with ${k} ${k === 1 ? 'player' : 'players'}` : 'Waiting for players';
}
const fmt = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
function hud() {
  const L = G.level; if (!L) return;
  $('#hole').innerHTML = `<h2>${L.name}</h2><p>Hole <b>${G.hi + 1}</b> of ${G.holes.length}, par <b>${L.par}</b></p>`;
  $('#list').innerHTML = G.players.map(p => `<div class="row ${p === G.cur ? 'on' : ''} ${p.connected ? '' : 'off'}">${dot(p.color)}<span class="n">${p.name}${p.connected ? '' : ' (away)'}</span><span class="h">${p.shield ? icon('shield', 18) : ''}${p.held.map(() => '<svg width="14" height="14" viewBox="0 0 14 14"><rect x="1" y="1" width="12" height="12" rx="3" fill="#ffc531"/></svg>').join('')}</span><span class="s">${p.done && p.result === 'cup' ? '✓ ' : ''}${p.strokes}</span></div>`).join('');
  const c = G.cur, T = $('#turn'); T.hidden = !c || G.phase === 'intro'; if (!c) return;
  T.children[0].textContent = c.connected ? `${c.name}'s putt` : `Waiting for ${c.name}`; T.children[0].style.color = c.color;
  $('#fx').innerHTML = Object.keys({ ...c.pending, ...c.ball.fx }).filter(k => c.pending[k] || c.ball.fx[k]).map(k => `<span class="tagp" style="background:${POWERS[k].color}">${icon(k, 18)}${POWERS[k].name}</span>`).join('');
}
function stateFor(p) {
  const c = G.cur; return { t: 'state', phase: G.phase, me: { name: p.name, color: p.color, strokes: p.strokes, held: p.held, clock: Math.ceil(p.clock), done: p.done, fx: Object.keys(p.pending), shield: p.shield }, turn: c?.id === p.id, can: G.canShoot, cur: c ? { name: c.name, color: c.color } : null,
    hole: G.level ? { n: G.hi + 1, of: G.holes.length, name: G.level.name, par: G.level.par } : null, lead: G.leader()?.id === p.id, course, over,
    list: (G.phase === 'lobby' ? G.players : G.ranking()).map(q => ({ n: q.name, c: q.color, s: q.strokes, t: G.total(q), d: q.done, a: !q.connected, me: q === p })) };
}
const sent = new Map();
function broadcast(force) { for (const p of G.active) { const m = stateFor(p), s = JSON.stringify(m); if (force || sent.get(p.id) !== s) { sent.set(p.id, s); room.send(p.id, m); } } }

function setCode(c) {
  code = c; sessionStorage.setItem('putt-code', c); $('#code').textContent = c; $('#room').innerHTML = `Join code <b>${c}</b>`;
  const u = new URL('play.html', location.href); u.search = ''; u.hash = ''; $('#url').textContent = (u.host + u.pathname.replace(/play\.html$/, '')).replace(/\/$/, '');
  const pr = new URLSearchParams(location.search).get('peer'); if (pr) u.searchParams.set('peer', pr); u.hash = c;
  const q = qrcode(0, 'M'); q.addData(u.href); q.make(); $('#qr').innerHTML = q.createSvgTag({ cellSize: 4, margin: 0, scalable: true });
}
setCode(code);
room = hostRoom(code, {
  onReady: setCode, onStatus: s => { show('#net', s !== 'ok'); $('#net').textContent = 'Can\'t reach the join service. Check the internet connection, retrying now.'; },
  onLeave: id => G.leave(id),
  onMessage(id, m) {
    if (m.t === 'join') { const p = G.join(id, m.name); if (!p) { room.send(id, { t: 'full' }); return room.drop(id); } sent.delete(id); if (G.phase === 'lobby') sfx.pickup(); return; }
    const p = G.player(id); if (!p) return; const lead = G.leader() === p;
    if (m.t === 'aim') G.aim(id, m.d); if (m.t === 'pull') G.setPull(id, m.v, m.a);
    if (m.t === 'shoot') { G.shoot(id, m.v, m.a); dirty = true; } if (m.t === 'use') { G.use(id, m.i | 0); dirty = true; }
    if (m.t === 'view' && G.cur === p) { over = !!m.on; dirty = true; }
    if (lead && m.t === 'course') setCourse(m.c); if (lead && m.t === 'start') start();
    if (lead && m.t === 'next') { if (G.phase === 'holeEnd') G.next(); else if (G.phase === 'final') G.toLobby(); }
  },
});
$('#go').onclick = start; addEventListener('pointerdown', unlock); addEventListener('keydown', unlock);
$('#full').onclick = () => document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.();
addEventListener('beforeunload', e => { if (!['lobby', 'final'].includes(G.phase)) e.preventDefault(); });
let wake; const keep = async () => { try { wake = await navigator.wakeLock?.request('screen'); } catch {} }; keep(); document.addEventListener('visibilitychange', () => { if (!document.hidden) keep(); });

let last = performance.now(), tick = 0, shown = {};
export function step(dt) {
  G.update(dt); R.frame(G, dt, over); tick += dt;
  const key = G.phase + G.canShoot + (G.cur?.id || ''); if (key !== shown.key) { shown.key = key; dirty = true; }
  if (dirty) { dirty = false; G.phase === 'lobby' ? lobby() : hud(); broadcast(false); }
  if (tick > 0.5) { tick = 0; broadcast(false); }
  if (G.cur && !$('#hud').hidden) { $('#bar').firstChild.style.transform = `scaleX(${G.phase === 'aim' ? G.cur.pending.power ? 1 : G.aimPull : 0})`; const s = `${G.phase === 'aim' && G.cur.pending.power ? 'Locked at 200% power. ' : ''}Stroke ${G.cur.strokes + (G.phase === 'aim' ? 1 : 0)} of ${LIMIT}, ${fmt(Math.max(0, G.cur.clock))} left`; if (s !== shown.s) $('#turn').children[1].textContent = shown.s = s; }
}
function loop(n) { if (!window.__stop && !document.hidden) R.pace(n - last); if (!window.__stop) step(Math.min(0.1, (n - last) / 1000)); last = n; requestAnimationFrame(loop); }
requestAnimationFrame(loop); window.__putt = { G, R, step, get code() { return code; } };
