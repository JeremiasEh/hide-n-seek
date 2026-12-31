// First-visit onboarding: five short steps on top of the login screen, each with its own small looping scene.
import { VISION, SPEED, NOISE_BASE, NOISE_INTERVAL, RIPPLE_TTL, HEARTBEAT, ITEMS, BARRICADE } from '/shared/constants.js';
import { drawAvatar } from './faces.js';

const $ = (id) => document.getElementById(id);
const DONE_KEY = 'hush_onboarding_done';
function isDone() {
  try { return localStorage.getItem(DONE_KEY) === '1'; } catch { return false; }
}
function markDone() {
  try { localStorage.setItem(DONE_KEY, '1'); } catch {}
}

// ---------------- drawing kit ----------------
// Scenes are drawn in units of a 320 × 180 picture. They only resemble the match (client/render.js).
const W = 320, H = 180;
const R = 10; // avatar radius
const BG = '5,6,10';
const HIDER = '124,196,255', SEEKER = '255,209,102', HEART = '255,80,110', STEP = '230,235,255', WOOD = '214,160,100';
const TAU = Math.PI * 2;
const LOOK = { seeker: ['#ffa94d', 'evil'], a: ['#4dabf7'], b: ['#69db7c'], c: ['#da77f2'] };

const mix = (a, b, k) => a + (b - a) * k;
const ramp = (t, from, to) => Math.max(0, Math.min(1, (t - from) / (to - from)));

// Position on a path of [time, x, y] points, and the direction of the latest movement.
function along(t, pts) {
  let i = 0;
  while (i < pts.length - 2 && t >= pts[i + 1][0]) i++;
  const [t0, x0, y0] = pts[i], [t1, x1, y1] = pts[i + 1];
  const k = ramp(t, t0, t1);
  const moves = (j) => pts[j][1] !== pts[j + 1][1] || pts[j][2] !== pts[j + 1][2];
  let j = i;
  while (j > 0 && !moves(j)) j--;
  while (j < pts.length - 2 && !moves(j)) j++;
  return { x: mix(x0, x1, k), y: mix(y0, y1, k), aim: Math.atan2(pts[j + 1][2] - pts[j][2], pts[j + 1][1] - pts[j][1]) };
}

function circle(g, x, y, r) {
  g.beginPath();
  g.arc(x, y, r, 0, TAU);
}

function floor(g) {
  g.fillStyle = `rgb(${BG})`;
  g.fillRect(0, 0, W, H);
  g.fillStyle = 'rgba(115,88,57,.16)';
  for (let y = 0; y < H; y += 20) {
    for (let x = (y / 20) % 2 ? 0 : 20; x < W; x += 40) g.fillRect(x, y, 20, 20);
  }
}

function wall(g, x, y, w, h) {
  g.fillStyle = '#30343f';
  g.fillRect(x, y, w, h);
}

function conePath(g, s, range) {
  g.beginPath();
  g.moveTo(s.x, s.y);
  g.arc(s.x, s.y, range, s.aim - VISION.coneHalfAngle, s.aim + VISION.coneHalfAngle);
  g.closePath();
}

function flashlight(g, s, range) {
  const grd = g.createRadialGradient(s.x, s.y, 0, s.x, s.y, range);
  grd.addColorStop(0, 'rgba(255,240,190,.6)');
  grd.addColorStop(1, 'rgba(255,240,190,.08)');
  g.fillStyle = grd;
  conePath(g, s, range);
  g.fill();
}

function avatar(g, p, look, face, role, r = R) {
  const col = role === 'seeker' ? SEEKER : HIDER;
  if (role === 'seeker') {
    g.fillStyle = `rgba(${SEEKER},.25)`;
    circle(g, p.x, p.y, r * 1.6);
    g.fill();
  }
  drawAvatar(g, p.x, p.y, r, look[0], face);
  g.strokeStyle = `rgb(${col})`;
  g.lineWidth = r * 0.18;
  circle(g, p.x, p.y, r);
  g.stroke();
}
const seeker = (g, p, look = LOOK.seeker, face = 'evil', r = R) => avatar(g, p, look, face, 'seeker', r);
const hider = (g, p, look, face, r = R) => avatar(g, p, look, face, 'hider', r);

