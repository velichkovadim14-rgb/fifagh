// Procedural canvas textures: pitch, balls, LED boards, nets, shirt numbers.
import * as THREE from 'three';

export const FIELD_W = 120; // plane size incl. run-off (x)
export const FIELD_H = 82;  // (z)
export const HALF_L = 52.5;
export const HALF_W = 34;

function canvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return c;
}

let _seed = 12345;
const rand = () => { _seed = (_seed * 16807) % 2147483647; return (_seed - 1) / 2147483646; };

export function makePitchTexture(renderer, size = 4096) {
  _seed = 777;
  const W = size, H = Math.round(size * FIELD_H / FIELD_W);
  const c = canvas(W, H);
  const g = c.getContext('2d');
  const s = W / FIELD_W;
  const X = (x) => (x + FIELD_W / 2) * s;
  const Z = (z) => (z + FIELD_H / 2) * s;

  // mowing stripes
  const stripes = 22;
  const stripeW = (HALF_L * 2) / stripes;
  g.fillStyle = '#2f7d32';
  g.fillRect(0, 0, W, H);
  for (let i = -3; i < stripes + 3; i++) {
    const x0 = -HALF_L + i * stripeW;
    g.fillStyle = i % 2 === 0 ? '#3b8f3a' : '#2c7a2f';
    g.fillRect(X(x0), 0, stripeW * s + 1, H);
  }
  // subtle cross stripes (checker mowing)
  g.globalAlpha = 0.06;
  for (let j = 0; j < 14; j++) {
    if (j % 2) continue;
    g.fillStyle = '#000';
    g.fillRect(0, Z(-FIELD_H / 2 + j * FIELD_H / 14), W, (FIELD_H / 14) * s);
  }
  g.globalAlpha = 1;
  // wear patches (goal mouths, centre)
  const patch = (x, z, r, a) => {
    const gr = g.createRadialGradient(X(x), Z(z), 0, X(x), Z(z), r * s);
    gr.addColorStop(0, `rgba(110,95,50,${a})`);
    gr.addColorStop(1, 'rgba(110,95,50,0)');
    g.fillStyle = gr;
    g.beginPath(); g.arc(X(x), Z(z), r * s, 0, Math.PI * 2); g.fill();
  };
  patch(-50, 0, 6, 0.28); patch(50, 0, 6, 0.28); patch(0, 0, 5, 0.12);
  patch(-41, 0, 4, 0.12); patch(41, 0, 4, 0.12);
  // large-scale colour variation
  for (let i = 0; i < 60; i++) {
    const x = (rand() - 0.5) * FIELD_W, z = (rand() - 0.5) * FIELD_H, r = 3 + rand() * 10;
    const gr = g.createRadialGradient(X(x), Z(z), 0, X(x), Z(z), r * s);
    const dark = rand() < 0.5;
    gr.addColorStop(0, dark ? 'rgba(0,30,0,0.10)' : 'rgba(150,200,90,0.07)');
    gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr;
    g.fillRect(X(x - r), Z(z - r), 2 * r * s, 2 * r * s);
  }
  // per-pixel grain
  const img = g.getImageData(0, 0, W, H);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const n = (Math.random() - 0.5) * 22;
    const n2 = Math.random() < 0.02 ? 18 : 0;
    d[i] = Math.max(0, Math.min(255, d[i] + n * 0.6));
    d[i + 1] = Math.max(0, Math.min(255, d[i + 1] + n + n2));
    d[i + 2] = Math.max(0, Math.min(255, d[i + 2] + n * 0.4));
  }
  g.putImageData(img, 0, 0);

  // pitch markings
  g.strokeStyle = 'rgba(245,250,245,0.92)';
  g.fillStyle = 'rgba(245,250,245,0.92)';
  g.lineWidth = Math.max(2, 0.12 * s);
  g.shadowColor = 'rgba(255,255,255,0.5)';
  g.shadowBlur = 0.06 * s;
  const rect = (x0, z0, x1, z1) => g.strokeRect(X(x0), Z(z0), (x1 - x0) * s, (z1 - z0) * s);
  const circ = (x, z, r, a0 = 0, a1 = Math.PI * 2) => { g.beginPath(); g.arc(X(x), Z(z), r * s, a0, a1); g.stroke(); };
  const dot = (x, z, r) => { g.beginPath(); g.arc(X(x), Z(z), r * s, 0, Math.PI * 2); g.fill(); };
  rect(-HALF_L, -HALF_W, HALF_L, HALF_W);
  g.beginPath(); g.moveTo(X(0), Z(-HALF_W)); g.lineTo(X(0), Z(HALF_W)); g.stroke();
  circ(0, 0, 9.15); dot(0, 0, 0.25);
  for (const side of [-1, 1]) {
    const gx = side * HALF_L;
    rect(Math.min(gx, gx - side * 16.5), -20.16, Math.max(gx, gx - side * 16.5), 20.16);
    rect(Math.min(gx, gx - side * 5.5), -9.16, Math.max(gx, gx - side * 5.5), 9.16);
    const px = gx - side * 11;
    dot(px, 0, 0.22);
    const a = Math.acos(5.5 / 9.15);
    if (side < 0) circ(px, 0, 9.15, -a, a); else circ(px, 0, 9.15, Math.PI - a, Math.PI + a);
    // corner arcs
    for (const zs of [-1, 1]) {
      const cz = zs * HALF_W;
      const start = side < 0 ? (zs < 0 ? 0 : -Math.PI / 2) : (zs < 0 ? Math.PI / 2 : Math.PI);
      circ(gx, cz, 1, start, start + Math.PI / 2);
    }
  }
  g.shadowBlur = 0;
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = renderer.capabilities.getMaxAnisotropy();
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  return tex;
}

