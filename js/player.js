// Stylised athletic footballer model with procedural animation.
import * as THREE from 'three';
import { makeNumberTexture } from './textures.js';

const SKINS = ['#f1c27d', '#e0ac69', '#c68642', '#8d5524', '#ffdbac', '#a16e4b', '#5c3a21'];
const HAIR = ['#1b1b1b', '#3b2416', '#6b4423', '#c9a15b', '#0f0f0f', '#8a5a2b'];

const geoCache = {};
function geo(key, make) { return geoCache[key] || (geoCache[key] = make()); }

export function makeKitMaterials(team, isKeeper) {
  const shirt = isKeeper ? team.gk : team.primary;
  return {
    shirt: new THREE.MeshStandardMaterial({ color: shirt, roughness: 0.55, metalness: 0.05 }),
    trim: new THREE.MeshStandardMaterial({ color: isKeeper ? '#111111' : team.secondary, roughness: 0.5 }),
    shorts: new THREE.MeshStandardMaterial({ color: isKeeper ? '#151515' : team.shorts, roughness: 0.6 }),
    socks: new THREE.MeshStandardMaterial({ color: isKeeper ? shirt : team.socks, roughness: 0.7 }),
  };
}

const bootMat = new THREE.MeshStandardMaterial({ color: '#0d0d0d', roughness: 0.35, metalness: 0.3 });
const bootAccentMats = ['#ff2d55', '#00e5ff', '#c6ff00', '#ffffff', '#ff9500'].map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.4, emissive: c, emissiveIntensity: 0.15 }));
const gloveMat = new THREE.MeshStandardMaterial({ color: '#f2f2f2', roughness: 0.6 });

