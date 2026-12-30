// match-controller.js — the match director's hands: turn order, delivery,
// rulings, end settlement and the per-frame simulation update. It works
// on the one authoritative state object main.js owns, and talks back
// through say/banner hooks; pixels stay in the render modules, input
// stays in main.js. The physics context on the state is the single
// source of ice condition for preview, AI and live stones alike.

import { MATCH, SHEET, WEIGHT } from './config.js';
import { RIVALS, TEAMS } from './teams.js';
import { SHOT_TYPES } from './calls.js';
import {
  anyMoving, curlAccel, effectiveFriction, makePhysicsContext,
  makeStone, speedOf, stepStones,
} from './physics.js';
import { landingRange, previewPath } from './preview.js';
import {
  applyDeliveryRulings, currentScore, newMatch, recordEnd, settleEnd,
  teamToThrow,
} from './rules.js';
import { aiWantsSweep, chooseCall, describeCall, planDelivery } from './ai.js';
import {
  collisionSound, crowdSound, releaseSound, slideSound, sweepSound,
} from './audio.js';
import { recordMatch, saveCareer } from './save.js';
import { dailyKey, dailySeed, makeRng } from './rng.js';

export function createMatchController(state, { say, banner }) {
  function refreshPreview() {
    // Both futures: left alone the curl bends it; swept it runs farther and
    // straighter. The player picks which one happens after release.
    const speed = WEIGHT.speedFor(state.weight);
    state.preview = previewPath(state.stones, 0, state.aimAngle, speed,
      state.spin, false, state.physics);
    state.previewSwept = previewPath(state.stones, 0, state.aimAngle, speed,
      state.spin, true, state.physics);
    // ±3 weight landing range for each future, simulated here once per
    // aim change so the HUD only draws the span it is handed.
    state.preview.range = landingRange(state.stones, 0, state.aimAngle,
      state.weight, state.spin, false, state.physics);
    state.previewSwept.range = landingRange(state.stones, 0, state.aimAngle,
      state.weight, state.spin, true, state.physics);
  }

  function startMatch(rivalIndex, daily = false) {
    state.match = newMatch(rivalIndex, daily);
    state.dailyKey = daily ? dailyKey() : null;
    state.rng = daily ? makeRng(dailySeed())
      : makeRng((Date.now() % 2147483647) + rivalIndex);
    state.stones = [];
    state.brushTrail = [];
    state.sweepers = [];
    state.recorded = false;
    state.saveWarned = false;
    state.screen = 'play';
    beginEnd();
    banner(daily
      ? `DAILY CHALLENGE — ${RIVALS[rivalIndex].name} has the hammer`
      : `${TEAMS[0].name} vs ${RIVALS[rivalIndex].team} — they hold the hammer`, 3.2);
  }

  function beginEnd() {
    // The ice changes a little every end — fast early, grippy late — and the
    // factor is shown on the scoreboard so the player can plan for it. One
    // context object carries it to preview, AI and physics alike.
    const factor = 0.96 + ((state.match.end * 7) % 5) * 0.02;
    state.physics = makePhysicsContext(factor);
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
      : { predicted: previewPath(state.stones, team, angle, speed, spin, false, state.physics).rest,
          predictedSwept: previewPath(state.stones, team, angle, speed, spin, true, state.physics).rest };
    state.deliveryPlan = {
      ...plan, team, speed, spin,
      weight: Math.round(WEIGHT.weightFor(speed)),
      releaseSpeed: speed,
    };
    state.sweepSeconds = 0;
    state.collisionCount = 0;
    state.shotReport = null;
    state.physics.remainder = 0; // each delivery starts on a clean step grid
    state.stones.push(stone);
    state.deliveredStone = stone;
    state.deliveredTeam = team;
    state.match.stonesThrown++;
    state.phase = 'sliding';
    state.preview = null;
    releaseSound();
    if (team === 0) {
      state.career.stonesThrown++;
      // Persist on the throw, not at match end: quitting mid-match must
      // not hand the career count back.
      if (!saveCareer(state.career).ok) warnSaveFailed();
      say('Stone away — hold to sweep it long and straight.');
    }
  }

  function warnSaveFailed() {
    if (state.saveWarned) return;
    state.saveWarned = true;
    banner('Career could not be saved — storage unavailable', 3.4);
  }

  function resolveDelivery() {
    const stone = state.deliveredStone;
    state.sweeping = false;
    sweepSound(false);
    slideSound(0);

    // Removal rulings, shared verbatim with the headless tests: every
    // disturbed free guard goes back, the thrown stone comes off, and
    // the player hears about it once.
    const { violation, hogged } = applyDeliveryRulings(
      state.stones, stone, state.fgzSnapshot, state.match.stonesThrown);
    if (violation) {
      banner(violation.guards.length > 1
        ? `FREE GUARD ZONE — ${violation.guards.length} guards replaced, thrown stone removed`
        : 'FREE GUARD ZONE — guard replaced, thrown stone removed', 3.4);
    } else if (hogged) {
      banner('HOGGED — short of the hog line, stone removed', 3);
    }
    if (stone && stone.team === 0) {
      const opponentsNow = state.stones.filter((s) => s.team === 1 && !s.removed).length;
      if (opponentsNow < state.opponentsBefore) {
        state.career.takeouts += state.opponentsBefore - opponentsNow;
        if (!saveCareer(state.career).ok) warnSaveFailed();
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
      say(result.tied ? 'Measured tie — nobody counts, hammer stays.'
        : result.blank ? 'Blank end — hammer stays.'
          : `${TEAMS[result.scoringTeam].name} score ${result.points}` +
            (result.steal ? ' — a steal!' : '.'));
    } else {
      const counting = currentScore(state.stones);
      if (counting.tied) {
        banner('MEASURED TIE — NO COUNT', 1.6);
      } else if (counting.team >= 0) {
        banner(`${TEAMS[counting.team].name} counting ${counting.points}`, 1.6);
      }
      nextThrow();
    }
  }

  function finishMatch() {
    if (!state.recorded) {
      const { saved } = recordMatch(state.career, state.match, state.dailyKey);
      state.recorded = true;
      if (!saved) warnSaveFailed();
    }
    state.screen = 'summary';
    state.phase = 'matchOver';
  }

  function update(dt) {
    state.time += dt;
    if (state.banner && state.time > state.bannerUntil) state.banner = '';
    for (const mark of state.brushTrail) mark.life -= dt * 0.16;
    state.brushTrail = state.brushTrail.filter((m) => m.life > 0);

    if (state.phase === 'aiWait') {
      state.aiTimer -= dt;
      if (state.aiTimer <= 0) {
        const rival = RIVALS[state.match.rivalIndex];
        const plan = planDelivery(state.stones, state.aiCall, rival,
          state.rng, state.physics);
        state.aiCallType = plan.call;
        state.aiSweepPlan = plan.sweeping;
        deliver(1, plan.angle, plan.speed, plan.spin);
      }
    }

    if (state.phase === 'sliding' && state.deliveredStone) {
      const stone = state.deliveredStone;
      const wantSweep = stone.team === 0
        ? state.sweepHeld
        : aiWantsSweep(stone, state.aiCallType || 'draw',
            state.physics, state.aiSweepPlan);
      state.sweeping = Boolean(wantSweep && stone.moving && !stone.removed);
      sweepSound(state.sweeping);

      if (state.sweeping) state.sweepSeconds += dt;
      const events = stepStones(state.stones, dt,
        state.sweeping ? stone.id : -1, state.physics);
      state.collisionCount += events.length;
      for (const e of events) collisionSound(e.impact);
      // Live telemetry: the numbers on screen are the numbers in the step.
      const speed = speedOf(stone);
      state.telemetry = {
        speed: Math.round(speed),
        curl: Math.abs(curlAccel(stone, state.sweeping)).toFixed(1),
        travelLeft: Math.round((speed * speed) /
          (2 * effectiveFriction(state.sweeping, state.physics.iceFactor))),
        sweeping: state.sweeping,
        iceFactor: state.physics.iceFactor,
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

  function chooseShot(id) {
    state.shotType = id;
    const call = SHOT_TYPES.find((s) => s.id === id);
    if (call) state.weight = call.weight;
    refreshPreview();
  }

  function playerDeliver() {
    deliver(0, state.aimAngle, WEIGHT.speedFor(state.weight), state.spin);
  }

  return {
    refreshPreview, startMatch, beginEnd, nextThrow, deliver,
    resolveDelivery, finishMatch, update, chooseShot, playerDeliver,
  };
}
