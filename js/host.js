import { Game, LIMIT, FORCED } from './game.js';
import { Renderer, loadKit } from './render.js';
import { World } from './physics.js';
import { LEVELS, SETS } from './levels.js';
import { POWERS, icon } from './powers.js';
import { head, REACTIONS } from './animals.js';
import { hostRoom, makeCode } from './net.js';
import { sfx, unlock } from './sound.js';
import qrcode from '../vendor/qrcode.mjs';

const $ = s => document.querySelector(s), show = (s, v) => { $(s).hidden = !v; };
let code = sessionStorage.getItem('putt-code') || makeCode(), course = 0, over = false, dirty = true, room;
await Promise.all([loadKit(), document.fonts.load('20px "Lilita One"'), document.fonts.load('20px "Gochi Hand"')]);
const G = new Game(event), R = new Renderer($('#c'));
const demo = () => R.load(new World(LEVELS[[3, 9, 17, 18, 21][course === 'all' ? 4 : course]]));
demo();
const WAY = ['#3f9a35', '#d9722b', '#7a3fb0', '#3b5bd9', '#d13b52'], BOARD = ['#2f7a1ef0', '#b5672af0', '#3a1a2ef0', '#0d1738f0'];
const OUT = [['Splash!', 'Overboard'], ['Long way down', 'Off the edge'], ['Toasted!', 'Extra crispy'], ['Lost in space', 'So long!']];
const list = a => a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' and ' + a.at(-1);

