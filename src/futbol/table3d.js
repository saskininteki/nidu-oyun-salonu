import * as THREE from 'three';
import { HL, HW, GOAL_HW, BALL_R } from './physics.js';

export const TEAM_COLORS = [0xff5fa2, 0x3fa9ff];
export const TEAM_CSS = ['#ff5fa2', '#3fa9ff'];
export const TEAM_NAMES = ['Pembe', 'Mavi'];
export const ROD_H = 2.0; // çubuğun yüzeyden yüksekliği
export const FLOOR_Y = -9;
export const WALL_OUT = HW + 0.8; // kenar duvarının dış yüzü
// tutacağın masa ortasına uzaklığı: en çok kayan çubukta (defans, 3.9) bile tutacak duvara girmesin
// Çubuklar kısaltıldı: her ikili (kale+defans / orta+forvet) kendi en büyük kayma payı kadar dışarı taşar.
export const GRIP_LEN = 1.8;
const gripZFor = (travel) => WALL_OUT + travel + GRIP_LEN / 2 + 0.1;
export const GRIP_Z = gripZFor(3.9); // en uzak tutacak (kamera sığdırma için)
const backRole = (role) => role === 'gk' || role === 'df';

const W = (x, y, h = 0) => new THREE.Vector3(x, h, -y);

function fieldTexture() {
  const c = document.createElement('canvas');
  c.width = 2048; c.height = 1200;
  const g = c.getContext('2d');
  const sx = c.width / (2 * HL), sy = c.height / (2 * HW);
  const P = (x, y) => [(x + HL) * sx, (HW - y) * sy];
  for (let i = 0; i < 12; i++) {
    g.fillStyle = i % 2 ? '#2f9e4f' : '#35ad57';
    g.fillRect((i * c.width) / 12, 0, c.width / 12 + 1, c.height);
  }
  g.strokeStyle = 'rgba(255,255,255,0.85)';
  g.lineWidth = 8;
  g.strokeRect(...P(-HL + 0.15, HW - 0.15), (2 * HL - 0.3) * sx, (2 * HW - 0.3) * sy);
  g.beginPath(); g.moveTo(...P(0, HW)); g.lineTo(...P(0, -HW)); g.stroke();
  g.beginPath(); g.arc(...P(0, 0), 2.6 * sx, 0, Math.PI * 2); g.stroke();
  g.fillStyle = '#fff'; g.beginPath(); g.arc(...P(0, 0), 10, 0, Math.PI * 2); g.fill();
  for (const s of [-1, 1]) {
    const [x0, y0] = P(s < 0 ? -HL : HL - 3.2, 4.3);
    g.strokeRect(x0, y0, 3.2 * sx, 8.6 * sy);
    const [x1, y1] = P(s < 0 ? -HL : HL - 1.3, 2.9);
    g.strokeRect(x1, y1, 1.3 * sx, 5.8 * sy);
    g.beginPath(); g.arc(...P(s * (HL - 2.2), 0), 9, 0, Math.PI * 2); g.fill();
  }
  // orta yuvarlakta yazı
  g.save();
  g.translate(...P(0, 0));
  g.textAlign = 'center';
  g.fillStyle = 'rgba(255,255,255,0.22)';
  g.font = 'bold 64px "Baloo 2", "Trebuchet MS", sans-serif';
  g.fillText('NiDu', 0, 22);
  g.restore();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

function ballTexture() {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 128;
  const g = c.getContext('2d');
  g.fillStyle = '#fbfbf7'; g.fillRect(0, 0, 256, 128);
  g.fillStyle = '#222';
  for (const [x, y] of [[32, 64], [96, 30], [96, 98], [160, 64], [224, 30], [224, 98], [0, 10], [256, 10], [128, 0], [128, 128]]) {
    g.beginPath();
    for (let i = 0; i < 5; i++) { const a = (i / 5) * Math.PI * 2 - Math.PI / 2; g.lineTo(x + Math.cos(a) * 15, y + Math.sin(a) * 15); }
    g.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function labelSprite(text, color) {
  const c = document.createElement('canvas');
  c.width = 512; c.height = 128;
  const g = c.getContext('2d');
  g.font = 'bold 64px "Baloo 2", "Trebuchet MS", sans-serif';
  const w = Math.min(500, g.measureText(text).width + 70);
  g.fillStyle = color;
  g.beginPath(); g.roundRect((512 - w) / 2, 14, w, 100, 50); g.fill();
  g.fillStyle = '#fff';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(text, 256, 68);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true }));
  s.scale.set(4.4, 1.1, 1);
  s.renderOrder = 10;
  return s;
}

