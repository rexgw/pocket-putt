// How phones and the TV talk. Every phone keeps two routes open and uses whichever is alive:
//   direct: WebRTC straight to the TV (PeerJS's free broker only introduces them). Fastest, but many networks block it.
//   relay:  small encrypted messages through public MQTT servers. Works anywhere a web page works.
// A phone only counts as gone when every route has been silent for GONE ms, so losing one route is invisible to players.
import { mqtt } from './mqtt.js';
const PREFIX = 'pocketputt-v1-', ABC = 'ABCDEFGHJKLMNPQRSTUVWXYZ', GONE = 15000, STALE = 4500, BEAT = 1500;
const RELAYS = ['wss://broker.hivemq.com:8884/mqtt', 'wss://broker.emqx.io:8084/mqtt'], BUNDLE = 200; // in order of preference
export const makeCode = () => Array.from(crypto.getRandomValues(new Uint8Array(4)), n => ABC[n % ABC.length]).join('');
export const cleanCode = s => String(s || '').toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4);
const rnd = () => Array.from(crypto.getRandomValues(new Uint8Array(8)), n => (n % 36).toString(36)).join('');

// for testing: ?peer=localhost:9000, ?relay=ws://localhost:9100, ?route=direct or ?route=relay
const local = u => /^(ws:\/\/)?(localhost|127\.0\.0\.1):\d+$/.test(u || '');
function setup() {
  const q = new URLSearchParams(globalThis.location?.search), peer = q.get('peer'), relay = q.get('relay'), only = q.get('route'), o = { debug: 0, config: { iceServers: [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun.cloudflare.com:3478'] }] } };
  if (local(peer)) { const [h, p] = peer.split(':'); Object.assign(o, { host: h, port: +p, path: '/', secure: false, config: { iceServers: [] } }); }
  const list = local(relay) ? [relay] : relay === '1' || relay === '2' ? [RELAYS[relay - 1]] : local(peer) ? [] : RELAYS;
  return { peer: o, direct: only !== 'relay', relays: only === 'direct' ? [] : list };
}
// The relay servers are public, so messages are scrambled with a key made from the room code.
const enc = new TextEncoder(), dec = new TextDecoder();
async function vault(code) {
  const raw = await crypto.subtle.importKey('raw', enc.encode(PREFIX + code), 'PBKDF2', false, ['deriveBits']);
  const bits = new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: enc.encode('pocket-putt-room'), iterations: 60000 }, raw, 384));
  const key = await crypto.subtle.importKey('raw', bits.slice(0, 32), 'AES-GCM', false, ['encrypt', 'decrypt']);
  let out = Promise.resolve(), into = Promise.resolve(); // chains keep messages in order
  return {
    room: Array.from(bits.slice(32), b => b.toString(16).padStart(2, '0')).join(''),
    seal(m, f) { out = out.then(async () => { const iv = crypto.getRandomValues(new Uint8Array(12)), c = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, enc.encode(JSON.stringify(m)))), b = new Uint8Array(12 + c.length); b.set(iv); b.set(c, 12); f(b); }).catch(() => {}); },
    open(b, f) { into = into.then(async () => { let m; try { m = JSON.parse(dec.decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b.slice(0, 12) }, key, b.slice(12)))); } catch { return; } f(m); }); },
  };
}

// The free servers throw away bursts (one message per phone lost up to 65% in testing), so the TV sends one bundle that every phone reads.
// Game states are nearly identical, so only the first is sent whole and the rest as differences from it.
function bundle(items) { let base = null; return items.map(([i, m]) => { if (m.t !== 'state') return [i, m]; if (!base) return [i, base = m]; const d = {}; for (const k in m) if (JSON.stringify(m[k]) !== JSON.stringify(base[k])) d[k] = m[k]; return [i, d, 1]; }); }
function unbundle(a, id, f) { let base = null; for (const [i, m, part] of a) { if (!part && m.t === 'state') base = m; if (i === id) f(part ? { ...base, ...m } : m); } }

