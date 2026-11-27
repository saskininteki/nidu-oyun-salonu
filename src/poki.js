// Poki SDK köprüsü. Yalnız Poki derlemesinde (npm run build:poki → mode "poki") çalışır;
// kendi sitemizde (nidu.nilduru.com.tr) bütün çağrılar boş geçer.
// Kurallar (developers.poki.com/guide/requirements-quality): gameplayStart oyun başlayınca,
// gameplayStop her durmada (mola, menü, maç sonu), reklam yalnız commercialBreak ile ve
// reklam sırasında oyun sesi kapalı.

export const isPoki = import.meta.env.MODE === 'poki';

let sdk = null;
let playing = false;
let ready = Promise.resolve();

export function pokiInit() {
  if (!isPoki) return ready;
  ready = new Promise((resolve) => {
    const s = document.createElement('script');
    s.src = 'https://game-cdn.poki.com/scripts/v2/poki-sdk.js';
    s.onload = () => {
      const P = window.PokiSDK;
      if (!P) { resolve(); return; }
      P.init().then(() => { sdk = P; resolve(); }).catch(() => { sdk = P; resolve(); });
      // Poki'nin kendi test ortamı dışında (yerelde) reklam yerine bilgi gösterir
      if (/^(localhost|127\.0\.0\.1)$/.test(location.hostname)) P.setDebug?.(true);
    };
    s.onerror = () => resolve(); // reklam engelleyici: oyun yine de çalışsın
    document.head.append(s);
  });
  return ready;
}

let loadingDone = false;
export function pokiLoadingFinished() {
  if (!isPoki || loadingDone) return;
  loadingDone = true;
  ready.then(() => sdk?.gameLoadingFinished?.());
}

export function pokiGameplayStart() {
  if (!sdk || playing) return;
  playing = true;
  sdk.gameplayStart();
}

export function pokiGameplayStop() {
  if (!sdk || !playing) return;
  playing = false;
  sdk.gameplayStop();
}

// Maç/oyun arası reklam. mute(true) reklam başlarken, mute(false) bitince çağrılır.
export async function pokiCommercialBreak(mute) {
  if (!isPoki) return;
  await ready;
  if (!sdk) return;
  pokiGameplayStop();
  try {
    await sdk.commercialBreak(() => mute?.(true));
  } catch { /* reklam yoksa ya da engellendiyse devam */ }
  mute?.(false);
}
