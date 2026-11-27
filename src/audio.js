// Dosya gerektirmeyen, tarayıcıda üretilen basit oyun sesleri
export class Sfx {
  constructor() {
    this.ctx = null;
    try { this.muted = localStorage.getItem('langirt-muted') === '1'; } catch { this.muted = false; }
  }

  ensure() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return false;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 0.3;
      this.master.connect(this.ctx.destination);
      this.voiceMaster = this.ctx.createGain();
      this.voiceMaster.gain.value = this.muted ? 0 : 1;
      this.voiceMaster.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') this.ctx.resume();
    return true;
  }

  // Reklam arası: ayar değişmeden geçici sessizlik
  setAdMute(on) {
    this.adMuted = on;
    if (!this.ctx) return;
    this.master.gain.value = on || this.muted ? 0 : 0.3;
    this.voiceMaster.gain.value = on || this.muted ? 0 : 1;
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.ctx) {
      // Ana çıkışlarda zamanlanmış otomasyon yok; askıdaki bağlamda da
      // tercih hemen geçerli olsun ve daha önce başlamış sesleri sustursun.
      this.master.gain.value = this.muted ? 0 : 0.3;
      this.voiceMaster.gain.value = this.muted ? 0 : 1;
    }
    try { localStorage.setItem('langirt-muted', this.muted ? '1' : '0'); } catch { /* yok say */ }
    return this.muted;
  }

  tone(freq, dur, type = 'square', vol = 0.3, slideTo = null, delay = 0) {
    if (this.muted || !this.ensure()) return;
    const c = this.ctx, t = c.currentTime + delay;
    const o = c.createOscillator(), g = c.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(this.master);
    o.start(t);
    o.stop(t + dur + 0.02);
  }

  noise(dur, vol = 0.2, freq = 1800) {
    if (this.muted || !this.ensure()) return;
    const c = this.ctx, t = c.currentTime;
    const buf = c.createBuffer(1, Math.ceil(c.sampleRate * dur), c.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length);
    const src = c.createBufferSource();
    src.buffer = buf;
    const f = c.createBiquadFilter();
    f.type = 'bandpass'; f.frequency.value = freq;
    const g = c.createGain(); g.gain.value = vol;
    src.connect(f).connect(g).connect(this.master);
    src.start(t);
  }

  flipper() { this.noise(0.06, 0.25, 900); }
  bumper() { this.tone(620, 0.14, 'square', 0.18, 320); this.tone(930, 0.08, 'triangle', 0.15); }
  sling() { this.tone(300, 0.08, 'sawtooth', 0.14, 520); }
  wall(speed) { this.noise(0.04, Math.min(0.15, speed / 200), 2500); }
  target() { this.tone(880, 0.1, 'triangle', 0.2); this.tone(1320, 0.12, 'triangle', 0.15, null, 0.06); }
  lane() { this.tone(1046, 0.09, 'sine', 0.22); this.tone(1568, 0.1, 'sine', 0.18, null, 0.07); }
  plunge(p) { this.noise(0.15, 0.3, 500); this.tone(180 + p * 200, 0.25, 'sawtooth', 0.12, 700); }
  saucer() { this.tone(200, 0.35, 'sine', 0.3, 80); }
  drain() { this.tone(440, 0.6, 'triangle', 0.22, 110); }
  save() { [523, 659, 784].forEach((f, i) => this.tone(f, 0.15, 'square', 0.12, null, i * 0.08)); }
  bonus() { [523, 659, 784, 1046].forEach((f, i) => this.tone(f, 0.2, 'square', 0.13, null, i * 0.1)); }
  fanfare() { [392, 523, 659, 784, 659, 784, 1046].forEach((f, i) => this.tone(f, 0.22, 'square', 0.12, null, i * 0.13)); }
  click() { this.tone(700, 0.05, 'square', 0.1); }

  // ---- Kazanma / kaybetme sesleri (konuşma yok; hepsi tarayıcıda üretilir) ----

  // Alkış: çok sayıda kısa "şak" sesinden oluşan tampon
  applause(dur = 2.5, vol = 0.35) {
    if (this.muted || !this.ensure()) return;
    const c = this.ctx, t = c.currentTime, sr = c.sampleRate;
    const buf = c.createBuffer(1, Math.ceil(sr * dur), sr);
    const d = buf.getChannelData(0);
    const claps = Math.floor(dur * 140);
    for (let k = 0; k < claps; k++) {
      const start = Math.floor(Math.random() * (d.length - sr * 0.03));
      const len = Math.floor(sr * (0.008 + Math.random() * 0.012));
      const amp = 0.25 + Math.random() * 0.5;
      for (let i = 0; i < len; i++) d[start + i] += (Math.random() * 2 - 1) * amp * (1 - i / len);
    }
    // sona doğru azalsın
    for (let i = 0; i < d.length; i++) d[i] *= Math.min(1, (d.length - i) / (sr * 0.8));
    const src = c.createBufferSource(); src.buffer = buf;
    const f = c.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 1700; f.Q.value = 0.6;
    const g = c.createGain(); g.gain.value = vol;
    src.connect(f).connect(g).connect(this.master);
    src.start(t);
  }

  // Seyirci coşkusu: yükselip alçalan kalabalık uğultusu
  crowd(dur = 2.2, vol = 0.3) {
    if (this.muted || !this.ensure()) return;
    const c = this.ctx, t = c.currentTime, sr = c.sampleRate;
    const buf = c.createBuffer(1, Math.ceil(sr * dur), sr);
    const d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const src = c.createBufferSource(); src.buffer = buf;
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.35);
    g.gain.setValueAtTime(vol, t + dur * 0.55);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    let node = src;
    // iki "ses rengi" (ünlüye benzer bant) üst üste: "eeee" coşkusu
    const mix = c.createGain(); mix.gain.value = 1;
    for (const [fr, q] of [[700, 1.2], [1250, 1.5], [2600, 2]]) {
      const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = q;
      bp.frequency.setValueAtTime(fr * 0.85, t);
      bp.frequency.linearRampToValueAtTime(fr * 1.1, t + 0.5);
      bp.frequency.linearRampToValueAtTime(fr, t + dur);
      node.connect(bp).connect(mix);
    }
    mix.connect(g).connect(this.master);
    src.start(t);
  }

  drum(delay = 0, vol = 0.35) {
    if (this.muted || !this.ensure()) return;
    this.tone(150, 0.18, 'sine', vol, 50, delay);
  }

  // ---- Yumuşak oyun sesleri (sert "bip"ler yerine) ----

  // Kısa, tok bir tık sesi için filtreli gürültü
  _burst(dur, vol, freq, q = 1, type = 'bandpass', delay = 0) {
    if (this.muted || !this.ensure()) return;
    const c = this.ctx, t = c.currentTime + delay;
    const buf = c.createBuffer(1, Math.ceil(c.sampleRate * dur), c.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / d.length, 3);
    const src = c.createBufferSource(); src.buffer = buf;
    const f = c.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
    const g = c.createGain(); g.gain.value = vol;
    src.connect(f).connect(g).connect(this.master);
    src.start(t);
  }

  // Topa vuruş: tok bir "tak"
  kick(power = 1) {
    this.tone(150, 0.09, 'sine', 0.28 * power, 60);
    this._burst(0.03, 0.12 * power, 2600, 0.8);
  }

  // Ahşap kenara çarpma: hafif "tok"
  knock(speed = 8) {
    const v = Math.min(0.16, speed / 160);
    this.tone(330, 0.05, 'triangle', v, 220);
    this._burst(0.025, v * 0.6, 1600, 1.2);
  }

  // Figüre çarpma (blok)
  thud() { this.tone(200, 0.06, 'sine', 0.16, 120); }

  // Direk: kısa zil sesi
  post() {
    this.tone(1320, 0.45, 'sine', 0.1);
    this.tone(1985, 0.3, 'sine', 0.05);
  }

  // Hakem düdüğü (iki kısa üfleme)
  whistle() {
    if (this.muted || !this.ensure()) return;
    const c = this.ctx;
    for (const [at, dur] of [[0, 0.14], [0.2, 0.32]]) {
      const t = c.currentTime + at;
      const o = c.createOscillator(), lfo = c.createOscillator(), lg = c.createGain(), g = c.createGain();
      o.type = 'sine'; o.frequency.value = 2300;
      lfo.frequency.value = 32; lg.gain.value = 90;
      lfo.connect(lg).connect(o.frequency);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.09, t + 0.02);
      g.gain.setValueAtTime(0.09, t + dur - 0.04);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(g).connect(this.master);
      o.start(t); lfo.start(t); o.stop(t + dur + 0.02); lfo.stop(t + dur + 0.02);
    }
  }

  // Menü düğmesi
  softClick() { this.tone(880, 0.05, 'sine', 0.07); }

  // Seyirci "Ooo..." hayal kırıklığı: alçalan kalabalık sesi
  aww(dur = 1.6, vol = 0.22) {
    if (this.muted || !this.ensure()) return;
    const c = this.ctx, t = c.currentTime, sr = c.sampleRate;
    const buf = c.createBuffer(1, Math.ceil(sr * dur), sr);
    const d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const src = c.createBufferSource(); src.buffer = buf;
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.25);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    const mix = c.createGain();
    for (const [a, b, q] of [[900, 420, 3], [1500, 700, 4]]) {
      const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = q;
      bp.frequency.setValueAtTime(a, t);
      bp.frequency.exponentialRampToValueAtTime(b, t + dur);
      src.connect(bp).connect(mix);
    }
    mix.connect(g).connect(this.master);
    src.start(t);
  }

  // Yumuşak çan dizisi (üçgen dalga, kısık)
  chime(notes, gap = 0.12, vol = 0.07, delay = 0) {
    notes.forEach((f, i) => {
      this.tone(f, 0.5, 'triangle', vol, null, delay + i * gap);
      this.tone(f * 2, 0.25, 'sine', vol * 0.35, null, delay + i * gap);
    });
  }

  // Gol attık: coşku + alkış + kısa neşeli çan
  goalFor() {
    this.crowd(2.6, 0.3);
    this.applause(2.4, 0.28);
    this.chime([523, 659, 784, 1046], 0.11, 0.07, 0.05);
  }

  // Gol yedik: seyirci "ooo" + iki yumuşak alçalan nota
  goalAgainst() {
    this.aww(1.6, 0.22);
    this.tone(392, 0.45, 'triangle', 0.07, null, 0.2);
    this.tone(330, 0.7, 'triangle', 0.07, 294, 0.62);
  }

  // Maçı kazandık: kalabalık, alkış, davul ve parlak çan melodisi
  victory() {
    this.crowd(3.4, 0.28);
    setTimeout(() => this.applause(3.2, 0.3), 200);
    for (let i = 0; i < 6; i++) this.drum(0.1 + i * 0.32, 0.22);
    this.chime([523, 659, 784, 1046, 784, 1046, 1318], 0.16, 0.075, 0.1);
  }

  // Maçı kaybettik: "ooo" + yavaş alçalan yumuşak melodi
  defeat() {
    this.aww(2.2, 0.2);
    [[392, 0], [370, 0.5], [349, 1.0], [330, 1.5]].forEach(([f, d]) => this.tone(f, d === 1.5 ? 1.2 : 0.48, 'triangle', 0.075, d === 1.5 ? 294 : null, 0.2 + d));
  }

  // ---- Karakter sesleri (Gemini ile üretilmiş kayıtlar) ----
  async voice(url, delay = 0, vol = 0.95) {
    if (this.muted || !this.ensure()) return false;
    this.voices = this.voices || new Map();
    let p = this.voices.get(url);
    if (!p) {
      p = fetch(url).then((r) => { if (!r.ok) throw new Error(url); return r.arrayBuffer(); })
        .then((b) => this.ctx.decodeAudioData(b)).catch(() => null);
      this.voices.set(url, p);
    }
    const buf = await p;
    if (!buf || this.muted) return false;
    const c = this.ctx;
    const src = c.createBufferSource(); src.buffer = buf;
    const g = c.createGain(); g.gain.value = vol;
    src.connect(g).connect(this.voiceMaster);
    src.start(c.currentTime + delay);
    return buf.duration;
  }

  // Seslerin önceden yüklenmesi (ilk gol sesinin gecikmemesi için)
  preloadVoices(urls) {
    if (!this.ensure()) return;
    this.voices = this.voices || new Map();
    for (const url of urls) {
      if (this.voices.has(url)) continue;
      this.voices.set(url, fetch(url).then((r) => (r.ok ? r.arrayBuffer() : null))
        .then((b) => (b ? this.ctx.decodeAudioData(b) : null)).catch(() => null));
    }
  }
}

