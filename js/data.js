// Static game data + persistent profile (coins, team, balls, settings).

export const TEAMS = [
  { id: 'thunder', name: 'Thunder FC',      short: 'THU', primary: '#f5c518', secondary: '#141414', shorts: '#141414', socks: '#f5c518', number: '#141414', gk: '#21c46b', stats: { pac: 84, sho: 83, pas: 80, def: 77 } },
  { id: 'royal',   name: 'Royal Lions',     short: 'RYL', primary: '#f4f4f6', secondary: '#5b2a86', shorts: '#5b2a86', socks: '#f4f4f6', number: '#5b2a86', gk: '#ff8a00', stats: { pac: 82, sho: 86, pas: 87, def: 80 } },
  { id: 'crimson', name: 'Crimson Eagles',  short: 'CRE', primary: '#c8102e', secondary: '#ffffff', shorts: '#ffffff', socks: '#c8102e', number: '#ffffff', gk: '#1fa2ff', stats: { pac: 85, sho: 84, pas: 82, def: 79 } },
  { id: 'azure',   name: 'Azure Sharks',    short: 'AZS', primary: '#1565c0', secondary: '#ffffff', shorts: '#0d3a73', socks: '#1565c0', number: '#ffffff', gk: '#ffd400', stats: { pac: 88, sho: 79, pas: 81, def: 78 } },
  { id: 'emerald', name: 'Emerald City',    short: 'EMC', primary: '#0f8a4a', secondary: '#ffffff', shorts: '#ffffff', socks: '#0f8a4a', number: '#ffffff', gk: '#e91e63', stats: { pac: 80, sho: 78, pas: 85, def: 84 } },
  { id: 'shadow',  name: 'Shadow Wolves',   short: 'SHW', primary: '#1c1c22', secondary: '#39ff88', shorts: '#1c1c22', socks: '#39ff88', number: '#39ff88', gk: '#ff3b3b', stats: { pac: 86, sho: 85, pas: 78, def: 82 } },
  { id: 'solar',   name: 'Solar United',    short: 'SOL', primary: '#ff6a13', secondary: '#0b1f4b', shorts: '#0b1f4b', socks: '#ff6a13', number: '#0b1f4b', gk: '#7cff00', stats: { pac: 83, sho: 81, pas: 83, def: 81 } },
  { id: 'frost',   name: 'Frost Giants',    short: 'FRG', primary: '#8fd3ff', secondary: '#0a2540', shorts: '#ffffff', socks: '#8fd3ff', number: '#0a2540', gk: '#ff5ac8', stats: { pac: 78, sho: 80, pas: 84, def: 88 } },
  { id: 'phoenix', name: 'Phoenix Rising',  short: 'PHX', primary: '#7a0019', secondary: '#ffb81c', shorts: '#7a0019', socks: '#ffb81c', number: '#ffb81c', gk: '#00e5ff', stats: { pac: 87, sho: 88, pas: 84, def: 76 } },
  { id: 'atlas',   name: 'Atlas Rovers',    short: 'ATR', primary: '#00796b', secondary: '#fafafa', shorts: '#263238', socks: '#fafafa', number: '#fafafa', gk: '#ffeb3b', stats: { pac: 79, sho: 77, pas: 79, def: 80 } },
];
for (const t of TEAMS) {
  const s = t.stats;
  t.overall = Math.round((s.pac + s.sho + s.pas + s.def) / 4);
}

