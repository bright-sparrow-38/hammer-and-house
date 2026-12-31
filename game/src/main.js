// main.js — the shell: owns the one authoritative state, the clock and
// the mouse/keyboard, and routes button activations. Match flow lives
// in match-controller.js, ice in physics.js, scoring in rules.js, the
// opposing skip in ai.js and every pixel in the render modules.

import { SHEET, VIEW } from './config.js';
import { SHOT_TYPES } from './calls.js';
import { makePhysicsContext } from './physics.js';
import { newMatch } from './rules.js';
import { uiClick, unlockAudio } from './audio.js';
import { loadCareer } from './save.js';
import { dailyLabel, makeRng } from './rng.js';
import { drawScene } from './render.js';
import { createMatchController } from './match-controller.js';
import { stageShot } from './staging.js';
import { brushPlanById } from './sweeping-policy.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const statusEl = document.getElementById('status');
const params = new URLSearchParams(location.search);

const career = loadCareer();
const state = {
  screen: 'menu',
  phase: 'aim',
  career,
  selectedRival: Math.min(career.ladder, 3),
  dailyLabel: dailyLabel(),
  match: newMatch(0),
  stones: [],
  brushTrail: [],
  sweepers: [],
  shotType: 'draw',
  spin: 1,
  weight: 36,
  aimAngle: 0,
  preview: null,
  previewSwept: null,
  previewPlanned: null,
  brushPlan: brushPlanById('mid'),
  message: '',
  subMessage: '',
  banner: '',
  bannerUntil: 0,
  deliveredTeam: 0,
  deliveredStone: null,
  sweeping: false,
  sweepHeld: false,
  lastEnd: null,
  hit: [],
  rng: makeRng(Date.now() % 2147483647),
  aiTimer: 0,
  aiCall: null,
  aiCallType: null,
  aiSweepPlan: false,
  fgzSnapshot: null,
  opponentsBefore: 0,
  recorded: false,
  saveWarned: false,
  dailyKey: null,
  trailTimer: 0,
  time: 0,
  physics: makePhysicsContext(1), // the one ice-condition source
  telemetry: null,      // live speed / curl / travel while a stone runs
  shotReport: null,     // predicted vs actual, filled when a stone stops
  deliveryPlan: null,   // what the preview promised at release
  sweepSeconds: 0,
  collisionCount: 0,
};

function say(message, sub = '') {
  state.message = message;
  state.subMessage = sub;
  statusEl.textContent = message;
}

function banner(message, seconds = 2.6) {
  state.banner = message;
  state.bannerUntil = state.time + seconds;
}

const controller = createMatchController(state, { say, banner });
const {
  refreshPreview, cycleBrushPlan, startMatch, beginEnd, finishMatch,
  update, chooseShot, playerDeliver,
} = controller;

// Screenshot staging: ?shot=play|aim|takeout|clear replays fixed
// deliveries deterministically (see staging.js) and freezes the
// result; ?shot=codex still opens the codex over the aim frame.
const shotName = params.get('shot');
if (shotName) {
  Object.assign(state, stageShot(shotName));
  if (state.phase === 'aim' && state.screen === 'play') refreshPreview();
}

// ---- input --------------------------------------------------------------------

let viewScale = 1;
let viewOffset = { x: 0, y: 0 };
function resize() {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = Math.floor(innerWidth * dpr);
  canvas.height = Math.floor(innerHeight * dpr);
  viewScale = Math.min(innerWidth / VIEW.width, innerHeight / VIEW.height);
  viewOffset = {
    x: (innerWidth - VIEW.width * viewScale) / 2,
    y: (innerHeight - VIEW.height * viewScale) / 2,
  };
  ctx.setTransform(dpr * viewScale, 0, 0, dpr * viewScale,
    dpr * viewOffset.x, dpr * viewOffset.y);
}
addEventListener('resize', resize);
resize();

function toGame(event) {
  return {
    x: (event.clientX - viewOffset.x) / viewScale,
    y: (event.clientY - viewOffset.y) / viewScale,
  };
}

function hitAt(point) {
  for (let i = state.hit.length - 1; i >= 0; i--) {
    const h = state.hit[i];
    if (point.x >= h.x && point.x <= h.x + h.w &&
        point.y >= h.y && point.y <= h.y + h.h) return h;
  }
  return null;
}

let draggingWeight = false;

