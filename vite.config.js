import { defineConfig } from 'vite';
import { resolve } from 'node:path';
import { renameSync, rmSync, readdirSync, existsSync } from 'node:fs';

// npm run build        → dist/       (kendi sitemiz: ana sayfa + langırt + pinbol)
// npm run build:poki   → dist-poki/  (Poki'ye gönderilecek: yalnız langırt, index.html olarak;
//                        Google Fonts yok, dış bağlantı yok, Poki SDK açık — bkz. src/poki.js)
export default defineConfig(({ mode }) => {
  const poki = mode === 'poki';
  return {
    root: '.',
    base: './',
    css: { postcss: { plugins: [] } }, // üst klasördeki ayarları kullanma
    plugins: poki ? [pokiPlugin()] : [],
    build: {
      outDir: poki ? 'dist-poki' : 'dist',
      emptyOutDir: true,
      chunkSizeWarningLimit: 1500,
      rollupOptions: {
        input: poki
          ? { futbol: resolve(__dirname, 'futbol.html') }
          : {
            index: resolve(__dirname, 'index.html'),
            futbol: resolve(__dirname, 'futbol.html'),
            pinball: resolve(__dirname, 'pinball.html'),
          },
      },
    },
  };
});

function pokiPlugin() {
  return {
    name: 'nidu-poki',
    // Poki dış istekleri engeller: Google Fonts satırlarını çıkar (yazı tipi yedeği: Trebuchet MS / sistem)
    transformIndexHtml(html) {
      return html.split('\n').filter((l) => !/fonts\.(googleapis|gstatic)\.com|manifest\.webmanifest|apple-touch-icon|apple-mobile-web-app|mobile-web-app-capable|icons\/icon-/.test(l)).join('\n');
    },
    closeBundle() {
      const out = resolve(__dirname, 'dist-poki');
      // Poki giriş sayfasını index.html bekler
      if (existsSync(resolve(out, 'futbol.html'))) renameSync(resolve(out, 'futbol.html'), resolve(out, 'index.html'));
      // langırtta kullanılmayanlar: Türkçe ses kayıtları ve web sitesinin kullanım koşulları sayfası
      const voices = resolve(out, 'voices');
      if (existsSync(voices)) {
        for (const ch of readdirSync(voices)) {
          for (const f of readdirSync(resolve(voices, ch))) if (f.startsWith('tr-')) rmSync(resolve(voices, ch, f));
        }
      }
      rmSync(resolve(out, 'karakter-kullanim-kosullari.html'), { force: true });
      // PWA dosyaları Poki'de kullanılmaz
      for (const f of ['sw.js', 'manifest.webmanifest']) rmSync(resolve(out, f), { force: true });
      rmSync(resolve(out, 'icons'), { recursive: true, force: true });
    },
  };
}
