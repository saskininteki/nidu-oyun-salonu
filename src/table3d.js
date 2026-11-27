import * as THREE from 'three';
import { BALL_R } from './physics.js';

// Fizik koordinatı (x, y) -> masa grubunun yerel 3B koordinatı
export const toLocal = (x, y, h = 0) => new THREE.Vector3(x - 10, h, 20 - y);
export const TILT = THREE.MathUtils.degToRad(6.5);

function playfieldTexture() {
  const c = document.createElement('canvas');
  c.width = 1024; c.height = 2150;
  const g = c.getContext('2d');
  const sx = c.width / 20, sy = c.height / 42;
  const P = (x, y) => [x * sx, c.height - (y + 2) * sy];

  const grd = g.createLinearGradient(0, 0, 0, c.height);
  grd.addColorStop(0, '#2b1a5e');
  grd.addColorStop(0.5, '#15235c');
  grd.addColorStop(1, '#0b1236');
  g.fillStyle = grd;
  g.fillRect(0, 0, c.width, c.height);

  // yıldızlar
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 260; i++) {
    g.fillStyle = `rgba(255,255,255,${0.15 + rnd() * 0.5})`;
    g.beginPath();
    g.arc(rnd() * c.width, rnd() * c.height, 1 + rnd() * 2.5, 0, Math.PI * 2);
    g.fill();
  }
  // tamponların çevresinde halkalar
  for (const [x, y] of [[5.9, 27.5], [12.7, 27.5], [9.3, 23.8]]) {
    const [px, py] = P(x, y);
    g.strokeStyle = 'rgba(255,180,255,0.35)';
    g.lineWidth = 6;
    g.beginPath(); g.arc(px, py, 2.1 * sx, 0, Math.PI * 2); g.stroke();
  }
  // orta yazı
  g.save();
  const [cx, cy] = P(9.3, 15);
  g.translate(cx, cy);
  g.textAlign = 'center';
  g.font = 'bold 120px "Baloo 2", "Trebuchet MS", sans-serif';
  g.shadowColor = '#ff6ad5'; g.shadowBlur = 30;
  g.fillStyle = '#ffd6f5';
  g.fillText('NiDu', 0, -40);
  g.shadowColor = '#5ee7ff';
  g.fillStyle = '#d6fbff';
  g.font = 'bold 84px "Baloo 2", "Trebuchet MS", sans-serif';
  g.fillText('PİNBOL', 0, 80);
  g.restore();
  // palete inen ok işaretleri
  g.fillStyle = 'rgba(255,230,120,0.55)';
  for (const [x, y, a] of [[3.2, 18, 0], [15.4, 21.5, 0], [9.3, 30.5, 0]]) {
    const [px, py] = P(x, y);
    g.save(); g.translate(px, py); g.rotate(a);
    g.beginPath(); g.moveTo(0, -40); g.lineTo(30, 10); g.lineTo(-30, 10); g.closePath(); g.fill();
    g.restore();
  }
  // fırlatma koridoru şeridi
  g.fillStyle = 'rgba(0,0,0,0.35)';
  g.fillRect(18.6 * sx, 0, 1.4 * sx, c.height);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

export class Table3D {
  constructor(scene, layout) {
    this.layout = layout;
    this.group = new THREE.Group();
    this.group.rotation.x = TILT;
    scene.add(this.group);
    this.build();
  }

