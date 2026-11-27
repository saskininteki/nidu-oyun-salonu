import * as THREE from 'three';

// Oyun salonu: halı, duvarlar, neon tabela, atari makineleri, pelüş makinesi, skor panosu.
// Kamera masanın Pembe kale tarafından (-x) bakar; arka duvar +x'te, yan duvarlar ±z'de.

const ROOM = { x0: -80, x1: 62, z: 56, h: 60 };

function canvasTex(w, h, draw, repeat = null) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(...repeat); }
  return t;
}

let seed = 11;
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const NEON = ['#ff4fb8', '#3ee8ff', '#ffe14d', '#7dff6b', '#b07cff', '#ff8a3d'];

// Oyun salonu halısı: koyu zemin üstünde neon şekiller
function carpet(g, w, h) {
  g.fillStyle = '#120c26'; g.fillRect(0, 0, w, h);
  g.globalAlpha = 0.45;
  for (let i = 0; i < 22; i++) {
    const x = rnd() * w, y = rnd() * h, s = 8 + rnd() * 14, col = NEON[(rnd() * NEON.length) | 0];
    g.strokeStyle = col; g.fillStyle = col; g.lineWidth = 3;
    g.save(); g.translate(x, y); g.rotate(rnd() * Math.PI * 2);
    const k = (rnd() * 4) | 0;
    g.beginPath();
    if (k === 0) { g.moveTo(-s, s); g.lineTo(0, -s); g.lineTo(s, s); g.closePath(); g.stroke(); }
    else if (k === 1) { g.arc(0, 0, s * 0.6, 0, Math.PI * 2); g.stroke(); }
    else if (k === 2) { g.moveTo(-s, 0); for (let j = 1; j <= 4; j++) g.lineTo(-s + (j * s) / 2, j % 2 ? -s / 2 : s / 2); g.stroke(); }
    else { g.arc(0, 0, 4, 0, Math.PI * 2); g.fill(); }
    g.restore();
  }
  g.globalAlpha = 1;
}

function wallPaint(g, w, h) {
  const grd = g.createLinearGradient(0, 0, 0, h);
  grd.addColorStop(0, '#1a1036'); grd.addColorStop(1, '#2b1650');
  g.fillStyle = grd; g.fillRect(0, 0, w, h);
  g.fillStyle = 'rgba(255,255,255,0.035)';
  for (let x = 0; x < w; x += 64) g.fillRect(x, 0, 28, h);
}

function neonText(text, sub, color, w = 2048, h = 512) {
  return canvasTex(w, h, (g) => {
    g.clearRect(0, 0, w, h);
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.font = `bold ${sub ? 190 : 230}px "Baloo 2", "Trebuchet MS", sans-serif`;
    for (const [blur, alpha] of [[60, 1], [25, 1], [0, 1]]) {
      g.shadowColor = color; g.shadowBlur = blur; g.globalAlpha = alpha;
      g.fillStyle = blur ? color : '#ffffff';
      g.fillText(text, w / 2, sub ? h * 0.38 : h / 2);
    }
    if (sub) {
      g.font = 'bold 110px "Baloo 2", "Trebuchet MS", sans-serif';
      g.shadowColor = '#3ee8ff'; g.shadowBlur = 30; g.fillStyle = '#dffbff';
      g.fillText(sub, w / 2, h * 0.8);
    }
  });
}