// Arka plan müziği (Gemini Lyria ile üretilmiş parçalar, public/music/).
// Oyun sırasında çalma listesi karışık sırayla döner (hep aynı parça sıkmasın).
// Açma/kapama tercihi saklanır (nidu-music); genel ses kapalıyken müzik de çalmaz.
export class Music {
  constructor() {
    try { this.on = localStorage.getItem('nidu-music') !== '0'; } catch { this.on = true; }
    this.el = null;
    this.cur = null; // { url, loop, vol, list }
    this.muted = false;
    this.list = null;
    this.li = 0;
    this.lastUrl = null;
  }

  // Tek parça (ör. zafer müziği)
  play(url, { loop = true, vol = 0.32 } = {}) {
    this.list = null;
    if (this.cur && this.cur.url === url && this.el && !this.el.paused) return;
    this.cur = { url, loop, vol, list: false };
    this._start();
  }

  // Çalma listesi: karışık sıra, bitince sonraki; son çalan parça ilk sıraya gelmez
  playList(urls, { vol = 0.32 } = {}) {
    const a = [...urls];
    for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
    if (a.length > 1 && a[0] === this.lastUrl) a.push(a.shift());
    this.list = a;
    this.li = 0;
    this.listVol = vol;
    this.cur = { url: a[0], loop: a.length === 1, vol, list: true };
    this._start();
  }

