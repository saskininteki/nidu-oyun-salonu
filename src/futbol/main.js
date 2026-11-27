import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { buildTable, FoosPhysics, SEATS_1V1, SEATS_2V2, HL, HW, BALL_R } from './physics.js';
import { FoosTable3D, TEAM_COLORS, TEAM_CSS, TEAM_NAMES, FLOOR_Y, GRIP_Z, labelSprite } from './table3d.js';
import { SeatAI } from './ai.js';
import { CHARACTERS, CharacterRig, loadCharacter } from '../characters.js';
import { attachMixamo } from '../mixamo.js';
import { buildArcade } from './arcade.js';
import { Sfx, Music } from '../audio.js';
import { t, applyI18n, langButtons, getLang } from '../i18n.js';
import '../style.css';
import './futbol.css';
import { celebrate, hideCelebrate } from '../celebrate.js';
import { registerPwa } from '../pwa.js';
registerPwa(); // uygulama gibi kurulum + hızlı/çevrimdışı açılış (yalnız yayında)
import { pickReactionLine, REACTION_LINES, hasReactionLine } from '../reactions.js';
import { NetRoom, newRoomCode, cleanCode, validCode, inviteLink } from './net.js';
import { isPoki, pokiInit, pokiLoadingFinished, pokiGameplayStart, pokiGameplayStop, pokiCommercialBreak } from '../poki.js';
// Poki derlemesi: SDK'yı başlat; dış bağlantılar ve çevrimiçi oda gizlenir (Poki kuralları)
pokiInit();
if (isPoki) document.body.classList.add('poki');

const $ = (s) => document.querySelector(s);
const show = (s) => $(s).classList.remove('hidden');
const hide = (s) => $(s).classList.add('hidden');
const roleName = (role) => t(`role.${role}`);
const roleHint = (role) => t(`role.${role}.hint`);
const teamFull = (team) => t(`team${team}.full`);
const LIM = HW - BALL_R;

// ---------- Sahne ----------
const canvas = $('#c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.75));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.NeutralToneMapping; // renkleri ACES kadar soldurmaz
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x06040e);
scene.fog = new THREE.Fog(0x06040e, 75, 160); // uzaktaki oda karanlığa karışsın
scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;
const camera = new THREE.PerspectiveCamera(40, 1, 0.5, 500);

scene.add(new THREE.HemisphereLight(0xcfd6ff, 0x2a1a40, 0.4));
const sun = new THREE.DirectionalLight(0xffffff, 0.85);
sun.position.set(-30, 45, 12);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -30, right: 30, top: 30, bottom: -30, near: 1, far: 150 });
scene.add(sun);
const fill = new THREE.DirectionalLight(0xffeef8, 0.35);
fill.position.set(-40, 15, 0);
scene.add(fill);

const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
composer.addPass(new OutputPass());

// Oyun salonu (halı, duvarlar, atari makineleri, neon tabela)
const arcadeRoom = buildArcade(scene, FLOOR_Y);
// masanın üstünde sıcak bir lamba ışığı
const lamp = new THREE.SpotLight(0xfff1d6, 650, 95, 0.6, 0.45, 1.2);
lamp.position.set(0, 42, 0);
lamp.target.position.set(0, 0, 0);
lamp.castShadow = false; // VRoid (MToon) gölgelendiricisi gölgeli spot ışıkla derlenmiyor; gölgeyi ana ışık verir
scene.add(lamp, lamp.target);
// Arkadan vuran ışık: karakterlerin ve masanın kenarları parlasın, arka plandan ayrılsın
const rim = new THREE.DirectionalLight(0xffd9f2, 0.9);
rim.position.set(45, 30, 0);
scene.add(rim);

// ---------- Masa ----------
const table = buildTable();
const phys = new FoosPhysics(table, onEvent);
const view = new FoosTable3D(scene, table);
const sfx = new Sfx();

// ---------- Ayarlar ----------
const cfg = {
  count: 1,
  format: '1v1', // '1v1' | '2v2'
  control: 'normal', // 'normal' (usta): kaydır, vur, fırfır, kaldır | 'kolay': sen kaydırırsın, vuruş kendiliğinden
  goals: 5,
  ai: 'kolay',
  funBalls: false,
  // Vuruş tercihi: true = top figürün önüne gelince kendiliğinden vurur; false = oyuncu vurur (↑/↓, W/S, Boşluk). V ile oyunda değişir.
  autoKick: (() => { try { return localStorage.getItem('nidu-autokick') !== '0'; } catch { return true; } })(),
  seats2: [0, 1, 2, 3].map((i) => ({ char: i, human: i === 1 })),
  seats1: [0, 1].map((i) => ({ char: i, human: i === 0 })),
};
try {
  const saved = JSON.parse(localStorage.getItem('langirt-futbol5') || '{}');
  for (const k of Object.keys(cfg)) if (saved[k] !== undefined) cfg[k] = saved[k];
} catch { /* yok say */ }
// Ayrı vuruş tercihi anahtarı, eski maç ayarlarının içindeki değerden günceldir.
try {
  const autoKick = localStorage.getItem('nidu-autokick');
  if (autoKick !== null) cfg.autoKick = autoKick !== '0';
} catch { /* yok say */ }
// Çevrimiçi maç ayarları (oda koltukları, ev sahibinin kuralları) geçicidir: kalıcı kayda kişinin kendi ayarları yazılır
const saveCfg = () => {
  const data = net.cfgBackup ? { ...net.cfgBackup, autoKick: cfg.autoKick } : cfg;
  try { localStorage.setItem('langirt-futbol5', JSON.stringify(data)); } catch { /* yok say */ }
};

// Çevrimiçi oda durumu (ayrıntı: aşağıdaki "Çevrimiçi oyun" bölümü)
const net = { room: null, role: null, max: 2, slots: new Map(), seatOfSlot: new Map(), remote: new Set(), mySeat: null,
  inMatch: false, starting: false, allowStart: false, snap: null, sendT: 0, lastKey: '', cfgBackup: null, menuOpen: false, hostAway: false };
const seatsDef = () => (cfg.format === '1v1' ? SEATS_1V1 : SEATS_2V2);
const seatsCfg = () => (cfg.format === '1v1' ? cfg.seats1 : cfg.seats2);
// Bu cihazdaki insan oyuncular (çevrimiçi maçta uzaktaki arkadaşların koltukları hariç)
const humanSeats = () => seatsCfg().map((s, i) => (s.human && !net.remote.has(i) ? i : -1)).filter((i) => i >= 0);
const teamSeats = (team) => seatsDef().map((s, i) => i).filter((i) => seatsDef()[i].team === team);

// ---------- Karakterler ----------
const CHAR_SCALE = 11;
const CHAR_DIST = 3.2; // tutacak ile karakter arasındaki mesafe
const rigs = new Map(); // karakter no -> rig
const holders = [0, 1, 2, 3].map(() => {
  const h = new THREE.Group();
  const inner = new THREE.Group();
  inner.scale.setScalar(CHAR_SCALE);
  h.add(inner);
  scene.add(h);
  // pairIdx (1'e 1): 0 = savunma çifti (kaleci + defans), 1 = hücum çifti (orta saha + forvet)
  return { h, inner, label: null, yaw: 0, x: 0, z: 0, pair: null, pairIdx: 1, hands: [new THREE.Vector3(), new THREE.Vector3()], handsInit: false };
});

const seatRig = (i) => { const s = seatsCfg()[i]; return s ? rigs.get(s.char) || null : null; };
const sideOf = (team) => (team === 0 ? 1 : -1); // Pembe: fizikte +y (ekranda sol), Mavi: -y

function rodsOfSeat(i) { return phys.rodsOf(seatsDef()[i]).sort((a, b) => a.x - b.x); }

// Karakterin elindeki iki çubuk. 2'ye 2'de sabit. 1'e 1'de iki çift var:
// Usta kontrolde insan kullandığı gruba yönelir. Kolay kontrolde bütün
// çubuklar birlikte yönetildiğinden karakter topa yakın çifte geçer.
// Bu seçim insanın çubuk hedeflerini değiştirmez; yalnız tutuş ve konum içindir.
function pairsOf(i) {
  const rods = rodsOfSeat(i);
  if (rods.length === 2) return [rods];
  const by = (roles) => rods.filter((r) => roles.includes(r.role)).sort((a, b) => a.x - b.x);
  return [by(['gk', 'df']), by(['md', 'at'])];
}
function pairFor(i, hd = holders[i]) {
  const pairs = pairsOf(i);
  if (pairs.length === 1) return pairs[0];
  if ((!seatsCfg()[i].human || cfg.control === 'kolay' || cfg.control === 'akilli') && phys.ball) {
    const mid = (p) => (p[0].x + p[1].x) / 2;
    const bx = phys.ball.x;
    if (Math.abs(mid(pairs[1 - hd.pairIdx]) - bx) + 2 < Math.abs(mid(pairs[hd.pairIdx]) - bx)) hd.pairIdx = 1 - hd.pairIdx;
  }
  return pairs[hd.pairIdx];
}


function placeCharacters() {
  const def = seatsDef(), sc = seatsCfg();
  holders.forEach((hd, i) => {
    for (const ch of [...hd.inner.children]) hd.inner.remove(ch);
    if (hd.label) { hd.h.remove(hd.label); hd.label = null; }
    hd.h.visible = i < def.length;
    if (i >= def.length) return;
    const seat = def[i];
    const rig = seatRig(i);
    if (rig) hd.inner.add(rig.root);
    const c = CHARACTERS[sc[i].char];
    // 👤n bu cihazdaki oyuncu, 🌐 çevrimiçi arkadaş, 🤖 yapay zekâ
    const who = net.remote.has(i) ? '🌐' : sc[i].human ? (net.inMatch ? '👤' : `👤${humanSeats().indexOf(i) + 1}`) : '🤖';
    hd.label = labelSprite(`${c.name} ${who}`, TEAM_CSS[seat.team]);
    hd.label.position.y = 1.78 * CHAR_SCALE + 1.6;
    hd.h.add(hd.label);
    view.setHair(seat.team, seat.rods, c.color);
    hd.handsInit = false;
    hd.pair = null;
  });
  // kullanılmayan karakterler sahneden çıkar
  for (const [ci, rig] of rigs) if (!sc.some((s) => s.char === ci) && rig.root.parent) rig.root.parent.remove(rig.root);
}

