import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { VRMLoaderPlugin, VRMUtils } from '@pixiv/three-vrm';

// VRoid'den dışa aktarılan karakterler. Yeni karakter eklemek için
// .vrm dosyasını public/models klasörüne koyup buraya bir satır ekleyin.
export const CHARACTERS = [
  { id: 'duni', name: 'Duni', file: 'models/duni.vrm', portrait: 'portraits/duni.jpg', color: '#ffc36b' },
  { id: 'minolya', name: 'Minolya', file: 'models/minolya.vrm', portrait: 'portraits/minolya.jpg', color: '#e7a6ff' },
  { id: 'neal24', name: 'Neal', file: 'models/neal24.vrm', portrait: 'portraits/neal24.jpg', color: '#e8eefc' },
  { id: 'duni19', name: 'Duni 19', file: 'models/duni19.vrm', portrait: 'portraits/duni19.jpg', color: '#8fe36a' },
];

const loader = new GLTFLoader();
loader.register((parser) => new VRMLoaderPlugin(parser));
const cache = new Map();

export function loadCharacter(idx, onProgress) {
  if (cache.has(idx)) return cache.get(idx);
  const def = CHARACTERS[idx];
  const p = new Promise((resolve, reject) => {
    loader.load(
      def.file,
      (gltf) => {
        const vrm = gltf.userData.vrm;
        VRMUtils.removeUnnecessaryVertices(gltf.scene);
        VRMUtils.combineSkeletons(gltf.scene);
        vrm.scene.traverse((o) => { o.frustumCulled = false; if (o.isMesh) o.castShadow = true; });
        resolve(vrm);
      },
      (e) => onProgress && e.total && onProgress(e.loaded / e.total),
      reject,
    );
  });
  p.catch(() => { if (cache.get(idx) === p) cache.delete(idx); });
  cache.set(idx, p);
  return p;
}

const lerp = THREE.MathUtils.lerp;
// Normalleştirilmiş kemik açıları (VRM 1.0 T-duruşundan). Karakter +Z'ye bakar.
const POSES = {
  idle: { lUA: [0, 0, -1.25], rUA: [0, 0, 1.25], lLA: [0, -0.35, 0], rLA: [0, 0.35, 0], head: [0.28, 0, 0], spine: [0, 0, 0] },
  // langırt kollarını tutar: kollar öne ve hafif aşağı
  play: { lUA: [0, -1.2, -0.75], rUA: [0, 1.2, 0.75], lLA: [0, -0.25, 0], rLA: [0, 0.25, 0], head: [0.05, 0, 0], spine: [0.08, 0, 0] },
  cheer: { lUA: [0, 0, 1.05], rUA: [0, 0, -1.05], lLA: [0, 0, 0.6], rLA: [0, 0, -0.6], head: [-0.1, 0, 0], spine: [-0.08, 0, 0] },
  wave: { lUA: [0, 0, -1.25], rUA: [0, 0, -1.1], lLA: [0, -0.35, 0], rLA: [0, 0, -0.7], head: [0.1, 0, 0.12], spine: [0, 0, 0] },
  sad: { lUA: [0, 0, -1.35], rUA: [0, 0, 1.35], lLA: [0, -0.1, 0], rLA: [0, 0.1, 0], head: [0.6, 0, 0], spine: [0.25, 0, 0] },
  cry: { lUA: [0, -1.0, -0.2], rUA: [0, 1.0, 0.2], lLA: [0, -2.0, 0], rLA: [0, 2.0, 0], head: [0.5, 0, 0], spine: [0.3, 0, 0] },
  surprised: { lUA: [0, -0.5, -0.4], rUA: [0, 0.5, 0.4], lLA: [0, -1.9, 0], rLA: [0, 1.9, 0], head: [-0.05, 0, 0], spine: [-0.1, 0, 0] },
  dance: { lUA: [0, 0, 0.3], rUA: [0, 0, -0.3], lLA: [0, 0, 0.9], rLA: [0, 0, -0.9], head: [0, 0, 0], spine: [0, 0, 0] },
};
const EXPR = { idle: 'relaxed', play: null, cheer: 'happy', wave: 'happy', sad: 'sad', cry: 'sad', surprised: 'surprised', dance: 'happy' };