// Atari ekranları (genel oyun sahneleri)
const SCREENS = [
  ['UZAY', (g, w, h) => {
    g.fillStyle = '#050816'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 80; i++) { g.fillStyle = `rgba(255,255,255,${rnd()})`; g.fillRect(rnd() * w, rnd() * h, 2, 2); }
    g.fillStyle = '#3ee8ff';
    g.beginPath(); g.moveTo(w / 2, h * 0.72); g.lineTo(w / 2 - 22, h * 0.88); g.lineTo(w / 2 + 22, h * 0.88); g.fill();
    for (let r = 0; r < 3; r++) for (let c = 0; c < 6; c++) {
      g.fillStyle = ['#ff4fb8', '#ffe14d', '#7dff6b'][r];
      g.fillRect(30 + c * 36, 30 + r * 30, 22, 14);
    }
    g.fillStyle = '#fff'; g.fillRect(w / 2 - 1, h * 0.5, 3, 16);
  }],
  ['YARIŞ', (g, w, h) => {
    g.fillStyle = '#2b8a3e'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#444'; g.beginPath(); g.moveTo(w * 0.42, 0); g.lineTo(w * 0.58, 0); g.lineTo(w * 0.95, h); g.lineTo(w * 0.05, h); g.fill();
    g.fillStyle = '#fff'; for (let i = 0; i < 6; i++) g.fillRect(w / 2 - 3, i * 44 + 10, 6, 22);
    g.fillStyle = '#ff4fb8'; g.fillRect(w * 0.55, h * 0.72, 34, 50);
    g.fillStyle = '#3ee8ff'; g.fillRect(w * 0.38, h * 0.4, 26, 36);
  }],
  ['BLOK', (g, w, h) => {
    g.fillStyle = '#0b0b24'; g.fillRect(0, 0, w, h);
    const s = 20;
    for (let y = 0; y < 6; y++) for (let x = 0; x < 12; x++) {
      if (rnd() < 0.8) { g.fillStyle = NEON[(rnd() * NEON.length) | 0]; g.fillRect(8 + x * s, h - 10 - (y + 1) * s, s - 2, s - 2); }
    }
    g.fillStyle = '#b07cff'; g.fillRect(100, 40, s - 2, s - 2); g.fillRect(100 + s, 40, s - 2, s - 2); g.fillRect(100 + s, 40 + s, s - 2, s - 2);
  }],
  ['LABİRENT', (g, w, h) => {
    g.fillStyle = '#000'; g.fillRect(0, 0, w, h);
    g.strokeStyle = '#3b6bff'; g.lineWidth = 6;
    for (let i = 0; i < 9; i++) { g.strokeRect(14 + rnd() * (w - 80), 14 + rnd() * (h - 80), 30 + rnd() * 60, 20 + rnd() * 40); }
    g.fillStyle = '#ffe14d'; for (let i = 0; i < 40; i++) g.fillRect(10 + (i % 10) * 24, 20 + ((i / 10) | 0) * 60, 4, 4);
    g.beginPath(); g.arc(w * 0.3, h * 0.5, 14, 0.3, Math.PI * 2 - 0.3); g.lineTo(w * 0.3, h * 0.5); g.fill();
  }],
  ['TOP', (g, w, h) => {
    g.fillStyle = '#101030'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#fff'; g.fillRect(16, h * 0.4, 8, 50); g.fillRect(w - 24, h * 0.3, 8, 50);
    for (let y = 0; y < h; y += 20) g.fillRect(w / 2 - 2, y, 4, 10);
    g.beginPath(); g.arc(w * 0.62, h * 0.45, 7, 0, Math.PI * 2); g.fill();
    g.font = 'bold 40px monospace'; g.fillText('3', w * 0.3, 50); g.fillText('2', w * 0.62, 50);
  }],
  ['DANS', (g, w, h) => {
    g.fillStyle = '#1a0630'; g.fillRect(0, 0, w, h);
    const arrows = ['←', '↓', '↑', '→'];
    g.font = 'bold 44px sans-serif'; g.textAlign = 'center';
    for (let i = 0; i < 4; i++) { g.fillStyle = NEON[i]; g.fillText(arrows[i], 40 + i * 58, 54); g.fillText(arrows[(i + 2) % 4], 40 + i * 58, 150 + (i % 2) * 40); }
  }],
];

