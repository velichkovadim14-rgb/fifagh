import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { DEFAULT_KEYS, KEY_ACTIONS, keyName, TEAMS, BALLS, DIFFICULTIES, loadProfile, saveProfile, defaultProfile, teamById, ballById } from './data.js';
import { buildStadium, qualityPreset } from './world.js';
import { PlayerModel, makeKitMaterials } from './player.js';
import { makeBallMaterial, HALF_L, HALF_W } from './textures.js';
import { AudioEngine } from './audio.js';
import { Match } from './match.js';

const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];
const profile = loadProfile();
const S = profile.settings;
const audio = new AudioEngine();

// ======================================================= renderer
const canvas = $('#gl');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

const scene = new THREE.Scene();
scene.fog = new THREE.Fog(0x0a1124, 160, 520);
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.35;

const camera = new THREE.PerspectiveCamera(42, innerWidth / innerHeight, 0.1, 1500);
camera.position.set(0, 30, 70);

let composer = null, bloomPass = null;
function setupPipeline() {
  const Q = qualityPreset(S.quality);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, Q.ratio));
  renderer.setSize(innerWidth, innerHeight, false);
  renderer.shadowMap.enabled = Q.shadow > 0;
  if (composer) { composer.dispose(); composer = null; }
  if (S.bloom && S.quality !== 'low') {
    const size = renderer.getDrawingBufferSize(new THREE.Vector2());
    const rt = new THREE.WebGLRenderTarget(size.x, size.y, { type: THREE.HalfFloatType, samples: S.quality === 'ultra' || S.quality === 'high' ? 4 : 0 });
    composer = new EffectComposer(renderer, rt);
    composer.setPixelRatio(renderer.getPixelRatio());
    composer.setSize(innerWidth, innerHeight);
    composer.addPass(new RenderPass(scene, camera));
    bloomPass = new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), 0.55, 0.55, 0.88);
    composer.addPass(bloomPass);
    composer.addPass(new OutputPass());
  }
}
function onResize() {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight, false);
  if (composer) composer.setSize(innerWidth, innerHeight);
}
addEventListener('resize', onResize);

// ======================================================= input
class Input {
  constructor() {
    this.keys = new Set();
    this.pressed = new Set();
    this.touchAxis = { x: 0, y: 0 };
    this.touchDown = new Set();
    this.padPrev = {};
    this.rebuild();
    addEventListener('keydown', (e) => {
      const map = this.map;
      if (e.repeat) { if (map[e.code] && e.code !== 'Escape') e.preventDefault(); return; }
      this.keys.add(e.code);
      if (map[e.code]) { this.pressed.add(map[e.code]); if (game.match) e.preventDefault(); }
      if (e.code.startsWith('Arrow') && game.match) e.preventDefault();
    });
    addEventListener('keyup', (e) => this.keys.delete(e.code));
    addEventListener('blur', () => this.keys.clear());
  }
  rebuild() {
    // custom bindings; Escape always pauses and arrows always move
    const map = { Escape: 'pause' };
    for (const [act] of KEY_ACTIONS) {
      const code = S.keys[act];
      if (code && !['up', 'down', 'left', 'right'].includes(act)) map[code] = act;
    }
    this.map = map;
  }
  pollPad() {
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    const p = pads && [...pads].find((x) => x);
    this.pad = p || null;
    if (!p) return;
    const bmap = { 0: 'pass', 1: 'shoot', 3: 'lob', 2: 'switch', 4: 'switch', 9: 'pause' };
    for (const [i, act] of Object.entries(bmap)) {
      const d = p.buttons[i] && p.buttons[i].pressed;
      if (d && !this.padPrev[i]) this.pressed.add(act);
      this.padPrev[i] = d;
    }
  }
  axis() {
    let x = 0, y = 0;
    const k = this.keys;
    const b = S.keys;
    if (k.has(b.left) || k.has('ArrowLeft')) x -= 1;
    if (k.has(b.right) || k.has('ArrowRight')) x += 1;
    if (k.has(b.up) || k.has('ArrowUp')) y += 1;
    if (k.has(b.down) || k.has('ArrowDown')) y -= 1;
    if (x || y) { const l = Math.hypot(x, y); x /= l; y /= l; }
    x += this.touchAxis.x; y += this.touchAxis.y;
    if (this.pad) {
      const ax = this.pad.axes[0] || 0, ay = this.pad.axes[1] || 0;
      if (Math.hypot(ax, ay) > 0.18) { x += ax; y -= ay; }
    }
    const l = Math.hypot(x, y);
    if (l > 1) { x /= l; y /= l; }
    return { x, y };
  }
  down(act) {
    for (const [code, a] of Object.entries(this.map)) if (a === act && this.keys.has(code)) return true;
    if (this.touchDown.has(act)) return true;
    if (this.pad) {
      const b = this.pad.buttons;
      if (act === 'shoot' && b[1] && b[1].pressed) return true;
      if (act === 'sprint' && ((b[7] && b[7].value > 0.3) || (b[5] && b[5].pressed))) return true;
    }
    return false;
  }
  consume(act) {
    if (this.pressed.has(act)) { this.pressed.delete(act); return true; }
    return false;
  }
  clear() { this.pressed.clear(); }
}
const input = new Input();

