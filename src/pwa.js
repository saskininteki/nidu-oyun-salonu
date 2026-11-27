// PWA: service worker kaydı ve "Ana ekrana ekle" düğmesi.
// Yalnız gerçek yayında (npm run build) çalışır; geliştirmede ve Poki derlemesinde kapalı
// (Poki kendi çerçevesinde oynatır, kurulum ve önbellek onların işi).
const ON = import.meta.env.PROD && import.meta.env.MODE !== 'poki';

export function registerPwa() {
  if (!ON || !('serviceWorker' in navigator)) return;
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => { /* desteklenmiyorsa sessizce geç */ });
  });
}

// Tarayıcı kuruluma izin verince düğmeyi göster; basınca kurulum penceresi açılır.
// iPhone'da (Safari) bu olay yok: düğme "Paylaş → Ana Ekrana Ekle" ipucu gösterir.
export function installButton(btn, hintText) {
  if (!ON || !btn) return;
  const standalone = matchMedia('(display-mode: standalone), (display-mode: fullscreen)').matches || navigator.standalone;
  if (standalone) return; // zaten uygulama olarak açılmış
  let deferred = null;
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferred = e;
    btn.hidden = false;
  });
  const ios = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  if (ios) btn.hidden = false;
  btn.addEventListener('click', async () => {
    if (deferred) {
      deferred.prompt();
      try { await deferred.userChoice; } catch { /* */ }
      deferred = null;
      btn.hidden = true;
    } else if (ios) {
      alert(hintText);
    }
  });
  window.addEventListener('appinstalled', () => { btn.hidden = true; });
}