function cabinet(color, screenIdx) {
  const grp = new THREE.Group();
  grp.userData.cabinet = color;
  const body = new THREE.MeshStandardMaterial({ color, roughness: 0.55, metalness: 0.15 });
  const black = new THREE.MeshStandardMaterial({ color: 0x111118, roughness: 0.6 });
  const [title, draw] = SCREENS[screenIdx % SCREENS.length];
  const box = (w, h, d, x, y, z, m) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(x, y, z); o.castShadow = true; o.receiveShadow = true; grp.add(o); return o; };
  // yan paneller ve gövde (cihazın önü +z)
  box(0.5, 20, 7.5, -4, 10, 0, body);
  box(0.5, 20, 7.5, 4, 10, 0, body);
  box(7.6, 9, 6.5, 0, 4.5, -0.4, black);
  box(7.6, 9, 4, 0, 15.5, -1.6, black);
  // kumanda paneli
  const panel = box(7.6, 0.8, 3.2, 0, 9.4, 2.2, body);
  panel.rotation.x = 0.25;
  const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 1.2, 8), black);
  stick.position.set(-1.8, 10.3, 2.3); grp.add(stick);
  const knob = new THREE.Mesh(new THREE.SphereGeometry(0.42, 12, 10), new THREE.MeshStandardMaterial({ color: 0xff3b3b, roughness: 0.3 }));
  knob.position.set(-1.8, 10.9, 2.3); grp.add(knob);
  NEON.slice(0, 3).forEach((c, i) => {
    const btn = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.34, 0.3, 14), new THREE.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: 0.6 }));
    btn.position.set(0.6 + i * 1.1, 10.05, 2.5 - i * 0.15); grp.add(btn);
  });
  // ekran (parlayan)
  const scr = new THREE.Mesh(new THREE.PlaneGeometry(6.2, 5.2), new THREE.MeshBasicMaterial({ map: canvasTex(256, 220, draw) }));
  scr.position.set(0, 14.2, 0.5);
  scr.rotation.x = -0.18;
  grp.add(scr);
  // başlık panosu
  const marquee = new THREE.Mesh(new THREE.PlaneGeometry(7.4, 2.2), new THREE.MeshBasicMaterial({
    map: canvasTex(512, 152, (g, w, h) => {
      g.fillStyle = '#120a26'; g.fillRect(0, 0, w, h);
      g.textAlign = 'center'; g.textBaseline = 'middle';
      g.font = 'bold 96px "Baloo 2", "Trebuchet MS", sans-serif';
      g.shadowColor = `#${new THREE.Color(color).getHexString()}`; g.shadowBlur = 24;
      g.fillStyle = '#fff'; g.fillText(title, w / 2, h / 2 + 6);
    }),
  }));
  marquee.position.set(0, 18.8, 0.3);
  grp.add(marquee);
  box(7.6, 0.6, 7.5, 0, 20.1, 0, body);
  return grp;
}

function clawMachine() {
  const grp = new THREE.Group();
  const frame = new THREE.MeshStandardMaterial({ color: 0xff4fb8, roughness: 0.4, metalness: 0.3 });
  const base = new THREE.Mesh(new THREE.BoxGeometry(10, 8, 10), frame);
  base.position.y = 4; base.castShadow = true; grp.add(base);
  const glass = new THREE.Mesh(new THREE.BoxGeometry(9.6, 10, 9.6), new THREE.MeshPhysicalMaterial({ color: 0xffffff, transparent: true, opacity: 0.18, roughness: 0.05, transmission: 0.6 }));
  glass.position.y = 13; grp.add(glass);
  const top = new THREE.Mesh(new THREE.BoxGeometry(10, 2, 10), frame);
  top.position.y = 19; grp.add(top);
  for (let i = 0; i < 26; i++) {
    const c = NEON[i % NEON.length];
    const toy = new THREE.Mesh(new THREE.SphereGeometry(0.9 + rnd() * 0.5, 12, 10), new THREE.MeshStandardMaterial({ color: c, roughness: 0.8 }));
    toy.position.set((rnd() - 0.5) * 7.5, 8.9 + rnd() * 2.2, (rnd() - 0.5) * 7.5);
    grp.add(toy);
  }
  const claw = new THREE.Mesh(new THREE.ConeGeometry(0.9, 1.6, 6), new THREE.MeshStandardMaterial({ color: 0xdddddd, metalness: 0.9, roughness: 0.2 }));
  claw.position.y = 16; claw.rotation.x = Math.PI; grp.add(claw);
  return grp;
}

const DEFAULT_SCORES = [['1. DUNİ', '🏆 0'], ['2. MİNOLYA', '🏆 0'], ['3. NEAL', '🏆 0'], ['4. DUNİ 19', '🏆 0']];