// touch controls
(function setupTouch() {
  const stick = $('#stick'), knob = $('#knob');
  let sid = null, cx = 0, cy = 0;
  const R = 60;
  stick.addEventListener('pointerdown', (e) => {
    sid = e.pointerId; stick.setPointerCapture(sid);
    const r = stick.getBoundingClientRect(); cx = r.left + r.width / 2; cy = r.top + r.height / 2;
    move(e);
  });
  const move = (e) => {
    if (e.pointerId !== sid) return;
    let dx = e.clientX - cx, dy = e.clientY - cy;
    const l = Math.hypot(dx, dy);
    if (l > R) { dx *= R / l; dy *= R / l; }
    knob.style.transform = `translate(${dx}px, ${dy}px)`;
    input.touchAxis.x = dx / R; input.touchAxis.y = -dy / R;
  };
  stick.addEventListener('pointermove', move);
  const end = (e) => { if (e.pointerId !== sid) return; sid = null; knob.style.transform = ''; input.touchAxis.x = input.touchAxis.y = 0; };
  stick.addEventListener('pointerup', end); stick.addEventListener('pointercancel', end);
  for (const b of $$('.tbtn')) {
    const act = b.dataset.act;
    b.addEventListener('pointerdown', (e) => { e.preventDefault(); b.setPointerCapture(e.pointerId); input.touchDown.add(act); input.pressed.add(act); b.classList.add('active'); });
    const up = () => { input.touchDown.delete(act); b.classList.remove('active'); };
    b.addEventListener('pointerup', up); b.addEventListener('pointercancel', up);
  }
  $('#pause-btn').addEventListener('click', () => { if (game.match) hud.pause(); });
})();
function applyTouchLayout() {
  const t = $('#touch');
  t.classList.toggle('hidden', !touchEnabled());
  t.classList.toggle('lefty', S.touchLayout === 'left');
  t.style.setProperty('--tscale', { small: 0.8, normal: 1, large: 1.25 }[S.touchSize] || 1);
}
function touchEnabled() {
  if (S.touchControls === 'on') return true;
  if (S.touchControls === 'off') return false;
  return matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;
}

