import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { buildLayout, Physics } from './physics.js';
import { Table3D } from './table3d.js';
import { CHARACTERS, CharacterRig, loadCharacter } from './characters.js';
import { attachMixamo } from './mixamo.js';
import { Sfx, Music } from './audio.js';
import { pickReactionLine } from './reactions.js';
import './style.css';
import { celebrate, hideCelebrate } from './celebrate.js';
import { registerPwa } from './pwa.js';
registerPwa(); // uygulama gibi kurulum + hızlı/çevrimdışı açılış (yalnız yayında)

const $ = (s) => document.querySelector(s);
const fmt = (n) => n.toLocaleString('tr-TR');

// ---------- Sahne ----------
const canvas = $('#c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.75));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x0d0820);
scene.fog = new THREE.Fog(0x0d0820, 90, 170);
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;

const camera = new THREE.PerspectiveCamera(42, 1, 0.5, 400);

scene.add(new THREE.HemisphereLight(0xc8d8ff, 0x302040, 0.9));
const sun = new THREE.DirectionalLight(0xffffff, 1.6);
sun.position.set(-8, 40, 18);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -16, right: 16, top: 30, bottom: -30, near: 1, far: 100 });
scene.add(sun);
const charLight = new THREE.SpotLight(0xffe7f5, 5, 120, 0.5, 0.7, 0.6);
scene.add(charLight, charLight.target);

const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.32, 0.35, 0.93);
composer.addPass(bloom);
composer.addPass(new OutputPass());

// ---------- Masa ve fizik ----------
const layout = buildLayout();
const table = new Table3D(scene, layout);
const sfx = new Sfx();
const phys = new Physics(layout, onPhysEvent);

// Arka pano ve karakter sahnesi
const stageAnchor = new THREE.Group();
stageAnchor.position.set(0, 0.2, -24.5);
table.group.add(stageAnchor);
{
  const c = document.createElement('canvas');
  c.width = 1024; c.height = 640;
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(512, 360, 40, 512, 360, 620);
  grd.addColorStop(0, '#6a3cc9'); grd.addColorStop(0.6, '#2a1666'); grd.addColorStop(1, '#120a30');
  g.fillStyle = grd; g.fillRect(0, 0, 1024, 640);
  for (let i = 0; i < 24; i++) {
    g.strokeStyle = `hsla(${(i * 15) % 360},90%,70%,0.18)`;
    g.lineWidth = 10;
    g.beginPath(); g.moveTo(512, 700); g.lineTo(512 + Math.cos((i / 24) * Math.PI) * -900, 700 - Math.sin((i / 24) * Math.PI) * 900); g.stroke();
  }
  g.textAlign = 'center';
  g.font = 'bold 86px "Baloo 2", "Trebuchet MS", sans-serif';
  g.shadowColor = '#ff6ad5'; g.shadowBlur = 24; g.fillStyle = '#fff1fb';
  g.fillText('NiDu', 512, 110);
  g.font = 'bold 58px "Baloo 2", "Trebuchet MS", sans-serif';
  g.shadowColor = '#5ee7ff'; g.fillStyle = '#dffbff';
  g.fillText('PİNBOL', 512, 180);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const panel = new THREE.Mesh(new THREE.PlaneGeometry(26, 16.25), new THREE.MeshBasicMaterial({ map: tex }));
  const backbox = new THREE.Group();
  backbox.position.set(0, 0, -29);
  backbox.rotation.x = -0.28; // panoyu kameraya biraz yatır
  panel.position.set(0, 8.4, 0.31);
  const frame = new THREE.Mesh(new THREE.BoxGeometry(27.4, 17.6, 0.6), new THREE.MeshStandardMaterial({ color: 0x3a2350, roughness: 0.6, metalness: 0.2 }));
  frame.position.set(0, 8.4, 0);
  backbox.add(frame, panel);
  table.group.add(backbox);
}

// Karakterin durduğu yuvarlak sahne (dünya koordinatında)
const stage = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.46, 0.06, 48),
  new THREE.MeshStandardMaterial({ color: 0x2a1a55, emissive: 0xb07cff, emissiveIntensity: 0.18, roughness: 0.4, metalness: 0.3 }));
