// Oyun sonu kutlaması: ekranın ortasında kocaman skor + konfeti, 3–4 saniye.
// Sonuç penceresi arkada hazır bekler; kutlama kendiliğinden kaybolur (dokununca/tıklayınca hemen geçer).
const CSS = `
#celebrate { position: fixed; inset: 0; z-index: 30; display: flex; flex-direction: column; align-items: center; justify-content: center;
  gap: 1.5vh; padding: 16px; text-align: center; color: #fff; background: radial-gradient(ellipse at center, rgba(20,8,48,.95), rgba(8,4,24,.985));
  overflow: hidden; cursor: pointer; opacity: 0; transition: opacity .35s; font-family: inherit; }
#celebrate.on { opacity: 1; }
#celebrate .c-title { font-size: clamp(30px, 7vw, 72px); font-weight: 800; line-height: 1.1; text-shadow: 0 0 22px var(--c1, #ff5fa2), 0 4px 0 #2a0b3d;
  animation: c-pop .6s cubic-bezier(.2,1.6,.4,1) both; }
#celebrate .c-score { font-size: clamp(84px, 22vw, 230px); font-weight: 800; line-height: 1; letter-spacing: .04em;
  text-shadow: 0 6px 0 #2a0b3d, 0 0 40px rgba(255,255,255,.35); animation: c-pop .7s .15s cubic-bezier(.2,1.6,.4,1) both; }
#celebrate .c-sub { font-size: clamp(20px, 4vw, 36px); font-weight: 700; opacity: .95; animation: c-pop .6s .3s both; }
#celebrate .c-list { list-style: none; margin: 0; padding: 0; display: grid; gap: .6vh; font-size: clamp(24px, 5vw, 46px); font-weight: 800; animation: c-pop .6s .2s both; }
#celebrate .c-list b { margin-left: .6em; }
#celebrate i { position: absolute; top: -4vh; width: 12px; height: 18px; border-radius: 3px; animation: c-fall linear forwards; }
@keyframes c-pop { from { transform: scale(.3); opacity: 0; } to { transform: scale(1); opacity: 1; } }
@keyframes c-fall { to { transform: translate3d(var(--dx), 110vh, 0) rotate(var(--rot)); } }
@media (prefers-reduced-motion: reduce) { #celebrate i { display: none; } #celebrate * { animation: none !important; } }
`;

let el = null, timer = 0;

export function hideCelebrate() {
  clearTimeout(timer);
  if (!el) return;
  const old = el; el = null;
  old.classList.remove('on');
  setTimeout(() => old.remove(), 380);
}

// html: ortadaki içerik (güvenli, kod içinde üretilmiş metin). colors: konfeti renkleri.
export function celebrate({ html, colors = ['#ff5fa2', '#3fa9ff', '#ffd166', '#7cf29a', '#ffffff'], c1, duration = 3800 }) {
  if (!document.getElementById('celebrate-css')) {
    const st = document.createElement('style'); st.id = 'celebrate-css'; st.textContent = CSS; document.head.append(st);
  }
  hideCelebrate();
  el = document.createElement('div');
  el.id = 'celebrate';
  el.setAttribute('role', 'status');
  if (c1) el.style.setProperty('--c1', c1);
  el.innerHTML = html;
  for (let k = 0; k < 90; k++) {
    const p = document.createElement('i');
    p.style.left = `${Math.random() * 100}%`;
    p.style.background = colors[k % colors.length];
    p.style.setProperty('--dx', `${(Math.random() - 0.5) * 30}vw`);
    p.style.setProperty('--rot', `${(Math.random() - 0.5) * 1440}deg`);
    p.style.animationDuration = `${2.2 + Math.random() * 2}s`;
    p.style.animationDelay = `${Math.random() * 1.4}s`;
    if (k % 3 === 0) { p.style.width = '10px'; p.style.height = '10px'; p.style.borderRadius = '50%'; }
    el.append(p);
  }
  el.addEventListener('pointerdown', hideCelebrate);
  document.body.append(el);
  requestAnimationFrame(() => el && el.classList.add('on'));
  timer = setTimeout(hideCelebrate, duration);
}