export class FoosTable3D {
  constructor(scene, table) {
    this.T = table;
    this.group = new THREE.Group();
    scene.add(this.group);
    this.hairMats = new Map(); // "team-role" -> materyaller
    this.build();
  }

  build() {
    const G = this.group;
    // Zemin (oyun alanı)
    const field = new THREE.Mesh(new THREE.PlaneGeometry(2 * HL, 2 * HW), new THREE.MeshStandardMaterial({ map: fieldTexture(), roughness: 0.85 }));
    field.rotation.x = -Math.PI / 2;
    field.receiveShadow = true;
    G.add(field);

    // Kabin
    const wood = new THREE.MeshStandardMaterial({ color: 0x5b3a8c, roughness: 0.55, metalness: 0.15 });
    const trim = new THREE.MeshStandardMaterial({ color: 0xffd166, roughness: 0.35, metalness: 0.6 });
    const body = new THREE.Mesh(new THREE.BoxGeometry(2 * HL + 4.4, 4, 2 * HW + 1.6), wood);
    body.position.set(0, -2.05, 0);
    body.receiveShadow = true;
    G.add(body);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(1.4, -FLOOR_Y - 4, 1.4), wood);
      leg.position.set(sx * (HL + 1.2), (FLOOR_Y - 4) / 2, sz * (HW - 0.2));
      leg.castShadow = true;
      G.add(leg);
    }
    // Kenar duvarları
    const wallH = 1.6;
    const box = (w, h, d, x, y, z, m = wood) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(x, y, z); o.castShadow = true; o.receiveShadow = true; G.add(o); return o; };
    for (const s of [-1, 1]) {
      box(2 * HL + 4.4, wallH, 0.8, 0, wallH / 2, s * (HW + 0.4));
      box(2 * HL + 4.4, 0.18, 0.9, 0, wallH + 0.09, s * (HW + 0.4), trim);
      // uç duvarlar (kale ağzı boş)
      const segLen = HW - GOAL_HW;
      for (const t of [-1, 1]) {
        box(2.2, wallH, segLen, s * (HL + 1.1), wallH / 2, t * (GOAL_HW + segLen / 2));
      }
      // köşe eğimleri
      for (const t of [-1, 1]) {
        const k = box(1.84, wallH * 0.7, 0.4, s * (HL - 0.6), wallH * 0.35, t * (HW - 0.6), wood);
        k.rotation.y = s * t * Math.PI / 4;
      }
      // kale
      const team = s < 0 ? 0 : 1;
      const col = new THREE.MeshStandardMaterial({ color: TEAM_COLORS[team], emissive: TEAM_COLORS[team], emissiveIntensity: 0.35, roughness: 0.4 });
      const gx = s * (HL + 0.9);
      const inner = new THREE.Mesh(new THREE.BoxGeometry(1.8, 1.3, 2 * GOAL_HW), new THREE.MeshStandardMaterial({ color: 0x14142a, roughness: 0.9, side: THREE.BackSide }));
      inner.position.set(gx, 0.65, 0);
      G.add(inner);
      box(0.3, 1.6, 0.3, s * HL, 0.8, GOAL_HW, col);
      box(0.3, 1.6, 0.3, s * HL, 0.8, -GOAL_HW, col);
      box(0.3, 0.3, 2 * GOAL_HW + 0.3, s * HL, 1.6, 0, col);
      this['goalMat' + team] = col;
    }

    // Çubuklar ve figürler
    const steel = new THREE.MeshStandardMaterial({ color: 0xdfe6f2, metalness: 0.95, roughness: 0.18 });
    const capMat = new THREE.MeshStandardMaterial({ color: 0x1b1b24, roughness: 0.8 });
    const skin = new THREE.MeshStandardMaterial({ color: 0xffd9bd, roughness: 0.6 });
    const shortsMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.6 });
    const shoeMat = new THREE.MeshStandardMaterial({ color: 0x222233, roughness: 0.5 });
    this.gripZ = new Map();
    for (const r of this.T.rods) {
      const mates = this.T.rods.filter((o) => o.team === r.team && backRole(o.role) === backRole(r.role));
      this.gripZ.set(r, gripZFor(Math.max(...mates.map((o) => o.travel))));
    }
    this.rodObjs = this.T.rods.map((r) => {
      const grp = new THREE.Group();
      grp.position.set(r.x, ROD_H, 0);
      // Çubuk boyu her çubuğun kayma payına göre: karşı uç, çubuk en çok kaysa bile duvarın dışında kalır
      // (eskiden bütün çubuklar aynı boydaydı; çok kayan defans çubuğunun ucu masanın içinde havada bitiyordu).
      const side = r.team === 0 ? 1 : -1; // her takımın tutacakları kendi tarafında
      // Teleskopik çubuk (gerçek masalardaki güvenli çubuklar gibi): karşı uç hep duvarın hemen dışında
      // durur, çubuk kaydıkça boyu değişir; böylece karşı tarafta uzun çubuk ucu sarkmaz. Boy update()'te.
      const gz = this.gripZ.get(r);
      const handleEnd = gz + GRIP_LEN / 2 - 0.1;
      const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 1, 12), steel);
      bar.rotation.x = Math.PI / 2;
      bar.castShadow = true;
      grp.add(bar);
      // karşı uçta küçük kauçuk tıpa (duvarın dış yüzünde sabit)
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.3, 14), capMat);
      cap.rotation.x = Math.PI / 2;
      grp.add(cap);
      const gripMat = new THREE.MeshStandardMaterial({ color: TEAM_COLORS[r.team], roughness: 0.5 });
      const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.32, GRIP_LEN, 16), gripMat);
      grip.rotation.x = Math.PI / 2;
      grip.position.z = -side * gz;
      grip.castShadow = true;
      grp.add(grip);
      const teamMat = new THREE.MeshStandardMaterial({ color: TEAM_COLORS[r.team], roughness: 0.45 });
      const key = `${r.team}-${r.role}`;
      if (!this.hairMats.has(key)) this.hairMats.set(key, new THREE.MeshStandardMaterial({ color: 0x8b5a2b, roughness: 0.5 }));
      const hairMat = this.hairMats.get(key);
      const figs = r.figs.map((base) => {
        const pivot = new THREE.Group();
        pivot.position.z = -base;
        // figür: çubuğa asılı küçük oyuncu
        const torso = new THREE.Mesh(new THREE.BoxGeometry(0.75, 1.0, 0.55), teamMat);
        torso.position.y = -0.25;
        const head = new THREE.Mesh(new THREE.SphereGeometry(0.36, 16, 12), skin);
        head.position.y = 0.55;
        const hair = new THREE.Mesh(new THREE.SphereGeometry(0.38, 16, 8, 0, Math.PI * 2, 0, Math.PI * 0.55), hairMat);
        hair.position.y = 0.6;
        hair.rotation.z = r.dir * 0.25;
        const shorts = new THREE.Mesh(new THREE.BoxGeometry(0.78, 0.35, 0.6), shortsMat);
        shorts.position.y = -0.9;
        const legs = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.75, 0.45), skin);
        legs.position.y = -1.4;
        const foot = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.3, 0.6), shoeMat);
        foot.position.set(r.dir * 0.12, -1.8, 0);
        for (const m of [torso, head, hair, shorts, legs, foot]) { m.castShadow = true; pivot.add(m); }
        grp.add(pivot);
        return pivot;
      });
      G.add(grp);
      return { grp, figs, bar, cap, side, handleEnd };
    });
    this.syncRods();

    // Top (sürpriz top türüne göre görünüm değişir)
    this.ballTex = ballTexture();
    this.ballMat = new THREE.MeshStandardMaterial({ map: this.ballTex, roughness: 0.35, metalness: 0.05 });
    this.ball = new THREE.Mesh(new THREE.SphereGeometry(BALL_R, 32, 20), this.ballMat);
    this.ball.castShadow = true;
    this.lastBallType = 'normal';
    G.add(this.ball);

    // Golde karakter renginde 3B konfeti (ışık eklemeden, sade MeshBasicMaterial parçacıkları)
    this.confetti = [];
    const cGeo = new THREE.PlaneGeometry(0.42, 0.24);
    for (let i = 0; i < 42; i++) {
      const m = new THREE.Mesh(cGeo, new THREE.MeshBasicMaterial({ color: 0xffd166, side: THREE.DoubleSide, transparent: true, opacity: 1 }));
      m.visible = false;
      G.add(m);
      this.confetti.push({ m, vx: 0, vy: 0, vz: 0, rx: 0, ry: 0, life: 0, maxLife: 1 });
    }

    // Oyuncu çizgisi (normal kontrolde figürlerin hizalandığı yer)
    this.cursors = [0, 1].map((t) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(2 * HL, 0.22),
        new THREE.MeshBasicMaterial({ color: TEAM_COLORS[t], transparent: true, opacity: 0.55, depthWrite: false }));
      m.rotation.x = -Math.PI / 2;
      m.position.y = 0.03;
      m.visible = false;
      G.add(m);
      return m;
    });
  }

  setHair(team, roles, color) {
    for (const role of roles) {
      const m = this.hairMats.get(`${team}-${role}`);
      if (m) m.color.set(color);
    }
  }

  setCursor(team, y, visible) {
    const c = this.cursors[team];
    c.visible = visible;
    c.position.z = -y;
  }

  // tutacağın dünya konumu (karakterin eli buraya gider)
  handleWorld(r, out = new THREE.Vector3()) {
    const side = r.team === 0 ? 1 : -1;
    return out.set(r.x, ROD_H, -side * (this.gripZ.get(r) + 0.35) - r.pos);
  }

  // Gol atan karakterin renginde konfeti patlat
  burstConfetti(team, charColor) {
    const gx = (team === 0 ? HL : -HL) * 0.92;
    const palette = [charColor, TEAM_CSS[team], '#ffd166', '#ffffff'];
    for (const p of this.confetti) {
      p.m.visible = true;
      p.m.material.color.set(palette[(Math.random() * palette.length) | 0]);
      p.m.material.opacity = 1;
      p.m.position.set(gx + (Math.random() - 0.5) * 2.2, 1.4 + Math.random() * 1.4, (Math.random() - 0.5) * 4.2);
      p.m.rotation.set(Math.random() * 6, Math.random() * 6, Math.random() * 6);
      p.vx = (team === 0 ? -1 : 1) * (2 + Math.random() * 6) + (Math.random() - 0.5) * 4;
      p.vy = 5 + Math.random() * 7;
      p.vz = (Math.random() - 0.5) * 9;
      p.rx = (Math.random() - 0.5) * 10;
      p.ry = (Math.random() - 0.5) * 10;
      p.maxLife = 1.7 + Math.random() * 1.0;
      p.life = p.maxLife;
    }
  }

  _applyBallStyle(type) {
    const t = type || 'normal';
    if (this.lastBallType === t) return;
    this.lastBallType = t;
    const m = this.ballMat;
    if (t === 'gold') {
      m.map = null; m.color.set(0xffd75e); m.emissive.set(0xffaa00); m.emissiveIntensity = 0.45; m.metalness = 0.7; m.roughness = 0.2;
    } else if (t === 'turbo') {
      m.map = null; m.color.set(0x3ee8ff); m.emissive.set(0x00c8ff); m.emissiveIntensity = 0.55; m.metalness = 0.25; m.roughness = 0.25;
    } else if (t === 'heavy') {
      m.map = null; m.color.set(0xb07cff); m.emissive.set(0x6c2bd9); m.emissiveIntensity = 0.3; m.metalness = 0.6; m.roughness = 0.4;
    } else {
      m.map = this.ballTex; m.color.set(0xffffff); m.emissive.set(0x000000); m.emissiveIntensity = 0; m.metalness = 0.05; m.roughness = 0.35;
    }
    m.needsUpdate = true;
  }

  syncRods() {
    this.T.rods.forEach((r, i) => {
      const o = this.rodObjs[i];
      o.grp.position.z = -r.pos;
      // karşı uç dünyada sabit: yerel z = side*(WALL_OUT+0.15) + pos
      const far = o.side * (WALL_OUT + 0.15) + r.pos, near = -o.side * o.handleEnd;
      o.bar.scale.y = Math.abs(far - near);
      o.bar.position.z = (far + near) / 2;
      o.cap.position.z = far - o.side * 0.1;
      for (const p of o.figs) p.rotation.z = r.dir * r.angle;
    });
  }

  update(phys, dt, goalFlash) {
    this.syncRods();
    const b = phys.ball;
    this.ball.visible = !!b;
    if (b) {
      this._applyBallStyle(b.type);
      this.ball.position.copy(W(b.x, b.y, BALL_R));
      this.ball.rotation.z -= (b.vx * dt) / BALL_R;
      this.ball.rotation.x -= (b.vy * dt) / BALL_R;
    }
    for (const p of this.confetti) {
      if (p.life <= 0) continue;
      p.life -= dt;
      if (p.life <= 0) { p.m.visible = false; continue; }
      p.vy -= 11 * dt;
      p.m.position.x += p.vx * dt;
      p.m.position.y += p.vy * dt;
      p.m.position.z += p.vz * dt;
      p.m.rotation.x += p.rx * dt;
      p.m.rotation.y += p.ry * dt;
      p.m.material.opacity = Math.min(1, p.life / (p.maxLife * 0.4));
    }
    for (const t of [0, 1]) this['goalMat' + t].emissiveIntensity = 0.35 + (goalFlash[t] || 0) * 3;
  }
}