// Tek bir karakterin sahnedeki hâli ve basit, kodla yapılan hareketleri
export class CharacterRig {
  constructor(vrm, def) {
    this.vrm = vrm;
    this.def = def;
    this.root = new THREE.Group();
    this.root.add(vrm.scene);
    const h = vrm.humanoid;
    const b = (n) => h.getNormalizedBoneNode(n);
    this.bones = {
      lUA: b('leftUpperArm'), rUA: b('rightUpperArm'), lLA: b('leftLowerArm'), rLA: b('rightLowerArm'),
      head: b('head'), neck: b('neck'), spine: b('spine'), hips: b('hips'),
      lH: b('leftHand'), rH: b('rightHand'),
      lUL: b('leftUpperLeg'), rUL: b('rightUpperLeg'), lLL: b('leftLowerLeg'), rLL: b('rightLowerLeg'),
      lF: b('leftFoot'), rF: b('rightFoot'),
    };
    this.hipsY = this.bones.hips.position.y;
    // Parmaklar: tutacağı kavramak için bükülür
    const F = ['Index', 'Middle', 'Ring', 'Little'], J = ['Proximal', 'Intermediate', 'Distal'];
    this.fingers = {};
    for (const side of ['left', 'right']) {
      this.fingers[side] = F.flatMap((f) => J.map((j) => b(`${side}${f}${j}`))).filter(Boolean);
      this.fingers[side + 'Thumb'] = ['ThumbProximal', 'ThumbDistal'].map((j) => b(`${side}${j}`)).filter(Boolean);
    }
    // Eller (IK): dünya koordinatında hedefler; null ise serbest
    this.handTargets = { L: null, R: null };
    this.ikWant = false;
    this.ikW = 0;
    this.grip = 0; // tutacak dönüşü (vuruşta bilek çevirme)
    // Mixamo gibi hazır animasyonlar (varsa): ruh hâli adı -> AnimationClip
    this.mixer = new THREE.AnimationMixer(vrm.scene);
    this.clips = {};
    this.action = null;
    this.actionMood = null;
    this.base = 'idle'; // süre bitince dönülen duruş
    this.mood = 'idle';
    this.moodTime = 0;
    this.lean = 0; // -1..1, langırtta topa doğru eğilme
    this.kickT = 0;
    this.sideVel = 0; // yana kayma hızı (dünya birimi/sn): adım atma için
    this.stepAmp = 0;
    this.stepPhase = 0;
    this.stance = 0; // 0..1 dizler bükük hazır duruş
    this.t = Math.random() * 10;
    this.blink = 2;
    this.appear = 0;
    this.current = {};
    for (const k of Object.keys(POSES.idle)) this.current[k] = [...POSES.idle[k]];
  }

  setBase(mood) {
    this.base = mood;
    if (this.moodTime <= 0) this.mood = mood;
  }

  setMood(mood, duration = 1.8) {
    this.mood = mood;
    this.moodTime = duration;
  }

  kick() { this.kickT = 0.25; }

  enter() {
    this.appear = 0;
    this.setMood('wave', 2.2);
  }