canvas.addEventListener('pointermove', (event) => {
  const p = toGame(event);
  if (draggingWeight) {
    const bar = state.hit.find((h) => h.id === 'weight');
    if (bar) {
      state.weight = Math.max(0, Math.min(100, ((p.x - bar.x) / bar.w) * 100));
      refreshPreview();
    }
    return;
  }
  if (state.screen === 'play' && state.phase === 'aim' && p.y < 700) {
    const angle = Math.atan2(p.y - SHEET.centerY, Math.max(60, p.x - SHEET.hackX));
    state.aimAngle = Math.max(-0.34, Math.min(0.34, angle));
    refreshPreview();
  }
});

canvas.addEventListener('pointerdown', (event) => {
  unlockAudio();
  const p = toGame(event);
  const hit = hitAt(p);
  if (hit) { activate(hit.id, p); return; }
  if (state.screen === 'play' && state.phase === 'sliding') {
    state.sweepHeld = true;
  } else if (state.screen === 'play' && state.phase === 'aim' && p.y < 700) {
    playerDeliver();
  }
});
addEventListener('pointerup', () => {
  state.sweepHeld = false;
  draggingWeight = false;
});
canvas.addEventListener('wheel', (event) => {
  if (state.screen === 'play' && state.phase === 'aim') {
    event.preventDefault();
    state.weight = Math.max(0, Math.min(100, state.weight - Math.sign(event.deltaY) * 1.6));
    refreshPreview();
  }
}, { passive: false });

addEventListener('keydown', (event) => {
  unlockAudio();
  const key = event.key.toLowerCase();
  if (key === ' ' || key === 'spacebar') {
    event.preventDefault();
    if (state.screen === 'play' && state.phase === 'aim') playerDeliver();
    else state.sweepHeld = true;
  }
  if (state.screen !== 'play' || state.phase !== 'aim') return;
  if (key === 'q') { state.spin = -1; refreshPreview(); }
  if (key === 'e') { state.spin = 1; refreshPreview(); }
  if (key === 't') cycleBrushPlan();
  if (key === 'arrowup' || key === 'w') {
    state.weight = Math.min(100, state.weight + 1.5); refreshPreview();
  }
  if (key === 'arrowdown' || key === 's') {
    state.weight = Math.max(0, state.weight - 1.5); refreshPreview();
  }
  if (key === 'arrowleft' || key === 'a') {
    state.aimAngle = Math.max(-0.34, state.aimAngle - 0.006); refreshPreview();
  }
  if (key === 'arrowright' || key === 'd') {
    state.aimAngle = Math.min(0.34, state.aimAngle + 0.006); refreshPreview();
  }
  const shotIndex = ['1', '2', '3', '4', '5'].indexOf(key);
  if (shotIndex >= 0) chooseShot(SHOT_TYPES[shotIndex].id);
});
addEventListener('keyup', (event) => {
  if (event.key === ' ') state.sweepHeld = false;
});

function activate(id, point) {
  uiClick();
  if (id.startsWith('rival:')) {
    state.selectedRival = Number(id.split(':')[1]);
  } else if (id === 'play') {
    startMatch(state.selectedRival, false);
  } else if (id === 'daily') {
    startMatch(1, true);
  } else if (id === 'codex') {
    state.codexReturn = state.screen;
    state.screen = 'codex';
  } else if (id === 'back') {
    state.screen = state.codexReturn === 'play' ? 'play' : 'menu';
  } else if (id.startsWith('shot:')) {
    chooseShot(id.split(':')[1]);
  } else if (id.startsWith('spin:')) {
    state.spin = Number(id.split(':')[1]);
    refreshPreview();
  } else if (id === 'brushPlan') {
    cycleBrushPlan();
  } else if (id === 'weight') {
    draggingWeight = true;
    const bar = state.hit.find((h) => h.id === 'weight');
    if (bar) {
      state.weight = Math.max(0, Math.min(100, ((point.x - bar.x) / bar.w) * 100));
      refreshPreview();
    }
  } else if (id === 'deliver') {
    if (state.phase === 'aim') playerDeliver();
  } else if (id === 'continue') {
    if (state.match.over) finishMatch();
    else beginEnd();
  } else if (id === 'rematch') {
    startMatch(state.match.rivalIndex, state.match.daily);
  } else if (id === 'menu') {
    state.screen = 'menu';
    state.career = loadCareer();
    state.selectedRival = Math.min(state.career.ladder, 3);
  }
}

// ---- clock ----------------------------------------------------------------------

let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  if (!shotName) update(dt);
  else state.time += dt; // staged scenes still breathe (counting rings pulse)
  // Paint the letterbox, then the scene.
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = '#0d2233';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.restore();
  drawScene(ctx, state, state.time);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// A small handle for smoke tests and curious skips in the console.
window.__hammerHouse = { state, startMatch, playerDeliver, chooseShot, update };