// ======================================================= HUD
const hud = {
  bannerT: 0, toastT: 0, fpsAcc: 0, fpsN: 0,
  mm: $('#minimap').getContext('2d'),
  banner(title, sub = '', dur = 2, team = null) {
    $('#banner-title').textContent = title;
    $('#banner-sub').textContent = sub;
    const b = $('#banner');
    b.classList.add('show');
    b.classList.toggle('goal', title === 'GOAL!');
    this.bannerT = dur;
  },
  toast(text) {
    const t = $('#toast');
    t.textContent = text;
    t.classList.add('show');
    this.toastT = 1.6;
  },
  setPlayer(p) {
    $('#pt-num').textContent = p.number;
    $('#pt-name').textContent = `${p.name.first[0]}. ${p.name.last}`.toUpperCase();
  },
  power(v) {
    const el = $('#power');
    if (v < 0) { el.classList.remove('show'); return; }
    el.classList.add('show');
    $('#power-fill').style.width = `${v * 100}%`;
  },
  pause() {
    if (!game.match || game.paused) return;
    game.paused = true;
    const [h, a] = game.match.teams;
    $('#pause-score').textContent = `${h.data.short} ${h.score} - ${a.score} ${a.data.short}`;
    show('pause');
  },
  setup(match) {
    const [h, a] = match.teams;
    $('#sb-hn').textContent = h.data.short; $('#sb-an').textContent = a.data.short;
    $('#sb-hc').style.background = h.data.primary; $('#sb-ac').style.background = a.data.primary;
    $('#minimap').classList.toggle('hidden', !S.minimap);
    applyTouchLayout();
    this.power(-1);
  },
  update(match, dt) {
    const [h, a] = match.teams;
    $('#sb-hs').textContent = h.score; $('#sb-as').textContent = a.score;
    const c = Math.floor(match.clock);
    $('#sb-clock').textContent = `${String(Math.floor(c / 60)).padStart(2, '0')}:${String(c % 60).padStart(2, '0')}`;
    if (this.bannerT > 0) { this.bannerT -= dt; if (this.bannerT <= 0) $('#banner').classList.remove('show'); }
    if (this.toastT > 0) { this.toastT -= dt; if (this.toastT <= 0) $('#toast').classList.remove('show'); }
    if (S.minimap) this.drawMinimap(match);
  },
  drawMinimap(match) {
    const g = this.mm, W = 210, H = 136, pad = 6;
    g.clearRect(0, 0, W, H);
    const sx = (W - pad * 2) / (HALF_L * 2), sz = (H - pad * 2) / (HALF_W * 2);
    const X = (x) => pad + (x + HALF_L) * sx, Z = (z) => pad + (z + HALF_W) * sz;
    g.strokeStyle = 'rgba(255,255,255,0.35)'; g.lineWidth = 1;
    g.strokeRect(X(-HALF_L), Z(-HALF_W), HALF_L * 2 * sx, HALF_W * 2 * sz);
    g.beginPath(); g.moveTo(X(0), Z(-HALF_W)); g.lineTo(X(0), Z(HALF_W)); g.stroke();
    g.beginPath(); g.arc(X(0), Z(0), 9.15 * sx, 0, Math.PI * 2); g.stroke();
    g.strokeRect(X(-HALF_L), Z(-20.16), 16.5 * sx, 40.32 * sz);
    g.strokeRect(X(HALF_L - 16.5), Z(-20.16), 16.5 * sx, 40.32 * sz);
    for (const t of match.teams) {
      g.fillStyle = t.data.primary;
      for (const p of t.players) {
        g.beginPath(); g.arc(X(p.pos.x), Z(p.pos.z), p === match.human ? 4.5 : 3.2, 0, Math.PI * 2); g.fill();
        if (p === match.human) { g.strokeStyle = '#29e3ff'; g.lineWidth = 2; g.stroke(); }
        else { g.strokeStyle = 'rgba(0,0,0,0.6)'; g.lineWidth = 1; g.stroke(); }
      }
    }
    g.fillStyle = '#fff';
    g.beginPath(); g.arc(X(match.ball.pos.x), Z(match.ball.pos.z), 2.6, 0, Math.PI * 2); g.fill();
  },
  fps(dt) {
    if (!S.showFps) { $('#fps').textContent = ''; return; }
    this.fpsAcc += dt; this.fpsN++;
    if (this.fpsAcc > 0.5) { $('#fps').textContent = `${Math.round(this.fpsN / this.fpsAcc)} FPS`; this.fpsAcc = 0; this.fpsN = 0; }
  },
};

// ======================================================= world / menu scene
const game = { match: null, paused: false, world: null, worldKey: '', screen: 'loading', opponent: null, settingsReturn: 'main', controlsReturn: 'main' };

function ensureWorld(home, away) {
  const key = `${S.quality}|${home.id}|${away.id}`;
  if (game.world && game.worldKey === key) return;
  if (game.world) { scene.remove(game.world.root); game.world.dispose(); }
  game.world = buildStadium(renderer, S.quality, home, away);
  game.worldKey = key;
  scene.add(game.world.root);
}

const showcase = { group: new THREE.Group(), model: null, ball: null, ballMats: {}, t: 0 };
scene.add(showcase.group);
function buildShowcase() {
  const team = teamById(profile.team);
  if (showcase.model) { showcase.group.remove(showcase.model.group); showcase.model.dispose(); for (const m of Object.values(showcase.kit)) m.dispose(); }
  showcase.kit = makeKitMaterials(team, false);
  showcase.model = new PlayerModel(team, showcase.kit, { number: 10, name: 'CAPTAIN', seed: 0.42 });
  showcase.model.group.rotation.y = 0.5;
  showcase.group.add(showcase.model.group);
  setShowcaseBall(profile.ball);
}
function ballMat(id, size = 1024) {
  const key = id + size;
  return showcase.ballMats[key] || (showcase.ballMats[key] = makeBallMaterial(ballById(id).style, size));
}
function setShowcaseBall(id) {
  if (!showcase.ball) {
    showcase.ball = new THREE.Mesh(new THREE.SphereGeometry(0.16, 48, 32), ballMat(id, 512));
    showcase.ball.castShadow = true;
    showcase.group.add(showcase.ball);
  }
  showcase.ball.material = ballMat(id, 512);
}
function updateMenuScene(dt) {
  showcase.t += dt;
  const t = showcase.t;
  const scr = game.screen;
  let target, look;
  if (scr === 'shop') {
    target = new THREE.Vector3(1.1, 0.75, 1.6); look = new THREE.Vector3(0.45, 0.35, 0.3);
  } else if (scr === 'teams' || scr === 'prematch') {
    target = new THREE.Vector3(-1.4 + Math.sin(t * 0.2) * 0.3, 1.4, 4.2); look = new THREE.Vector3(-0.2, 1.05, 0);
  } else {
    const a = t * 0.05;
    target = new THREE.Vector3(Math.sin(a) * 9 - 2, 2.6 + Math.sin(t * 0.13) * 0.4, Math.cos(a) * 9 + 1);
    look = new THREE.Vector3(1.4, 1.1, 0);
  }
  camera.position.lerp(target, Math.min(1, dt * 2));
  if (!showcase.look) showcase.look = look.clone();
  showcase.look.lerp(look, Math.min(1, dt * 2));
  camera.lookAt(showcase.look);
  if (camera.fov !== 42) { camera.fov = 42; camera.updateProjectionMatrix(); }
  if (showcase.model) {
    showcase.model.group.visible = scr !== 'shop';
    showcase.model.update(dt, 0);
    showcase.model.group.rotation.y = 0.35 + Math.sin(t * 0.4) * 0.25;
  }
  if (showcase.ball) {
    const bounce = Math.abs(Math.sin(t * 2.2));
    showcase.ball.position.set(0.45, scr === 'shop' ? 0.35 + Math.sin(t * 1.5) * 0.05 : 0.16 + bounce * 0.5, 0.35);
    showcase.ball.rotation.y += dt * (scr === 'shop' ? 1.2 : 2);
    showcase.ball.rotation.x += dt * 0.6;
  }
  game.world && game.world.update(dt);
}

