// Phones talk straight to the TV over WebRTC. PeerJS's free broker only introduces them.
const PREFIX = 'pocketputt-v1-', ABC = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
export const makeCode = () => Array.from(crypto.getRandomValues(new Uint8Array(4)), n => ABC[n % ABC.length]).join('');
export const cleanCode = s => String(s || '').toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4);
function options() {
  const o = { debug: 0 }, local = new URLSearchParams(location.search).get('peer'); // ?peer=localhost:9000 for testing
  if (local && /^(localhost|127\.0\.0\.1):\d+$/.test(local)) { const [h, p] = local.split(':'); Object.assign(o, { host: h, port: +p, path: '/', secure: false, config: { iceServers: [] } }); }
  return o;
}
export function hostRoom(code, { onReady, onMessage, onLeave, onStatus }) {
  let peer, tries = 0; const conns = new Map(); // player id -> connection
  const open = () => {
    peer = new Peer(PREFIX + code, options());
    peer.on('open', () => { tries = 0; onStatus('ok'); onReady(code); });
    peer.on('error', e => {
      if (e.type === 'unavailable-id') { if (++tries > 3) { code = makeCode(); tries = 0; } peer.destroy(); setTimeout(open, 1200); }
      else if (['network', 'server-error', 'socket-error', 'socket-closed'].includes(e.type)) onStatus('offline');
      else console.warn(e.type, e.message);
    });
    peer.on('disconnected', () => { onStatus('offline'); setTimeout(() => { if (!peer.destroyed && peer.disconnected) peer.reconnect(); }, 2500); });
    peer.on('connection', c => {
      let id = null; c.seen = Date.now();
      c.on('data', m => {
        c.seen = Date.now(); if (!m || typeof m !== 'object') return;
        if (m.t === 'join' && typeof m.id === 'string') { id = m.id.slice(0, 24); const old = conns.get(id); conns.set(id, c); c.pid = id; if (old && old !== c) old.close(); }
        if (id && conns.get(id) === c && m.t !== 'ping') onMessage(id, m, c);
      });
      const gone = () => { if (id && conns.get(id) === c) { conns.delete(id); onLeave(id); } };
      c.on('close', gone); c.on('error', gone); c.gone = gone;
    });
  };
  open();
  setInterval(() => { for (const c of [...conns.values()]) if (Date.now() - c.seen > 9000) { c.gone(); c.close(); } }, 2000);
  return { send: (id, m) => { const c = conns.get(id); if (c?.open) c.send(m); }, drop: id => { const c = conns.get(id); conns.delete(id); setTimeout(() => c?.close(), 400); } };
}
export function joinRoom(code, hello, { onMessage, onStatus }) {
  let peer, conn, alive = true, last = 0, timer;
  const retry = why => { if (!alive) return; onStatus(why); clearTimeout(timer); timer = setTimeout(connect, 2000); };
  const connect = () => {
    if (!alive) return; try { peer?.destroy(); } catch {}
    const mine = peer = new Peer(options()); last = Date.now();
    mine.on('open', () => {
      const c = conn = mine.connect(PREFIX + code, { reliable: true, serialization: 'json' });
      c.on('open', () => { last = Date.now(); c.send({ t: 'join', ...hello }); onStatus('ok'); });
      c.on('data', m => { last = Date.now(); if (m.t !== 'pong') onMessage(m); });
      c.on('close', () => { if (mine === peer) retry('lost'); });
    });
    mine.on('error', e => { if (mine === peer) retry(e.type === 'peer-unavailable' ? 'noroom' : 'lost'); });
  };
  connect();
  setInterval(() => { if (!alive) return; if (conn?.open) conn.send({ t: 'ping' }); if (Date.now() - last > 12000) retry('lost'); }, 2500);
  document.addEventListener('visibilitychange', () => { if (!document.hidden && alive && !conn?.open) { clearTimeout(timer); connect(); } });
  return { send: m => { if (conn?.open) conn.send(m); }, stop: () => { alive = false; clearTimeout(timer); peer?.destroy(); } };
}
