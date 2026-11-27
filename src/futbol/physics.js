// Langırt (masa futbolu) fiziği. Masa düzleminde 2B:
// x: kaleden kaleye (Pembe takım solda, sağa doğru atar), y: masanın derinliği (+y uzak taraf).

export const HL = 12; // yarı uzunluk
export const HW = 7; // yarı genişlik
export const GOAL_HW = 2.3; // kale ağzının yarısı
export const BALL_R = 0.42;
export const FIG_R = 0.5; // oyuncu figürünün ayak/gövde yarıçapı
export const LEG = 1.15; // ayak ucunun çubuğa uzaklığı
const WALL_R = 0.1;
const SUBSTEP = 1 / 1000;
const SPIN_SPEED = 24; // rad/sn, basılı tutunca dönme hızı
const LIFT_ANGLE = 1.45; // kaldırınca figürlerin geriye yatma açısı (rad)
const MAX_SPEED = 48;

// Çubuklar: takım 0 = Pembe (soldaki kaleyi korur), takım 1 = Mavi
// rol: gk kaleci, df defans, md orta saha, at forvet
const ROD_DEFS = [
  { team: 0, role: 'gk', x: -10.5, figs: [0], travel: 2.6 },
  { team: 0, role: 'df', x: -7.5, figs: [-2.6, 2.6], travel: 3.9 },
  { team: 1, role: 'at', x: -4.5, figs: [-4.2, 0, 4.2], travel: 2.3 },
  { team: 0, role: 'md', x: -1.5, figs: [-5.2, -2.6, 0, 2.6, 5.2], travel: 1.3 },
  { team: 1, role: 'md', x: 1.5, figs: [-5.2, -2.6, 0, 2.6, 5.2], travel: 1.3 },
  { team: 0, role: 'at', x: 4.5, figs: [-4.2, 0, 4.2], travel: 2.3 },
  { team: 1, role: 'df', x: 7.5, figs: [-2.6, 2.6], travel: 3.9 },
  { team: 1, role: 'gk', x: 10.5, figs: [0], travel: 2.6 },
];

// Koltuklar. 2'ye 2: her takımda savunma (kaleci + defans) ve hücum (orta saha + forvet).
// 1'e 1: her oyuncu kendi takımının dört çubuğunun hepsini oynatır.
export const SEATS_2V2 = [
  { team: 0, role: 'def', rods: ['gk', 'df'] },
  { team: 0, role: 'att', rods: ['md', 'at'] },
  { team: 1, role: 'att', rods: ['md', 'at'] },
  { team: 1, role: 'def', rods: ['gk', 'df'] },
];
export const SEATS_1V1 = [
  { team: 0, role: 'all', rods: ['gk', 'df', 'md', 'at'] },
  { team: 1, role: 'all', rods: ['gk', 'df', 'md', 'at'] },
];
export const SEATS = SEATS_2V2;

function seg(ax, ay, bx, by, kind = 'wall') { return { ax, ay, bx, by, kind }; }

export function buildTable() {
  const segs = [];
  segs.push(seg(-HL, HW, HL, HW), seg(-HL, -HW, HL, -HW));
  for (const s of [-1, 1]) {
    const x = s * HL;
    segs.push(seg(x, GOAL_HW, x, HW, 'post'), seg(x, -HW, x, -GOAL_HW, 'post'));
    // köşe eğimleri: top köşede sıkışmasın
    segs.push(seg(x, HW - 1.3, x - s * 1.3, HW), seg(x, -HW + 1.3, x - s * 1.3, -HW));
    // kale kutusu
    const bx = x + s * 1.8;
    segs.push(seg(x, GOAL_HW, bx, GOAL_HW, 'net'), seg(bx, GOAL_HW, bx, -GOAL_HW, 'net'), seg(bx, -GOAL_HW, x, -GOAL_HW, 'net'));
  }
  const rods = ROD_DEFS.map((d, i) => ({
    ...d, id: i, dir: d.team === 0 ? 1 : -1,
    pos: 0, target: 0, vel: 0, angle: 0, omega: 0, kickT: -1, lift: false, spinTime: 0, spinCool: 0,
  }));
  return { segs, rods };
}

export class FoosPhysics {
  constructor(table, onEvent) {
    this.T = table;
    this.onEvent = onEvent;
    this.ball = null;
    this.stillT = 0;
  }

  rodsOf(seat) {
    if (seat.rodsList) return seat.rodsList;
    return this.T.rods.filter((r) => r.team === seat.team && seat.rods.includes(r.role));
  }

  // Koltuğun "çizgisi" y: her çubuk, o çizgiye en kolay yetişen figürünü hizalar
  setSeatCursor(seat, y) {
    for (const r of this.rodsOf(seat)) {
      let best = 0, bestCost = Infinity;
      for (const base of r.figs) {
        const need = y - base;
        const cl = Math.max(-r.travel, Math.min(r.travel, need));
        const cost = Math.abs(need - cl) * 10 + Math.abs(cl - r.pos) * 0.15;
        if (cost < bestCost) { bestCost = cost; best = cl; }
      }
      r.target = best;
    }
  }

