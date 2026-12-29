// main.js — the match director. Owns the state, the clock, the mouse and
// the turn order; delegates ice to physics.js, scoring to rules.js, the
// opposing skip to ai.js and every pixel to render.js.

import { MATCH, SHEET, VIEW, WEIGHT } from './config.js';
import { RIVALS, TEAMS } from './teams.js';
import { SHOT_TYPES } from './calls.js';
import {
  anyMoving, curlAccel, effectiveFriction, getIceFactor, makeStone,
  setIceFactor, speedOf, stepStones,
} from './physics.js';
import { previewPath } from './preview.js';
import {
  currentScore, freeGuardViolation, newMatch, recordEnd, settleEnd,
  teamToThrow, violatesHogLine,
} from './rules.js';
import { aiWantsSweep, chooseCall, describeCall, planDelivery } from './ai.js';
import {
  collisionSound, crowdSound, releaseSound, slideSound, sweepSound,
  uiClick, unlockAudio,
} from './audio.js';
import { loadCareer, recordMatch, saveCareer } from './save.js';
import { dailyLabel, dailySeed, makeRng } from './rng.js';
import { drawScene } from './render.js';
import { stageShot } from './staging.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const statusEl = document.getElementById('status');
const params = new URLSearchParams(location.search);

const state = {
  screen: 'menu',
  phase: 'aim',
  career: loadCareer(),
  selectedRival: Math.min(loadCareer().ladder, 3),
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
  message: '',
  subMessage: '',
  banner: '',
  bannerUntil: 0,
  deliveredTeam: 0,
  deliveredStone: null,
  sweeping: false,
  lastEnd: null,
  hit: [],
  rng: makeRng(Date.now() % 2147483647),
  aiTimer: 0,
  aiCall: null,
  fgzSnapshot: null,
  opponentsBefore: 0,
  recorded: false,
  dailyKey: null,
  trailTimer: 0,
  time: 0,
  iceFactor: 1,
  telemetry: null,      // live speed / curl / travel while a stone runs
  shotReport: null,     // predicted vs actual, filled when a stone stops
  deliveryPlan: null,   // what the preview promised at release
  sweepSeconds: 0,
  collisionCount: 0,
};

// Screenshot staging: ?shot=play|aim|codex|clear freezes one honest scene.
const shotName = params.get('shot');
if (shotName) {
  Object.assign(state, stageShot(shotName));
  if (state.phase === 'aim' && state.screen === 'play') refreshPreview();
}

function say(message, sub = '') {
  state.message = message;
  state.subMessage = sub;
  statusEl.textContent = message;
}

function banner(message, seconds = 2.6) {
  state.banner = message;
  state.bannerUntil = state.time + seconds;
}

function refreshPreview() {
  // Both futures: left alone the curl bends it; swept it runs farther and
  // straighter. The player picks which one happens after release.
  const speed = WEIGHT.speedFor(state.weight);
  state.preview = previewPath(state.stones, 0, state.aimAngle, speed, state.spin, false);
  state.previewSwept = previewPath(state.stones, 0, state.aimAngle, speed, state.spin, true);
}

// ---- match flow -------------------------------------------------------------

function startMatch(rivalIndex, daily = false) {
  state.match = newMatch(rivalIndex, daily);
  state.dailyKey = daily ? String(dailySeed()) : null;
  state.rng = daily ? makeRng(dailySeed()) : makeRng((Date.now() % 2147483647) + rivalIndex);
  state.stones = [];
  state.brushTrail = [];
  state.sweepers = [];
  state.recorded = false;
  state.screen = 'play';
  beginEnd();
  banner(daily
    ? `DAILY CHALLENGE — ${RIVALS[rivalIndex].name} has the hammer`
    : `${TEAMS[0].name} vs ${RIVALS[rivalIndex].team} — they hold the hammer`, 3.2);
}

function beginEnd() {
  // The ice changes a little every end — fast early, grippy late — and the
  // factor is shown on the scoreboard so the player can plan for it.
  const factor = 0.96 + ((state.match.end * 7) % 5) * 0.02;
  setIceFactor(factor);
  state.iceFactor = getIceFactor();
  state.shotReport = null;
  state.stones = [];
  state.brushTrail = [];
  state.sweepers = [];
  state.deliveredStone = null;
  state.match.stonesThrown = 0;
  nextThrow();
}