const _v = new THREE.Vector3(), _v2 = new THREE.Vector3();
function updateHolders(dt) {
  const def = seatsDef();
  def.forEach((seat, i) => {
    const hd = holders[i];
    const rig = seatRig(i);
    const s = sideOf(seat.team);
    const pair = pairFor(i, hd);
    hd.pair = pair;
    const midX = (pair[0].x + pair[1].x) / 2;
    const push = (pair[0].pos + pair[1].pos) / 2; // çubuk ileri/geri
    const tx = midX;
    // gövde çubukla daha az gider, gerisini öne/arkaya eğilme karşılar (kollar IK ile yetişir)
    const tz = -s * (view.gripZ.get(pair[0]) + CHAR_DIST) - push * 0.6;
    const k = Math.min(1, dt * 9);
    if (!hd.handsInit) { hd.x = tx; hd.z = tz; }
    hd.x += (tx - hd.x) * k;
    hd.z += (tz - hd.z) * k;
    const prevX = hd.h.position.x;
    hd.h.position.set(hd.x, FLOOR_Y, hd.z);
    if (rig && dt > 0) {
      rig.sideVel += ((hd.x - prevX) / dt - rig.sideVel) * Math.min(1, dt * 10);
      // çekince geriye, itince masaya doğru eğil
      const leanWant = THREE.MathUtils.clamp((s * push) / 2.6, -1, 1);
      rig.lean += (leanWant - rig.lean) * Math.min(1, dt * 8);
      // vuruşta gövde bükülsün
      if (pair.some((r) => r.pulse > 0) && rig.kickT <= 0) rig.kickT = 0.25;
    }
    // yön: oyunda masaya, sevinçte/üzüntüde biraz kameraya
    const baseYaw = s > 0 ? 0 : Math.PI;
    const playing = rig && rig.mood === 'play';
    const toCam = Math.atan2(camera.position.x - hd.x, camera.position.z - hd.z);
    let diff = toCam - baseYaw;
    while (diff > Math.PI) diff -= 2 * Math.PI;
    while (diff < -Math.PI) diff += 2 * Math.PI;
    const wantYaw = playing ? baseYaw : baseYaw + diff * 0.65;
    hd.yaw += (wantYaw - hd.yaw) * Math.min(1, dt * 5);
    hd.h.rotation.y = hd.yaw;
    // eller tutacaklara
    if (rig) {
      for (let j = 0; j < 2; j++) {
        view.handleWorld(pair[j], _v);
        // bilek tutacağın üstünde ve biraz bu yanda dursun ki parmaklar tutacağı sarsın
        _v.y += 0.42;
        _v.z += s * 0.35;
        if (!hd.handsInit) hd.hands[j].copy(_v); else hd.hands[j].lerp(_v, Math.min(1, dt * 14));
      }
      hd.handsInit = true;
      rig.handTargets.L = hd.hands[0];
      rig.handTargets.R = hd.hands[1];
      rig.ikWant = game.state !== 'menu' && game.state !== 'over';
      rig.grip = pair[0].angle * (s > 0 ? 1 : -1); // bilek tutacakla birlikte döner
    }
  });
}

// ---------- Kamera: Pembe kalenin arkasından, yüksekten ----------
function fitCamera() {
  const w = window.innerWidth, h = window.innerHeight;
  renderer.setSize(w, h, false);
  composer.setSize(w, h);
  camera.aspect = w / h;
  const portrait = w < h;
  const dir = new THREE.Vector3(portrait ? -0.55 : -0.72, portrait ? 0.84 : 0.66, 0).normalize();
  const target = new THREE.Vector3(1.5, 0, 0);
  const pts = [];
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) pts.push(new THREE.Vector3(sx * (HL + 2.4), 1.6, sz * (HW + 1)));
  const zc = GRIP_Z + CHAR_DIST;
  for (const x of [-10, 10]) for (const s of [-1, 1]) pts.push(new THREE.Vector3(x, FLOOR_Y + 1.78 * CHAR_SCALE + 2.4, s * zc));
  const top = portrait ? 0.8 : 0.86;
  let lo = 10, hi = 500;
  for (let i = 0; i < 30; i++) {
    const d = (lo + hi) / 2;
    camera.position.copy(target).addScaledVector(dir, d);
    camera.lookAt(target);
    camera.updateMatrixWorld(true);
    camera.updateProjectionMatrix();
    const ok = pts.every((p) => { const v = p.clone().project(camera); return Math.abs(v.x) < 0.97 && v.y < top && v.y > -0.94; });
    if (ok) hi = d; else lo = d;
  }
  camera.position.copy(target).addScaledVector(dir, hi);
  camera.lookAt(target);
  camera.updateProjectionMatrix();
}
window.addEventListener('resize', fitCamera);
fitCamera();

// ---------- Oyun ----------
const game = { state: 'menu', score: [0, 0], timer: 0, paused: false, ais: [], helpers: [], goalFlash: [0, 0], lastConceded: null, reactCool: 0, chatCool: 0, saveStreak: 0, serveCount: 0, kickTo: null };
const cup = { active: false, round: 0, playerChar: 0, opp1: 1, otherA: 2, otherB: 3, finalist: 2 };

// Kupa kayıtları (localStorage) + oyun salonu duvarındaki dinamik skor panosu
const TROPHY_KEY = 'nidu-trophies';
let trophies = {};
try { trophies = JSON.parse(localStorage.getItem(TROPHY_KEY) || '{}'); } catch { trophies = {}; }
function saveTrophies() { try { localStorage.setItem(TROPHY_KEY, JSON.stringify(trophies)); } catch { /* yok say */ } }
function totalTrophies() { return Object.values(trophies).reduce((a, b) => a + (Number(b) || 0), 0); }
function addWinTrophy(charId, pts = 1) {
  trophies[charId] = (Number(trophies[charId]) || 0) + pts;
  saveTrophies();
  refreshArcadeBoard();
}
function refreshArcadeBoard() {
  if (!arcadeRoom?.userData?.updateScoreBoard) return;
  // Yalnız oyundaki karakterler ve gerçek kupa sayıları (eski uydurma örnek satırlar kaldırıldı)
  const base = CHARACTERS.map((c) => [c.name.toUpperCase(), Number(trophies[c.id]) || 0])
    .sort((a, b) => b[1] - a[1]).slice(0, 5);
  const rows = base.map(([n, v], i) => [`${i + 1}. ${n}`, `🏆 ${v}`]);
  arcadeRoom.userData.updateScoreBoard(rows, t('board.title'));
}
const newGroupCtl = () => ({ dy: 0, kick: false, spin: 0, lift: false });
// Otomatik vuruş yalnız gerçekten oynayan oyuncuya yardım eder: son 4 sn'de hiç dokunulmadıysa çubuklar kendi kendine vurmaz
// (yoksa dokunmadan duran oyuncunun takımı kolay rakibi kendi kendine yeniyordu).
const lastActive = [-99, -99, -99, -99];
const AUTO_KICK_IDLE = 4;
const nowSec = () => performance.now() / 1000;
const markActive = (seat) => { lastActive[seat] = nowSec(); };
const isActive = (seat) => nowSec() - lastActive[seat] < AUTO_KICK_IDLE;
const ctl = [0, 1, 2, 3].map(() => ({ g: [newGroupCtl(), newGroupCtl()] }));

function react(i, mood, dur) { const r = seatRig(i); if (r) r.setMood(mood, dur); }

let flashTimer = 0;
function flash(text, secs = 1.6, cls = '') {
  const m = $('#msg');
  m.textContent = text;
  m.className = cls;
  void m.offsetWidth;
  m.classList.add('pop');
  m.style.opacity = 1;
  flashTimer = secs;
}

function seatOfRod(rod) { return seatsDef().findIndex((s) => s.team === rod.team && s.rods.includes(rod.role)); }

function onEvent(type, d) {
  if (game.state !== 'play') return;
  if (type !== 'goal') netEvent({ t: 'e', k: type, ri: d.rod ? table.rods.indexOf(d.rod) : -1, p: d.power, sp: d.speed });
  if (type === 'kick') {
    sfx.kick(Math.min(1.2, (d.power || 26) / 26));
    seatRig(seatOfRod(d.rod))?.kick();
    game.saveStreak = 0;
    if ((d.power || 0) > 31 && game.chatCool <= 0 && Math.random() < 0.45) {
      game.chatCool = 13;
      flash(t('msg.superShot'), 1.0, 'small');
    }
  } else if (type === 'wall') {
    sfx.knock(d.speed);
  } else if (type === 'block') {
    sfx.thud();
    game.saveStreak++;
    if (d.speed > 14 && (d.rod.role === 'gk' || d.rod.role === 'df') && game.reactCool <= 0) {
      game.reactCool = 2;
      react(seatOfRod(d.rod), 'cheer', 1.2);
      for (const o of teamSeats(1 - d.rod.team)) react(o, 'surprised', 1.2);
      flash(t('msg.save'), 1.1, 'small');
      // Kurtarışta konuşma yok: aynı repliğin tekrarını önle, yüz tepkisi ve efekt yeterli.
    } else if (game.saveStreak >= 3 && game.chatCool <= 0 && Math.random() < 0.45) {
      game.chatCool = 13;
      game.saveStreak = 0;
      flash(t('msg.comeOn'), 1.0, 'small');
    }
  } else if (type === 'post') {
    sfx.post();
    if (game.reactCool <= 0) {
      game.reactCool = 2;
      seatsDef().forEach((_, i) => react(i, 'surprised', 1.3));
      const useClose = game.chatCool <= 0 && Math.random() < 0.45;
      if (useClose) game.chatCool = 13;
      flash(t(useClose ? 'msg.close' : 'msg.post'), 1.1, 'small');
    }
  } else if (type === 'nudge') {
    sfx.knock(4);
  } else if (type === 'goal') {
    onGoal(d.team, d.ballType || 'normal');
  }
}

