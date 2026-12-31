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
import { landingRange, previewPath, simulateShot } from './preview.js';
import {
  BRUSH_PLANS, brushPlanById, plannedSweepPredicate, sweepingPredicate,
} from './sweeping-policy.js';
import { buildShotResult } from './shot-result.js';
import {
  applyDeliveryRulings, currentScore, newMatch, recordEnd, settleEnd,
  teamToThrow,
} from './rules.js';
import { chooseCall, describeCall, planDelivery } from './ai.js';
import {
  collisionSound, crowdSound, releaseSound, slideSound, sweepSound,
} from './audio.js';
import { recordMatch, saveCareer } from './save.js';
import { dailyKey, dailySeed, makeRng } from './rng.js';

export function createMatchController(state, { say, banner }) {
  function refreshPreview() {
    // Three futures at the same aim: never swept and always swept as
    // faint reference extremes, and the selected brush plan — brushes
    // down inside its window, up again after — as the bold line the
    // skip is actually calling. All three run the real physics step;
    // the player still sweeps by hand after release.
    const speed = WEIGHT.speedFor(state.weight);
    if (!state.brushPlan) state.brushPlan = brushPlanById('mid');
    const planSweep = plannedSweepPredicate(state.brushPlan);
    state.preview = previewPath(state.stones, 0, state.aimAngle, speed,
      state.spin, false, state.physics);
    state.previewSwept = previewPath(state.stones, 0, state.aimAngle, speed,
      state.spin, true, state.physics);
    state.previewPlanned = previewPath(state.stones, 0, state.aimAngle,
      speed, state.spin, planSweep, state.physics);
    // ±3 weight landing range for the selected plan, simulated here
    // once per aim change so the HUD only draws the span it is handed.
    state.previewPlanned.range = landingRange(state.stones, 0,
      state.aimAngle, state.weight, state.spin, planSweep, state.physics);
    // The honest consequence: the planned delivery played out through
    // the formal rulings, scored before and after. The HUD quotes this
    // simulated count change, never a fixed "becomes 0".
    const snapshot = state.stones.filter((s) => !s.removed)
      .map((s) => ({ ...s }));
    const sim = simulateShot(state.stones, 0, state.aimAngle, speed,
      state.spin, planSweep, state.physics);
    const ruling = applyDeliveryRulings(sim.stones, sim.ghost, snapshot,
      state.match.stonesThrown + 1);
    state.previewOutcome = {
      before: currentScore(state.stones),
      after: currentScore(sim.stones),
      contact: sim.firstContact,
      violation: Boolean(ruling.violation),
      hogged: ruling.hogged,
      ghostRemoved: sim.ghost.removed,
      finalRest: sim.finalRest,
      brushPlan: state.brushPlan,
    };
  }

  // Cycle the brush plan window (early / mid-sheet / late) and reprice
  // the preview; the extremes stay put so the window's value is visible.
  function cycleBrushPlan() {
    const current = state.brushPlan ? state.brushPlan.id : 'mid';
    const index = BRUSH_PLANS.findIndex((plan) => plan.id === current);
    state.brushPlan = BRUSH_PLANS[(index + 1) % BRUSH_PLANS.length];
    refreshPreview();
    return state.brushPlan;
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
    // Full pre-delivery snapshot: a free-guard violation restores the
    // whole field from it, every stone and every field.
    state.fgzSnapshot = state.stones
      .filter((s) => !s.removed)
      .map((s) => ({ ...s }));
    state.opponentsBefore = state.stones.filter((s) => s.team === 1 && !s.removed).length;
    // Remember what the simulation promised so the result can be
    // explained like-for-like: final rest AND first contact, for the
    // unswept and swept futures. A contact point is never compared
    // against a final resting place.
    const unswept = simulateShot(state.stones, team, angle, speed, spin,
      false, state.physics);
    const swept = simulateShot(state.stones, team, angle, speed, spin,
      true, state.physics);
    const plan = {
      predicted: unswept.finalRest,
      predictedContact: unswept.firstContact,
      predictedSwept: swept.finalRest,
      predictedSweptContact: swept.firstContact,
    };
    state.deliveryPlan = {
      ...plan, team, speed, spin,
      weight: Math.round(WEIGHT.weightFor(speed)),
      releaseSpeed: speed,
    };
    state.sweepSeconds = 0;
    state.sweepSteps = 0;
    state.actualContact = null;
    state.collisionCount = 0;
    state.shotReport = null;
    state.physics.remainder = 0; // each delivery starts on a clean step grid
    state.stones.push(stone);
    state.deliveredStone = stone;
    state.deliveredTeam = team;
    state.match.stonesThrown++;
    state.phase = 'sliding';
    state.preview = null;
    state.previewSwept = null;
    state.previewPlanned = null;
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
      const restored = violation.restoredStones
        ? violation.restoredStones.length : violation.guards.length;
      banner(`FREE GUARD ZONE — field restored (${restored} stones), thrown stone removed`, 3.4);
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
    // Predicted vs actual, like for like. A penalised or removed stone
    // gets its ruling, not a fake pixel offset. A contact delivery
    // compares first contact with first contact; only a clean delivery
    // compares final rest with final rest. Sweeping between the two
    // futures is a different input, named as such, not a physics error.
    if (stone && state.deliveryPlan) {
      const plan = state.deliveryPlan;
      const actual = { x: stone.x, y: stone.y };
      const sweptInput = state.sweepSeconds > 0.4;
      const predictedContact = sweptInput
        ? plan.predictedSweptContact : plan.predictedContact;
      const predictedRest = sweptInput
        ? plan.predictedSwept : plan.predicted;
      let offset = null;
      let kind = 'rest';
      const reasons = [];
      if (violation) {
        kind = 'fgz';
        reasons.push('FGZ — field restored');
      } else if (hogged) {
        kind = 'hogged';
        reasons.push('HOGGED — removed');
      } else if (stone.removed) {
        kind = 'out';
        reasons.push('OUT — removed');
      } else if (predictedContact && state.actualContact) {
        kind = 'contact';
        offset = Math.round(Math.hypot(
          state.actualContact.x - predictedContact.x,
          state.actualContact.y - predictedContact.y));
        reasons.push(`contact ${offset}px from predicted contact`);
        if (state.collisionCount > 1) {
          reasons.push(`${state.collisionCount} contacts in the chain`);
        }
      } else if (state.actualContact) {
        kind = 'contact';
        reasons.push('unpredicted contact moved it');
      } else {
        offset = Math.round(Math.hypot(
          actual.x - predictedRest.x, actual.y - predictedRest.y));
        reasons.push(offset < 24
          ? 'stopped on the preview line'
          : `stopped ${offset}px from predicted rest`);
      }
      if (sweptInput && kind !== 'fgz') {
        reasons.push(`swept ${state.sweepSeconds.toFixed(1)}s (swept future)`);
      }
      state.shotReport = {
        team: plan.team, weight: plan.weight,
        predicted: predictedRest, predictedSwept: plan.predictedSwept,
        predictedContact, actual,
        actualContact: state.actualContact,
        offset, kind,
        sweepSeconds: state.sweepSeconds,
        sweepSteps: state.sweepSteps,
        collisions: state.collisionCount,
        reason: reasons.join(' · '),
      };
    }
    // The delivery remembered whole — before/after fields, first
    // contact, removals, counts — the same ShotResult the replay
    // screen draws and the tests assert against.
    if (stone && state.fgzSnapshot) {
      state.lastShotResult = buildShotResult({
        before: state.fgzSnapshot,
        after: state.stones,
        thrownId: stone.id,
        contact: state.actualContact
          ? {
              x: state.actualContact.x, y: state.actualContact.y,
              hitId: state.actualContact.hitId,
              hitTeam: (() => {
                const hit = state.fgzSnapshot.find(
                  (s) => s.id === state.actualContact.hitId);
                return hit ? hit.team : null;
              })(),
            }
          : null,
        collisions: state.collisionCount,
        ruling: { violation, hogged },
        release: state.deliveryPlan
          ? {
              weight: state.deliveryPlan.weight,
              spin: state.deliveryPlan.spin,
              sweepSeconds: state.sweepSeconds,
            }
          : null,
      });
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
          state.rng, state.physics, 1, {
            stonesThrown: state.match.stonesThrown,
            hammer: state.match.hammer,
            end: state.match.end,
          });
        state.aiCallType = plan.call;
        state.aiSweepPlan = plan.sweepPlan;
        state.aiPlan = plan;
        deliver(1, plan.angle, plan.speed, plan.spin);
      }
    }

    if (state.phase === 'sliding' && state.deliveredStone) {
      const stone = state.deliveredStone;
      // The AI replays the solver's sweeping policy at every physics
      // substep — the identical predicate its search simulated. The
      // player's brushes are the player's hand, counted the same way.
      const policy = stone.team === 0
        ? null
        : sweepingPredicate(
            (state.aiSweepPlan && state.aiSweepPlan.callType) ||
              state.aiCallType || 'draw',
            state.physics,
            state.aiSweepPlan ? state.aiSweepPlan.planSweep : false, 1);
      let sweptThisFrame = false;
      const sweep = (s) => {
        const on = s === stone && stone.moving && !stone.removed &&
          (stone.team === 0 ? Boolean(state.sweepHeld) : policy(s));
        if (on) {
          sweptThisFrame = true;
          state.sweepSteps++;
          state.sweepSeconds += 1 / 240;
        }
        return on;
      };
      const events = stepStones(state.stones, dt, sweep, state.physics);
      state.sweeping = sweptThisFrame && stone.moving && !stone.removed;
      sweepSound(state.sweeping);
      state.collisionCount += events.length;
      if (!state.actualContact) {
        const hit = events.find((e) => e.a === stone || e.b === stone);
        if (hit) {
          state.actualContact = {
            x: stone.x, y: stone.y,
            hitId: (hit.a === stone ? hit.b : hit.a).id,
          };
        }
      }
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
    refreshPreview, cycleBrushPlan, startMatch, beginEnd, nextThrow,
    deliver, resolveDelivery, finishMatch, update, chooseShot,
    playerDeliver,
  };
}
