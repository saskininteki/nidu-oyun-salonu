// Langırt masasının 2B fiziği.
// Masa düzleminde çalışır: x sağa, y masanın yukarısına (uzak uca) doğru.
// Masa 20 birim genişlik, 40 birim uzunluk. Top yarıçapı 0.5.

export const BALL_R = 0.5;
export const FIELD_CX = 9.3; // oyun alanının ortası (sağda fırlatma koridoru var)
const GRAVITY = 27;
const WALL_R = 0.12;
const MAX_SPEED = 85;
const SUBSTEP = 1 / 1000;

function seg(ax, ay, bx, by, o = {}) {
  return {
    ax, ay, bx, by,
    r: o.r ?? WALL_R,
    e: o.e ?? 0.45,
    kind: o.kind || 'wall',
    id: o.id ?? null,
    oneWay: o.oneWay || null,
    visual: o.visual ?? true,
    height: o.height ?? 0.9,
  };
}

function arc(cx, cy, R, a0, a1, n, o) {
  const out = [];
  for (let i = 0; i < n; i++) {
    const t0 = a0 + ((a1 - a0) * i) / n;
    const t1 = a0 + ((a1 - a0) * (i + 1)) / n;
    out.push(seg(cx + R * Math.cos(t0), cy + R * Math.sin(t0), cx + R * Math.cos(t1), cy + R * Math.sin(t1), o));
  }
  return out;
}

const mx = (x) => 2 * FIELD_CX - x; // oyun alanında sağ-sol ayna

export function buildLayout() {
  const segments = [];
  // Dış duvarlar
  segments.push(seg(0, 10, 0, 30));
  segments.push(...arc(10, 30, 10, Math.PI, 0, 32));
  segments.push(seg(20, 30, 20, 0));
  // Fırlatma koridoru
  segments.push(seg(18.6, 0.6, 20, 0.6, { kind: 'plunger', visual: false }));
  segments.push(seg(18.6, 0.6, 18.6, 29));
  // Tek yönlü kapı: top koridordan çıkar, geri giremez
  {
    const ax = 18.6, ay = 29, bx = 20, by = 30.3;
    const dx = bx - ax, dy = by - ay, l = Math.hypot(dx, dy);
    segments.push(seg(ax, ay, bx, by, { oneWay: { nx: -dy / l, ny: dx / l }, kind: 'gate', height: 0.4 }));
  }
  // Paletlere inen kılavuzlar
  segments.push(seg(0, 10, 6.11, 4.29));
  segments.push(seg(18.6, 10, mx(6.11), 4.29));
  // Üst şeritlerin ayraçları
  for (const x of [4.7, 7.8, 10.8, 13.9]) segments.push(seg(x, 34.6, x, 36.4, { r: 0.22, height: 0.7 }));

  // Sapanlar (palet üstündeki üçgen tekmeciler)
  const slings = [];
  const sl = [[1.9, 10.4], [1.9, 13.6], [4.5, 8.0]];
  for (const side of [0, 1]) {
    const p = sl.map(([x, y]) => (side ? [mx(x), y] : [x, y]));
    segments.push(seg(p[0][0], p[0][1], p[1][0], p[1][1]));
    segments.push(seg(p[1][0], p[1][1], p[2][0], p[2][1], { kind: 'sling', id: side, e: 0.6 }));
    segments.push(seg(p[2][0], p[2][1], p[0][0], p[0][1]));
    slings.push({ id: side, pts: p, flash: 0 });
  }

  // Duvar hedefleri (sol duvarda üç tane)
  const targets = [];
  [15.6, 17.8, 20.0].forEach((y, i) => {
    segments.push(seg(0.55, y - 0.7, 0.55, y + 0.7, { kind: 'target', id: i, r: 0.16, e: 0.5, visual: false }));
    targets.push({ id: i, x: 0.55, y, lit: false, flash: 0 });
  });

  const bumpers = [
    { x: 5.9, y: 27.5, r: 1.15, flash: 0 },
    { x: 12.7, y: 27.5, r: 1.15, flash: 0 },
    { x: 9.3, y: 23.8, r: 1.15, flash: 0 },
  ];

  const lanes = [6.25, 9.3, 12.35].map((x, i) => ({ id: i, x, y: 35.5, lit: false, inside: false, flash: 0 }));

  const saucer = { x: 15.4, y: 18.5, r: 0.55, cooldown: 0, hold: 0, flash: 0 };

  const flippers = [
    { side: 'left', px: 5.95, py: 4.0, len: 2.9, r0: 0.45, r1: 0.24, rest: -0.5, up: 0.55, angle: -0.5, omega: 0, pressed: false },
    { side: 'right', px: mx(5.95), py: 4.0, len: 2.9, r0: 0.45, r1: 0.24, rest: Math.PI + 0.5, up: Math.PI - 0.55, angle: Math.PI + 0.5, omega: 0, pressed: false },
  ];

  return { segments, slings, targets, bumpers, lanes, saucer, flippers, plunger: { x: 19.3, y: 0.6, charge: 0, charging: false } };
}