  update(dt, lookTarget) {
    this.t += dt;
    if (this.moodTime > 0) { this.moodTime -= dt; if (this.moodTime <= 0) this.mood = this.base; }
    if (this.kickT > 0) this.kickT = Math.max(0, this.kickT - dt);
    const pose = POSES[this.mood];
    const k = 1 - Math.exp(-dt * 10);
    for (const name of Object.keys(pose)) {
      const cur = this.current[name], tgt = pose[name];
      for (let i = 0; i < 3; i++) cur[i] = lerp(cur[i], tgt[i], k);
    }
    const B = this.bones, C = this.current, t = this.t;
    const set = (bone, r, add = [0, 0, 0]) => bone && bone.rotation.set(r[0] + add[0], r[1] + add[1], r[2] + add[2]);
    const breathe = Math.sin(t * 2) * 0.03;
    let waveAdd = [0, 0, 0], bounce = 0, sway = 0, lArmAdd = [0, 0, 0], rArmAdd = [0, 0, 0], spineAdd = [0, 0, 0];
    if (this.mood === 'wave') waveAdd = [0, 0, Math.sin(t * 10) * 0.45];
    if (this.mood === 'cheer') { bounce = Math.abs(Math.sin(t * 9)) * 0.08; lArmAdd = [0, 0, Math.sin(t * 9) * 0.15]; rArmAdd = [0, 0, -Math.sin(t * 9) * 0.15]; }
    if (this.mood === 'dance') { sway = Math.sin(t * 6) * 0.35; bounce = Math.abs(Math.sin(t * 6)) * 0.05; lArmAdd = [0, 0, Math.sin(t * 6) * 0.5]; rArmAdd = [0, 0, Math.sin(t * 6) * 0.5]; }
    if (this.mood === 'cry') spineAdd = [Math.sin(t * 14) * 0.03, 0, 0];
    if (this.mood === 'play') {
      // çubuk kendine çekilince geriye, itilince öne eğilir
      spineAdd = [-this.lean * 0.16, 0, Math.sin(t * 1.3) * 0.03];
      if (this.kickT > 0) { // kolları çevirme hareketi
        const s = Math.sin((this.kickT / 0.25) * Math.PI);
        spineAdd[1] += s * 0.25; lArmAdd = [s * 0.4, 0, 0]; rArmAdd = [s * 0.4, 0, 0];
      }
    }

    set(B.lUA, C.lUA, lArmAdd);
    set(B.rUA, C.rUA, rArmAdd);
    set(B.lLA, C.lLA);
    set(B.rLA, C.rLA, waveAdd);
    set(B.spine, C.spine, [breathe + spineAdd[0], spineAdd[1], sway * 0.3 + spineAdd[2]]);
    // Başı topa doğru çevir
    let yaw = 0;
    if (lookTarget) {
      const lp = this.root.worldToLocal(lookTarget.clone());
      yaw = THREE.MathUtils.clamp(Math.atan2(lp.x, lp.z), -0.6, 0.6);
    }
    set(B.head, C.head, [0, yaw * 0.6, 0]);
    set(B.neck, [0, yaw * 0.3, 0]);
    // Bacaklar: oyunda dizler hafif bükük hazır duruş; yana kayarken küçük yan adımlar
    const playing = this.mood === 'play';
    this.stance += ((playing ? 1 : 0) - this.stance) * Math.min(1, dt * 4);
    const ampWant = playing ? THREE.MathUtils.clamp(Math.abs(this.sideVel) / 4, 0, 1) : 0;
    this.stepAmp += (ampWant - this.stepAmp) * Math.min(1, dt * 8);
    this.stepPhase += dt * (6 + 8 * this.stepAmp) * (this.stepAmp > 0.05 ? 1 : 0);
    const sp = Math.sin(this.stepPhase), stepA = this.stepAmp * 0.22;
    const bend = 0.22 * this.stance;
    const lLift = Math.max(0, sp) * this.stepAmp * 0.25, rLift = Math.max(0, -sp) * this.stepAmp * 0.25;
    set(B.lUL, [-(bend + lLift), 0, Math.max(0, sp) * stepA]);
    set(B.rUL, [-(bend + rLift), 0, -Math.max(0, -sp) * stepA]);
    set(B.lLL, [2 * (bend + lLift), 0, 0]);
    set(B.rLL, [2 * (bend + rLift), 0, 0]);
    set(B.lF, [-(bend + lLift), 0, 0]);
    set(B.rF, [-(bend + rLift), 0, 0]);
    const drop = (1 - Math.cos(bend)) * 0.8 + Math.abs(sp) * this.stepAmp * 0.015;
    if (B.hips) { B.hips.position.y = this.hipsY + bounce - drop; B.hips.rotation.y = sway * 0.4; }
    for (const hb of [B.lH, B.rH]) hb && hb.rotation.set(0, 0, 0);
    for (const list of Object.values(this.fingers)) for (const f of list) f.rotation.set(0, 0, 0);

    // Hazır animasyon: bu ruh hâline ait klip varsa onu oynat (kod hareketlerinin üzerine yazar)
    const clip = this.clips[this.mood] || null;
    if (this.actionMood !== this.mood) {
      if (this.action) this.action.fadeOut(0.35);
      this.action = clip ? this.mixer.clipAction(clip).reset().setEffectiveWeight(1).fadeIn(0.35).play() : null;
      this.actionMood = this.mood;
    }
    this.mixer.update(dt);

    // Eller tutacaklarda
    const wantIK = this.ikWant && this.mood === 'play' && this.handTargets.L && this.handTargets.R;
    this.ikW += ((wantIK ? 1 : 0) - this.ikW) * Math.min(1, dt * 8);
    if (this.ikW > 0.01 && this.handTargets.L && this.handTargets.R) this.solveHands(this.ikW);

    // Yüz ifadesi ve göz kırpma
    const em = this.vrm.expressionManager;
    if (em) {
      for (const name of ['happy', 'sad', 'surprised', 'relaxed']) {
        const want = EXPR[this.mood] === name ? (name === 'relaxed' ? 0.35 : 1) : 0;
        em.setValue(name, lerp(em.getValue(name) ?? 0, want, k));
      }
      this.blink -= dt;
      let bl = 0;
      if (this.blink < 0.15) bl = Math.sin((this.blink / 0.15) * Math.PI);
      if (this.blink <= 0) this.blink = 2 + Math.random() * 3;
      em.setValue('blink', EXPR[this.mood] === 'happy' ? 0 : Math.max(0, bl));
    }

    // Sahneye giriş zıplaması
    if (this.appear < 1) {
      this.appear = Math.min(1, this.appear + dt * 2.2);
      const a = this.appear;
      const s = 1 + Math.sin(a * Math.PI) * 0.15;
      this.vrm.scene.scale.setScalar(a < 1 ? Math.min(1, a * 1.6) * s : 1);
      // boyut değişirken saç fiziği bozulmasın: giriş bitince saçları dinlenme hâline al
      if (this.appear >= 1) this.vrm.springBoneManager?.reset();
    }
    this.vrm.update(dt);
  }