function event(t, p, k, x) {
  dirty = true;
  if (t === 'hole') { R.load(G.world); over = false; show('#lobby', false); show('#hud', true); show('#board', false); clearBig(); $('#hud').dataset.w = G.level.set; }
  if (t === 'lobby') { show('#lobby', true); show('#hud', false); show('#board', false); clearBig(); demo(); }
  if (t === 'turn') { over = false; sfx.turn(); room.send(p.id, { t: 'buzz', ms: 120 }); }
  if (t === 'shot') { over = false; sfx.putt(k); }
  // rivals never see what was picked up, only that something was
  if (t === 'pickup') { sfx.pickup(); R.spark(x.x, x.y + 0.8, x.z, '#ffc531', 18, 4); toast(p, null, `${p.name} grabbed a power-up`); room.send(p.id, { t: 'got', k }); }
  if (t === 'use') { sfx.use(); const w = POWERS[k].who; toast(p, k, `${p.name} used ${POWERS[k].name}`, w === 'others' || w === 'current' || k === 'swap' ? x.length ? `on ${x.length === G.players.length - 1 && x.length > 2 ? 'everyone else' : list(x.map(q => q.name))}` : 'but every shield held' : POWERS[k].text, 3600); for (const q of x) if (q !== p) room.send(q.id, { t: 'hit', k, by: p.name }); }
  if (t === 'blocked') { toast(p, 'shield', `${p.name}'s shield took it`); room.send(p.id, { t: 'note', m: 'Your shield blocked a hit' }); }
  if (t === 'refuse') room.send(p.id, { t: 'note', m: k });
  if (t === 'late') { sfx.oob(); slam(p, 'Too slow!', 'that costs a stroke', 'shock', 1900); }
  if (t === 'armed') sfx.tick();
  if (t === 'near') { sfx.near(); slam(p, 'So close!', k > 12 ? 'off the rim' : 'right over it', 'shock', 1700); room.send(p.id, { t: 'note', m: 'So close!' }); }
  if (t === 'boom') { sfx.boom(); R.boom(p.x, p.y + 0.3, p.z); const o = G.player(p.owner); burst(k.length ? 'Kaboom!' : 'Dud!', k.length ? `${o.name} got ${list(k.map(q => q.name))}` : 'nobody was close enough'); for (const q of k) room.send(q.id, { t: 'hit', k: 'bomb', by: o.name }); }
  if (t === 'oob') { sfx.oob(); R.spark(x.x, -0.6, x.z, R.th.oob, 26, 5, 0.12); slam(p, OUT[G.level.set][Math.random() * 2 | 0], k ? 'plus one stroke' : x.by.length ? `sent off by ${list(x.by.map(q => q.name))}` : 'no penalty', k ? 'shock' : 'mad', 1900); }
  if (t === 'done' && k === 'cup') { const c = G.world.cup, ace = x[1] === 'ace', d = p.strokes - G.level.par; sfx.cup(); R.confetti(c.x, c.y, c.z, p.color); if (ace) { R.confetti(c.x, c.y + 1, c.z, '#ffc531'); setTimeout(sfx.cup, 420); } slam(p, x[0] + (ace ? '!' : ''), ace ? 'one shot, no notes' : `${p.strokes} strokes`, d <= 0 ? 'happy' : d < 3 ? 'smug' : 'ok', ace ? 3600 : 2300, p.points[G.hi], ace); }
  if (t === 'done' && k !== 'cup') slam(p, 'Picks up', `${LIMIT} strokes is the limit`, 'sad', 2300);
  if (t === 'points' && !/^(Hole|Eagle|Bird|Par|Bogey|Double|Sunk)/.test(x)) plus(p, k, x);
  if (t === 'fx') {
    if (p.t === 'bumper') { sfx.bumper(); if (p.ref) p.ref.bump = 1; } else if (p.t === 'wall') { if (p.s > 1.5) sfx.wall(p.s); if (p.s > 6) R.spark(p.x, p.y, p.z, '#ffffff', 5, 2.5, 0.05, 0.35); }
    else if (p.t === 'land') { if (p.s > 3) sfx.wall(p.s); } else if (p.t === 'portal') { sfx.portal(); R.spark(p.x, p.y + 0.2, p.z, '#c9a0ff', 18, 4); } else sfx[p.t]?.(p.s);
  }
  if (t === 'holeEnd') setTimeout(() => { if (G.phase === 'holeEnd') board(); }, 1300); if (t === 'final') final();
}
// ---------- overlays
const el = (cls, html, ms, into) => { const e = document.createElement('div'); e.className = cls; e.innerHTML = html; into.append(e); if (ms) setTimeout(() => e.remove(), ms); return e; };
function toast(p, k, h, s = '', ms = 2400) { el('toast', `${head(p.animal, 'smug', '3.2em')}${k ? `<div class="ib" style="background:${POWERS[k].color}">${icon(k, 34)}</div>` : ''}<div><h3>${h}</h3>${s ? `<p class="pen">${s}</p>` : ''}</div>`, ms, $('#toast')); while ($('#toast').children.length > 2) $('#toast').firstChild.remove(); }
let queue = [], busy = 0;
function clearBig() { queue = []; busy = 0; $('#big').innerHTML = ''; $('#toast').innerHTML = ''; }
function play() { if (busy || !queue.length) return; const [html, ms] = queue.shift(), token = busy = Math.random(); $('#big').innerHTML = html; setTimeout(() => { if (busy !== token) return; busy = 0; $('#big').innerHTML = ''; play(); }, ms); }
function slam(p, h, sub, mood, ms, pts = 0, ace = false) { if (queue.length > 2) queue.shift(); queue.push([`<div id="slam" class="${ace ? 'ace' : ''}" style="--c:${p.color}"><div class="bg"></div>${head(p.animal, mood)}<div class="sub pen">${p.name}, ${sub}</div><h2 class="out">${h}${pts ? `<small>+${pts}</small>` : ''}</h2></div>`, ms]); play(); }
function burst(h, sub) { const pts = Array.from({ length: 30 }, (_, i) => { const r = i % 2 ? 0.66 + (i % 3) * 0.05 : 1 - (i % 4) * 0.05, a = i / 30 * 6.283; return `${(200 + Math.cos(a) * 192 * r).toFixed(0)},${(110 + Math.sin(a) * 104 * r).toFixed(0)}`; }).join(' '); queue.unshift([`<div id="burst"><svg viewBox="0 0 400 220"><polygon points="${pts}" fill="#ff4f45" stroke="#1a1430" stroke-width="7" stroke-linejoin="round"/><polygon points="${pts}" fill="#ffd21f" stroke="none" transform="translate(56 31) scale(.72)"/></svg><h2 class="out">${h}<small class="pen">${sub}</small></h2></div>`, 1900]); busy = 0; play(); }
function plus(p, n, why) { dirty = true; hud(); if ($('#hud').hidden) return; const r = $(`#list [data-p="${p.id}"]`); if (r) { const old = r.keep?.isConnected ? r.keep : null, e = document.createElement('div'); e.n = n + (old?.n || 0); e.className = 'plus out'; e.innerHTML = `+${e.n} <small>${why}${old ? ' and more' : ''}</small>`; old?.remove(); r.append(e); r.keep = e; setTimeout(() => e.remove(), 2200); } room.send(p.id, { t: 'pts', n, why }); }
let side = 0;
function react(p, i) { const [w, m] = REACTIONS[i], y = [4, 36, 66][side % 3], l = side++ % 2; el('re pen' + (l ? ' l' : ''), `${head(p.animal, m)}<span>${w}</span>`, 2800, $('#react')).style.cssText = `top:${y}%;${l ? 'right:0' : 'left:0'}`; }