stage.receiveShadow = true;
const stageRing = new THREE.Mesh(new THREE.TorusGeometry(0.44, 0.012, 8, 64), new THREE.MeshBasicMaterial({ color: 0xff8ae2 }));
stageRing.rotation.x = Math.PI / 2;
stageRing.position.y = 0.03;

const charHolder = new THREE.Group();
charHolder.add(stage, stageRing);
scene.add(charHolder);
let charScale = 10;
const rigs = new Map();
let activeRig = null;
const lookObj = new THREE.Object3D();
scene.add(lookObj);

// Her ekranda karakter masanın karşı ucunda, oyuncuya dönük kalır.
function placeHolder() {
  table.group.updateMatrixWorld(true);
  charScale = 10;
  const p = stageAnchor.getWorldPosition(new THREE.Vector3());
  charHolder.rotation.y = 0;
  charHolder.position.copy(p);
  charHolder.scale.setScalar(charScale);
  charLight.position.set(p.x - 6, p.y + 22, p.z + 20);
  charLight.target.position.set(p.x, p.y + charScale * 0.9, p.z);
}

async function showCharacter(idx) {
  let rig = rigs.get(idx);
  if (!rig) {
    const vrm = await loadCharacter(idx);
    rig = rigs.get(idx);
    if (!rig) {
      rig = new CharacterRig(vrm, CHARACTERS[idx]);
      rig.setBrightness(0.7); // ışıklar karakteri soldurmasın
      vrm.lookAt && (vrm.lookAt.target = lookObj);
      rigs.set(idx, rig);
      // langırttaki gibi hazır animasyonlar: bekleme, sevinç, dans, üzüntü, el sallama
      attachMixamo(rig);
    }
  }
  if (activeRig === rig) { rig.setMood('wave', 1.5); return rig; }
  if (activeRig) charHolder.remove(activeRig.root);
  activeRig = rig;
  charHolder.add(rig.root);
  rig.enter();
  return rig;
}
const react = (mood, d) => activeRig && activeRig.setMood(mood, d);
let pinVoiceNext = 0;
function sayPin(event, force = false, delay = 0.08) {
  const now = performance.now() / 1000;
  if (!force && now < pinVoiceNext) return;
  const character = CHARACTERS[game.players[game.cur]?.char ?? picks[0]];
  const line = pickReactionLine(character.id, event);
  if (!line) return;
  // her çarpışmada değil ama sık sık konuşsun: iki replik arası en az 6 sn
  pinVoiceNext = now + delay + 6;
  sfx.voice(`voices/${character.id}/en-${line}.wav`, delay, .8);
}


// ---------- Kamera sığdırma ----------
function fitCamera() {
  const w = window.innerWidth, h = window.innerHeight;
  renderer.setSize(w, h, false);
  composer.setSize(w, h);
  camera.aspect = w / h;
  const portrait = w < h;
  placeHolder();
  const dir = new THREE.Vector3(0, portrait ? 0.86 : 0.66, portrait ? 0.5 : 0.75).normalize();
  const target = new THREE.Vector3(0, 3.5, -4);
  const cp = charHolder.position, s = charScale;
  const pts = [...table.corners(),
    new THREE.Vector3(cp.x, cp.y + 1.7 * s, cp.z),
    new THREE.Vector3(cp.x + 0.5 * s, cp.y, cp.z),
    new THREE.Vector3(cp.x - 0.5 * s, cp.y + 1.2 * s, cp.z)];
  const hudTop = portrait ? 0.80 : 0.88; // üstte skor çubuğu için yer
  let lo = 20, hi = 300;
  for (let i = 0; i < 30; i++) {
    const d = (lo + hi) / 2;
    camera.position.copy(target).addScaledVector(dir, d);
    camera.lookAt(target);
    camera.updateMatrixWorld(true);
    camera.updateProjectionMatrix();
    const fits = pts.every((p) => { const v = p.clone().project(camera); return Math.abs(v.x) < 0.96 && v.y < hudTop && v.y > -0.97; });
    if (fits) hi = d; else lo = d;
  }
  camera.position.copy(target).addScaledVector(dir, hi);
  camera.lookAt(target);
  camera.updateProjectionMatrix();
}
window.addEventListener('resize', fitCamera);
fitCamera();