// ======================================================= UI helpers
function crestHTML(team, cls = 'crest') {
  return `<div class="${cls} crest" style="background:linear-gradient(135deg, ${team.primary} 55%, ${team.secondary} 55%);color:${team.number}">${team.short}</div>`;
}
const SCREENS = ['main', 'teams', 'shop', 'prematch', 'settings', 'controls', 'pause', 'results'];
function show(name) {
  for (const s of SCREENS) $(`#menu-${s}`).classList.toggle('show', s === name);
  game.screen = name;
  const inMenu = !game.match;
  $('#topbar').classList.toggle('hidden', !inMenu || name === 'results');
  if (name === 'main') renderMain();
  if (name === 'teams') renderTeams();
  if (name === 'shop') renderShop();
  if (name === 'prematch') renderPrematch();
  if (name === 'settings') renderSettings();
  if (name === 'controls') renderControls('#controls-table');
  showcase.group.visible = inMenu;
}
function hideMenus() { for (const s of SCREENS) $(`#menu-${s}`).classList.remove('show'); game.screen = 'match'; }

function updateTop() {
  $('#coinval').textContent = profile.coins.toLocaleString();
  const t = teamById(profile.team);
  $('#topteam').innerHTML = `${crestHTML(t)}<span>${t.name.toUpperCase()}</span>`;
}
function bumpCoins() { const c = $('.coins'); c.classList.remove('bump'); void c.offsetWidth; c.classList.add('bump'); }

function confirmModal(title, text) {
  return new Promise((res) => {
    $('#modal-title').textContent = title;
    $('#modal-text').textContent = text;
    $('#modal').classList.add('show');
    const done = (v) => { $('#modal').classList.remove('show'); $('#modal-yes').onclick = $('#modal-no').onclick = null; res(v); };
    $('#modal-yes').onclick = () => done(true);
    $('#modal-no').onclick = () => done(false);
  });
}

document.addEventListener('click', (e) => {
  audio.init();
  audio.setVolumes(S.masterVolume, S.crowdVolume, S.sfxVolume);
  const go = e.target.closest('[data-go]');
  if (go) { audio.click(); show(go.dataset.go); }
  else if (e.target.closest('button')) audio.click();
}, true);

// ---------- main
function renderMain() {
  updateTop();
  const st = profile.stats;
  $('#career').innerHTML = [
    ['Played', st.played], ['Won', st.won], ['Drawn', st.drawn], ['Lost', st.lost], ['Goals', st.gf], ['Balls', `${profile.owned.length}/${BALLS.length}`],
  ].map(([k, v]) => `<div><b>${v}</b><small>${k}</small></div>`).join('');
}

// ---------- teams
function statBars(s) {
  return `<div class="bars">${[['PAC', s.pac], ['SHO', s.sho], ['PAS', s.pas], ['DEF', s.def]].map(([k, v]) => `<div class="bar"><span>${k}</span><i style="--v:${v}%"></i><span>${v}</span></div>`).join('')}</div>`;
}
function renderTeams() {
  updateTop();
  $('#teamgrid').innerHTML = TEAMS.map((t) => `
    <div class="team-card ${t.id === profile.team ? 'selected' : ''}" data-team="${t.id}">
      <div class="kit" style="background:radial-gradient(circle at 30% 70%, ${t.primary}, ${t.secondary} 120%);opacity:.35"></div>
      ${crestHTML(t, 'big-crest')}
      <h3>${t.name}</h3>
      ${t.id === profile.team ? '<span class="tag">Your team</span>' : ''}
      ${statBars(t.stats)}
      <div class="ovr">${t.overall}<small>OVR</small></div>
    </div>`).join('');
  for (const c of $$('.team-card')) c.onclick = () => {
    profile.team = c.dataset.team;
    if (game.opponent === profile.team) game.opponent = null;
    saveProfile(profile);
    buildShowcase();
    renderTeams();
  };
}