function wrap(p) { // the hole in a few words, for the board
  const by = {}; for (const [w, n] of p.bonus) { const k = w.replace(/^(Blasted|Bumped|Flung|Timed out) .*/, '$1').replace(/^Sent .*/, 'Sent off'); by[k] = (by[k] || 0) + n; }
  return Object.entries(by).map(([k, n]) => `${k} +${n}`).join(', ') || (p.result === 'away' ? 'Away' : 'Nothing this time');
}
function board() {
  const r = G.ranking(), n = G.hi + 1, H = G.holes, two = r.length > 6, best = Math.max(...G.players.map(p => p.points[G.hi] || 0)); clearBig();
  $('#board').style.setProperty('--bg', BOARD[G.level.set]);
  $('#board').innerHTML = `<header><h1 class="out">${G.level.name}</h1><p class="out pen">${n < H.length ? `Next up: ${H[n].name}` : 'That was the last one'}</p></header><div id="rows" class="${two ? 'two' : ''}" style="--n:${two ? Math.ceil(r.length / 2) : r.length}">${r.map((p, i) => { const g = p.points[G.hi] || 0; return `<div class="rw" style="--c:${p.color};animation-delay:${i * 0.07}s"><i class="out">${i + 1}</i>${head(p.animal, g === best && g ? 'happy' : g < 100 ? 'sad' : 'ok')}<b class="out">${p.name}</b><span class="pen">${wrap(p)}</span><em class="out">+${g}</em><strong class="out">${G.total(p)}</strong></div>`; }).join('')}</div><footer><button class="btn" id="next">${n < H.length ? 'Next hole' : 'See who won'}</button></footer>`;
  show('#hud', false); show('#board', true); $('#next').onclick = () => G.next();
}
function final() {
  const r = G.ranking(), a = r[0], tie = r[1] && G.total(r[1]) === G.total(a) && G.strokesOf(r[1]) === G.strokesOf(a); clearBig(); show('#hud', false); sfx.cup();
  const step = (p, h, s, m, w) => p ? `<div class="st">${head(p.animal, m, s)}<b class="out">${p.name}</b><div style="--c:${p.color};height:${h}"><strong class="out">${G.total(p)}</strong><small class="pen">${w}</small></div></div>` : '';
  $('#board').style.setProperty('--bg', BOARD[G.level.set]);
  $('#board').innerHTML = `<header><h1 class="out" style="font-size:5.4em">${tie ? `${a.name} and ${r[1].name} tie!` : `${a.name} wins!`}</h1><button class="btn" id="again">Play again</button></header><div id="pod">${step(r[1], '9em', '9.5em', 'smug', tie ? 'dead level' : 'so close')}${step(a, '14em', '14em', 'happy', `${G.strokesOf(a)} stroke${G.strokesOf(a) === 1 ? '' : 's'}`)}${step(r[2], '6em', '8.5em', 'mad', 'wants a rematch')}</div>${r.length > 3 ? `<div id="rest">${r.slice(3).map((p, i) => `<span>${i + 4}. ${head(p.animal, 'sad', '1.9em')}${p.name} ${G.total(p)}</span>`).join('')}</div>` : ''}`;
  show('#board', true); $('#again').onclick = () => G.toLobby();
}
function start() { unlock(); if (G.phase === 'lobby') G.start(course); }
function setCourse(c) { if (G.phase !== 'lobby' || !(c === 'all' || SETS[c])) return; course = c; dirty = true; demo(); }

