import { drawHero, SPRITE_W, SPRITE_H } from './sprite.js';

// ============================================================
//  Utilities
// ============================================================
const $ = (s) => document.querySelector(s);
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const round1 = (v) => Math.round(v * 10) / 10;
const fmtPct = (v) => (Number.isInteger(round1(v)) ? String(Math.round(v)) : round1(v).toFixed(1));
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function mulberry32(seed) {
  return () => {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Potion colours, from empty to full
const STOPS = [
  [0.0, '#3ef2c4'],
  [0.25, '#5fe06f'],
  [0.5, '#f5d547'],
  [0.75, '#ff7ab6'],
  [1.0, '#b07cff'],
];
const hexToRgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
function colorAt(f) {
  f = clamp(f, 0, 1);
  for (let i = 1; i < STOPS.length; i++) {
    const [p1, c1] = STOPS[i];
    const [p0, c0] = STOPS[i - 1];
    if (f <= p1) {
      const k = (f - p0) / (p1 - p0);
      const a = hexToRgb(c0), b = hexToRgb(c1);
      return '#' + a.map((v, j) => Math.round(v + (b[j] - v) * k).toString(16).padStart(2, '0')).join('');
    }
  }
  return STOPS[STOPS.length - 1][1];
}

function relTime(iso) {
  const d = new Date(iso);
  const s = (Date.now() - d) / 1000;
  if (s < 45) return 'just now';
  if (s < 3600) return `${Math.round(s / 60)}m ago`;
  if (s < 86400) return `${Math.round(s / 3600)}h ago`;
  if (s < 2 * 86400) return 'yesterday';
  if (s < 7 * 86400) return `${Math.floor(s / 86400)} days ago`;
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: d.getFullYear() === new Date().getFullYear() ? undefined : 'numeric' });
}
const fullDate = (iso) => new Date(iso).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });

let toastTimer;
function toast(msg) {
  const el = $('#toast');
  // a modal dialog sits above the page, so show the toast inside the open one
  const host = document.querySelector('dialog[open]') || document.body;
  if (el.parentNode !== host) host.appendChild(el);
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 2600);
}

// ============================================================
//  API (talks to server.js, which writes data/projects.json)
// ============================================================
async function req(method, url, body) {
  const r = await fetch(url, {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : {},
    body: body ? JSON.stringify(body) : undefined,
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || `Request failed (${r.status})`);
  return j;
}
const api = {
  list: () => req('GET', '/api/projects'),
  create: (body) => req('POST', '/api/projects', body), // { name, stages }
  stageProgress: (id, sid, value, note) => req('POST', `/api/projects/${id}/stages/${encodeURIComponent(sid)}/progress`, { value, note }),
  reshape: (id, body) => req('PUT', `/api/projects/${id}/stages`, body),
  addStageTask: (id, sid, name) => req('POST', `/api/projects/${id}/stages/${encodeURIComponent(sid)}/tasks`, { name }),
  toggleStageTask: (id, sid, tid, done) => req('POST', `/api/projects/${id}/stages/${encodeURIComponent(sid)}/tasks/${encodeURIComponent(tid)}`, { done }),
  removeStageTask: (id, sid, tid) => req('DELETE', `/api/projects/${id}/stages/${encodeURIComponent(sid)}/tasks/${encodeURIComponent(tid)}`),
  addSubtask: (id, sid, tid, name) => req('POST', `/api/projects/${id}/stages/${encodeURIComponent(sid)}/tasks/${encodeURIComponent(tid)}/subtasks`, { name }),
  toggleSubtask: (id, sid, tid, uid, done) => req('POST', `/api/projects/${id}/stages/${encodeURIComponent(sid)}/tasks/${encodeURIComponent(tid)}/subtasks/${encodeURIComponent(uid)}`, { done }),
  removeSubtask: (id, sid, tid, uid) => req('DELETE', `/api/projects/${id}/stages/${encodeURIComponent(sid)}/tasks/${encodeURIComponent(tid)}/subtasks/${encodeURIComponent(uid)}`),
  // move = { by: -1 | 1 } (the ↑/↓ arrows) or { to: index } (hold and drag)
  moveProject: (id, move) => req('POST', `/api/projects/${id}/move`, move), // { to }: place in the Journeys menu
  moveStage: (id, sid, move) => req('POST', `/api/projects/${id}/stages/${encodeURIComponent(sid)}/move`, move),
  moveStageTask: (id, sid, tid, move) => req('POST', `/api/projects/${id}/stages/${encodeURIComponent(sid)}/tasks/${encodeURIComponent(tid)}/move`, move),
  moveSubtask: (id, sid, tid, uid, move) => req('POST', `/api/projects/${id}/stages/${encodeURIComponent(sid)}/tasks/${encodeURIComponent(tid)}/subtasks/${encodeURIComponent(uid)}/move`, move),
  renameStageTask: (id, sid, tid, name) => req('PATCH', `/api/projects/${id}/stages/${encodeURIComponent(sid)}/tasks/${encodeURIComponent(tid)}`, { name }),
  renameSubtask: (id, sid, tid, uid, name) => req('PATCH', `/api/projects/${id}/stages/${encodeURIComponent(sid)}/tasks/${encodeURIComponent(tid)}/subtasks/${encodeURIComponent(uid)}`, { name }),
  rename: (id, name) => req('PATCH', `/api/projects/${id}`, { name }),
  remove: (id) => req('DELETE', `/api/projects/${id}`),
  templates: () => req('GET', '/api/templates'),
  moveTemplate: (tid, move) => req('POST', `/api/templates/${encodeURIComponent(tid)}/move`, move), // { to }; returns them all
  startTemplate: (tid, date) => req('POST', `/api/templates/${encodeURIComponent(tid)}/start`, { date }),
  createTemplate: (t) => req('POST', '/api/templates', t),
  updateTemplate: (tid, t) => req('PUT', `/api/templates/${encodeURIComponent(tid)}`, t),
  deleteTemplate: (tid) => req('DELETE', `/api/templates/${encodeURIComponent(tid)}`),
  toggleTask: (id, taskId, done) => req('POST', `/api/projects/${id}/tasks/${taskId}`, { done }),
  archive: (id, archived) => req('POST', `/api/projects/${id}/archive`, { archived }),
  grove: () => req('GET', '/api/grove'),
  pickToken: (type, slot) => req('POST', '/api/grove/picks', { type, slot }),
  spendTokens: (type, count, slot) => req('POST', '/api/grove/spends', { type, count, slot }),
  pauseFire: (id, paused) => req('POST', `/api/grove/spends/${encodeURIComponent(id)}/pause`, { paused }),
  todos: () => req('GET', '/api/todos'),
  addTodo: (name, worth) => req('POST', '/api/todos', { name, worth }),          // every todo call returns the whole list
  tickTodo: (id, done) => req('POST', `/api/todos/${encodeURIComponent(id)}`, { done }),
  editTodo: (id, body) => req('PATCH', `/api/todos/${encodeURIComponent(id)}`, body), // { name?, worth? }
  moveTodo: (id, move) => req('POST', `/api/todos/${encodeURIComponent(id)}/move`, move), // { to }: place among the open ones
  removeTodo: (id) => req('DELETE', `/api/todos/${encodeURIComponent(id)}`),
  areas: () => req('GET', '/api/areas'),                                          // every area call returns the whole list
  addArea: (body) => req('POST', '/api/areas', body),                             // { name, emoji?, every, worth? }
  editArea: (id, body) => req('PATCH', `/api/areas/${encodeURIComponent(id)}`, body),
  removeArea: (id) => req('DELETE', `/api/areas/${encodeURIComponent(id)}`),
  tendArea: (id, note) => req('POST', `/api/areas/${encodeURIComponent(id)}/tends`, { note }),
  untendArea: (id, tid) => req('DELETE', `/api/areas/${encodeURIComponent(id)}/tends/${encodeURIComponent(tid)}`),
  plan: (date) => req('GET', `/api/plan/${date}`),                                // the Today board's pins: { date, pins }
  setPlan: (date, body) => req('PUT', `/api/plan/${date}`, body),                 // { pins?, hidden?, slots? }
  journal: () => req('GET', '/api/journal'),
  createPage: (title) => req('POST', '/api/journal', { title }),
  updatePage: (id, body) => req('PATCH', `/api/journal/${encodeURIComponent(id)}`, body), // { title?, body? }
  deletePage: (id) => req('DELETE', `/api/journal/${encodeURIComponent(id)}`),
};

// Local calendar day, e.g. "2026-11-15" (routines are one per day)
function todayKey(d = new Date()) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const dayLabel = (key) => { const [, m, d] = key.split('-').map(Number); return `${MONTHS[m - 1]} ${d}`; };
const CHECK_SVG = '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7" fill="none" stroke="#08200f" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/></svg>';

// ============================================================
//  Forest backdrop
// ============================================================
function pine(x, base, h) {
  const w = h * 0.3;
  let d = `M${x - h * 0.03},${base} h${h * 0.06} v${-h * 0.08} h${-h * 0.06}Z`;
  for (let i = 0; i < 4; i++) {
    const apex = base - h + i * h * 0.19;
    const bot = apex + h * 0.36;
    const hw = w * (0.38 + i * 0.22);
    d += `M${x},${apex} Q${x - hw * 0.35},${bot - h * 0.1} ${x - hw},${bot} L${x + hw},${bot} Q${x + hw * 0.35},${bot - h * 0.1} ${x},${apex}Z`;
  }
  return d;
}

// ---------- Day and night ----------
// One full day is 20 minutes, read off the wall clock so every window (and a reload) agrees.
// The cycle starts at sunrise: the sun crosses the sky for the first half, the moon for the second.
const DAY_MS = 20 * 60 * 1000;
const SKY = {                       // [top, middle, horizon]
  night: ['#07141c', '#0d2a2c', '#174238'],
  dusk:  ['#1c2547', '#6a3f5c', '#e08a5a'],
  day:   ['#3576a8', '#6aa9c2', '#8fc2b0'],
};
const GLOW = { night: [120, 200, 170, 0.14], dusk: [255, 150, 90, 0.32], day: [255, 240, 200, 0.3] };
const hexRgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const mixNum = (a, b, t) => a + (b - a) * t;
const mixHex = (a, b, t) => `rgb(${hexRgb(a).map((v, i) => Math.round(mixNum(v, hexRgb(b)[i], t))).join(',')})`;
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

function skyAt(ms) {
  const t = (ms % DAY_MS) / DAY_MS;      // 0 sunrise · 0.25 noon · 0.5 sunset · 0.75 midnight
  const sunUp = Math.sin(2 * Math.PI * t); // the sun's height: 1 at noon, -1 at midnight
  // colours: night → dusk around the horizon crossing → day once the sun is up a bit
  const [from, to, k] = sunUp < 0 ? ['dusk', 'night', smooth(0, -0.3, sunUp)] : ['dusk', 'day', smooth(0, 0.4, sunUp)];
  const night = smooth(0.05, -0.25, sunUp);
  const daylight = smooth(-0.1, 0.4, sunUp);
  // a body's spot on its arc: s goes 0 → 1 from rising (left) to setting (right)
  const arc = (s) => [-6 + 112 * s, 78 - 66 * Math.sin(Math.PI * s)];
  const [sx, sy] = t < 0.5 ? arc(t * 2) : [-20, 90];
  const [mx, my] = t >= 0.5 ? arc((t - 0.5) * 2) : [-20, 90];
  const glow = GLOW[from].map((v, i) => mixNum(v, GLOW[to][i], k));
  const pct = (v) => `${v.toFixed(2)}%`;
  return {
    '--sky-top': mixHex(SKY[from][0], SKY[to][0], k),
    '--sky-mid': mixHex(SKY[from][1], SKY[to][1], k),
    '--sky-low': mixHex(SKY[from][2], SKY[to][2], k),
    '--glow': `rgba(${glow.slice(0, 3).map(Math.round).join(',')},${glow[3].toFixed(3)})`,
    '--gx': pct(t < 0.5 ? sx : mx), '--gy': pct(t < 0.5 ? sy : my),
    '--sun-x': pct(sx), '--sun-y': pct(sy), '--moon-x': pct(mx), '--moon-y': pct(my),
    '--night': night.toFixed(3),
    // trees lighten a little by day, but stay dark enough to read the controls in front of them
    '--tree-far': (1 + 0.6 * daylight).toFixed(3),
    '--tree-mid': (1 + 0.5 * daylight).toFixed(3),
    '--tree-near': (1 + 0.25 * daylight).toFixed(3),
  };
}

// Paint the current moment onto the forest backdrop.
// Only values that changed are written, so midday and midnight cost nothing.
function tickSky() {
  const vars = skyAt(Date.now());
  const el = document.querySelector('.forest');
  if (el) {
    for (const [k, v] of Object.entries(vars)) if (el.style.getPropertyValue(k) !== v) el.style.setProperty(k, v);
  }
}

// ---------- Rain ----------
// Time is cut into 10-minute slots, read off the wall clock like the sky, so every window agrees.
// Each slot has a 20% chance of a shower lasting the whole slot, but never right after one.
// The roll is seeded by the slot number, so it's the same on every reload.
const RAIN_SLOT_MS = 10 * 60 * 1000;
const RAIN_CHANCE = 0.2;
const rainRoll = (slot) => mulberry32(slot * 7919 + 104729)() < RAIN_CHANCE;
function rainsIn(slot) {
  // walk back through the run of lucky rolls: a run alternates rain, dry, rain, …, starting
  // from the first slot after a miss
  let n = 0;
  while (n < 50 && rainRoll(slot - n)) n++;
  return n % 2 === 1;
}

let rainSlot = null;
function tickRain(now = Date.now()) {
  const slot = Math.floor(now / RAIN_SLOT_MS);
  if (slot === rainSlot) return;
  rainSlot = slot;
  const raining = rainsIn(slot);
  document.querySelector('.forest')?.classList.toggle('raining', raining);
  if (raining) startRain(); else stopRain();
}

// The drops are drawn on one canvas (#rain): a page element per drop made the whole app lag. It draws
// about 30 times a second at one canvas pixel per CSS pixel, and not at all while it's dry.
const RAIN_FADE_MS = 8000;      // how long .rain takes to fade out (style.css)
const RAIN_FRAME_MS = 30;       // at least this long between drawings (every other frame at 60 Hz)
const RAIN_TILT = Math.PI / 18; // 10°, the way the drops fall
let rainFrame = null;           // the pending animation frame while the rain is being drawn
let rainDrawn = 0;              // when it was last drawn
let rainEnd = Infinity;         // when the fade-out is over and drawing can stop
let rainDrops = null;           // [{ left, len, fall, phase, alpha }], the same shower every time
let rainStreak = null;          // one drop with its glow, drawn once and stamped for each drop

function startRain() {
  rainEnd = Infinity;
  if (rainFrame !== null || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  if (!rainDrops) makeRain();
  sizeRain();
  window.addEventListener('resize', sizeRain);
  rainFrame = requestAnimationFrame(rainLoop);
}

// keep drawing until the rain has faded out (rainLoop then stops itself)
function stopRain() {
  rainEnd = performance.now() + RAIN_FADE_MS;
}

function rainLoop(t) {
  if (t >= rainEnd) {
    rainFrame = null;
    window.removeEventListener('resize', sizeRain);
    $('#rain').width = $('#rain').height = 0; // gives its memory back
    return;
  }
  rainFrame = requestAnimationFrame(rainLoop);
  if (t - rainDrawn < RAIN_FRAME_MS) return;
  rainDrawn = t;
  drawRain(t);
}

function makeRain() {
  const rnd = mulberry32(41);
  // left is a share of the width: drops drift left as they fall, so they start spread past the right edge
  rainDrops = Array.from({ length: 180 }, () => ({
    left: -0.05 + rnd() * 1.25, len: 18 + rnd() * 18, fall: 600 + rnd() * 500, phase: rnd(), alpha: 0.6 + rnd() * 0.4,
  }));
  rainStreak = document.createElement('canvas');
  rainStreak.width = 8;
  rainStreak.height = 36;
  const c = rainStreak.getContext('2d');
  const fill = c.createLinearGradient(0, 3, 0, 33);
  fill.addColorStop(0, 'rgba(215, 235, 245, 0.15)');
  fill.addColorStop(1, 'rgba(225, 242, 250, 0.95)');
  c.shadowColor = 'rgba(200, 230, 245, 0.35)';
  c.shadowBlur = 3;
  c.fillStyle = fill;
  c.fillRect(3, 3, 2, 30);
}

function sizeRain() {
  const el = $('#rain');
  el.width = window.innerWidth;
  el.height = window.innerHeight;
  drawRain(performance.now()); // resizing wipes the canvas
}

// Each drop falls from 12% above the window to 12% below it, over and over
function drawRain(t) {
  const el = $('#rain');
  const c = el.getContext('2d');
  const { width: w, height: h } = el;
  const cos = Math.cos(RAIN_TILT), sin = Math.sin(RAIN_TILT);
  c.setTransform(1, 0, 0, 1, 0, 0);
  c.clearRect(0, 0, w, h);
  for (const d of rainDrops) {
    const p = (t / d.fall + d.phase) % 1;
    const len = d.len * 1.2; // the streak's picture is 36px tall for a 30px drop
    c.globalAlpha = d.alpha;
    c.setTransform(cos, sin, -sin, cos, d.left * w - 0.22 * h * p, (1.24 * p - 0.12) * h);
    c.drawImage(rainStreak, -4, 0, 8, len);
  }
}

function startSky() {
  tickSky();
  tickRain();
  setInterval(() => { tickSky(); tickRain(); }, 200);
}

function buildForest() {
  const layers = [
    { el: $('#treesFar'), color: '#143a36', ground: 470, count: 38, h: [150, 280], seed: 11 },
    { el: $('#treesMid'), color: '#0d2926', ground: 520, count: 24, h: [170, 300], seed: 23 },
    { el: $('#treesNear'), color: '#061513', ground: 560, count: 15, h: [190, 330], seed: 37 },
  ];
  for (const L of layers) {
    const rnd = mulberry32(L.seed);
    // rolling ground
    let g = `M0,600 L0,${L.ground}`;
    for (let x = 0; x <= 1600; x += 200) g += ` Q${x + 100},${L.ground - 10 - rnd() * 26} ${x + 200},${L.ground + rnd() * 8}`;
    g += ' L1600,600Z';
    let trees = '';
    for (let i = 0; i < L.count; i++) {
      const x = (i + rnd() * 0.8) * (1640 / L.count) - 20;
      const h = L.h[0] + rnd() * (L.h[1] - L.h[0]);
      trees += pine(x, L.ground + 14, h);
    }
    L.el.innerHTML = `<path d="${g}" fill="${L.color}"/><path d="${trees}" fill="${L.color}"/>`;
  }

  const rnd = mulberry32(5);
  $('#stars').innerHTML = Array.from({ length: 80 }, () =>
    `<i class="star" style="left:${rnd() * 100}%;top:${rnd() * 100}%;--d:${3 + rnd() * 4}s;--delay:${-rnd() * 6}s;opacity:${0.2 + rnd() * 0.6}"></i>`).join('');

  const ff = (r) => `${Math.round((r - 0.5) * 140)}px`;
  $('#fireflies').innerHTML = Array.from({ length: 26 }, () =>
    `<i class="firefly" style="left:${rnd() * 100}%;top:${30 + rnd() * 66}%;--fly:${10 + rnd() * 12}s;--blink:${2 + rnd() * 3}s;--delay:${-rnd() * 12}s;--dx1:${ff(rnd())};--dy1:${ff(rnd())};--dx2:${ff(rnd())};--dy2:${ff(rnd())};--dx3:${ff(rnd())};--dy3:${ff(rnd())}"></i>`).join('');

  // gentle parallax
  const parallax = [[$('#treesFar'), 6], [$('#treesMid'), 12], [$('#treesNear'), 22]];
  window.addEventListener('pointermove', (e) => {
    const k = e.clientX / window.innerWidth - 0.5;
    for (const [el, amt] of parallax) el.style.transform = `translateX(${-k * amt}px)`;
  }, { passive: true });
}

// ============================================================
//  The potion flask + hero
// ============================================================
const SVGNS = 'http://www.w3.org/2000/svg';

class Flask {
  constructor() {
    this.wrap = $('#flaskWrap');
    this.svg = $('#flask');
    this.canvas = $('#hero');
    this.ctx = this.canvas.getContext('2d');
    this.glow = $('#glow');
    this.pctEl = $('#pct');
    this.shown = 0;
    this.target = 0;
    this.facing = 1;
    this.heroKey = '';
    this.walkClock = 0;
    this.stepIndex = 0;
    this.nextBlink = 2;
    this.blinkUntil = 0;
    this.jumpClock = 0;
    this.lastColor = '';
    this.layout();
    new ResizeObserver(() => this.layout()).observe(this.wrap);
    this.last = performance.now();
    requestAnimationFrame((t) => this.tick(t));
  }

  layout() {
    const W = this.wrap.clientWidth;
    if (!W || W === this.W) return;
    this.W = W;
    const small = W < 600;
    const TH = small ? 56 : 76;
    const scale = small ? 3 : 4;
    const x0 = 3, y0 = 3, x1 = W - 3, h = TH - 6, R = h / 2;
    const inset = 7;
    const ix = x0 + inset, iy = y0 + inset, ih = h - inset * 2, iR = ih / 2, ir = x1 - inset;
    Object.assign(this, { TH, scale, x0, y0, x1, h, ix, iy, ih, ir });

    const tube = (ax, ay, bx, hh, r, rc) =>
      `M${ax + r},${ay} H${bx - rc} Q${bx},${ay} ${bx},${ay + rc} V${ay + hh - rc} Q${bx},${ay + hh} ${bx - rc},${ay + hh} H${ax + r} A${r},${r} 0 0 1 ${ax + r},${ay} Z`;
    const outer = tube(x0, y0, x1, h, R, 10);
    const inner = tube(ix, iy, ir, ih, iR, 5);

    const stops = STOPS.map(([o, c]) => `<stop offset="${o}" stop-color="${c}"/>`).join('');
    const ticks = [0.25, 0.5, 0.75].map((q) => {
      const tx = ix + q * (ir - ix);
      return `<line x1="${tx}" x2="${tx}" y1="${iy + ih - 9}" y2="${iy + ih - 2}" stroke="rgba(255,255,255,.4)" stroke-width="2" stroke-linecap="round"/>
              <line x1="${tx}" x2="${tx}" y1="${iy + 2}" y2="${iy + 6}" stroke="rgba(255,255,255,.3)" stroke-width="2" stroke-linecap="round"/>
              <text x="${tx}" y="${TH + 16}" text-anchor="middle" font-size="11" font-weight="700" fill="rgba(200,230,215,.45)" font-family="Nunito, sans-serif">${q * 100}</text>`;
    }).join('');

    this.svg.setAttribute('viewBox', `0 0 ${W} ${TH}`);
    this.svg.setAttribute('height', TH);
    this.svg.innerHTML = `
      <defs>
        <linearGradient id="potionGrad" gradientUnits="userSpaceOnUse" x1="${ix}" x2="${ir}" y1="0" y2="0">${stops}</linearGradient>
        <linearGradient id="shade" x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" stop-color="#fff" stop-opacity=".28"/>
          <stop offset=".35" stop-color="#fff" stop-opacity="0"/>
          <stop offset=".7" stop-color="#000" stop-opacity="0"/>
          <stop offset="1" stop-color="#000" stop-opacity=".32"/>
        </linearGradient>
        <pattern id="swirl" patternUnits="userSpaceOnUse" width="26" height="26">
          <rect width="11" height="26" fill="#fff" opacity=".09"/>
        </pattern>
        <clipPath id="innerClip"><path d="${inner}"/></clipPath>
        <path id="liq" d=""/>
        <clipPath id="liqClip"><use href="#liq"/></clipPath>
      </defs>

      <path d="${outer}" fill="rgba(200,255,230,.07)"/>
      <path d="${inner}" fill="rgba(3,14,13,.62)"/>

      <g clip-path="url(#innerClip)">
        <g clip-path="url(#liqClip)">
          <rect x="${ix - 20}" y="${iy - 5}" width="${ir - ix + 40}" height="${ih + 10}" fill="url(#potionGrad)"/>
          <rect id="swirlRect" x="${ix - 20}" y="${iy - 5}" width="${ir - ix + 40}" height="${ih + 10}" fill="url(#swirl)"/>
          <rect x="${ix - 20}" y="${iy - 5}" width="${ir - ix + 40}" height="${ih + 10}" fill="url(#shade)"/>
          <g id="bubbles"></g>
        </g>
        <path id="meniscus" d="" fill="none" stroke="rgba(255,255,255,.75)" stroke-width="2.5"/>
      </g>

      ${ticks}
      <path d="M${ix + iR * 0.7},${iy + ih * 0.2} H${ir - 18}" stroke="rgba(255,255,255,.38)" stroke-width="${Math.max(3, ih * 0.13)}" stroke-linecap="round"/>
      <path d="M${ix + iR * 0.9},${iy + ih * 0.78} H${ix + iR * 2.2}" stroke="rgba(255,255,255,.16)" stroke-width="3" stroke-linecap="round"/>
      <path d="${outer}" fill="none" stroke="rgba(225,255,240,.65)" stroke-width="2.5"/>
    `;
    this.liq = this.svg.querySelector('#liq');
    this.meniscus = this.svg.querySelector('#meniscus');
    this.swirlPattern = this.svg.querySelector('#swirl');
    this.bubbleG = this.svg.querySelector('#bubbles');

    this.bubbles = Array.from({ length: 18 }, () => {
      const el = document.createElementNS(SVGNS, 'circle');
      el.setAttribute('fill', 'rgba(255,255,255,.35)');
      el.setAttribute('stroke', 'rgba(255,255,255,.7)');
      el.setAttribute('stroke-width', '1');
      this.bubbleG.appendChild(el);
      const b = { el };
      this.respawn(b, true);
      return b;
    });

    // hero canvas (crisp on retina)
    const dpr = window.devicePixelRatio || 1;
    this.heroW = SPRITE_W * scale;
    this.heroH = SPRITE_H * scale;
    this.canvas.width = this.heroW * dpr;
    this.canvas.height = this.heroH * dpr;
    this.canvas.style.width = this.heroW + 'px';
    this.canvas.style.height = this.heroH + 'px';
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.ctx.imageSmoothingEnabled = false;
    this.heroKey = '';

    // hero stands on top of the glass
    this.padTop = this.heroH + 6;
    this.wrap.style.paddingTop = this.padTop + 'px';
    this.wrap.style.paddingBottom = '18px';
    this.heroTop = this.padTop + y0 - this.heroH + scale * 0.5;
    this.glow.style.top = this.padTop + TH * 0.15 + 'px';
    this.glow.style.height = TH * 0.7 + 'px';
  }

  fillX(f) { return this.ix + f * (this.ir - this.ix); }

  respawn(b, anywhere = false) {
    const fx = this.fillX(this.shown / 100);
    const span = Math.max(0, fx - this.ix - 10);
    b.x = this.ix + 6 + Math.random() * span;
    b.y = anywhere ? this.iy + Math.random() * this.ih : this.iy + this.ih + 4;
    b.r = 1.2 + Math.random() * 3;
    b.v = 8 + Math.random() * 22;
    b.p = Math.random() * Math.PI * 2;
    b.hidden = span < 6;
  }

  setTarget(v, { instant = false } = {}) {
    this.target = clamp(v, 0, 100);
    if (instant) this.shown = this.target;
    this.svg.setAttribute('aria-valuenow', round1(this.target));
  }

  // pixel position of the current fill edge, relative to the wrapper
  edgeX() { return this.fillX(this.target / 100); }
  edgeY() { return this.padTop + this.TH / 2; }


  tick(now) {
    const dt = Math.min(0.05, (now - this.last) / 1000);
    this.last = now;
    if (!this.liq) { requestAnimationFrame((n) => this.tick(n)); return; } // not laid out yet (hidden)
    const t = now / 1000;

    // ease the shown value toward the target
    const diff = this.target - this.shown;
    const walking = Math.abs(diff) > 0.05;
    if (walking) {
      const speed = Math.max(6, Math.abs(diff) * 1.8);
      const step = Math.sign(diff) * speed * dt;
      this.shown = Math.abs(step) >= Math.abs(diff) ? this.target : this.shown + step;
      this.facing = Math.sign(diff);
    } else {
      this.shown = this.target;
    }
    const f = this.shown / 100;

    // liquid with a wobbling leading edge
    const fx = f >= 0.999 ? this.ir + 30 : this.fillX(f);
    const amp = f <= 0.001 ? 0 : Math.min(5, (fx - this.ix) * 0.4) * (walking ? 1.5 : 1);
    const top = this.iy - 4, bot = this.iy + this.ih + 4;
    let edge = '';
    for (let y = top; y <= bot; y += 3) {
      const x = fx + amp * Math.sin((y / this.ih) * Math.PI * 2.2 + t * 3.2) + amp * 0.4 * Math.sin(t * 1.7 + y * 0.2);
      edge += `${edge ? 'L' : 'M'}${x.toFixed(1)},${y}`;
    }
    this.liq.setAttribute('d', f <= 0.001 ? '' : `M${this.ix - 30},${top} L${edge.slice(1)} L${this.ix - 30},${bot}Z`);
    this.meniscus.setAttribute('d', f <= 0.001 || f >= 0.999 ? '' : edge);
    this.swirlPattern.setAttribute('patternTransform', `rotate(32) translate(${((t * 14) % 26).toFixed(2)} 0)`);

    // bubbles
    for (const b of this.bubbles) {
      b.y -= b.v * dt;
      const x = b.x + Math.sin(t * 2.4 + b.p) * 1.6;
      if (b.y < this.iy - b.r || b.x > fx - 4 || b.hidden) this.respawn(b);
      b.el.setAttribute('cx', x.toFixed(1));
      b.el.setAttribute('cy', b.y.toFixed(1));
      b.el.setAttribute('r', b.hidden ? 0 : b.r.toFixed(1));
    }

    // colour-driven bits
    const color = colorAt(f);
    if (color !== this.lastColor) {
      this.lastColor = color;
      document.documentElement.style.setProperty('--potion', color);
      this.glow.style.background = `linear-gradient(90deg, ${STOPS[0][1]}, ${color})`;
    }
    this.glow.style.left = this.ix + 'px';
    this.glow.style.width = Math.max(0, Math.min(fx, this.ir) - this.ix) + 'px';
    this.pctEl.textContent = fmtPct(walking ? Math.round(this.shown) : this.shown);

    this.updateHero(dt, t, walking);
    requestAnimationFrame((n) => this.tick(n));
  }

  updateHero(dt, t, walking) {
    const s = this.scale;
    let pose = 'idle', bob = 0, flutter = false, jump = 0;

    if (walking) {
      const speedPx = Math.abs(this.target - this.shown) * 1.8 * (this.ir - this.ix) / 100;
      const frameTime = clamp(26 / Math.max(speedPx, 1), 0.06, 0.16);
      this.walkClock += dt;
      if (this.walkClock > frameTime) { this.walkClock = 0; this.stepIndex = (this.stepIndex + 1) % 4; }
      pose = this.stepIndex % 2 === 0 ? 'stride' : 'pass';
      bob = pose === 'stride' ? 1 : 0;
      flutter = pose === 'stride';
      this.jumpClock = 0;
    } else {
      bob = Math.sin(t * 2.6) > 0.3 ? 1 : 0; // breathing
      if (this.target >= 100) {
        // victory hops
        this.jumpClock = (this.jumpClock + dt) % 1.6;
        if (this.jumpClock < 0.5) {
          const k = this.jumpClock / 0.5;
          jump = Math.sin(k * Math.PI) * 18;
          pose = 'jump';
          flutter = true;
          if (this.jumpClock + dt >= 0.5) this.onLand?.();
        }
      }
    }

    if (t > this.nextBlink) { this.blinkUntil = t + 0.13; this.nextBlink = t + 2 + Math.random() * 3.5; }
    const blink = t < this.blinkUntil && !walking;

    const key = `${pose}|${bob}|${blink}|${this.facing}|${flutter}`;
    if (key !== this.heroKey) {
      this.heroKey = key;
      drawHero(this.ctx, s, { pose, bob, blink, facing: this.facing, flutter });
    }

    const cx = clamp(this.fillX(this.shown / 100), this.heroW * 0.3, this.W - this.heroW * 0.3);
    this.canvas.style.transform = `translate(${(cx - this.heroW / 2).toFixed(1)}px, ${(this.heroTop - jump).toFixed(1)}px)`;
  }
}

// ============================================================
//  Effects
// ============================================================
function floater(text, x, y, color) {
  const el = document.createElement('div');
  el.className = 'floater';
  el.textContent = text;
  el.style.left = x + 'px';
  el.style.top = y + 'px';
  el.style.color = color;
  $('#floatLayer').appendChild(el);
  setTimeout(() => el.remove(), 1500);
}

function sparks(x, y, n = 14, layer = $('#floatLayer')) {
  for (let i = 0; i < n; i++) {
    const el = document.createElement('i');
    el.className = 'spark';
    const a = Math.random() * Math.PI * 2;
    const d = 30 + Math.random() * 50;
    el.style.left = x + 'px';
    el.style.top = y + 'px';
    el.style.background = STOPS[Math.floor(Math.random() * STOPS.length)][1];
    el.style.setProperty('--sx', `${Math.cos(a) * d}px`);
    el.style.setProperty('--sy', `${Math.sin(a) * d - 20}px`);
    layer.appendChild(el);
    setTimeout(() => el.remove(), 1000);
  }
}

// ============================================================
//  App state + rendering
// ============================================================
const state = { projects: [], templates: [], activeId: null, grove: { picks: [], spends: [] }, todos: [], areas: [], plan: { date: todayKey(), pins: [], hidden: [], slots: {} } };
const active = () => state.projects.find((p) => p.id === state.activeId) || null;
const liveProjects = () => state.projects.filter((p) => !p.archived);
const archivedProjects = () => state.projects.filter((p) => p.archived);
// ← → keys: journeys that aren't archived (they act on the selected stage)
const canFill = (p = active()) => isJourney(p) && !p.archived;
let flask;

function replaceProject(p) {
  const i = state.projects.findIndex((x) => x.id === p.id);
  if (i >= 0) state.projects[i] = p; else state.projects.push(p);
}

function renderTabs() {
  scheduleAlarms();
  const n = archivedProjects().length;
  $('#archiveCount').textContent = n ? n : '';
  // Journeys / Routines buttons light up while one of theirs is open
  const cur = active();
  const journeys = liveProjects().filter(isJourney);
  $('#journeysCount').textContent = journeys.length || '';
  $('#journeysBtn').setAttribute('aria-pressed', String(isJourney(cur)));
  $('#journeysBtn').title = isJourney(cur) ? `Journeys: on ${cur.name}` : 'Journeys: pick one to open';
  $('#routinesBtn').setAttribute('aria-pressed', String(!!cur?.templateId));
  if (!$('#journeysMenu').hidden) renderJourneysMenu();
  const open = todosLeft().length;
  $('#todoCount').textContent = open || '';
  $('#todoBtn').setAttribute('aria-pressed', String(todoOpen));
  $('#todoBtn').title = open ? `Todos: ${plural(open, 'thing')} to do` : 'Todos: nothing left to do';
  const thirsty = thirstyAreas().length;
  $('#clearingCount').textContent = thirsty ? `💧${thirsty}` : '';
  $('#clearingBtn').setAttribute('aria-pressed', String(clearingOpen));
  $('#clearingBtn').title = !state.areas.length ? 'Clearing: the parts of your life around you'
    : thirsty ? `Clearing: ${plural(thirsty, 'area')} could use some care` : 'Clearing: everything is tended';
  if (state.plan.date !== todayKey()) loadPlan(); // past midnight: the new day's plan
  const planned = planItems(), planLeft = planned.filter((i) => !i.done).length;
  $('#todayCount').textContent = planLeft || '';
  $('#todayBtn').setAttribute('aria-pressed', String(todayOpen));
  $('#todayBtn').title = !planned.length ? 'Today: everything open, in one place'
    : planLeft ? `Today: ${planLeft} of ${planned.length} planned left` : 'Today: everything planned is done';
  renderGrove();
  renderToday();
}

function setActive(id, { animate = true } = {}) {
  closeToday();
  closeTodoView();
  closeClearing();
  groveOpen = false;
  $('#project').classList.remove('grove-mode');
  $('#grovePanel').hidden = true;
  state.activeId = id;
  if (id) history.replaceState(null, '', '#' + id);
  else history.replaceState(null, '', location.pathname);
  const p = active();
  $('#empty').hidden = !!p;
  $('#project').hidden = !p;
  $('#trail').hidden = !p;
  $('#plantBtn').setAttribute('aria-pressed', String(!p));
  if (p) plantReturnId = null;
  renderTabs();
  if (!p) { renderPlantView(); $('#emptyName').focus(); return; }
  $('#pname').textContent = p.name;
  document.title = `${p.name} · Grove`;
  flask.layout();
  if (animate) { flask.shown = 0; flask.facing = 1; }
  flask.setTarget(p.progress, { instant: !animate });
  renderProjectChrome();
  renderTrail();
}

// Everything on the project view that depends on the project's kind / state
function renderProjectChrome() {
  const p = active();
  if (!p) return;
  $('#archivedBadge').hidden = !p.archived;
  const ab = $('#archiveToggleBtn');
  ab.title = p.archived ? 'Restore from archive' : 'Archive';
  ab.setAttribute('aria-label', ab.title);
  $('#taskPanel').hidden = !p.tasks;
  $('#legPanel').hidden = !isJourney(p);
  $('#editStagesBtn').hidden = !isJourney(p) || !!p.archived;
renderTasks(p);
  renderLegs(p);
  renderFinish(p);
}

function renderTasks(p) {
  if (!p.tasks) return;
  const n = p.tasks.length;
  const share = n ? round1(100 / n) : 0; // every routine task is an equal slice of the potion
  $('#tasks').innerHTML = p.tasks.map((t, i) => `
    <button class="task ${t.done ? 'done' : ''}" data-task="${t.id}" aria-pressed="${t.done}" ${p.archived ? 'disabled' : ''}
            style="--c:${colorAt((i + 0.5) / n)}">
      <span class="check">${CHECK_SVG}</span>
      <span class="task-name">${esc(t.name)}</span>
      <span class="task-pct">+${fmtPct(share)}%</span>
    </button>`).join('');
  const left = p.tasks.filter((t) => !t.done).length;
  const bonus = bonusState(p);
  const by = bonus && bonusLabel(p.bonusBy);
  const bonusTxt = bonus === 'earned' ? ` · ⭐ Done before ${by}: +${fmtPct(bonusPct(p))}% early bonus`
    : bonus === 'open' ? ` · ⏰ Finish before ${by} for a +30% early bonus`
    : bonus === 'missed' ? ` · ${by} has passed, no early bonus today`
    : '';
  $('#taskHint').textContent = (p.archived ? ''
    : left === 0 ? 'Every task is done.'
    : `Tick tasks off as you do them · ${left} left · each one fills an equal share of the potion`) + bonusTxt;
}

// ---------- countdown text (campfire timers) ----------
const pad2 = (n) => String(n).padStart(2, '0');
function clockText(ms, roundUp = false) {
  const s = (roundUp ? Math.ceil : Math.round)(Math.max(0, Math.abs(ms)) / 1000);
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60);
  return h ? `${h}:${pad2(m)}:${pad2(s % 60)}` : `${m}:${pad2(s % 60)}`;
}

// ---------- alarm when a campfire burns down ----------
// One timeout per burning fire. Rings once.
let audioCtx = null;
const alarmTimers = new Map(); // key → timeout id
const alarmRung = new Set();

// Browsers keep audio muted until the page has been clicked or typed into, so unlock it then
function unlockAudio() {
  try {
    audioCtx ||= new (window.AudioContext || window.webkitAudioContext)();
    if (audioCtx.state === 'suspended') audioCtx.resume();
  } catch { /* no audio, the toast and notification still show */ }
}

// Three rounds of a rising three-note chime, about 3 seconds
function playAlarm() {
  unlockAudio();
  if (!audioCtx) return;
  const t0 = audioCtx.currentTime + 0.05;
  for (let round = 0; round < 3; round++) {
    [660, 880, 1100].forEach((freq, i) => {
      const at = t0 + round * 1.0 + i * 0.16;
      const osc = audioCtx.createOscillator(), gain = audioCtx.createGain();
      osc.type = 'triangle';
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.0001, at);
      gain.gain.exponentialRampToValueAtTime(0.35, at + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.5);
      osc.connect(gain).connect(audioCtx.destination);
      osc.start(at);
      osc.stop(at + 0.55);
    });
  }
}