// Someone in the dark: only the player looking at the onboarding knows they are there.
function ghost(g, p) {
  g.strokeStyle = `rgba(${HIDER},.4)`;
  g.lineWidth = 1.2;
  g.setLineDash([3, 3]);
  circle(g, p.x, p.y, R);
  g.stroke();
  g.setLineDash([]);
}

function ripple(g, x, y, radius, age, col = STEP, width = 1.8) {
  if (age < 0 || age >= RIPPLE_TTL) return;
  const k = age / RIPPLE_TTL;
  g.strokeStyle = `rgba(${col},${(1 - k) * 0.9})`;
  g.lineWidth = width;
  circle(g, x, y, radius * (0.25 + 0.75 * Math.sqrt(k)));
  g.stroke();
}

function heart(g, x, y, s) {
  g.fillStyle = `rgb(${HEART})`;
  g.beginPath();
  g.moveTo(x, y + s * 0.9);
  g.bezierCurveTo(x - s * 1.3, y + s * 0.1, x - s * 0.7, y - s * 0.9, x, y - s * 0.25);
  g.bezierCurveTo(x + s * 0.7, y - s * 0.9, x + s * 1.3, y + s * 0.1, x, y + s * 0.9);
  g.fill();
}

function label(g, text, x, y, size, color) {
  g.font = `700 ${size}px system-ui, sans-serif`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillStyle = color;
  g.fillText(text, x, y);
}

function keycap(g, text, x, y, w = 22, pressed = false) {
  g.fillStyle = pressed ? `rgb(${SEEKER})` : '#1b2130';
  g.strokeStyle = pressed ? `rgb(${SEEKER})` : '#4a536a';
  g.lineWidth = 1.2;
  g.beginPath();
  g.roundRect(x - w / 2, y - 10, w, 20, 4);
  g.fill();
  g.stroke();
  label(g, text, x, y + 0.5, 12, pressed ? '#1a1405' : '#e8ebf2');
}

function pad(g, x, y, icon) {
  const grd = g.createRadialGradient(x, y, 0, x, y, 20);
  grd.addColorStop(0, `rgba(${HIDER},${icon ? 0.45 : 0.1})`);
  grd.addColorStop(1, `rgba(${HIDER},0)`);
  g.fillStyle = grd;
  circle(g, x, y, 20);
  g.fill();
  g.strokeStyle = `rgba(${HIDER},${icon ? 0.9 : 0.35})`;
  g.lineWidth = 1.6;
  circle(g, x, y, 13);
  g.stroke();
  if (icon) label(g, icon, x, y + 1, 14, '#fff');
}

function barricade(g, x, y, s) {
  g.fillStyle = '#3b2a1a';
  g.fillRect(x, y, s, s);
  g.fillStyle = '#8a5a2e';
  for (let i = 0; i < 3; i++) g.fillRect(x + s * 0.06, y + s * (0.1 + i * 0.3), s * 0.88, s * 0.2);
  g.strokeStyle = '#5e3b1c';
  g.lineWidth = s * 0.08;
  g.beginPath();
  g.moveTo(x + s * 0.12, y + s * 0.12);
  g.lineTo(x + s * 0.88, y + s * 0.88);
  g.stroke();
}

// Dips to dark where the loop starts over.
function fade(g, t, len) {
  const a = 1 - Math.min(ramp(t, 0, 0.35), ramp(len - t, 0, 0.35));
  if (!a) return;
  g.fillStyle = `rgba(${BG},${a})`;
  g.fillRect(0, 0, W, H);
}

