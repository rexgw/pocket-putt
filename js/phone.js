import { POWERS, icon } from './powers.js';
import { SETS, LEVELS } from './levels.js';
import { ANIMALS, REACTIONS, head } from './animals.js';
import { joinRoom, cleanCode } from './net.js';
const $ = s => document.querySelector(s), store = { get: k => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch {} } };
// a tab keeps its identity through reloads and dropped connections
let id; try { id = sessionStorage.getItem('putt-id'); } catch {} id ||= store.get('putt-id-' + cleanCode(location.hash)) || crypto.getRandomValues(new Uint32Array(2)).join('');
let net, S = null, noteT, beat = 0;
$('#ic').value = cleanCode(location.hash); $('#in').value = store.get('putt-name') || ''; ($('#ic').value ? $('#in') : $('#ic')).focus?.();
$('#f').onsubmit = e => {
  e.preventDefault(); const code = cleanCode($('#ic').value), name = $('#in').value.trim();
  if (code.length < 4) return void ($('#msg').textContent = 'The room code is the 4 letters on the TV.');
  if (!name) return void ($('#msg').textContent = 'Add a name so people know whose ball it is.');
  store.set('putt-name', name); try { sessionStorage.setItem('putt-id', id); } catch {} store.set('putt-id-' + code, id); document.activeElement?.blur?.(); $('#msg').textContent = 'Connecting…'; $('#jb').disabled = true; net?.stop();
  net = joinRoom(code, { id, name }, {
    onMessage, onStatus(s) {
      if (s === 'ok') { hideNote('conn'); return; }
      if (!S) { $('#msg').textContent = s === 'noroom' ? `No game found for ${code}. Check the letters on the TV.` : 'Still trying. Check that the game is open on the TV and this phone is online.'; if (s === 'noroom') { net.stop(); $('#jb').disabled = false; } }
      else note(null, 'Reconnecting', 'Your spot is saved.', 0, 'conn');
    } });
  try { navigator.wakeLock?.request('screen').catch(() => {}); } catch {}
};
document.addEventListener('visibilitychange', () => { if (!document.hidden && S) try { navigator.wakeLock?.request('screen').catch(() => {}); } catch {} });
function note(k, h, m, ms = 3200, tag = '') { const n = $('#note'); n.dataset.tag = tag; n.innerHTML = k ? `<div class="ib" style="background:${POWERS[k].color}">${icon(k, 28)}</div>` : ''; const d = document.createElement('div'), b = document.createElement('b'); b.textContent = h; d.append(b, m); n.append(d); n.hidden = false; clearTimeout(noteT); if (ms) noteT = setTimeout(() => { n.hidden = true; }, ms); }
const hideNote = tag => { if ($('#note').dataset.tag === tag) $('#note').hidden = true; }, buzz = p => { try { navigator.vibrate?.(p); } catch {} };
function onMessage(m) {
  if (m.t === 'state') { S = m; m.list.forEach((q, i) => { q.me = i === m.idx; }); if (m.asleep) note(null, 'Game paused', 'Bring the game to the front on the TV.', 0, 'sleep'); else hideNote('sleep'); draw(); } if (m.t === 'buzz') buzz(m.ms);
  if (m.t === 'full') { net.stop(); $('#msg').textContent = 'This game already has 12 players.'; $('#jb').disabled = false; }
  if (m.t === 'got') { buzz([40, 40, 40]); note(m.k, `You got ${POWERS[m.k].name}`, POWERS[m.k].text, 4000); }
  if (m.t === 'hit') { buzz([90, 50, 90]); note(m.k, `${m.by} used ${POWERS[m.k].name}`, { stun: 'Your aim wobbles next shot.', size: 'Your ball is giant next shot.', ice: 'You slide like ice next shot.', power: 'Your next shot is locked at 200% power. You can only aim.', rush: 'You have 5 seconds. Shoot!', swap: 'You traded places.', bomb: 'You got blasted.' }[m.k] || ''); }
  if (m.t === 'pts') { buzz(40); note(null, `+${m.n} points`, m.why, 2200); }
  if (m.t === 'note') note(null, m.m, '', 2400);
}
let slots = '', watch = '', scroll = 0;
$('#say').innerHTML = REACTIONS.map(([w], i) => `<button data-i="${i}">${w}</button>`).join('');
for (const b of $('#say').children) b.onclick = () => { net.send({ t: 'react', i: +b.dataset.i }); buzz(15); for (const q of $('#say').children) q.disabled = true; $('#say').style.opacity = 0.5; setTimeout(() => { for (const q of $('#say').children) q.disabled = false; $('#say').style.opacity = 1; }, 1250); };
function draw() {
  $('#join').hidden = true; $('#play').hidden = false; const { me, hole, phase } = S, mine = S.turn && phase === 'aim' && S.can, lob = phase === 'lobby';
  $('#top').innerHTML = `${head(me.animal, mine ? 'happy' : me.fx.some(k => ['stun', 'power', 'ice', 'size', 'rush'].includes(k)) ? 'shock' : 'ok', '62px')}<div><h2 class="out" id="hn">${lob ? me.name : hole.name}</h2><p class="out pen" id="hs">${lob ? 'you\'re in!' : `hole ${hole.n} of ${hole.of}, par ${hole.par}`}</p></div>` + (lob ? '' : `<div id="st"><b class="out">${me.pts}</b><p class="out pen">${phase === 'final' ? 'points' : `${S.turn && phase === 'aim' ? `stroke ${me.strokes + 1}` : `${me.strokes} stroke${me.strokes === 1 ? '' : 's'}`}${S.turn && phase === 'aim' ? `, <span class="${me.clock <= 5 ? 'hot' : ''}">${me.clock} s</span>` : ''}`}</p></div>`);
  $('#fx').innerHTML = [...me.fx, ...(me.shield ? ['shield'] : [])].map(k => `<span class="tagp" style="background:${POWERS[k].color}">${icon(k, 18)}${POWERS[k].name}</span>`).join('');
  $('#pad').hidden = !mine; $('#watch').hidden = mine; $('#say').hidden = mine; $('#knob').style.fill = me.color; if (!mine) reset(false); else if (!from) paint();
  const game = ['aim', 'roll', 'intro', 'wait'].includes(phase); $('#pow').hidden = !game;
  const sk = me.held.join() + phase; if (sk !== slots) { slots = sk; $('#pow').innerHTML = [0, 1, 2, 3, 4].map(i => { const k = me.held[i]; return k ? `<button class="slot" data-i="${i}" style="background:${POWERS[k].color}">${icon(k, 28)}<span>${POWERS[k].name.replace('COUNTDOWN', 'COUNT<br>DOWN')}</span></button>` : '<button class="slot" disabled aria-label="Empty slot"></button>'; }).join(''); for (const b of document.querySelectorAll('.slot[data-i]')) b.onclick = () => { b.disabled = true; setTimeout(() => { b.disabled = false; }, 700); buzz(30); net.send({ t: 'use', i: +b.dataset.i }); }; }
  if (mine) return;
  let h, p = '';
  if (lob) { h = S.lead ? 'Pick a course' : 'Pick your character'; p = S.lead ? '' : 'The first player in chooses the course.'; }
  else if (phase === 'holeEnd') { h = 'Hole finished'; p = 'The next one starts in a moment.'; } else if (phase === 'final') { h = S.list[0]?.me ? 'You won!' : 'Final points'; }
  else if (phase === 'intro') { h = 'Look at the TV'; p = 'Here comes the next hole.'; }
  else if (S.turn) { h = phase === 'roll' ? 'There it goes' : 'Your turn'; p = phase === 'roll' ? '' : 'Hang on, balls are still moving.'; }
  else { h = me.done ? 'You\'re done here' : `${S.cur?.name || 'Someone'} is up`; p = me.done ? 'You can still mess with everyone else.' : 'Heckle, or use a power-up any time.'; }
  const cast = () => `<div id="cast">${ANIMALS.map(a => { const by = S.list.find(q => q.an === a.id); return `<button data-a="${a.id}" style="--c:${a.color}" aria-label="${a.name}" aria-pressed="${!!by?.me}" ${by && !by.me ? 'disabled' : ''}>${head(a.id, by?.me ? 'happy' : 'ok', '56px')}</button>`; }).join('')}</div>`;
  const html = `<h2>${h}</h2>${p ? `<p class="pen">${p}</p>` : ''}` + (lob && S.lead ? `<div class="pick">${[...SETS.map((s, i) => [i, s.name, s.level.toLowerCase()]), ['all', 'Grand Tour', `${LEVELS.length} holes`]].map(([i, n, l]) => `<button data-c="${i}" aria-pressed="${i === S.course}">${n}<span class="pen">${l}</span></button>`).join('')}</div><button class="btn" id="go">Tee off</button><h3>Your character</h3>` : '') + (lob ? cast() + '<h3>In the clubhouse</h3>' : '')
    + (S.lead && phase === 'holeEnd' ? '<button class="btn" id="nx" style="margin:4px 0 14px">Next hole</button>' : S.lead && phase === 'final' ? '<button class="btn" id="nx" style="margin:4px 0 14px">Play again</button>' : '')
    + S.list.map((q, i) => `<div class="row ${q.me ? 'me' : ''}">${head(q.an, 'ok', '38px')}<span class="n">${q.n}${q.a ? ' (away)' : ''}</span>${lob ? '' : `<span class="s">${q.t}</span>`}</div>`).join('');
  if (html === watch && $('#watch').firstChild) return; const same = phase === draw.phase; scroll = $('#watch').scrollTop; watch = html; $('#watch').innerHTML = html; $('#watch').scrollTop = same ? scroll : 0; draw.phase = phase;
  for (const b of $('#watch').querySelectorAll('[data-c]')) b.onclick = () => net.send({ t: 'course', c: b.dataset.c === 'all' ? 'all' : +b.dataset.c });
  for (const b of $('#watch').querySelectorAll('[data-a]')) b.onclick = () => { buzz(15); net.send({ t: 'choose', a: b.dataset.a }); };
  if ($('#go')) $('#go').onclick = () => net.send({ t: 'start' }); if ($('#nx')) $('#nx').onclick = () => net.send({ t: 'next' });
}
// Slingshot: put a finger anywhere on the pad and pull back. Direction and power are both read from the same drag, and the ball flies the opposite way.
const pad = $('#sling'), DEAD = 16, TAUT = 0.03; let from = null, pull = { v: 0, a: 0 }, trail = [], sent = '0', turn = 0;
const reach = () => Math.min(270, Math.max(150, pad.clientHeight * 0.55));
const rest = () => [pad.clientWidth / 2, Math.min(pad.clientHeight * 0.36, pad.clientHeight - 90)];
function reset(tell = true) { const had = from || pull.v; from = null; pull = { v: 0, a: 0 }; trail = []; turn = 0; paint(); if (tell && had) net.send({ t: 'pull', v: 0 }); sent = '0'; }
function read(x, y) { const dx = x - from[0], dy = y - from[1], d = Math.hypot(dx, dy); return d < DEAD ? { v: 0, a: 0, dx, dy } : { v: Math.min(1, (d - DEAD) / reach() + TAUT), a: Math.atan2(-dx, dy), dx, dy }; }
function paint() {
  const lock = !!S?.me.fx.includes('power'); pad.classList.toggle('lock', lock);
  const [hx, hy] = from ? from.slice(2) : rest(), R = reach(), { v, a } = pull, d = v ? DEAD + (v - TAUT) * R : 0, kx = hx - Math.sin(a) * d, ky = hy + Math.cos(a) * d, set = (e, o) => { for (const k in o) e.setAttribute(k, o[k]); };
  [...$('#rings').children].forEach((c, i) => set(c, { cx: hx, cy: hy, r: DEAD + R * (i + 1) / 3 })); set($('#home'), { cx: hx, cy: hy }); set($('#knob'), { cx: kx, cy: ky }); set($('#shine'), { cx: kx - 13, cy: ky - 15 }); set($('#band'), { d: v ? `M${hx} ${hy}L${kx} ${ky}` : '' });
  const L = lock ? 74 : 46 + v * 90, W = lock ? 24 : 13 + v * 13, s = Math.sin(a), c = -Math.cos(a), P = (f, r) => `${hx + s * f - c * r} ${hy + c * f + s * r}`; // the way the ball will go
  set($('#shot'), { d: v ? `M${P(18, -W * 0.4)}L${P(L, -W * 0.4)}L${P(L, -W)}L${P(L + W * 1.7, 0)}L${P(L, W)}L${P(L, W * 0.4)}L${P(18, W * 0.4)}Z` : '', fill: lock || v > 0.75 ? '#ff4f45' : v > 0.4 ? '#ffd21f' : '#fff' });
  $('#pct').textContent = lock ? '200%' : v ? Math.round(v * 100) + '%' : ''; $('#pl').textContent = v ? 'Let go to putt, slide back to cancel' : lock ? 'Power is locked. Pull back to aim' : 'Pull back to aim and set power';
}
pad.onpointerdown = e => { if (from) return; const b = pad.getBoundingClientRect(); pad.setPointerCapture(e.pointerId); from = [e.clientX, e.clientY, e.clientX - b.left, e.clientY - b.top, e.pointerId]; trail = []; paint(); };
pad.onpointermove = e => { if (!from || e.pointerId !== from[4]) return; pull = read(e.clientX, e.clientY); trail.push([e.timeStamp, pull]); if (trail.length > 30) trail.shift(); paint(); };
pad.onpointerup = e => {
  if (!from || e.pointerId !== from[4]) return; let p = pull;
  // a lifting thumb rolls a few pixels: use where it was a moment before, unless it was really still moving
  const old = [...trail].reverse().find(q => e.timeStamp - q[0] > 55)?.[1]; if (p.v && old?.v && Math.hypot(old.dx - p.dx, old.dy - p.dy) < 9) p = old;
  if (p.v) { net.send({ t: 'shoot', v: p.v, a: p.a }); buzz(20 + p.v * 50); from = null; pull = { v: 0, a: 0 }; sent = '0'; paint(); } else reset();
};
pad.onpointercancel = () => reset(); addEventListener('resize', paint);
const hold = (el, down, up) => { el.onpointerdown = e => { e.preventDefault(); down(); }; el.onpointerup = el.onpointercancel = el.onpointerleave = up; };
hold($('#see'), () => net.send({ t: 'view', on: true }), () => net?.send({ t: 'view', on: false }));
hold($('#tl'), () => { turn = -1; }, () => { turn = 0; }); hold($('#tr'), () => { turn = 1; }, () => { turn = 0; });
window.__net = () => net?.info(); setInterval(() => { if (!net || !S?.turn || net.relayed && ++beat % 3) return; // gentler on the relay
  if (turn && !pull.v) net.send({ t: 'aim', d: turn * (net.relayed ? 0.165 : 0.055) }); const k = pull.v ? pull.v.toFixed(3) + pull.a.toFixed(3) : '0'; if (k !== sent) { sent = k; net.send({ t: 'pull', v: pull.v, a: pull.a }); } }, 33);
document.addEventListener('contextmenu', e => e.preventDefault()); document.addEventListener('gesturestart', e => e.preventDefault());