// Ball catalogue. stats: power = shot/pass speed multiplier, curve = swerve amount, control = easier first touch
export const BALLS = [
  { id: 'classic',  name: 'Classic',        price: 0,    style: 'classic', desc: 'The timeless black & white match ball.',          stats: { power: 1.00, curve: 0.00, control: 1.00 } },
  { id: 'retro',    name: 'Retro Leather',  price: 200,  style: 'retro',   desc: 'Hand-stitched vintage leather. Old school cool.',  stats: { power: 0.98, curve: 0.05, control: 1.05 } },
  { id: 'pro',      name: 'Pro Strike',     price: 400,  style: 'pro',     desc: 'Tournament grade with aero swoosh panels.',       stats: { power: 1.05, curve: 0.15, control: 1.05 }, trail: '#7fb2ff' },
  { id: 'neon',     name: 'Neon Volt',      price: 800,  style: 'neon',    desc: 'Glows under the floodlights. Electric trail.',    stats: { power: 1.07, curve: 0.20, control: 1.05 }, trail: '#39ff88', glow: '#39ff88' },
  { id: 'ice',      name: 'Ice Crystal',    price: 1000, style: 'ice',     desc: 'Frozen crystal finish. Silky first touch.',       stats: { power: 1.06, curve: 0.25, control: 1.15 }, trail: '#a8e8ff', glow: '#6fd6ff' },
  { id: 'inferno',  name: 'Inferno',        price: 1200, style: 'inferno', desc: 'Leaves a blazing trail on every strike.',         stats: { power: 1.12, curve: 0.20, control: 1.05 }, trail: '#ff6a00', glow: '#ff4d00' },
  { id: 'rainbow',  name: 'Prism',          price: 1500, style: 'rainbow', desc: 'Every panel a different colour. Pure flair.',     stats: { power: 1.08, curve: 0.35, control: 1.10 }, trail: 'rainbow' },
  { id: 'gold',     name: 'Golden Glory',   price: 2500, style: 'gold',    desc: 'Polished 24k finish for true champions.',         stats: { power: 1.15, curve: 0.30, control: 1.15 }, trail: '#ffd34d', glow: '#ffb300' },
  { id: 'galaxy',   name: 'Galaxy',         price: 4000, style: 'galaxy',  desc: 'A universe of stars wrapped around a football.',  stats: { power: 1.18, curve: 0.40, control: 1.20 }, trail: '#b56cff', glow: '#9d4dff' },
  { id: 'diamond',  name: 'Diamond Elite',  price: 7500, style: 'diamond', desc: 'The rarest ball in the game. Unstoppable.',        stats: { power: 1.25, curve: 0.50, control: 1.25 }, trail: '#ffffff', glow: '#d8f3ff' },
];

export const DIFFICULTIES = {
  easy:      { label: 'Amateur',   mult: 0.8,  reward: 0.75, speed: 0.88, tackle: 0.45, shoot: 0.55, keeper: 0.40, react: 0.55 },
  normal:    { label: 'Pro',       mult: 1.0,  reward: 1.0,  speed: 0.97, tackle: 0.75, shoot: 0.75, keeper: 0.55, react: 0.40 },
  hard:      { label: 'World Class', mult: 1.2, reward: 1.5, speed: 1.04, tackle: 1.05, shoot: 0.90, keeper: 0.68, react: 0.28 },
  legendary: { label: 'Legendary', mult: 1.4,  reward: 2.0,  speed: 1.10, tackle: 1.40, shoot: 1.00, keeper: 0.80, react: 0.18 },
};

export const DEFAULT_KEYS = {
  up: 'KeyW', down: 'KeyS', left: 'KeyA', right: 'KeyD',
  sprint: 'ShiftLeft', shoot: 'Space', pass: 'KeyE', lob: 'KeyR', switch: 'KeyQ', pause: 'KeyP',
};
export const KEY_ACTIONS = [
  ['up', 'Move up'], ['down', 'Move down'], ['left', 'Move left'], ['right', 'Move right'],
  ['sprint', 'Sprint'], ['shoot', 'Shoot / Tackle'], ['pass', 'Pass'], ['lob', 'Lob / Cross'],
  ['switch', 'Switch player'], ['pause', 'Pause'],
];
export function keyName(code) {
  if (!code) return '—';
  const named = { Space: 'Space', ShiftLeft: 'L-Shift', ShiftRight: 'R-Shift', ControlLeft: 'L-Ctrl', ControlRight: 'R-Ctrl', AltLeft: 'L-Alt', AltRight: 'R-Alt',
    ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→', Enter: 'Enter', Tab: 'Tab', Backspace: 'Backspace', CapsLock: 'Caps',
    Semicolon: ';', Quote: "'", Comma: ',', Period: '.', Slash: '/', Backslash: '\\', BracketLeft: '[', BracketRight: ']', Minus: '-', Equal: '=', Backquote: '`' };
  if (named[code]) return named[code];
  if (code.startsWith('Key')) return code.slice(3);
  if (code.startsWith('Digit')) return code.slice(5);
  if (code.startsWith('Numpad')) return 'Num ' + code.slice(6);
  return code;
}