// ---------- Karakter sesleri (Gemini TTS kayıtları: public/voices/<karakter>/<dil>-<olay>.wav) ----------
const VOICE_EVENTS = ['start', 'goal', 'oops', 'win', 'lose'];
const VOICE_VARIANTS = REACTION_LINES;
const hasLine = hasReactionLine;
const pickLine = pickReactionLine;
let voiceBusyUntil = 0;
// Kullanıcı kararı (26 Kasım 2026): karakterler her dilde İngilizce konuşur; Türkçe TTS oturmadı.
const voiceFile = (c, line) => `voices/${c.id}/en-${line}.wav`;
const voiceUrl = (seat, ev) => {
  const c = CHARACTERS[seatsCfg()[seat]?.char];
  const line = c && pickLine(c.id, ev);
  return line ? voiceFile(c, line) : null;
};
// Takımdan konuşacak koltuk: önce insan oyuncu, yoksa rastgele biri
function pickSeat(team) {
  const seats = teamSeats(team);
  const humans = seats.filter((i) => seatsCfg()[i].human);
  const pool = humans.length ? humans : seats;
  return pool[Math.floor(Math.random() * pool.length)];
}
// force: üst üste binse de söyle (gol ve maç sonu gibi önemli anlar)
function say(seat, ev, delay = 0, force = false) {
  const now = performance.now() / 1000;
  if (!force && now < voiceBusyUntil) return;
  const url = voiceUrl(seat, ev);
  if (!url) return;
  voiceBusyUntil = Math.max(voiceBusyUntil, now + delay + 1.6);
  sfx.voice(url, delay);
}
function preloadMatchVoices() {
  const urls = [];
  // maçtaki karakterlerin bütün replikleri (her biri ~1 sn, karakter başına ~1 MB)
  const lines = new Set([...VOICE_EVENTS, ...Object.values(VOICE_VARIANTS).flat()]);
  seatsDef().forEach((_, i) => {
    const c = CHARACTERS[seatsCfg()[i]?.char];
    if (c) for (const line of lines) if (hasLine(c.id, line)) urls.push(voiceFile(c, line));
  });
  sfx.preloadVoices([...new Set(urls)]);
}

const hasHuman = (team) => teamSeats(team).some((i) => seatsCfg()[i].human);
const isOnlyAiTeam = (team) => !hasHuman(team);

function onGoal(team, ballType = 'normal') {
  if (lesson.active) { phys.serve(); return; }
  const pts = ballType === 'gold' ? 2 : 1;
  game.score[team] += pts;
  game.goalFlash[1 - team] = 1;
  hide('#ballBadge');
  renderBoard();
  const scorerSeat = pickSeat(team);
  const scorerChar = CHARACTERS[seatsCfg()[scorerSeat]?.char];
  view.burstConfetti(team, scorerChar?.color || TEAM_CSS[team]);
  // Yapay zekâya gol yediysek hüzünlü ses; attıysak ya da iki takımda da insan varsa sevinç sesi
  if (isOnlyAiTeam(team) && hasHuman(1 - team)) sfx.goalAgainst(); else sfx.goalFor();
  say(scorerSeat, 'goal', 0.25);
  say(pickSeat(1 - team), 'oops', 1.7, true);
  teamSeats(team).forEach((i, n) => react(i, n % 2 ? 'dance' : 'cheer', 3.6));
  for (const l of teamSeats(1 - team)) react(l, Math.random() < 0.5 ? 'sad' : 'cry', 3.6);
  flash(t(pts > 1 ? 'msg.goal2' : 'msg.goal', { team: teamFull(team) }), 2.6, `goal t${team}`);
  game.lastConceded = 1 - team;
  game.state = 'goal';
  game.timer = 3.6;
  netEvent({ t: 'goal', team, bt: ballType, sc: game.score });
}

function kickoff(toward = null) {
  game.state = 'kickoff';
  game.timer = 1.0;
  phys.ball = null;
  game.kickTo = toward;
  sfx.whistle();
  netEvent({ t: 'e', k: 'whistle' });
}

let starting = false;
async function startMatch() {
  // çevrimiçi: misafir maçı yalnız ev sahibinin isteğiyle başlatır; ev sahibi her başlatmayı odaya duyurur
  if (net.role === 'guest' && !net.allowStart) return;
  if (net.role === 'host' && !net.starting) { if (net.slots.size >= 2) return hostStart(); leaveRoom(true); }
  hideCelebrate();
  if (starting) return;
  starting = true;
  setStartBusy(true);
  if (isPoki && !lesson.active) await pokiCommercialBreak(adMute);
  try { await ensureSelectedCharacters(); }
  catch { starting = false; setStartBusy(false); return; }
  starting = false;
  setStartBusy(false);
  clearInputs();
  if (!net.room) saveCfg(); // çevrimiçi maçın koltukları kendi ayarlarının üstüne yazılmasın
  $('#againBtn').disabled = false;
  game.score = [0, 0];
  game.goalFlash = [0, 0];
  game.paused = false;
  game.serveCount = 0;
  game.saveStreak = 0;
  game.resultNote = null;
  game.chatCool = 4;
  hide('#ballBadge');
  if (cup.active) {
    $('#cupBadge').textContent = t(cup.round === 0 ? 'cup.semi' : 'cup.final');
    show('#cupBadge');
  } else hide('#cupBadge');
  hide('#pause');
  const def = seatsDef(), sc = seatsCfg();
  game.ais = def.map((s, i) => (sc[i].human ? null : new SeatAI(s, cfg.ai)));
  game.helpers = def.map(() => null);
  for (const c of ctl) c.g = [newGroupCtl(), newGroupCtl()];
  holders.forEach((h) => (h.pairIdx = 1));
  for (const r of table.rods) { r.pos = 0; r.target = 0; r.kickT = -1; r.angle = 0; r.omega = 0; r.spin = 0; r.pulse = 0; r.spinTime = 0; r.spinCool = 0; }
  placeCharacters();
  def.forEach((_, i) => { const r = seatRig(i); if (r) { r.setBase('play'); r.setMood('wave', 1.0); } });
  hide('#menu'); hide('#over'); show('#fhud');
  renderBoard();
  renderLegend();
  sfx.ensure();
  flash(t('msg.ready'), 1.2);
  if (!lesson.active) say(humanSeats()[0] ?? 0, 'start', 0.35, true);
  preloadMatchVoices();
  music.playList(MUSIC_PLAY);
  kickoff();
  pokiGameplayStart();
  updateTouch();
}

function endMatch() {
  pokiGameplayStop();
  game.state = 'over';
  phys.ball = null;
  const win = game.score[0] > game.score[1] ? 0 : 1;
  for (const i of teamSeats(win)) { const r = seatRig(i); if (r) { r.setBase('dance'); r.setMood('cheer', 3); } }
  for (const i of teamSeats(1 - win)) { const r = seatRig(i); if (r) { r.setBase('sad'); r.setMood('cry', 2.5); } }
  // Kazanma / kaybetme sesi: yapay zekâya yenildiysek hüzünlü melodi, yoksa zafer müziği ve alkış
  if (isOnlyAiTeam(win) && hasHuman(1 - win)) { sfx.defeat(); music.stop(); } else { sfx.victory(); music.play(MUSIC_WIN, { loop: false, vol: 0.45 }); }
  say(pickSeat(win), 'win', 0.7, true);
  say(pickSeat(1 - win), 'lose', 2.6, true);
  game.winner = win;
  game.resultNote = null;
  // Kazanan insan karakteri skor panosuna/kupaya işle
  const winHumans = teamSeats(win).filter((i) => seatsCfg()[i].human);
  if (cup.active) {
    if (cup.round === 0) {
      if (win === 0) {
        const finName = CHARACTERS[cup.finalist].name;
        game.resultNote = { key: 'cup.otherResult', vars: { winner: finName } };
      } else {
        game.resultNote = { key: 'cup.eliminated' };
        cup.active = false;
      }
    } else {
      if (win === 0) {
        addWinTrophy(CHARACTERS[cup.playerChar].id, 1);
        game.resultNote = { key: 'cup.champion', vars: { name: CHARACTERS[cup.playerChar].name } };
      }
      cup.active = false;
    }
  } else if (winHumans.length) {
    addWinTrophy(CHARACTERS[seatsCfg()[winHumans[0]].char].id, 1);
  }
  renderOverTitle();
  $('#overScore').innerHTML = `<b style="color:${TEAM_CSS[0]}">${game.score[0]}</b> : <b style="color:${TEAM_CSS[1]}">${game.score[1]}</b>`;
  $('#overTeam').innerHTML = teamSeats(win).map((i) => {
    const d = CHARACTERS[seatsCfg()[i].char];
    return `<span class="mini"><img src="${d.portrait}" alt="">${d.name}</span>`;
  }).join('');
  hide('#fhud');
  hide('#cupBadge'); hide('#ballBadge');
  view.setCursor(0, 0, false); view.setCursor(1, 0, false);
  updateTouch();
  show('#over');
  netEvent({ t: 'end', sc: game.score });
  if (net.role === 'guest') { $('#againBtn').disabled = true; $('#againBtn').textContent = t('net.waitHost'); }
  // 3–4 saniye ekranın ortasında kocaman skor ve konfeti; sonuç penceresi arkada hazır bekler
  celebrate({
    html: `<div class="c-title">${$('#overTitle').innerHTML}</div>`
      + `<div class="c-score"><span style="color:${TEAM_CSS[0]}">${game.score[0]}</span> : <span style="color:${TEAM_CSS[1]}">${game.score[1]}</span></div>`
      + ($('#overSub').textContent ? `<div class="c-sub">${$('#overSub').innerHTML}</div>` : ''),
    colors: [TEAM_CSS[win], '#ffd166', '#ffffff', TEAM_CSS[win], '#7cf29a'],
    c1: TEAM_CSS[win],
  });
}

function toMenu() {
  pokiGameplayStop();
  music.stop();
  if (net.room) { net.inMatch = false; leaveRoom(true); }
  hideCelebrate();
  lesson.active = false; cup.active = false; hide('#lesson'); hide('#cupBadge'); hide('#ballBadge'); clearInputs();
  game.state = 'menu';
  phys.ball = null;
  setPaused(false);
  seatsDef().forEach((_, i) => { const r = seatRig(i); if (r) { r.setBase('idle'); r.setMood('wave', 1.5); } });
  view.setCursor(0, 0, false); view.setCursor(1, 0, false);
  hide('#over'); hide('#fhud'); show('#menu');
  buildMenu();
  placeCharacters();
  updateTouch();
}

function setPaused(v) {
  if (!['play', 'kickoff', 'goal'].includes(game.state)) v = false;
  // Çevrimiçi: maç herkes için sürer; yalnız bu cihazda menü açılır. Menü açıkken bu cihazın girdisi gitmez.
  if (net.inMatch) {
    net.menuOpen = v;
    game.paused = net.hostAway;
    clearInputs();
    $('#pause').classList.toggle('hidden', !v);
    return;
  }
  game.paused = v;
  if (v) { clearInputs(); pokiGameplayStop(); } else if (['play', 'kickoff', 'goal'].includes(game.state)) pokiGameplayStart();
  $('#pause').classList.toggle('hidden', !v);
}
// Esc / P / ⏸: mola aç-kapa (çevrimiçinde yalnız menü)
function togglePause() { setPaused(net.inMatch ? !net.menuOpen : !game.paused); }
document.addEventListener('visibilitychange', () => {
  if (net.inMatch) { netVisibility(); return; }
  if (document.hidden) setPaused(true);
});