  // Parlaklık: sahnede birçok ışık toplanınca MToon renkleri beyaza kaçıp soluk görünüyor.
  // Malzeme rengi (ve gölge rengi) k ile çarpılır; k = 1 orijinal renk. Tekrar çağrılabilir.
  setBrightness(k) {
    if (!this._colorBase) {
      this._colorBase = [];
      const seen = new Set();
      this.vrm.scene.traverse((o) => {
        if (!o.isMesh) return;
        for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
          if (!m?.color || seen.has(m)) continue;
          seen.add(m);
          this._colorBase.push({ m, c: m.color.clone(), s: m.shadeColorFactor?.clone() });
        }
      });
    }
    for (const { m, c, s } of this._colorBase) {
      m.color.copy(c).multiplyScalar(k);
      if (s) m.shadeColorFactor.copy(s).multiplyScalar(k);
    }
  }

  // Saç/etek fiziği (spring bone) dünya ölçeğini hesaba katmıyor: karakter sahnede ×S büyütülünce
  // geri yaylanma ve yerçekimi S kat zayıf, çarpışma küreleri S kat küçük kalıyor (saçlar sarkıyor,
  // geride kalıyor, yüzün içinden geçiyor). Bu ayarlar ölçekle çarpılarak düzeltilir.
  setWorldScale(s) {
    const sbm = this.vrm.springBoneManager;
    if (!sbm || this._springScale === s) return;
    if (!this._springBase) {
      this._springBase = {
        joints: [...sbm.joints].map((j) => ({ j, stiffness: j.settings.stiffness, gravity: j.settings.gravityPower, hit: j.settings.hitRadius })),
        shapes: [...sbm.colliders].map((c) => c.shape).filter((sh) => typeof sh.radius === 'number').map((sh) => ({ sh, r: sh.radius })),
      };
    }
    for (const b of this._springBase.joints) {
      b.j.settings.stiffness = b.stiffness * s;
      b.j.settings.gravityPower = b.gravity * s;
      b.j.settings.hitRadius = b.hit * s;
    }
    for (const b of this._springBase.shapes) b.sh.radius = b.r * s;
    this._springScale = s;
    sbm.reset();
  }

  // İki kemikli kol IK'si: omuz-dirsek-el, hedef dünya konumunda.
  // Normalleştirilmiş kemiklerin dinlenme dönüşleri birim olduğu için hesap model uzayında yapılır.
  solveHands(w) {
    const root = this.vrm.humanoid.normalizedHumanBonesRoot;
    root.updateMatrixWorld(true);
    const rootQinv = root.getWorldQuaternion(_q0).invert();
    // hedefleri model uzayına al; +x'te olan sol ele
    const tA = root.worldToLocal(_t0.copy(this.handTargets.L));
    const tB = root.worldToLocal(_t1.copy(this.handTargets.R));
    const [tl, tr] = tA.x >= tB.x ? [tA, tB] : [tB, tA];
    this.solveArm('L', tl, w, root, rootQinv);
    root.updateMatrixWorld(true);
    this.solveArm('R', tr, w, root, rootQinv);
  }

  solveArm(side, T, w, root, rootQinv) {
    const B = this.bones;
    const upper = side === 'L' ? B.lUA : B.rUA;
    const lower = side === 'L' ? B.lLA : B.rLA;
    const hand = side === 'L' ? B.lH : B.rH;
    if (!upper || !lower || !hand) return;
    const S = root.worldToLocal(upper.getWorldPosition(_s));
    const E0 = root.worldToLocal(lower.getWorldPosition(_e));
    const H0 = root.worldToLocal(hand.getWorldPosition(_h));
    const a = S.distanceTo(E0), b = E0.distanceTo(H0);
    const dirT = _d.copy(T).sub(S);
    const d = THREE.MathUtils.clamp(dirT.length(), 0.01, (a + b) * 0.995);
    dirT.normalize();
    const cosA = THREE.MathUtils.clamp((a * a + d * d - b * b) / (2 * a * d), -1, 1);
    const alpha = Math.acos(cosA);
    // dirsekler aşağı ve hafif dışa baksın
    const pole = _p.set(side === 'L' ? 0.5 : -0.5, -1, -0.15);
    const axis = _n.crossVectors(dirT, pole).normalize();
    const dirE = _de.copy(dirT).applyAxisAngle(axis, alpha);
    const E = _e2.copy(S).addScaledVector(dirE, a);
    const Tr = _t2.copy(S).addScaledVector(dirT, d);
    const dirL = _dl.copy(Tr).sub(E).normalize();
    const rest = _r.set(side === 'L' ? 1 : -1, 0, 0);
    const qU = _qU.setFromUnitVectors(rest, dirE);
    const qL = _qL.setFromUnitVectors(rest, dirL);
    const parentQ = _qP.copy(rootQinv).multiply(upper.parent.getWorldQuaternion(_q1));
    const localU = _q2.copy(parentQ).invert().multiply(qU);
    const localL = _q3.copy(qU).invert().multiply(qL);
    upper.quaternion.slerp(localU, w);
    lower.quaternion.slerp(localL, w);
    // bilek: avuç aşağı, tutacağın üstünden kavrar; çubuk dönünce bilek de döner
    const sgn = side === 'L' ? 1 : -1;
    hand.rotation.set(sgn * this.grip * w, 0, -sgn * 0.35 * w);
    // parmaklar tutacağın etrafına kıvrılır (sol elde -z, sağ elde +z avuca doğru büker)
    for (const f of this.fingers[side === 'L' ? 'left' : 'right']) f.rotation.set(0, 0, -sgn * 1.25 * w);
    for (const f of this.fingers[side === 'L' ? 'leftThumb' : 'rightThumb']) f.rotation.set(0, -sgn * 0.6 * w, 0);
  }
}

const _q0 = new THREE.Quaternion(), _q1 = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _q3 = new THREE.Quaternion();
const _qU = new THREE.Quaternion(), _qL = new THREE.Quaternion(), _qP = new THREE.Quaternion();
const _t0 = new THREE.Vector3(), _t1 = new THREE.Vector3(), _t2 = new THREE.Vector3();
const _s = new THREE.Vector3(), _e = new THREE.Vector3(), _h = new THREE.Vector3(), _d = new THREE.Vector3();
const _p = new THREE.Vector3(), _n = new THREE.Vector3(), _de = new THREE.Vector3(), _e2 = new THREE.Vector3();
const _dl = new THREE.Vector3(), _r = new THREE.Vector3();