export class PlayerModel {
  constructor(team, kit, { number = 7, name = '', keeper = false, seed = Math.random() } = {}) {
    this.group = new THREE.Group();
    const rnd = (() => { let s = Math.floor(seed * 1e6) + 1; return () => { s = (s * 16807) % 2147483647; return s / 2147483647; }; })();
    const skin = new THREE.MeshStandardMaterial({ color: SKINS[Math.floor(rnd() * SKINS.length)], roughness: 0.6 });
    const hair = new THREE.MeshStandardMaterial({ color: HAIR[Math.floor(rnd() * HAIR.length)], roughness: 0.8 });
    this.ownMats = [skin, hair];
    const boot = bootAccentMats[Math.floor(rnd() * bootAccentMats.length)];
    const scale = 0.94 + rnd() * 0.12;
    this.group.scale.setScalar(scale);

    const add = (parent, g, m, x, y, z) => {
      const mesh = new THREE.Mesh(g, m);
      mesh.position.set(x, y, z);
      mesh.castShadow = true;
      parent.add(mesh);
      return mesh;
    };

    // hips pivot
    this.hips = new THREE.Group();
    this.hips.position.y = 0.95;
    this.group.add(this.hips);
    add(this.hips, geo('shorts', () => new THREE.CylinderGeometry(0.19, 0.21, 0.26, 12)), kit.shorts, 0, 0.0, 0);

    // upper body
    this.upper = new THREE.Group();
    this.upper.position.y = 0.1;
    this.hips.add(this.upper);
    const torso = add(this.upper, geo('torso', () => new THREE.CapsuleGeometry(0.19, 0.34, 6, 14)), kit.shirt, 0, 0.3, 0);
    torso.scale.set(1.12, 1, 0.72);
    add(this.upper, geo('collar', () => new THREE.TorusGeometry(0.07, 0.02, 6, 14)), kit.trim, 0, 0.57, 0).rotation.x = Math.PI / 2;
    add(this.upper, geo('neck', () => new THREE.CylinderGeometry(0.055, 0.06, 0.1, 8)), skin, 0, 0.6, 0);
    this.head = new THREE.Group();
    this.head.position.y = 0.76;
    this.upper.add(this.head);
    add(this.head, geo('head', () => new THREE.SphereGeometry(0.115, 18, 14)), skin, 0, 0, 0).scale.set(0.92, 1.05, 1);
    const hairStyle = rnd();
    if (hairStyle < 0.8) {
      const h = add(this.head, geo('hair' + (hairStyle < 0.4 ? 'a' : 'b'), () => new THREE.SphereGeometry(0.122, 16, 10, 0, Math.PI * 2, 0, hairStyle < 0.4 ? Math.PI * 0.5 : Math.PI * 0.62)), hair, 0, 0.012, -0.008);
      h.scale.set(0.95, 1.0, 1.04);
    }
    // number on back
    if (number != null) {
      const ntex = makeNumberTexture(number, keeper ? '#ffffff' : team.number, name);
      const nm = new THREE.MeshStandardMaterial({ map: ntex, transparent: true, alphaTest: 0.4, roughness: 0.6 });
      this.ownMats.push(nm);
      this.ownTex = ntex;
      const plane = new THREE.Mesh(geo('numplane', () => new THREE.PlaneGeometry(0.32, 0.32)), nm);
      plane.position.set(0, 0.32, -0.142);
      plane.rotation.y = Math.PI;
      this.upper.add(plane);
      // small front number
      const front = new THREE.Mesh(geo('numfront', () => new THREE.PlaneGeometry(0.12, 0.12)), nm);
      front.position.set(0.07, 0.42, 0.141);
      this.upper.add(front);
    }

    // arms
    this.arms = [];
    for (const s of [-1, 1]) {
      const shoulder = new THREE.Group();
      shoulder.position.set(s * 0.25, 0.5, 0);
      this.upper.add(shoulder);
      add(shoulder, geo('sleeve', () => new THREE.CapsuleGeometry(0.058, 0.16, 4, 10)), kit.shirt, 0, -0.1, 0);
      const elbow = new THREE.Group();
      elbow.position.y = -0.27;
      shoulder.add(elbow);
      add(elbow, geo('forearm', () => new THREE.CapsuleGeometry(0.045, 0.2, 4, 8)), skin, 0, -0.12, 0);
      add(elbow, geo('hand', () => new THREE.SphereGeometry(0.05, 8, 6)), keeper ? gloveMat : skin, 0, -0.27, 0);
      shoulder.rotation.z = s * 0.12;
      this.arms.push({ shoulder, elbow, s });
    }

    // legs
    this.legs = [];
    for (const s of [-1, 1]) {
      const hip = new THREE.Group();
      hip.position.set(s * 0.1, -0.06, 0);
      this.hips.add(hip);
      add(hip, geo('thigh', () => new THREE.CapsuleGeometry(0.075, 0.26, 4, 10)), skin, 0, -0.2, 0);
      add(hip, geo('shortleg', () => new THREE.CylinderGeometry(0.095, 0.09, 0.16, 10)), kit.shorts, 0, -0.06, 0);
      const knee = new THREE.Group();
      knee.position.y = -0.41;
      hip.add(knee);
      add(knee, geo('shin', () => new THREE.CapsuleGeometry(0.062, 0.26, 4, 10)), kit.socks, 0, -0.2, 0);
      const foot = add(knee, geo('boot', () => { const b = new THREE.BoxGeometry(0.1, 0.07, 0.25); b.translate(0, 0, 0.05); return b; }), bootMat, 0, -0.43, 0);
      add(foot, geo('bootstripe', () => new THREE.BoxGeometry(0.102, 0.02, 0.12)), boot, 0, 0.01, 0.0);
      this.legs.push({ hip, knee, s });
    }

    this.phase = rnd() * Math.PI * 2;
    this.kickT = 0;
    this.diveT = 0;
    this.diveDir = 1;
    this.slideT = 0;
    this.celebrate = false;
    this.time = 0;
  }

