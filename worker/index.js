// NiDu çevrimiçi oda sunucusu (Cloudflare Worker + Durable Object).
// Statik oyun dosyalarını ASSETS sunar; yalnız /api/room/<KOD>/ws yolu buraya gelir.
//
// Oda mantığı çok basit bir aktarıcıdır (oyunu ev sahibinin tarayıcısı oynatır):
//   slot 0 = ev sahibi (odayı kuran), slot 1..3 = misafirler.
//   Misafirin her mesajı ev sahibine {"f":<slot>,"m":<mesaj>} olarak gider.
//   Ev sahibinin her mesajı bütün misafirlere aynen gider.
//   Sunucu kendisi şunları yollar: welcome, join, leave, hostLeft, error.
import { DurableObject } from 'cloudflare:workers';

const CODE_RE = /^\/api\/room\/([A-HJ-NP-Z2-9]{5})\/ws$/;
const MAX_MSG = 8 * 1024;

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    const m = url.pathname.match(CODE_RE);
    if (m) {
      if (req.headers.get('Upgrade') !== 'websocket') return new Response('WebSocket bekleniyor', { status: 426 });
      // Başka sitelerin bu odaları kullanmasını engelle (tarayıcı Origin başlığı)
      const origin = req.headers.get('Origin');
      if (origin) {
        const o = new URL(origin).hostname;
        const okHost = o === url.hostname || o === 'localhost' || o === '127.0.0.1' || o.endsWith('.nilduru.com.tr') || /^192\.168\./.test(o);
        if (!okHost) return new Response('izin yok', { status: 403 });
      }
      const stub = env.ROOMS.get(env.ROOMS.idFromName(m[1]));
      return stub.fetch(req);
    }
    if (url.pathname.startsWith('/api/')) return new Response('bulunamadı', { status: 404 });
    return env.ASSETS.fetch(req);
  },
};

export class Room extends DurableObject {
  sockets() {
    return this.ctx.getWebSockets().map((ws) => ({ ws, slot: ws.deserializeAttachment()?.slot }));
  }

  toSlot(slot, text) {
    for (const s of this.sockets()) if (s.slot === slot) { try { s.ws.send(text); } catch { /* kapanmış */ } }
  }

  toGuests(text) {
    for (const s of this.sockets()) if (s.slot !== 0) { try { s.ws.send(text); } catch { /* kapanmış */ } }
  }

  async fetch(req) {
    const url = new URL(req.url);
    const role = url.searchParams.get('role') === 'host' ? 'host' : 'guest';
    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);
    this.ctx.acceptWebSocket(server);
    const used = this.sockets().filter((s) => s.ws !== server).map((s) => s.slot);
    const fail = (code) => {
      server.send(JSON.stringify({ t: 'error', code }));
      server.close(4000, code);
      return new Response(null, { status: 101, webSocket: client });
    };
    let slot;
    if (role === 'host') {
      if (used.includes(0)) return fail('taken');
      const max = Math.min(4, Math.max(2, Number(url.searchParams.get('max')) || 2));
      await this.ctx.storage.put('max', max);
      slot = 0;
    } else {
      if (!used.includes(0)) return fail('noroom');
      const max = (await this.ctx.storage.get('max')) || 2;
      slot = [1, 2, 3].slice(0, max - 1).find((s) => !used.includes(s));
      if (slot === undefined) return fail('full');
    }
    server.serializeAttachment({ slot });
    server.send(JSON.stringify({ t: 'welcome', slot }));
    if (slot !== 0) this.toSlot(0, JSON.stringify({ t: 'join', slot }));
    return new Response(null, { status: 101, webSocket: client });
  }

  webSocketMessage(ws, msg) {
    if (typeof msg !== 'string' || msg.length > MAX_MSG) return;
    const slot = ws.deserializeAttachment()?.slot;
    if (slot === undefined) return;
    if (slot === 0) this.toGuests(msg);
    else this.toSlot(0, `{"f":${slot},"m":${msg}}`);
  }

  webSocketClose(ws) { this.left(ws); }
  webSocketError(ws) { this.left(ws); }

  left(ws) {
    const slot = ws.deserializeAttachment()?.slot;
    try { ws.close(1000, 'bye'); } catch { /* zaten kapalı */ }
    if (slot === 0) {
      // ev sahibi çıktı: oda biter
      this.toGuests(JSON.stringify({ t: 'hostLeft' }));
      for (const s of this.sockets()) if (s.ws !== ws) { try { s.ws.close(1000, 'host left'); } catch { /* */ } }
      this.ctx.storage.deleteAll();
    } else if (slot !== undefined) {
      this.toSlot(0, JSON.stringify({ t: 'leave', slot }));
    }
  }
}