// Fine tiled grass normal-ish roughness detail
export function makeGrassDetailTexture() {
  const c = canvas(256, 256);
  const g = c.getContext('2d');
  const img = g.createImageData(256, 256);
  for (let i = 0; i < img.data.length; i += 4) {
    const v = 150 + Math.random() * 105;
    img.data[i] = img.data[i + 1] = img.data[i + 2] = v;
    img.data[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(160, 110);
  return t;
}

// ---------- Ball textures (truncated icosahedron voronoi) ----------
const PHI = (1 + Math.sqrt(5)) / 2;
function icoVerts() {
  const v = [];
  for (const a of [-1, 1]) for (const b of [-1, 1]) {
    v.push([0, a, b * PHI], [a, b * PHI, 0], [b * PHI, 0, a]);
  }
  return v.map(norm);
}
function norm(p) { const l = Math.hypot(p[0], p[1], p[2]); return [p[0] / l, p[1] / l, p[2] / l]; }
function dodecaVerts() {
  // icosahedron face centres = dodecahedron vertices
  const v = [];
  for (const a of [-1, 1]) for (const b of [-1, 1]) for (const c of [-1, 1]) v.push([a, b, c]);
  const ip = 1 / PHI;
  for (const a of [-1, 1]) for (const b of [-1, 1]) {
    v.push([0, a * ip, b * PHI], [a * ip, b * PHI, 0], [b * PHI, 0, a * ip]);
  }
  return v.map(norm);
}
const PENTS = icoVerts();
const HEXES = dodecaVerts();
const CELLS = [...PENTS.map((p) => ({ p, pent: true })), ...HEXES.map((p) => ({ p, pent: false }))];

function hsl(h, s, l) {
  const c = new THREE.Color().setHSL(h, s, l);
  return [c.r * 255, c.g * 255, c.b * 255];
}
function hex(h) { const c = new THREE.Color(h); return [c.r * 255, c.g * 255, c.b * 255]; }
function hash3(x, y, z) { const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453; return s - Math.floor(s); }

export function makeBallMaterial(style, W = 1024) {
  const H = W / 2;
  const c = canvas(W, H), e = canvas(W, H);
  const g = c.getContext('2d'), ge = e.getContext('2d');
  const img = g.createImageData(W, H), eimg = ge.createImageData(W, H);
  let useEmissive = false;
  for (let y = 0; y < H; y++) {
    const theta = (y + 0.5) / H * Math.PI;
    const st = Math.sin(theta), ct = Math.cos(theta);
    for (let x = 0; x < W; x++) {
      const phi = (x + 0.5) / W * Math.PI * 2;
      const dx = -Math.cos(phi) * st, dy = ct, dz = Math.sin(phi) * st;
      let b1 = -2, b2 = -2, i1 = 0;
      for (let i = 0; i < CELLS.length; i++) {
        const p = CELLS[i].p;
        // pentagon cells are slightly smaller (weighted)
        const dot = dx * p[0] + dy * p[1] + dz * p[2] - (CELLS[i].pent ? 0.035 : 0);
        if (dot > b1) { b2 = b1; b1 = dot; i1 = i; } else if (dot > b2) b2 = dot;
      }
      const seam = (b1 - b2) < 0.012;
      const pent = CELLS[i1].pent;
      let col = [255, 255, 255], em = [0, 0, 0];
      switch (style) {
        case 'classic': col = pent ? [22, 22, 26] : [246, 246, 246]; break;
        case 'retro': { const v = 0.85 + hash3(i1, 1, 2) * 0.25; col = [150 * v, 88 * v, 45 * v]; break; }
        case 'pro': {
          const band = Math.sin(phi * 3 + dy * 4);
          col = band > 0.75 ? hex('#d7263d') : band < -0.8 ? hex('#1b4dff') : (band > 0.6 || band < -0.65) ? [20, 20, 30] : [250, 250, 252];
          break;
        }
        case 'gold': { const v = 0.85 + hash3(i1, 3, 1) * 0.2; col = [255 * v, 196 * v, 70 * v]; break; }
        case 'neon': col = pent ? hex('#39ff88') : [16, 18, 20]; if (pent) { em = hex('#39ff88'); useEmissive = true; } break;
        case 'ice': { const v = 0.8 + hash3(i1, 5, 7) * 0.3; col = [170 * v, 225 * v, 255 * Math.min(1, v)]; if (pent) { em = [40, 120, 170]; useEmissive = true; } break; }
        case 'inferno': {
          const n = Math.sin(phi * 7 + Math.sin(dy * 9) * 2) * 0.5 + 0.5;
          const t = (dy * 0.5 + 0.5) * 0.6 + n * 0.4;
          col = [255, 60 + 170 * t, 20 * t];
          if (t > 0.6) { em = [255, 120 * t, 0]; useEmissive = true; }
          if (pent) col = [30, 10, 6];
          break;
        }
        case 'rainbow': col = hsl((i1 * 0.137) % 1, 0.85, 0.55); break;
        case 'galaxy': {
          const n = Math.sin(dx * 5 + Math.sin(dz * 6)) * Math.cos(dy * 4 + dx * 2) * 0.5 + 0.5;
          col = [30 + 90 * n, 10 + 30 * n, 70 + 120 * n];
          const star = hash3(Math.floor(dx * 160), Math.floor(dy * 160), Math.floor(dz * 160));
          if (star > 0.985) { col = [255, 255, 255]; em = [255, 255, 255]; useEmissive = true; }
          break;
        }
        case 'diamond': { const v = hash3(i1, 9, 9); col = hsl(0.55 + v * 0.1, 0.25, 0.75 + v * 0.2); break; }
      }
      if (seam) {
        col = style === 'neon' ? hex('#39ff88') : style === 'gold' ? [120, 80, 20] : style === 'galaxy' ? [200, 150, 255] : col.map((v) => v * 0.45);
        if (style === 'neon' || style === 'galaxy') { em = col; useEmissive = true; }
      }
      const k = (y * W + x) * 4;
      img.data[k] = col[0]; img.data[k + 1] = col[1]; img.data[k + 2] = col[2]; img.data[k + 3] = 255;
      eimg.data[k] = em[0]; eimg.data[k + 1] = em[1]; eimg.data[k + 2] = em[2]; eimg.data[k + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);
  ge.putImageData(eimg, 0, 0);
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  const params = { map, roughness: 0.45, metalness: 0.0 };
  if (useEmissive) {
    const em = new THREE.CanvasTexture(e);
    em.colorSpace = THREE.SRGBColorSpace;
    params.emissiveMap = em;
    params.emissive = new THREE.Color(0xffffff);
    params.emissiveIntensity = style === 'inferno' ? 1.6 : 2.2;
  }
  switch (style) {
    case 'gold': params.metalness = 1; params.roughness = 0.22; break;
    case 'diamond': params.metalness = 0.9; params.roughness = 0.08; break;
    case 'ice': params.metalness = 0.3; params.roughness = 0.1; params.clearcoat = 1; break;
    case 'galaxy': params.roughness = 0.3; params.clearcoat = 1; break;
    case 'retro': params.roughness = 0.75; break;
    default: params.clearcoat = 0.6; params.clearcoatRoughness = 0.25;
  }
  return new THREE.MeshPhysicalMaterial(params);
}

export function makeLedTexture(homeTeam, awayTeam) {
  const c = canvas(2048, 128);
  const g = c.getContext('2d');
  const slots = [
    { t: 'STRIKE ZONE 26', bg: '#06122b', fg: '#33e1ff' },
    { t: homeTeam.name.toUpperCase(), bg: homeTeam.primary, fg: homeTeam.number },
    { t: 'VOLTA ENERGY', bg: '#101010', fg: '#c6ff00' },
    { t: 'NOVA MOBILE', bg: '#5a1fd1', fg: '#ffffff' },
    { t: awayTeam.name.toUpperCase(), bg: awayTeam.primary, fg: awayTeam.number },
    { t: 'AERO AIRWAYS', bg: '#c20e2f', fg: '#ffffff' },
    { t: 'PIXEL BANK', bg: '#0b3d2e', fg: '#5dffb0' },
    { t: 'FAIR PLAY', bg: '#ffffff', fg: '#0b1f4b' },
  ];
  const sw = 2048 / slots.length;
  slots.forEach((sl, i) => {
    g.fillStyle = sl.bg;
    g.fillRect(i * sw, 0, sw, 128);
    g.fillStyle = sl.fg;
    g.font = 'italic 900 52px "Segoe UI", Arial, sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(sl.t, i * sw + sw / 2, 66, sw - 20);
  });
  // LED pixel grid
  g.fillStyle = 'rgba(0,0,0,0.28)';
  for (let x = 0; x < 2048; x += 4) g.fillRect(x, 0, 1, 128);
  for (let y = 0; y < 128; y += 4) g.fillRect(0, y, 2048, 1);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = THREE.RepeatWrapping;
  t.anisotropy = 4;
  return t;
}

export function makeNetTexture() {
  const c = canvas(256, 256);
  const g = c.getContext('2d');
  g.clearRect(0, 0, 256, 256);
  g.strokeStyle = 'rgba(255,255,255,0.95)';
  g.lineWidth = 3;
  for (let i = 0; i <= 256; i += 32) {
    g.beginPath(); g.moveTo(i, 0); g.lineTo(i, 256); g.stroke();
    g.beginPath(); g.moveTo(0, i); g.lineTo(256, i); g.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

export function makeNumberTexture(num, color, name) {
  const c = canvas(256, 256);
  const g = c.getContext('2d');
  g.fillStyle = color;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  if (name) {
    g.font = '900 34px "Segoe UI", Arial, sans-serif';
    g.fillText(name.toUpperCase(), 128, 40, 230);
  }
  g.font = '900 150px "Segoe UI", Arial, sans-serif';
  g.fillText(String(num), 128, 150);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function makeGlowTexture() {
  const c = canvas(128, 128);
  const g = c.getContext('2d');
  const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  gr.addColorStop(0, 'rgba(255,255,255,1)');
  gr.addColorStop(0.2, 'rgba(255,250,230,0.6)');
  gr.addColorStop(1, 'rgba(255,240,200,0)');
  g.fillStyle = gr;
  g.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function makeFloodPanelTexture() {
  const c = canvas(256, 128);
  const g = c.getContext('2d');
  g.fillStyle = '#222';
  g.fillRect(0, 0, 256, 128);
  for (let y = 0; y < 4; y++) for (let x = 0; x < 8; x++) {
    const gr = g.createRadialGradient(16 + x * 32, 16 + y * 32, 0, 16 + x * 32, 16 + y * 32, 14);
    gr.addColorStop(0, '#ffffff');
    gr.addColorStop(0.6, '#fff4d6');
    gr.addColorStop(1, '#555');
    g.fillStyle = gr;
    g.beginPath(); g.arc(16 + x * 32, 16 + y * 32, 13, 0, Math.PI * 2); g.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