// ---------- shop
const thumbCache = {};
let thumbRenderer = null;
function ballThumb(id) {
  if (thumbCache[id]) return thumbCache[id];
  if (!thumbRenderer) {
    thumbRenderer = { r: new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true }), s: new THREE.Scene(), c: new THREE.PerspectiveCamera(30, 1, 0.1, 10) };
    const { r, s, c } = thumbRenderer;
    r.setSize(160, 160); r.outputColorSpace = THREE.SRGBColorSpace; r.toneMapping = THREE.ACESFilmicToneMapping;
    s.environment = pmremThumb(r);
    s.add(new THREE.HemisphereLight(0xffffff, 0x334455, 1.2));
    const d = new THREE.DirectionalLight(0xffffff, 2.5); d.position.set(2, 3, 4); s.add(d);
    c.position.set(0, 0, 1.25);
    thumbRenderer.mesh = new THREE.Mesh(new THREE.SphereGeometry(0.16, 48, 32));
    thumbRenderer.mesh.rotation.set(0.4, 0.6, 0);
    s.add(thumbRenderer.mesh);
  }
  const { r, s, c, mesh } = thumbRenderer;
  mesh.material = makeBallMaterial(ballById(id).style, 256);
  r.render(s, c);
  thumbCache[id] = r.domElement.toDataURL();
  mesh.material.map.dispose(); if (mesh.material.emissiveMap) mesh.material.emissiveMap.dispose(); mesh.material.dispose();
  return thumbCache[id];
}
function pmremThumb(r) { const p = new THREE.PMREMGenerator(r); const t = p.fromScene(new RoomEnvironment(), 0.04).texture; return t; }
function renderShop() {
  updateTop();
  $('#ballgrid').innerHTML = BALLS.map((b) => {
    const owned = profile.owned.includes(b.id);
    const eq = profile.ball === b.id;
    const canBuy = profile.coins >= b.price;
    const st = b.stats;
    return `<div class="ball-card ${eq ? 'equipped' : ''}" data-ball="${b.id}">
      ${eq ? '<span class="tag">Equipped</span>' : owned ? '<span class="tag dim">Owned</span>' : b.price >= 2500 ? '<span class="tag gold">Rare</span>' : ''}
      <div class="thumb"><img src="${ballThumb(b.id)}" alt=""></div>
      <h3>${b.name}</h3>
      <p>${b.desc}</p>
      <div class="bars" style="width:100%">
        <div class="bar"><span>PWR</span><i style="--v:${Math.round((st.power - 0.9) / 0.35 * 100)}%"></i><span>${Math.round(st.power * 100)}</span></div>
        <div class="bar"><span>CRV</span><i style="--v:${st.curve * 200}%"></i><span>${Math.round(st.curve * 100)}</span></div>
        <div class="bar"><span>CTL</span><i style="--v:${Math.round((st.control - 0.9) / 0.35 * 100)}%"></i><span>${Math.round(st.control * 100)}</span></div>
      </div>
      ${owned
        ? `<button class="btn ${eq ? '' : 'primary'}" data-equip="${b.id}" ${eq ? 'disabled' : ''}>${eq ? 'Equipped' : 'Equip'}</button>`
        : `<button class="btn primary" data-buy="${b.id}" ${canBuy ? '' : 'disabled'}><span class="price"><span class="coin"></span>${b.price.toLocaleString()}</span>&nbsp;Buy</button>`}
    </div>`;
  }).join('');
  for (const c of $$('.ball-card')) c.onmouseenter = () => setShowcaseBall(c.dataset.ball);
  $('#ballgrid').onmouseleave = () => setShowcaseBall(profile.ball);
  for (const b of $$('[data-equip]')) b.onclick = () => { profile.ball = b.dataset.equip; saveProfile(profile); setShowcaseBall(profile.ball); renderShop(); };
  for (const b of $$('[data-buy]')) b.onclick = async () => {
    const ball = ballById(b.dataset.buy);
    if (profile.coins < ball.price) { audio.error(); return; }
    const ok = await confirmModal(`Buy ${ball.name}?`, `This costs ${ball.price.toLocaleString()} coins. You have ${profile.coins.toLocaleString()}.`);
    if (!ok) return;
    profile.coins -= ball.price;
    profile.owned.push(ball.id);
    profile.ball = ball.id;
    saveProfile(profile);
    audio.coins();
    bumpCoins();
    setShowcaseBall(ball.id);
    renderShop();
  };
}