  // Çubuk listesiyle çalışan sürümler (oyuncunun o an elinde tuttuğu çubuklar)
  setRodsCursor(rods, y) { this.setSeatCursor({ rodsList: rods }, y); }
  // Doğrudan kaydırma: tuşa basınca çubuklar dy kadar kayar, bırakınca durur
  moveRods(rods, dy) {
    for (const r of rods) r.target = Math.max(-r.travel, Math.min(r.travel, r.target + dy));
  }
  setRodsSpin(rods, s) { for (const r of rods) r.spin = s; }
  setRodsLift(rods, on) { for (const r of rods) r.lift = on; }
  kickRods(rods) { for (const r of rods) if (!(r.pulse > 0)) { r.pulse = 0.11; r.kickT = 0; } }

  // Tek vuruş: kısa süre ileri döndürme darbesi (yapay zekâ ve dokunmatik için)
  kickSeat(seat) {
    for (const r of this.rodsOf(seat)) if (!(r.pulse > 0)) { r.pulse = 0.11; r.kickT = 0; }
  }

  // Basılı tutulan döndürme: 1 ileri, -1 geri, 0 bırak (çubuk dik duruşa geri yaylanır).
  // Uzun basılı tutulursa çubuk tam tur döner (fırfır).
  setSeatSpin(seat, s) {
    for (const r of this.rodsOf(seat)) r.spin = s;
  }

  // Top yandaki delikten ortaya doğru bırakılır (ballType: 'normal' | 'gold' | 'turbo' | 'heavy')
  serve(towardTeam = null, ballType = 'normal') {
    const side = Math.random() < 0.5 ? 1 : -1;
    const vx = towardTeam === null ? (Math.random() - 0.5) * 3 : (towardTeam === 0 ? -1.5 : 1.5);
    const speedMul = ballType === 'turbo' ? 1.2 : ballType === 'heavy' ? 0.85 : 1;
    this.ball = { x: 0, y: side * (HW - 0.6), vx: vx * speedMul, vy: -side * (7 + Math.random() * 3) * speedMul, z: 0, type: ballType };
    this.stillT = 0;
  }

  figY(r, i) { return r.figs[i] + r.pos; }

  step(dt) {
    const n = Math.max(1, Math.ceil(dt / SUBSTEP));
    const h = dt / n;
    for (let i = 0; i < n; i++) this.substep(h);
    const b = this.ball;
    if (!b) return;
    const sp = Math.hypot(b.vx, b.vy);
    if (sp < 0.5) this.stillT += dt; else this.stillT = 0;
    if (this.stillT > 2.2) {
      // top hiçbir oyuncunun yetişemeyeceği yerde durdu: en yakın çubuğa it
      this.stillT = 0;
      let best = null;
      for (const r of this.T.rods) if (!best || Math.abs(r.x - b.x) < Math.abs(best.x - b.x)) best = r;
      const dx = best.x - b.x;
      b.vx += (Math.abs(dx) > 0.3 ? Math.sign(dx) * 3 : (Math.random() - 0.5) * 6);
      b.vy += (Math.random() - 0.5) * 3;
      this.onEvent('nudge', {});
    }
  }