// Ask once, from a click, so a background tab can still pop a macOS notification
function askNotify() {
  if ('Notification' in window && Notification.permission === 'default') Notification.requestPermission().catch(() => {});
}

// A campfire timer (tokens spent in the Grove) burned down
function ringFire(sid, key) {
  alarmTimers.delete(key);
  if (alarmRung.has(key)) return;
  const s = spendsOf().find((x) => x.id === sid);
  if (!s) return;
  alarmRung.add(key);
  playAlarm();
  const name = typeName(s.type);
  const title = `${TOKEN_TYPES[s.type]?.emoji || '🔥'} ${name} time is up`;
  const body = `The ${plural(s.count, 'hour')} from ${plural(s.count, `${name} token`)} burned down.`;
  toast(`${title}. ${body}`);
  if (document.hidden && 'Notification' in window && Notification.permission === 'granted') {
    try {
      const n = new Notification(title, { body, tag: key });
      n.onclick = () => { window.focus(); location.hash = 'grove'; n.close(); };
    } catch { /* notifications unavailable */ }
  }
  renderGrove(); // the fire goes out in the Grove view
}

// Called on every renderTabs(): keep exactly one pending alarm per burning campfire
function scheduleAlarms() {
  const want = new Map();
  for (const s of spendsOf()) {
    // endsAt is in the key so a resumed fire (endsAt moved later) drops its old, too-early timeout
    const key = `fire:${s.id}:${s.endsAt}`, left = fireLeft(s);
    if (left > 0 && !s.pausedAt && !alarmRung.has(key)) want.set(key, { ring: () => ringFire(s.id, key), left });
  }
  for (const [key, t] of alarmTimers) if (!want.has(key)) { clearTimeout(t); alarmTimers.delete(key); }
  for (const [key, { ring, left }] of want) {
    if (!alarmTimers.has(key)) alarmTimers.set(key, setTimeout(ring, left + 50));
  }
}

function renderFinish(p) {
  const el = $('#finish');
  if (p.archived) {
    const when = p.archivedAt ? new Date(p.archivedAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) : '';
    el.innerHTML = `<p>Archived${when ? ` on ${when}` : ''}. Restore it to make changes.</p>
      <button class="btn btn-ghost" data-action="restore">↺ Restore</button>`;
  } else if (p.progress >= 100) {
    el.innerHTML = `<p>The potion is full. Nicely done.</p>
      <button class="btn btn-moss btn-big" data-action="archive">Archive ${esc(p.name)}</button>`;
  } else {
    el.innerHTML = '';
  }
}

function renderTrail() {
  const p = active();
  if (!p) return;
  renderLog(p);
}

function renderLog(p) {
  $('#log').innerHTML = [...p.history].reverse().map((h) => {
    let cls = 'zero', delta = '·';
    if (h.kind === 'start') delta = '🌱';
    else if (h.kind === 'timer') delta = '⏱';
    else if (h.delta > 0) { cls = 'up'; delta = `+${fmtPct(h.delta)}`; }
    else if (h.delta < 0) { cls = 'down'; delta = `−${fmtPct(-h.delta)}`; }
    const title = h.kind === 'start' ? esc(h.note || 'Tracker planted')
      : h.kind === 'timer' ? `<b>${esc(h.note)}</b>`
      : h.kind === 'reshape' ? `Stages reshaped · now <b>${fmtPct(h.value)}%</b>`
      : `Reached <b>${fmtPct(h.value)}%</b>` +
        (h.stage ? ` <span class="leg-tag">${esc(h.stageName)} → ${fmtPct(h.stageTo)}%</span>` : '');
    const note = h.note && !['start', 'reshape', 'timer'].includes(h.kind) ? ` <span class="n">— ${esc(h.note)}</span>` : '';
    return `<li><span class="delta ${cls}">${delta}</span><span class="what">${title}${note}</span><time datetime="${h.at}" title="${fullDate(h.at)}">${relTime(h.at)}</time></li>`;
  }).join('');
}

// ============================================================
//  Actions
// ============================================================
let queue = Promise.resolve(); // keep progress writes in order

// floating "+5%", sparkles, and a toast when the potion fills
function celebrate(prev, next, name) {
  const delta = round1(next - prev);
  const color = colorAt(next / 100);
  if (delta !== 0) floater(`${delta > 0 ? '+' : '−'}${fmtPct(Math.abs(delta))}%`, flask.edgeX(), flask.padTop - flask.heroH - 4, color);
  if (delta > 0) sparks(flask.edgeX(), flask.edgeY());
  if (next >= 100 && prev < 100) {
    setTimeout(() => toast(`✨ ${name} complete — the potion is brewed!`), 900);
    sparks(flask.edgeX(), flask.edgeY(), 40);
  }
}

// Apply a server response for the active project and animate the change
function applyUpdate(updated) {
  const prev = flask.target;
  replaceProject(updated);
  renderTabs();
  if (state.activeId !== updated.id) return;
  flask.setTarget(updated.progress);
  celebrate(prev, updated.progress, updated.name);
  renderProjectChrome();
  renderTrail();
}

// id: the routine day (the open tracker unless the Today board says otherwise)
function toggleTask(taskId, id = state.activeId) {
  const p = state.projects.find((x) => x.id === id);
  if (!p || p.archived || !p.tasks) return;
  const task = p.tasks.find((t) => t.id === taskId);
  if (!task) return;
  const done = !task.done;
  queue = queue.then(async () => {
    try {
      applyUpdate(await api.toggleTask(id, taskId, done));
    } catch (e) { toast(e.message); }
  });
}

async function setArchived(archived) {
  const p = active();
  if (!p) return;
  await queue;
  try {
    const updated = await api.archive(p.id, archived);
    replaceProject(updated);
    if (archived) {
      // move on to the next live tracker (or the empty state)
      const next = liveProjects()[0];
      setActive(next ? next.id : null);
      toast(`📦 Archived “${updated.name}”`);
    } else {
      renderTabs();
      renderProjectChrome();
      renderTrail();
      toast(`↺ Restored “${updated.name}”`);
    }
  } catch (e) { toast(e.message); }
}

// stay: start it from the Today board without leaving it
async function startRoutine(templateId, { planted = false, stay = false } = {}) {
  closeMenus();
  try {
    const p = await api.startTemplate(templateId, todayKey());
    const isNew = !state.projects.some((x) => x.id === p.id);
    replaceProject(p);
    if (stay) { renderTabs(); toast(isNew ? `☀ Started “${p.name}”` : `“${p.name}” is already going`); return; }
    setActive(p.id);
    toast(planted ? `☀ Planted a new routine. “${p.name}” has begun`
      : isNew ? `☀ Started “${p.name}”` : `Opened “${p.name}”`);
  } catch (e) { toast(e.message); }
}

// ---------- journeys: one potion filled by named stages, each with its own share ----------
const isJourney = (p) => !!p && Array.isArray(p.stages);
// same formula as server.js: each stage's progress weighted by its share
const journeyProgress = (p) => round1(Math.min(100, p.stages.reduce((s, st) => s + (st.share * st.progress) / 100, 0)));

// ---------- the Grove: one master bar that every journey and routine fills ----------
// Never stored: it's worked out from the trackers every time, so every fill, untick, undo, reshape
// and delete moves it (and can take tokens back). Archived trackers still count.
// worth = how much of the Grove bar a tracker fills when it's full (missing = 100; 300 = three tokens).
const worthOf = (p) => (p && Number.isFinite(p.worth) ? p.worth : 100);
const groveOf = (total) => {
  const t = round1(Math.max(0, total));
  const tokens = Math.floor(t / 100);
  return { total: t, tokens, bar: round1(t - tokens * 100) };
};
// a ticked todo adds its whole worth (5–20%); open ones add nothing
const todoWorth = (t) => (Number.isFinite(t.worth) ? t.worth : TODO_WORTH_DEFAULT);
const todosWorth = () => state.todos.reduce((s, t) => s + (t.done ? todoWorth(t) : 0), 0);
// ---- early bonus: a routine day with `bonusBy` ("HH:MM", local) earns 30% more of its progress
// if every task was done before that time on its own day. Derived from the doneAt times, never stored.
const BONUS_RATE = 0.3;
const bonusDeadline = (p) => (p && p.bonusBy && p.date ? new Date(`${p.date}T${p.bonusBy}:00`) : null);
// when the last task was ticked, or null while any is open (older `completed` days have no times)
function finishedAt(p) {
  const tasks = p.tasks || [];
  if (!tasks.length || tasks.some((t) => !t.done || !t.doneAt)) return null;
  return tasks.map((t) => t.doneAt).sort().at(-1);
}
// null (no bonus time) | 'earned' | 'open' (still time) | 'missed'
function bonusState(p, at = Date.now()) {
  const by = bonusDeadline(p);
  if (!by) return null;
  const end = finishedAt(p);
  if (end) return Date.parse(end) < by.getTime() ? 'earned' : 'missed';
  return at < by.getTime() ? 'open' : 'missed';
}
const bonusPct = (p) => (bonusState(p) === 'earned' ? round1(p.progress * BONUS_RATE) : 0);
const bonusLabel = (hhmm) => { const [h, m] = hhmm.split(':').map(Number); return new Date(2000, 0, 1, h, m).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }); };
// what one tracker gives the Grove: progress (plus any early bonus) × worth
const groveShare = (p) => ((p.progress + bonusPct(p)) * worthOf(p)) / 100;
// tends in the Clearing add their worth too (see the Clearing section)
const groveTotal = (projects = state.projects) => projects.reduce((s, p) => s + groveShare(p), 0)
  + todosWorth() + areasWorth();
const groveState = () => groveOf(groveTotal());
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
let groveOpen = false;
let groveReturnId = null; // the tracker to go back to when the Grove view closes
let groveSeen = null;     // the Grove as last drawn, to spot tokens sprouting or withering
let groveWrap = null;

// A Grove token: a little pixel picture (9×11) on a gold-rimmed coin
const coinSvg = (rows, col, rim = '#f5d36b') => {
  const px = rows.flatMap((r, y) => [...r].map((c, x) => (col[c] ? `<rect x="${x + 3.5}" y="${y + 2.5}" width="1.02" height="1.02" fill="${col[c]}"/>` : ''))).join('');
  return `<svg viewBox="0 0 16 16" width="42" height="42" shape-rendering="crispEdges" aria-hidden="true"><circle cx="8" cy="8" r="7.4" fill="#0e2a21" stroke="${rim}" stroke-width="1.1" shape-rendering="geometricPrecision"/>${px}</svg>`;
};
const WOOD = '#b07a4f', STEEL = '#aebdc4', SHINE = '#e8f0f2';

// Token types. Each token's type is picked before it's earned and kept in state.grove.picks
// (pick i = token i+1, never changed), so a token that withers grows back as the same type.
const TOKEN_TYPES = {
  terraform: {
    name: 'Terraform', emoji: '⛏️', blurb: 'Shape the land', locked: true, // the coin is a shovel; 🪏 is too new for macOS 15.1
    svg: coinSvg(['...TTT...', '...T.T...', '....T....', '....T....', '....T....', '....T....', '..SSSSS..', '..SLSSS..', '..SLSSS..', '...SSS...', '....S....'],
      { T: WOOD, S: STEEL, L: SHINE }),
  },
  recruit: {
    name: 'Recruit', emoji: '🌳', blurb: 'Bring someone new to the Grove', locked: true,
    svg: coinSvg(['....G....', '...GGG...', '..GGLGG..', '...GGG...', '..GGGLG..', '.GGLGGGG.', '..GGGGG..', '.GGGGLGG.', 'GGGGGGGGG', '....T....', '....T....'],
      { G: '#4fae63', L: '#9be7a0', T: WOOD }),
  },
  design: {
    name: 'Design', emoji: '📐', blurb: 'Draw up the plans',
    svg: coinSvg(['.........', 'BBBBBBBBB', 'BBBBWBBBB', 'BBBWBWBBB', 'BBWBBBWBB', 'BWWWWWWWB', 'BBWBBBWBB', 'BBWBWBWBB', 'BBWBWBWBB', 'BBWWWWWBB', 'BBBBBBBBB'],
      { B: '#3b7dd8', W: '#cfe6ff' }),
  },
  building: {
    name: 'Building', emoji: '🔨', blurb: 'Raise something new', locked: true,
    svg: coinSvg(['.........', '.HHHHHHH.', 'HHLLLLHHH', 'HHHHHHHH.', '.HHHHHHH.', '....T....', '....T....', '....T....', '....T....', '...TTT...', '...TTT...'],
      { H: STEEL, L: SHINE, T: WOOD }),
  },
};
// an earned token whose type hasn't been picked yet
const UNCHOSEN_SVG = coinSvg(['.........', '...QQQ...', '..Q...Q..', '......Q..', '.....Q...', '....Q....', '....Q....', '.........', '....Q....', '.........', '.........'],
  { Q: '#f5d36b' }, 'rgba(245, 211, 107, 0.45)');