// ---------- prematch
const SEG_OPTIONS = {
  difficulty: Object.entries(DIFFICULTIES).map(([k, v]) => [k, v.label]),
  matchLength: [[2, '2 min'], [4, '4 min'], [6, '6 min'], [10, '10 min']],
  camera: [['broadcast', 'Broadcast'], ['close', 'Close'], ['tactical', 'Tactical'], ['stadium', 'Stadium']],
  quality: [['low', 'Low'], ['medium', 'Medium'], ['high', 'High'], ['ultra', 'Ultra']],
  touchControls: [['auto', 'Auto'], ['on', 'On'], ['off', 'Off']],
  touchSize: [['small', 'Small'], ['normal', 'Normal'], ['large', 'Large']],
  touchLayout: [['right', 'Right-handed'], ['left', 'Left-handed']],
};
function winReward(diffKey) { return Math.round(250 * DIFFICULTIES[diffKey].reward); }
function renderSegs(root) {
  for (const seg of root.querySelectorAll('.seg')) {
    const key = seg.dataset.setting;
    seg.innerHTML = SEG_OPTIONS[key].map(([v, l]) => `<button class="${String(S[key]) === String(v) ? 'on' : ''}" data-v="${v}">${l}</button>`).join('');
    for (const b of seg.querySelectorAll('button')) b.onclick = () => {
      const v = SEG_OPTIONS[key].find(([x]) => String(x) === b.dataset.v)[0];
      setSetting(key, v);
      renderSegs(root);
      if (root === $('#menu-prematch')) renderPrematch();
    };
  }
}
function pickOpponent() {
  if (!game.opponent || game.opponent === profile.team) {
    const others = TEAMS.filter((t) => t.id !== profile.team);
    game.opponent = others[Math.floor(Math.random() * others.length)].id;
  }
  return teamById(game.opponent);
}
function vsCard(t) { return `${crestHTML(t, 'big-crest')}<h3>${t.name}</h3><div class="ovr">${t.overall} <small>OVR</small></div>${statBars(t.stats)}`; }
function renderPrematch() {
  updateTop();
  const home = teamById(profile.team), away = pickOpponent();
  $('#vs-home').innerHTML = vsCard(home);
  $('#vs-away').innerHTML = vsCard(away);
  renderSegs($('#menu-prematch'));
  const b = ballById(profile.ball);
  $('#pm-ball').innerHTML = `<img src="${ballThumb(b.id)}" alt=""><span>${b.name}</span><button class="btn small" data-go="shop" style="margin-left:auto">Change</button>`;
  $('#pm-reward').innerHTML = `<span class="coin"></span>${winReward(S.difficulty)}+ <small style="font-size:12px;color:var(--muted)">&nbsp;per win</small>`;
}
function cycleOpp(d) {
  const others = TEAMS.filter((t) => t.id !== profile.team);
  let i = others.findIndex((t) => t.id === game.opponent);
  i = (i + d + others.length) % others.length;
  game.opponent = others[i].id;
  renderPrematch();
}
$('#opp-prev').onclick = () => cycleOpp(-1);
$('#opp-next').onclick = () => cycleOpp(1);

// ---------- settings
function setSetting(key, v) {
  const old = S[key];
  S[key] = v;
  saveProfile(profile);
  if (key === 'masterVolume' || key === 'crowdVolume' || key === 'sfxVolume') audio.setVolumes(S.masterVolume, S.crowdVolume, S.sfxVolume);
  if ((key === 'quality' || key === 'bloom') && old !== v) {
    setupPipeline();
    if (key === 'quality') {
      const home = game.match ? game.match.teams[0].data : teamById(profile.team);
      const away = game.match ? game.match.teams[1].data : pickOpponent();
      ensureWorld(home, away);
      if (game.match) game.match.world = game.world;
    }
  }
  if (game.match) {
    if (key === 'difficulty') game.match.diff = DIFFICULTIES[v];
    if (key === 'minimap' || key.startsWith('touch')) hud.setup(game.match);
  }
}
function renderSettings() {
  const root = $('#menu-settings');
  renderSegs(root);
  for (const t of root.querySelectorAll('.toggle')) {
    const key = t.dataset.setting;
    t.classList.toggle('on', !!S[key]);
    t.onclick = () => { setSetting(key, !S[key]); t.classList.toggle('on', !!S[key]); audio.click(); };
  }
  for (const r of root.querySelectorAll('input[type=range]')) {
    const key = r.dataset.setting;
    r.value = S[key];
    r.oninput = () => setSetting(key, parseFloat(r.value));
  }
  renderControls('#controls-table-s');
  renderKeybinds();
  const diffSeg = root.querySelector('.seg[data-setting="difficulty"]');
  diffSeg.closest('.setting').style.opacity = game.match ? 0.5 : 1;
  diffSeg.style.pointerEvents = game.match ? 'none' : '';
}
for (const tab of $$('#settings-tabs .tab')) tab.onclick = () => {
  for (const t of $$('#settings-tabs .tab')) t.classList.toggle('active', t === tab);
  for (const b of $$('#menu-settings .tab-body')) b.classList.toggle('hidden', b.dataset.body !== tab.dataset.tab);
};
$('#settings-back').onclick = () => { listening = null; show(game.settingsReturn); };
$('#controls-back').onclick = () => show(game.controlsReturn);
$$('#menu-main [data-go="settings"]').forEach((b) => b.addEventListener('click', () => { game.settingsReturn = 'main'; }, true));
$$('#menu-main [data-go="controls"]').forEach((b) => b.addEventListener('click', () => { game.controlsReturn = 'main'; }, true));
$('#reset-btn').onclick = async () => {
  const ok = await confirmModal('Reset all progress?', 'Your coins, balls, team and career stats will be wiped.');
  if (!ok) return;
  const d = defaultProfile();
  Object.assign(profile, { ...d, settings: S });
  saveProfile(profile);
  buildShowcase();
  updateTop();
  hud.toast('Progress reset');
};