// ---------------- scenes ----------------
// A flashlight sweeps through a dark room. Whoever it misses stays an outline.
function drawIdea(g, t, len) {
  const s = { x: 80, y: 90, aim: -Math.cos((t / len) * TAU) * 0.8 };
  const range = 200;
  const hiders = [[{ x: 185, y: 30 }, LOOK.a], [{ x: 262, y: 90 }, LOOK.b], [{ x: 190, y: 153 }, LOOK.c]];
  floor(g);
  for (const [p] of hiders) ghost(g, p);
  flashlight(g, s, range);
  g.save();
  conePath(g, s, range);
  g.clip();
  for (const [p, look] of hiders) hider(g, p, look, 'shock');
  g.restore();
  seeker(g, s);
}

// Three hiders side by side: walking, sneaking and sprinting, at the speeds and loudness of the game.
const LANES = [
  { key: 'WASD', mode: 'walk', y: 34, look: LOOK.a, face: 'happy' },
  { key: 'Shift', mode: 'sneak', y: 90, look: LOOK.b, face: 'smug' },
  { key: 'Space', mode: 'sprint', y: 146, look: LOOK.c, face: 'nervous' },
];
function drawNoise(g, t, len) {
  const tile = 9;
  const xAt = (mode, at) => 76 + SPEED[mode] * tile * at;
  floor(g);
  const s = { x: 296, y: 76 };
  s.aim = Math.atan2(LANES[2].y - s.y, xAt('sprint', t) - s.x);
  flashlight(g, s, 80);
  for (const { key, mode, y, look, face } of LANES) {
    for (let at = 0.3; at <= t && NOISE_BASE[mode] > 0; at += NOISE_INTERVAL) {
      ripple(g, xAt(mode, at), y, NOISE_BASE[mode] * tile, t - at);
    }
    hider(g, { x: xAt(mode, t), y }, look, face);
    keycap(g, key, 32, y, 48);
  }
  seeker(g, s);
  if (t > 0.5) label(g, '!', s.x, s.y - 25, 18, `rgb(${SEEKER})`);
  fade(g, t, len);
}

// The seconds in one spot run up (sped up); then the heartbeat gives the hider away.
function drawHeartbeat(g, t, len) {
  const h = { x: 105, y: 104 };
  const full = 3.2;
  const k = ramp(t, 0, full);
  const s = along(t, [[0, 285, 40], [full + 0.6, 285, 40], [7.2, 205, 76], [len, 205, 76]]);
  s.aim = mix(1.2, Math.atan2(h.y - s.y, h.x - s.x), ramp(t, full + 0.1, full + 0.7));
  floor(g);
  flashlight(g, s, 115);
  for (let at = full; at < len; at += 1.6) ripple(g, h.x, h.y, HEARTBEAT.radius * 17, t - at, HEART, 3);
  hider(g, h, LOOK.a, k < 1 ? 'sleepy' : 'shock');
  g.strokeStyle = `rgb(${k < 1 ? HIDER : HEART})`;
  g.lineWidth = 3;
  g.beginPath();
  g.arc(h.x, h.y, 17, -TAU / 4, -TAU / 4 + TAU * k);
  g.stroke();
  label(g, `${Math.floor(HEARTBEAT.stillAfter * k)} s`, h.x, h.y + 32, 14, '#e8ebf2');
  if (k === 1) heart(g, h.x, h.y - 32, 9 + 2.5 * Math.max(0, Math.cos(((t - full) / 0.8) * TAU)));
  seeker(g, s);
  fade(g, t, len);
}