// ---------- HUD ----------
function renderBoard() {
  $('#s0').textContent = game.score[0];
  $('#s1').textContent = game.score[1];
  for (const t of [0, 1]) {
    $(`#faces${t}`).innerHTML = teamSeats(t).map((i) => {
      const d = CHARACTERS[seatsCfg()[i].char];
      return `<img src="${d.portrait}" alt="${d.name}" title="${d.name}">`;
    }).join('');
  }
}

// ---------- Kontroller ----------
// Ekranda Pembe solda, Mavi sağda. Sol/sağ tuşları figürleri ekranda sola/sağa kaydırır.
// Her tuş grubu iki çubuğu oynatır: kaydır, vur (basılı tut = fırfır), kaldır (basılı tut: figürler havada, top altından geçer).
const KS = {
  ad: { left: ['KeyA'], right: ['KeyD'], kick: ['KeyW'], lift: ['KeyS'], get txt() { return t('keys.ad'); } },
  ok: { left: ['ArrowLeft'], right: ['ArrowRight'], kick: ['ArrowUp'], lift: ['ArrowDown'], get txt() { return t('keys.ok'); } },
  fh: { left: ['KeyF'], right: ['KeyH'], kick: ['KeyT'], lift: ['KeyG'], get txt() { return t('keys.fh'); } },
  jl: { left: ['KeyJ', 'Numpad4'], right: ['KeyL', 'Numpad6'], kick: ['KeyI', 'Numpad8'], lift: ['KeyK', 'Numpad5'], get txt() { return t('keys.jl'); } },
};
const withSpace = (k) => ({ ...k, txt: k.txt, kick: [...k.kick, 'Space'] });

// Koltuğun tuş grupları ve her grubun çubukları.
// 1'e 1: iki grup — ön çubuklar (orta saha + forvet) ve arka çubuklar (kaleci + defans).
function controlGroups(i) {
  const n = humanSeats().indexOf(i);
  const solo = humanSeats().length === 1;
  const rods = rodsOfSeat(i);
  const pick = (roles) => rods.filter((r) => roles.includes(r.role));
  if (cfg.format === '1v1') {
    const keys = solo ? [withSpace(KS.ad), KS.ok] : n === 0 ? [KS.ad, KS.fh] : [KS.ok, KS.jl];
    return [
      { name: t('group.front'), rods: pick(['md', 'at']), keys: keys[0] },
      { name: t('group.back'), rods: pick(['gk', 'df']), keys: keys[1] },
    ];
  }
  const order = [KS.ad, KS.ok, KS.fh, KS.jl];
  return [{ name: roleName(seatsDef()[i].role), rods, keys: solo ? withSpace(KS.ad) : order[n] || KS.ad }];
}

function controlText(i) {
  if (isTouch) return cfg.control === 'kolay' ? `${t('touch.drag')} · ${t(cfg.autoKick ? 'touch.auto' : 'touch.kick')}` : t('touch.normal');
  const gs = controlGroups(i);
  const kickKeys = [...new Set(gs.flatMap((g) => [...g.keys.kick, ...g.keys.lift]))].map((code) => ({ArrowUp:'↑', ArrowDown:'↓', Space:'Space'}[code] || code.replace('Key', ''))).join(' / ');
  if (cfg.control === 'kolay') return `${gs.map((g) => g.keys.txt.split(` ${t('keys.slide')}`)[0]).join(` ${t('keys.or')} `)} ${t('keys.slide')} · ${cfg.autoKick ? t('keys.auto') : t('keys.manual', { keys: kickKeys })}`;
  if (cfg.control === 'akilli' && humanSeats().length === 1) return t('keys.smart');
  return gs.map((g) => (gs.length > 1 ? `${g.name}: ${g.keys.txt}` : g.keys.txt)).join('  |  ') + ` · ${t('keys.spinTip')}`;
}

function renderLegend() {
  $('#legend').innerHTML = humanSeats().map((i) => {
    const d = CHARACTERS[seatsCfg()[i].char];
    return `<span style="--c:${TEAM_CSS[seatsDef()[i].team]}"><b>${d.name}</b> ${controlText(i)}</span>`;
  }).join('');
}

const down = new Set();
window.addEventListener('keydown', (e) => {
  if (e.target.tagName === 'INPUT') return;
  if (e.code === 'Escape' || e.code === 'KeyP') { togglePause(); return; }
  if (e.code === 'KeyB' && !e.repeat) { sendBall(); return; }
  if (e.code === 'KeyV' && !e.repeat) { setAutoKick(!cfg.autoKick, true); return; }
  if ((game.state === 'menu' || game.state === 'over') && e.code === 'Enter' && !e.target.closest('button, summary, select')) { startMatch(); return; }
  if (starting || game.paused || net.menuOpen || !['play', 'kickoff'].includes(game.state)) return;
  if (!e.repeat && game.state !== 'menu') for (const i of humanSeats()) {
    // kolay kontrolde kaldırma yok: aşağı ok (S) da vurur
    controlGroups(i).forEach((g, gi) => { if (g.keys.kick.includes(e.code) || (cfg.control === 'kolay' && g.keys.lift.includes(e.code))) ctl[i].g[gi].kick = true; });
  }
  down.add(e.code);
  if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
});
window.addEventListener('keyup', (e) => down.delete(e.code));
window.addEventListener('blur', () => { clearInputs(); if (!net.inMatch) setPaused(true); });

// Fare (tek kişi): sol tık vurur (basılı = fırfır), sağ tık kaldırır
let mouseButtons = 0;
canvas.addEventListener('pointerdown', (e) => {
  if (e.pointerType !== 'mouse' || humanSeats().length !== 1 || game.state !== 'play') return;
  sfx.ensure();
  mouseButtons = e.buttons;
  if (e.button === 0) for (const c of ctl[humanSeats()[0]].g) c.kick = true;
});
window.addEventListener('pointerup', (e) => { if (e.pointerType === 'mouse') mouseButtons = e.buttons; });
canvas.addEventListener('contextmenu', (e) => e.preventDefault());

// Her çubuk grubu için ayrı kaydırma alanı ve basılı tutulan eylem düğmeleri.
let isTouch = matchMedia('(pointer: coarse)').matches;
const touches = new Map();
const ft = $('#ftouch');
function clearInputs() {
  down.clear(); mouseButtons = 0; touches.clear();
  padPrev.length = 0;
  for (const key of Object.keys(padPrev)) delete padPrev[key];
  for (const c of ctl) c.g = [newGroupCtl(), newGroupCtl()];
  ft.querySelectorAll('.held').forEach((b) => b.classList.remove('held'));
  for (const r of table.rods) { r.spin = 0; r.lift = false; r.pulse = 0; }
}
ft.addEventListener('pointerdown', (e) => {
  if (game.paused || !['play', 'kickoff'].includes(game.state)) return;
  const zone = e.target.closest('[data-touch-seat]');
  if (!zone) return;
  sfx.ensure();
  const seat = +zone.dataset.touchSeat, gi = +zone.dataset.touchGroup;
  const action = e.target.closest('[data-action]')?.dataset.action || 'drag';
  touches.set(e.pointerId, { seat, gi, action, x: e.clientX, element: e.target.closest('button') });
  try { ft.setPointerCapture(e.pointerId); } catch { /* sentetik olay / eski tarayıcı */ }
  if (action === 'spin') ctl[seat].g[gi].kick = true;
  markActive(seat); // ekrana dokunmak da "oynuyor" sayılır
  touches.get(e.pointerId).element?.classList.add('held');
  e.preventDefault();
});
ft.addEventListener('pointermove', (e) => {
  const t = touches.get(e.pointerId);
  if (!t || t.action !== 'drag' || game.paused) return;
  const dx = e.clientX - t.x; t.x = e.clientX;
  const zone = ft.querySelector(`[data-touch-seat="${t.seat}"][data-touch-group="${t.gi}"]`);
  ctl[t.seat].g[t.gi].dy -= dx / Math.max(120, zone.clientWidth * .7) * LIM * 2;
});
function endTouch(e) {
  const t = touches.get(e.pointerId);
  touches.delete(e.pointerId);
  if (t?.element && ![...touches.values()].some((v) => v.element === t.element)) t.element.classList.remove('held');
}
ft.addEventListener('pointerup', endTouch);
ft.addEventListener('pointercancel', endTouch);
ft.addEventListener('lostpointercapture', endTouch);
window.addEventListener('touchstart', () => {
  if (!isTouch) { isTouch = true; updateTouch(); renderLegend(); buildMenu(); if (lesson.active) renderLesson(); }
}, { passive: true });
function updateTouch() {
  clearInputs();
  const on = isTouch && ['play', 'kickoff', 'goal'].includes(game.state);
  ft.classList.toggle('hidden', !on);
  document.body.classList.toggle('touch', isTouch);
  ft.innerHTML = humanSeats().flatMap((seat) => (cfg.control === 'kolay' ? [{ name: t('group.all') }] : cfg.control === 'akilli' ? [{ name: t('group.smart') }] : controlGroups(seat)).map((g, gi) => {
    const team = seatsDef()[seat].team;
    return `<div class="touch-group" style="--team:${TEAM_CSS[team]}" data-touch-seat="${seat}" data-touch-group="${gi}">
      <div class="touch-drag"><b>${CHARACTERS[seatsCfg()[seat].char].name} · ${g.name}</b><span>${t('touch.drag')}</span></div>
      <div class="touch-arrows"><button type="button" data-action="left" aria-label="${t('touch.left')}">◀</button><button type="button" data-action="right" aria-label="${t('touch.right')}">▶</button></div>
      ${cfg.control === 'kolay' && cfg.autoKick ? `<span class="auto-label">${t('touch.auto')}</span>` : cfg.control === 'kolay' ? `<button data-action="spin" aria-label="${t('touch.kickAria')}">${t('touch.kick')}</button>` : `<button data-action="spin" aria-label="${t('touch.kickAria')}">${t('touch.kick')}</button><button data-action="lift" aria-label="${t('touch.liftAria')}">${t('touch.lift')}</button>`}
    </div>`;
  })).join('');
  ft.dataset.groups = String(ft.children.length);
}