let whoKey = '';
function lobby() {
  const key = G.players.map(p => p.id + p.animal + p.name).join(); if (key !== whoKey || !$('#who').innerHTML) { whoKey = key; const s = G.players.length > 8 ? '4.8em' : G.players.length > 4 ? '6em' : '8em'; $('#who').innerHTML = G.players.map(p => `<div class="kid" style="width:${s === '8em' ? '9em' : '6.6em'}">${head(p.animal, 'happy', s)}<b class="out">${p.name}</b></div>`).join('') || '<p class="out pen">Grab your phone. Up to 12 can play.</p>'; }
  const L = [...SETS.map((s, i) => [i, s.name, `${s.level.toLowerCase()}, 6 holes`]), ['all', 'Grand Tour', `all ${LEVELS.length} holes`]];
  $('#sets').innerHTML = L.map(([i, n, l], k) => `<button class="way" style="--c:${WAY[k]}" data-c="${i}" aria-pressed="${i === course}"><h3>${n}</h3><span class="pen">${l}</span></button>`).join('');
  for (const b of $('#sets').children) b.onclick = () => setCourse(b.dataset.c === 'all' ? 'all' : +b.dataset.c);
  const k = G.active.length; $('#go').disabled = !k; $('#go').textContent = k ? k === 1 ? 'Tee off alone' : `Tee off with ${k}` : 'Waiting for players';
}
function hud() {
  const L = G.level; if (!L) return;
  $('#sign').innerHTML = `<div class="ropes"><i></i><i></i></div><div class="plank"><h2>${L.name}</h2><p class="pen">hole ${G.hi + 1} of ${G.holes.length}, par ${L.par}</p></div>`;
  const box = $('#list'), keep = new Map([...box.children].map(r => [r.dataset.p, r.keep?.isConnected ? r.keep : null])); box.className = G.players.length > 6 ? 'many' : '';
  box.innerHTML = G.players.map(p => `<div class="pl ${p === G.cur ? 'on' : ''} ${p.connected ? '' : 'off'} ${p.done ? 'fin' : ''}" data-p="${p.id}" style="--c:${p.color}">${head(p.animal, p === G.cur ? 'ok' : p.pending.stun || p.pending.power || p.pending.ice || p.pending.size || p.pending.rush ? 'shock' : 'ok')}<b class="out">${p.name}</b><em class="out">${G.total(p)}</em></div>`).join('');
  for (const r of box.children) { const e = keep.get(r.dataset.p); if (e) { r.append(e); r.keep = e; } }
  const c = G.cur, T = $('#turn'); T.hidden = !c || G.phase === 'intro' || c.done || G.phase === 'wait' && c.connected; if (!c) return;
  T.querySelector('h2').textContent = c.connected ? G.phase === 'roll' ? '' : `${c.name}, you're up!` : `Waiting for ${c.name}`;
  $('#fx').innerHTML = Object.keys({ ...c.pending, ...c.ball.fx }).filter(k => c.pending[k] || c.ball.fx[k]).map(k => `<span class="tagp" style="background:${POWERS[k].color}">${icon(k, 18)}${POWERS[k].name}</span>`).join('');
}
function stateFor(p) {
  const c = G.cur; return { t: 'state', phase: G.phase, me: { name: p.name, color: p.color, animal: p.animal, strokes: p.strokes, pts: G.total(p), held: p.held, clock: Math.ceil(p.clock), done: p.done, fx: Object.keys(p.pending), shield: p.shield }, turn: c?.id === p.id, can: G.canShoot, cur: c ? { name: c.name, color: c.color, animal: c.animal } : null,
    hole: G.level ? { n: G.hi + 1, of: G.holes.length, name: G.level.name, par: G.level.par } : null, lead: G.leader()?.id === p.id, course, over, idx: (G.phase === 'lobby' ? G.players : G.ranking()).indexOf(p),
    list: (G.phase === 'lobby' ? G.players : G.ranking()).map(q => ({ n: q.name, c: q.color, an: q.animal, s: q.strokes, t: G.total(q), d: q.done, a: !q.connected })) };
}
const sent = new Map(), when = new Map(), lastReact = new Map();
let asleep = false;
function broadcast(force) { for (const p of G.active) { const m = { ...stateFor(p), asleep }, s = JSON.stringify(m); const now = performance.now(); if (force || sent.get(p.id) !== s || now - (when.get(p.id) || 0) > 4000) { sent.set(p.id, s); when.set(p.id, now); room.send(p.id, m); } } }