const tokenTypeAt = (i) => state.grove.picks[i]?.type || null; // the type of token i+1
const typeName = (t) => TOKEN_TYPES[t]?.name || 'unchosen';
// The next token (or one already grown) has no type yet, so it's time to choose
const needsPick = (tokens = groveState().tokens) => state.grove.picks.length <= tokens;
// "a Design" / "An unchosen"
const aType = (t, cap = false) => {
  const n = typeName(t);
  const a = /^[aeiou]/i.test(n) ? 'an' : 'a';
  return `${cap ? a[0].toUpperCase() + a.slice(1) : a} ${n}`;
};

// ---------- spending tokens at the campfire ----------
// state.grove.spends is append-only ({ id, type, count, at, endsAt }); each token buys one hour on a timer.
// Tokens grown stay derived from the trackers, so what's left to spend is grown minus spent, per type.
// A spent token that later withers leaves its type short until it grows back.
const HOUR_MS = 60 * 60 * 1000;
const spendsOf = () => state.grove.spends || [];
// A paused fire (pausedAt set) keeps the time it had left when it was paused; resuming moves endsAt later
const fireLeft = (s) => Date.parse(s.endsAt) - (s.pausedAt ? Date.parse(s.pausedAt) : Date.now());
const burningFires = () => spendsOf().filter((s) => fireLeft(s) > 0); // lit or paused, not yet burned down
function tokenPurse(tokens = groveState().tokens) {
  const grown = {}, spent = {}, left = {};
  let unchosen = 0;
  for (let i = 0; i < tokens; i++) {
    const t = tokenTypeAt(i);
    if (t) grown[t] = (grown[t] || 0) + 1; else unchosen++;
  }
  for (const s of spendsOf()) spent[s.type] = (spent[s.type] || 0) + s.count;
  let spendable = 0;
  for (const t of Object.keys(TOKEN_TYPES)) { left[t] = Math.max(0, (grown[t] || 0) - (spent[t] || 0)); spendable += left[t]; }
  const spentAll = Object.values(spent).reduce((a, b) => a + b, 0);
  // in hand = the ones that can be spent, plus grown ones still waiting for a type
  return { grown, spent, left, unchosen, spendable, spentAll, inHand: spendable + unchosen };
}

// Pixel-art campfire (16×16): flames flicker in two layers (CSS), embers drift up
const pixRects = (rows, col) => rows.flatMap((r, y) => [...r].map((c, x) => (col[c] ? `<rect x="${x}" y="${y}" width="1.02" height="1.02" fill="${col[c]}"/>` : ''))).join('');
const FIRE_ROWS = [
  '................', '.......F........', '.......FF.......', '......FFF.F.....', '......FYFFF.....',
  '.....FFYYFF.....', '....F.FYYYFF....', '....FFYYWYYF....', '...FFYYWWYYFF...', '...FYYWWWWYYF...',
  '...FYYWWWWYYF...', '....FYYWWYYF....',
];
const LOG_ROWS = [
  '..LL.FFFFFF.LL..', '..ELLL....LLLE..', '.....LLLLLL.....', '.SS.ELL..LLE.SS.',
];
const CAMPFIRE_SVG = `<svg viewBox="0 0 16 16" shape-rendering="crispEdges" aria-hidden="true">
  <g class="flame">${pixRects(FIRE_ROWS, { F: '#ff7a2f', Y: '#ff7a2f', W: '#ff7a2f' })}</g>
  <g class="flame flame-in">${pixRects(FIRE_ROWS, { Y: '#ffc94a', W: '#fff1b8' })}</g>
  <g transform="translate(0 12)">${pixRects(LOG_ROWS, { L: '#8a5a36', E: '#d9a571', S: '#6f7f86', F: '#c8461f' })}</g>
  <rect class="ember" x="5" y="2" width="1" height="1" fill="#ffc94a"/><rect class="ember" x="11" y="1" width="1" height="1" fill="#ff7a2f"/>
</svg>`;

// Topbar badge, token toasts, and the Grove view when it's open. Runs on every renderTabs().
function renderGrove() {
  const g = groveState();
  const purse = tokenPurse(g.tokens);
  $('#groveBar').style.cssText = legFillStyle(g.bar);
  $('#groveTokenCount').innerHTML = purse.inHand ? `<span aria-hidden="true">🪙</span> ${purse.inHand}` : '';
  const btn = $('#groveBtn');
  const choose = needsPick(g.tokens);
  $('#groveAlert').hidden = !choose;
  const lit = burningFires().filter((s) => !s.pausedAt).length;
  const fires = lit ? ` · 🔥 ${plural(lit, 'fire')} burning` : '';
  btn.title = choose
    ? `A token is ready to choose. Open your Grove. (${fmtPct(g.bar)}% · ${plural(purse.inHand, 'token')} in hand)`
    : `Your Grove: ${fmtPct(g.bar)}% · ${fmtPct(round1(100 - g.bar))}% to the next token (${typeName(tokenTypeAt(g.tokens))}) · ${plural(purse.inHand, 'token')} in hand${fires}`;
  btn.setAttribute('aria-pressed', String(groveOpen));

  const before = groveSeen;
  groveSeen = g;
  const gained = before ? g.tokens - before.tokens : 0;
  if (gained > 0) {
    const t = tokenTypeAt(g.tokens - 1);
    const what = gained === 1
      ? (t ? `${TOKEN_TYPES[t].emoji} ${aType(t, true)} token sprouted!` : '🪙 A Grove token sprouted!')
      : `🪙 ${gained} Grove tokens sprouted!`;
    const next = choose ? ' Choose your next token in the Grove.' : ` You have ${purse.inHand}.`;
    // after a "potion is brewed" toast, if this change also filled a tracker
    setTimeout(() => toast(what + next), 2700);
    btn.classList.remove('sprout');
    void btn.offsetWidth; // restart the animation
    btn.classList.add('sprout');
  } else if (gained < 0) {
    const t = tokenTypeAt(before.tokens - 1);
    toast(gained === -1
      ? `🍂 ${aType(t, true)} token withered. You have ${purse.inHand}${t ? `; it grows back as ${typeName(t)}` : ''}.`
      : `🍂 ${-gained} Grove tokens withered. You have ${purse.inHand}; they grow back as the same types.`);
  }

  if (!groveOpen) return;
  clearTimeout(groveWrap);
  if (gained > 0) {
    // fill to the brim, then loop back round
    flask.setTarget(100);
    groveWrap = setTimeout(() => { flask.shown = 0; flask.setTarget(groveState().bar); }, 1400);
  } else {
    if (gained < 0) flask.shown = 100;
    flask.setTarget(g.bar);
  }
  renderGrovePanel(g);
  renderGroveTrail();
}

function openGrove() {
  closeMenus();
  if (!groveOpen) groveReturnId = state.activeId || plantReturnId || (todayOpen ? TODAY : null) || (todoOpen ? todoReturnId : null) || (clearingOpen ? clearingReturnId : null);
  closeToday();
  closeTodoView();
  closeClearing();
  groveOpen = true;
  state.activeId = null;
  plantReturnId = null;
  history.replaceState(null, '', '#grove');
  $('#empty').hidden = true;
  $('#project').hidden = false;
  $('#trail').hidden = false;
  $('#project').classList.add('grove-mode');
  $('#grovePanel').hidden = false;
  $('#plantBtn').setAttribute('aria-pressed', 'false');
  $('#pname').textContent = 'Grove';
  document.title = 'Grove';
  flask.layout();
  flask.shown = 0;
  flask.facing = 1;
  groveSeen = null; // no token toasts for just opening it
  renderTabs();
}

function leaveGrove() {
  if (groveReturnId === TODAY) { openToday(); return; }
  const back = state.projects.find((p) => p.id === groveReturnId && !p.archived) || liveProjects()[0];
  setActive(back ? back.id : null);
}

function renderGrovePanel(g) {
  const purse = tokenPurse(g.tokens);
  const counts = { ...purse.left, '?': purse.unchosen };
  const byType = [...Object.keys(TOKEN_TYPES), '?'].filter((t) => counts[t])
    .map((t) => `${counts[t]} ${t === '?' ? 'unchosen' : typeName(t)}`).join(' · ');
  const spent = purse.spentAll ? `${byType ? ' · ' : ''}${purse.spentAll} spent at the campfire` : '';
  $('#groveSum').innerHTML = !g.tokens
    ? `No Grove tokens yet. Fill the bar to 100% to grow your first one.`
    : purse.inHand
      ? `<b>${plural(purse.inHand, 'Grove token')}</b> in hand · ${byType}${spent}`
      : `<b>No tokens in hand</b> · ${plural(g.tokens, 'token')} grown${spent}`;
  // the tokens in hand, in the order they grew; spent ones leave the list (the earliest of their type)
  const skip = { ...purse.spent };
  const shown = [];
  for (let i = 0; i < g.tokens; i++) {
    const t = tokenTypeAt(i);
    if (t && skip[t] > 0) { skip[t]--; continue; }
    shown.push({ t, i });
  }
  const MAX_SHOWN = 40;
  $('#groveTokens').innerHTML = shown.slice(0, MAX_SHOWN).map(({ t, i }, k) =>
    `<span class="token${t ? '' : ' unchosen'}" style="--i:${k}" title="Token ${i + 1}: ${t ? typeName(t) : 'not chosen yet'}">${t ? TOKEN_TYPES[t].svg : UNCHOSEN_SVG}</span>`,
  ).join('') + (shown.length > MAX_SHOWN ? `<span class="token-more">×${shown.length}</span>` : '');
  renderCampfire(purse);
  renderGrovePick(g);
}

// The campfire button and any timers burning from spent tokens
let fireTick = null;
function renderCampfire(purse) {
  const btn = $('#campfireBtn');
  btn.disabled = !purse.spendable;
  $('#campfireHint').textContent = purse.spendable
    ? `${plural(purse.spendable, 'token')} to spend · 1 token = 1 hour`
    : purse.unchosen ? 'Choose a type for your new token first' : 'Grow a token to light the fire';
  btn.title = purse.spendable ? 'Spend Grove tokens on hours of time' : 'No tokens to spend yet';

  clearInterval(fireTick);
  fireTick = null;
  const fires = burningFires();
  $('#groveFires').innerHTML = fires.map((s) => {
    const t = TOKEN_TYPES[s.type];
    const ends = new Date(s.endsAt).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
    const from = `${plural(s.count, 'hour')} from ${plural(s.count, `${typeName(s.type)} token`)}`;
    const paused = !!s.pausedAt;
    return `<div class="race fire ${paused ? 'paused' : 'running'}" data-fire="${s.id}">
      <span class="race-time" data-fire-left></span>
      <span class="race-text"><b>${t?.emoji || '🔥'} ${typeName(s.type)}${paused ? ' · banked' : ''}</b><small>${from} · ${paused ? 'paused, the clock waits for you' : `the alarm rings at ${ends}`}</small></span>
      <button type="button" class="btn btn-ghost fire-pause" data-fire-pause="${s.id}" data-paused="${paused}"
        title="${paused ? 'Relight the fire and let the clock run again' : 'Bank the fire: the clock stops until you resume'}">${paused ? '▶ Resume' : '⏸ Pause'}</button>
      <span class="race-bar"><i data-fire-bar></i></span>
    </div>`;
  }).join('');
  if (!fires.length) return;
  const update = () => {
    if (!groveOpen) { clearInterval(fireTick); fireTick = null; return; }
    let out = false;
    for (const s of fires) {
      const el = $(`#groveFires [data-fire="${s.id}"]`);
      if (!el) continue;
      const left = fireLeft(s);
      if (left <= 0) out = true;
      el.querySelector('[data-fire-left]').textContent = clockText(left, true);
      el.querySelector('[data-fire-bar]').style.width = `${clamp(left / (s.count * HOUR_MS), 0, 1) * 100}%`;
      el.classList.toggle('urgent', !s.pausedAt && left > 0 && left < 60000);
    }
    if (out) renderGrove(); // a fire burned out: drop it and log it on the Trail
  };
  update();
  if (fires.some((s) => !s.pausedAt)) fireTick = setInterval(update, 1000); // paused clocks don't move
}

// ⏸ / ▶ on a campfire timer: bank the fire (the clock stops) or relight it
function toggleFirePause(id, paused) {
  askNotify();
  queue = queue.then(async () => {
    try {
      state.grove = await api.pauseFire(id, paused);
      const s = spendsOf().find((x) => x.id === id);
      if (s && paused) toast(`⏸ The ${typeName(s.type)} fire is banked with ${clockText(fireLeft(s), true)} left.`);
      else if (s) {
        const ends = new Date(s.endsAt).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
        toast(`🔥 The ${typeName(s.type)} fire is burning again. The alarm rings at ${ends}.`);
      }
    } catch (e) {
      toast(e.message);
      try { state.grove = await api.grove(); } catch { /* keep what we have */ }
    }
    renderTabs(); // reschedules the alarm and redraws the Grove
  });
}

// ---------- the spend dialog: which type, how many, then "are you sure?" ----------
const spendDraft = { type: null, count: 1, confirming: false };

function openSpend() {
  const purse = tokenPurse();
  const first = Object.keys(TOKEN_TYPES).find((t) => purse.left[t] > 0);
  if (!first) { toast('No tokens to spend yet. Fill the Grove bar to grow one.'); return; }
  Object.assign(spendDraft, { type: purse.left[spendDraft.type] > 0 ? spendDraft.type : first, count: 1, confirming: false });
  $('#spendError').textContent = '';
  renderSpend();
  $('#spendSheet').showModal();
  $(`#spendTypes [data-spend-type="${spendDraft.type}"]`)?.focus();
}

function renderSpend() {
  const { left } = tokenPurse();
  const max = left[spendDraft.type] || 0;
  if (max) spendDraft.count = clamp(spendDraft.count, 1, max);
  const { type, count, confirming } = spendDraft;
  const name = typeName(type);
  $('#spendTypes').innerHTML = Object.entries(TOKEN_TYPES).map(([id, t]) => {
    const n = left[id] || 0;
    const on = id === type;
    return `<button type="button" class="pick-card${on ? ' chosen' : ''}" role="radio" aria-checked="${on}" data-spend-type="${id}"${n ? '' : ' disabled'}>
      ${t.svg}<span><b>${t.name}</b><small>${n ? `${n} to spend` : 'None to spend'}</small></span></button>`;
  }).join('');
  const input = $('#spendCount');
  input.max = String(max);
  if (document.activeElement !== input) input.value = String(count);
  $('#spendLess').disabled = count <= 1;
  $('#spendMore').disabled = count >= max;
  $('#spendHours').textContent = `= ${plural(count, 'hour')} on the clock`;

  $('#spendChoose').hidden = confirming;
  $('#spendConfirm').hidden = !confirming;
  $('#spendTitle').textContent = confirming ? 'Are you sure?' : 'Spend tokens';
  $('#spendQuestion').innerHTML = `Spend <b>${plural(count, `${esc(name)} token`)}</b> for a <b>${count}-hour</b> ${esc(name)} timer?`;
  $('#spendBack').textContent = confirming ? 'Back' : 'Cancel';
  $('#spendGo').textContent = confirming ? 'Yes, light the fire' : 'Spend…';
}

// Read the "how many" box: a whole number from 1 to what's left of that type, or an error message
function spendCountError() {
  const max = tokenPurse().left[spendDraft.type] || 0;
  const n = Number($('#spendCount').value);
  if (!max) return `You have no ${typeName(spendDraft.type)} tokens left to spend.`;
  if (!Number.isInteger(n) || n < 1 || n > max) return `Spend a whole number of ${typeName(spendDraft.type)} tokens, from 1 to ${max}.`;
  spendDraft.count = n;
  return '';
}

function submitSpend() {
  const err = spendCountError();
  $('#spendError').textContent = err;
  if (err) { spendDraft.confirming = false; renderSpend(); return; }
  if (!spendDraft.confirming) {
    spendDraft.confirming = true;
    renderSpend();
    $('#spendGo').focus();
    return;
  }
  askNotify();
  const { type, count } = spendDraft;
  const slot = spendsOf().length;
  $('#spendGo').disabled = true;
  queue = queue.then(async () => {
    try {
      state.grove = await api.spendTokens(type, count, slot);
      $('#spendSheet').close();
      const s = spendsOf()[spendsOf().length - 1];
      const ends = new Date(s.endsAt).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
      toast(`🔥 The fire is lit: ${plural(count, 'hour')} of ${typeName(type)}. The alarm rings at ${ends}.`);
    } catch (e) {
      $('#spendError').textContent = e.message;
      try { state.grove = await api.grove(); } catch { /* keep what we have */ }
    }
    $('#spendGo').disabled = false;
    renderTabs(); // schedules the alarm and redraws the Grove
  });
}

// Choose the type of the next token, or show the ones already locked in
function renderGrovePick(g) {
  const picks = state.grove.picks;
  const toGo = `${fmtPct(round1(100 - g.bar))}% to go`;
  if (needsPick(g.tokens)) {
    const slot = picks.length;
    const head = slot < g.tokens
      ? `Choose token #${slot + 1}. It's already grown and waiting for a type.`
      : `Choose your next token · ${toGo}`;
    $('#grovePick').innerHTML = `<p class="pick-head"><b>${head}</b><small>Your choice is locked in. You'll get it when the bar fills.</small></p>
      <div class="pick-cards">${Object.entries(TOKEN_TYPES).map(([id, t]) =>
        t.locked
          ? `<button type="button" class="pick-card locked" aria-disabled="true" title="Locked">${t.svg}<span><b>${t.name}</b><small>🔒 Locked</small></span></button>`
          : `<button type="button" class="pick-card" data-pick="${id}" data-slot="${slot}">${t.svg}<span><b>${t.name}</b><small>${t.blurb}</small></span></button>`).join('')}</div>`;
    return;
  }
  const locked = picks.slice(g.tokens).map((p) => p.type);
  const later = locked.slice(1, 6).map(typeName);
  $('#grovePick').innerHTML = `<p class="pick-next"><span>Next token: <span class="pick-lock">🔒 ${TOKEN_TYPES[locked[0]].svg}<b>${typeName(locked[0])}</b></span> · ${toGo}</span>` +
    (later.length ? `<small>then ${later.join(', ')}${locked.length > 6 ? '…' : ''}</small>` : '') + `</p>`;
}

