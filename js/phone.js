import { POWERS, icon } from './powers.js';
import { SETS } from './levels.js';
import { joinRoom, cleanCode } from './net.js';
const $ = s => document.querySelector(s), store = { get: k => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch {} } };
// a tab keeps its identity through reloads and dropped connections
let id; try { id = sessionStorage.getItem('putt-id'); } catch {} id ||= store.get('putt-id-' + cleanCode(location.hash)) || crypto.getRandomValues(new Uint32Array(2)).join('');
let net, S = null, tries = 0, noteT;
$('#ic').value = cleanCode(location.hash); $('#in').value = store.get('putt-name') || ''; ($('#ic').value ? $('#in') : $('#ic')).focus?.();
$('#f').onsubmit = e => {
  e.preventDefault(); const code = cleanCode($('#ic').value), name = $('#in').value.trim();
  if (code.length < 4) return void ($('#msg').textContent = 'The room code is the 4 letters on the TV.');
  if (!name) return void ($('#msg').textContent = 'Add a name so people know whose ball it is.');
  store.set('putt-name', name); try { sessionStorage.setItem('putt-id', id); } catch {} store.set('putt-id-' + code, id); document.activeElement?.blur?.(); $('#msg').textContent = 'Connecting…'; $('#jb').disabled = true; tries = 0; net?.stop();
  net = joinRoom(code, { id, name }, {
    onMessage, onStatus(s) {
      if (s === 'ok') { tries = 0; hideNote('conn'); return; }
      if (!S) { tries++; $('#msg').textContent = s === 'noroom' ? `No game found for ${code}. Check the letters on the TV.` : tries > 2 ? 'Still trying. Joining the same Wi-Fi as the TV usually fixes this.' : 'Connecting…'; if (s === 'noroom') { net.stop(); $('#jb').disabled = false; } }
      else note(null, 'Reconnecting', 'Your spot is saved.', 0, 'conn');
    } });
  try { navigator.wakeLock?.request('screen').catch(() => {}); } catch {}
};
document.addEventListener('visibilitychange', () => { if (!document.hidden && S) try { navigator.wakeLock?.request('screen').catch(() => {}); } catch {} });
function note(k, h, m, ms = 3200, tag = '') { const n = $('#note'); n.dataset.tag = tag; n.innerHTML = k ? `<div class="ib" style="background:${POWERS[k].color}">${icon(k, 28)}</div>` : ''; const d = document.createElement('div'), b = document.createElement('b'); b.textContent = h; d.append(b, m); n.append(d); n.hidden = false; clearTimeout(noteT); if (ms) noteT = setTimeout(() => { n.hidden = true; }, ms); }
const hideNote = tag => { if ($('#note').dataset.tag === tag) $('#note').hidden = true; }, buzz = p => { try { navigator.vibrate?.(p); } catch {} };
function onMessage(m) {
  if (m.t === 'state') { S = m; draw(); } if (m.t === 'buzz') buzz(m.ms);
  if (m.t === 'full') { net.stop(); $('#msg').textContent = 'This game already has 8 players.'; $('#jb').disabled = false; }
  if (m.t === 'got') { buzz([40, 40, 40]); note(m.k, `You got ${POWERS[m.k].name}`, POWERS[m.k].text, 4000); }
  if (m.t === 'hit') { buzz([90, 50, 90]); note(m.k, `${m.by} used ${POWERS[m.k].name}`, { stun: 'Your aim wobbles next shot.', size: 'Your ball is giant next shot.', ice: 'You slide like ice next shot.', power: 'You get 70% more power next shot.', swap: 'You traded places.', bomb: 'Bomb by your ball!' }[m.k] || ''); }
  if (m.t === 'note') note(null, m.m, '', 2400);
}
let slots = '', watch = '';
function draw() {
  $('#join').hidden = true; $('#play').hidden = false; const { me, hole, phase } = S, mine = S.turn && phase === 'aim' && S.can;
  $('#hn').textContent = hole && phase !== 'lobby' ? hole.name : me.name; $('#hs').textContent = hole && phase !== 'lobby' ? `Hole ${hole.n} of ${hole.of}, par ${hole.par}` : 'You\'re in';
  $('#st').innerHTML = phase === 'lobby' ? `<span style="display:block;width:30px;height:30px;border-radius:50%;background:${me.color}"></span>` : `<b>${me.strokes}</b><p>${Math.floor(me.clock / 60)}:${String(me.clock % 60).padStart(2, '0')} left</p>`;
  $('#fx').innerHTML = [...me.fx, ...(me.shield ? ['shield'] : [])].map(k => `<span class="tagp" style="background:${POWERS[k].color}">${icon(k, 18)}${POWERS[k].name}</span>`).join('');
  $('#pad').hidden = !mine; $('#watch').hidden = mine; $('#knob').style.background = me.color; if (!mine) reset(false);
  const game = ['aim', 'roll', 'intro', 'wait'].includes(phase); $('#pow').hidden = !game;
  const sk = me.held.join() + phase; if (sk !== slots) { slots = sk; $('#pow').innerHTML = [0, 1, 2].map(i => { const k = me.held[i]; return k ? `<button class="slot" data-i="${i}" style="background:${POWERS[k].color}">${icon(k, 32)}${POWERS[k].name}</button>` : '<button class="slot" disabled>Empty</button>'; }).join(''); for (const b of document.querySelectorAll('.slot[data-i]')) b.onclick = () => { b.disabled = true; setTimeout(() => { b.disabled = false; }, 700); buzz(30); net.send({ t: 'use', i: +b.dataset.i }); }; }
  if (mine) return;
  const e = document.createElement('div'); let h, p = '';
  if (phase === 'lobby') { h = S.lead ? 'Pick a course' : 'Waiting to start'; p = S.lead ? '' : 'The first player picks the course and starts the game.'; }
  else if (phase === 'holeEnd') { h = 'Hole finished'; p = 'The next one starts in a moment.'; } else if (phase === 'final') { h = 'Final scores'; }
  else if (phase === 'intro') { h = 'Look at the TV'; p = 'Here comes the next hole.'; }
  else if (S.turn) { h = phase === 'roll' ? 'Rolling…' : 'Your turn'; p = phase === 'roll' ? '' : 'Hang on, balls are still moving.'; }
  else { h = me.done ? 'You\'re done here' : `${S.cur?.name || 'Someone'} is up`; p = me.done ? 'You can still use power-ups on the others.' : 'You can use power-ups any time, even now.'; }
  e.innerHTML = `<h2>${h}</h2>${p ? `<p>${p}</p>` : ''}` + (phase === 'lobby' && S.lead ? `<div class="pick">${[...SETS.map((s, i) => [i, s.name, s.level]), ['all', 'Grand Tour', '24 holes']].map(([i, n, l]) => `<button data-c="${i}" aria-pressed="${i === S.course}">${n}<span>${l}</span></button>`).join('')}</div><button class="btn" id="go" style="margin-bottom:16px">Start game</button>` : '')
    + (S.lead && phase === 'holeEnd' ? '<button class="btn" id="nx" style="margin-bottom:16px">Next hole</button>' : S.lead && phase === 'final' ? '<button class="btn" id="nx" style="margin-bottom:16px">Play again</button>' : '')
    + S.list.map(q => `<div class="row"><span class="dot" style="background:${q.c}"></span><span class="n">${q.n}${q.me ? ' (you)' : ''}${q.a ? ' (away)' : ''}</span>${phase === 'lobby' ? '' : `<span class="s">${phase === 'holeEnd' || phase === 'final' ? '' : q.s + ' here, '}${q.t} total</span>`}</div>`).join('');
  if (e.innerHTML === watch && $('#watch').firstChild) return; watch = e.innerHTML; $('#watch').innerHTML = watch;
  for (const b of $('#watch').querySelectorAll('[data-c]')) b.onclick = () => net.send({ t: 'course', c: b.dataset.c === 'all' ? 'all' : +b.dataset.c });
  if ($('#go')) $('#go').onclick = () => net.send({ t: 'start' }); if ($('#nx')) $('#nx').onclick = () => net.send({ t: 'next' });
}
// aim: slow swipes are fine, fast swipes are coarse
let ax = null, at = 0, acc = 0, dial = 0, flush = 0; const aim = $('#aim'), pull = $('#pull');
aim.onpointerdown = e => { aim.setPointerCapture(e.pointerId); ax = e.clientX; at = e.timeStamp; };
aim.onpointermove = e => { if (ax === null) return; const d = e.clientX - ax, v = Math.abs(d) / Math.max(4, e.timeStamp - at); ax = e.clientX; at = e.timeStamp; acc += d * (0.0022 + Math.min(0.0075, v * 0.007)); dial += d; $('#dial').style.backgroundPositionX = dial + 'px'; };
aim.onpointerup = aim.onpointercancel = () => { ax = null; };
let py = null, pw = 0, sentP = 0;
function reset(tell = true) { const had = py !== null || pw; py = null; pw = 0; paint(); if (tell && had) net.send({ t: 'pull', v: 0 }); sentP = 0; }
function paint() { const H = pull.clientHeight - 150; $('#fill').style.transform = `scaleY(${pw})`; $('#knob').style.transform = `translateY(${pw * Math.max(40, H)}px)`; $('#pct').textContent = pw ? Math.round(pw * 100) + '%' : ''; $('#pl').textContent = pw ? 'Slide back up to cancel' : 'Pull down, let go to putt'; }
pull.onpointerdown = e => { pull.setPointerCapture(e.pointerId); py = e.clientY; pw = 0; };
pull.onpointermove = e => { if (py === null) return; pw = Math.max(0, Math.min(1, (e.clientY - py - 14) / Math.max(120, Math.min(300, innerHeight - py - 30)))); paint(); };
pull.onpointerup = () => { if (py === null) return; const v = pw; if (v >= 0.03) { if (acc) net.send({ t: 'aim', d: acc }); acc = 0; net.send({ t: 'shoot', v }); buzz(20 + v * 50); py = null; pw = 0; sentP = 0; paint(); } else reset(); };
pull.onpointercancel = () => reset();
const see = on => e => { e.preventDefault(); net.send({ t: 'view', on }); }; $('#see').onpointerdown = see(true); $('#see').onpointerup = $('#see').onpointercancel = $('#see').onpointerleave = see(false);
setInterval(() => { if (!net || !S?.turn) return; if (acc) { net.send({ t: 'aim', d: acc }); acc = 0; } if (pw !== sentP) { sentP = pw; net.send({ t: 'pull', v: pw }); } }, 33);
document.addEventListener('contextmenu', e => e.preventDefault()); document.addEventListener('gesturestart', e => e.preventDefault());