function createScoreBoard() {
  const c = document.createElement('canvas');
  c.width = 768; c.height = 528;
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  const draw = (rows = DEFAULT_SCORES, title = 'EN YÜKSEK SKOR') => {
    const g = c.getContext('2d'), w = c.width, h = c.height;
    g.fillStyle = '#0a0a1c'; g.fillRect(0, 0, w, h);
    g.strokeStyle = '#ffe14d'; g.lineWidth = 10; g.strokeRect(10, 10, w - 20, h - 20);
    g.textAlign = 'center';
    g.font = 'bold 60px "Baloo 2", "Noto Sans KR", "Noto Sans JP", sans-serif';
    g.fillStyle = '#ffe14d'; g.shadowColor = '#ffe14d'; g.shadowBlur = 20;
    g.fillText(title, w / 2, 90);
    g.shadowBlur = 0;
    g.font = 'bold 46px monospace';
    rows.slice(0, 5).forEach(([n, s], i) => {
      g.fillStyle = NEON[i % NEON.length];
      g.textAlign = 'left'; g.fillText(n, 64, 175 + i * 72);
      g.textAlign = 'right'; g.fillText(s, w - 64, 175 + i * 72);
    });
    tex.needsUpdate = true;
  };
  draw();
  const mat = new THREE.MeshBasicMaterial({ map: tex });
  const makeMesh = () => new THREE.Mesh(new THREE.PlaneGeometry(16, 11), mat);
  return { makeMesh, draw };
}