// ---- TV side
export function hostRoom(code, { onReady, onMessage, onLeave, onStatus }) {
  const cfg = setup(), me = rnd(), folk = new Map(); // player id -> { out: route -> send, via, seen, ses, max, did }
  let peer, tries = 0, relays = [], n = 0, peerUp = false, settled = false, started = Date.now();
  const status = () => onStatus(peerUp || relays.some(r => r.up) ? 'ok' : Date.now() - started > 6000 ? 'offline' : 'wait');
  // every message carries: i = player id, s = that page load, q = counter, u = "answer me on this route"
  function hear(m, route, out) {
    if (!m || typeof m !== 'object' || typeof m.i !== 'string') return; const id = m.i.slice(0, 24); let f = folk.get(id);
    if (!f) { if (m.t !== 'join') return void out({ t: 'who', h: me }); folk.set(id, f = { out: new Map(), did: [] }); }
    if (f.ses !== m.s) { if (m.t !== 'join') return; f.ses = m.s; f.max = 0; f.did = []; f.out.clear(); f.via = null; }
    f.seen = Date.now(); f.out.set(route, out); if (m.u || !f.via || !f.out.has(f.via)) f.via = route;
    if (m.t === 'ping') return void out({ t: 'pong', h: me, at: m.at });
    if (m.t === 'join') { out({ t: 'pong', h: me }); if (f.in) { onMessage(id, { t: 'again' }); return; } f.in = true; return onMessage(id, m); }
    if (m.x) { out({ t: 'ack', h: me, k: m.q }); if (f.did.includes(m.q)) return; f.did.push(m.q); if (f.did.length > 60) f.did.shift(); } else if (m.q < f.max) return; // sent on both routes, or overtaken
    f.max = Math.max(f.max, m.q); onMessage(id, m);
  }
  async function relay(c) {
    for (const r of relays) r.close(); relays = []; if (!cfg.relays.length) return; const v = await vault(c); if (c !== code) return;
    relays = cfg.relays.map((url, k) => { const outs = {}; let box = [], due = 0, ago = 0;
      const post = () => { due = 0; ago = Date.now(); const b = bundle(box); box = []; v.seal(b, b => r.send(`pocketputt/${v.room}/all`, b)); };
      const put = (i, m) => { if (m.t === 'state' || m.t === 'pong') box = box.filter(([j, o]) => j !== i || o.t !== m.t); box.push([i, m]); due ||= setTimeout(post, Math.max(30, BUNDLE - (Date.now() - ago))); }; // only the newest state matters
      const r = mqtt(url, `pocketputt/${v.room}/tv`, { onUp: status, onDown: status, onData: b => v.open(b, m => { if (typeof m?.i === 'string' && /^\w{1,24}$/.test(m.i)) hear(m, 'relay' + k, outs[m.i] ||= o => put(m.i, o)); }) }); return r; });
  }
  const ready = () => { if (settled === code) return; settled = code; relay(code); onReady(code); };
  const open = () => {
    peer = new Peer(PREFIX + code, cfg.peer);
    peer.on('open', () => { tries = 0; peerUp = true; ready(); status(); });
    peer.on('error', e => {
      if (e.type === 'unavailable-id') { if (++tries > 3) { code = makeCode(); tries = 0; } peer.destroy(); setTimeout(open, 1200); }
      else if (['network', 'server-error', 'socket-error', 'socket-closed'].includes(e.type)) { peerUp = false; status(); }
    });
    peer.on('disconnected', () => { peerUp = false; status(); setTimeout(() => { if (!peer.destroyed && peer.disconnected) peer.reconnect(); }, 2500); });
    peer.on('connection', c => {
      const route = 'direct', out = m => { if (c.open) c.send(m); }; let id;
      c.on('data', m => { id = m?.i; hear(m, route, out); });
      const gone = () => { const f = folk.get(id); if (f?.out.get(route) === out) { f.out.delete(route); if (f.via === route) f.via = [...f.out.keys()].at(-1) || null; } }; // the relay carries on
      c.on('close', gone); c.on('error', gone);
    });
  };
  if (cfg.direct) { open(); setTimeout(ready, 7000); } else setTimeout(ready, 0); // the introduction service may be down: the relay still works
  let tick = Date.now();
  setInterval(() => { const now = Date.now(); if (now - tick > 8000) for (const f of folk.values()) f.seen = now; tick = now; status(); // this page was asleep, not them
    for (const [id, f] of folk) if (now - f.seen > GONE) { folk.delete(id); onLeave(id); } }, 2000);
  return {
    send(id, m) { const f = folk.get(id); f?.out.get(f.via)?.({ ...m, h: me, n: ++n }); },
    drop(id) { setTimeout(() => folk.delete(id), 400); },
    routes: () => Object.fromEntries([...folk].map(([k, f]) => [k, f.via])),
  };
}