export class Physics {
  constructor(layout, onEvent) {
    this.L = layout;
    this.onEvent = onEvent;
    this.balls = [];
  }

  serveBall() {
    this.balls = [{ x: 19.3, y: 0.6 + WALL_R + BALL_R + 0.01, vx: 0, vy: 0, captured: false, launched: false, still: 0 }];
  }

  ballInLane(b = this.balls[0]) {
    return !!b && b.x > 18.6 && b.y < 29 && !b.launched;
  }

  setCharging(on) {
    const p = this.L.plunger;
    if (on && !p.charging) { p.charging = true; p.charge = 0; }
    if (!on && p.charging) {
      p.charging = false;
      const b = this.balls[0];
      if (b && b.x > 18.6 && b.y < 2.2) {
        const power = 0.35 + 0.65 * p.charge;
        b.vy = 38 + 18 * power;
        this.onEvent('plunge', { power });
      }
      p.release = 1;
      p.charge = 0;
    }
  }

  nudge() {
    for (const b of this.balls) {
      if (b.captured || this.ballInLane(b)) continue;
      b.vx += (Math.random() - 0.5) * 6;
      b.vy += 5;
    }
  }

  step(dt) {
    const p = this.L.plunger;
    if (p.charging) p.charge = Math.min(1, p.charge + dt / 1.1);
    if (p.release) p.release = Math.max(0, p.release - dt * 8);
    const n = Math.max(1, Math.ceil(dt / SUBSTEP));
    const h = dt / n;
    for (let i = 0; i < n; i++) this.substep(h);
    // Işıkların sönmesi
    const L = this.L;
    for (const o of [...L.bumpers, ...L.slings, ...L.targets, ...L.lanes, L.saucer]) o.flash = Math.max(0, o.flash - dt * 4);
    if (L.saucer.cooldown > 0) L.saucer.cooldown -= dt;
    // Takılan topu dürt
    for (const b of this.balls) {
      const sp = Math.hypot(b.vx, b.vy);
      const cradled = b.y < 7 && L.flippers.some((f) => f.pressed); // oyuncu topu palette tutuyor
      if (!b.captured && !cradled && !this.ballInLane(b) && sp < 0.6) b.still += dt; else b.still = 0;
      if (b.still > 3.5) { b.still = 0; b.vx += (Math.random() - 0.5) * 8; b.vy += 6; }
    }
  }

  substep(h) {
    const L = this.L;
    for (const f of L.flippers) {
      const target = f.pressed ? f.up : f.rest;
      const prev = f.angle;
      const speed = f.pressed ? 24 : 15;
      const d = target - f.angle;
      f.angle += Math.sign(d) * Math.min(Math.abs(d), speed * h);
      f.omega = (f.angle - prev) / h;
    }

    const s = L.saucer;
    for (let bi = this.balls.length - 1; bi >= 0; bi--) {
      const b = this.balls[bi];
      if (b.captured) {
        s.hold -= h;
        if (s.hold <= 0) {
          b.captured = false;
          b.vx = -15; b.vy = 24;
          s.cooldown = 0.7;
          this.onEvent('saucerOut', {});
        }
        continue;
      }
      b.vy -= GRAVITY * h;
      b.x += b.vx * h;
      b.y += b.vy * h;

      for (const sg of L.segments) this.collideSegment(b, sg);
      for (const bp of L.bumpers) this.collideBumper(b, bp);
      for (const f of L.flippers) this.collideFlipper(b, f);

      // Tek yönlü kapıdan geçince "fırlatıldı"
      if (!b.launched && b.y > 29.6) { b.launched = true; this.onEvent('launched', {}); }

      // Üst şerit sensörleri
      for (const ln of L.lanes) {
        const inside = Math.abs(b.x - ln.x) < 0.9 && Math.abs(b.y - ln.y) < 0.8;
        if (inside && !ln.inside) { ln.flash = 1; this.onEvent('lane', ln); }
        ln.inside = inside;
      }
      // Kepçe (saucer)
      if (s.cooldown <= 0 && Math.hypot(b.x - s.x, b.y - s.y) < s.r && Math.hypot(b.vx, b.vy) < 32) {
        b.captured = true; b.x = s.x; b.y = s.y; b.vx = 0; b.vy = 0; s.hold = 1.1; s.flash = 1;
        this.onEvent('saucer', {});
      }

      const sp = Math.hypot(b.vx, b.vy);
      if (sp > MAX_SPEED) { b.vx *= MAX_SPEED / sp; b.vy *= MAX_SPEED / sp; }

      if (b.y < -1.5) {
        this.balls.splice(bi, 1);
        this.onEvent('drain', {});
      }
    }
  }