function renderControls(sel) {
  const k = (act) => `<kbd>${keyName(S.keys[act])}</kbd>`;
  const rows = [
    ['Move', `${k('up')}${k('left')}${k('down')}${k('right')} / Arrows`, 'Left stick', 'Joystick'],
    ['Sprint', k('sprint'), 'RT / RB', 'SPRINT'],
    ['Shoot (hold for power)', k('shoot'), 'B', 'SHOOT'],
    ['Pass', k('pass'), 'A', 'PASS'],
    ['Lob / cross', k('lob'), 'Y', 'LOB'],
    ['Tackle (defending)', k('shoot'), 'B', 'SHOOT'],
    ['Switch player', k('switch'), 'X / LB', 'SWITCH'],
    ['Pause', `${k('pause')} / <kbd>Esc</kbd>`, 'Start', '❚❚'],
  ];
  $(sel).innerHTML = '<div class="h">Action</div><div class="h">Keyboard</div><div class="h">Gamepad</div><div class="h">Touch</div>' +
    rows.map((r) => r.map((c) => `<div>${c}</div>`).join('')).join('') +
    '<div style="grid-column:1/-1;color:var(--muted);font-size:13px">Tip: hold a direction while shooting to aim at a corner — up/down picks the post. Over-power it and it flies over the bar! Change keys in Settings › Controls.</div>';
}

// ---------- key rebinding
let listening = null;
function renderKeybinds() {
  $('#keybinds').innerHTML = KEY_ACTIONS.map(([act, label]) =>
    `<div class="kb-row"><span>${label}</span><button class="kb-btn ${listening === act ? 'listening' : ''}" data-act="${act}">${listening === act ? 'Press a key…' : keyName(S.keys[act])}</button></div>`).join('');
  for (const b of $$('#keybinds .kb-btn')) b.onclick = () => { listening = listening === b.dataset.act ? null : b.dataset.act; renderKeybinds(); };
}
addEventListener('keydown', (e) => {
  if (!listening) return;
  e.preventDefault();
  e.stopImmediatePropagation();
  if (e.code === 'Escape') { listening = null; renderKeybinds(); return; }
  const keys = { ...S.keys };
  // swap if this key is already used by another action
  const clash = Object.keys(keys).find((a) => keys[a] === e.code && a !== listening);
  if (clash) keys[clash] = keys[listening];
  keys[listening] = e.code;
  listening = null;
  setSetting('keys', keys);
  input.rebuild();
  audio.click();
  renderKeybinds();
  renderControls('#controls-table-s');
  if (clash && game.match) hud.toast(`Swapped with ${KEY_ACTIONS.find(([a]) => a === clash)[1]}`);
}, true);
$('#keys-reset').onclick = () => { setSetting('keys', { ...DEFAULT_KEYS }); input.rebuild(); listening = null; renderKeybinds(); renderControls('#controls-table-s'); };

// ---------- pause
$('#resume-btn').onclick = () => { game.paused = false; hideMenus(); input.clear(); };
$('#pause-settings').onclick = () => { game.settingsReturn = 'pause'; show('settings'); };
$('#pause-controls').onclick = () => { game.controlsReturn = 'pause'; show('controls'); };
$('#quit-btn').onclick = async () => {
  const ok = await confirmModal('Quit match?', 'You will not earn any coins for this match.');
  if (ok) endMatch(null);
};