// Oyun kolu: sol çubuk + A vur + B kaldır (ön grup), sağ çubuk + RB vur + LB kaldır (arka grup)
const padPrev = [];
function readInputs(dt) {
  const hs = humanSeats();
  const pads = (navigator.getGamepads ? [...navigator.getGamepads()] : []).filter(Boolean);
  hs.forEach((seat, n) => {
    const p = pads[n];
    controlGroups(seat).forEach((g, gi) => {
      const c = ctl[seat].g[gi];
      const k = g.keys;
      let v = 0;
      if (k.left.some((x) => down.has(x))) v += 1; // ekranda sola = fizikte +y
      if (k.right.some((x) => down.has(x))) v -= 1;
      let spin = k.kick.some((x) => down.has(x)) ? 1 : 0;
      if (cfg.control === 'kolay' && k.lift.some((x) => down.has(x))) spin = 1;
      let lift = k.lift.some((x) => down.has(x));
      if (hs.length === 1 && mouseButtons & 1) spin = 1;
      if (hs.length === 1 && mouseButtons & 2) lift = true;
      for (const t of touches.values()) if (t.seat === seat && t.gi === gi) {
        if (t.action === 'left') v += 1;
        if (t.action === 'right') v -= 1;
        if (t.action === 'spin') spin = 1;
        if (t.action === 'lift') lift = true;
      }
      if (p) {
        const ax = p.axes[gi === 0 ? 0 : 2] || 0;
        if (Math.abs(ax) > 0.15) v -= ax * 1.2;
        const kb = gi === 0 ? [0] : [5, 7];
        const lb = gi === 0 ? [1] : [4, 6];
        const pressed = kb.some((b) => p.buttons[b]?.pressed);
        const key = `${n}-${gi}`;
        if (pressed && !padPrev[key]) c.kick = true;
        padPrev[key] = pressed;
        if (pressed) spin = 1;
        if (lb.some((b) => p.buttons[b]?.pressed)) lift = true;
      }
      c.spin = spin;
      if (v || c.dy || c.kick || spin || lift) markActive(seat); // dokunmatik kaydırma c.dy olarak gelir
      c.lift = lift;
      if (v) c.dy += v * 10 * dt; // tuş basılıyken çubuk kayar, bırakınca durur
      if (cfg.format === '1v1' && cfg.control === 'normal' && (c.dy || c.kick || spin || lift)) holders[seat].pairIdx = gi === 0 ? 1 : 0;
    });
  });
  observeLesson();
}

// ---------- Menü ----------
function presetHumans() {
  if (cfg.count === 4) cfg.format = '2v2';
  if (cfg.format === '1v1') {
    cfg.seats1.forEach((s, i) => (s.human = cfg.count >= 2 || i === 0));
  } else {
    const h = cfg.count === 1 ? [false, true, false, false] : cfg.count === 2 ? [false, true, true, false] : [true, true, true, true];
    cfg.seats2.forEach((s, i) => (s.human = h[i]));
  }
}

function buildMenu() {
  renderQuickCharacters();
  const on = (sel, f) => document.querySelectorAll(sel).forEach((b) => b.classList.toggle('on', f(b)));
  on('[data-count]', (b) => +b.dataset.count === cfg.count);
  on('[data-format]', (b) => b.dataset.format === cfg.format);
  on('[data-control]', (b) => b.dataset.control === cfg.control);
  on('[data-goals]', (b) => +b.dataset.goals === cfg.goals);
  on('[data-ai]', (b) => b.dataset.ai === cfg.ai);
  on('[data-funballs]', (b) => (b.dataset.funballs === '1') === !!cfg.funBalls);
  on('[data-autokick]', (b) => (b.dataset.autokick === '1') === !!cfg.autoKick);
  netSyncChar();
  const tc = totalTrophies();
  $('#trophyNote').classList.toggle('hidden', tc <= 0);
  if (tc > 0) $('#trophyNote').textContent = t('menu.cupCount', { n: tc });
  document.querySelector('[data-format="1v1"]').disabled = cfg.count === 4;
  const nAI = seatsDef().length - humanSeats().length;
  $('#countNote').textContent = nAI ? t('menu.aiCount', { n: nAI }) : t('menu.allHuman');
  const def = seatsDef(), sc = seatsCfg();
  for (const tm of [0, 1]) {
    $(`#seats${tm}`).innerHTML = teamSeats(tm).map((i) => {
      const s = sc[i], seat = def[i];
      return `<div class="seat">
        <div class="seat-top"><b>${roleName(seat.role)}</b><small>${roleHint(seat.role)}</small>
          <button class="who ${s.human ? 'human' : ''}" data-toggle="${i}">${s.human ? t('menu.human', { n: humanSeats().indexOf(i) + 1 }) : t('menu.robot')}</button></div>
        <div class="pics">${CHARACTERS.map((c, ci) => `<button class="pic ${s.char === ci ? 'on' : ''}" data-seat="${i}" data-char="${ci}" title="${c.name}">
          <img src="${c.portrait}" alt=""><span>${c.name}</span></button>`).join('')}</div>
        ${s.human ? `<div class="keys">${controlText(i)}</div>` : ''}
      </div>`;
    }).join('');
  }
}

document.addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b || b.disabled || starting) return;
  sfx.ensure();
  const sc = seatsCfg();
  if (b.dataset.quickChar !== undefined) {
    const ci = +b.dataset.quickChar;
    const other = cfg.seats1.findIndex((v, i) => i !== 0 && v.char === ci);
    if (other >= 0) cfg.seats1[other].char = cfg.seats1[0].char;
    cfg.seats1[0].char = ci;
  }
  else if (b.dataset.count) { cfg.count = +b.dataset.count; cfg.format = cfg.count === 2 ? '1v1' : '2v2'; presetHumans(); }
  else if (b.dataset.format) { cfg.format = b.dataset.format; presetHumans(); }
  else if (b.dataset.control) cfg.control = b.dataset.control;
  else if (b.dataset.goals) cfg.goals = +b.dataset.goals;
  else if (b.dataset.ai) cfg.ai = b.dataset.ai;
  else if (b.dataset.funballs !== undefined) cfg.funBalls = b.dataset.funballs === '1';
  else if (b.dataset.autokick !== undefined) setAutoKick(b.dataset.autokick === '1');
  else if (b.dataset.toggle !== undefined) {
    const s = sc[+b.dataset.toggle];
    if (s.human && humanSeats().length === 1) return; // en az bir insan
    s.human = !s.human;
    cfg.count = humanSeats().length;
  } else if (b.dataset.seat !== undefined) {
    // aynı karakter iki koltukta olamaz: başka koltuktaysa yer değiştir
    const i = +b.dataset.seat, ci = +b.dataset.char;
    const other = sc.findIndex((s) => s.char === ci);
    if (other >= 0 && other !== i) sc[other].char = sc[i].char;
    sc[i].char = ci;
  } else return;
  sfx.softClick();
  saveCfg();
  buildMenu();
  placeCharacters();
  ensureSelectedCharacters().catch(() => {});
  if (b.dataset.seat !== undefined) seatRig(+b.dataset.seat)?.setMood('wave', 1.6);
});
$('#startBtn').addEventListener('click', () => { lesson.active = false; cup.active = false; hide('#lesson'); startMatch(); });
$('#againBtn').addEventListener('click', () => {
  if (cup.active && cup.round === 0 && game.winner === 0) {
    cup.round = 1;
    cfg.seats1[0] = { char: cup.playerChar, human: true };
    cfg.seats1[1] = { char: cup.finalist, human: false };
    buildMenu(); placeCharacters();
  }
  startMatch();
});
$('#cupBtn').addEventListener('click', () => {
  lesson.active = false; hide('#lesson');
  const pChar = cfg.seats1[0].char;
  const others = [0, 1, 2, 3].filter((c) => c !== pChar).sort(() => Math.random() - 0.5);
  cup.active = true;
  cup.round = 0;
  cup.playerChar = pChar;
  cup.opp1 = others[0];
  cup.otherA = others[1];
  cup.otherB = others[2];
  cup.finalist = Math.random() < 0.5 ? cup.otherA : cup.otherB;
  cfg.count = 1; cfg.format = '1v1'; cfg.goals = 3;
  cfg.seats1[0] = { char: cup.playerChar, human: true };
  cfg.seats1[1] = { char: cup.opp1, human: false };
  buildMenu(); placeCharacters();
  startMatch();
});
$('#menuBtn').addEventListener('click', toMenu);
$('#resumeBtn').addEventListener('click', () => setPaused(false));
$('#quitBtn').addEventListener('click', toMenu);
$('#pauseBtn').addEventListener('click', togglePause);
$('#serveBtn').addEventListener('click', (e) => { e.currentTarget.blur(); sendBall(); });

// Topu gönder: top takıldıysa ya da beklemek istemiyorsan yandan ortaya yeni top bırakılır
function sendBall() {
  if (game.paused || !['play', 'kickoff'].includes(game.state)) return;
  // Takılan topu yenilerken sürpriz topun türü ve ekrandaki rozeti aynı kalsın.
  phys.serve(null, phys.ball?.type || 'normal');
  game.state = 'play';
  sfx.whistle();
  flash(t('msg.ball'), 0.9, 'small');
}
$('#mute').addEventListener('click', () => { const m = sfx.toggleMute(); music.setMuted(m); $('#mute').textContent = m ? '🔇' : '🔊'; });

// Reklam sırasında bütün sesler kısılır (Poki kuralı)
function adMute(on) { sfx.setAdMute(on); music.setMuted(on || sfx.muted); }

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