function setCode(c) {
  code = c; sessionStorage.setItem('putt-code', c); $('#code').textContent = c; $('#join').innerHTML = `<span class="pen">join with</span><b>${c}</b>`;
  const u = new URL('play.html', location.href); u.search = ''; u.hash = ''; $('#url').textContent = (u.host + u.pathname.replace(/play\.html$/, '')).replace(/\/$/, '');
  const pr = new URLSearchParams(location.search).get('peer'); if (pr) u.searchParams.set('peer', pr); u.hash = c;
  const q = qrcode(0, 'M'); q.addData(u.href); q.make(); $('#qr').innerHTML = q.createSvgTag({ cellSize: 4, margin: 0, scalable: true }).replace('fill="white"', 'fill="none"');
}
setCode(code);
room = hostRoom(code, {
  onReady: setCode, onStatus: s => { show('#net', s === 'offline'); $('#net').textContent = 'Can\'t reach the join service. Check the internet connection, retrying now.'; },
  onLeave: id => G.leave(id),
  onMessage(id, m) {
    if (m.t === 'again') { sent.delete(id); dirty = true; return; } // a second route opened: send the latest state again
    if (m.t === 'join') { const p = G.join(id, m.name); if (!p) { room.send(id, { t: 'full' }); return room.drop(id); } sent.delete(id); if (G.phase === 'lobby') sfx.pickup(); return; }
    const p = G.player(id); if (!p) return; const lead = G.leader() === p;
    if (m.t === 'aim') G.aim(id, m.d); if (m.t === 'pull') G.setPull(id, m.v, m.a);
    if (m.t === 'shoot') { G.shoot(id, m.v, m.a); dirty = true; } if (m.t === 'use') { G.use(id, m.i | 0); dirty = true; }
    if (m.t === 'choose') G.choose(id, m.a);
    if (m.t === 'react' && REACTIONS[m.i | 0] && performance.now() - (lastReact.get(id) ?? -1e4) > 1200) { lastReact.set(id, performance.now()); react(p, m.i | 0); }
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
  if (G.cur && !$('#hud').hidden) {
    const c = G.cur, aim = G.phase === 'aim', v = aim ? c.pending.power ? 1 : G.aimPull : 0; $('#bar').firstChild.style.transform = `scaleX(${v})`; $('#bar').classList.toggle('show', v > 0);
    const s = aim ? `${c.pending.power ? `stuck at ${FORCED * 100}% power, ` : ''}stroke ${c.strokes + 1} of ${LIMIT}, ${Math.max(0, Math.ceil(c.clock))} seconds left` : ''; const n = aim && G.canShoot && c.clock <= 5 ? Math.ceil(c.clock) : 0; if (n !== shown.n) { shown.n = n; $('#count').textContent = n || ''; if (n) sfx.tick(); }
    if (s !== shown.s) $('#turn').querySelector('p').textContent = shown.s = s;
  }
}
function loop(n) { if (!window.__stop && !document.hidden) R.pace(n - last); if (!window.__stop) step(Math.min(0.1, (n - last) / 1000)); last = n; requestAnimationFrame(loop); }
requestAnimationFrame(loop);
// a hidden tab stops drawing, which pauses the game: keep the phones informed
setInterval(() => { const z = performance.now() - last > 1500; if (z !== asleep || z) { asleep = z; broadcast(false); } }, 1000);
window.__putt = { room, G, R, step, react, get code() { return code; } };