// ---- phone side
const SURE = new Set(['shoot', 'use', 'choose', 'start', 'course', 'next', 'react']); // sent on every open route until the TV confirms, handled once
export function joinRoom(code, hello, { onMessage, onStatus }) {
  const cfg = setup(), ses = rnd(), id = String(hello.id).replace(/\W/g, '').slice(0, 24), routes = new Map(); // route -> { send, heard, rtt }
  let alive = true, q = 0, best = null, tv = null, last = 0, state = '', born = Date.now(), nobody = false, peer, relays = [], again, fails = 0;
  const sure = new Map(), spread = p => { for (const [k, r] of routes) r.send({ ...p, u: k === best ? 1 : 0 }); };
  const resend = setInterval(() => { for (const [k, w] of sure) if (w.left-- > 0) spread(w.p); else sure.delete(k); }, 600);
  const say = s => { if (alive && s !== state) onStatus(state = s); };
  const pack = m => ({ ...m, i: id, s: ses, q: ++q }), join = r => r.send(pack({ t: 'join', name: hello.name, u: r === routes.get(best) || !best ? 1 : 0 }));
  function choose() { // direct wins while it answers; otherwise the first relay that answers
    const now = Date.now(), ok = [...routes].filter(([k, r]) => r.heard && now - r.heard < (k === 'direct' ? STALE : STALE * 2)), d = ok.find(([k]) => k === 'direct'), relay = ok.sort((a, b) => a[0] < b[0] ? -1 : 1)[0]; // relay0 before relay1
    const pick = d || relay; if (pick && pick[0] !== best) { best = pick[0]; pick[1].send(pack({ t: 'ping', u: 1, at: now })); }
  }
  function hear(m, k) {
    const r = routes.get(k); if (!alive || !r || !m) return; r.heard = Date.now(); if (m.at) r.rtt = Date.now() - m.at;
    if (m.t === 'who') return join(r); // the TV restarted, or thought we had gone
    if (m.h !== tv) { tv = m.h; last = 0; } choose(); say('ok'); if (m.t === 'pong') return; if (m.t === 'ack') return void sure.delete(m.k);
    if (m.t === 'state') { if (m.n < last) return; last = m.n; } onMessage(m);
  }
  const add = (k, send) => { const r = { send, heard: 0 }; routes.set(k, r); join(r); };
  const lose = k => { routes.delete(k); if (best === k) { best = null; choose(); } };
  function direct() {
    if (!alive) return; clearTimeout(again); const mine = peer = new Peer(cfg.peer); let c, done = false;
    const redo = () => { if (done) return; done = true; clearTimeout(limit); if (mine === peer) lose('direct'); try { mine.destroy(); } catch {} if (alive) again = setTimeout(direct, Math.min(60000, 3000 * 2 ** fails++)); };
    const limit = setTimeout(redo, 14000);
    mine.on('open', () => { if (c) return; c = mine.connect(PREFIX + code, { reliable: true, serialization: 'json' });
      c.on('open', () => { clearTimeout(limit); fails = 0; nobody = false; add('direct', m => { if (c.open) c.send(m); }); }); c.on('data', m => hear(m, 'direct')); c.on('close', redo); c.on('error', redo); });
    mine.on('error', e => { if (e.type === 'peer-unavailable') nobody = true; if (!routes.has('direct')) redo(); });
  }
  if (cfg.direct) direct();
  if (cfg.relays.length) vault(code).then(v => { if (!alive) return; relays = cfg.relays.map((url, k) => { const r = mqtt(url, `pocketputt/${v.room}/all`, { onUp: () => add('relay' + k, m => v.seal(m, b => r.send(`pocketputt/${v.room}/tv`, b))), onDown: () => lose('relay' + k), onData: b => v.open(b, a => { if (Array.isArray(a)) unbundle(a, id, m => hear(m, 'relay' + k)); }) }); return r; }); });
  const beat = () => {
    if (!alive) return; const now = Date.now(); beat.n = (beat.n || 0) + 1; choose(); const heard = Math.max(0, ...[...routes.values()].map(r => r.heard));
    for (const [k, r] of routes) { if (!r.heard) join(r); else if (beat.n % (k === 'direct' ? 1 : k === best ? 2 : 4) === 0) r.send(pack({ t: 'ping', u: k === best ? 1 : 0, at: now })); }
    if (!heard && now - born > 9000) say(nobody || routes.size ? 'noroom' : 'slow'); else if (heard && now - heard > 10000) { say('lost'); }
  };
  const timer = setInterval(beat, BEAT), wake = () => { if (document.hidden || !alive) return; for (const r of relays) r.poke(); if (cfg.direct && !routes.has('direct')) { fails = 0; } beat(); };
  globalThis.document?.addEventListener('visibilitychange', wake); globalThis.addEventListener?.('online', wake);
  return {
    send(m) { const p = pack(m); if (SURE.has(m.t)) { p.x = 1; sure.set(p.q, { p, left: 5 }); spread(p); } else routes.get(best)?.send({ ...p, u: 1 }); },
    stop() { alive = false; clearInterval(timer); clearInterval(resend); clearTimeout(again); for (const r of relays) r.close(); try { peer?.destroy(); } catch {} },
    get relayed() { return best !== 'direct'; }, up: () => relays.map(r => r.up), info: () => ({ best, ...Object.fromEntries([...routes].map(([k, r]) => [k, r.rtt])) }),
  };
}