// ---------- Oyun durumu ----------
const game = {
  state: 'menu', // menu | play | between | over
  players: [],
  cur: 0,
  ballNo: 1,
  balls: 3,
  saveTime: 6,
  saveTimer: 0,
  multiplier: 1,
  paused: false,
  nextMilestone: 10000,
  bumperCombo: 0,
  comboTimer: 0,
  betweenTimer: 0,
};
let menuCount = 1;
// Top sayısı seçimi: 1, 3 ya da 5 (eskiden Kolay = 5 / Normal = 3 idi). Tercih saklanır.
let menuBalls = 3;
try { const v = +localStorage.getItem('nidu-pin-balls'); if ([1, 3, 5].includes(v)) menuBalls = v; } catch { /* yok say */ }
// Topun hemen kaçmasına karşı koruma süresi (sn): tek topta daha uzun
const SAVE_TIME = { 1: 12, 3: 8, 5: 8 };
const picks = [0, 1, 2, 0];
let highScore = 0;
try { highScore = +localStorage.getItem('langirt-high') || 0; } catch { /* yok say */ }

function addScore(pts) {
  const p = game.players[game.cur];
  if (!p || game.state !== 'play') return;
  p.score += pts * game.multiplier;
  if (p.score >= game.nextMilestone) {
    game.nextMilestone += 10000;
    flash('Harika! 🌟');
    sayPin('goal');
    react('cheer', 2);
    sfx.bonus();
  }
  renderScores();
}

function resetBallLights() {
  layout.lanes.forEach((l) => (l.lit = false));
  layout.targets.forEach((t) => (t.lit = false));
  game.multiplier = 1;
}

function onPhysEvent(type, data) {
  switch (type) {
    case 'bumper':
      sfx.bumper();
      addScore(100);
      game.bumperCombo++;
      game.comboTimer = 1.2;
      if (game.bumperCombo === 4) { react('surprised', 1.4); flash('Pat pat pat! 💥'); sayPin('goal'); }
      break;
    case 'sling': sfx.sling(); addScore(10); break;
    case 'wall': sfx.wall(data.speed); break;
    case 'target':
      sfx.target();
      if (!data.lit) { data.lit = true; addScore(500); } else addScore(100);
      if (layout.targets.every((t) => t.lit)) {
        layout.targets.forEach((t) => (t.lit = false));
        addScore(3000);
        game.multiplier = Math.min(5, game.multiplier + 1);
        flash(`Hedefler tamam! ×${game.multiplier}`);
        react('cheer', 2.2);
        sayPin('goal');
        sfx.bonus();
      }
      break;
    case 'lane':
      sfx.lane();
      if (!data.lit) { data.lit = true; addScore(250); } else addScore(50);
      if (layout.lanes.every((l) => l.lit)) {
        layout.lanes.forEach((l) => (l.lit = false));
        addScore(2000);
        game.multiplier = Math.min(5, game.multiplier + 1);
        flash(`Yıldız şeritleri! ×${game.multiplier}`);
        react('cheer', 2.2);
        sayPin('goal');
        sfx.bonus();
      }
      break;
    case 'saucer': sayPin('goal'); sfx.saucer(); addScore(1500); flash('Kepçe! +1500'); react('dance', 2.5); break;
    case 'saucerOut': sfx.plunge(0.5); break;
    case 'plunge': sfx.plunge(data.power); break;
    case 'launched': game.saveTimer = game.saveTime; break;
    case 'drain': onDrain(); break;
    default: break;
  }
}

function onDrain() {
  if (game.state !== 'play') return;
  if (game.saveTimer > 0) {
    sfx.save();
    flash('Top geri geldi! 🛟');
    react('surprised', 1.2);
    game.saveTimer = 0;
    phys.serveBall();
    return;
  }
  sfx.drain();
  sayPin('oops');
  react('sad', 2.2);
  game.state = 'between';
  game.betweenTimer = 2.2;
  const p = game.players[game.cur];
  flash(`${p.name}: ${fmt(p.score)}`, 2);
}

function nextTurn() {
  game.cur++;
  if (game.cur >= game.players.length) { game.cur = 0; game.ballNo++; }
  if (game.ballNo > game.balls) return gameOver();
  startBall();
}