  kick() { this.kickT = 0.35; }
  dive(dir) { this.diveT = 0.9; this.diveDir = dir; }
  slide() { this.slideT = 0.6; }

  update(dt, speed) {
    this.time += dt;
    const g = this.group;
    const run = Math.min(speed / 8, 1.2);
    this.phase += dt * (3 + speed * 1.45);
    const ph = this.phase;
    const amp = Math.min(speed / 6.5, 1) * 0.85;
    const [L, R] = this.legs;
    L.hip.rotation.x = -Math.sin(ph) * amp;
    R.hip.rotation.x = Math.sin(ph) * amp;
    L.knee.rotation.x = Math.max(0, Math.sin(ph + 1.4)) * amp * 1.5 + 0.05;
    R.knee.rotation.x = Math.max(0, -Math.sin(ph + 1.4)) * amp * 1.5 + 0.05;
    const [AL, AR] = this.arms;
    AL.shoulder.rotation.x = Math.sin(ph) * amp * 0.9;
    AR.shoulder.rotation.x = -Math.sin(ph) * amp * 0.9;
    AL.elbow.rotation.x = -0.3 - amp * 0.9;
    AR.elbow.rotation.x = -0.3 - amp * 0.9;
    AL.shoulder.rotation.z = -0.12; AR.shoulder.rotation.z = 0.12;
    this.hips.position.y = 0.95 + Math.abs(Math.sin(ph)) * 0.05 * amp + Math.sin(this.time * 2) * 0.004;
    this.upper.rotation.x = run * 0.22;
    this.upper.rotation.y = Math.sin(ph) * 0.12 * amp;
    g.rotation.z = 0;
    this.hips.rotation.z = 0;
    this.hips.position.x = 0;

    if (this.kickT > 0) {
      this.kickT -= dt;
      const k = 1 - this.kickT / 0.35; // 0..1
      const swing = k < 0.4 ? (k / 0.4) * 1.1 : 1.1 - ((k - 0.4) / 0.6) * 2.6;
      R.hip.rotation.x = swing;
      R.knee.rotation.x = k < 0.4 ? 1.2 * (k / 0.4) : Math.max(0, 1.2 - (k - 0.4) * 4);
      AL.shoulder.rotation.z = -0.9; AR.shoulder.rotation.z = 0.5;
      this.upper.rotation.x = -0.1;
    }
    if (this.slideT > 0) {
      this.slideT -= dt;
      const k = Math.sin(Math.min(1, (0.6 - this.slideT) / 0.6) * Math.PI);
      this.hips.position.y = 0.95 - k * 0.6;
      this.upper.rotation.x = -k * 0.7;
      R.hip.rotation.x = -k * 1.3; R.knee.rotation.x = 0.1;
      L.hip.rotation.x = -k * 0.6; L.knee.rotation.x = k * 1.2;
    }
    if (this.diveT > 0) {
      this.diveT -= dt;
      const k = Math.sin(Math.min(1, (0.9 - this.diveT) / 0.9) * Math.PI);
      this.hips.rotation.z = -this.diveDir * k * 1.35;
      this.hips.position.y = 0.95 + k * 0.35;
      AL.shoulder.rotation.z = -k * 2.6; AR.shoulder.rotation.z = k * 2.6;
      AL.shoulder.rotation.x = AR.shoulder.rotation.x = 0;
    }
    if (this.celebrate) {
      AL.shoulder.rotation.z = -2.6 + Math.sin(this.time * 8) * 0.2;
      AR.shoulder.rotation.z = 2.6 - Math.sin(this.time * 8) * 0.2;
      AL.shoulder.rotation.x = AR.shoulder.rotation.x = 0;
      AL.elbow.rotation.x = AR.elbow.rotation.x = -0.2;
    }
  }

  dispose() {
    for (const m of this.ownMats) m.dispose();
    if (this.ownTex) this.ownTex.dispose();
  }
}