function pickToken(type, slot) {
  queue = queue.then(async () => {
    try {
      state.grove = await api.pickToken(type, slot);
      toast(`🔒 Locked in: ${slot < groveState().tokens ? `token #${slot + 1} is` : 'your next token will be'} ${aType(type)}.`);
    } catch (e) {
      toast(e.message);
      try { state.grove = await api.grove(); } catch { /* keep what we have */ }
    }
    renderGrove();
  });
}

// Every tracker's history merged in time order. Each entry moves the Grove by delta × worth / 100.
function groveTimeline() {
  const events = [];
  for (const p of state.projects) {
    const w = worthOf(p);
    for (const h of p.history || []) if (h.delta) events.push({ at: h.at, p, h, change: (h.delta * w) / 100 });
    const b = bonusPct(p);
    if (b) events.push({ at: finishedAt(p), p, bonus: b, change: (b * w) / 100 });
  }
  for (const t of state.todos) if (t.done && t.doneAt) events.push({ at: t.doneAt, todo: t, change: todoWorth(t) });
  for (const a of state.areas) for (const t of a.tends || []) events.push({ at: t.at, area: a, tend: t, change: tendWorth(a, t) });  events.sort((a, b) => a.at.localeCompare(b.at));
  let total = 0;
  for (const e of events) { e.before = round1(total); total += e.change; e.after = round1(Math.max(0, total)); }
  return events;
}

function renderGroveTrail() {
  // token picks, campfire spends and their timers running out are merged in as their own lines
  const events = [
    ...groveTimeline(),
    ...state.grove.picks.map((pick, i) => ({ at: pick.at, pick, slot: i })),
    ...spendsOf().flatMap((s) => [{ at: s.at, spend: s }, ...(fireLeft(s) <= 0 ? [{ at: s.endsAt, burnt: s }] : [])]),
  ].sort((a, b) => a.at.localeCompare(b.at));
  const items = [];
  for (const e of events.slice(-200).reverse()) {
    const whenTxt = `<time datetime="${e.at}" title="${fullDate(e.at)}">${relTime(e.at)}</time>`;
    if (e.pick) {
      items.push(`<li><span class="delta zero">🔒</span><span class="what"><b>Chose ${aType(e.pick.type)} token</b> for token #${e.slot + 1}</span>${whenTxt}</li>`);
      continue;
    }
    if (e.spend) {
      const n = typeName(e.spend.type);
      items.push(`<li><span class="delta down">🔥</span><span class="what"><b>Spent ${plural(e.spend.count, `${n} token`)}</b> · a ${e.spend.count}-hour ${n} timer</span>${whenTxt}</li>`);
      continue;
    }
    if (e.burnt) {
      items.push(`<li><span class="delta zero">⌛</span><span class="what"><b>${typeName(e.burnt.type)} time is up</b> · the ${plural(e.burnt.count, 'hour')} burned down${e.burnt.pausedMs >= 60000 ? ` (banked for ${clockText(e.burnt.pausedMs)})` : ''}</span>${whenTxt}</li>`);
      continue;
    }
    const was = Math.floor(e.before / 100), now = Math.floor(e.after / 100);
    // one line per token, newest first (the list is reversed)
    for (let n = now; n > was; n--) {
      const t = tokenTypeAt(n - 1);
      items.push(`<li><span class="delta up">${t ? TOKEN_TYPES[t].emoji : '🪙'}</span><span class="what"><b>${aType(t, true)} token sprouted</b> · ${plural(n, 'token')} in all</span>${whenTxt}</li>`);
    }
    for (let n = now + 1; n <= was; n++) {
      items.push(`<li><span class="delta down">🍂</span><span class="what"><b>${aType(tokenTypeAt(n - 1), true)} token withered</b> · ${plural(n - 1, 'token')} in all</span>${whenTxt}</li>`);
    }
    const c = round1(e.change);
    const cls = c > 0 ? 'up' : c < 0 ? 'down' : 'zero';
    const delta = c > 0 ? `+${fmtPct(c)}` : c < 0 ? `−${fmtPct(-c)}` : '·';
    let tag, note = '';
    if (e.todo) tag = `☑ ${esc(e.todo.name)}`;
    else if (e.tend) {
      tag = `🌿 Tended ${esc(e.area.name)}`;
      if (e.tend.note) note = ` <span class="n">— ${esc(e.tend.note)}</span>`;
    } else if (e.bonus) {
      const w = worthOf(e.p);
      tag = `⭐ ${esc(e.p.name)} early bonus +${fmtPct(e.bonus)}%${w !== 100 ? ` × ${fmtPct(w)}%` : ''}`;
      note = ` <span class="n">— done before ${esc(bonusLabel(e.p.bonusBy))}</span>`;
    } else {
      const w = worthOf(e.p);
      tag = `${esc(e.p.name)} ${e.h.delta > 0 ? '+' : '−'}${fmtPct(Math.abs(e.h.delta))}%${w !== 100 ? ` × ${fmtPct(w)}%` : ''}`;
      if (e.h.note && !['reshape', 'timer'].includes(e.h.kind)) note = ` <span class="n">— ${esc(e.h.note)}</span>`;
    }
    items.push(`<li><span class="delta ${cls}">${delta}</span><span class="what">Grove <b>${fmtPct(e.after % 100 === 0 && e.after > 0 ? 100 : round1(e.after % 100))}%</b> <span class="leg-tag">${tag}</span>${note}</span>${whenTxt}</li>`);
  }
  $('#log').innerHTML = items.join('') || `<li><span class="delta zero">🌱</span><span class="what">Nothing has grown yet. Fill a journey or tick a routine.</span><time></time></li>`;
}

const POTION_GRADIENT = `linear-gradient(90deg, ${STOPS.map(([o, c]) => `${c} ${o * 100}%`).join(', ')})`;
const legFillStyle = (v) => `width:${v}%;background-image:${POTION_GRADIENT};background-size:${10000 / Math.max(v, 0.01)}% 100%`;
const stagePick = new Map(); // journey id → selected stage id (this session only)
let pendingStageWrites = 0;

function selectedStage(p) {
  if (!isJourney(p)) return null;
  return p.stages.find((s) => s.id === stagePick.get(p.id)) || p.stages.find((s) => s.progress < 100) || p.stages[0];
}

function selectStage(p, id) {
  stagePick.set(p.id, id);
  renderLegs(p);
}

function moveStage(dir) {
  const p = active();
  const st = selectedStage(p);
  if (!st) return;
  const i = clamp(p.stages.indexOf(st) + dir, 0, p.stages.length - 1);
  selectStage(p, p.stages[i].id);
  $('#legs .leg.selected')?.scrollIntoView({ block: 'nearest' });
}

// Task shapes are documented once, in server.js (JSDoc only, plain JSON objects):
// Stage → StageTask → Subtask (one level only), plus the separate RoutineTask for routine days.
/** @typedef {import('../server.js').Stage} Stage */
/** @typedef {import('../server.js').StageTask} StageTask */
/** @typedef {import('../server.js').Subtask} Subtask */
/** @typedef {import('../server.js').RoutineTask} RoutineTask */

// A stage with tasks fills from them (each task = an equal slice of its bar), not by hand
/** @type {(s: Stage | undefined) => boolean} */
const stageHasTasks = (s) => !!(s && s.tasks && s.tasks.length);
const PLUS_SVG = '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M12 5v14M5 12h14" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>';
const UP_SVG = '<svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true"><path d="M6 15l6-6 6 6" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const DOWN_SVG = '<svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true"><path d="M6 9l6 6 6-6" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const X_SVG = '<svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/></svg>';
let addingTaskFor = null; // "<journey id>/<stage id>" while that stage's "new task" box is open
let addingSubFor = null;  // "<journey id>/<stage id>/<task id>" while a task's "smaller task" box is open
let editingTask = null;   // "<journey id>/<stage id>/<task id>[/<smaller task id>]" while that name's ✎ box is open
let legsRendering = false; // the ✎ box losing focus to a re-render isn't the user leaving it
const expandedTasks = new Set(); // "<journey id>/<stage id>/<task id>" of tasks showing their smaller tasks (collapsed by default)
const expandedStages = new Set(); // "<journey id>/<stage id>" of stages showing their tasks (collapsed by default)
const CHEVRON_SVG = '<svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true"><path d="M9 6l6 6-6 6" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>';

function renderLegs(p) {
  if (!isJourney(p) || reorder) return; // mid-drag: the drop re-renders
  const sel = selectedStage(p);
  const box = $('#legs');
  // keep the "new task" boxes focused (and anything half-typed) across re-renders;
  // data-for is the task id for a smaller-task box, "" for the stage's own box
  const drafts = new Map([...box.querySelectorAll('.stask-input')].map((i) => [i.dataset.for, i.value]));
  const focusedFor = document.activeElement?.classList.contains('stask-input') ? document.activeElement.dataset.for : null;
  // same for an open ✎ box
  const oldEdit = box.querySelector('.stask-edit-input');
  const editDraft = oldEdit?.dataset.key === editingTask ? oldEdit.value : null;
  const editFocused = !!oldEdit && document.activeElement === oldEdit;
  box.classList.toggle('locked', !!p.archived);
  legsRendering = true;
  // ↑/↓ to reorder; the first stage's ↑ and the last stage's ↓ keep their space but stay hidden
  const gap = '<span class="stask-icon-gap"></span>';
  const arrow = (s, by, svg) =>
    `<button type="button" class="stask-icon" data-move-stage="${by}" title="Move ${esc(s.name)} ${by < 0 ? 'up' : 'down'}" aria-label="Move ${esc(s.name)} ${by < 0 ? 'up' : 'down'}">${svg}</button>`;
  const last = p.stages.length - 1;
  box.innerHTML = p.stages.map((s, i) => {
    const n = s.tasks?.length || 0;
    const done = n ? s.tasks.filter((t) => t.done).length : 0;
    const isSel = s.id === sel?.id;
    const open = isSel && n > 0 && expandedStages.has(`${p.id}/${s.id}`);
    return `<div class="leg ${isSel ? 'selected' : ''} ${s.progress >= 100 ? 'done' : ''} ${n ? 'has-tasks' : ''} ${open ? 'open' : ''}" data-stage="${esc(s.id)}"
                 ${n ? `aria-expanded="${open}" title="${open ? 'Hide' : 'Show'} its tasks"` : ''}>
      <span class="leg-label"><b title="${esc(s.name)}">${esc(s.name)}</b><small>${fmtPct(s.share)}% of the journey${n ? ` · ${done}/${n} tasks <span class="leg-chev">${CHEVRON_SVG}</span>` : ''}</small></span>
      <span class="leg-bar" role="slider" aria-label="${esc(s.name)}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${s.progress}"><i style="${legFillStyle(s.progress)}"></i></span>
      ${p.archived ? '<span></span>' : `<span class="leg-moves">${i > 0 ? arrow(s, -1, UP_SVG) : gap}${i < last ? arrow(s, 1, DOWN_SVG) : gap}</span>`}
      ${p.archived ? '<span></span>' : `<button type="button" class="leg-add" title="Add a task to ${esc(s.name)}" aria-label="Add a task to ${esc(s.name)}">${PLUS_SVG}</button>`}
      <b class="leg-pct">${fmtPct(s.progress)}%</b>
    </div>` + (isSel ? stageTasksHtml(p, s) : '');
  }).join('');
  box.querySelectorAll('.stask-input').forEach((i) => {
    i.value = drafts.get(i.dataset.for) || '';
    growTaskInput(i);
    if (i.dataset.for === focusedFor) i.focus();
  });
  const edit = box.querySelector('.stask-edit-input');
  if (edit && editDraft !== null) {
    edit.value = editDraft;
    if (editFocused) edit.focus();
  }
  if (edit) growTaskInput(edit);
  legsRendering = false;
}

// The "new task" box grows downward as the text wraps, so long tasks stay readable while typing.
function growTaskInput(el) {
  el.style.height = 'auto';
  el.style.height = `${el.scrollHeight + el.offsetHeight - el.clientHeight}px`;
}

// The selected stage's tasks, one per line under its row. Each task is worth 100% ÷ (number of tasks)
// of the bar; a task with smaller tasks splits its slice between them and ticks itself when they're done.
function stageTasksHtml(p, s) {
  const n = s.tasks?.length || 0;
  const key = `${p.id}/${s.id}`;
  const adding = addingTaskFor === key && !p.archived;
  if (!adding && !(n && expandedStages.has(key))) return ''; // collapsed (the default) or nothing to show
  const ro = !!p.archived;
  const slice = n ? 100 / n : 0;
  const icon = (attr, svg, label, danger) =>
    `<button type="button" class="stask-icon ${danger ? 'danger' : ''}" ${attr} title="${label}" aria-label="${label}">${svg}</button>`;
  // up/down arrows; the first item's ↑ and the last item's ↓ keep their space but stay hidden
  const moves = (i, count, name) =>
    (i > 0 ? icon('data-move="-1"', UP_SVG, `Move ${esc(name)} up`) : '<span class="stask-icon-gap"></span>') +
    (i < count - 1 ? icon('data-move="1"', DOWN_SVG, `Move ${esc(name)} down`) : '<span class="stask-icon-gap"></span>');
  const newBox = (forId, ph, label) =>
    `<form class="stask-add"><textarea class="stask-input" data-for="${esc(forId)}" rows="1" placeholder="${ph}" aria-label="${esc(label)}"></textarea></form>`;
  // the ✎ box that replaces a task's (or smaller task's) line while it's being renamed
  const editKey = (tid, uid) => `${key}/${tid}${uid ? `/${uid}` : ''}`;
  const editBox = (tid, uid, name) =>
    `<form class="stask-add stask-edit"><textarea class="stask-edit-input" data-key="${esc(editKey(tid, uid))}" data-tid="${esc(tid)}" data-uid="${esc(uid || '')}"
       rows="1" aria-label="Rename ${esc(name)}" title="Enter to save, Esc to cancel">${esc(name)}</textarea></form>`;

  const items = (s.tasks || []).map((t, i) => {
    const m = t.subtasks?.length || 0;
    const subsDone = m ? t.subtasks.filter((u) => u.done).length : 0;
    const addingSub = addingSubFor === `${key}/${t.id}` && !ro;
    const open = addingSub || (m > 0 && expandedTasks.has(`${key}/${t.id}`));
    const subs = open ? `<ul class="ssubs">
      ${(t.subtasks || []).map((u, j) => editingTask === editKey(t.id, u.id) && !ro
        ? `<li class="stask-line sub new" data-sub="${esc(u.id)}">${editBox(t.id, u.id, u.name)}</li>`
        : `<li class="stask-line sub ${u.done ? 'done' : ''}" data-sub="${esc(u.id)}">
          <button type="button" class="stask-toggle" aria-pressed="${u.done}" ${ro ? 'disabled' : ''}>
            <span class="check">${CHECK_SVG}</span><span class="stask-name">${esc(u.name)}</span><span class="stask-pct">+${fmtPct(round1(slice / m))}%</span>
          </button>
          ${ro ? '' : `<span class="stask-actions">${moves(j, m, u.name)}${icon('data-edit', PEN_SVG, `Rename ${esc(u.name)}`)}${icon('data-remove-sub', X_SVG, `Remove ${esc(u.name)}`, true)}</span>`}
        </li>`).join('')}
      ${addingSub ? `<li class="stask-line sub new">${newBox(t.id, 'Smaller task… press Enter', `New smaller task for ${t.name}`)}</li>` : ''}
    </ul>` : '';
    const line = editingTask === editKey(t.id) && !ro
      ? `<div class="stask-line new">${editBox(t.id, '', t.name)}</div>`
      : `<div class="stask-line ${t.done ? 'done' : ''}">
        <button type="button" class="stask-toggle ${m ? 'auto' : ''} ${open ? 'open' : ''}"
                ${m ? `aria-expanded="${open}" title="${open ? 'Hide' : 'Show'} smaller tasks. It ticks itself when they're all done"`
                    : `aria-pressed="${!!t.done}" ${ro ? 'disabled' : ''}`}>
          <span class="check">${CHECK_SVG}</span><span class="stask-name">${esc(t.name)}</span>
          ${m ? `<span class="stask-count">${subsDone}/${m}</span><span class="stask-chev">${CHEVRON_SVG}</span>` : ''}<span class="stask-pct">+${fmtPct(round1(slice))}%</span>
        </button>
        ${ro ? '' : `<span class="stask-actions">${moves(i, n, t.name)}${icon('data-edit', PEN_SVG, `Rename ${esc(t.name)}`)}${icon('data-add-sub', PLUS_SVG, `Add a smaller task to ${esc(t.name)}`)}${icon('data-remove-task', X_SVG, `Remove ${esc(t.name)}`, true)}</span>`}
      </div>`;
    return `<li class="stask" data-task="${esc(t.id)}" style="--c:${colorAt((i + 0.5) / n)}">
      ${line}
      ${subs}
    </li>`;
  }).join('');
  return `<ul class="stasks" data-stage="${esc(s.id)}">${items}
    ${adding ? `<li class="stask-line new">${newBox('', 'New task… press Enter', `New task for ${s.name}`)}</li>` : ''}
  </ul>`;
}

const focusTaskInput = (forId = '') => $(`#legs .stask-input[data-for="${CSS.escape(forId)}"]`)?.focus();

// Clicking a stage row: an unselected stage gets selected and shows its tasks;
// clicking the selected stage again collapses or expands them.
function pickStage(p, sid) {
  const key = `${p.id}/${sid}`;
  if (stageHasTasks(p.stages.find((s) => s.id === sid))) {
    if (selectedStage(p)?.id !== sid || !expandedStages.has(key)) expandedStages.add(key);
    else {
      expandedStages.delete(key);
      if (addingTaskFor === key) addingTaskFor = null; // collapsing also closes its "new task" box
    }
  }
  selectStage(p, sid);
}

function openTaskInput(p, sid) {
  stagePick.set(p.id, sid);
  addingTaskFor = `${p.id}/${sid}`;
  expandedStages.add(addingTaskFor);
  renderLegs(p);
  focusTaskInput();
}

// Show or hide a task's smaller tasks
function toggleExpanded(p, sid, tid) {
  const key = `${p.id}/${sid}/${tid}`;
  if (expandedTasks.has(key)) {
    expandedTasks.delete(key);
    if (addingSubFor === key) addingSubFor = null; // collapsing also closes its "smaller task" box
  } else {
    expandedTasks.add(key);
  }
  renderLegs(p);
}

function openSubInput(p, sid, tid) {
  addingSubFor = `${p.id}/${sid}/${tid}`;
  expandedTasks.add(addingSubFor); // stay open once the first smaller task is added
  renderLegs(p);
  focusTaskInput(tid);
}

// ✎ on a task or smaller task: swap its line for an edit box holding the name
function openTaskEdit(p, sid, tid, uid) {
  editingTask = `${p.id}/${sid}/${tid}${uid ? `/${uid}` : ''}`;
  renderLegs(p);
  const el = $('#legs .stask-edit-input');
  if (!el) return;
  el.focus();
  el.select();
}

// Clicking elsewhere blurs the ✎ box on press; wait until that click has landed before
// re-rendering, so it isn't swallowed (e.g. ✎ on another task).
let pointerHeld = false;
window.addEventListener('pointerdown', () => { pointerHeld = true; }, true);
window.addEventListener('pointerup', () => { pointerHeld = false; }, true);
window.addEventListener('pointercancel', () => { pointerHeld = false; }, true);
const afterPointer = (fn) => (pointerHeld ? window.addEventListener('pointerup', () => setTimeout(fn), { once: true }) : fn());

// Close the ✎ box; save the new name unless cancelled or unchanged. Optimistic, rolled back on error.
function finishTaskEdit(input, save) {
  const key = input.dataset.key;
  if (editingTask !== key) return; // already closed (Enter, then the blur that follows)
  editingTask = null;
  const p = active();
  const sid = input.closest('.stasks')?.dataset.stage;
  const { tid, uid } = input.dataset;
  const task = p?.stages?.find((s) => s.id === sid)?.tasks?.find((t) => t.id === tid);
  const item = uid ? task?.subtasks?.find((u) => u.id === uid) : task;
  const name = input.value.replace(/\s+/g, ' ').trim();
  if (!save || !item || !name || name === item.name) { if (isJourney(p)) renderLegs(p); return; }
  const old = item.name;
  item.name = name;
  renderLegs(p);
  queue = queue.then(async () => {
    try {
      applyUpdate(await (uid ? api.renameSubtask(p.id, sid, tid, uid, name) : api.renameStageTask(p.id, sid, tid, name)));
    } catch (e) {
      item.name = old;
      if (active() === p) renderLegs(p);
      toast(e.message);
    }
  });
}

function addSubtask(input) {
  const p = active();
  const st = selectedStage(p);
  const task = st?.tasks?.find((t) => t.id === input.dataset.for);
  const name = input.value.trim();
  if (!task || !name) return;
  if (!task.subtasks?.length && task.done &&
      !confirm(`“${task.name}” is ticked. Once it has smaller tasks, it ticks itself when they're all done, so it will be unticked for now. Add it?`)) return;
  input.value = '';
  stageTaskWrite(() => api.addSubtask(p.id, st.id, task.id, name), st.id);
}

function toggleSubtask(sid, tid, uid) {
  const p = active();
  const sub = p?.stages?.find((s) => s.id === sid)?.tasks?.find((t) => t.id === tid)?.subtasks?.find((u) => u.id === uid);
  if (!sub) return;
  stageTaskWrite(() => api.toggleSubtask(p.id, sid, tid, uid, !sub.done), sid);
}

// Move a stage one place up (-1) or down (1); the order is saved, progress doesn't change
function reorderStage(sid, by) {
  const p = active();
  if (!isJourney(p)) return;
  queue = queue.then(async () => {
    try { applyUpdate(await api.moveStage(p.id, sid, { by })); } catch (e) { toast(e.message); }
  });
}

// Move a task (or a smaller task, when uid is given) one place up (-1) or down (1); the order is saved
function moveTask(sid, tid, uid, by) {
  const p = active();
  if (!p) return;
  stageTaskWrite(() => (uid ? api.moveSubtask(p.id, sid, tid, uid, { by }) : api.moveStageTask(p.id, sid, tid, { by })), sid);
}

// ---- Hold to move: press and hold a row (a stage, task or smaller task; a journey or routine in its
// topbar menu; an open todo), then drag it up or down its list.
// A quick click still does what it always did (pick / expand / tick); only a still hold starts a drag.
const HOLD_MS = 150;
let hold = null;     // a press waiting to become a drag: { timer, x, y, move }
let reorder = null;  // the drag in progress: { el, siblings, drop, grab, dy, from, x }
let swallowClick = false; // the release that ends a hold isn't a click
window.addEventListener('click', (e) => {
  if (!swallowClick) return;
  swallowClick = false;
  e.stopPropagation();
  e.preventDefault();
}, true);

// el = the element that moves; siblings() = it and the others it moves between, in order;
// drop(to) = save the new place; onStart() = optional setup once the drag begins;
// horizontal = the row runs left to right (the topbar tabs) instead of top to bottom
function armHold(e, el, siblings, drop, onStart, horizontal = false) {
  if (e.button !== 0 || reorder) return;
  cancelHold();
  const h = { x: e.clientX, y: e.clientY, startX: e.clientX, startY: e.clientY };
  h.move = (ev) => {
    h.x = ev.clientX;
    h.y = ev.clientY;
    if (Math.hypot(ev.clientX - h.startX, ev.clientY - h.startY) > 6) cancelHold(); // moved first: not a hold
  };
  h.timer = setTimeout(() => {
    const pos = horizontal ? h.x : h.y;
    cancelHold();
    beginReorder(el, siblings, drop, onStart, pos, horizontal);
  }, HOLD_MS);
  window.addEventListener('pointermove', h.move);
  window.addEventListener('pointerup', cancelHold);
  window.addEventListener('pointercancel', cancelHold);
  hold = h;
}

function cancelHold() {
  if (!hold) return;
  clearTimeout(hold.timer);
  window.removeEventListener('pointermove', hold.move);
  window.removeEventListener('pointerup', cancelHold);
  window.removeEventListener('pointercancel', cancelHold);
  hold = null;
}

function beginReorder(el, siblings, drop, onStart, pos, x = false) {
  if (!el.isConnected) return;
  const rect = el.getBoundingClientRect();
  const grab = pos - (x ? rect.left : rect.top); // keep the same spot of the row under the pointer
  reorder = { el, siblings, drop, grab, dy: 0, from: siblings().indexOf(el), x };
  swallowClick = true;
  onStart?.();
  el.classList.add('dragging');
  document.body.classList.add('reordering');
  getSelection()?.removeAllRanges();
  window.addEventListener('pointermove', dragReorder);
  window.addEventListener('pointerup', endReorder);
  window.addEventListener('pointercancel', endReorder);
  window.addEventListener('keydown', escReorder, true);
  dragReorder(x ? { clientX: pos } : { clientY: pos });
}

// Follow the pointer; whenever the row's middle passes a neighbour's middle, swap places with it.
// Positions use offsetTop / offsetLeft (layout, ignoring transforms) so the neighbours' slide animation
// can't flicker it. r.x switches everything to the horizontal axis (dy is then the sideways offset).
function dragReorder(ev) {
  const r = reorder;
  getSelection()?.removeAllRanges();
  const { el } = r;
  const off = (s) => (r.x ? s.offsetLeft : s.offsetTop);
  const size = (s) => (r.x ? s.offsetWidth : s.offsetHeight);
  const rect = el.getBoundingClientRect();
  const shift = off(el) - ((r.x ? rect.left : rect.top) - r.dy); // viewport → offset coordinates
  const top = (r.x ? ev.clientX : ev.clientY) - r.grab + shift;
  const mid = top + size(el) / 2;
  const list = r.siblings();
  const others = list.filter((s) => s !== el);
  const at = others.findIndex((s) => off(s) + size(s) / 2 > mid);
  const to = at < 0 ? others.length : at;
  const translate = r.x ? 'translateX' : 'translateY';
  if (to !== list.indexOf(el)) {
    const before = new Map(others.map((s) => [s, off(s)]));
    if (at < 0) others[others.length - 1].after(el); else others[at].before(el);
    // slide the neighbours into their new places instead of jumping
    others.forEach((s) => {
      const d = before.get(s) - off(s);
      if (d) s.animate([{ transform: `${translate}(${d}px)` }, { transform: 'none' }], { duration: 160, easing: 'ease-out' });
    });
  }
  r.dy = top - off(el);
  el.style.transform = `${translate}(${r.dy}px)`;
}

function escReorder(ev) {
  if (ev.key !== 'Escape') return;
  ev.preventDefault();
  ev.stopPropagation();
  endReorder(null, true);
}

function endReorder(_ev, cancel = false) {
  const { el, siblings, drop, from } = reorder;
  const to = cancel ? from : siblings().indexOf(el);
  window.removeEventListener('pointermove', dragReorder);
  window.removeEventListener('pointerup', endReorder);
  window.removeEventListener('pointercancel', endReorder);
  window.removeEventListener('keydown', escReorder, true);
  el.classList.remove('dragging');
  el.style.transform = '';
  document.body.classList.remove('reordering');
  $('#legs').classList.remove('moving-stages');
  reorder = null;
  const done = () => setTimeout(() => { swallowClick = false; }); // in case the release doesn't produce a click
  if (cancel) window.addEventListener('pointerup', done, { once: true }); // Esc: the button is still held down
  else done();
  drop(to);
}

// Drop a row of state[key] (journeys, routines, todos) at place `to`, counting only the items `isIn` picks;
// the others keep their spots. Optimistic like dropStage: save({ to }) runs on the queue, and an error
// puts the row back. render() always runs, since drawing waits while a row is held.
function dropItem(key, isIn, id, to, save, render) {
  const place = (at) => {
    const part = state[key].filter(isIn);
    const from = part.findIndex((x) => x.id === id);
    if (from >= 0 && from !== at) {
      part.splice(at, 0, ...part.splice(from, 1));
      let next = 0;
      state[key] = state[key].map((x) => (isIn(x) ? part[next++] : x));
    }
    render();
    return from;
  };
  const from = place(to);
  if (from < 0 || from === to) return;
  queue = queue.then(async () => {
    try { await save({ to }); render(); } catch (e) { place(from); toast(e.message); }
  });
}

const dropJourney = (id, to) => dropItem('projects', (p) => isJourney(p) && !p.archived, id, to,
  (move) => api.moveProject(id, move), () => { renderJourneysMenu(); renderToday(); });

const dropRoutine = (id, to) => dropItem('templates', () => true, id, to,
  async (move) => { state.templates = await api.moveTemplate(id, move); }, () => { renderRoutinesMenu(); renderToday(); });

const dropTodo = (id, to) => dropItem('todos', (t) => !t.done, id, to,
  async (move) => { state.todos = await api.moveTodo(id, move); }, () => { renderTodos(); renderToday(); });

// Drop a dragged stage at place `to`. Optimistic: the list shows the new order first, rolled back on error.
function dropStage(sid, to) {
  const p = active();
  if (!isJourney(p)) return;
  const from = p.stages.findIndex((s) => s.id === sid);
  if (from < 0 || from === to) { renderLegs(p); return; }
  const [stage] = p.stages.splice(from, 1);
  p.stages.splice(to, 0, stage);
  renderLegs(p);
  queue = queue.then(async () => {
    try { applyUpdate(await api.moveStage(p.id, sid, { to })); } catch (e) {
      const i = p.stages.indexOf(stage);
      if (i >= 0) { p.stages.splice(i, 1); p.stages.splice(from, 0, stage); }
      if (active() === p) renderLegs(p);
      toast(e.message);
    }
  });
}

// Drop a dragged task (or smaller task, when uid is given) at place `to`; optimistic like dropStage
function dropTask(sid, tid, uid, to) {
  const p = active();
  if (!isJourney(p)) return;
  const task = p.stages.find((s) => s.id === sid)?.tasks?.find((t) => t.id === tid);
  const list = uid ? task?.subtasks : p.stages.find((s) => s.id === sid)?.tasks;
  const from = list ? list.findIndex((x) => x.id === (uid || tid)) : -1;
  if (from < 0 || from === to) { renderLegs(p); return; }
  const [item] = list.splice(from, 1);
  list.splice(to, 0, item);
  renderLegs(p);
  queue = queue.then(async () => {
    try {
      applyUpdate(await (uid ? api.moveSubtask(p.id, sid, tid, uid, { to }) : api.moveStageTask(p.id, sid, tid, { to })));
    } catch (e) {
      const i = list.indexOf(item);
      if (i >= 0) { list.splice(i, 1); list.splice(from, 0, item); }
      if (active() === p) renderLegs(p);
      toast(e.message);
    }
  });
}

function removeSubtask(sid, tid, uid) {
  const p = active();
  if (p) stageTaskWrite(() => api.removeSubtask(p.id, sid, tid, uid), sid);
}

// Run a stage-task request on the write queue and animate the result (id: the journey, open one by default)
function stageTaskWrite(call, sid, id = state.activeId) {
  queue = queue.then(async () => {
    const before = state.projects.find((x) => x.id === id)?.stages?.find((s) => s.id === sid)?.progress ?? 0;
    try {
      const updated = await call();
      applyUpdate(updated);
      const st = updated.stages?.find((s) => s.id === sid);
      if (st && st.progress >= 100 && before < 100 && updated.progress < 100) toast(`🏁 “${st.name}” is done`);
    } catch (e) { toast(e.message); }
  });
}

function addStageTask(input) {
  const p = active();
  const st = selectedStage(p);
  const name = input.value.trim();
  if (!st || !name) return;
  if (!stageHasTasks(st) && st.progress > 0 &&
      !confirm(`“${st.name}” is at ${fmtPct(st.progress)}%. Once it has tasks, its bar fills from them instead, so it starts again at 0 of 1 done. Add the task?`)) return;
  input.value = '';
  stageTaskWrite(() => api.addStageTask(p.id, st.id, name), st.id);
}

function toggleStageTask(sid, tid, id = state.activeId) {
  const p = state.projects.find((x) => x.id === id);
  const task = p?.stages?.find((s) => s.id === sid)?.tasks?.find((t) => t.id === tid);
  if (!task || p.archived) return;
  stageTaskWrite(() => api.toggleStageTask(p.id, sid, tid, !task.done), sid, p.id);
}

function removeStageTask(sid, tid) {
  const p = active();
  if (!p) return;
  stageTaskWrite(() => api.removeStageTask(p.id, sid, tid), sid);
}

// Fill one stage. Optimistic: the bars and potion move first, then the server confirms.
function commitStage(value, stageId) {
  const p = active();
  if (!isJourney(p) || p.archived) return;
  const st = stageId ? p.stages.find((s) => s.id === stageId) : selectedStage(p);
  if (!st) return;
  if (stageHasTasks(st)) { toast(`“${st.name}” fills up from its tasks. Tick them off instead.`); return; }
  const to = round1(clamp(value, 0, 100));
  if (to === st.progress) { renderLegs(p); return; }

  const prev = p.progress;
  const wasDone = st.progress >= 100;
  st.progress = to;
  p.progress = journeyProgress(p);
  flask.setTarget(p.progress);
  celebrate(prev, p.progress, p.name);
  if (to >= 100 && !wasDone && p.progress < 100) toast(`🏁 “${st.name}” is done`);
  renderProjectChrome();
  renderTabs();

  const id = p.id, sid = st.id;
  pendingStageWrites++;
  queue = queue.then(async () => {
    try {
      const updated = await api.stageProgress(id, sid, to, '');
      // only take the server's copy once every queued write is in, so quick clicks don't flicker back
      if (--pendingStageWrites === 0) {
        replaceProject(updated);
        if (state.activeId === id) { renderProjectChrome(); renderTrail(); }
        renderTabs();
      }
    } catch (e) {
      pendingStageWrites--;
      toast(`Couldn't save: ${e.message}`);
      try {
        const fresh = (await api.list()).find((x) => x.id === id);
        if (fresh) {
          replaceProject(fresh);
          if (state.activeId === id) { flask.setTarget(fresh.progress); renderProjectChrome(); renderTrail(); }
          renderTabs();
        }
      } catch { /* the toast already says it failed */ }
    }
  });
}

// ← → go to the journey's selected stage
function nudge(step) {
  const st = selectedStage(active());
  if (st) commitStage(st.progress + step);
}

// ---------- editor sheet: plants or tends a routine (templates.json) or a journey's stages ----------
const PEN_SVG = '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M4 20h4l10-10-4-4L4 16v4zM14 6l4 4" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/></svg>';
const EDITORS = {
  routine: {
    row: 'task', rowsLabel: 'Tasks', rowsHint: 'each one fills an equal share of the potion',
    namePh: 'e.g. Morning', rowPh: 'e.g. Brush teeth', pct: false, exact: false,
    newEyebrow: 'New routine', newTitle: 'Plant a daily routine', newSave: 'Plant routine',
    newNote: 'Each day you start it, you get a fresh copy to tick off.',
    editEyebrow: 'Tend a routine', editSave: 'Save routine',
    editNote: "Task changes apply from the next day you start it. A new Grove worth or bonus time counts for today too.",
    worthWhat: 'Each day you finish it',
  },
  journey: {
    row: 'stage', rowsLabel: 'Stages', rowsHint: "each one's share of the whole journey",
    namePh: 'e.g. Thesis', rowPh: 'e.g. Chapter 1 · Introduction', pct: true, pctPh: '25', pctLabel: 'Share of the journey', exact: true,
    newEyebrow: 'New journey', newTitle: 'Plant a journey', newSave: 'Plant journey',
    newNote: "Each stage gets its own bar to fill. Together they fill the journey's potion.",
    editEyebrow: 'Reshape a journey', editSave: 'Save stages',
    editNote: 'Stages you keep keep their progress and tasks. A removed stage takes them with it.',
    worthWhat: 'Finishing it',
  },
};
const sheet = { mode: 'routine', editingId: null, saving: false }; // editingId is null while planting
const sheetCfg = () => EDITORS[sheet.mode];
const cap = (s) => s[0].toUpperCase() + s.slice(1);

function rowHtml(r = { name: '', percent: '' }) {
  const c = sheetCfg();
  return `<li class="te-row${c.pct ? '' : ' no-pct'}"${r.id ? ` data-id="${esc(r.id)}"` : ''}>
    <i class="te-dot"></i>
    <input class="te-name" type="text" maxlength="60" placeholder="${esc(c.rowPh)}" value="${esc(r.name)}" aria-label="${cap(c.row)} name" />
    ${c.pct ? `<span class="te-pct"><input type="number" min="0.5" max="100" step="0.5" placeholder="${c.pctPh}" value="${esc(r.percent ?? '')}" aria-label="${c.pctLabel}" /><i>%</i></span>` : ''}
    <button type="button" class="icon-btn te-remove" title="Remove ${c.row}" aria-label="Remove ${c.row}">
      <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>
    </button>
  </li>`;
}

function readRows() {
  return [...$('#sheetRows').children].map((row, i) => {
    const name = row.querySelector('.te-name').value.trim().replace(/\s+/g, ' ');
    const raw = row.querySelector('.te-pct input')?.value.trim() ?? ''; // routines have no percent box
    return { row, i, id: row.dataset.id, name, raw, percent: raw === '' ? NaN : Number(raw) };
  });
}

const rowsTotal = (rows) =>
  round1(rows.reduce((s, r) => s + (Number.isFinite(r.percent) && r.percent > 0 ? r.percent : 0), 0));

// Live total under the rows (journeys only: anything but exactly 100% blocks saving).
// Routine tasks are equal shares, so there's no total to show.
function updateSheetTotal() {
  const c = sheetCfg();
  const rows = readRows();
  rows.forEach((r) => r.row.style.setProperty('--c', colorAt((r.i + 0.5) / rows.length)));
  $('#sheetTotal').hidden = !c.pct;
  if (!c.pct) {
    $('#sheetSave').disabled = false;
    updateWorthHint();
    return;
  }
  const total = rowsTotal(rows);
  const over = total > 100;
  const short = c.exact && total > 0 && total < 100;
  const box = $('#sheetTotal');
  box.classList.toggle('over', over);
  box.classList.toggle('short', short);
  box.querySelector('.te-meter > i').style.cssText = legFillStyle(Math.min(total, 100));
  const left = fmtPct(round1(100 - total));
  const extra = fmtPct(round1(total - 100));
  $('#sheetSum').textContent = c.exact
    ? (over ? `Your stages add up to ${fmtPct(total)}%. That's ${extra}% too much: a journey's stages must add up to exactly 100%.`
      : total === 0 ? 'Give each stage a share of the journey. Together they must make exactly 100%.'
      : total === 100 ? 'Adds up to exactly 100%.'
      : `Adds up to ${fmtPct(total)}%. Share out ${left}% more: a journey's stages must add up to exactly 100%.`)
    : '';
  $('#sheetSave').disabled = over || (c.exact && total !== 100);
  updateWorthHint();
}

function setSheetError(msg) { $('#sheetError').textContent = msg; }

// The Grove worth box: empty means 100. Returns the number, or NaN when it's out of range.
function readWorth() {
  const raw = $('#sheetWorth').value.trim();
  const n = raw === '' ? 100 : Number(raw);
  return Number.isFinite(n) && n >= 0 && n <= 1000 ? round1(n) : NaN;
}

function updateWorthHint() {
  const w = readWorth();
  const what = sheetCfg().worthWhat;
  $('#sheetWorthHint').textContent = Number.isNaN(w) ? '· a number from 0 to 1000%'
    : w === 0 ? "· it won't grow the Grove"
    : `· ${what.toLowerCase()} fills ${fmtPct(w)}% of the Grove bar${w >= 100 ? ` (${fmtPct(round1(w / 100))} ${w === 100 ? 'token' : 'tokens'})` : ''}`;
}

// mode: 'routine' | 'journey'. item: the template / journey being tended, or null to plant a new one.
function openSheet(mode, { item = null, name = '' } = {}) {
  closeMenus();
  sheet.mode = mode;
  sheet.editingId = item ? item.id : null;
  const c = sheetCfg();
  $('#sheetEyebrow').textContent = item ? c.editEyebrow : c.newEyebrow;
  $('#sheetTitle').textContent = item ? item.name : c.newTitle;
  $('#sheetName').value = item ? item.name : name;
  $('#sheetName').placeholder = c.namePh;
  $('#sheetRowsLabel').innerHTML = `${c.rowsLabel} <small>· ${esc(c.rowsHint)}</small>`;
  $('#sheetAddRow').textContent = `+ Add ${c.row}`;
  $('#sheetSplit').hidden = !c.exact;
  const rows = !item ? [undefined, undefined, undefined]
    : mode === 'journey' ? item.stages.map((s) => ({ id: s.id, name: s.name, percent: s.share }))
    : item.tasks;
  $('#sheetRows').innerHTML = rows.map((r) => rowHtml(r)).join('');
  $('#sheetSave').textContent = item ? c.editSave : c.newSave;
  $('#sheetDelete').hidden = !(item && mode === 'routine');
  $('#sheetWorth').value = item ? worthOf(item) : 100;
  $('#sheetBonusField').hidden = mode !== 'routine';
  $('#sheetBonus').value = (mode === 'routine' && item?.bonusBy) || '';
  $('#sheetNote').textContent = item ? c.editNote : c.newNote;
  setSheetError('');
  updateSheetTotal();
  $('#sheet').showModal();
  ($('#sheetName').value ? $('#sheetRows .te-name') : $('#sheetName')).focus();
}

function addRow(focus = true) {
  $('#sheetRows').insertAdjacentHTML('beforeend', rowHtml());
  updateSheetTotal();
  const row = $('#sheetRows').lastElementChild;
  row.scrollIntoView({ block: 'nearest' });
  if (focus) row.querySelector('.te-name').focus();
}

// Share 100% evenly across the named rows (or all rows if none are named yet); the last row takes the rounding
function splitEvenly() {
  const rows = readRows();
  const named = rows.filter((r) => r.name);
  const targets = named.length ? named : rows;
  const n = targets.length;
  if (!n) return;
  const base = Math.floor(1000 / n) / 10;
  targets.forEach((r, i) => { r.row.querySelector('.te-pct input').value = i === n - 1 ? round1(100 - base * (n - 1)) : base; });
  setSheetError('');
  updateSheetTotal();
}

async function saveSheet() {
  if (sheet.saving) return;
  const c = sheetCfg();
  const name = $('#sheetName').value.trim();
  const rows = readRows();
  rows.forEach((r) => r.row.classList.remove('invalid'));
  const filled = rows.filter((r) => r.name || r.raw); // blank rows are ignored
  const bad = (r, msg) => { r.row.classList.add('invalid'); setSheetError(msg); r.row.querySelector(r.name && c.pct ? '.te-pct input' : '.te-name').focus(); };

  if (!name) { setSheetError(`Give your ${sheet.mode} a name.`); $('#sheetName').focus(); return; }
  if (!filled.length) { setSheetError(`Add at least one ${c.row}.`); $('#sheetRows .te-name')?.focus(); return; }
  for (const r of filled) {
    if (!r.name) return bad(r, `${cap(c.row)} ${r.i + 1} needs a name.`);
    if (c.pct && !(r.percent > 0 && r.percent <= 100)) return bad(r, `“${r.name}” needs a share above 0 and up to 100.`);
  }
  const total = rowsTotal(filled);
  if (c.exact && total !== 100) { setSheetError(`Your stages add up to ${fmtPct(total)}%. Make them exactly 100% before saving.`); return; }
  const worth = readWorth();
  if (Number.isNaN(worth)) {
    setSheetError('Grove worth should be a number from 0 to 1000%.');
    $('#sheetWorth').focus();
    return;
  }

  // reshaping a journey: dropping a stage drops its progress, so check first
  if (sheet.mode === 'journey' && sheet.editingId) {
    const p = state.projects.find((x) => x.id === sheet.editingId);
    const kept = new Set(filled.map((r) => r.id).filter(Boolean));
    const lost = (p?.stages || []).filter((s) => !kept.has(s.id) && s.progress > 0);
    if (lost.length && !confirm(`Remove ${lost.map((s) => `“${s.name}” (${fmtPct(s.progress)}% done)`).join(', ')}? That progress goes with it.`)) return;
  }
  setSheetError('');

  sheet.saving = true;
  $('#sheetSave').disabled = true;
  try {
    if (sheet.mode === 'routine') {
      const body = { name, worth, bonusBy: $('#sheetBonus').value || null, tasks: filled.map((r) => ({ name: r.name })) };
      if (sheet.editingId) {
        const t = await api.updateTemplate(sheet.editingId, { ...body, date: todayKey() }); // today's day takes the new worth
        await refreshTemplates();
        const today = (await api.list()).find((p) => p.templateId === t.id && p.date === todayKey());
        if (today) {
          replaceProject(today);
          renderTabs();
          if (state.activeId === today.id) { renderProjectChrome(); renderTrail(); }
        }
        $('#sheet').close();
        toast(`🌿 Saved the “${t.name}” routine`);
      } else {
        const t = await api.createTemplate(body);
        await refreshTemplates();
        $('#sheet').close();
        $('#emptyName').value = '';
        setPlantKind('journey');
        await startRoutine(t.id, { planted: true });
      }
    } else if (sheet.editingId) {
      await queue; // let any stage fills land first
      const updated = await api.reshape(sheet.editingId, { name, worth, stages: filled.map((r) => ({ id: r.id, name: r.name, share: r.percent })) });
      $('#sheet').close();
      applyUpdate(updated);
      if (state.activeId === updated.id) { $('#pname').textContent = updated.name; document.title = `${updated.name} · Grove`; }
      toast('🧭 Stages saved');
    } else {
      const p = await api.create({ name, kind: 'journey', worth, stages: filled.map((r) => ({ name: r.name, share: r.percent })) });
      $('#sheet').close();
      $('#emptyName').value = '';
      setPlantKind('journey');
      state.projects.push(p);
      setActive(p.id);
      toast(`🧭 Planted “${p.name}”`);
    }
  } catch (e) {
    setSheetError(e.message);
  } finally {
    sheet.saving = false;
    updateSheetTotal();
  }
}

async function deleteRoutine() {
  const t = state.templates.find((x) => x.id === sheet.editingId);
  if (sheet.mode !== 'routine' || !t) return;
  if (!confirm(`Delete the “${t.name}” routine? Days you've already started stay in your trackers and archive.`)) return;
  try {
    await api.deleteTemplate(t.id);
    await refreshTemplates();
    $('#sheet').close();
    toast(`Removed the “${t.name}” routine`);
  } catch (e) { setSheetError(e.message); }
}

// Keyboard flow: Enter moves name → percent → next row (adding one at the end); ⌘/Ctrl+Enter saves
function onSheetKeydown(e) {
  if (e.key !== 'Enter' || e.target.tagName !== 'INPUT') return;
  e.preventDefault();
  if (e.metaKey || e.ctrlKey) { saveSheet(); return; }
  const t = e.target;
  if (t.id === 'sheetName') { $('#sheetRows .te-name')?.focus(); return; }
  if (t.id === 'sheetWorth') { saveSheet(); return; }
  const row = t.closest('.te-row');
  if (!row) return;
  const pct = row.querySelector('.te-pct input');
  if (t.classList.contains('te-name') && pct) { pct.focus(); return; }
  const next = row.nextElementSibling;
  if (next) next.querySelector('.te-name').focus(); else addRow();
}

// ---------- plant view: pick a journey or routine, then name it ----------
// Shown when nothing is planted, or from ＋ Plant (then "Back" returns to the tracker you were on).
const PLANT_KINDS = {
  journey: { ph: 'thesis', label: 'New journey name', btn: 'Plant journey…' },
  routine: { ph: 'morning', label: 'New routine name', btn: 'Plant routine…' },
};
let plantKind = 'journey';
let plantReturnId = null;

function setPlantKind(kind) {
  plantKind = kind;
  const k = PLANT_KINDS[kind];
  document.querySelectorAll('.kind-cards [data-kind]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.kind === kind)));
  $('#emptyName').placeholder = k.ph;
  $('#emptyName').setAttribute('aria-label', k.label);
  $('#emptyForm [type="submit"]').textContent = k.btn;
}

function openPlantView() {
  closeMenus();
  if (todayOpen) { plantReturnId = TODAY; setActive(null); return; }
  if (groveOpen) { plantReturnId = groveReturnId; setActive(null); return; }
  if (todoOpen) { plantReturnId = todoReturnId; setActive(null); return; }
  if (clearingOpen) { plantReturnId = clearingReturnId; setActive(null); return; }
  if (!active()) { $('#emptyName').focus(); return; }
  plantReturnId = state.activeId;
  setActive(null);
}

function renderPlantView() {
  $('#plantEyebrow').textContent = state.projects.length ? 'Plant something new' : 'Welcome, wanderer';
  const back = plantReturnId === TODAY ? { name: 'Today' } : state.projects.find((p) => p.id === plantReturnId && !p.archived);
  $('#plantBack').hidden = !back;
  if (back) $('#plantBack').textContent = `← Back to ${back.name}`;
}

function leavePlantView() {
  if (plantReturnId === TODAY) { openToday(); return; }
  const back = state.projects.find((p) => p.id === plantReturnId);
  if (back) setActive(back.id);
}

function plant(input) {
  // routines and journeys need rows, so they open the editor; the input clears once they're planted
  openSheet(plantKind, { name: input.value.trim() });
}

// ---------- todos: one list that's always here (db.todos), for things outside any tracker ----------
// Not a tracker: no potion, can't be archived or deleted. Ticking a todo moves it to the Archive at the
// bottom and adds its worth to the Grove; unticking it there puts it back and takes the worth away.
const TODO_WORTH_DEFAULT = 5;
const TODO_WORTHS = [5, 10, 15, 20];
const todosLeft = () => state.todos.filter((t) => !t.done);
const todosDone = () => state.todos.filter((t) => t.done).sort((a, b) => (b.doneAt || '').localeCompare(a.doneAt || ''));
let todoOpen = false;
let todoReturnId = null;    // the tracker to go back to when the Todos view closes
let todoDraftWorth = TODO_WORTH_DEFAULT;
let todoFresh = null;       // id of the todo that just moved, so it can pop in its new place
let todoEditing = null;     // id of the todo whose ✎ edit box is open
let todoEditWorth = null;   // the worth picked in that box (saved with the name)

function openTodoView() {
  closeMenus();
  if (!todoOpen) todoReturnId = state.activeId || (todayOpen ? TODAY : null) || (groveOpen ? groveReturnId : null) || (clearingOpen ? clearingReturnId : null) || plantReturnId;
  closeToday();
  closeClearing();
  groveOpen = false;
  $('#project').classList.remove('grove-mode');
  $('#grovePanel').hidden = true;
  todoOpen = true;
  state.activeId = null;
  plantReturnId = null;
  history.replaceState(null, '', '#todos');
  $('#empty').hidden = true;
  $('#project').hidden = true;
  $('#trail').hidden = true;
  $('#todoView').hidden = false;
  $('#plantBtn').setAttribute('aria-pressed', 'false');
  document.title = 'Todos · Grove';
  todoDraftWorth = TODO_WORTH_DEFAULT;
  renderTabs();
  renderTodos();
  $('#todoName').focus();
}

// hide the view without going anywhere (setActive / openGrove do the going)
function closeTodoView() {
  todoOpen = false;
  $('#todoView').hidden = true;
}

function leaveTodos() {
  if (todoReturnId === TODAY) { openToday(); return; }
  const back = state.projects.find((p) => p.id === todoReturnId && !p.archived) || liveProjects()[0];
  setActive(back ? back.id : null);
}

function renderTodos() {
  if (!todoOpen || reorder) return; // mid-drag: the drop re-renders
  const left = todosLeft(), done = todosDone();
  const pending = left.reduce((s, t) => s + todoWorth(t), 0);
  $('#todoSum').textContent = left.length
    ? `${plural(left.length, 'thing')} to do · worth ${fmtPct(pending)}% of the Grove`
    : done.length ? 'All clear. Nothing left to do.' : 'Nothing here yet. Add the first thing to do.';
  $('#todoWorth').innerHTML = TODO_WORTHS.map((w) =>
    `<button type="button" role="radio" aria-checked="${w === todoDraftWorth}" data-worth="${w}" title="Worth ${w}% of the Grove bar">${w}%</button>`).join('');
  // keep what's typed in an open rename box across a re-render
  const typing = $('#todoView .todo-edit-input');
  const draft = typing && todoEditing ? { value: typing.value, start: typing.selectionStart, end: typing.selectionEnd } : null;
  const item = (t) => `<li class="todo${t.id === todoFresh ? ' fresh' : ''}${t.id === todoEditing ? ' editing' : ''}" data-todo="${esc(t.id)}">
      ${t.id === todoEditing
        ? `<form class="todo-edit"><span class="todo-box" aria-hidden="true">${t.done ? CHECK_SVG : ''}</span><input class="todo-edit-input" type="text" maxlength="200" value="${esc(t.name)}" aria-label="Rename todo" /></form>`
        : `<button type="button" class="todo-tick" aria-pressed="${t.done}" title="${t.done ? 'Put it back on the list' : 'Done'}">
        <span class="todo-box">${CHECK_SVG}</span>
        <span class="todo-name">${esc(t.name)}</span>
      </button>`}
      ${t.id === todoEditing
        ? `<span class="todo-worth todo-edit-worth" role="radiogroup" aria-label="Grove worth">${TODO_WORTHS.map((w) =>
            `<button type="button" role="radio" aria-checked="${w === todoEditWorth}" data-edit-worth="${w}" title="Worth ${w}% of the Grove bar">${w}%</button>`).join('')}</span>`
        : `<button type="button" class="todo-worth-tag" data-edit-todo title="Worth ${fmtPct(todoWorth(t))}% of the Grove bar · click to change">🌳 ${fmtPct(todoWorth(t))}%</button>`}
      <span class="todo-actions">
        <button type="button" class="icon-btn todo-act" data-edit-todo title="Edit" aria-label="Edit “${esc(t.name)}”">${PEN_SVG}</button>
        ${t.done
          ? `<time datetime="${t.doneAt}" title="${fullDate(t.doneAt)}">${relTime(t.doneAt)}</time>`
          : `<button type="button" class="icon-btn todo-act danger" data-remove-todo title="Remove" aria-label="Remove “${esc(t.name)}”">${X_SVG}</button>`}
      </span>
    </li>`;
  $('#todoList').innerHTML = left.map(item).join('');
  $('#todoDone').innerHTML = done.map(item).join('') || '<li class="todo-empty">Ticked todos land here.</li>';
  $('#todoDoneCount').textContent = done.length ? `· ${done.length}` : '';
  todoFresh = null;
  const input = $('#todoView .todo-edit-input');
  if (input) {
    input.focus();
    if (draft) { input.value = draft.value; input.setSelectionRange(draft.start, draft.end); }
    else input.select();
  }
}

function startTodoEdit(id) {
  if (todoEditing === id) return;
  if (todoEditing) finishTodoEdit(true);
  todoEditing = id;
  todoEditWorth = todoWorth(state.todos.find((x) => x.id === id) || {});
  renderTodos();
}

// Enter or clicking away saves, Esc cancels. Runs once: whoever gets here first closes the box.
function finishTodoEdit(save) {
  const id = todoEditing;
  if (!id) return;
  const input = $('#todoView .todo-edit-input');
  const name = input ? input.value.trim().replace(/\s+/g, ' ') : '';
  const worth = todoEditWorth;
  todoEditing = null;
  todoEditWorth = null;
  const t = state.todos.find((x) => x.id === id);
  if (save && t && !name) toast('A todo needs a name. Use × to remove it instead.');
  if (!save || !t || !name || (name === t.name && worth === todoWorth(t))) {
    renderTodos();
    return;
  }
  const before = todoWorth(t);
  t.name = name; // optimistic: the server's list replaces it, or rolls it back on error
  t.worth = worth;
  renderTodos();
  todoWrite(() => api.editTodo(id, { name, worth }), () => {
    if (worth !== before) {
      toast(`🌳 “${name}” is now worth ${fmtPct(worth)}% of the Grove`);
    }
  });
}

function todoWrite(call, after) {
  queue = queue.then(async () => {
    try {
      state.todos = await call();
      after?.();
    } catch (e) {
      toast(e.message);
      try { state.todos = await api.todos(); } catch { /* keep what we have */ }
    }
    renderTabs(); // the count on the sign, and the Grove bar
    renderTodos();
  });
}

function addTodo() {
  const input = $('#todoName');
  const name = input.value.trim();
  if (!name) { input.focus(); return; }
  const worth = todoDraftWorth;
  input.value = '';
  todoDraftWorth = TODO_WORTH_DEFAULT;
  todoWrite(() => api.addTodo(name, worth), () => { todoFresh = state.todos[state.todos.length - 1]?.id; });
}

function tickTodo(id) {
  const t = state.todos.find((x) => x.id === id);
  if (!t) return;
  const done = !t.done;
  // let the box fill before the row moves
  $(`#todoView [data-todo="${CSS.escape(id)}"]`)?.classList.add(done ? 'ticking' : 'unticking');
  const pause = new Promise((r) => setTimeout(r, 320));
  todoWrite(() => Promise.all([api.tickTodo(id, done), pause]).then(([list]) => list), () => {
    todoFresh = id;
    const w = fmtPct(todoWorth(t));
    toast(done ? `☑ Done: “${t.name}” · +${w}% to your Grove` : `↺ “${t.name}” is back on the list · −${w}% from your Grove`);
  });
}

function removeTodo(id) {
  const t = state.todos.find((x) => x.id === id);
  if (!t) return;
  todoWrite(() => api.removeTodo(id), () => toast(`Removed “${t.name}”`));
}

// ---------- the Clearing: the parts of your life around you (db.areas) ----------
// Each area has a loose rhythm ("about every N days") and a log of tends. Nothing is scheduled:
// thirst goes up one level per rhythm and each tend takes two levels off (never below 0), so an area
// droops slowly, a neglected one takes a few tends to bring back, and none ever dies.
// Every tend adds its worth to the Grove.
const CAL_DAY_MS = 24 * 60 * 60 * 1000; // a real day (DAY_MS is the sky's 20-minute one)
const AREA_WORTH_DEFAULT = 5;
const AREA_WORTHS = [5, 10, 15, 20];
const EVERY_PRESETS = [1, 2, 3, 7, 14];
const AREA_SUGGESTIONS = [
  { name: 'Health', emoji: '🏃', every: 2 },
  { name: 'Girlfriend', emoji: '💛', every: 2 },
  { name: 'Friends', emoji: '🍻', every: 7 },
  { name: 'Community', emoji: '🤝', every: 7 },
  { name: 'Hobbies', emoji: '🎨', every: 3 },
  { name: 'Job hunt', emoji: '💼', every: 3 },
];
// a tend keeps the worth it was given, so changing an area's worth doesn't rewrite the past
const tendWorth = (a, t) => (Number.isFinite(t.worth) ? t.worth : Number.isFinite(a.worth) ? a.worth : AREA_WORTH_DEFAULT);
const areaWorth = (a) => (Number.isFinite(a.worth) ? a.worth : AREA_WORTH_DEFAULT);
const areasWorth = () => state.areas.reduce((s, a) => s + (a.tends || []).reduce((x, t) => x + tendWorth(a, t), 0), 0);
const lastTend = (a) => (a.tends || []).reduce((m, t) => (!m || t.at > m.at ? t : m), null);
const TEND_LEVELS = 2; // what a new tend takes off (same as server.js); each tend saves its own as `levels`
// When an area's thirst counts from. It starts at planting, and each tend moves it later by that tend's
// levels, but never past the tend itself (0 thirst). Older tends have no levels: they refreshed it fully.
function freshFrom(a) {
  const level = (a.every || 1) * CAL_DAY_MS;
  return [...(a.tends || [])].sort((x, y) => x.at.localeCompare(y.at)).reduce((from, t) => {
    const at = Date.parse(t.at);
    return Number.isFinite(t.levels) ? Math.min(at, from + t.levels * level) : at;
  }, Date.parse(a.createdAt));
}
const thirstOf = (a, now = Date.now()) => (now - freshFrom(a)) / CAL_DAY_MS / (a.every || 1);
const thirstLevel = (thirst) => (thirst < 1 ? 'fresh' : thirst < 2 ? 'thirsty' : 'parched');
const tendsToFresh = (thirst) => (thirst < 1 ? 0 : Math.floor((thirst - 1) / TEND_LEVELS) + 1);
// the ones that could use some care, thirstiest first
const thirstyAreas = () => state.areas.filter((a) => thirstOf(a) >= 1).sort((x, y) => thirstOf(y) - thirstOf(x));
const daysSince = (a) => Math.floor((Date.now() - Date.parse(lastTend(a)?.at || a.createdAt)) / CAL_DAY_MS);
const areaLabel = (a) => `${a.emoji ? esc(a.emoji) + ' ' : ''}${esc(a.name)}`;
const everyText = (n) => (n === 1 ? 'every day' : n === 7 ? 'every week' : n === 14 ? 'every two weeks' : `every ${n} days`);

// Pixel sprout (16×14) over a clay pot (16×4). The top leans and dries out as the area gets thirsty.
const SPROUT_ROWS = [
  '.......FF.......', '......FYYF......', '.......FF.......', '.......S........',
  '..ll...S...ll...', '.lLLl..S..lLLl..', '..LLLL.S.LLLL...', '....LLLSLLL.....',
  '.......S........', '...llL.S........', '..lLLLLS........', '....LLSS..ll....',
  '.......SlLLLl...', '.......SLLL.....',
];
const POT_ROWS = ['...RRRRRRRRRR...', '....PPPPPPPP....', '....PPPPPPPP....', '.....PPPPPP.....'];
function sproutSvg(thirst, lean) {
  const dry = clamp(thirst - 1, 0, 1); // fresh until it's due, then dries over one more rhythm
  const col = {
    L: mixHex('#5fbf6a', '#b59a52', dry), l: mixHex('#9be38f', '#d6bf78', dry), S: mixHex('#3f8f4c', '#8a7344', dry),
    ...(thirst < 1 && { F: '#ff9ec7', Y: '#ffe08a' }), // in flower while it's fresh
  };
  const droop = (dry * 26 + clamp(thirst, 0, 1) * 4) * lean;
  return `<svg viewBox="0 0 16 18" width="64" height="72" shape-rendering="crispEdges" aria-hidden="true">
    <g class="sprout-top" style="transform:rotate(${droop.toFixed(1)}deg)">${pixRects(SPROUT_ROWS, col)}</g>
    <g transform="translate(0 14)">${pixRects(POT_ROWS, { R: '#d79a68', P: '#a3643b' })}</g>
  </svg>`;
}

let clearingOpen = false;
let clearingReturnId = null; // the tracker to go back to when the Clearing closes
let areaOpenId = null;       // the plant whose card is open
let areaEditing = false;     // that card shows its edit form
let areaFresh = null;        // the plant that was just tended or planted, so it can perk up

function openClearing() {
  closeMenus();
  if (!clearingOpen) clearingReturnId = state.activeId || (todayOpen ? TODAY : null) || (groveOpen ? groveReturnId : null) || (todoOpen ? todoReturnId : null) || plantReturnId;
  closeToday();
  closeTodoView();
  groveOpen = false;
  $('#project').classList.remove('grove-mode');
  $('#grovePanel').hidden = true;
  clearingOpen = true;
  state.activeId = null;
  plantReturnId = null;
  history.replaceState(null, '', '#clearing');
  $('#empty').hidden = true;
  $('#project').hidden = true;
  $('#trail').hidden = true;
  $('#clearingView').hidden = false;
  $('#plantBtn').setAttribute('aria-pressed', 'false');
  document.title = 'Clearing · Grove';
  areaOpenId = null;
  areaEditing = false;
  drawClearingHero();
  renderTabs();
  renderClearing(true);
}

// hide the view without going anywhere (setActive / openGrove / openTodoView do the going)
function closeClearing() {
  clearingOpen = false;
  areaOpenId = null;
  areaEditing = false;
  $('#clearingView').hidden = true;
}

function leaveClearing() {
  if (clearingReturnId === TODAY) { openToday(); return; }
  const back = state.projects.find((p) => p.id === clearingReturnId && !p.archived) || liveProjects()[0];
  setActive(back ? back.id : null);
}

function drawClearingHero(facing = 1) {
  const c = $('#clearingHero'), s = 4;
  if (c.width !== SPRITE_W * s) { c.width = SPRITE_W * s; c.height = SPRITE_H * s; }
  drawHero(c.getContext('2d'), s, { pose: 'idle', facing });
}

// where each plant stands: a ring around the hero, starting at the top
function areaSpots(n) {
  return Array.from({ length: n }, (_, i) => {
    const ang = -Math.PI / 2 + (i / n) * Math.PI * 2;
    return { x: round1(50 + 40 * Math.cos(ang)), y: round1(50 + 36 * Math.sin(ang)) };
  });
}

// force: also redraw the open card (otherwise it's left alone while you're typing in it)
function renderClearing(force = false) {
  if (!clearingOpen) return;
  const areas = state.areas;
  const spots = areaSpots(areas.length);
  const needs = new Set(thirstyAreas().slice(0, 3).map((a) => a.id));
  if (!areas.some((a) => a.id === areaOpenId)) { areaOpenId = null; areaEditing = false; }

  // each line runs from just outside the hero to just short of the plant, so it never crosses a label
  $('#clearingLines').innerHTML = areas.map((a, i) => {
    const t = thirstOf(a), s = spots[i];
    const pt = (k) => [round1(50 + (s.x - 50) * k), round1(50 + (s.y - 50) * k)];
    const [x1, y1] = pt(0.2), [x2, y2] = pt(0.68);
    return `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" class="${thirstLevel(t)}" vector-effect="non-scaling-stroke"/>`;
  }).join('');

  $('#clearingPlants').innerHTML = areas.map((a, i) => {
    const t = thirstOf(a), last = lastTend(a), { x, y } = spots[i];
    const cls = [thirstLevel(t), needs.has(a.id) && 'needs', a.id === areaFresh && 'perk', a.id === areaOpenId && 'open'].filter(Boolean).join(' ');
    const when = last ? `tended ${relTime(last.at)}` : 'not tended yet';
    return `<button type="button" class="area-plant ${cls}" data-area="${esc(a.id)}" style="left:${x}%;top:${y}%"
        aria-expanded="${a.id === areaOpenId}" title="${esc(a.name)}: about ${everyText(a.every)} · ${when}">
      <span class="area-art">${sproutSvg(t, x < 50 ? 1 : x > 50 ? -1 : 0)}${a.emoji ? `<span class="area-emoji">${esc(a.emoji)}</span>` : ''}</span>
      <span class="area-name">${esc(a.name)}</span>
      <span class="area-when">${needs.has(a.id) ? '💧 ' : ''}${when}</span>
    </button>`;
  }).join('');
  areaFresh = null;

  const pop = $('#areaPop');
  if (force || !pop.contains(document.activeElement)) renderAreaPop(spots);

  const thirsty = thirstyAreas();
  $('#clearingSum').innerHTML = !areas.length
    ? 'Plant the parts of your life that matter and how often each one wants you. Nothing is scheduled: they just droop when it’s been a while.'
    : thirsty.length
      ? `Could use you soon: ${thirsty.slice(0, 3).map((a) => `<b>${areaLabel(a)}</b> <span class="muted">(${!lastTend(a) ? 'never' : daysSince(a) ? plural(daysSince(a), 'day') : 'tended, but still ' + thirstLevel(thirstOf(a))})</span>`).join(', ')}${thirsty.length > 3 ? ` and ${thirsty.length - 3} more` : ''}`
      : 'Everything is tended. Enjoy it.';

  const taken = new Set(areas.map((a) => a.name.toLowerCase()));
  const ideas = AREA_SUGGESTIONS.map((s, i) => ({ ...s, i })).filter((s) => !taken.has(s.name.toLowerCase()));
  $('#clearingChips').innerHTML = ideas.length
    ? `<span class="muted">Ideas:</span>${ideas.map((s) => `<button type="button" class="clearing-chip" data-suggest="${s.i}" title="Plant ${esc(s.name)}, tended about ${everyText(s.every)}">${s.emoji} ${esc(s.name)} <small>${everyText(s.every)}</small></button>`).join('')}`
    : '';
  renderClearingLog();
}

function renderAreaPop(spots) {
  const pop = $('#areaPop');
  const i = state.areas.findIndex((a) => a.id === areaOpenId);
  const a = state.areas[i];
  pop.hidden = !a;
  if (!a) { pop.innerHTML = ''; return; }
  const { x, y } = spots[i];
  // beside its plant, on the side towards the middle (so it doesn't cover the neighbours above or below)
  pop.style.left = `${x}%`;
  pop.style.top = `${clamp(y, 30, 70)}%`;
  pop.classList.toggle('to-left', x > 50);
  if (areaEditing) {
    pop.innerHTML = `<form class="area-edit">
      <div class="pop-row"><input name="emoji" class="area-emoji-input" maxlength="8" value="${esc(a.emoji || '')}" placeholder="🌱" aria-label="Emoji" />
        <input name="name" class="pop-input" maxlength="60" value="${esc(a.name)}" aria-label="Name" /></div>
      <div class="pop-row">About every <input name="every" class="pop-num" type="number" min="1" max="60" value="${a.every}" aria-label="Days between tends" /> days</div>
      <div class="pop-row chip-row">${EVERY_PRESETS.map((n) => `<button type="button" class="mini-chip" data-every="${n}">${n === 7 ? 'week' : n === 14 ? '2 weeks' : n === 1 ? 'daily' : `${n} days`}</button>`).join('')}</div>
      <div class="pop-row chip-row"><span class="muted">Each tend</span>${AREA_WORTHS.map((w) => `<label class="mini-chip"><input type="radio" name="worth" value="${w}" ${w === areaWorth(a) ? 'checked' : ''}/><span>${w}%</span></label>`).join('')}</div>
      <div class="pop-actions">
        <button type="button" class="btn btn-ghost small btn-danger-text" data-area-remove>Uproot</button>
        <span class="grow"></span>
        <button type="button" class="btn btn-ghost small" data-area-cancel>Cancel</button>
        <button type="submit" class="btn btn-gold small">Save</button>
      </div>
    </form>`;
    pop.querySelector('[name="name"]').focus();
    return;
  }
  const last = lastTend(a), thirst = thirstOf(a), toFresh = tendsToFresh(thirst);
  const recent =[...(a.tends || [])].sort((p, q) => q.at.localeCompare(p.at)).slice(0, 3);
  pop.innerHTML = `<div class="pop-head">
      <b>${areaLabel(a)}</b>
      <button type="button" class="icon-btn" data-area-edit title="Edit" aria-label="Edit ${esc(a.name)}">${PEN_SVG}</button>
      <button type="button" class="icon-btn" data-area-close title="Close" aria-label="Close">${X_SVG}</button>
    </div>
    <p class="pop-meta">About ${everyText(a.every)} · ${last ? `last tended ${relTime(last.at)}` : 'not tended yet'} · +${fmtPct(areaWorth(a))}% a tend · ${thirstLevel(thirst)}${toFresh ? `, ${plural(toFresh, 'tend')} to freshen up` : ''}</p>
    <form class="area-tend">
      <input class="pop-input area-note" maxlength="280" placeholder="What did you do?" aria-label="Note (optional)" />
      <button type="submit" class="btn btn-gold small">Tend 🌿</button>
    </form>
    ${recent.length ? `<ul class="pop-tends">${recent.map((t) => `<li>
      <time datetime="${t.at}" title="${fullDate(t.at)}">${relTime(t.at)}</time>
      <span>${t.note ? esc(t.note) : '<span class="muted">tended</span>'}</span>
      <button type="button" class="icon-btn" data-untend="${esc(t.id)}" title="Take this tend back" aria-label="Take this tend back">↶</button>
    </li>`).join('')}</ul>` : ''}`;
  pop.querySelector('.area-note').focus();
}

function renderClearingLog() {
  const events = state.areas.flatMap((a) => (a.tends || []).map((t) => ({ at: t.at, a, t })))
    .sort((p, q) => q.at.localeCompare(p.at)).slice(0, 150);
  $('#clearingLog').innerHTML = events.map((e) => {
    const whenTxt = `<time datetime="${e.at}" title="${fullDate(e.at)}">${relTime(e.at)}</time>`;
    return `<li><span class="delta up">+${fmtPct(tendWorth(e.a, e.t))}</span><span class="what"><b>${areaLabel(e.a)}</b>${e.t.note ? ` <span class="n">— ${esc(e.t.note)}</span>` : ''}</span>${whenTxt}</li>`;
  }).join('') || `<li><span class="delta zero">🌱</span><span class="what">Nothing tended yet. Click a plant to tend it.</span><time></time></li>`;
}

function areaWrite(call, after) {
  queue = queue.then(async () => {
    try {
      state.areas = await call();
      after?.();
    } catch (e) {
      toast(e.message);
      try { state.areas = await api.areas(); } catch { /* keep what we have */ }
    }
    renderTabs(); // the 💧 count on the sign, and the Grove bar
    renderClearing(true);
  });
}

function addArea(body) {
  areaWrite(() => api.addArea(body), () => {
    areaFresh = state.areas[state.areas.length - 1]?.id;
    toast(`🌱 Planted ${body.name} in your Clearing`);
  });
}

function tendArea(id, note) {
  const a = state.areas.find((x) => x.id === id);
  if (!a) return;
  // the hero turns to the plant; sparks fly from it
  const el = $(`#clearingPlants [data-area="${CSS.escape(id)}"]`);
  const stage = $('#clearingStage').getBoundingClientRect();
  const r = el?.getBoundingClientRect();
  if (r) drawClearingHero(r.left + r.width / 2 < stage.left + stage.width / 2 ? -1 : 1);
  areaWrite(() => api.tendArea(id, note), () => {
    areaFresh = id;
    const thirst = thirstOf(state.areas.find((x) => x.id === id) || a), toFresh = tendsToFresh(thirst);
    toast(`🌿 Tended ${a.name} · +${fmtPct(areaWorth(a))}% to your Grove${toFresh ? ` · still ${thirstLevel(thirst)}, ${plural(toFresh, 'more tend')} to freshen up` : ''}`);
    if (r) sparks(r.left - stage.left + r.width / 2, r.top - stage.top + 30, 12, $('#clearingFloat'));
  });
}

function untendArea(id, tid) {
  const a = state.areas.find((x) => x.id === id);
  const t = a?.tends.find((x) => x.id === tid);
  if (!t) return;
  areaWrite(() => api.untendArea(id, tid), () => toast(`↶ Took back a tend on ${a.name} · −${fmtPct(tendWorth(a, t))}% from your Grove`));
}

function saveArea(form) {
  const a = state.areas.find((x) => x.id === areaOpenId);
  if (!a) return;
  const f = new FormData(form);
  const body = { name: f.get('name'), emoji: f.get('emoji'), every: Number(f.get('every')), worth: Number(f.get('worth')) };
  areaWrite(() => api.editArea(a.id, body), () => { areaEditing = false; });
}

function removeArea() {
  const a = state.areas.find((x) => x.id === areaOpenId);
  if (!a) return;
  const n = (a.tends || []).length;
  const worth = (a.tends || []).reduce((s, t) => s + tendWorth(a, t), 0);
  if (!confirm(`Uproot “${a.name}”?${n ? ` Its ${plural(n, 'tend')} leave your Grove with it (−${fmtPct(worth)}%).` : ''} This can't be undone.`)) return;
  areaWrite(() => api.removeArea(a.id), () => { areaOpenId = null; areaEditing = false; toast(`Uprooted “${a.name}”`); });
}

function wireClearing() {
  $('#clearingBtn').addEventListener('click', () => (clearingOpen ? leaveClearing() : openClearing()));
  $('#clearingStage').addEventListener('click', (e) => {
    const plantBtn = e.target.closest('[data-area]');
    if (plantBtn) {
      const id = plantBtn.dataset.area;
      areaOpenId = areaOpenId === id ? null : id;
      areaEditing = false;
      renderClearing(true);
      return;
    }
    const pop = e.target.closest('#areaPop');
    if (!pop) { // a click on the open ground closes the card
      if (areaOpenId) { areaOpenId = null; areaEditing = false; renderClearing(true); }
      return;
    }
    if (e.target.closest('[data-area-close]')) { areaOpenId = null; renderClearing(true); }
    else if (e.target.closest('[data-area-edit]')) { areaEditing = true; renderClearing(true); }
    else if (e.target.closest('[data-area-cancel]')) { areaEditing = false; renderClearing(true); }
    else if (e.target.closest('[data-area-remove]')) removeArea();
    else if (e.target.closest('[data-untend]')) untendArea(areaOpenId, e.target.closest('[data-untend]').dataset.untend);
    else if (e.target.closest('[data-every]')) pop.querySelector('[name="every"]').value = e.target.closest('[data-every]').dataset.every;
  });
  $('#clearingStage').addEventListener('submit', (e) => {
    e.preventDefault();
    if (e.target.matches('.area-tend')) tendArea(areaOpenId, e.target.querySelector('.area-note').value.trim());
    else if (e.target.matches('.area-edit')) saveArea(e.target);
  });
  $('#clearingChips').addEventListener('click', (e) => {
    const b = e.target.closest('[data-suggest]');
    if (b) addArea({ ...AREA_SUGGESTIONS[Number(b.dataset.suggest)] });
  });
  $('#clearingForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const name = $('#areaName').value.trim();
    if (!name) { $('#areaName').focus(); return; }
    addArea({ name, emoji: $('#areaEmoji').value.trim(), every: Number($('#areaEvery').value) });
    $('#areaName').value = '';
    $('#areaEmoji').value = '';
  });
  $('#clearingForm').addEventListener('keydown', (e) => {
    // Escape clears what you were typing first, then (from the document handler) leaves the view
    if (e.key === 'Escape' && e.target.value && e.target.type === 'text') { e.preventDefault(); e.stopPropagation(); e.target.value = ''; }
  });
}

// ---------- Today: the home board, everything open in four lanes, plus the day's plan ----------
// The lanes are built fresh from state on every render, nothing is copied. The plan (db.plans[date],
// one list per local day) only stores pin keys pointing at things: todo:<id>, area:<id>,
// routine:<templateId>, journey:<id>. A pin whose thing is gone (a removed todo, an uprooted area) is
// skipped when drawing, not cleaned up. The ✕ on a lane row clears that thing off the board for the
// day (db.hidden[date], same keys); the next day starts with nothing hidden.
const TODAY = 'today';          // a "return to" value meaning: go back to the Today board
let todayOpen = false;
let todayReturnId = null;       // the tracker to go back to when Today closes
let todayClock = null;          // interval moving the timeline's now line
let todayItems = new Map();     // pin key → item, as last drawn (clicks look rows up here)
const isPinned = (key) => state.plan.pins.includes(key);
const isHidden = (key) => (state.plan.hidden || []).includes(key);
const LANE_KEYS = { routines: 'routine', journeys: 'journey', todos: 'todo', clearing: 'area' }; // lane → key prefix
const localDayOf = (iso) => todayKey(new Date(iso));

function openToday() {
  closeMenus();
  if (!todayOpen) todayReturnId = state.activeId || (groveOpen ? groveReturnId : null) || (todoOpen ? todoReturnId : null) || (clearingOpen ? clearingReturnId : null) || plantReturnId;
  if (todayReturnId === TODAY) todayReturnId = null;
  closeTodoView();
  closeClearing();
  groveOpen = false;
  $('#project').classList.remove('grove-mode');
  $('#grovePanel').hidden = true;
  todayOpen = true;
  state.activeId = null;
  plantReturnId = null;
  history.replaceState(null, '', '#today');
  $('#empty').hidden = true;
  $('#project').hidden = true;
  $('#trail').hidden = true;
  $('#todayView').hidden = false;
  $('#plantBtn').setAttribute('aria-pressed', 'false');
  document.title = 'Today · Grove';
  clearInterval(todayClock);
  todayClock = setInterval(placeNowLine, 1000);
  dayScrolled = false;
  renderTabs(); // draws the board (renderToday), and fetches the plan if the day has turned
}

// hide the view without going anywhere (setActive / openGrove / openTodoView / openClearing do the going)
function closeToday() {
  todayOpen = false;
  clearInterval(todayClock);
  todayClock = null;
  $('#todayView').hidden = true;
}

function leaveToday() {
  const back = state.projects.find((p) => p.id === todayReturnId && !p.archived) || liveProjects()[0];
  setActive(back ? back.id : null);
}

// Fetch the plan for the current local day (on the write queue, so it lands after any pin in flight)
let planLoading = false;
function loadPlan() {
  if (planLoading) return;
  planLoading = true;
  const date = todayKey();
  state.plan = { date, pins: [], hidden: [], slots: {} };
  queue = queue.then(async () => {
    try { state.plan = await api.plan(date); }
    catch (e) { toast(`Couldn't load today's plan: ${e.message}`); }
    finally { planLoading = false; }
    renderTabs();
  });
}

// Save part of today's board ({ pins } or { hidden }): optimistic, the whole list each time, on the queue
function savePlan(part) {
  const { date } = state.plan;
  state.plan = { ...state.plan, ...part };
  renderTabs();
  queue = queue.then(async () => {
    try { await api.setPlan(date, part); }
    catch (e) {
      toast(e.message);
      try { state.plan = await api.plan(date); } catch { /* keep what we have */ }
      renderTabs();
    }
  });
}

// ☆ / ★ (unpinning also takes it off the day's timeline)
function togglePin(key) {
  if (!isPinned(key)) { savePlan({ pins: [...state.plan.pins, key] }); return; }
  const part = { pins: state.plan.pins.filter((k) => k !== key) };
  if (hoursOf(key).length) part.slots = withoutSlot(key);
  savePlan(part);
}

// ---- the day planner: { key: [starts] } on today's plan, every block 30 minutes ----
// A start is in hours on the half hour: 9 = 9:00, 9.5 = 9:30 (older whole-hour days read as :00).
const DAY_HOUR_H = 64;          // px per hour; each half-hour row is half that, matches .day-hour in style.css
let dayScrolled = false;        // scrolled to the current hour since Today opened?
let dayDrag = null;             // { key, from } while dragging (from = the block's start, null for a list row)
const daySlots = () => state.plan.slots || {};
const hoursOf = (key) => (Object.hasOwn(daySlots(), key) ? [daySlots()[key]].flat() : []);
const hourLabel = (h) => new Date(2000, 0, 1, Math.floor(h), (h % 1) * 60)
  .toLocaleTimeString([], h % 1 ? { hour: 'numeric', minute: '2-digit' } : { hour: 'numeric' });
// Take one block off the timeline, or all of a thing's blocks when no hour is given
function withoutSlot(key, hour = null) {
  const slots = { ...daySlots() };
  const rest = hour == null ? [] : hoursOf(key).filter((h) => h !== hour);
  if (rest.length) slots[key] = rest; else delete slots[key];
  return slots;
}

// Put a thing on an hour (pinning it to the plan too, since it's now part of the day).
// from = the block being moved; without it this adds another block.
function scheduleAt(key, hour, from = null) {
  if (hoursOf(key).includes(hour)) return;
  const hours = [...hoursOf(key).filter((h) => h !== from), hour].sort((a, b) => a - b);
  const part = { slots: { ...daySlots(), [key]: hours } };
  if (!isPinned(key)) part.pins = [...state.plan.pins, key];
  savePlan(part);
}

function unschedule(key, hour) {
  if (hoursOf(key).includes(hour)) savePlan({ slots: withoutSlot(key, hour) });
}

// ✕: clear a thing off today's board (it's back tomorrow, when the day starts with nothing hidden)
function hideFromToday(key) {
  savePlan({ hidden: [...(state.plan.hidden || []), key] });
}

// "Bring back": everything cleared off one lane today
function unhideLane(lane) {
  const prefix = `${LANE_KEYS[lane]}:`;
  savePlan({ hidden: (state.plan.hidden || []).filter((k) => !k.startsWith(prefix)) });
}

function openAreaCard(id) {
  openClearing();
  areaOpenId = id;
  renderClearing(true);
}

// ---- items: { key, lane, icon, label, sub, done, tick?, action?, tag?, bar?, kids?, open, urgency? }
// label / sub / tag are HTML, already escaped.
function routineItem(t) {
  const inst = state.projects.find((p) => p.templateId === t.id && p.date === todayKey());
  // the early-bonus tag: today's day if started, else the template's time
  const bonus = inst ? bonusState(inst) : t.bonusBy ? bonusState({ ...t, date: todayKey(), tasks: [] }) : null;
  const by = bonus && bonusLabel((inst || t).bonusBy);
  const tag = !bonus ? ''
    : bonus === 'earned' ? `<span class="bonus-tag earned" title="Finished before ${by}: +30% early bonus">⭐ +30%</span>`
    : bonus === 'open' ? `<span class="bonus-tag" title="Finish every task before ${by} for a +30% early bonus">⏰ by ${by}</span>`
    : `<span class="bonus-tag missed" title="No early bonus today">⏰ ${by} passed</span>`;
  const base = { key: `routine:${t.id}`, lane: 'routines', icon: '☀', label: esc(t.name), tag };
  if (!inst) {
    return { ...base, done: false, urgency: 3, sub: '',
      action: { text: 'Start', run: () => startRoutine(t.id, { stay: true }) },
      open: () => startRoutine(t.id) };
  }
  const tasks = inst.tasks || [];
  const done = !!inst.archived || inst.progress >= 100;
  return { ...base, done, bar: inst.progress,
    urgency: done ? 4 : 2, // started, then not started, then done
    sub: '',
    kids: inst.archived ? [] : tasks.filter((x) => !x.done).map((x) => ({ id: x.id, label: esc(x.name), tick: () => toggleTask(x.id, inst.id) })),
    open: () => setActive(inst.id) };
}

// A journey is one row: its name, where it's at, its potion. The work itself happens in the journey.
function journeyItem(p) {
  return { key: `journey:${p.id}`, lane: 'journeys', icon: '🧭', label: esc(p.name), done: p.progress >= 100, sub: '',
    bar: p.progress, open: () => setActive(p.id) };
}

function todoItem(t) {
  return { key: `todo:${t.id}`, lane: 'todos', icon: '☑', label: esc(t.name), sub: '', done: !!t.done,
    tag: `<span class="todo-worth-tag" title="Worth ${fmtPct(todoWorth(t))}% of the Grove bar">🌳 ${fmtPct(todoWorth(t))}%</span>`,
    tick: () => tickTodo(t.id), open: openTodoView };
}

function areaItem(a) {
  const thirst = thirstOf(a), last = lastTend(a);
  const level = thirstLevel(thirst);
  return { key: `area:${a.id}`, lane: 'clearing', icon: a.emoji ? esc(a.emoji) : '🌱', label: esc(a.name),
    sub: '', done: !!last && localDayOf(last.at) === todayKey(),
    tag: `<span class="thirst-tag ${level}">${level}</span>`,
    action: { text: '💧 Tend', run: () => tendArea(a.id, '') }, open: () => openAreaCard(a.id) };
}

// A pin key → its item, or null when the thing is gone
function resolvePin(key) {
  const at = key.indexOf(':');
  const kind = key.slice(0, at), rest = key.slice(at + 1);
  if (kind === 'todo') { const t = state.todos.find((x) => x.id === rest); return t ? todoItem(t) : null; }
  if (kind === 'area') { const a = state.areas.find((x) => x.id === rest); return a ? areaItem(a) : null; }
  if (kind === 'routine') { const t = state.templates.find((x) => x.id === rest); return t ? routineItem(t) : null; }
  if (kind === 'journey') { const p = state.projects.find((x) => x.id === rest && isJourney(x) && !x.archived); return p ? journeyItem(p) : null; }
  return null; // gone, or an older kind of pin
}
const planItems = () => state.plan.pins.map(resolvePin).filter(Boolean);

const LANE_ICONS = { routines: '☀', journeys: '🧭', todos: '☑', clearing: '🌿' };
function todayRowHtml(it, inPlan = false) {
  todayItems.set(it.key, it);
  const pinned = isPinned(it.key);
  const sub = it.sub;
  const lead = it.tick
    ? `<button type="button" class="trow-tick" data-act="tick" aria-pressed="${it.done}" title="${it.done ? 'Untick' : 'Done'}"><span class="todo-box">${CHECK_SVG}</span></button>`
    : `<span class="trow-icon" aria-hidden="true">${it.icon}</span>`;
  const hours = hoursOf(it.key);
  return `<li class="trow${it.done ? ' done' : ''}" data-key="${esc(it.key)}" draggable="true">
    <div class="trow-main">
      ${inPlan ? `<span class="trow-lane" title="${it.lane}" aria-hidden="true">${LANE_ICONS[it.lane]}</span>` : ''}
      ${lead}
      <button type="button" class="trow-open" data-act="open" title="Open">
        <span class="trow-label">${it.label}</span>${sub ? `<small class="trow-sub">${sub}</small>` : ''}
      </button>
      ${it.tag || ''}
      ${hours.length ? `<span class="trow-time" title="On the day planner at ${hours.map(hourLabel).join(', ')}">🕯 ${hourLabel(hours[0])}${hours.length > 1 ? ` +${hours.length - 1}` : ''}</span>` : ''}
      ${it.action ? `<button type="button" class="btn btn-gold small trow-act" data-act="action">${it.action.text}</button>` : ''}
      <button type="button" class="trow-pin" data-act="pin" aria-pressed="${pinned}" title="${pinned ? 'Unpin from today’s plan' : 'Pin to today’s plan'}">${pinned ? '★' : '☆'}</button>
      ${inPlan ? '' : `<button type="button" class="trow-hide" data-act="hide" title="Clear off today (back tomorrow)" aria-label="Clear ${it.label} off today">${X_SVG}</button>`}
    </div>
    ${it.bar != null ? `<span class="trow-bar"><i style="${legFillStyle(it.bar)}"></i></span>` : ''}
    ${!inPlan && it.kids?.length ? `<ul class="trow-kids">${it.kids.map((k) => `<li>
      <button type="button" class="trow-kid" data-act="kid" data-kid="${esc(k.id)}" aria-pressed="false"><span class="todo-box">${CHECK_SVG}</span><span>${k.label}</span></button>
    </li>`).join('')}</ul>` : ''}
  </li>`;
}

// Draw one lane: the items not cleared off today, then a "bring back" link if any were.
// Keeps the list's scroll position.
function fillLane(id, lane, items, emptyText) {
  const shown = items.filter((i) => !isHidden(i.key));
  const gone = items.length - shown.length;
  const list = $(`#${id} .lane-list`);
  const top = list.scrollTop;
  list.innerHTML = (shown.map((i) => todayRowHtml(i)).join('')
    || `<li class="lane-empty">${gone ? 'All cleared for today.' : emptyText}</li>`)
    + (gone ? `<li class="lane-unhide"><button type="button" data-unhide="${lane}">↺ Bring back ${gone} cleared</button></li>` : '');
  list.scrollTop = top;
  const open = shown.filter((i) => !i.done).length;
  $(`#${id} .lane-count`).textContent = open ? `· ${open}` : '';
}

// The day planner: 48 half-hour rows, each holding the things put on it as 30-minute blocks (side by
// side when they share a slot), and a line at the current time.
function renderDay() {
  const byHour = Array.from({ length: 48 }, () => []);
  const order = (k) => { const i = state.plan.pins.indexOf(k); return i < 0 ? Infinity : i; };
  const keys = Object.keys(daySlots()).sort((a, b) => order(a) - order(b));
  for (const key of keys) {
    const it = todayItems.get(key) || resolvePin(key);
    if (it) for (const h of hoursOf(key)) byHour[Math.round(h * 2)]?.push(it);
  }
  const placed = [...new Map(byHour.flat().map((i) => [i.key, i])).values()]; // a thing counts once, however many blocks it has
  const left = placed.filter((i) => !i.done).length;
  $('#dayCount').textContent = placed.length ? `· ${left ? `${left} left` : 'all done'}` : '';
  const scroll = $('#dayScroll');
  const top = scroll.scrollTop;
  const d = new Date(), nowH = d.getHours();
  const nowRow = nowH * 2 + (d.getMinutes() >= 30 ? 1 : 0);
  $('#dayHours').innerHTML = byHour.map((items, row) => {
    const h = row / 2, half = row % 2 === 1;
    return `<li class="day-hour${half ? ' half' : ''}${row === nowRow ? ' now' : ''}" data-hour="${h}">
    <span class="day-label">${half ? '' : hourLabel(h)}</span>
    <ul class="day-slot">${items.map((it) => {
      todayItems.set(it.key, it);
      const lead = it.tick
        ? `<button type="button" class="trow-tick" data-act="tick" aria-pressed="${it.done}" title="${it.done ? 'Untick' : 'Done'}"><span class="todo-box">${CHECK_SVG}</span></button>`
        : `<span class="day-icon" aria-hidden="true">${it.icon}</span>`;
      return `<li class="day-block lane-${it.lane}${it.done ? ' done' : ''}" data-key="${esc(it.key)}" draggable="true">
        ${lead}
        <button type="button" class="day-open" data-act="open" title="${it.label}">${it.label}</button>
        <button type="button" class="day-unslot" data-act="unslot" title="Take this block off the timeline" aria-label="Take ${it.label} at ${hourLabel(h)} off the timeline">${X_SVG}</button>
      </li>`;
    }).join('')}</ul>
  </li>`;
  }).join('');
  if (!dayScrolled && scroll.clientHeight) {
    scroll.scrollTop = Math.max(0, nowH - 1) * DAY_HOUR_H;
    dayScrolled = true;
  } else scroll.scrollTop = top;
  placeNowLine();
}

function placeNowLine() {
  const d = new Date();
  const line = $('#dayNow');
  line.hidden = false;
  line.style.top = `${(d.getHours() + d.getMinutes() / 60) * DAY_HOUR_H}px`;
}

function renderToday() {
  if (!todayOpen || dayDrag) return; // a drag onto the timeline is under way: draw once it lands
  todayItems = new Map();
  $('#todayDate').textContent = new Date().toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' });

  const plan = planItems(), planDone = plan.filter((i) => i.done).length;
  $('#todaySum').textContent = !plan.length ? 'Nothing planned yet'
    : planDone === plan.length ? `All ${plan.length} planned done. A well-tended day.` : `${planDone} of ${plan.length} planned done`;
  $('#todayPlan').innerHTML = plan.map((i) => todayRowHtml(i, true)).join('');
  $('#todayPlanEmpty').hidden = plan.length > 0;

  fillLane('laneRoutines', 'routines', state.templates.map(routineItem).sort((a, b) => a.urgency - b.urgency),
    'No routines yet. Plant one with ＋ Plant.');
  // the Journeys menu's order, full ones last
  const journeys = liveProjects().filter(isJourney).map(journeyItem);
  fillLane('laneJourneys', 'journeys', [...journeys.filter((i) => !i.done), ...journeys.filter((i) => i.done)], 'No journeys under way.');
  fillLane('laneTodos', 'todos', todosLeft().map(todoItem), 'Nothing left to do.');
  fillLane('laneClearing', 'clearing', [...state.areas].sort((x, y) => thirstOf(y) - thirstOf(x)).map(areaItem),
    'No areas yet. Plant some in the Clearing.');
  renderDay();
}

// Dragging: a row (plan strip, lanes) onto a half-hour slot adds a block there, and a timeline block
// onto a slot moves just that block. Dropping a block on the plan strip takes just that block off the
// timeline; dropping a lane row there pins it.
function wireDayDrag() {
  const view = $('#todayView');
  // the hovered drop target is marked .drop-target
  const clearDrop = () => view.querySelectorAll('.drop-target').forEach((el) => el.classList.remove('drop-target'));
  const endDrag = () => {
    if (!dayDrag) return;
    dayDrag = null;
    clearDrop();
    view.classList.remove('dragging');
    renderToday();
  };
  view.addEventListener('dragstart', (e) => {
    const el = e.target.closest?.('[draggable="true"][data-key]');
    if (!el) return;
    const from = el.classList.contains('day-block') ? Number(el.closest('.day-hour').dataset.hour) : null;
    dayDrag = { key: el.dataset.key, from };
    e.dataTransfer.effectAllowed = from == null ? 'copy' : 'move';
    e.dataTransfer.setData('text/plain', dayDrag.key);
    view.classList.add('dragging');
  });
  view.addEventListener('dragover', (e) => {
    if (!dayDrag) return;
    const target = e.target.closest('.day-hour, .today-plan');
    if (!target) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = dayDrag.from == null ? 'copy' : 'move';
    if (!target.classList.contains('drop-target')) { clearDrop(); target.classList.add('drop-target'); }
  });
  view.addEventListener('dragleave', (e) => {
    const target = e.target.closest('.day-hour, .today-plan');
    if (target && !target.contains(e.relatedTarget)) target.classList.remove('drop-target');
  });
  view.addEventListener('drop', (e) => {
    const drag = dayDrag;
    const target = drag && e.target.closest('.day-hour, .today-plan');
    if (!target) return;
    e.preventDefault();
    dayDrag = null; // so the save below can draw
    clearDrop();
    view.classList.remove('dragging');
    const { key, from } = drag;
    if (target.classList.contains('day-hour')) scheduleAt(key, Number(target.dataset.hour), from);
    else {
      const part = {};
      if (!isPinned(key)) part.pins = [...state.plan.pins, key];
      if (from != null) part.slots = withoutSlot(key, from);
      if (Object.keys(part).length) savePlan(part);
    }
    renderToday();
  });
  view.addEventListener('dragend', endDrag);
}

function wireToday() {
  $('#todayBtn').addEventListener('click', () => (todayOpen ? leaveToday() : openToday()));
  $('#todayView').addEventListener('click', (e) => {
    const unhide = e.target.closest('[data-unhide]');
    if (unhide) { unhideLane(unhide.dataset.unhide); return; }
    const btn = e.target.closest('[data-act]');
    const row = btn?.closest('[data-key]');
    const it = row && todayItems.get(row.dataset.key);
    if (!it) return;
    const act = btn.dataset.act;
    if (act === 'pin') togglePin(it.key);
    else if (act === 'hide') hideFromToday(it.key);
    else if (act === 'unslot') unschedule(it.key, Number(btn.closest('.day-hour').dataset.hour));
    else if (act === 'open') it.open();
    else if (act === 'action') { btn.disabled = true; it.action.run(); }
    else if (act === 'tick' && it.tick) { row.classList.add(it.done ? 'unticking' : 'ticking'); it.tick(); }
    else if (act === 'kid') {
      const kid = it.kids?.find((k) => k.id === btn.dataset.kid);
      if (kid) { btn.setAttribute('aria-pressed', 'true'); kid.tick(); }
    }
  });
  $('#todayTodoForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const input = $('#todayTodoName');
    const name = input.value.trim();
    if (!name) { input.focus(); return; }
    input.value = '';
    todoWrite(() => api.addTodo(name, TODO_WORTH_DEFAULT), () => toast(`☑ Added “${name}”`));
  });
  $('#todayTodoName').addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && e.target.value) { e.preventDefault(); e.stopPropagation(); e.target.value = ''; }
  });
  wireDayDrag();
}

