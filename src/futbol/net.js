// Çevrimiçi oda bağlantısı (worker/index.js ile konuşur).
// Ev sahibi: oyunu kendi tarayıcısında oynatır, durumu misafirlere yollar.
// Misafir: yalnız tuşlarını yollar, ev sahibinden gelen durumu çizer.

const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // karışan harfler yok (I, O, 0, 1)

export function newRoomCode() {
  const a = new Uint32Array(5);
  crypto.getRandomValues(a);
  return [...a].map((n) => ALPHABET[n % ALPHABET.length]).join('');
}

export function cleanCode(s) {
  return String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 5);
}
export const validCode = (c) => /^[A-HJ-NP-Z2-9]{5}$/.test(c);

function serverBase() {
  const q = new URLSearchParams(location.search).get('sunucu');
  if (q) return q.replace(/\/$/, '');
  // Vite geliştirme sunucusunda oda sunucusu ayrı çalışır (npx wrangler dev, 8787)
  if (import.meta.env.DEV) return `ws://${location.hostname}:8787`;
  return `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}`;
}

export class NetRoom {
  constructor({ code, role, max = 2, onMessage, onClose }) {
    this.code = code;
    this.role = role; // 'host' | 'guest'
    this.slot = null;
    this.onMessage = onMessage;
    this.onClose = onClose;
    this.closed = false;
    const url = `${serverBase()}/api/room/${code}/ws?role=${role}&max=${max}`;
    this.ws = new WebSocket(url);
    this.ready = new Promise((resolve, reject) => {
      // 8 sn'de bağlanamazsa bağlantıyı da kapat (sonradan açılıp sunucuda görünmez koltuk tutmasın)
      const timer = setTimeout(() => { reject(new Error('network')); this.close(); }, 8000);
      this.ws.addEventListener('message', (e) => {
        let d;
        try { d = JSON.parse(e.data); } catch { return; }
        if (d.t === 'welcome') { this.slot = d.slot; clearTimeout(timer); resolve(this); return; }
        if (d.t === 'error') { clearTimeout(timer); reject(new Error(d.code)); this.close(); return; }
        this.onMessage?.(d);
      });
      this.ws.addEventListener('close', () => {
        clearTimeout(timer);
        reject(new Error('closed'));
        if (!this.closed) { this.closed = true; this.onClose?.(); }
      });
      this.ws.addEventListener('error', () => { clearTimeout(timer); reject(new Error('network')); this.close(); });
    });
  }

  get open() { return this.ws.readyState === WebSocket.OPEN; }

  send(obj) {
    if (this.ws.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(obj));
  }

  close() {
    this.closed = true;
    try { this.ws.close(1000, 'bye'); } catch { /* */ }
  }
}

export function inviteLink(code) {
  const u = new URL(location.href);
  u.search = '';
  u.hash = '';
  u.searchParams.set('oda', code);
  return u.toString();
}