// ---------- Yükleme ----------
for (const list of [cfg.seats1, cfg.seats2]) {
  const seen = new Set();
  list.forEach((s, i) => {
    if (s.char >= CHARACTERS.length || seen.has(s.char)) s.char = [0, 1, 2, 3].find((c) => !list.some((o, j) => j !== i && o.char === c)) ?? i;
    seen.add(s.char);
  });
}
if (!humanSeats().length) presetHumans();
const prog = CHARACTERS.map(() => 0);
const pendingRigs = new Map();
function setStartBusy(busy) {
  for (const id of ['startBtn', 'quickBtn', 'cupBtn', 'learnBtn']) $(`#${id}`).disabled = busy;
  $('#menu').classList.toggle('loading', busy);
}
function selectedIds() { return [...new Set(seatsCfg().map((s) => s.char))]; }
function setBar() {
  const ids = selectedIds();
  $('#loadBar').style.width = `${ids.reduce((n, ci) => n + prog[ci], 0) / ids.length * 100}%`;
  const ready = ids.every((ci) => rigs.has(ci));
  $('#loadWrap').classList.toggle('done', ready);
  if (ready) pokiLoadingFinished();
  if (!ready) $('#loadText').textContent = t('menu.loadingSel');
}
function ensureRig(ci) {
  if (rigs.has(ci)) return Promise.resolve();
  if (pendingRigs.has(ci)) return pendingRigs.get(ci);
  const request = loadCharacter(ci, (value) => { prog[ci] = value; setBar(); }).then((vrm) => {
    const rig = new CharacterRig(vrm, CHARACTERS[ci]);
    rig.setWorldScale(CHAR_SCALE); // saç fiziği sahnedeki büyüklüğe göre
    rig.setBrightness(0.68); // salonun ışıkları karakterleri soldurmasın: renkler daha canlı
    rigs.set(ci, rig); prog[ci] = 1;
    placeCharacters(); rig.enter(); attachMixamo(rig);
    setBar();
  }).catch((err) => {
    prog[ci] = 0;
    $('#loadWrap').classList.remove('done');
    $('#loadText').textContent = t('menu.loadFail', { name: CHARACTERS[ci].name });
    console.error(err);
    throw err;
  }).finally(() => pendingRigs.delete(ci));
  pendingRigs.set(ci, request);
  return request;
}
async function ensureSelectedCharacters() {
  setBar();
  // Seçilmeyen karakterler indirilmez. Menüde değiştirince ihtiyaç oldukça yüklenir.
  await Promise.all(selectedIds().map(ensureRig));
}
function renderQuickCharacters() {
  $('#quickChars').innerHTML = CHARACTERS.map((c, ci) => `<button class="pic ${cfg.seats1[0].char === ci ? 'on' : ''}" data-quick-char="${ci}" aria-pressed="${cfg.seats1[0].char === ci}"><img src="${c.portrait}" alt=""><span>${c.name}</span></button>`).join('');
}
function soloPreset(control) {
  cfg.count = 1; cfg.format = '1v1'; cfg.control = control; cfg.ai = 'kolay'; cfg.goals = 3;
  cfg.seats1.forEach((s, i) => s.human = i === 0);
  buildMenu(); placeCharacters();
}
$('#quickBtn').addEventListener('click', () => {
  lesson.active = false; cup.active = false; hide('#lesson'); soloPreset('kolay'); startMatch();
});

const lesson = { active: false, step: 0, amount: 0, done: false };
function renderLesson() {
  $('#lessonStep').textContent = t('lesson.step', { n: lesson.step + 1 });
  $('#lessonTitle').textContent = t('lesson.titles')[lesson.step];
  $('#lessonHint').textContent = t(isTouch ? 'lesson.touch' : 'lesson.keys')[lesson.step];
  $('#lessonFeedback').textContent = lesson.done ? t('lesson.done') : t('lesson.yourTurn');
  $('#lessonNext').disabled = !lesson.done;
  $('#lessonNext').textContent = lesson.step === 2 ? t('lesson.toMatch') : t('lesson.next');
}

// Maç sonu başlığı (dil değişince de yeniden yazılır)
function renderOverTitle() {
  if (game.winner === undefined) return;
  const w = game.winner;
  $('#overTitle').innerHTML = t('over.won', { team: `<span style="color:${TEAM_CSS[w]}">${teamFull(w)}</span>` });
  $('#overSub').textContent = game.resultNote ? t(game.resultNote.key, game.resultNote.vars) : '';
  $('#againBtn').textContent = t(cup.active && cup.round === 0 && w === 0 ? 'cup.toFinal' : 'over.again');
}

// Dil seçimi: menüde 🇹🇷 / 🇬🇧 düğmeleri; değişince ekrandaki bütün metinler yenilenir
langButtons($('#langs'));
window.addEventListener('langchange', () => {
  buildMenu();
  renderQuickCharacters();
  renderLegend();
  if (['play', 'kickoff', 'goal'].includes(game.state)) updateTouch();
  if (lesson.active) renderLesson();
  if (game.state === 'over') renderOverTitle();
  if (cup.active) $('#cupBadge').textContent = t(cup.round === 0 ? 'cup.semi' : 'cup.final');
  if (phys.ball && phys.ball.type !== 'normal') $('#ballBadge').textContent = t(`ball.${phys.ball.type}`);
  refreshArcadeBoard();
});
applyI18n();
function observeLesson() {
  if (!lesson.active || lesson.done || game.state !== 'play') return;
  const groups = ctl[humanSeats()[0]].g;
  if (lesson.step === 0) lesson.amount += groups.reduce((n, c) => n + Math.abs(c.dy), 0);
  if (lesson.step === 1 && groups.some((c) => c.kick || c.spin)) lesson.amount = 2;
  if (lesson.step === 2 && groups.some((c) => c.lift)) lesson.amount = 2;
  if (lesson.amount >= 1) { lesson.done = true; renderLesson(); }
}
async function beginLesson() {
  if (starting) return;
  cup.active = false;
  soloPreset('normal');
  lesson.active = true; lesson.step = 0; lesson.amount = 0; lesson.done = false;
  hide('#lesson');
  await startMatch();
  if (game.state === 'kickoff') {
    game.ais = game.ais.map(() => null);
    show('#lesson'); renderLesson();
  } else lesson.active = false;
}
$('#learnBtn').addEventListener('click', beginLesson);
$('#helpBtn').addEventListener('click', () => { toMenu(); beginLesson(); });
$('#lessonNext').addEventListener('click', () => {
  if (!lesson.done) return;
  clearInputs();
  if (lesson.step === 2) { lesson.active = false; hide('#lesson'); startMatch(); return; }
  lesson.step++; lesson.amount = 0; lesson.done = false; renderLesson();
});
$('#lessonSkip').addEventListener('click', toMenu);
buildMenu();
refreshArcadeBoard();
placeCharacters();
ensureSelectedCharacters().catch(() => {});

function setAutoKick(v, announce = false) {
  cfg.autoKick = v;
  try { localStorage.setItem('nidu-autokick', v ? '1' : '0'); } catch {}
  saveCfg();
  buildMenu();
  renderLegend();
  if (typeof updateTouch === 'function') updateTouch();
  if (announce && ['play', 'kickoff', 'goal'].includes(game.state)) flash(t(v ? 'msg.kickAuto' : 'msg.kickManual'), 1.4, 'small');
}

// Kolay kontrol: top bir figürün önüne (vuruş yönünde) gelince o çubuk kendiliğinden vurur
function autoKick(rods) {
  const b = phys.ball;
  if (!b) return;
  for (const r of rods) {
    const ahead = (b.x - r.x) * r.dir;
    if (ahead < -0.1 || ahead > 1.9) continue;
    if (r.figs.some((f) => Math.abs(b.y - (f + r.pos)) < 0.9)) phys.kickRods([r]);
  }
}

// ---------- Çevrimiçi oyun (davet kodu) ----------
// Ev sahibi oyunu kendi tarayıcısında oynatır (fizik + yapay zekâ), saniyede 30 kez durumu yollar.
// Misafirler yalnız tuşlarını yollar; ev sahibinden gelen top/çubuk/skor durumunu çizer.
// Slotlar: 0 = ev sahibi, 1..3 = misafirler. Koltuk eşlemesi: 2 kişilik oda 1'e 1, 4 kişilik oda 2'ye 2.
const SLOT_SEAT_2V2 = [1, 2, 0, 3]; // ev sahibi Pembe forvet, 1. misafir Mavi forvet, 2. Pembe defans, 3. Mavi defans
const r2 = (v) => Math.round(v * 100) / 100;

function netStatus(text, err = false) {
  const el = $('#netStatus');
  el.textContent = text || '';
  el.classList.toggle('err', !!err);
}

function myQuickChar() { return cfg.seats1[0].char; }

function renderLobby() {
  const inRoom = !!net.room;
  $('#netStart').classList.toggle('hidden', inRoom);
  $('#lobby').classList.toggle('hidden', !inRoom);
  if (!inRoom) return;
  $('#roomCode').textContent = net.room.code;
  const rows = [];
  for (let s = 0; s < net.max; s++) {
    const p = net.slots.get(s);
    const mine = s === net.room.slot;
    if (p) {
      const c = CHARACTERS[p.char] || CHARACTERS[0];
      const tag = mine ? t('net.you') : s === 0 ? t('net.host') : t('net.friend');
      rows.push(`<li style="--c:${c.color}"><img src="${c.portrait}" alt=""><b>${c.name}</b><small>${tag}</small></li>`);
    } else {
      rows.push(`<li style="--c:#555"><span>⏳</span><b>${t('net.free')}</b><small>${t('net.ai')}</small></li>`);
    }
  }
  $('#lobbyList').innerHTML = rows.join('');
  const host = net.role === 'host';
  $('#roomStart').classList.toggle('hidden', !host);
  $('#roomStart').disabled = !host || net.slots.size < 2;
  if (!net.inMatch) netStatus(host ? (net.slots.size < 2 ? t('net.waiting') : '') : t('net.waitHost'));
}

function hostBroadcastLobby() {
  if (net.role !== 'host') return;
  net.room.send({ t: 'lobby', max: net.max, list: [...net.slots].map(([slot, p]) => [slot, p.char]) });
}

async function openRoom(role, code, max = 2) {
  if (net.room) leaveRoom(true);
  netStatus(t('net.connecting'));
  net.role = role;
  net.max = max;
  net.slots = new Map();
  // eski/iptal edilmiş bağlantının mesajları yeni odaya karışmasın: yalnız güncel oda dinlenir
  const room = new NetRoom({ code, role, max,
    onMessage: (d) => { if (net.room === room) onNetMessage(d); },
    onClose: () => { if (net.room === room) onNetClosed(); } });
  net.room = room;
  try {
    await room.ready;
  } catch (err) {
    room.close(); // zaman aşımı/hata: bağlantı sonradan kurulup görünmez koltuk tutmasın
    if (net.room === room) {
      net.room = null; net.role = null;
      restoreCfg();
      const key = `net.err.${err.message}`;
      netStatus(t(key) === key ? t('net.err.network') : t(key), true);
      // ev sahibi kodu tesadüfen doluysa yeni kodla bir kez daha dene
      if (role === 'host' && err.message === 'taken') return openRoom('host', newRoomCode(), max);
      renderLobby();
    }
    return;
  }
  if (role === 'host') {
    net.slots.set(0, { char: myQuickChar() });
  } else {
    room.send({ t: 'hello', char: myQuickChar() });
  }
  renderLobby();
  hostBroadcastLobby();
}

function backupCfg() { if (!net.cfgBackup) net.cfgBackup = JSON.parse(JSON.stringify(cfg)); }
function restoreCfg() {
  if (!net.cfgBackup) return;
  for (const k of Object.keys(net.cfgBackup)) cfg[k] = net.cfgBackup[k];
  net.cfgBackup = null;
  try { const a = localStorage.getItem('nidu-autokick'); if (a !== null) cfg.autoKick = a !== '0'; } catch { /* */ }
}