export function buildArcade(scene, floorY) {
  const room = new THREE.Group();
  const W = ROOM.x1 - ROOM.x0, D = ROOM.z * 2;

  // halı
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(W, D),
    new THREE.MeshStandardMaterial({ map: canvasTex(512, 512, carpet, [W / 34, D / 34]), roughness: 0.95 }));
  floor.rotation.x = -Math.PI / 2;
  floor.position.set((ROOM.x0 + ROOM.x1) / 2, floorY, 0);
  floor.receiveShadow = true;
  room.add(floor);

  // duvarlar
  const wallMat = (rep) => new THREE.MeshStandardMaterial({ map: canvasTex(512, 512, wallPaint, rep), roughness: 0.9 });
  const back = new THREE.Mesh(new THREE.PlaneGeometry(D, ROOM.h), wallMat([D / 40, 1]));
  back.position.set(ROOM.x1, floorY + ROOM.h / 2, 0);
  back.rotation.y = -Math.PI / 2;
  back.receiveShadow = true;
  room.add(back);
  for (const s of [-1, 1]) {
    const side = new THREE.Mesh(new THREE.PlaneGeometry(W, ROOM.h), wallMat([W / 40, 1]));
    side.position.set((ROOM.x0 + ROOM.x1) / 2, floorY + ROOM.h / 2, s * ROOM.z);
    side.rotation.y = s > 0 ? Math.PI : 0;
    side.receiveShadow = true;
    room.add(side);
    // duvar dibinde neon şerit
    const strip = new THREE.Mesh(new THREE.BoxGeometry(W, 0.5, 0.5), new THREE.MeshBasicMaterial({ color: s > 0 ? 0x3ee8ff : 0xff4fb8 }));
    strip.position.set((ROOM.x0 + ROOM.x1) / 2, floorY + 0.6, s * (ROOM.z - 0.4));
    room.add(strip);
    const strip2 = strip.clone();
    strip2.position.y = floorY + 30;
    room.add(strip2);
  }
  const backStrip = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.5, D), new THREE.MeshBasicMaterial({ color: 0xffe14d }));
  backStrip.position.set(ROOM.x1 - 0.4, floorY + 0.6, 0);
  room.add(backStrip);

  // neon tabela
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(64, 16), new THREE.MeshBasicMaterial({ map: neonText('OYUN SALONU', 'NiDu Langırt', '#ff4fb8'), transparent: true }));
  sign.position.set(ROOM.x1 - 0.6, floorY + 37, 0);
  sign.rotation.y = -Math.PI / 2;
  room.add(sign);

  // atari makineleri: arka duvar boyunca ve yan duvarlarda
  const colors = [0xff4fb8, 0x3e7bff, 0xffb02e, 0x2ecc71, 0xb07cff, 0xff5a3d];
  let k = 0;
  for (const z of [-40, -28, 28, 40]) {
    const c = cabinet(colors[k % colors.length], k++);
    c.position.set(ROOM.x1 - 5, floorY, z);
    c.rotation.y = -Math.PI / 2;
    room.add(c);
  }
  for (const s of [-1, 1]) {
    for (const x of [-38, -24, 20, 34, 48]) {
      const c = cabinet(colors[k % colors.length], k++);
      c.position.set(x, floorY, s * (ROOM.z - 5));
      c.rotation.y = s > 0 ? Math.PI : 0;
      room.add(c);
    }
  }
  // pelüş makinesi ve skor panosu
  const claw = clawMachine();
  claw.position.set(ROOM.x1 - 8, floorY, -16);
  room.add(claw);
  const claw2 = clawMachine();
  claw2.position.set(ROOM.x1 - 8, floorY, 16);
  room.add(claw2);
  const sb = createScoreBoard();
  const board = sb.makeMesh();
  board.position.set(-8, floorY + 26, -ROOM.z + 0.3);
  room.add(board);
  const board2 = sb.makeMesh();
  board2.position.set(-8, floorY + 26, ROOM.z - 0.3);
  board2.rotation.y = Math.PI;
  room.add(board2);

  // makinelerin önüne yere düşen renkli parıltı (ışık değil, saydam leke: karakter gölgelendiricisini yormaz)
  const glowTex = canvasTex(128, 128, (g) => {
    const r = g.createRadialGradient(64, 64, 4, 64, 64, 64);
    r.addColorStop(0, 'rgba(255,255,255,0.9)'); r.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = r; g.fillRect(0, 0, 128, 128);
  });
  for (const c of room.children.filter((o) => o.userData.cabinet)) {
    const glow = new THREE.Mesh(new THREE.PlaneGeometry(14, 14), new THREE.MeshBasicMaterial({
      map: glowTex, color: c.userData.cabinet, transparent: true, opacity: 0.35, depthWrite: false, blending: THREE.AdditiveBlending,
    }));
    glow.rotation.x = -Math.PI / 2;
    const fwd = new THREE.Vector3(0, 0, 6).applyQuaternion(c.quaternion);
    glow.position.set(c.position.x + fwd.x, floorY + 0.05, c.position.z + fwd.z);
    room.add(glow);
  }

  // Oda arka planda kalsın: duvar, halı ve makineleri karart, ekran/neon parıltılarını kıs.
  // Böylece göz masaya ve karakterlere gider.
  const dimmed = new Set(); // aynı materyali paylaşan parçalar bir kez karartılsın
  room.traverse((o) => {
    if (!o.isMesh || dimmed.has(o.material)) return;
    const m = o.material;
    dimmed.add(m);
    if (m.isMeshStandardMaterial || m.isMeshPhysicalMaterial) {
      m.color.multiplyScalar(0.42);
      if (m.emissive) m.emissiveIntensity *= 0.4;
    } else if (m.isMeshBasicMaterial) {
      if (m.blending === THREE.AdditiveBlending) m.opacity *= 0.35; // yerdeki renkli lekeler
      else m.color.multiplyScalar(0.55); // ekranlar, tabela, neon şeritler
    }
  });

  // Masanın çevresinde sıcak bir ışık havuzu (zemine düşen lamba ışığı izlenimi)
  const pool = new THREE.Mesh(new THREE.CircleGeometry(30, 64), new THREE.MeshBasicMaterial({
    map: canvasTex(256, 256, (g) => {
      const r = g.createRadialGradient(128, 128, 10, 128, 128, 128);
      r.addColorStop(0, 'rgba(255,236,200,0.55)');
      r.addColorStop(0.6, 'rgba(255,220,170,0.22)');
      r.addColorStop(1, 'rgba(255,220,170,0)');
      g.fillStyle = r; g.fillRect(0, 0, 256, 256);
    }),
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  }));
  pool.rotation.x = -Math.PI / 2;
  pool.position.set(0, floorY + 0.08, 0);
  room.add(pool);

  scene.add(room);
  room.userData.updateScoreBoard = sb.draw;
  return room;
}