// ---------- menus ----------
async function refreshTemplates() {
  try { state.templates = await api.templates(); }
  catch (e) { state.templates = []; toast(e.message); }
}

function routineItems() {
  const today = todayKey();
  return state.templates.map((t) => {
    const inst = state.projects.find((p) => p.templateId === t.id && p.date === today);
    const action = !inst ? `Start ${dayLabel(today)}`
      : inst.archived ? 'Done today ✓'
      : `Open · ${fmtPct(inst.progress)}%`;
    return `<div class="menu-row">
      <button class="menu-item" data-template="${esc(t.id)}">
        <span class="mi-main"><b>${esc(t.name)}</b><small>${plural(t.tasks.length, 'task')}${worthOf(t) !== 100 ? ` · 🌳 ${fmtPct(worthOf(t))}%` : ''}${t.bonusBy ? ` · ⏰ ${esc(bonusLabel(t.bonusBy))}` : ''}</small></span>
        <span class="mi-action ${inst ? 'open' : ''}">${action}</span>
      </button>
      <button class="icon-btn mi-edit" data-edit-template="${esc(t.id)}" title="Edit routine" aria-label="Edit the ${esc(t.name)} routine">${PEN_SVG}</button>
    </div>`;
  }).join('');
}

function renderRoutinesMenu() {
  if (reorder) return; // mid-drag: the drop re-renders
  $('#routinesMenu').innerHTML = `<h3>Daily routines</h3>` +
    (routineItems() || `<p class="empty-note">No routines yet.</p>`) +
    `<button class="menu-item menu-add" data-new-routine>＋ New routine</button>`;
}