function leaveRoom(silent = false) {
  const wasIn = net.inMatch;
  if (net.room) net.room.close();
  net.room = null; net.role = null; net.inMatch = false; net.starting = false; net.menuOpen = false; net.hostAway = false;
  hide('#hostAway');
  net.slots = new Map(); net.seatOfSlot = new Map(); net.remote = new Set(); net.mySeat = null; net.snap = null;
  restoreCfg();
  $('#netBadge')?.remove();
  try { const u = new URL(location.href); if (u.searchParams.has('oda')) { u.searchParams.delete('oda'); history.replaceState(null, '', u); } } catch { /* */ }
  if (!silent) netStatus('');
  renderLobby();
  if (wasIn && game.state !== 'menu') toMenu();
}

function onNetClosed() {
  if (!net.room) return;
  const msg = net.role === 'guest' ? t('net.hostLeft') : t('net.err.network');
  leaveRoom(true);
  if (game.state !== 'menu') toMenu();
  $('#online').open = true;
  netStatus(msg, true);
}

function showNetBadge() {
  let b = $('#netBadge');
  if (!b) { b = document.createElement('div'); b.id = 'netBadge'; b.className = 'net-badge'; document.body.append(b); }
  b.textContent = `🌐 ${t('net.online')} · ${net.room.code}`;
}

// Ev sahibi: maçı kur, misafirlere bildir, başlat
function hostStart() {
  if (net.role !== 'host' || net.slots.size < 2) return;
  backupCfg();
  const ids = [...net.slots.keys()].sort();
  const used = new Set();
  const charFor = (want) => {
    let c = want;
    if (used.has(c)) c = CHARACTERS.findIndex((_, i) => !used.has(i));
    used.add(c);
    return c;
  };
  net.seatOfSlot = new Map();
  if (net.max === 2) {
    cfg.format = '1v1';
    cfg.seats1 = [{ char: 0, human: true }, { char: 1, human: false }];
    for (const s of ids) { const seat = s === 0 ? 0 : 1; net.seatOfSlot.set(s, seat); cfg.seats1[seat] = { char: charFor(net.slots.get(s).char), human: true }; }
    if (!net.seatOfSlot.has(1)) cfg.seats1[1] = { char: charFor(1), human: false };
  } else {
    cfg.format = '2v2';
    cfg.seats2 = [0, 1, 2, 3].map(() => null);
    for (const s of ids) { const seat = SLOT_SEAT_2V2[s]; net.seatOfSlot.set(s, seat); cfg.seats2[seat] = { char: charFor(net.slots.get(s).char), human: true }; }
    cfg.seats2 = cfg.seats2.map((v) => v || { char: charFor(0), human: false });
  }
  cfg.count = ids.length;
  net.remote = new Set([...net.seatOfSlot].filter(([s]) => s !== 0).map(([, seat]) => seat));
  net.mySeat = net.seatOfSlot.get(0);
  lesson.active = false; cup.active = false;
  net.room.send({
    t: 'start',
    cfg: { format: cfg.format, goals: cfg.goals, control: cfg.control, autoKick: cfg.autoKick, funBalls: cfg.funBalls, seats: seatsCfg() },
    map: [...net.seatOfSlot],
  });
  net.inMatch = true;
  net.starting = true;
  startMatch().finally(() => { net.starting = false; });
  showNetBadge();
}

// Ev sahibi: maç sürerken katılan oyuncuya koltuğunu ver (karakteri o koltuktaki karakter olur)
function joinMidMatch(slot) {
  const seat = net.max === 2 ? 1 : SLOT_SEAT_2V2[slot];
  if (seat === undefined || seat === net.mySeat || net.remote.has(seat) || !seatsCfg()[seat]) return;
  seatsCfg()[seat].human = true;
  game.ais[seat] = null;
  ctl[seat].g = [newGroupCtl(), newGroupCtl()];
  net.seatOfSlot.set(slot, seat);
  net.remote.add(seat);
  placeCharacters();
  const c = { format: cfg.format, goals: cfg.goals, control: cfg.control, autoKick: cfg.autoKick, funBalls: cfg.funBalls, seats: seatsCfg() };
  net.room.send({ t: 'start', to: slot, mid: true, cfg: c, map: [...net.seatOfSlot] });
  net.room.send({ t: 'seats', seats: seatsCfg(), map: [...net.seatOfSlot] });
  flash(t('net.joined'), 1.6, 'small');
}

// Ev sahibi sekmeden ayrılırsa (sekme değişti, pencere küçüldü, telefon ekranı kapandı) tarayıcı oyunu durdurur.
// Sessizce donmak yerine herkes için açık bir mola: misafirlere bildir, dönünce kaldığı yerden devam.
function netVisibility() {
  if (net.role !== 'host' || !net.inMatch) return;
  const away = document.hidden;
  if (away === net.hostAway) return;
  net.hostAway = away;
  game.paused = away;
  if (away) clearInputs();
  net.room?.send({ t: 'away', on: away });
  if (!away) flash(t('msg.ready'), 1.0, 'small');
}

// Ev sahibi: 30 Hz durum
function hostTick(dt) {
  if (net.role !== 'host' || !net.inMatch || !net.room.open || net.hostAway) return;
  net.sendT += dt;
  if (net.sendT < 1 / 30) return;
  net.sendT = 0;
  const b = phys.ball;
  net.room.send({
    t: 's',
    st: game.state,
    sc: game.score,
    b: b ? [r2(b.x), r2(b.y), r2(b.vx), r2(b.vy), b.type || 'normal'] : 0,
    r: table.rods.map((r) => [r2(r.pos), r2(r.angle)]),
    pi: holders.map((h) => h.pairIdx),
  });
}

// Misafir: kendi tuşlarını yolla (değişince ve en geç 0.25 sn'de bir)
function guestTick(dt) {
  if (!net.menuOpen) readInputs(dt);
  const g = ctl[net.mySeat]?.g;
  if (g && net.room?.open) {
    net.sendT += dt;
    const packed = g.map((c) => [r2(c.dy), c.kick ? 1 : 0, c.spin ? 1 : 0, c.lift ? 1 : 0]);
    const key = packed.map((p) => `${p[2]}${p[3]}`).join();
    const active = packed.some((p) => p[0] || p[1]);
    if ((active && net.sendT >= 1 / 30) || key !== net.lastKey || net.sendT > 0.25) {
      net.room.send({ t: 'in', g: packed });
      net.lastKey = key;
      net.sendT = 0;
      for (const c of g) { c.dy = 0; c.kick = false; }
    }
  }
  // gelen durumu yumuşakça uygula
  const s = net.snap;
  if (!s) return;
  const k = Math.min(1, dt * 18);
  table.rods.forEach((r, i) => {
    const v = s.r[i];
    if (!v) return;
    r.pos += (v[0] - r.pos) * k;
    r.angle += (v[1] - r.angle) * Math.min(1, dt * 30);
  });
  if (s.b) {
    const b = phys.ball;
    s.b[0] += s.b[2] * dt; s.b[1] += s.b[3] * dt; // iki paket arasında topu ileri tahmin et
    b.x += (s.b[0] - b.x) * Math.min(1, dt * 25);
    b.y += (s.b[1] - b.y) * Math.min(1, dt * 25);
    b.vx = s.b[2]; b.vy = s.b[3];
  }
}

function applySnapshot(d) {
  net.snap = d;
  if (game.state !== 'over') game.state = d.st === 'over' ? game.state : d.st;
  if (d.sc[0] !== game.score[0] || d.sc[1] !== game.score[1]) { game.score = [...d.sc]; renderBoard(); }
  if (d.b) {
    if (!phys.ball) phys.ball = { x: d.b[0], y: d.b[1], vx: d.b[2], vy: d.b[3], z: 0, type: d.b[4] };
    phys.ball.type = d.b[4];
  } else phys.ball = null;
  d.pi?.forEach((p, i) => { if (holders[i]) holders[i].pairIdx = p; });
}

function onNetMessage(d) {
  if (net.role === 'host') {
    if (d.t === 'join') return;
    if (d.t === 'leave') {
      net.slots.delete(d.slot);
      if (net.inMatch && net.seatOfSlot.has(d.slot)) {
        const seat = net.seatOfSlot.get(d.slot);
        net.seatOfSlot.delete(d.slot);
        net.remote.delete(seat);
        seatsCfg()[seat].human = false;
        game.ais[seat] = new SeatAI(seatsDef()[seat], cfg.ai);
        ctl[seat].g = [newGroupCtl(), newGroupCtl()];
        flash(t('net.left'), 2, 'small');
      }
      renderLobby(); hostBroadcastLobby();
      return;
    }
    if (d.f === undefined || !d.m) return;
    const from = d.f, m = d.m;
    if (m.t === 'hello') {
      const isNew = !net.slots.has(from);
      net.slots.set(from, { char: Math.max(0, Math.min(CHARACTERS.length - 1, m.char | 0)) });
      if (isNew && !net.inMatch) { sfx.chime([660, 880, 1320]); netStatus(t('net.joined')); }
      // maç sürerken gelen (geri dönen ya da yeni) oyuncu kendi koltuğunu yapay zekâdan devralır
      if (net.inMatch && !net.seatOfSlot.has(from)) joinMidMatch(from);
      renderLobby(); hostBroadcastLobby();
    } else if (m.t === 'in' && net.inMatch) {
      const seat = net.seatOfSlot.get(from);
      if (seat === undefined || !Array.isArray(m.g)) return;
      m.g.forEach((p, gi) => {
        const c = ctl[seat].g[gi];
        if (!c || !Array.isArray(p)) return;
        c.dy += Math.max(-3, Math.min(3, +p[0] || 0));
        if (p[1]) c.kick = true;
        c.spin = p[2] ? 1 : 0;
        c.lift = !!p[3];
        if (p[0] || p[1] || p[2] || p[3]) markActive(seat);
        if (cfg.format === '1v1' && cfg.control === 'normal' && (p[0] || p[1] || p[2] || p[3])) holders[seat].pairIdx = gi === 0 ? 1 : 0;
      });
    }
    return;
  }
  // misafir
  if (d.to !== undefined && d.to !== net.room.slot) return; // başka oyuncuya giden mesaj
  if (d.t === 'hostLeft') { onNetClosed(); return; }
  if (d.t === 'away') { $('#hostAway').classList.toggle('hidden', !d.on); return; }
  if (d.t === 'seats') {
    if (!net.inMatch) return;
    if (cfg.format === '1v1') cfg.seats1 = d.seats; else cfg.seats2 = d.seats;
    net.seatOfSlot = new Map(d.map);
    net.remote = new Set(seatsCfg().map((s, i) => (s.human && i !== net.mySeat ? i : -1)).filter((i) => i >= 0));
    placeCharacters();
    return;
  }
  if (d.t === 'lobby') {
    net.max = d.max;
    net.slots = new Map(d.list.map(([s, c]) => [s, { char: c }]));
    renderLobby();
  } else if (d.t === 'start') {
    const c = d.cfg;
    backupCfg();
    Object.assign(cfg, { format: c.format, goals: c.goals, control: c.control, autoKick: c.autoKick, funBalls: c.funBalls });
    if (c.format === '1v1') cfg.seats1 = c.seats; else cfg.seats2 = c.seats;
    net.seatOfSlot = new Map(d.map);
    net.mySeat = net.seatOfSlot.get(net.room.slot);
    net.remote = new Set(seatsCfg().map((s, i) => (s.human && i !== net.mySeat ? i : -1)).filter((i) => i >= 0));
    net.inMatch = true;
    net.snap = null;
    lesson.active = false; cup.active = false;
    net.allowStart = true;
    startMatch().finally(() => { net.allowStart = false; });
    showNetBadge();
  } else if (d.t === 's') {
    if (net.inMatch) applySnapshot(d);
  } else if (d.t === 'goal') {
    if (!net.inMatch) return;
    const pts = d.bt === 'gold' ? 2 : 1;
    game.score = [...d.sc];
    game.score[d.team] -= pts; // onGoal skoru kendisi artırır
    game.state = 'play';
    onGoal(d.team, d.bt);
  } else if (d.t === 'end') {
    if (!net.inMatch) return;
    game.score = [...d.sc];
    endMatch();
  } else if (d.t === 'e') {
    if (!net.inMatch) return;
    if (d.k === 'whistle') sfx.whistle();
    else if (d.k === 'ball') { $('#ballBadge').textContent = t(`ball.${d.bt}`); show('#ballBadge'); flash(t(`ball.${d.bt}`), 1.4, 'small'); }
    else onEvent(d.k, { rod: table.rods[d.ri], power: d.p, speed: d.sp });
  }
}

