// A very small MQTT 3.1.1 client over WebSocket: connect, subscribe, publish, QoS 0. Used as the backup route when a phone can't reach the TV directly.
const enc = new TextEncoder(), dec = new TextDecoder();
const str = s => { const b = typeof s === 'string' ? enc.encode(s) : s; return [b.length >> 8, b.length & 255, ...b]; };
function packet(head, body) { const n = []; let l = body.length; do { let d = l % 128; l = Math.floor(l / 128); if (l) d |= 128; n.push(d); } while (l); const o = new Uint8Array(1 + n.length + body.length); o[0] = head; o.set(n, 1); o.set(body, 1 + n.length); return o; }

// keeps one connection alive for as long as it is wanted; onUp fires after every (re)connect, once the subscription is in place
export function mqtt(url, topic, { onUp, onDown, onData }) {
  let ws, up = false, dead = false, wait = 1000, beat, heard = 0, buf = new Uint8Array(0), retry;
  const down = () => { clearInterval(beat); clearTimeout(retry); const was = up; up = false; if (was) onDown?.(); if (!dead) { retry = setTimeout(open, wait); wait = Math.min(15000, wait * 1.7); } };
  function open() {
    if (dead) return; buf = new Uint8Array(0); let mine; try { mine = ws = new WebSocket(url, 'mqtt'); } catch { return down(); }
    mine.binaryType = 'arraybuffer'; const give = setTimeout(() => mine.close(), 9000);
    mine.onopen = () => mine.send(packet(0x10, [...str('MQTT'), 4, 2, 0, 40, ...str('pp' + Array.from(crypto.getRandomValues(new Uint8Array(9)), n => (n % 36).toString(36)).join(''))]));
    mine.onclose = () => { clearTimeout(give); if (mine === ws) { ws = null; down(); } };
    mine.onmessage = e => {
      if (mine !== ws) return; heard = Date.now(); const a = new Uint8Array(e.data); if (buf.length) { const j = new Uint8Array(buf.length + a.length); j.set(buf); j.set(a, buf.length); buf = j; } else buf = a;
      for (;;) {
        let len = 0, m = 1, i = 1, d; do { if (i >= buf.length) return; d = buf[i++]; len += (d & 127) * m; m *= 128; } while (d & 128);
        if (buf.length < i + len) return; const type = buf[0] >> 4, body = buf.subarray(i, i + len); buf = buf.slice(i + len);
        if (type === 2) { if (body[1]) return mine.close(); mine.send(packet(0x82, [0, 1, ...str(topic), 0])); }
        else if (type === 9) { clearTimeout(give); up = true; wait = 1000; beat = setInterval(() => { if (Date.now() - heard > 40000) return mine.close(); mine.send(new Uint8Array([0xc0, 0])); }, 15000); onUp?.(); }
        else if (type === 3) { const t = body[0] << 8 | body[1]; onData(body.slice(2 + t), dec.decode(body.subarray(2, 2 + t))); }
      }
    };
  }
  open();
  return {
    get up() { return up; },
    send(to, bytes) { if (!up || ws?.readyState !== 1) return false; const t = str(to), b = new Uint8Array(t.length + bytes.length); b.set(t); b.set(bytes, t.length); ws.send(packet(0x30, b)); return true; },
    poke() { if (!up && !dead) { clearTimeout(retry); if (!ws) { wait = 1000; open(); } } },
    close() { dead = true; clearTimeout(retry); clearInterval(beat); up = false; const w = ws; ws = null; w?.close(); },
  };
}