// Pick up an item, use it with E, slip through the doorway and block it with Q.
function drawTools(g, t, len) {
  const door = { x: 190, y: 77, s: 26 };
  const picked = 1.2, used = 3.1, built = 5.4;
  const h = along(t, [[0, 18, 134], [picked, 62, 134], [1.5, 62, 134], [2.8, 135, 90], [3.4, 135, 90], [5, 252, 90], [len, 252, 90]]);
  const s = along(t, [[0, -110, 90], [4, -110, 90], [7, 174, 90], [len, 174, 90]]);
  floor(g);
  wall(g, door.x, 0, door.s, door.y);
  wall(g, door.x, door.y + door.s, door.s, H);
  pad(g, 62, 134, t < picked ? ITEMS.smoke.icon : '');
  pad(g, 62, 34, ITEMS.softshoes.icon);
  g.save();
  g.beginPath();
  g.rect(0, 0, s.x < 100 ? 88 : door.x, H); // the smoke, then the barricade stop the light
  g.clip();
  flashlight(g, s, 90);
  g.restore();
  if (t >= built) {
    barricade(g, door.x, door.y, door.s);
    ripple(g, door.x + door.s / 2, door.y + door.s / 2, BARRICADE.buildNoise * 13, t - built, WOOD);
  }
  hider(g, h, LOOK.a, t < built ? 'happy' : 'cool');
  if (t >= picked && t < used) label(g, ITEMS.smoke.icon, h.x, h.y - 20, 14, '#fff');
  seeker(g, s, LOOK.seeker, t < 7 ? 'evil' : 'mad');
  if (t >= used) {
    const k = ramp(t, used, used + 0.4);
    g.fillStyle = `rgba(190,195,205,${0.6 * k})`;
    g.beginPath();
    for (const [dx, dy, r] of [[-14, 4, 18], [12, 6, 19], [0, -9, 20]]) {
      g.moveTo(88 + (dx + r) * k, 90 + dy * k);
      g.arc(88 + dx * k, 90 + dy * k, r * k, 0, TAU);
    }
    g.fill();
  }
  if (t > used - 0.4) keycap(g, 'E', 135, 60, 22, t >= used && t < used + 0.4);
  if (t > built - 0.4) keycap(g, 'Q', 252, 60, 22, t >= built && t < built + 0.4);
  fade(g, t, len);
}

// Left: everyone is caught. Right: one hider is still free when the timer runs out.
function drawWinning(g, t, len) {
  const caught = (at, p, look) => {
    if (t < at) return hider(g, p, look, 'nervous');
    ripple(g, p.x, p.y, 30, t - at, SEEKER);
    seeker(g, p, look);
  };
  const first = 1.8, second = 3.9, end = 6.4;
  floor(g);

  const s1 = along(t, [[0, 22, 72], [0.5, 22, 72], [first, 58, 56], [2.4, 58, 56], [second, 94, 92], [len, 94, 92]]);
  const h1 = along(t, [[0, 76, 48], [2.4, 76, 48], [second, 124, 66], [len, 124, 66]]);
  const h2 = { x: 116, y: 94, aim: 0 };
  if (t < second) flashlight(g, s1, 40);
  if (t >= first && t < second) flashlight(g, h1, 40);
  seeker(g, s1);
  caught(first, h1, LOOK.b);
  caught(second, h2, LOOK.c);
  label(g, `${(t >= first) + (t >= second)} / 2`, 78, 16, 15, '#e8ebf2');
  if (t >= first) { // what being caught means
    hider(g, { x: 52, y: 131 }, LOOK.b, 'nervous', 8);
    label(g, '→', 77, 130, 16, '#e8ebf2');
    const c = { x: 102, y: 131, aim: 0 };
    flashlight(g, c, 32);
    seeker(g, c, LOOK.b, 'evil', 8);
  }
  if (t >= second + 0.5) label(g, 'Seekers win', 78, 163, 15, `rgb(${SEEKER})`);

  wall(g, 157, 0, 6, H);

  const s2 = along(t, [[0, 182, 78], [0.4, 182, 78], [2, 208, 62], [2.6, 208, 62], [5.8, 188, 112], [len, 188, 112]]);
  const h3 = along(t, [[0, 226, 52], [2.6, 226, 52], [5.6, 284, 46], [len, 284, 46]]);
  const free = { x: 284, y: 122 };
  if (t < end) {
    flashlight(g, s2, 40);
    if (t >= 2) flashlight(g, h3, 32);
  }
  seeker(g, s2);
  caught(2, h3, LOOK.c);
  const left = Math.ceil(8 * (1 - ramp(t, 0, end)));
  label(g, `0:0${left}`, 241, 16, 15, left ? '#e8ebf2' : '#ff6b6b');
  if (t >= end) {
    g.fillStyle = `rgba(${HIDER},.3)`;
    circle(g, free.x, free.y, 17 + 2 * Math.sin((t - end) * 6));
    g.fill();
    label(g, 'Hiders win', 241, 163, 15, `rgb(${HIDER})`);
  }
  hider(g, free, LOOK.a, t < end ? 'nervous' : 'grin');
  fade(g, t, len);
}

