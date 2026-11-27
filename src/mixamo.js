import * as THREE from 'three';
import { FBXLoader } from 'three/examples/jsm/loaders/FBXLoader.js';

// Mixamo'dan indirilen FBX animasyonlarını VRM karakterine uyarlar.
// three-vrm'in resmi "humanoidAnimation" örneğindeki yöntem (MIT lisanslı).
// Dosyalar public/animations/ klasörüne konur: ANIMATIONS listesindeki adlarla.

export const ANIMATIONS = {
  cheer: 'animations/cheer.fbx', // Mixamo: "Victory" ya da "Cheering"
  dance: 'animations/dance.fbx', // "Hip Hop Dancing" / "Silly Dancing"
  sad: 'animations/sad.fbx', // "Defeated" / "Sad Idle"
  cry: 'animations/cry.fbx', // "Crying"
  surprised: 'animations/surprised.fbx', // "Surprised" / "Reaction"
  wave: 'animations/wave.fbx', // "Waving"
  idle: 'animations/idle.fbx', // "Happy Idle"
};

const RIG = {
  mixamorigHips: 'hips', mixamorigSpine: 'spine', mixamorigSpine1: 'chest', mixamorigSpine2: 'upperChest',
  mixamorigNeck: 'neck', mixamorigHead: 'head',
  mixamorigLeftShoulder: 'leftShoulder', mixamorigLeftArm: 'leftUpperArm', mixamorigLeftForeArm: 'leftLowerArm', mixamorigLeftHand: 'leftHand',
  mixamorigLeftHandThumb1: 'leftThumbMetacarpal', mixamorigLeftHandThumb2: 'leftThumbProximal', mixamorigLeftHandThumb3: 'leftThumbDistal',
  mixamorigLeftHandIndex1: 'leftIndexProximal', mixamorigLeftHandIndex2: 'leftIndexIntermediate', mixamorigLeftHandIndex3: 'leftIndexDistal',
  mixamorigLeftHandMiddle1: 'leftMiddleProximal', mixamorigLeftHandMiddle2: 'leftMiddleIntermediate', mixamorigLeftHandMiddle3: 'leftMiddleDistal',
  mixamorigLeftHandRing1: 'leftRingProximal', mixamorigLeftHandRing2: 'leftRingIntermediate', mixamorigLeftHandRing3: 'leftRingDistal',
  mixamorigLeftHandPinky1: 'leftLittleProximal', mixamorigLeftHandPinky2: 'leftLittleIntermediate', mixamorigLeftHandPinky3: 'leftLittleDistal',
  mixamorigRightShoulder: 'rightShoulder', mixamorigRightArm: 'rightUpperArm', mixamorigRightForeArm: 'rightLowerArm', mixamorigRightHand: 'rightHand',
  mixamorigRightHandThumb1: 'rightThumbMetacarpal', mixamorigRightHandThumb2: 'rightThumbProximal', mixamorigRightHandThumb3: 'rightThumbDistal',
  mixamorigRightHandIndex1: 'rightIndexProximal', mixamorigRightHandIndex2: 'rightIndexIntermediate', mixamorigRightHandIndex3: 'rightIndexDistal',
  mixamorigRightHandMiddle1: 'rightMiddleProximal', mixamorigRightHandMiddle2: 'rightMiddleIntermediate', mixamorigRightHandMiddle3: 'rightMiddleDistal',
  mixamorigRightHandRing1: 'rightRingProximal', mixamorigRightHandRing2: 'rightRingIntermediate', mixamorigRightHandRing3: 'rightRingDistal',
  mixamorigRightHandPinky1: 'rightLittleProximal', mixamorigRightHandPinky2: 'rightLittleIntermediate', mixamorigRightHandPinky3: 'rightLittleDistal',
  mixamorigLeftUpLeg: 'leftUpperLeg', mixamorigLeftLeg: 'leftLowerLeg', mixamorigLeftFoot: 'leftFoot', mixamorigLeftToeBase: 'leftToes',
  mixamorigRightUpLeg: 'rightUpperLeg', mixamorigRightLeg: 'rightLowerLeg', mixamorigRightFoot: 'rightFoot', mixamorigRightToeBase: 'rightToes',
};

const fbxCache = new Map();
function loadFBX(url) {
  if (!fbxCache.has(url)) fbxCache.set(url, new FBXLoader().loadAsync(url));
  return fbxCache.get(url);
}

export async function mixamoClip(url, vrm, hipsRestY) {
  const asset = await loadFBX(url);
  const src = THREE.AnimationClip.findByName(asset.animations, 'mixamo.com') || asset.animations[0];
  if (!src) throw new Error('animasyon yok');
  const tracks = [];
  const restInv = new THREE.Quaternion();
  const parentRest = new THREE.Quaternion();
  const q = new THREE.Quaternion();
  const motionHips = asset.getObjectByName('mixamorigHips');
  const scale = hipsRestY / motionHips.position.y;
  const hipsNode = vrm.humanoid.getNormalizedBoneNode('hips');
  for (const track of src.tracks) {
    const [rigName, prop] = track.name.split('.');
    const boneName = RIG[rigName];
    const node = boneName && vrm.humanoid.getNormalizedBoneNode(boneName);
    const mixNode = asset.getObjectByName(rigName);
    if (!node || !mixNode) continue;
    mixNode.getWorldQuaternion(restInv).invert();
    mixNode.parent.getWorldQuaternion(parentRest);
    if (track instanceof THREE.QuaternionKeyframeTrack) {
      const v = track.values.slice();
      for (let i = 0; i < v.length; i += 4) {
        q.fromArray(v, i).premultiply(parentRest).multiply(restInv).toArray(v, i);
      }
      tracks.push(new THREE.QuaternionKeyframeTrack(`${node.name}.${prop}`, track.times, v));
    } else if (track instanceof THREE.VectorKeyframeTrack && node === hipsNode && prop === 'position') {
      // yalnız yukarı-aşağı hareket: karakter yerinden kaymasın
      const v = track.values.slice();
      for (let i = 0; i < v.length; i += 3) { v[i] = hipsNode.position.x; v[i + 1] = v[i + 1] * scale; v[i + 2] = hipsNode.position.z; }
      tracks.push(new THREE.VectorKeyframeTrack(`${node.name}.${prop}`, track.times, v));
    }
  }
  return new THREE.AnimationClip(url, src.duration, tracks);
}

// Var olan animasyon dosyalarını bir karaktere yükle (olmayanlar sessizce atlanır, kod hareketi kullanılır)
export async function attachMixamo(rig) {
  for (const [mood, url] of Object.entries(ANIMATIONS)) {
    try {
      const head = await fetch(url, { method: 'HEAD' });
      if (!head.ok || (head.headers.get('content-type') || '').includes('text/html')) continue;
      rig.clips[mood] = await mixamoClip(url, rig.vrm, rig.hipsY);
    } catch { /* dosya yok ya da okunamadı */ }
  }
}