// ======================================================= match flow
async function startMatch() {
  const home = teamById(profile.team), away = pickOpponent();
  audio.init();
  audio.setVolumes(S.masterVolume, S.crowdVolume, S.sfxVolume);
  hideMenus();
  $('#topbar').classList.add('hidden');
  showLoading('Entering the stadium…', 40);
  await frame(); await frame();
  ensureWorld(home, away);
  game.match = new Match({
    scene, camera, home, away, ball: ballById(profile.ball), settings: S, audio, input, hud, world: game.world,
    onEnd: (res) => endMatch(res),
  });
  showcase.group.visible = false;
  hud.setup(game.match);
  $('#hud').classList.remove('hidden');
  input.clear();
  game.paused = false;
  setLoad(100);
  hideLoading();
}
$('#kickoff-btn').onclick = startMatch;
$('#start-btn').onclick = startMatch;

function endMatch(res) {
  const m = game.match;
  if (!m) return;
  m.dispose();
  game.match = null;
  game.paused = false;
  $('#hud').classList.add('hidden');
  hud.power(-1);
  $('#banner').classList.remove('show');
  audio.setCrowd(0.18, 1.5);
  showcase.group.visible = true;
  camera.fov = 42; camera.updateProjectionMatrix();
  if (!res) { show('main'); return; }
  // rewards
  const d = DIFFICULTIES[S.difficulty];
  const diff = res.hs - res.as;
  let coins, outcome;
  if (diff > 0) { coins = Math.round((250 + diff * 50 + res.hs * 10) * d.reward); outcome = 'VICTORY'; profile.stats.won++; }
  else if (diff === 0) { coins = Math.round((80 + res.hs * 10) * d.reward); outcome = 'DRAW'; profile.stats.drawn++; }
  else { coins = Math.round(20 * d.reward); outcome = 'DEFEAT'; profile.stats.lost++; }
  profile.stats.played++;
  profile.stats.gf += res.hs;
  profile.stats.ga += res.as;
  profile.coins += coins;
  saveProfile(profile);

  const o = $('#res-outcome');
  o.textContent = outcome;
  o.className = 'res-outcome ' + (diff > 0 ? '' : diff === 0 ? 'draw' : 'loss');
  $('#res-home').innerHTML = `${crestHTML(res.home, 'big-crest')}${res.home.name}`;
  $('#res-away').innerHTML = `${crestHTML(res.away, 'big-crest')}${res.away.name}`;
  $('#res-hs').textContent = res.hs; $('#res-as').textContent = res.as;
  const sc = (side) => res.events.filter((e) => e.team === side).map((e) => `⚽ ${e.name} ${e.min}'`).join('<br>');
  $('#res-scorers').innerHTML = `<div>${sc(0)}</div><div>${sc(1)}</div>`;
  const st = res.stats;
  const row = (label, a, b) => {
    const tot = a + b || 1;
    return `<div class="rs"><span>${a}</span><div><div class="lbl">${label}</div><div class="track"><i style="width:${a / tot * 100}%;background:${res.home.primary}"></i><i style="width:${b / tot * 100}%;background:${res.away.primary}"></i></div></div><span>${b}</span></div>`;
  };
  $('#res-stats').innerHTML = row('Possession %', st.possession[0], st.possession[1]) + row('Shots', st.shots[0], st.shots[1]) + row('On target', st.onTarget[0], st.onTarget[1]);
  show('results');
  // count-up
  const el = $('#res-coins');
  let shown = 0;
  const step = Math.max(1, Math.ceil(coins / 40));
  const iv = setInterval(() => {
    shown = Math.min(coins, shown + step);
    el.textContent = shown;
    if (shown >= coins) { clearInterval(iv); if (coins > 0) audio.coins(); }
  }, 30);
}
$('#res-continue').onclick = () => { show('main'); bumpCoins(); };

// ======================================================= loading
function showLoading(text, pct) { $('#loading').classList.add('show'); $('#loadtext').textContent = text; setLoad(pct); }
function setLoad(p) { $('#loadfill').style.width = p + '%'; }
function hideLoading() { setTimeout(() => $('#loading').classList.remove('show'), 150); }
const frame = () => new Promise((r) => requestAnimationFrame(() => r()));

// ======================================================= loop
let last = performance.now();
function loop(now) {
  requestAnimationFrame(loop);
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  input.pollPad();
  if (game.match) {
    if (!game.paused) game.match.update(dt);
    else if (input.consume('pause') && game.screen === 'pause') { game.paused = false; hideMenus(); }
  } else {
    updateMenuScene(dt);
  }
  hud.fps(dt);
  if (composer) composer.render(dt); else renderer.render(scene, camera);
}

async function boot() {
  setLoad(10);
  await frame();
  setupPipeline();
  setLoad(30);
  $('#loadtext').textContent = 'Laying the pitch…';
  await frame();
  ensureWorld(teamById(profile.team), pickOpponent());
  setLoad(75);
  $('#loadtext').textContent = 'Warming up players…';
  await frame();
  buildShowcase();
  setLoad(100);
  updateTop();
  requestAnimationFrame(loop);
  hideLoading();
  show('main');
}
boot();
// debug hook for automated testing
window.__game = { game, profile, input, startMatch };
