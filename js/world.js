// Stadium: pitch, goals, LED boards, stands with animated crowd, floodlights, sky.
import * as THREE from 'three';
import {
  FIELD_W, FIELD_H, HALF_L, HALF_W,
  makePitchTexture, makeGrassDetailTexture, makeLedTexture, makeNetTexture,
  makeGlowTexture, makeFloodPanelTexture,
} from './textures.js';

export const GOAL_W = 3.66;
export const GOAL_H = 2.44;
export const GOAL_D = 2.2;

const QUALITY = {
  low:    { pitch: 2048, crowd: 0.18, shadow: 0,    ratio: 0.75 },
  medium: { pitch: 2048, crowd: 0.40, shadow: 1024, ratio: 1.0 },
  high:   { pitch: 4096, crowd: 0.70, shadow: 2048, ratio: 1.5 },
  ultra:  { pitch: 4096, crowd: 1.00, shadow: 4096, ratio: 2.0 },
};
const pitchCache = {};
const detailCache = {};
export const qualityPreset = (q) => QUALITY[q] || QUALITY.high;

export function buildStadium(renderer, quality, home, away) {
  const Q = qualityPreset(quality);
  const root = new THREE.Group();
  const disposables = [];
  const track = (o) => { disposables.push(o); return o; };

  // ---------- Sky ----------
  const skyMat = track(new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { uTime: { value: 0 } },
    vertexShader: `varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
    fragmentShader: `
      varying vec3 vDir; uniform float uTime;
      float hash(vec3 p){ p = fract(p*0.3183099+.1); p*=17.0; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
      void main(){
        float h = clamp(vDir.y, -0.2, 1.0);
        vec3 top = vec3(0.01,0.02,0.07);
        vec3 mid = vec3(0.04,0.07,0.18);
        vec3 hor = vec3(0.20,0.18,0.30);
        vec3 col = mix(hor, mid, smoothstep(0.0,0.25,h));
        col = mix(col, top, smoothstep(0.25,0.9,h));
        vec3 p = floor(vDir*420.0);
        float s = hash(p);
        float tw = 0.6 + 0.4*sin(uTime*2.0 + s*50.0);
        col += vec3(step(0.9975, s) * tw * smoothstep(0.08,0.4,h));
        gl_FragColor = vec4(col,1.0);
      }`,
  }));
  const sky = new THREE.Mesh(track(new THREE.SphereGeometry(700, 32, 16)), skyMat);
  root.add(sky);

  // ---------- Ground ----------
  const pitchTex = pitchCache[Q.pitch] || (pitchCache[Q.pitch] = makePitchTexture(renderer, Q.pitch));
  const detail = detailCache.t || (detailCache.t = makeGrassDetailTexture());
  const pitchMat = track(new THREE.MeshStandardMaterial({ map: pitchTex, color: 0xa9b8a2, roughness: 0.95, roughnessMap: detail, metalness: 0 }));
  const pitch = new THREE.Mesh(track(new THREE.PlaneGeometry(FIELD_W, FIELD_H)), pitchMat);
  pitch.rotation.x = -Math.PI / 2;
  pitch.receiveShadow = true;
  root.add(pitch);

  const surround = new THREE.Mesh(
    track(new THREE.PlaneGeometry(400, 400)),
    track(new THREE.MeshStandardMaterial({ color: 0x1d3a1f, roughness: 1 })),
  );
  surround.rotation.x = -Math.PI / 2;
  surround.position.y = -0.02;
  surround.receiveShadow = true;
  root.add(surround);

  // ---------- Goals ----------
  const postMat = track(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.3, metalness: 0.1 }));
  const netTex = track(makeNetTexture());
  const netMatBase = new THREE.MeshStandardMaterial({ color: 0xffffff, alphaMap: netTex, transparent: true, alphaTest: 0.3, side: THREE.DoubleSide, roughness: 1, depthWrite: false });
  const postGeo = track(new THREE.CylinderGeometry(0.06, 0.06, GOAL_H, 12));
  const barGeo = track(new THREE.CylinderGeometry(0.06, 0.06, GOAL_W * 2 + 0.12, 12));
  const backGeo = track(new THREE.CylinderGeometry(0.03, 0.03, 1, 6));
  for (const side of [-1, 1]) {
    const g = new THREE.Group();
    g.position.x = side * HALF_L;
    for (const zs of [-1, 1]) {
      const p = new THREE.Mesh(postGeo, postMat);
      p.position.set(side * 0.06, GOAL_H / 2, zs * GOAL_W);
      p.castShadow = true;
      g.add(p);
      // back supports
      const bp = new THREE.Mesh(backGeo, postMat);
      bp.scale.y = GOAL_H * 0.8;
      bp.position.set(side * GOAL_D, GOAL_H * 0.4, zs * GOAL_W);
      g.add(bp);
    }
    const bar = new THREE.Mesh(barGeo, postMat);
    bar.rotation.x = Math.PI / 2;
    bar.position.set(side * 0.06, GOAL_H, 0);
    bar.castShadow = true;
    g.add(bar);
    // nets
    // build slanted back via custom quad instead for correctness
    const bq = new THREE.BufferGeometry();
    const x0 = side * 0.08, x1 = side * GOAL_D * 0.4, x2 = side * GOAL_D;
    bq.setAttribute('position', new THREE.Float32BufferAttribute([
      x1, GOAL_H, -GOAL_W, x1, GOAL_H, GOAL_W, x2, 0, GOAL_W, x2, 0, -GOAL_W,
    ], 3));
    bq.setAttribute('uv', new THREE.Float32BufferAttribute([0, 1, 1, 1, 1, 0, 0, 0], 2));
    bq.setIndex([0, 1, 2, 0, 2, 3]);
    bq.computeVertexNormals();
    track(bq);
    const bm = netMatBase.clone(); bm.alphaMap = netTex.clone(); bm.alphaMap.repeat.set(GOAL_W * 2 / 0.25 / 8, 2.8 / 0.25 / 8); bm.alphaMap.needsUpdate = true; track(bm);
    g.add(new THREE.Mesh(bq, bm));
    // roof
    const rq = new THREE.BufferGeometry();
    rq.setAttribute('position', new THREE.Float32BufferAttribute([
      x0, GOAL_H, -GOAL_W, x0, GOAL_H, GOAL_W, x1, GOAL_H, GOAL_W, x1, GOAL_H, -GOAL_W,
    ], 3));
    rq.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2));
    rq.setIndex([0, 1, 2, 0, 2, 3]);
    rq.computeVertexNormals();
    track(rq);
    const rm = netMatBase.clone(); rm.alphaMap = netTex.clone(); rm.alphaMap.repeat.set(GOAL_W * 2 / 0.25 / 8, 1); rm.alphaMap.needsUpdate = true; track(rm);
    g.add(new THREE.Mesh(rq, rm));
    // sides
    for (const zs of [-1, 1]) {
      const sq = new THREE.BufferGeometry();
      sq.setAttribute('position', new THREE.Float32BufferAttribute([
        x0, 0, zs * GOAL_W, x0, GOAL_H, zs * GOAL_W, x1, GOAL_H, zs * GOAL_W, x2, 0, zs * GOAL_W,
      ], 3));
      sq.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 0, 1, 0.5, 1, 1, 0], 2));
      sq.setIndex([0, 1, 2, 0, 2, 3]);
      sq.computeVertexNormals();
      track(sq);
      const sm = netMatBase.clone(); sm.alphaMap = netTex.clone(); sm.alphaMap.repeat.set(GOAL_D / 0.25 / 8, GOAL_H / 0.25 / 8); sm.alphaMap.needsUpdate = true; track(sm);
      g.add(new THREE.Mesh(sq, sm));
    }
    root.add(g);
  }
  netMatBase.dispose();

  // corner flags
  const flagPole = track(new THREE.CylinderGeometry(0.025, 0.025, 1.5, 6));
  const flagGeo = track(new THREE.PlaneGeometry(0.4, 0.3));
  const flagMat = track(new THREE.MeshStandardMaterial({ color: 0xffd400, side: THREE.DoubleSide, emissive: 0x332200 }));
  const flags = [];
  for (const xs of [-1, 1]) for (const zs of [-1, 1]) {
    const p = new THREE.Mesh(flagPole, postMat);
    p.position.set(xs * HALF_L, 0.75, zs * HALF_W);
    p.castShadow = true;
    root.add(p);
    const f = new THREE.Mesh(flagGeo, flagMat);
    f.position.set(xs * HALF_L + 0.2, 1.35, zs * HALF_W);
    root.add(f);
    flags.push(f);
  }

  // ---------- LED boards ----------
  const ledTex = track(makeLedTexture(home, away));
  const ledMat = track(new THREE.MeshStandardMaterial({ map: ledTex, emissiveMap: ledTex, emissive: 0xffffff, emissiveIntensity: 0.9, roughness: 0.6 }));
  const boardBack = track(new THREE.MeshStandardMaterial({ color: 0x111111, roughness: 0.8 }));
  const boards = [];
  const addBoard = (len, x, z, rotY) => {
    const geo = track(new THREE.BoxGeometry(len, 0.9, 0.12));
    const tex = ledTex.clone();
    tex.repeat.set(len / 60, 1);
    tex.needsUpdate = true;
    track(tex);
    const mat = ledMat.clone(); mat.map = tex; mat.emissiveMap = tex; track(mat);
    const m = new THREE.Mesh(geo, [boardBack, boardBack, boardBack, boardBack, mat, boardBack]);
    m.position.set(x, 0.45, z);
    m.rotation.y = rotY;
    m.castShadow = true;
    root.add(m);
    boards.push(tex);
  };
  addBoard(112, 0, -(HALF_W + 4.5), 0);
  addBoard(112, 0, HALF_W + 4.5, Math.PI);
  addBoard(30, -(HALF_L + 5), -20, Math.PI / 2);
  addBoard(30, -(HALF_L + 5), 20, Math.PI / 2);
  addBoard(30, HALF_L + 5, -20, -Math.PI / 2);
  addBoard(30, HALF_L + 5, 20, -Math.PI / 2);

  // dugouts
  const dugMat = track(new THREE.MeshPhysicalMaterial({ color: 0x9fb8d0, transmission: 0, transparent: true, opacity: 0.35, roughness: 0.1 }));
  const dugFrame = track(new THREE.MeshStandardMaterial({ color: 0x20252c, roughness: 0.5 }));
  for (const xs of [-1, 1]) {
    const base = new THREE.Mesh(track(new THREE.BoxGeometry(10, 0.6, 2.2)), dugFrame);
    base.position.set(xs * 9, 0.3, HALF_W + 7);
    root.add(base);
    const roof = new THREE.Mesh(track(new THREE.BoxGeometry(10.4, 2.2, 2.4)), dugMat);
    roof.position.set(xs * 9, 1.7, HALF_W + 7);
    root.add(roof);
  }

  // ---------- Stands + crowd ----------
  const standMat = track(new THREE.MeshStandardMaterial({ color: 0x2a2f3a, roughness: 0.85 }));
  const seatMatA = track(new THREE.MeshStandardMaterial({ color: new THREE.Color(home.primary).multiplyScalar(0.55), roughness: 0.7 }));
  const roofMat = track(new THREE.MeshStandardMaterial({ color: 0x1a1d24, roughness: 0.6, metalness: 0.4, side: THREE.DoubleSide }));
  const stripMat = track(new THREE.MeshBasicMaterial({ color: 0xfff6e0 }));
  stripMat.color.multiplyScalar(2.2);

  const seats = []; // {x,y,z,rot,team}
  const ROW_D = 0.85, ROW_H = 0.5;
  const buildStand = (length, rows, inner, axis, sign, homeFan) => {
    // profile in (d,h) where d is distance from pitch outward
    const shape = new THREE.Shape();
    shape.moveTo(0, 0);
    for (let r = 0; r < rows; r++) {
      shape.lineTo(r * ROW_D, 1.2 + r * ROW_H);
      shape.lineTo((r + 1) * ROW_D, 1.2 + r * ROW_H);
    }
    shape.lineTo(rows * ROW_D, 0);
    shape.lineTo(0, 0);
    const geo = track(new THREE.ExtrudeGeometry(shape, { depth: length, bevelEnabled: false, steps: 1 }));
    geo.translate(0, 0, -length / 2);
    const mesh = new THREE.Mesh(geo, standMat);
    mesh.receiveShadow = true;
    // shape's x = outward distance, extrude z = along length
    const g = new THREE.Group();
    g.add(mesh);
    // back wall + roof
    const wall = new THREE.Mesh(track(new THREE.BoxGeometry(0.6, 1.2 + rows * ROW_H + 9, length)), standMat);
    wall.position.set(rows * ROW_D + 0.3, (1.2 + rows * ROW_H + 9) / 2, 0);
    g.add(wall);
    const roofDepth = rows * ROW_D * 0.85;
    const roof = new THREE.Mesh(track(new THREE.BoxGeometry(roofDepth, 0.4, length)), roofMat);
    const roofY = 1.2 + rows * ROW_H + 8;
    roof.position.set(rows * ROW_D - roofDepth / 2 + 0.3, roofY, 0);
    roof.rotation.z = -0.08;
    g.add(roof);
    const strip = new THREE.Mesh(track(new THREE.BoxGeometry(0.3, 0.25, length * 0.96)), stripMat);
    strip.position.set(rows * ROW_D - roofDepth + 0.4, roofY - 0.45 + roofDepth * 0.08 * 0.5, 0);
    g.add(strip);
    // place
    if (axis === 'z') { // stand along x axis at z = sign*inner, outward = sign z
      g.rotation.y = sign > 0 ? -Math.PI / 2 : Math.PI / 2;
      g.position.set(0, 0, sign * inner);
    } else {
      g.rotation.y = sign > 0 ? 0 : Math.PI;
      g.position.set(sign * inner, 0, 0);
    }
    root.add(g);
    g.updateMatrixWorld(true);
    const v = new THREE.Vector3();
    const spacing = 0.62;
    for (let r = 0; r < rows; r++) {
      for (let s = -length / 2 + 0.6; s < length / 2 - 0.6; s += spacing) {
        if (Math.random() > Q.crowd) continue;
        v.set(r * ROW_D + ROW_D * 0.45, 1.2 + r * ROW_H, s + (Math.random() - 0.5) * 0.12);
        v.applyMatrix4(g.matrixWorld);
        seats.push({ x: v.x, y: v.y, z: v.z, rot: g.rotation.y - Math.PI / 2, homeFan });
      }
    }
  };
  buildStand(124, 32, HALF_W + 9, 'z', 1, 0.6);
  buildStand(124, 32, HALF_W + 9, 'z', -1, 0.6);
  buildStand(84, 26, HALF_L + 9, 'x', -1, 0.9);
  buildStand(84, 26, HALF_L + 9, 'x', 1, 0.25);

  // crowd instanced
  const crowdUniforms = { uTime: { value: 0 }, uExcite: { value: 0 } };
  const patch = (mat) => {
    mat.onBeforeCompile = (sh) => {
      sh.uniforms.uTime = crowdUniforms.uTime;
      sh.uniforms.uExcite = crowdUniforms.uExcite;
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nattribute float aSeed;\nuniform float uTime;\nuniform float uExcite;')
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          float sp = 2.5 + aSeed * 3.0;
          float jumper = step(0.35, fract(aSeed * 13.7));
          float j = max(0.0, sin(uTime * (sp + uExcite*4.0) + aSeed * 60.0));
          transformed.y += j * (0.04 + uExcite * 0.45 * jumper);
          transformed.x += sin(uTime*1.3 + aSeed*20.0) * 0.03;`);
    };
    return mat;
  };
  const n = seats.length;
  const bodyGeo = track(new THREE.BoxGeometry(0.44, 0.62, 0.3));
  bodyGeo.translate(0, 0.31, 0);
  const headGeo = track(new THREE.SphereGeometry(0.12, 6, 4));
  headGeo.translate(0, 0.76, 0);
  const bodyMat = track(patch(new THREE.MeshLambertMaterial()));
  const headMat = track(patch(new THREE.MeshLambertMaterial()));
  const bodies = new THREE.InstancedMesh(bodyGeo, bodyMat, n);
  const heads = new THREE.InstancedMesh(headGeo, headMat, n);
  const seed = new Float32Array(n);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(), pos = new THREE.Vector3();
  const col = new THREE.Color();
  const hc = [new THREE.Color(home.primary), new THREE.Color(home.secondary)];
  const ac = [new THREE.Color(away.primary), new THREE.Color(away.secondary)];
  const skins = ['#f1c27d', '#e0ac69', '#c68642', '#8d5524', '#ffdbac', '#a16e4b'].map((c) => new THREE.Color(c));
  const neutral = ['#2b2b2b', '#4a4a55', '#6b7280', '#e5e7eb', '#1f3a5f'].map((c) => new THREE.Color(c));
  for (let i = 0; i < n; i++) {
    const s = seats[i];
    const r = Math.random();
    q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), s.rot);
    const h = 0.9 + Math.random() * 0.25;
    sc.set(1, h, 1);
    pos.set(s.x, s.y, s.z);
    m4.compose(pos, q, sc);
    bodies.setMatrixAt(i, m4);
    heads.setMatrixAt(i, m4);
    if (r < s.homeFan * 0.85) col.copy(hc[Math.random() < 0.75 ? 0 : 1]);
    else if (r < 0.85) col.copy(ac[Math.random() < 0.75 ? 0 : 1]);
    else col.copy(neutral[(Math.random() * neutral.length) | 0]);
    col.multiplyScalar(0.75 + Math.random() * 0.35);
    bodies.setColorAt(i, col);
    heads.setColorAt(i, skins[(Math.random() * skins.length) | 0]);
    seed[i] = Math.random();
  }
  bodyGeo.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seed, 1));
  headGeo.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seed, 1));
  bodies.frustumCulled = false; heads.frustumCulled = false;
  root.add(bodies, heads);

  // ---------- Floodlight towers ----------
  const glowTex = track(makeGlowTexture());
  const panelTex = track(makeFloodPanelTexture());
  const poleMat = track(new THREE.MeshStandardMaterial({ color: 0x3a3f48, metalness: 0.7, roughness: 0.4 }));
  const panelMat = track(new THREE.MeshStandardMaterial({ map: panelTex, emissiveMap: panelTex, emissive: 0xffffff, emissiveIntensity: 3 }));
  const glowMat = track(new THREE.SpriteMaterial({ map: glowTex, color: 0xfff1d0, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.85, fog: false }));
  for (const xs of [-1, 1]) for (const zs of [-1, 1]) {
    const x = xs * (HALF_L + 30), z = zs * (HALF_W + 30), hgt = 52;
    const pole = new THREE.Mesh(track(new THREE.CylinderGeometry(0.6, 1.2, hgt, 10)), poleMat);
    pole.position.set(x, hgt / 2, z);
    root.add(pole);
    const panel = new THREE.Mesh(track(new THREE.BoxGeometry(9, 4.5, 0.6)), [poleMat, poleMat, poleMat, poleMat, panelMat, poleMat]);
    panel.position.set(x, hgt + 2, z);
    panel.lookAt(0, 0, 0);
    root.add(panel);
    const glow = new THREE.Sprite(glowMat);
    glow.scale.set(28, 18, 1);
    glow.position.set(x * 0.985, hgt + 2, z * 0.985);
    root.add(glow);
  }

  // ---------- Lights ----------
  const hemi = new THREE.HemisphereLight(0x9db4ff, 0x203018, 0.55);
  root.add(hemi);
  const key = new THREE.DirectionalLight(0xfff3e0, 2.3);
  key.position.set(35, 90, 45);
  key.target.position.set(0, 0, 0);
  root.add(key, key.target);
  if (Q.shadow) {
    key.castShadow = true;
    key.shadow.mapSize.set(Q.shadow, Q.shadow);
    const sc2 = key.shadow.camera;
    sc2.left = -70; sc2.right = 70; sc2.top = 50; sc2.bottom = -50; sc2.near = 10; sc2.far = 250;
    key.shadow.bias = -0.0004;
    key.shadow.normalBias = 0.02;
    key.shadow.radius = 3;
  }
  const fill = new THREE.DirectionalLight(0xdfe8ff, 1.1);
  fill.position.set(-40, 70, -50);
  root.add(fill);
  const rim = new THREE.DirectionalLight(0xffffff, 0.6);
  rim.position.set(60, 40, -20);
  root.add(rim);

  let t = 0;
  return {
    root,
    crowdUniforms,
    update(dt) {
      t += dt;
      skyMat.uniforms.uTime.value = t;
      crowdUniforms.uTime.value = t;
      crowdUniforms.uExcite.value = Math.max(0, crowdUniforms.uExcite.value - dt * 0.12);
      for (const b of boards) b.offset.x = (b.offset.x + dt * 0.02) % 1;
      for (let i = 0; i < flags.length; i++) flags[i].rotation.y = Math.sin(t * 3 + i) * 0.25;
    },
    dispose() {
      for (const d of disposables) d.dispose && d.dispose();
      bodies.dispose(); heads.dispose();
    },
  };
}