function nextThrow() {
  const team = teamToThrow(state.match.hammer, state.match.stonesThrown);
  state.deliveredTeam = team;
  if (team === 0) {
    state.phase = 'aim';
    const call = SHOT_TYPES.find((s) => s.id === state.shotType);
    if (call) state.weight = call.weight;
    state.aimAngle = 0;
    refreshPreview();
    const left = MATCH.stonesPerEnd * 2 - state.match.stonesThrown;
    say(left === 1 ? 'Hammer stone. The end is yours to win.'
      : 'Your stone — aim, set the weight, deliver.');
  } else {
    state.phase = 'aiWait';
    state.aiTimer = 1.0;
    const rival = RIVALS[state.match.rivalIndex];
    state.aiCall = chooseCall(state.stones, state.match, rival, state.rng);
    say(describeCall(state.aiCall, rival.name),
      `${rival.team} · stone ${state.match.stonesThrown + 1} of ${MATCH.stonesPerEnd * 2}`);
  }
}

function deliver(team, angle, speed, spin) {
  const stone = makeStone(team, SHEET.hackX, SHEET.centerY);
  stone.vx = Math.cos(angle) * speed;
  stone.vy = Math.sin(angle) * speed;
  stone.spin = spin;
  stone.moving = true;
  stone.delivered = true;
  // Snapshot for the free-guard-zone ruling once everything stops.
  state.fgzSnapshot = state.stones
    .filter((s) => !s.removed)
    .map((s) => ({ id: s.id, team: s.team, x: s.x, y: s.y, removed: false }));
  state.opponentsBefore = state.stones.filter((s) => s.team === 1 && !s.removed).length;
  // Remember what the preview promised so the result can be explained:
  // predicted rest (unswept and swept), release weight and turn.
  const plan = team === 0 && state.preview
    ? { predicted: state.preview.rest, predictedSwept: state.previewSwept?.rest }
    : { predicted: previewPath(state.stones, team, angle, speed, spin, false).rest,
        predictedSwept: previewPath(state.stones, team, angle, speed, spin, true).rest };
  state.deliveryPlan = {
    ...plan, team, speed, spin,
    weight: Math.round(WEIGHT.weightFor(speed)),
    releaseSpeed: speed,
  };
  state.sweepSeconds = 0;
  state.collisionCount = 0;
  state.shotReport = null;
  state.stones.push(stone);
  state.deliveredStone = stone;
  state.deliveredTeam = team;
  state.match.stonesThrown++;
  state.phase = 'sliding';
  state.preview = null;
  releaseSound();
  if (team === 0) {
    state.career.stonesThrown++;
    say('Stone away — hold to sweep it long and straight.');
  }
}

function resolveDelivery() {
  const stone = state.deliveredStone;
  state.sweeping = false;
  sweepSound(false);
  slideSound(0);

  // Free guard zone: an early guard knocked out goes back, thrower removed.
  if (stone && state.fgzSnapshot) {
    const violation = freeGuardViolation(
      state.fgzSnapshot, state.stones, stone, state.match.stonesThrown);
    if (violation) {
      const guard = state.stones.find((s) => s.id === violation.guard.id);
      if (guard) {
        guard.x = violation.guard.x;
        guard.y = violation.guard.y;
        guard.vx = 0; guard.vy = 0;
        guard.removed = false; guard.moving = false;
      }
      stone.removed = true;
      banner('FREE GUARD ZONE — guard replaced, thrown stone removed', 3.4);
    }
  }
  // Hog line: short and untouched means out.
  if (stone && violatesHogLine(stone)) {
    stone.removed = true;
    banner('HOGGED — short of the hog line, stone removed', 3);
  }
  if (stone && stone.team === 0) {
    const opponentsNow = state.stones.filter((s) => s.team === 1 && !s.removed).length;
    if (opponentsNow < state.opponentsBefore) {
      state.career.takeouts += state.opponentsBefore - opponentsNow;
      saveCareer(state.career);
    }
  }
  // Predicted vs actual: where the preview said it would stop, where it
  // stopped, and why — sweep time, contact, or the curl doing its work.
  if (stone && state.deliveryPlan) {
    const plan = state.deliveryPlan;
    const actual = { x: stone.x, y: stone.y };
    const offset = Math.hypot(actual.x - plan.predicted.x, actual.y - plan.predicted.y);
    const reasons = [];
    if (state.collisionCount > 0) reasons.push(`${state.collisionCount} contact${state.collisionCount > 1 ? 's' : ''} moved it`);
    if (state.sweepSeconds > 0.4) reasons.push(`swept ${state.sweepSeconds.toFixed(1)}s: farther, straighter`);
    if (stone.removed) reasons.push('out of play');
    if (reasons.length === 0) reasons.push(offset < 24 ? 'on the preview line' : 'curl took it off line');
    state.shotReport = {
      team: plan.team, weight: plan.weight,
      predicted: plan.predicted, predictedSwept: plan.predictedSwept,
      actual, offset: Math.round(offset),
      sweepSeconds: state.sweepSeconds,
      collisions: state.collisionCount,
      reason: reasons.join(' · '),
    };
  }
  state.telemetry = null;
  state.stones = state.stones.filter((s) => !s.removed);
  state.deliveredStone = null;
  state.sweepers = [];

  if (state.match.stonesThrown >= MATCH.stonesPerEnd * 2) {
    const result = settleEnd(state.stones, state.match.hammer);
    state.lastEnd = result;
    recordEnd(state.match, result);
    state.phase = 'endSummary';
    crowdSound(result.scoringTeam === 0);
    say(result.blank ? 'Blank end — hammer stays.'
      : `${TEAMS[result.scoringTeam].name} score ${result.points}` +
        (result.steal ? ' — a steal!' : '.'));
  } else {
    const counting = currentScore(state.stones);
    if (counting.team >= 0) {
      banner(`${TEAMS[counting.team].name} counting ${counting.points}`, 1.6);
    }
    nextThrow();
  }
}