  _next() {
    if (!this.list) return;
    this.li = (this.li + 1) % this.list.length;
    this.cur = { url: this.list[this.li], loop: false, vol: this.listVol, list: true };
    this._start();
  }

  _start() {
    this._halt();
    if (!this.on || this.muted || !this.cur) return;
    const a = new Audio(this.cur.url);
    a.loop = this.cur.loop;
    a.volume = this.cur.vol;
    a.addEventListener('ended', () => {
      if (this.el !== a) return;
      if (this.cur?.list) this._next();
      else if (!a.loop) { this.el = null; this.cur = null; }
    });
    a.play().catch(() => { /* tarayıcı ilk dokunuştan önce çalmaya izin vermeyebilir */ });
    this.lastUrl = this.cur.url;
    this.el = a;
  }

  _halt() {
    if (this.el) { this.el.pause(); this.el.removeAttribute('src'); this.el.load(); this.el = null; }
  }

  stop() { this._halt(); this.cur = null; this.list = null; }

  // ilk dokunuşta, tarayıcı engellediyse yeniden dene
  resume() { if (this.cur && this.el && this.el.paused && this.on && !this.muted) this.el.play().catch(() => {}); }

  setMuted(m) { this.muted = m; if (m) this._halt(); else if (this.cur && (this.cur.loop || this.cur.list)) this._start(); }

  toggle() {
    this.on = !this.on;
    try { localStorage.setItem('nidu-music', this.on ? '1' : '0'); } catch { /* yok say */ }
    if (this.on) { if (this.cur && (this.cur.loop || this.cur.list)) this._start(); } else this._halt();
    return this.on;
  }
}