  substep(h) {
    // çubuklar
    for (const r of this.T.rods) {
      const d = r.target - r.pos;
      const maxV = 34;
      const move = Math.sign(d) * Math.min(Math.abs(d), maxV * h);
      r.vel = move / h;
      r.pos += move;
      // dönme: girdi varken hedef açısal hıza çık, yoksa en yakın dik duruşa yaylan
      // sürekli fırfır dengesi: 1.35 sn kesintisiz fırfırdan sonra kısa (1.05 sn) mola; tek vuruş etkilenmez
      if (r.spinCool > 0) r.spinCool = Math.max(0, r.spinCool - h);
      let input = (r.spin && r.spinCool <= 0) ? r.spin : 0;
      if (input) {
        r.spinTime = (r.spinTime || 0) + h;
        if (r.spinTime > 1.35) { r.spinCool = 1.05; r.spinTime = 0; input = 0; }
      } else {
        r.spinTime = Math.max(0, (r.spinTime || 0) - h * 1.5);
      }
      if (r.pulse > 0) { r.pulse -= h; input = 1; }
      if (input) {
        r.omega += (input * SPIN_SPEED - r.omega) * Math.min(1, h * 30);
      } else {
        // kaldırma basılıysa figürler geriye yatıp havada durur (top altından geçer), değilse dik duruşa
        const wrapped = Math.atan2(Math.sin(r.angle), Math.cos(r.angle));
        const rest = r.lift ? -LIFT_ANGLE : 0;
        r.omega += (-(wrapped - rest) * 170 - r.omega * 22) * h;
      }
      r.angle += r.omega * h;
      if (Math.abs(r.angle) > 1e4) r.angle = Math.atan2(Math.sin(r.angle), Math.cos(r.angle));
      r.kickT = r.pulse > 0 || Math.abs(r.omega) > 3 ? 0 : -1;
    }

    const b = this.ball;
    if (!b) return;
    // yuvarlanma sürtünmesi (sürpriz top türüne göre)
    const fric = b.type === 'turbo' ? 0.22 : b.type === 'heavy' ? 0.48 : 0.32;
    const damp = Math.max(0, 1 - fric * h);
    b.vx *= damp; b.vy *= damp;
    b.x += b.vx * h;
    b.y += b.vy * h;

    for (const s of this.T.segs) this.collideSeg(b, s);
    for (const r of this.T.rods) this.collideRod(b, r);
    // figür topu duvara sıkıştırdıysa: top her zaman masada kalsın
    const lim = HW - BALL_R - WALL_R;
    if (b.y > lim) { b.y = lim; if (b.vy > 0) b.vy *= -0.5; }
    if (b.y < -lim) { b.y = -lim; if (b.vy < 0) b.vy *= -0.5; }
    const xlim = HL - BALL_R - WALL_R;
    if (Math.abs(b.y) > GOAL_HW - 0.05 && Math.abs(b.x) > xlim) { b.x = Math.sign(b.x) * xlim; b.vx *= -0.5; }

    const maxSp = b.type === 'turbo' ? MAX_SPEED * 1.2 : b.type === 'heavy' ? MAX_SPEED * 0.85 : MAX_SPEED;
    const sp = Math.hypot(b.vx, b.vy);
    if (sp > maxSp) { b.vx *= maxSp / sp; b.vy *= maxSp / sp; }

    // gol
    if (Math.abs(b.y) < GOAL_HW && Math.abs(b.x) > HL + BALL_R * 0.6) {
      const scorer = b.x < 0 ? 1 : 0;
      const ballType = b.type || 'normal';
      this.ball = null;
      this.onEvent('goal', { team: scorer, ballType });
      return;
    }
    // güvenlik: masa dışına kaçarsa ortadan tekrar
    if (Math.abs(b.y) > HW + 1 || Math.abs(b.x) > HL + 3) this.serve();
  }

  resolve(b, cx, cy, rad, svx, svy, e) {
    const dx = b.x - cx, dy = b.y - cy;
    const dist = Math.hypot(dx, dy);
    const minD = BALL_R + rad;
    if (dist >= minD || dist < 1e-6) return null;
    const nx = dx / dist, ny = dy / dist;
    b.x = cx + nx * minD;
    b.y = cy + ny * minD;
    const vn = (b.vx - svx) * nx + (b.vy - svy) * ny;
    if (vn < 0) {
      b.vx -= (1 + e) * vn * nx;
      b.vy -= (1 + e) * vn * ny;
    }
    return { nx, ny, vn };
  }

  collideSeg(b, s) {
    const ex = s.bx - s.ax, ey = s.by - s.ay;
    let t = ((b.x - s.ax) * ex + (b.y - s.ay) * ey) / (ex * ex + ey * ey);
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    const hit = this.resolve(b, s.ax + ex * t, s.ay + ey * t, WALL_R, 0, 0, s.kind === 'net' ? 0.15 : 0.72);
    if (hit && hit.vn < -4) this.onEvent(s.kind === 'post' && Math.abs(b.y) < GOAL_HW + 1.2 ? 'post' : 'wall', { speed: -hit.vn });
  }

  collideRod(b, r) {
    if (Math.abs(b.x - r.x) > LEG + FIG_R + BALL_R + 0.2) return;
    // ayak, çubuğun dönüş açısına göre öne/arkaya gider; ayak havadaysa top altından geçer
    if (Math.cos(r.angle) < 0.42) return;
    const fx = r.x + r.dir * Math.sin(r.angle) * LEG;
    const footVx = r.dir * Math.cos(r.angle) * r.omega * LEG;
    for (let i = 0; i < r.figs.length; i++) {
      const fy = this.figY(r, i);
      if (Math.abs(b.y - fy) > FIG_R + BALL_R) continue;
      const hit = this.resolve(b, fx, fy, FIG_R, footVx, r.vel, 0.35);
      if (!hit) continue;
      const striking = Math.abs(footVx) > 6;
      if (striking && hit.vn < 0.5) {
        // vuruş: ayak hangi yöne gidiyorsa (ileri ya da geri), değdiği yere göre açılı
        const off = (b.y - fy) / (FIG_R + BALL_R);
        const bMul = b.type === 'turbo' ? 1.18 : b.type === 'heavy' ? 0.88 : 1;
        const power = (Math.min(34, Math.max(14, Math.abs(footVx) * 1.25)) + Math.random() * 3) * bMul;
        b.vx = Math.sign(footVx) * power * Math.cos(off * 0.7);
        b.vy = power * Math.sin(off * 0.7) + r.vel * 0.25;
        this.onEvent('kick', { rod: r, power });
      } else if (hit.vn < -3) {
        this.onEvent('block', { rod: r, speed: -hit.vn });
      }
    }
  }
}