function startBall() {
  game.state = 'play';
  game.saveTimer = 0;
  game.nextMilestone = Math.floor(game.players[game.cur].score / 10000) * 10000 + 10000;
  resetBallLights();
  phys.serveBall();
  const p = game.players[game.cur];
  showCharacter(p.char);
  // her topun başında karakter seslensin ("Let's play!"); giriş zıplaması bitince
  sayPin('start', true, 0.6);
  const who = game.players.length > 1 ? `${p.name} · ` : '';
  flash(`${who}${game.ballNo}. top`, 1.8);
  renderScores();
}

function startGame() {
  hideCelebrate();
  music.playList(MUSIC_PLAY);
  for (const r of rigs.values()) r.setBase('idle'); // önceki oyunun dansı bitsin
  game.players = Array.from({ length: menuCount }, (_, i) => ({
    name: ($(`#pname${i}`)?.value || `Oyuncu ${i + 1}`).trim().slice(0, 12) || `Oyuncu ${i + 1}`,
    char: picks[i],
    score: 0,
  }));
  pinVoiceNext = 0;
  game.balls = menuBalls;
  game.saveTime = SAVE_TIME[menuBalls];
  game.cur = 0;
  game.ballNo = 1;
  hide('#menu'); hide('#over');
  $('#hud').classList.remove('hidden');
  sfx.ensure();
  sfx.fanfare();
  startBall();
  updateTouchUI();
}

function gameOver() {
  game.state = 'over';
  phys.balls = [];
  const ranked = [...game.players].sort((a, b) => b.score - a.score);
  const best = ranked[0];
  let newHigh = false;
  if (best.score > highScore) {
    highScore = best.score; newHigh = true;
    try { localStorage.setItem('langirt-high', String(highScore)); } catch { /* yok say */ }
  }
  // kazanan karakter langırttaki gibi önce sevinir, sonra dans etmeye devam eder
  showCharacter(best.char).then((r) => { r.setBase('dance'); r.setMood('cheer', 3); });
  const winLine = pickReactionLine(CHARACTERS[best.char].id, 'win');
  if (winLine) sfx.voice(`voices/${CHARACTERS[best.char].id}/en-${winLine}.wav`, .3, .8);
  sfx.fanfare();
  music.play(MUSIC_WIN, { loop: false, vol: 0.45 });
  const medals = ['🥇', '🥈', '🥉', '🎈'];
  $('#overList').innerHTML = ranked.map((p, i) => `
    <li style="--c:${CHARACTERS[p.char].color}"><span class="medal">${medals[i]}</span>
    <span class="nm">${esc(p.name)} <small>${CHARACTERS[p.char].name}</small></span><b>${fmt(p.score)}</b></li>`).join('');
  $('#overTitle').textContent = game.players.length > 1 ? `${best.name} kazandı!` : 'Oyun bitti!';
  $('#overHigh').textContent = newHigh ? `Yeni rekor: ${fmt(highScore)} 🎉` : `Rekor: ${fmt(highScore)}`;
  show('#over');
  updateTouchUI();
  // 3–4 saniye ekranın ortasında kocaman puan ve konfeti
  const body = game.players.length > 1
    ? `<ol class="c-list">${ranked.map((p, i) => `<li style="color:${CHARACTERS[p.char].color}">${medals[i]} ${esc(p.name)}<b>${fmt(p.score)}</b></li>`).join('')}</ol>`
    : `<div class="c-score">${fmt(best.score)}</div>`;
  celebrate({
    html: `<div class="c-title">${esc($('#overTitle').textContent)}</div>${body}<div class="c-sub">${esc($('#overHigh').textContent)}</div>`,
    colors: [CHARACTERS[best.char].color, '#ffd166', '#5ee7ff', '#ff6ad5', '#ffffff'],
    c1: CHARACTERS[best.char].color,
  });
}