// len: seconds per loop; still: the moment shown with reduced motion.
const STEPS = [
  {
    title: 'Hide in the dark', draw: drawIdea, len: 6, still: 0,
    text: '<b>Hiders</b> are invisible in the dark. <b>Seekers</b> only see what their flashlight shows.',
  },
  {
    title: 'Every step makes noise', draw: drawNoise, len: 4.4, still: 3.3,
    text: 'Steps make ripples the other side sees. <kbd>WASD</kbd> moves, <kbd>Shift</kbd> sneaks quietly, <kbd>Space</kbd> sprints loudly.',
  },
  {
    title: 'Keep moving', draw: drawHeartbeat, len: 8, still: 5.4,
    text: `Staying in one spot for ${HEARTBEAT.stillAfter} s makes your <b>heartbeat</b> visible to seekers.`,
  },
  {
    title: 'Use your tools', draw: drawTools, len: 9, still: 7.6,
    text: 'Pick up items from glowing pads and use them with <kbd>E</kbd>. Hiders block doorways with <kbd>Q</kbd>.',
  },
  {
    title: 'How to win', draw: drawWinning, len: 9.5, still: 8,
    text: 'Caught hiders become seekers. Seekers win if everyone is caught, hiders win if anyone survives the timer.',
  },
];

// ---------------- dialog ----------------
// Call once at page load. returning: this browser had a session, so its player knows the game already.
// behind: the screen under the dialog, which can't be used until the dialog closes.
export function startOnboarding({ returning, behind, onClose }) {
  if (returning) return markDone();
  if (isDone()) return;

  const box = $('onboarding'), canvas = $('onboarding-scene'), back = $('onboarding-back'), next = $('onboarding-next');
  const g = canvas.getContext('2d');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  let step = 0, raf = 0;

  // Draws the current step from its start: as a loop, or as one picture with reduced motion.
  function play() {
    cancelAnimationFrame(raf);
    const { draw, len, still } = STEPS[step];
    const paint = (t) => {
      g.setTransform(canvas.width / W, 0, 0, canvas.height / H, 0, 0);
      draw(g, t, len);
    };
    if (reduced.matches) return paint(still);
    let start = null;
    const frame = (now) => {
      start ??= now;
      paint(((now - start) / 1000) % len);
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
  }

  function go(to) {
    step = to;
    $('onboarding-name').textContent = STEPS[step].title;
    $('onboarding-text').innerHTML = STEPS[step].text;
    $('onboarding-pos').textContent = `${step + 1} / ${STEPS.length}`;
    next.textContent = step === STEPS.length - 1 ? "Let's play" : 'Next';
    if (step === 0 && document.activeElement === back) next.focus(); // a disabled button would lose the focus
    back.disabled = step === 0;
    play();
  }

  const onKey = (e) => { if (e.key === 'Escape') close(); };
  function close() {
    cancelAnimationFrame(raf);
    reduced.removeEventListener('change', play);
    document.removeEventListener('keydown', onKey);
    markDone();
    box.classList.add('hidden');
    behind.inert = false;
    onClose();
  }

  back.onclick = () => go(step - 1);
  next.onclick = () => (step === STEPS.length - 1 ? close() : go(step + 1));
  $('onboarding-skip').onclick = close;
  document.addEventListener('keydown', onKey);
  reduced.addEventListener('change', play);
  behind.inert = true;
  box.classList.remove('hidden');
  go(0);
  next.focus();
}