  resolve(b, cx, cy, rad, svx, svy, e) {
    let dx = b.x - cx, dy = b.y - cy;
    const dist = Math.hypot(dx, dy);
    const minD = BALL_R + rad;
    if (dist >= minD || dist < 1e-6) return null;
    const nx = dx / dist, ny = dy / dist;
    b.x = cx + nx * minD;
    b.y = cy + ny * minD;
    const rvx = b.vx - svx, rvy = b.vy - svy;
    const vn = rvx * nx + rvy * ny;
    if (vn < 0) {
      b.vx -= (1 + e) * vn * nx;
      b.vy -= (1 + e) * vn * ny;
      // yalnız gerçek çarpmada hafif sürtünme (her alt adımda uygulanırsa top yokuşta sürünür)
      if (vn < -2) {
        const tx = -ny, ty = nx;
        const vt = (b.vx - svx) * tx + (b.vy - svy) * ty;
        b.vx -= vt * tx * 0.015;
        b.vy -= vt * ty * 0.015;
      }
    }
    return { nx, ny, vn };
  }

  collideSegment(b, sg) {
    if (sg.oneWay) {
      const side = (b.x - sg.ax) * sg.oneWay.nx + (b.y - sg.ay) * sg.oneWay.ny;
      if (side <= 0) return;
    }
    const ex = sg.bx - sg.ax, ey = sg.by - sg.ay;
    const l2 = ex * ex + ey * ey;
    let t = ((b.x - sg.ax) * ex + (b.y - sg.ay) * ey) / l2;
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    const cx = sg.ax + ex * t, cy = sg.ay + ey * t;
    const hit = this.resolve(b, cx, cy, sg.r, 0, 0, sg.e);
    if (!hit) return;
    if (sg.kind === 'sling' && hit.vn < -2) {
      b.vx += hit.nx * 11; b.vy += hit.ny * 11;
      const sl = this.L.slings[sg.id]; sl.flash = 1;
      this.onEvent('sling', sl);
    } else if (sg.kind === 'target' && hit.vn < -2.5) {
      const tg = this.L.targets[sg.id]; tg.flash = 1;
      this.onEvent('target', tg);
    } else if (hit.vn < -6) {
      this.onEvent('wall', { speed: -hit.vn });
    }
  }

  collideBumper(b, bp) {
    const hit = this.resolve(b, bp.x, bp.y, bp.r, 0, 0, 0.5);
    if (!hit) return;
    const out = b.vx * hit.nx + b.vy * hit.ny;
    const want = 19;
    if (out < want) { b.vx += hit.nx * (want - out); b.vy += hit.ny * (want - out); }
    bp.flash = 1;
    this.onEvent('bumper', bp);
  }

  collideFlipper(b, f) {
    const tx = f.px + Math.cos(f.angle) * f.len;
    const ty = f.py + Math.sin(f.angle) * f.len;
    const ex = tx - f.px, ey = ty - f.py;
    let t = ((b.x - f.px) * ex + (b.y - f.py) * ey) / (f.len * f.len);
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    const cx = f.px + ex * t, cy = f.py + ey * t;
    const rad = f.r0 + (f.r1 - f.r0) * t;
    // temas noktasındaki palet hızı: ω × r
    const svx = -f.omega * (cy - f.py);
    const svy = f.omega * (cx - f.px);
    const hit = this.resolve(b, cx, cy, rad, svx, svy, 0.28);
    if (hit && Math.abs(f.omega) > 1 && hit.vn < -4) this.onEvent('flipHit', { speed: -hit.vn });
  }
}