// ---------- Arayüz ----------
function esc(s) { return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
function show(s) { $(s).classList.remove('hidden'); }
function hide(s) { $(s).classList.add('hidden'); }

let flashTimer = 0;
function flash(text, secs = 1.6) {
  const m = $('#msg');
  m.textContent = text;
  m.classList.remove('pop'); void m.offsetWidth; m.classList.add('pop');
  m.style.opacity = 1;
  flashTimer = secs;
}

function renderScores() {
  $('#scores').innerHTML = game.players.map((p, i) => `
    <div class="pl ${i === game.cur ? 'on' : ''}" style="--c:${CHARACTERS[p.char].color}">
      <span class="nm">${esc(p.name)}</span><span class="sc">${fmt(p.score)}</span>
    </div>`).join('');
  $('#ballinfo').innerHTML = `Top <b>${Math.min(game.ballNo, game.balls)}</b>/${game.balls}` +
    (game.multiplier > 1 ? ` · <span class="mult">×${game.multiplier}</span>` : '');
}

function buildMenu() {
  document.querySelectorAll('[data-count]').forEach((b) => b.classList.toggle('on', +b.dataset.count === menuCount));
  document.querySelectorAll('[data-balls]').forEach((b) => b.classList.toggle('on', +b.dataset.balls === menuBalls));
  const box = $('#playerRows');
  const old = Array.from({ length: 4 }, (_, i) => $(`#pname${i}`)?.value);
  box.innerHTML = '';
  for (let i = 0; i < menuCount; i++) {
    const row = document.createElement('div');
    row.className = 'prow';
    row.innerHTML = `<input id="pname${i}" maxlength="12" value="${esc(old[i] || `Oyuncu ${i + 1}`)}" aria-label="${i + 1}. oyuncunun adı">
      <div class="chars">${CHARACTERS.map((c, ci) => `
        <button class="char ${picks[i] === ci ? 'on' : ''}" data-p="${i}" data-c="${ci}" style="--c:${c.color}">
          <span class="dot">${c.name[0]}</span>${c.name}</button>`).join('')}</div>`;
    box.appendChild(row);
  }
  $('#menuHigh').textContent = highScore ? `Rekor: ${fmt(highScore)}` : '';
}

document.addEventListener('click', (e) => {
  const t = e.target.closest('button');
  if (!t) return;
  sfx.ensure();
  if (t.dataset.count) { menuCount = +t.dataset.count; sfx.click(); buildMenu(); }
  else if (t.dataset.balls) {
    menuBalls = +t.dataset.balls; sfx.click(); buildMenu();
    try { localStorage.setItem('nidu-pin-balls', String(menuBalls)); } catch { /* yok say */ }
  }
  else if (t.dataset.c !== undefined) {
    picks[+t.dataset.p] = +t.dataset.c;
    sfx.click();
    buildMenu();
    showCharacter(+t.dataset.c);
  }
});
$('#startBtn').addEventListener('click', startGame);
$('#againBtn').addEventListener('click', startGame);
$('#menuBtn').addEventListener('click', () => { hideCelebrate(); music.stop(); for (const r of rigs.values()) r.setBase('idle'); hide('#over'); $('#hud').classList.add('hidden'); game.state = 'menu'; buildMenu(); show('#menu'); showCharacter(picks[0]); updateTouchUI(); });
$('#mute').addEventListener('click', () => { const m = sfx.toggleMute(); music.setMuted(m); $('#mute').textContent = m ? '🔇' : '🔊'; });

// Müzik: oyun sırasında neşeli parça, kazanınca kısa zafer müziği (🎵 düğmesiyle açılıp kapanır)
const music = new Music();
music.setMuted(sfx.muted);
// oyun müzikleri karışık sırayla çalar; yeni parça eklemek için listeye adını yaz (public/music/)
const MUSIC_PLAY = ['music/play.mp3', 'music/play2.mp3', 'music/play3.mp3', 'music/play4.mp3'], MUSIC_WIN = 'music/win.mp3';
function renderMusicBtn() { $('#musicBtn').classList.toggle('off', !music.on); $('#musicBtn').setAttribute('aria-pressed', String(music.on)); }
$('#musicBtn').addEventListener('click', (e) => { e.currentTarget.blur(); sfx.ensure(); music.toggle(); renderMusicBtn(); });
window.addEventListener('pointerdown', () => music.resume());
window.addEventListener('keydown', () => music.resume());
renderMusicBtn();

$('#mute').textContent = sfx.muted ? '🔇' : '🔊';
$('#pauseBtn').addEventListener('click', () => setPaused(!game.paused));
$('#resumeBtn').addEventListener('click', () => setPaused(false));
$('#quitBtn').addEventListener('click', () => { setPaused(false); phys.balls = []; game.state = 'menu'; $('#hud').classList.add('hidden'); buildMenu(); show('#menu'); updateTouchUI(); });

function setPaused(v) {
  if (game.state !== 'play' && game.state !== 'between') v = false;
  game.paused = v;
  $('#pause').classList.toggle('hidden', !v);
}
document.addEventListener('visibilitychange', () => { if (document.hidden) setPaused(true); });

// ---------- Kontroller ----------
const KEYS = {
  left: ['KeyZ', 'ShiftLeft', 'ArrowLeft', 'KeyA'],
  right: ['Slash', 'KeyM', 'ShiftRight', 'ArrowRight', 'KeyL'],
  plunge: ['Space', 'ArrowDown', 'Enter', 'NumpadEnter'],
  nudge: ['ArrowUp', 'KeyN'],
};
const held = { left: false, right: false, plunge: false };
const src = { key: { left: false, right: false, plunge: false }, touch: { left: false, right: false, plunge: false }, pad: { left: false, right: false, plunge: false } };

function applyInput() {
  for (const k of ['left', 'right', 'plunge']) {
    const v = src.key[k] || src.touch[k] || src.pad[k];
    if (v !== held[k]) { held[k] = v; onHeld(k, v); }
  }
}

function onHeld(k, v) {
  const playing = game.state === 'play' && !game.paused;
  if (k === 'left' || k === 'right') {
    const f = layout.flippers[k === 'left' ? 0 : 1];
    f.pressed = v && (game.state === 'play' || game.state === 'between') && !game.paused;
    if (f.pressed) {
      sfx.flipper();
      // paletle yanan şeritleri kaydır
      const lit = layout.lanes.map((l) => l.lit);
      if (k === 'left') lit.push(lit.shift()); else lit.unshift(lit.pop());
      layout.lanes.forEach((l, i) => (l.lit = lit[i]));
    }
  }
  if (k === 'plunge') {
    if (playing && phys.ballInLane()) phys.setCharging(v);
    else if (!v) phys.setCharging(false);
  }
}

window.addEventListener('keydown', (e) => {
  if (e.target.tagName === 'INPUT') { if (e.code === 'Enter' && game.state === 'menu') startGame(); return; }
  if (e.code === 'Escape' || e.code === 'KeyP') { setPaused(!game.paused); return; }
  if (game.state === 'menu' && e.code === 'Enter') { startGame(); return; }
  if (game.state === 'over' && e.code === 'Enter') { startGame(); return; }
  for (const k of ['left', 'right', 'plunge']) if (KEYS[k].includes(e.code)) { src.key[k] = true; e.preventDefault(); }
  if (KEYS.nudge.includes(e.code) && !e.repeat && game.state === 'play') { phys.nudge(); e.preventDefault(); }
  applyInput();
});
window.addEventListener('keyup', (e) => {
  for (const k of ['left', 'right', 'plunge']) if (KEYS[k].includes(e.code)) src.key[k] = false;
  applyInput();
});
window.addEventListener('blur', () => { for (const s of Object.values(src)) for (const k in s) s[k] = false; applyInput(); });

// Dokunmatik: ekranın sol yarısı sol palet, sağ yarısı sağ palet
const touchLayer = $('#touch');
const pointers = new Map();
function touchRecalc() {
  src.touch.left = [...pointers.values()].includes('left');
  src.touch.right = [...pointers.values()].includes('right');
  src.touch.plunge = [...pointers.values()].includes('plunge');
  // basılan palet düğmesi parlasın (dokunuşun algılandığı görülsün)
  document.querySelector('.tzone.l')?.classList.toggle('held', src.touch.left);
  document.querySelector('.tzone.r')?.classList.toggle('held', src.touch.right);
  applyInput();
}
touchLayer.addEventListener('pointerdown', (e) => {
  sfx.ensure();
  const side = e.target.id === 'plungeBtn' ? 'plunge' : e.clientX < window.innerWidth / 2 ? 'left' : 'right';
  pointers.set(e.pointerId, side);
  try { touchLayer.setPointerCapture?.(e.pointerId); } catch { /* bazı tarayıcılarda yakalama olmayabilir */ }
  touchRecalc();
  e.preventDefault();
});
for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) {
  touchLayer.addEventListener(ev, (e) => { pointers.delete(e.pointerId); touchRecalc(); });
}
let isTouch = matchMedia('(pointer: coarse)').matches;
window.addEventListener('touchstart', () => { if (!isTouch) { isTouch = true; updateTouchUI(); } }, { passive: true });
function updateTouchUI() {
  touchLayer.classList.toggle('hidden', !(isTouch && (game.state === 'play' || game.state === 'between')));
  document.body.classList.toggle('touch', isTouch);
}