// The Journeys dropdown: every live journey with its potion; the open one is marked
function renderJourneysMenu() {
  if (reorder) return; // mid-drag: the drop re-renders
  const list = liveProjects().filter(isJourney);
  $('#journeysMenu').innerHTML = `<h3>Journeys</h3>` + (list.map((p) => {
    const s = p.stages.find((st) => st.progress < 100);
    return `<button class="menu-item${p.id === state.activeId ? ' current' : ''}" data-project="${p.id}">
      <span class="mi-main"><b>${esc(p.name)}</b><small>${fmtPct(p.progress)}%${s ? ` · ${esc(s.name)}` : ' · every stage done'}</small></span>
      <span class="mini-bar"><i style="width:${p.progress}%"></i></span>
    </button>`;
  }).join('') || `<p class="empty-note">No journeys yet.</p>`) +
    `<button class="menu-item menu-add" data-new-journey>＋ New journey</button>`;
}

function renderArchiveMenu() {
  const list = archivedProjects().sort((a, b) => (b.archivedAt || '').localeCompare(a.archivedAt || ''));
  $('#archiveMenu').innerHTML = `<h3>Archive</h3>` + (list.map((p) => `
    <button class="menu-item" data-project="${p.id}">
      <span class="mi-main"><b>${esc(p.name)}</b><small>${p.archivedAt ? 'Archived ' + relTime(p.archivedAt) : ''}</small></span>
      <span class="mini-bar"><i style="width:${p.progress}%"></i></span>
    </button>`).join('') || `<p class="empty-note">Nothing archived yet. Full potions can be archived from their page.</p>`);
}