  build() {
    const G = this.group;
    const L = this.layout;

    // Oyun alanı zemini
    const shape = new THREE.Shape();
    shape.moveTo(0, -2);
    shape.lineTo(20, -2);
    shape.lineTo(20, 30);
    shape.absarc(10, 30, 10, 0, Math.PI, false);
    shape.lineTo(0, -2);
    const geo = new THREE.ShapeGeometry(shape, 48);
    const pos = geo.attributes.position;
    const uv = geo.attributes.uv;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), y = pos.getY(i);
      uv.setXY(i, x / 20, (y + 2) / 42);
      pos.setXYZ(i, x - 10, 0, 20 - y);
    }
    geo.computeVertexNormals();
    const field = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map: playfieldTexture(), roughness: 0.55, metalness: 0.05, side: THREE.DoubleSide }));
    field.receiveShadow = true;
    G.add(field);

    // Kabin
    const wood = new THREE.MeshStandardMaterial({ color: 0x3a2350, roughness: 0.6, metalness: 0.2 });
    const base = new THREE.Mesh(new THREE.BoxGeometry(23, 3, 46), wood);
    base.position.set(0, -1.55, -1);
    G.add(base);
    const railMat = new THREE.MeshStandardMaterial({ color: 0x9a86d6, roughness: 0.4, metalness: 0.6 });
    for (const x of [-11, 11]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(1, 1.4, 46), railMat);
      rail.position.set(x, 0.55, -1);
      G.add(rail);
    }
    const front = new THREE.Mesh(new THREE.BoxGeometry(23, 1.4, 1), railMat);
    front.position.set(0, 0.55, 22.5);
    G.add(front);

    // Duvarlar
    const wallMat = new THREE.MeshStandardMaterial({ color: 0x8fe9ff, emissive: 0x2bb8ff, emissiveIntensity: 0.45, roughness: 0.3 });
    const postMat = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xff7ad9, emissiveIntensity: 0.8 });
    for (const s of L.segments) {
      if (!s.visual) continue;
      const len = Math.hypot(s.bx - s.ax, s.by - s.ay);
      const thick = Math.max(0.24, s.r * 2);
      const m = new THREE.Mesh(new THREE.BoxGeometry(len + thick * 0.6, s.height, thick), s.kind === 'gate' ? postMat : wallMat);
      const mid = toLocal((s.ax + s.bx) / 2, (s.ay + s.by) / 2, s.height / 2);
      m.position.copy(mid);
      m.rotation.y = Math.atan2(s.by - s.ay, s.bx - s.ax);
      m.castShadow = true;
      G.add(m);
      if (s.r > 0.2) {
        for (const [x, y] of [[s.ax, s.ay], [s.bx, s.by]]) {
          const cap = new THREE.Mesh(new THREE.CylinderGeometry(s.r, s.r, s.height + 0.05, 16), postMat);
          cap.position.copy(toLocal(x, y, s.height / 2));
          G.add(cap);
        }
      }
    }

    // Tamponlar
    this.bumperMeshes = L.bumpers.map((b, i) => {
      const grp = new THREE.Group();
      const colors = [0xff5fa2, 0x5ee7ff, 0xffd166];
      const body = new THREE.Mesh(new THREE.CylinderGeometry(b.r, b.r * 1.05, 0.9, 32),
        new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.3, metalness: 0.2 }));
      body.position.y = 0.45;
      body.castShadow = true;
      const capMat = new THREE.MeshStandardMaterial({ color: colors[i], emissive: colors[i], emissiveIntensity: 0.6, roughness: 0.25 });
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(b.r * 0.85, b.r * 0.95, 0.35, 32), capMat);
      cap.position.y = 1.05;
      const ring = new THREE.Mesh(new THREE.TorusGeometry(b.r * 1.05, 0.12, 10, 40), capMat);
      ring.rotation.x = Math.PI / 2;
      ring.position.y = 0.3;
      grp.add(body, cap, ring);
      grp.position.copy(toLocal(b.x, b.y));
      G.add(grp);
      return { grp, capMat, cap };
    });

    // Sapanlar
    this.slingMeshes = L.slings.map((sl) => {
      const sh = new THREE.Shape();
      sl.pts.forEach(([x, y], i) => (i ? sh.lineTo(x - 10, y - 20) : sh.moveTo(x - 10, y - 20)));
      sh.closePath();
      const g = new THREE.ExtrudeGeometry(sh, { depth: 0.8, bevelEnabled: true, bevelSize: 0.08, bevelThickness: 0.08, bevelSegments: 2 });
      g.rotateX(-Math.PI / 2); // şekil y'si -> -z ... (20 - y) eşlemesi için
      const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xff9a3c, emissiveIntensity: 0.5, roughness: 0.35 });
      const m = new THREE.Mesh(g, mat);
      m.castShadow = true;
      G.add(m);
      return { m, mat };
    });

    // Duvar hedefleri
    this.targetMeshes = L.targets.map((t) => {
      const mat = new THREE.MeshStandardMaterial({ color: 0xffe066, emissive: 0xffb000, emissiveIntensity: 0.2, roughness: 0.4 });
      const m = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.9, 1.5), mat);
      m.position.copy(toLocal(t.x, t.y, 0.45));
      m.castShadow = true;
      G.add(m);
      return { m, mat };
    });

    // Üst şerit ışıkları
    this.laneMeshes = L.lanes.map((ln) => {
      const mat = new THREE.MeshStandardMaterial({ color: 0x334, emissive: 0x7dff9b, emissiveIntensity: 0.05, transparent: true, opacity: 0.95 });
      const m = new THREE.Mesh(new THREE.CircleGeometry(0.6, 5), mat);
      m.rotation.x = -Math.PI / 2;
      m.rotation.z = Math.PI / 2;
      m.position.copy(toLocal(ln.x, ln.y - 0.3, 0.02));
      G.add(m);
      return { m, mat };
    });

    // Kepçe
    {
      const s = L.saucer;
      const mat = new THREE.MeshStandardMaterial({ color: 0x111122, emissive: 0xb07cff, emissiveIntensity: 0.4 });
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.75, 0.14, 10, 32), mat);
      ring.rotation.x = Math.PI / 2;
      ring.position.copy(toLocal(s.x, s.y, 0.08));
      const hole = new THREE.Mesh(new THREE.CircleGeometry(0.7, 24), new THREE.MeshBasicMaterial({ color: 0x000000 }));
      hole.rotation.x = -Math.PI / 2;
      hole.position.copy(toLocal(s.x, s.y, 0.015));
      G.add(ring, hole);
      this.saucerMat = mat;
    }

    // Paletler
    this.flipperMeshes = L.flippers.map((f) => {
      const sh = new THREE.Shape();
      const a = Math.asin((f.r0 - f.r1) / f.len);
      sh.absarc(0, 0, f.r0, Math.PI / 2 + a, (3 * Math.PI) / 2 - a, false);
      sh.absarc(f.len, 0, f.r1, -Math.PI / 2 - a, Math.PI / 2 + a, false);
      sh.closePath();
      const g = new THREE.ExtrudeGeometry(sh, { depth: 0.75, bevelEnabled: true, bevelSize: 0.06, bevelThickness: 0.06, bevelSegments: 2, curveSegments: 16 });
      g.rotateX(Math.PI / 2); // yerel y -> -z: fizik açısı ile aynı yöne döner
      g.translate(0, 0.8, 0);
      const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xff4fa0, emissiveIntensity: 0.25, roughness: 0.3 });
      const m = new THREE.Mesh(g, mat);
      m.castShadow = true;
      const pivot = new THREE.Group();
      pivot.position.copy(toLocal(f.px, f.py));
      pivot.add(m);
      const pin = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 1.0, 12), new THREE.MeshStandardMaterial({ color: 0xffd166, metalness: 0.8, roughness: 0.2 }));
      pin.position.y = 0.5;
      pivot.add(pin);
      G.add(pivot);
      return pivot;
    });

    // Fırlatıcı
    this.plunger = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.45, 2.2, 16),
      new THREE.MeshStandardMaterial({ color: 0xff5fa2, emissive: 0xff2f7a, emissiveIntensity: 0.5, metalness: 0.4, roughness: 0.3 }));
    this.plunger.rotation.x = Math.PI / 2;
    G.add(this.plunger);

    // Top
    this.ballMesh = new THREE.Mesh(new THREE.SphereGeometry(BALL_R, 32, 24),
      new THREE.MeshStandardMaterial({ color: 0xffffff, metalness: 1.0, roughness: 0.12 }));
    this.ballMesh.castShadow = true;
    G.add(this.ballMesh);
  }

  update(phys, dt) {
    const L = this.layout;
    L.flippers.forEach((f, i) => { this.flipperMeshes[i].rotation.y = f.angle; });
    L.bumpers.forEach((b, i) => {
      const bm = this.bumperMeshes[i];
      bm.capMat.emissiveIntensity = 0.6 + b.flash * 3;
      const s = 1 + b.flash * 0.12;
      bm.grp.scale.set(s, 1, s);
    });
    L.slings.forEach((s, i) => { this.slingMeshes[i].mat.emissiveIntensity = 0.5 + s.flash * 3; });
    L.targets.forEach((t, i) => {
      const tm = this.targetMeshes[i];
      tm.mat.emissiveIntensity = (t.lit ? 1.6 : 0.15) + t.flash * 2;
    });
    L.lanes.forEach((ln, i) => {
      this.laneMeshes[i].mat.emissiveIntensity = (ln.lit ? 2.2 : 0.08) + ln.flash * 2;
    });
    this.saucerMat.emissiveIntensity = 0.4 + L.saucer.flash * 3 + (phys.balls.some((b) => b.captured) ? 1.5 : 0);

    const p = L.plunger;
    const pull = p.charging ? p.charge * 1.6 : 0;
    this.plunger.position.copy(toLocal(p.x, p.y - 1.1 - pull, 0.5));

    const b = phys.balls[0];
    this.ballMesh.visible = !!b;
    if (b) {
      this.ballMesh.position.copy(toLocal(b.x, b.y, BALL_R));
      // yuvarlanma görünümü
      this.ballMesh.rotation.x -= (b.vy * dt) / BALL_R;
      this.ballMesh.rotation.z -= (b.vx * dt) / BALL_R;
    }
  }

  // Masanın uç noktalarının dünya konumları (kamera sığdırma için)
  corners() {
    this.group.updateMatrixWorld(true);
    return [[-11.5, 23], [11.5, 23], [-11.5, -22], [11.5, -22]].map(([x, z]) => this.group.localToWorld(new THREE.Vector3(x, 0.5, z)));
  }
}