// Ev sahibi: olayları misafirlere yolla (ses, sevinç, yazılar onların ekranında da olsun)
function netEvent(obj) {
  if (net.role === 'host' && net.inMatch && net.room?.open) net.room.send(obj);
}

$('#online').addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  if (b.dataset.room) { sfx.softClick?.(); openRoom('host', newRoomCode(), +b.dataset.room); }
});
$('#joinBtn').addEventListener('click', () => {
  const code = cleanCode($('#joinCode').value);
  $('#joinCode').value = code;
  if (!validCode(code)) { netStatus(t('net.err.code'), true); return; }
  openRoom('guest', code);
});
$('#joinCode').addEventListener('input', (e) => { e.target.value = cleanCode(e.target.value); });
$('#joinCode').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); $('#joinBtn').click(); } });
$('#roomStart').addEventListener('click', hostStart);
$('#roomLeave').addEventListener('click', () => leaveRoom());
$('#copyLink').addEventListener('click', async () => {
  const link = inviteLink(net.room?.code || '');
  try { await navigator.clipboard.writeText(link); $('#copyLink').textContent = t('net.copied'); }
  catch { prompt('Link', link); }
  setTimeout(() => { $('#copyLink').textContent = t('net.copy'); }, 1800);
});
// Davet bağlantısıyla gelindiyse (…/futbol.html?oda=KOD) odaya kendiliğinden katıl
{
  const code = cleanCode(new URLSearchParams(location.search).get('oda'));
  if (validCode(code)) {
    $('#online').open = true;
    $('#joinCode').value = code;
    setTimeout(() => openRoom('guest', code), 300);
  }
}
window.addEventListener('langchange', () => { renderLobby(); if (net.room && net.inMatch) showNetBadge(); });
renderLobby();

function netSyncChar() {
  if (!net.room || net.inMatch) return;
  const c = cfg.seats1[0].char;
  if (net.role === 'host') {
    const me = net.slots.get(0);
    if (me && me.char !== c) { me.char = c; renderLobby(); hostBroadcastLobby(); }
  } else if (net.sentChar !== c && net.room.open) {
    net.sentChar = c;
    net.room.send({ t: 'hello', char: c });
  }
}

// ---------- Döngü ----------
const clock = new THREE.Clock();
const ballWorld = new THREE.Vector3();
function update(dt) {
  const def = seatsDef();
  if (!game.paused) {
    if (game.reactCool > 0) game.reactCool -= dt;
    if (game.chatCool > 0) game.chatCool -= dt;
    if (net.role === 'guest' && net.inMatch) {
      if (['play', 'kickoff', 'goal'].includes(game.state)) guestTick(dt);
    } else if (['play', 'kickoff', 'goal'].includes(game.state)) {
      if (!net.menuOpen) readInputs(dt); // çevrimiçi menü açıkken bu cihazın girdisi okunmaz
      def.forEach((seat, i) => {
        const rods = pairFor(i); // yalnız eldeki çubuklar oynar
        const ai = game.ais[i], helper = game.helpers[i];
        if (ai) {
          const r = ai.update(dt, phys, rods);
          phys.setRodsCursor(rods, r.y);
          phys.setRodsSpin(rods, r.spin || 0);
          if (r.kick) phys.kickRods(rods);
          if (r.surprised) react(i, 'surprised', 0.85);
          phys.setRodsLift(rods, false);
          for (const rd of rodsOfSeat(i)) if (!rods.includes(rd)) { rd.spin = 0; rd.lift = false; } // bırakılan çubuk dik durur
        } else if (cfg.control === 'kolay') {
          // kolay: hangi grubun tuşuna basılırsa basılsın bütün çubuklar birlikte kayar, vuruş kendiliğinden
          const all = rodsOfSeat(i);
          const dy = ctl[i].g.reduce((sum, c) => sum + c.dy, 0);
          if (dy) phys.moveRods(all, dy);
          phys.setRodsSpin(all, ctl[i].g.some((c) => c.spin) ? 1 : 0);
          phys.setRodsLift(all, false);
          // tercih: elle vuruş her zaman çalışır; otomatik vuruş açıksa ayrıca kendiliğinden vurur
          if (ctl[i].g.some((c) => c.kick)) phys.kickRods(all);
          if (cfg.autoKick && !lesson.active && isActive(i) && !ctl[i].g.some((c) => c.spin)) autoKick(all);
        } else if (cfg.control === 'akilli') {
          // akıllı: tek elle oynanır; tuşlar topa yakın çubuk çiftine odaklanır, çubukları asla YZ kaydırmaz
          const dy = ctl[i].g.reduce((sum, c) => sum + c.dy, 0);
          const spin = ctl[i].g.some((c) => c.spin) ? 1 : 0;
          const lift = ctl[i].g.some((c) => c.lift);
          const kick = ctl[i].g.some((c) => c.kick);
          if (dy) phys.moveRods(rods, dy);
          phys.setRodsSpin(rods, spin);
          phys.setRodsLift(rods, lift);
          if (kick) phys.kickRods(rods);
          if (cfg.autoKick && !lesson.active && isActive(i) && !spin && !lift) autoKick(rods);
          for (const rd of rodsOfSeat(i)) if (!rods.includes(rd)) { rd.spin = 0; rd.lift = false; }
        } else {
          controlGroups(i).forEach((g, gi) => {
            const c = ctl[i].g[gi];
            if (c.dy) phys.moveRods(g.rods, c.dy);
            phys.setRodsSpin(g.rods, c.spin);
            phys.setRodsLift(g.rods, c.lift);
            if (c.kick) phys.kickRods(g.rods);
            if (cfg.autoKick && !lesson.active && isActive(i) && !c.spin && !c.lift) autoKick(g.rods);
          });
        }
        for (const c of ctl[i].g) { c.dy = 0; c.kick = false; }
      });
      phys.step(dt);
    }
    if (net.role === 'guest' && net.inMatch) { /* zamanlayıcılar ev sahibinde */ }
    else if (game.state === 'kickoff') {
      game.timer -= dt;
      if (game.timer <= 0) {
        game.serveCount++;
        let bType = 'normal';
        if (cfg.funBalls && !lesson.active && game.serveCount > 1 && game.serveCount % 2 === 0) {
          const pool = ['gold', 'turbo', 'heavy'];
          bType = pool[Math.floor(Math.random() * pool.length)];
          $('#ballBadge').textContent = t(`ball.${bType}`);
          show('#ballBadge');
          flash(t(`ball.${bType}`), 1.4, 'small');
          netEvent({ t: 'e', k: 'ball', bt: bType });
        } else {
          hide('#ballBadge');
        }
        phys.serve(game.kickTo, bType);
        game.state = 'play';
      }
    } else if (game.state === 'goal') {
      game.timer -= dt;
      if (game.timer <= 0) {
        if (Math.max(...game.score) >= cfg.goals) endMatch();
        else kickoff(game.lastConceded);
      }
    }
  }
  hostTick(dt);
  for (const t of [0, 1]) game.goalFlash[t] = Math.max(0, game.goalFlash[t] - dt * 0.6);
  view.update(phys, game.paused ? 0 : dt, game.goalFlash);
  updateHolders(dt);
  if (flashTimer > 0) { flashTimer -= dt; if (flashTimer <= 0) $('#msg').style.opacity = 0; }
  $('#rotate').classList.toggle('show', false);

  if (phys.ball) ballWorld.set(phys.ball.x, 0.4, -phys.ball.y);
  else ballWorld.copy(camera.position);
  for (const rig of rigs.values()) {
    if (!rig.root.parent) continue;
    if (rig.vrm.lookAt) rig.vrm.lookAt.lookAt(ballWorld);
    rig.update(dt, ballWorld);
  }
}
function frame() {
  requestAnimationFrame(frame);
  update(Math.min(clock.getDelta(), 1 / 30));
  composer.render();
}
frame();

if (import.meta.env.DEV) {
  window.__futbol = { phys, game, cfg, table, ctl, camera, rigs, holders, renderer, scene, lesson, cup, sfx, net, music, startMatch, toMenu, onGoal, beginLesson, setPaused, setAutoKick, sendBall,
    setTouch: () => { isTouch = true; updateTouch(); renderLegend(); },
    tick: (n = 1, dt = 1 / 60) => { for (let i = 0; i < n; i++) update(dt); composer.render(); } };
  if (new URLSearchParams(location.search).has('touchPreview')) window.__futbol.setTouch();
  if (new URLSearchParams(location.search).has('integration')) import('../../tests/integration.js');
}