function closeMenus() {
  for (const [btn, menu] of [['#journeysBtn', '#journeysMenu'], ['#routinesBtn', '#routinesMenu'], ['#archiveBtn', '#archiveMenu']]) {
    $(menu).hidden = true;
    $(btn).setAttribute('aria-expanded', 'false');
  }
}

async function toggleMenu(btnSel, menuSel, render) {
  const open = $(menuSel).hidden;
  closeMenus();
  if (!open) return;
  if (menuSel === '#routinesMenu') await refreshTemplates(); // pick up edits to templates.json
  render();
  $(menuSel).hidden = false;
  $(btnSel).setAttribute('aria-expanded', 'true');
}

function startRename() {
  const el = $('#pname');
  const p = active();
  if (!p || el.isContentEditable) return;
  el.contentEditable = 'true';
  el.focus();
  document.getSelection().selectAllChildren(el);
  const finish = async (save) => {
    el.removeEventListener('keydown', onKey);
    el.removeEventListener('blur', onBlur);
    el.contentEditable = 'false';
    const name = el.textContent.trim();
    if (!save || !name || name === p.name) { el.textContent = p.name; return; }
    try {
      const updated = await api.rename(p.id, name);
      replaceProject(updated);
      el.textContent = updated.name;
      document.title = `${updated.name} · Grove`;
      renderTabs();
    } catch (e) { el.textContent = p.name; toast(e.message); }
  };
  const onKey = (e) => {
    if (e.key === 'Enter') { e.preventDefault(); finish(true); }
    if (e.key === 'Escape') { e.preventDefault(); finish(false); }
  };
  const onBlur = () => finish(true);
  el.addEventListener('keydown', onKey);
  el.addEventListener('blur', onBlur);
}

async function deleteProject() {
  const p = active();
  if (!p) return;
  const gave = round1(groveShare(p));
  const withered = groveState().tokens - groveOf(groveTotal() - groveShare(p)).tokens;
  const grove = gave > 0
    ? ` It gave your Grove ${fmtPct(gave)}%, which goes with it${withered > 0 ? ` (${plural(withered, 'Grove token')} would wither)` : ''}. Archiving keeps it instead.`
    : '';
  if (!confirm(`Delete “${p.name}” and its whole history? This can't be undone.${grove}`)) return;
  try {
    await api.remove(p.id);
    const live = liveProjects();
    const i = live.indexOf(p);
    state.projects.splice(state.projects.indexOf(p), 1);
    const rest = liveProjects();
    const next = rest[Math.min(Math.max(i, 0), rest.length - 1)];
    setActive(next ? next.id : null);
    toast(`Removed “${p.name}”`);
  } catch (e) { toast(e.message); }
}

// ============================================================
//  Notebook (journal pages in data/journal.json)
// ============================================================
// Pages autosave a moment after you stop typing (and on switching pages, closing, Cmd/Ctrl+S or
// leaving the tab). Only the fields that changed are sent, chained on the shared write queue.
const nb = { pages: [], loaded: false, openId: null, pending: null, timer: null, status: '' };
const NB_LAST = 'grove.journal.open';
const nbPage = () => nb.pages.find((pg) => pg.id === nb.openId) || null;
const nbSorted = () => [...nb.pages].sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1));
const nbClean = (s) => s.trim().replace(/\s+/g, ' ').slice(0, 60);

async function openJournal() {
  const dlg = $('#journal');
  if (dlg.open) return;
  if (!nb.loaded) {
    try { nb.pages = await api.journal(); nb.loaded = true; } catch (e) { toast(`Couldn't open the notebook: ${e.message}`); return; }
    let last = null;
    try { last = localStorage.getItem(NB_LAST); } catch {}
    nb.openId = (nb.pages.some((pg) => pg.id === last) ? last : nbSorted()[0]?.id) || null;
  }
  closeMenus();
  dlg.showModal();
  renderJournal(true);
  if (nbPage()) focusBodyEnd(); else if (!nb.pages.length) $('#nbBlankNew').focus();
}

function focusBodyEnd() {
  const b = $('#nbBody');
  b.focus();
  b.setSelectionRange(b.value.length, b.value.length);
  b.scrollTop = b.scrollHeight;
}

// fill = also load the open page into the title/body fields (on open or switch, never while typing)
function renderJournal(fill = false) {
  const page = nbPage();
  $('#nbList').innerHTML = nbSorted().map((pg) => {
    const line = pg.body.split('\n').find((l) => l.trim()) || 'Empty page';
    return `<li><button type="button" class="nb-item${pg.id === nb.openId ? ' on' : ''}" data-page="${esc(pg.id)}"${pg.id === nb.openId ? ' aria-current="true"' : ''}>
      <svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true"><path d="M6 3h8l4 4v14H6z M14 3v4h4" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/></svg>
      <span class="nb-item-text"><b>${esc(pg.title)}</b><small>${esc(line.trim().slice(0, 80))}</small></span>
      <time>${esc(relTime(pg.updatedAt))}</time>
    </button></li>`;
  }).join('');
  $('#nbCount').textContent = nb.pages.length ? `${nb.pages.length} page${nb.pages.length === 1 ? '' : 's'}` : '';
  $('#nbPage').classList.toggle('blank', !page);
  $('#nbBlank').hidden = !!page;
  ['#nbTitle', '#nbSheet', '#nbMeta', '#nbHighlightBtn', '#nbDeleteBtn'].forEach((s) => { $(s).hidden = !page; });
  if (page && fill) {
    $('#nbTitle').value = page.title;
    $('#nbBody').value = page.body;
    renderHighlights();
  }
  renderJournalMeta();
}

// Paint the open page's highlights behind the textarea, matching its width and scroll
function renderHighlights() {
  const page = nbPage();
  const ta = $('#nbBody');
  const layer = $('#nbMarks');
  const marks = page?.highlights || [];
  let html = '';
  let at = 0;
  if (page && marks.length) {
    for (const h of marks) {
      html += `${esc(page.body.slice(at, h.start))}<mark>${esc(page.body.slice(h.start, h.end))}</mark>`;
      at = h.end;
    }
    html += `${esc(page.body.slice(at))}\n`; // a trailing newline keeps the scroll height equal
  }
  layer.innerHTML = html;
  layer.style.width = `${ta.clientWidth}px`;
  layer.scrollTop = ta.scrollTop;
  syncHighlightBtn();
}

// The marker button lights up when the selection (or caret) is on a highlight
function syncHighlightBtn() {
  const ta = $('#nbBody');
  const { selectionStart: s, selectionEnd: e } = ta;
  const on = (nbPage()?.highlights || []).some((h) => (s === e ? h.start <= s && s <= h.end : h.start <= s && e <= h.end));
  $('#nbHighlightBtn').classList.toggle('on', on);
  $('#nbHighlightBtn').setAttribute('aria-pressed', String(on));
}

function mergeRanges(ranges) {
  const merged = [];
  for (const r of [...ranges].sort((a, b) => a.start - b.start)) {
    const last = merged[merged.length - 1];
    if (last && r.start <= last.end) last.end = Math.max(last.end, r.end);
    else merged.push({ ...r });
  }
  return merged;
}

// Highlight the selection, or clear it if it's already highlighted. With no selection, a caret
// resting on a highlight clears that whole highlight.
function toggleHighlight() {
  const page = nbPage();
  if (!page) return;
  const ta = $('#nbBody');
  const marks = page.highlights || [];
  let s = ta.selectionStart;
  let e = ta.selectionEnd;
  let next;
  if (s === e) {
    const hit = marks.find((h) => h.start <= s && s <= h.end);
    if (!hit) { toast('Select some words to highlight.'); return; }
    next = marks.filter((h) => h !== hit);
  } else {
    while (s < e && /\s/.test(page.body[s])) s++;
    while (e > s && /\s/.test(page.body[e - 1])) e--;
    if (s === e) { toast('Select some words to highlight.'); return; }
    if (marks.some((h) => h.start <= s && e <= h.end)) {
      next = marks.flatMap((h) => (h.end <= s || h.start >= e ? [h] : [
        { start: h.start, end: s },
        { start: e, end: h.end },
      ])).filter((h) => h.end > h.start);
    } else next = mergeRanges([...marks, { start: s, end: e }]);
  }
  journalEdited({ highlights: next });
  renderHighlights();
}

// Move highlights to follow an edit. Text typed at either edge of a highlight stays unhighlighted.
function shiftHighlights(marks, before, after, caret) {
  let tail = after.length - caret;
  if (tail > before.length || !before.endsWith(after.slice(caret))) {
    tail = 0;
    const most = Math.min(before.length, after.length);
    while (tail < most && before[before.length - 1 - tail] === after[after.length - 1 - tail]) tail++;
  }
  const most = Math.min(before.length, after.length) - tail;
  let head = 0;
  while (head < most && before[head] === after[head]) head++;
  const oldEnd = before.length - tail;
  const newEnd = after.length - tail;
  const delta = after.length - before.length;
  return marks.map((h) => ({
    start: h.start < head ? h.start : h.start >= oldEnd ? h.start + delta : newEnd,
    end: h.end <= head ? h.end : h.end >= oldEnd ? h.end + delta : head,
  })).filter((h) => h.end > h.start);
}

function journalBodyEdited(ta) {
  const page = nbPage();
  if (!page) return;
  const fields = { body: ta.value };
  if (page.highlights?.length) fields.highlights = shiftHighlights(page.highlights, page.body, ta.value, ta.selectionEnd);
  journalEdited(fields);
  renderHighlights();
}