function pollGamepad() {
  const pads = navigator.getGamepads ? navigator.getGamepads() : [];
  let l = false, r = false, p = false;
  for (const g of pads) {
    if (!g) continue;
    const b = (i) => g.buttons[i]?.pressed;
    l = l || b(4) || b(6) || b(14);
    r = r || b(5) || b(7) || b(15);
    p = p || b(0) || b(13);
    if (b(9) && game.state === 'menu') startGame();
  }
  if (l !== src.pad.left || r !== src.pad.right || p !== src.pad.plunge) {
    Object.assign(src.pad, { left: l, right: r, plunge: p });
    applyInput();
  }
}

// ---------- Yükleme ----------
const prog = CHARACTERS.map(() => 0);
const loadBar = $('#loadBar');
CHARACTERS.forEach((_, i) => {
  loadCharacter(i, (f) => {
    prog[i] = f;
    loadBar.style.width = `${(prog.reduce((a, b) => a + b, 0) / prog.length) * 100}%`;
  }).then(() => {
    prog[i] = 1;
    const done = prog.every((v) => v === 1);
    loadBar.style.width = `${(prog.reduce((a, b) => a + b, 0) / prog.length) * 100}%`;
    if (done) $('#loadWrap').classList.add('done');
    if (i === picks[0] && game.state === 'menu') showCharacter(i);
  }).catch((err) => {
    console.error(err);
    $('#loadText').textContent = `${CHARACTERS[i].name} yüklenemedi`;
  });
});
buildMenu();

