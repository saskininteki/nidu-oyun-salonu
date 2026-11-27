import { HW, BALL_R, LEG, HL } from './physics.js';

// speed: çizginin saniyede kaç birim kayabildiği; noise: hedef hatası; reaction: düşünme aralığı
// surpriseChance: sert şut/ani yön değişiminde anlık şaşırma olasılığı
// panicChance: top kaleye çok yaklaşınca panik fırfır olasılığı
export const AI_LEVELS = {
  kolay: { speed: 9, noise: 1.05, reaction: 0.27, kickChance: 0.55, surpriseChance: 0.38, panicChance: 0.30 },
  orta:  { speed: 15, noise: 0.52, reaction: 0.16, kickChance: 0.80, surpriseChance: 0.20, panicChance: 0.18 },
  zor:   { speed: 24, noise: 0.18, reaction: 0.08, kickChance: 0.96, surpriseChance: 0.07, panicChance: 0.06 },
  // insan oyuncunun "kolay kontrol" yardımı: takip eder, vurmaz
  yardim: { speed: 22, noise: 0.15, reaction: 0.05, kickChance: 0, surpriseChance: 0, panicChance: 0 },
};

const LIM = HW - BALL_R;
const fold = (y) => { // duvardan yansımayı hesaba kat
  let p = y;
  for (let i = 0; i < 4; i++) { if (p > LIM) p = 2 * LIM - p; else if (p < -LIM) p = -2 * LIM - p; }
  return p;
};

export class SeatAI {
  constructor(seat, level) {
    this.seat = seat;
    this.lv = AI_LEVELS[level] || AI_LEVELS.orta;
    this.y = 0; // çizgi
    this.target = 0;
    this.think = 0;
    this.kickWait = 0;
    this.err = 0;
    this.confusedT = 0;
    this.confusedDir = 0;
    this.surpriseCool = 0;
    this.panicSpinT = 0;
    this.panicCool = 0;
    this.prevVx = 0;
  }

  // activeRods: o an eldeki çubuklar (verilmezse koltuğun bütün çubukları)
  update(dt, phys, activeRods = null) {
    const b = phys.ball;
    const rods = activeRods || phys.rodsOf(this.seat);
    if (!b) {
      this.y += (0 - this.y) * Math.min(1, dt * 3);
      this.confusedT = 0;
      this.panicSpinT = 0;
      this.prevVx = 0;
      return { y: this.y, kick: false, spin: 0, surprised: false };
    }

    let surprised = false;
    if (this.surpriseCool > 0) this.surpriseCool -= dt;
    if (this.panicCool > 0) this.panicCool -= dt;
    if (this.panicSpinT > 0) this.panicSpinT -= dt;

    const myDir = this.seat.team === 0 ? 1 : -1;
    const ownGoalX = -myDir * HL;
    const towardMe = b.vx * -myDir;
    const speed = Math.hypot(b.vx, b.vy);

    // Sert şut veya ani yön değişiminde insan gibi anlık şaşırma
    const suddenFlip = towardMe > 14 && (this.prevVx * -myDir < 4);
    if (this.confusedT <= 0 && this.surpriseCool <= 0 && (suddenFlip || (towardMe > 22 && speed > 24))) {
      if (Math.random() < (this.lv.surpriseChance || 0)) {
        this.confusedT = 0.22 + Math.random() * 0.16;
        this.confusedDir = Math.random() < 0.5 ? 1 : -1;
        this.surpriseCool = 2.4;
        surprised = true;
      }
    }
    this.prevVx = b.vx;

    if (this.confusedT > 0) {
      this.confusedT -= dt;
      this.y = Math.max(-LIM, Math.min(LIM, this.y + this.confusedDir * this.lv.speed * 0.35 * dt));
      return { y: this.y, kick: false, spin: 0, surprised };
    }

    this.think -= dt;
    if (this.think <= 0) {
      this.think = this.lv.reaction * (0.6 + Math.random() * 0.8);
      this.err = (Math.random() - 0.5) * this.lv.noise * 2;
      // topun önündeki (vuruş yönünde) en yakın çubuk; top ona doğru geliyorsa o çubuğun hizasındaki y'yi tahmin et
      let best = rods[0], bestScore = Infinity;
      for (const r of rods) {
        const ahead = (b.x - r.x) * r.dir;
        let score = Math.abs(b.x - r.x);
        if (ahead < -1.0) score += 30;
        if (b.vx * -r.dir > 0) score -= 2;
        if (score < bestScore) { bestScore = score; best = r; }
      }
      const vxTo = b.vx * -best.dir;
      const tReach = vxTo > 0.5 ? Math.min(0.7, Math.abs(b.x - best.x) / vxTo) : 0.05;
      let ty = fold(b.y + b.vy * tReach) + this.err;
      // kaleye doğru açı vermek için figürü topun biraz yanına koy
      const toGoal = Math.atan2(-b.y, HL * best.dir - b.x);
      ty -= Math.sin(toGoal) * 0.25;
      this.target = Math.max(-LIM, Math.min(LIM, ty));
    }
    const d = this.target - this.y;
    this.y += Math.sign(d) * Math.min(Math.abs(d), this.lv.speed * dt);

    let kick = false;
    this.kickWait -= dt;
    // Kale önünde tehlike varsa zaman zaman panik fırfır
    if (this.panicCool <= 0 && this.lv.panicChance > 0 && Math.abs(b.x - ownGoalX) < 4.5 && Math.abs(b.y) < 3.6) {
      this.panicCool = 2.8;
      if (Math.random() < this.lv.panicChance) this.panicSpinT = 0.28 + Math.random() * 0.14;
    }

    if (this.kickWait <= 0 && this.lv.kickChance > 0 && this.panicSpinT <= 0) {
      for (const r of rods) {
        const ahead = (b.x - r.x) * r.dir;
        if (ahead < -0.2 || ahead > LEG + 0.9) continue;
        if (r.figs.some((f) => Math.abs(b.y - (f + r.pos)) < 0.85) && !(r.pulse > 0)) {
          this.kickWait = 0.35;
          if (Math.random() < this.lv.kickChance) kick = true;
          break;
        }
      }
    }
    return { y: this.y, kick, spin: this.panicSpinT > 0 ? 1 : 0, surprised };
  }
}