function renderJournalMeta() {
  const page = nbPage();
  if (!page) return;
  const started = new Date(page.createdAt).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });
  $('#nbMeta').innerHTML = `Started ${esc(started)}${nb.status ? ` · <span class="nb-status">${esc(nb.status)}</span>` : ''}`;
}

function selectPage(id) {
  if (id === nb.openId) return;
  flushJournal();
  nb.openId = id;
  nb.status = '';
  try { localStorage.setItem(NB_LAST, id); } catch {}
  renderJournal(true);
  focusBodyEnd();
}

// Note a change to the open page and save it shortly
function journalEdited(fields) {
  const page = nbPage();
  if (!page) return;
  Object.assign(page, fields);
  page.updatedAt = new Date().toISOString(); // moves it to the top of the binder straight away
  if (!nb.pending || nb.pending.id !== page.id) { flushJournal(); nb.pending = { id: page.id, fields: {} }; }
  Object.assign(nb.pending.fields, fields);
  nb.status = 'Writing…';
  clearTimeout(nb.timer);
  nb.timer = setTimeout(flushJournal, 700);
  renderJournal();
}

function flushJournal() {
  clearTimeout(nb.timer);
  const job = nb.pending;
  if (!job) return queue;
  nb.pending = null;
  queue = queue.then(async () => {
    try {
      const saved = await api.updatePage(job.id, job.fields);
      const page = nb.pages.find((pg) => pg.id === job.id);
      if (page) page.updatedAt = saved.updatedAt;
      if (job.id === nb.openId && !nb.pending) { nb.status = 'Saved'; renderJournalMeta(); }
    } catch (e) {
      if (job.id === nb.openId) { nb.status = `Not saved: ${e.message}`; renderJournalMeta(); }
      toast(`Couldn't save your page: ${e.message}`);
    }
  });
  return queue;
}

// Leaving the tab mid-sentence: send what's pending with keepalive so it survives the unload
function flushJournalOnLeave() {
  const job = nb.pending;
  if (!job) return;
  nb.pending = null;
  clearTimeout(nb.timer);
  fetch(`/api/journal/${encodeURIComponent(job.id)}`, {
    method: 'PATCH', keepalive: true, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(job.fields),
  }).catch(() => {});
}

function showNewPageInput() {
  $('#nbNewForm').hidden = false;
  $('#nbNewName').value = '';
  $('#nbNewName').focus();
}

function hideNewPageInput() {
  $('#nbNewForm').hidden = true;
}

function createPage() {
  const title = nbClean($('#nbNewName').value);
  if (!title) { toast('Give your page a name.'); return; }
  hideNewPageInput();
  flushJournal();
  queue = queue.then(async () => {
    try {
      const page = await api.createPage(title);
      nb.pages.push(page);
      selectPage(page.id);
    } catch (e) { toast(e.message); }
  });
}

function deletePage() {
  const page = nbPage();
  if (!page) return;
  if (!confirm(`Delete “${page.title}”? This can't be undone.`)) return;
  if (nb.pending && nb.pending.id === page.id) { nb.pending = null; clearTimeout(nb.timer); }
  queue = queue.then(async () => {
    try {
      await api.deletePage(page.id);
      nb.pages.splice(nb.pages.indexOf(page), 1);
      if (nb.openId === page.id) {
        nb.openId = nbSorted()[0]?.id || null;
        nb.status = '';
        renderJournal(true);
        if (nbPage()) focusBodyEnd(); else $('#nbBlankNew').focus();
      } else renderJournal();
      toast(`Tore out “${page.title}”`);
    } catch (e) { toast(e.message); }
  });
}

function wireJournal() {
  const dlg = $('#journal');
  $('#journalBtn').addEventListener('click', openJournal);
  $('#nbCloseBtn').addEventListener('click', () => dlg.close());
  dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg.close(); }); // backdrop
  dlg.addEventListener('close', () => { flushJournal(); hideNewPageInput(); });
  $('#nbNewBtn').addEventListener('click', () => ($('#nbNewForm').hidden ? showNewPageInput() : hideNewPageInput()));
  $('#nbBlankNew').addEventListener('click', showNewPageInput);
  $('#nbNewForm').addEventListener('submit', (e) => { e.preventDefault(); createPage(); });
  $('#nbNewName').addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); hideNewPageInput(); }
  });
  $('#nbNewName').addEventListener('blur', () => { if (!$('#nbNewName').value.trim()) hideNewPageInput(); });
  $('#nbList').addEventListener('click', (e) => {
    const b = e.target.closest('[data-page]');
    if (b) selectPage(b.dataset.page);
  });
  $('#nbDeleteBtn').addEventListener('click', deletePage);
  $('#nbBody').addEventListener('input', (e) => journalBodyEdited(e.target));
  $('#nbBody').addEventListener('scroll', (e) => { $('#nbMarks').scrollTop = e.target.scrollTop; });
  $('#nbBody').addEventListener('keydown', (e) => {
    if (e.altKey && !e.metaKey && !e.ctrlKey && e.code === 'KeyH') { e.preventDefault(); toggleHighlight(); }
  });
  $('#nbHighlightBtn').addEventListener('mousedown', (e) => e.preventDefault()); // keep the text selected
  $('#nbHighlightBtn').addEventListener('click', toggleHighlight);
  document.addEventListener('selectionchange', () => { if (dlg.open) syncHighlightBtn(); });
  new ResizeObserver(() => { if (dlg.open) renderHighlights(); }).observe($('#nbBody'));
  $('#nbTitle').addEventListener('input', (e) => {
    const title = nbClean(e.target.value);
    if (title) journalEdited({ title }); // an empty name isn't saved; blur puts the old one back
  });
  $('#nbTitle').addEventListener('blur', (e) => { const pg = nbPage(); if (pg && !nbClean(e.target.value)) e.target.value = pg.title; });
  $('#nbTitle').addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); focusBodyEnd(); }
  });
  dlg.addEventListener('keydown', (e) => {
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') { e.preventDefault(); flushJournal(); }
  });
  window.addEventListener('pagehide', flushJournalOnLeave);
  // keep the binder's "5m ago" fresh while it's open
  setInterval(() => { if (dlg.open) renderJournal(); }, 60000);
}

// ============================================================
//  Wiring
// ============================================================
function wire() {
  wireJournal();
  ['pointerdown', 'keydown'].forEach((ev) => window.addEventListener(ev, unlockAudio, { once: true, capture: true }));
  $('#groveBtn').addEventListener('click', () => (groveOpen ? leaveGrove() : openGrove()));
  $('#grovePick').addEventListener('click', (e) => {
    const b = e.target.closest('[data-pick]');
    if (!b) return;
    $('#grovePick').querySelectorAll('[data-pick]').forEach((x) => { x.disabled = true; });
    pickToken(b.dataset.pick, Number(b.dataset.slot));
  });

  // the campfire: spend tokens on hours of time
  $('#campfireArt').innerHTML = CAMPFIRE_SVG;
  $('#spendConfirmArt').innerHTML = CAMPFIRE_SVG;
  $('#campfireBtn').addEventListener('click', openSpend);
  $('#groveFires').addEventListener('click', (e) => {
    const b = e.target.closest('[data-fire-pause]');
    if (!b || b.disabled) return;
    b.disabled = true;
    toggleFirePause(b.dataset.firePause, b.dataset.paused !== 'true');
  });
  const spendDlg = $('#spendSheet');
  $('#spendForm').addEventListener('submit', (e) => { e.preventDefault(); submitSpend(); });
  spendDlg.querySelector('[data-close]').addEventListener('click', () => spendDlg.close());
  spendDlg.addEventListener('click', (e) => { if (e.target === spendDlg) spendDlg.close(); }); // backdrop
  $('#spendBack').addEventListener('click', () => {
    if (!spendDraft.confirming) { spendDlg.close(); return; }
    spendDraft.confirming = false;
    renderSpend();
  });
  $('#spendTypes').addEventListener('click', (e) => {
    const b = e.target.closest('[data-spend-type]');
    if (!b || b.disabled) return;
    spendDraft.type = b.dataset.spendType;
    $('#spendError').textContent = '';
    renderSpend();
    $(`#spendTypes [data-spend-type="${spendDraft.type}"]`)?.focus();
  });
  const stepSpend = (by) => {
    spendDraft.count = (Number.isInteger(Number($('#spendCount').value)) ? Number($('#spendCount').value) : spendDraft.count) + by;
    $('#spendCount').value = '';
    $('#spendError').textContent = '';
    $('#spendCount').blur();
    renderSpend();
  };
  $('#spendLess').addEventListener('click', () => stepSpend(-1));
  $('#spendMore').addEventListener('click', () => stepSpend(1));
  $('#spendCount').addEventListener('input', () => {
    const n = Number($('#spendCount').value);
    if (Number.isInteger(n) && n >= 1) { spendDraft.count = n; renderSpend(); }
  });
  $('#spendCount').addEventListener('change', () => { $('#spendCount').blur(); renderSpend(); });
  wireClearing();
  wireToday();
  // todos: the wooden sign opens the list; tick, untick, remove, add
  $('#todoBtn').addEventListener('click', () => (todoOpen ? leaveTodos() : openTodoView()));
  $('#todoForm').addEventListener('submit', (e) => { e.preventDefault(); addTodo(); });
  $('#todoName').addEventListener('keydown', (e) => {
    // Escape clears what you were typing first, then (from the document handler) leaves the view
    if (e.key === 'Escape' && e.target.value) { e.preventDefault(); e.stopPropagation(); e.target.value = ''; }
  });
  $('#todoWorth').addEventListener('click', (e) => {
    const b = e.target.closest('[data-worth]');
    if (!b) return;
    todoDraftWorth = Number(b.dataset.worth);
    $('#todoWorth').querySelectorAll('[data-worth]').forEach((x) => x.setAttribute('aria-checked', String(x === b)));
    $('#todoName').focus();
  });
  $('#todoView').addEventListener('click', (e) => {
    const li = e.target.closest('[data-todo]');
    if (!li || li.matches('.ticking, .unticking')) return;
    const chip = e.target.closest('[data-edit-worth]');
    if (chip) {
      // pick a new worth in the open edit box; it saves with the name (Enter or clicking away)
      todoEditWorth = Number(chip.dataset.editWorth);
      li.querySelectorAll('[data-edit-worth]').forEach((x) => x.setAttribute('aria-checked', String(x === chip)));
      li.querySelector('.todo-edit-input')?.focus();
    } else if (e.target.closest('[data-edit-todo]')) startTodoEdit(li.dataset.todo);
    else if (e.target.closest('[data-remove-todo]')) removeTodo(li.dataset.todo);
    else if (e.target.closest('.todo-tick')) tickTodo(li.dataset.todo);
  });
  // hold an open todo to drag it up or down the list (a click still ticks it)
  $('#todoList').addEventListener('pointerdown', (e) => {
    const li = e.target.closest('[data-todo]');
    if (!li || li.matches('.editing, .ticking') || e.target.closest('.todo-actions, .todo-worth-tag')) return;
    armHold(e, li, () => [...$('#todoList').children], (to) => dropTodo(li.dataset.todo, to));
  });
  // the ✎ edit box: the worth chips keep focus in the name input, so picking one doesn't save and close
  $('#todoView').addEventListener('mousedown', (e) => {
    if (e.target.closest('[data-edit-worth]')) e.preventDefault();
  });
  $('#todoView').addEventListener('submit', (e) => {
    if (!e.target.matches('.todo-edit')) return;
    e.preventDefault();
    finishTodoEdit(true);
  });
  $('#todoView').addEventListener('keydown', (e) => {
    if (!e.target.matches('.todo-edit-input') || e.key !== 'Escape') return;
    e.preventDefault();
    e.stopPropagation(); // don't leave the view too
    finishTodoEdit(false);
  });
  $('#todoView').addEventListener('focusout', (e) => {
    if (e.target.matches('.todo-edit-input') && e.target.isConnected) finishTodoEdit(true);
  });
  $('#plantBtn').addEventListener('click', openPlantView);
  $('#plantBack').addEventListener('click', leavePlantView);
  $('#emptyForm').addEventListener('submit', (e) => { e.preventDefault(); plant($('#emptyName')); });
  $('.kind-cards').addEventListener('click', (e) => {
    const b = e.target.closest('[data-kind]');
    if (!b) return;
    setPlantKind(b.dataset.kind);
    $('#emptyName').focus();
  });

  // routine editor
  const dlg = $('#sheet');
  $('#sheetForm').addEventListener('submit', (e) => { e.preventDefault(); saveSheet(); });
  $('#sheetForm').addEventListener('keydown', onSheetKeydown);
  $('#sheetForm').addEventListener('input', () => { setSheetError(''); updateSheetTotal(); });
  $('#sheetAddRow').addEventListener('click', () => addRow());
  $('#sheetSplit').addEventListener('click', splitEvenly);
  $('#sheetDelete').addEventListener('click', deleteRoutine);
  dlg.querySelectorAll('[data-close]').forEach((b) => b.addEventListener('click', () => dlg.close()));
  $('#sheetRows').addEventListener('click', (e) => {
    const row = e.target.closest('.te-remove')?.closest('.te-row');
    if (!row) return;
    if ($('#sheetRows').children.length > 1) row.remove();
    else { row.querySelectorAll('input').forEach((i) => { i.value = ''; }); delete row.dataset.id; } // keep one row to type into
    updateSheetTotal();
  });
  $('#editStagesBtn').addEventListener('click', () => { const p = active(); if (isJourney(p)) openSheet('journey', { item: p }); });

  // journey stages: click a row to pick it, drag its bar to fill it
  const legs = $('#legs');
  let legDrag = null; // { id, bar, row, v } while dragging a stage bar
  const previewLeg = (x) => {
    const r = legDrag.bar.getBoundingClientRect();
    legDrag.v = clamp(Math.round(((x - r.left) / r.width) * 100), 0, 100);
    legDrag.bar.firstElementChild.style.cssText = legFillStyle(legDrag.v);
    legDrag.row.querySelector('.leg-pct').textContent = `${legDrag.v}%`;
  };
  legs.addEventListener('pointerdown', (e) => {
    const p = active();
    if (!isJourney(p) || e.button !== 0 || p.archived) return;
    // a task or smaller task: hold it to drag it up or down its list (a click still ticks / expands it)
    const line = e.target.closest('.stask-line');
    if (line) {
      if (line.classList.contains('new') || e.target.closest('.stask-actions')) return; // input boxes, ✎ × ↑ ↓
      const sid = line.closest('.stasks').dataset.stage;
      const tid = line.closest('.stask').dataset.task;
      const uid = line.dataset.sub;
      const el = uid ? line : line.closest('.stask');
      const sel = uid ? ':scope > .stask-line.sub[data-sub]' : ':scope > .stask';
      armHold(e, el, () => [...el.parentElement.querySelectorAll(sel)], (to) => dropTask(sid, tid, uid, to));
      return;
    }
    const row = e.target.closest('.leg');
    if (!row || e.target.closest('.leg-add, .leg-moves')) return; // ＋ and ↑/↓ are handled on click
    const bar = e.target.closest('.leg-bar');
    const stage = p.stages.find((s) => s.id === row.dataset.stage);
    // anywhere but a hand-filled bar: a click picks the stage (see the click handler), a hold drags it
    // up or down (its open task list folds away while it moves)
    if (!bar || stageHasTasks(stage)) {
      const sid = row.dataset.stage;
      armHold(e, row, () => [...legs.querySelectorAll(':scope > .leg')], (to) => dropStage(sid, to),
        () => legs.classList.add('moving-stages'));
      return;
    }
    cancelHold();
    e.preventDefault();
    stagePick.set(p.id, row.dataset.stage);
    legs.querySelectorAll('.leg').forEach((el) => el.classList.toggle('selected', el === row));
    bar.setPointerCapture(e.pointerId);
    legDrag = { id: row.dataset.stage, bar, row, v: 0 };
    previewLeg(e.clientX);
  });
  legs.addEventListener('pointermove', (e) => { if (legDrag) previewLeg(e.clientX); });
  legs.addEventListener('pointerup', () => {
    if (!legDrag) return;
    const { id, v } = legDrag;
    legDrag = null;
    commitStage(v, id);
  });
  legs.addEventListener('pointercancel', () => { if (legDrag) { legDrag = null; renderLegs(active()); } });

  // stage tasks: ＋ opens the "new task" box, chips tick/untick, × removes
  legs.addEventListener('click', (e) => {
    const p = active();
    if (!isJourney(p)) return;
    // clicking a stage row picks it (and opens/closes its tasks); archived journeys can be browsed this way.
    // A hand-filled bar is filled by pressing / dragging it instead (pointerdown above).
    const row = e.target.closest('.leg');
    if (row && !e.target.closest('.leg-add, .leg-moves')) {
      const stage = p.stages.find((s) => s.id === row.dataset.stage);
      if (p.archived || !e.target.closest('.leg-bar') || stageHasTasks(stage)) pickStage(p, row.dataset.stage);
      return;
    }
    // expanding a task works on archived journeys too (read-only browsing)
    const auto = e.target.closest('.stask-toggle.auto');
    if (auto) { toggleExpanded(p, auto.closest('.stasks').dataset.stage, auto.closest('.stask').dataset.task); return; }
    if (p.archived) return;
    const add = e.target.closest('.leg-add');
    if (add) { openTaskInput(p, add.closest('.leg').dataset.stage); return; }
    const moveStage = e.target.closest('[data-move-stage]');
    if (moveStage) { reorderStage(moveStage.closest('.leg').dataset.stage, Number(moveStage.dataset.moveStage)); return; }
    if (e.target.closest('.leg-moves')) return; // the hidden gap beside a first/last arrow
    const sid = e.target.closest('.stasks')?.dataset.stage;
    const tid = e.target.closest('.stask')?.dataset.task;
    if (!sid || !tid) return;
    const uid = e.target.closest('[data-sub]')?.dataset.sub;
    const move = e.target.closest('[data-move]');
    if (move) moveTask(sid, tid, uid, Number(move.dataset.move));
    else if (e.target.closest('[data-edit]')) openTaskEdit(p, sid, tid, uid);
    else if (e.target.closest('[data-add-sub]')) openSubInput(p, sid, tid);
    else if (e.target.closest('[data-remove-sub]')) removeSubtask(sid, tid, uid);
    else if (e.target.closest('[data-remove-task]')) removeStageTask(sid, tid);
    else if (e.target.closest('.stask-toggle')) {
      if (uid) toggleSubtask(sid, tid, uid); else toggleStageTask(sid, tid);
    }
  });
  legs.addEventListener('submit', (e) => {
    if (!e.target.matches('.stask-add')) return;
    e.preventDefault();
    const edit = e.target.querySelector('.stask-edit-input');
    if (edit) { finishTaskEdit(edit, true); return; }
    const input = e.target.querySelector('.stask-input');
    if (input.dataset.for) addSubtask(input); else addStageTask(input);
  });
  legs.addEventListener('input', (e) => { if (e.target.matches('.stask-input, .stask-edit-input')) growTaskInput(e.target); });
  legs.addEventListener('focusout', (e) => {
    if (!e.target.matches('.stask-edit-input') || legsRendering) return;
    const input = e.target;
    afterPointer(() => finishTaskEdit(input, true)); // clicking away saves, like the tracker name
  });
  legs.addEventListener('keydown', (e) => {
    if (e.target.matches('.stask-edit-input')) {
      if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); finishTaskEdit(e.target, true); }
      else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); finishTaskEdit(e.target, false); }
      return;
    }
    if (!e.target.matches('.stask-input')) return;
    if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); e.target.form.requestSubmit(); return; }
    if (e.key !== 'Escape') return;
    if (e.target.dataset.for) addingSubFor = null; else addingTaskFor = null;
    renderLegs(active());
  });
  $('.scroll-cue').addEventListener('click', (e) => { e.preventDefault(); $('#trail').scrollIntoView({ behavior: 'smooth' }); });
  $('#renameBtn').addEventListener('click', startRename);
  $('#pname').addEventListener('dblclick', startRename);
  $('#deleteBtn').addEventListener('click', deleteProject);
  $('#archiveToggleBtn').addEventListener('click', () => setArchived(!active()?.archived));

  // routines: tasks, finish buttons, menus
  $('#tasks').addEventListener('click', (e) => {
    const b = e.target.closest('.task');
    if (b && !b.disabled) toggleTask(b.dataset.task);
  });
  $('#finish').addEventListener('click', (e) => {
    const action = e.target.closest('[data-action]')?.dataset.action;
    if (action === 'archive') setArchived(true);
    if (action === 'restore') setArchived(false);
  });
  $('#journeysBtn').addEventListener('click', (e) => { e.stopPropagation(); toggleMenu('#journeysBtn', '#journeysMenu', renderJourneysMenu); });
  $('#journeysMenu').addEventListener('click', (e) => {
    if (e.target.closest('[data-new-journey]')) { openPlantView(); setPlantKind('journey'); return; }
    const b = e.target.closest('[data-project]');
    if (!b) return;
    closeMenus();
    if (b.dataset.project !== state.activeId) setActive(b.dataset.project);
  });
  // hold a journey or routine in its menu to drag it up or down (a click still opens it)
  $('#journeysMenu').addEventListener('pointerdown', (e) => {
    const row = e.target.closest('[data-project]');
    if (row) armHold(e, row, () => [...$('#journeysMenu').querySelectorAll('[data-project]')], (to) => dropJourney(row.dataset.project, to));
  });
  $('#routinesMenu').addEventListener('pointerdown', (e) => {
    const item = e.target.closest('[data-template]'); // not the ✎ beside it
    if (item) armHold(e, item.closest('.menu-row'), () => [...$('#routinesMenu').querySelectorAll('.menu-row')], (to) => dropRoutine(item.dataset.template, to));
  });
  $('#routinesBtn').addEventListener('click', (e) => { e.stopPropagation(); toggleMenu('#routinesBtn', '#routinesMenu', renderRoutinesMenu); });
  $('#archiveBtn').addEventListener('click', (e) => { e.stopPropagation(); toggleMenu('#archiveBtn', '#archiveMenu', renderArchiveMenu); });
  $('#routinesMenu').addEventListener('click', (e) => {
    const edit = e.target.closest('[data-edit-template]');
    if (edit) { openSheet('routine', { item: state.templates.find((t) => t.id === edit.dataset.editTemplate) }); return; }
    if (e.target.closest('[data-new-routine]')) { openSheet('routine'); return; }
    const b = e.target.closest('[data-template]');
    if (b) startRoutine(b.dataset.template);
  });
  $('#archiveMenu').addEventListener('click', (e) => {
    const b = e.target.closest('[data-project]');
    if (b) { closeMenus(); setActive(b.dataset.project); }
  });
  document.addEventListener('click', (e) => { if (!e.target.closest('.menu-wrap')) closeMenus(); });
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    const menuOpen = !$('#journeysMenu').hidden || !$('#routinesMenu').hidden || !$('#archiveMenu').hidden;
    closeMenus();
    // Escape in the plant view goes back to the tracker you came from (the dialog handles its own Escape)
    if (menuOpen || $('#sheet').open || $('#spendSheet').open || $('#journal').open) return;
    if (todayOpen) return; // Today is home: Esc only clears the quick-add box (its own handler)
    if (groveOpen) leaveGrove();
    else if (todoOpen) leaveTodos();
    else if (clearingOpen) {
      // the open card closes first, then the view
      if (areaOpenId) { areaOpenId = null; areaEditing = false; renderClearing(true); } else leaveClearing();
    } else if (!active()) leavePlantView();
  });

  // keyboard: ← → nudge (the selected stage on a journey), Shift for 5; ↑ ↓ pick a stage
  window.addEventListener('keydown', (e) => {
    const t = e.target;
    if (t.matches?.('input, textarea, [contenteditable="true"]') || !canFill() || $('#sheet').open || $('#spendSheet').open || $('#journal').open) return;
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
      e.preventDefault();
      nudge((e.shiftKey ? 5 : 1) * (e.key === 'ArrowRight' ? 1 : -1));
    } else if (isJourney(active()) && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
      e.preventDefault();
      moveStage(e.key === 'ArrowDown' ? 1 : -1);
    }
  });

  // keep relative times fresh
  setInterval(() => {
    if (active()) { renderLog(active()); if (active().bonusBy) renderTasks(active()); } else if (groveOpen) renderGroveTrail(); else if (todoOpen && !todoEditing) renderTodos();
    else if (clearingOpen) renderClearing();
    // plants get thirsty as time passes (the 💧 count), the day turns over (Today's plan and routines)
    if (state.areas.length || todayOpen || state.plan.date !== todayKey()) renderTabs();
  }, 60000);
  window.addEventListener('hashchange', () => {
    const id = location.hash.slice(1);
    if (id === TODAY || !id) { if (!todayOpen) openToday(); return; }
    if (id === 'grove') { if (!groveOpen) openGrove(); return; }
    if (id === 'todos') { if (!todoOpen) openTodoView(); return; }
    if (id === 'clearing') { if (!clearingOpen) openClearing(); return; }
    if (id && id !== state.activeId && state.projects.some((p) => p.id === id)) setActive(id);
  });
}

async function init() {
  buildForest();
  startSky();
  flask = new Flask();
  flask.onLand = () => sparks(flask.fillX(1) - 10, flask.padTop - 8, 8);
  wire();
  setPlantKind('journey');
  try {
    const [projects, grove, todos, areas, plan] = await Promise.all([api.list(), api.grove(), api.todos(), api.areas(), api.plan(todayKey())]);
    state.projects = projects;
    state.grove = grove;
    state.todos = todos;
    state.areas = areas;
    state.plan = plan;
  } catch (e) {
    toast(`Couldn't load trackers: ${e.message}`);
  }
  await refreshTemplates();
  const fromHash = location.hash.slice(1);
  if (fromHash === 'grove') { openGrove(); return; }
  if (fromHash === 'todos') { openTodoView(); return; }
  if (fromHash === 'clearing') { openClearing(); return; }
  const tracker = state.projects.find((p) => p.id === fromHash);
  if (tracker) { setActive(tracker.id); return; }
  openToday(); // the home view: no hash, #today, or a tracker that's gone
}

init();