// ---------- Döngü ----------
const clock = new THREE.Clock();
const ballWorld = new THREE.Vector3();
function frame() {
  requestAnimationFrame(frame);
  update(Math.min(clock.getDelta(), 1 / 30));
  composer.render();
}
function update(dt) {
  pollGamepad();

  if (!game.paused) {
    if (game.state === 'play' || game.state === 'between') phys.step(dt);
    if (game.saveTimer > 0 && game.state === 'play') game.saveTimer -= dt;
    if (game.comboTimer > 0) { game.comboTimer -= dt; if (game.comboTimer <= 0) game.bumperCombo = 0; }
    if (game.state === 'between') {
      game.betweenTimer -= dt;
      if (game.betweenTimer <= 0) nextTurn();
    }
  }
  table.update(phys, game.paused ? 0 : dt);

  // fırlatma ipucu ve top kurtarma göstergesi
  const inLane = game.state === 'play' && phys.ballInLane();
  $('#hint').classList.toggle('show', inLane);
  $('#saveBadge').classList.toggle('show', game.state === 'play' && game.saveTimer > 0);
  $('#plungeBtn').classList.toggle('show', inLane);
  $('#power').style.transform = `scaleX(${layout.plunger.charging ? layout.plunger.charge : 0})`;

  if (flashTimer > 0) { flashTimer -= dt; if (flashTimer <= 0) $('#msg').style.opacity = 0; }

  // Karakter topa baksın
  if (table.ballMesh.visible) table.ballMesh.getWorldPosition(ballWorld);
  else ballWorld.set(0, 6, 20);
  lookObj.position.copy(ballWorld);
  if (activeRig) { activeRig.setWorldScale(charScale); activeRig.update(dt, ballWorld); }
}
frame();

// Geliştirme sırasında test için (yayın sürümüne girmez)
if (import.meta.env.DEV) window.__langirt = { phys, game, layout, table, charHolder, camera, fitCamera, sayPin, startGame, onDrain, addScore, setPaused, tick: (n = 1, dt = 1 / 60) => { for (let i = 0; i < n; i++) update(dt); } };
if (import.meta.env.DEV && new URLSearchParams(location.search).has('touchPreview')) {
  isTouch = true;
  updateTouchUI();
}