export const DEFAULT_SETTINGS = {
  quality: 'high',        // low | medium | high | ultra
  difficulty: 'normal',
  matchLength: 4,         // real minutes for a full 90
  camera: 'broadcast',    // broadcast | close | tactical | stadium
  autoSwitch: true,
  minimap: true,
  showFps: false,
  masterVolume: 0.8,
  crowdVolume: 0.7,
  sfxVolume: 0.9,
  touchControls: 'auto',  // auto | on | off
  touchSize: 'normal',    // small | normal | large
  touchLayout: 'right',   // right = buttons on the right, left = left-handed
  keys: { ...DEFAULT_KEYS },
  bloom: true,
};

const KEY = 'strikezone26_profile_v1';

export function defaultProfile() {
  return {
    coins: 500,
    team: 'thunder',
    ball: 'classic',
    owned: ['classic'],
    stats: { played: 0, won: 0, drawn: 0, lost: 0, gf: 0, ga: 0 },
    settings: { ...DEFAULT_SETTINGS, keys: { ...DEFAULT_KEYS } },
  };
}

export function loadProfile() {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return defaultProfile();
    const p = JSON.parse(raw);
    const d = defaultProfile();
    return {
      ...d, ...p,
      stats: { ...d.stats, ...(p.stats || {}) },
      settings: { ...d.settings, ...(p.settings || {}), keys: { ...DEFAULT_KEYS, ...((p.settings && p.settings.keys) || {}) } },
      owned: Array.isArray(p.owned) && p.owned.length ? p.owned : d.owned,
    };
  } catch (e) {
    return defaultProfile();
  }
}

export function saveProfile(p) {
  try { localStorage.setItem(KEY, JSON.stringify(p)); } catch (e) { /* private mode */ }
}

export const teamById = (id) => TEAMS.find((t) => t.id === id) || TEAMS[0];
export const ballById = (id) => BALLS.find((b) => b.id === id) || BALLS[0];

// Deterministic fictional player names per team
const FIRST = ['Leo','Marco','Kai','Andre','Luca','Mateo','Theo','Jonah','Rafa','Niko','Elias','Omar','Tomas','Yuki','Diego','Felix','Hugo','Ivan','Jamal','Kofi','Lars','Milan','Nils','Oscar','Pablo','Quinn','Rui','Sami','Tariq','Vince','Xavi','Zane','Bruno','Caio','Dario','Emre'];
const LAST = ['Silva','Moreau','Okafor','Bennett','Kovac','Rossi','Hartmann','Navarro','Lindqvist','Duarte','Mensah','Fischer','Tanaka','Romero','Varga','Costa','Nakamura','Petrov','Adeyemi','Brandt','Castillo','Dumont','Eriksen','Ferraro','Gallo','Haddad','Ivanov','Jansen','Keller','Lopes','Marsh','Novak','Ortega','Pereira','Quist','Reyes','Sousa','Torres','Ueda','Vidal','Weber','Yilmaz','Zeller'];
export function playerNames(teamId) {
  let seed = 0;
  for (const c of teamId) seed = (seed * 31 + c.charCodeAt(0)) >>> 0;
  const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  const names = [];
  for (let i = 0; i < 11; i++) names.push(LAST[Math.floor(rnd() * LAST.length)] + '|' + FIRST[Math.floor(rnd() * FIRST.length)]);
  return names.map((n) => { const [l, f] = n.split('|'); return { first: f, last: l }; });
}
export const SHIRT_NUMBERS = [1, 2, 4, 5, 3, 8, 6, 10, 11, 9, 7];
