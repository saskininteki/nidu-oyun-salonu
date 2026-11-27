// NiDu service worker: uygulama gibi kurulabilsin, ikinci açılış hızlı olsun, internet yokken de açılsın.
// Strateji:
//  - Sayfalar (HTML): önce internet (güncel sürüm), yoksa önbellek.
//  - assets/ (adında sürüm karması var, değişmez): önce önbellek.
//  - Modeller, animasyonlar, sesler, müzikler, görseller: önbellekten hemen ver, arkada yenile (dosya güncellenirse bir sonraki açılışta yeni gelir).
//  - /api/ (çevrimiçi oda) ve başka sitelere giden istekler hiç önbelleğe alınmaz.
const VERSION = 'nidu-v2-tablet';
// (sayfaların kendisi ilk açılışta önbelleğe alınır; sunucu .html adreslerini yönlendirdiği için burada listelenmez)
const CORE = ['./', './manifest.webmanifest', './icons/icon-192.png', './icons/icon-512.png'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(CORE)).catch(() => {}).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k.startsWith('nidu-') && k !== VERSION) await caches.delete(k);
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin || url.pathname.includes('/api/')) return;
  // ses/müzik parça istekleri (Range) doğrudan ağa: tarayıcı akışını bozmayalım
  if (req.headers.has('range')) return;

  if (req.mode === 'navigate' || req.destination === 'document') {
    e.respondWith((async () => {
      try {
        const res = await fetch(req);
        if (res.ok) {
          // sunucu futbol.html → /futbol yönlendiriyor; yönlendirilmiş yanıt sayfa olarak önbellekten verilemez, temiz kopya sakla
          const copy = res.redirected
            ? new Response(await res.clone().blob(), { status: res.status, statusText: res.statusText, headers: res.headers })
            : res.clone();
          await (await caches.open(VERSION)).put(req, copy);
        }
        return res;
      } catch {
        return (await caches.match(req, { ignoreSearch: true })) || (await caches.match('./')) || (await caches.match('./index.html')) || Response.error();
      }
    })());
    return;
  }

  if (url.pathname.includes('/assets/')) {
    e.respondWith((async () => {
      const hit = await caches.match(req);
      if (hit) return hit;
      const res = await fetch(req);
      if (res.ok) await (await caches.open(VERSION)).put(req, res.clone());
      return res;
    })());
    return;
  }

  // büyük ama adı sabit dosyalar: önbellekten hemen, arkada yenile
  e.respondWith((async () => {
    const cache = await caches.open(VERSION);
    const hit = await cache.match(req);
    const refresh = fetch(req).then(async (res) => { if (res.ok && res.status === 200) await cache.put(req, res.clone()); return res; }).catch(() => null);
    if (hit) { e.waitUntil(refresh); return hit; }
    return (await refresh) || Response.error();
  })());
});