function finishMatch() {
  if (!state.recorded) {
    recordMatch(state.career, state.match, state.dailyKey);
    state.recorded = true;
  }
  state.screen = 'summary';
  state.phase = 'matchOver';
}

// ---- per-frame update ---------------------------------------------------------

function update(dt) {
  state.time += dt;
  if (state.banner && state.time > state.bannerUntil) state.banner = '';
  for (const mark of state.brushTrail) mark.life -= dt * 0.16;
  state.brushTrail = state.brushTrail.filter((m) => m.life > 0);

  if (state.phase === 'aiWait') {
    state.aiTimer -= dt;
    if (state.aiTimer <= 0) {
      const rival = RIVALS[state.match.rivalIndex];
      const plan = planDelivery(state.stones, state.aiCall, rival, state.rng);
      state.aiCallType = plan.call;
      deliver(1, plan.angle, plan.speed, plan.spin);
    }
  }

  if (state.phase === 'sliding' && state.deliveredStone) {
    const stone = state.deliveredStone;
    const wantSweep = stone.team === 0
      ? state.sweepHeld
      : aiWantsSweep(stone, state.aiCallType || 'draw');
    state.sweeping = Boolean(wantSweep && stone.moving && !stone.removed);
    sweepSound(state.sweeping);

    if (state.sweeping) state.sweepSeconds += dt;
    const events = stepStones(state.stones, dt, state.sweeping ? stone.id : -1);
    state.collisionCount += events.length;
    for (const e of events) collisionSound(e.impact);
    // Live telemetry: the numbers on screen are the numbers in the step.
    const speed = speedOf(stone);
    state.telemetry = {
      speed: Math.round(speed),
      curl: Math.abs(curlAccel(stone, state.sweeping)).toFixed(1),
      travelLeft: Math.round((speed * speed) / (2 * effectiveFriction(state.sweeping))),
      sweeping: state.sweeping,
      iceFactor: state.iceFactor,
    };
    const fastest = Math.max(0, ...state.stones.map(speedOf));
    slideSound(fastest);

    // Sweepers run with the stone, brushes down when sweeping.
    if (stone.moving && !stone.removed) {
      state.sweepers = [-1, 1].map((side, i) => ({
        x: stone.x + 26,
        y: stone.y + side * 42,
        side,
        phase: state.time + i * 0.7,
      }));
      if (state.sweeping) {
        state.trailTimer -= dt;
        if (state.trailTimer <= 0) {
          state.trailTimer = 0.045;
          state.brushTrail.push(
            { x: stone.x + 24, y: stone.y - 20, angle: 0.05, life: 1 },
            { x: stone.x + 18, y: stone.y + 22, angle: -0.04, life: 1 });
          if (state.brushTrail.length > 220) {
            state.brushTrail.splice(0, state.brushTrail.length - 220);
          }
        }
      }
    }
    if (!anyMoving(state.stones)) resolveDelivery();
  }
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

state.sweepHeld = false;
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

function chooseShot(id) {
  state.shotType = id;
  const call = SHOT_TYPES.find((s) => s.id === id);
  if (call) state.weight = call.weight;
  refreshPreview();
}

function playerDeliver() {
  deliver(0, state.aimAngle, WEIGHT.speedFor(state.weight), state.spin);
}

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
