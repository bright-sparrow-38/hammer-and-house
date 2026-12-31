// ai.js — the opposing skip. She reads the house the way the rules module
// does, picks a call (draw, guard, takeout, freeze, raise), then solves
// the delivery by searching candidate angles, weights and sweeping over
// the real physics simulation — the same step the player's preview uses —
// and only then adds human error scaled by her ladder tier. She also
// sweeps her own stone when the plan, or a dying stone, asks for it.

import { MATCH, SHEET, WEIGHT } from './config.js';
import { gaussian } from './rng.js';
import {
  applyDeliveryRulings, currentScore, inFreeGuardZone, inHouse,
} from './rules.js';
import { distanceToButton } from './physics.js';
import { previewPath, simulateShot } from './preview.js';
import { sweepingPolicy, sweepingPredicate } from './sweeping-policy.js';

function iceOf(context) {
  return context && typeof context === 'object'
    ? context.iceFactor
    : (typeof context === 'number' ? context : 1);
}

// Decide the call. `smarts` gates the tactical options: a club skip mostly
// draws; a world skip freezes, guards her counters and peels yours. `me`
// is the throwing team (the rival is team 1 in the live game; headless
// batch tests let either side skip with the same brain).
export function chooseCall(stones, match, rival, rng, me = 1) {
  const opp = 1 - me;
  const score = currentScore(stones);
  const myCounters = score.team === me ? score.counters : [];
  const theirCounters = score.team === opp ? score.counters : [];
  const stonesLeft = MATCH.stonesPerEnd * 2 - match.stonesThrown;
  const lastStone = stonesLeft === 1;
  const clever = rng() < rival.smarts;
  // Situational reading: match score, end, hammer and stones left set the
  // risk appetite. Behind late she attacks; ahead late she protects; with
  // hammer she plays for two, without it she hunts the steal.
  const diff = match.score[me] - match.score[opp];
  const lateMatch = match.end >= 5;
  const desperate = lateMatch && diff < 0;
  const protecting = lateMatch && diff > 0;
  const myGuards = stones.filter((s) => s.team === me && inFreeGuardZone(s));
  const theirGuards = stones.filter((s) => s.team === opp && inFreeGuardZone(s));

  if (clever && desperate && theirCounters.length > 0) {
    return { type: 'takeout', target: theirCounters[0], reason: 'behind late: attack' };
  }
  if (clever && protecting && myCounters.length > 0 && stonesLeft > 2 &&
      !myGuards.some((s) => Math.abs(s.y - SHEET.centerY) < 46)) {
    return { type: 'guard', target: myCounters[0], reason: 'ahead late: protect' };
  }
  if (clever && match.hammer !== me && stonesLeft <= 5 &&
      score.team !== me && theirCounters.length === 0) {
    return { type: 'draw', target: null, reason: 'no hammer: hunt the steal' };
  }
  if (clever && myGuards.length > 0 && theirCounters.length > 0 &&
      stonesLeft <= 6 && match.stonesThrown > 5) {
    // Promote her own guard into the house to out-count theirs.
    return { type: 'raise', target: myGuards[0], reason: 'raise the guard in' };
  }
  if (clever && match.hammer === me && myCounters.length === 1 &&
      stonesLeft >= 3 && theirGuards.length === 0) {
    return { type: 'draw', target: null, reason: 'hammer: play for two' };
  }

  if (clever && theirCounters.length > 0) {
    const target = theirCounters[0];
    // Late in the end, or they are sitting two: hit it.
    if (lastStone || theirCounters.length >= 2 || stonesLeft <= 4) {
      return { type: 'takeout', target };
    }
    // Their counter is buried behind a guard: freeze to it instead.
    if (guardedBy(stones, target, opp)) return { type: 'freeze', target };
    return { type: 'takeout', target };
  }
  if (clever && myCounters.length > 0 && stonesLeft > 2) {
    // Sitting shot: protect it with a guard on the centre line.
    if (!stones.some((s) => s.team === me && inFreeGuardZone(s) &&
        Math.abs(s.y - SHEET.centerY) < 46)) {
      return { type: 'guard', target: myCounters[0] };
    }
    return { type: 'draw', target: null };
  }
  if (clever && stonesLeft <= 3 && score.team === -1) {
    return { type: 'draw', target: null };
  }
  // Early stones with an empty house: some skips open with a centre guard,
  // especially holding hammer and playing for two.
  if (clever && match.hammer === me && match.stonesThrown < 2 && rng() < 0.55) {
    return { type: 'guard', target: null };
  }
  return { type: 'draw', target: null };
}

function guardedBy(stones, target, team) {
  return stones.some((s) => s.team === team && inFreeGuardZone(s) &&
    Math.abs(s.y - target.y) < 40 && s.x < target.x - 30);
}

// What a call is trying to do, in solver terms: where the stone should
// die (draw-weight calls) or what it should hit, plus a seed speed from
// the stopping-distance formula. The seed only centres the search grid;
// the search itself runs the real trajectory for every candidate.
function callIntent(call, team, iceFactor, rng = null) {
  const hack = { x: SHEET.hackX, y: SHEET.centerY };
  let aim = { x: SHEET.houseX, y: SHEET.houseY };
  let stopAt = null;
  let speed = null;
  switch (call.type) {
    case 'guard': {
      const guardY = call.target ? call.target.y : SHEET.centerY;
      const jitter = rng ? (rng() - 0.5) * 30 : 0;
      // Inside the free guard zone proper: short of the house's reach,
      // so the guard is protected early instead of counting by accident.
      stopAt = { x: SHEET.hogX + 72, y: guardY + jitter };
      break;
    }
    case 'freeze': {
      stopAt = { x: call.target.x - SHEET.stoneR * 2 - 2, y: call.target.y };
      break;
    }
    case 'takeout': {
      aim = { x: call.target.x, y: call.target.y };
      const dist = Math.hypot(aim.x - hack.x, aim.y - hack.y);
      speed = WEIGHT.speedToStopAt(dist + 300, iceFactor); // arrive with authority
      break;
    }
    case 'raise': {
      aim = { x: call.target.x, y: call.target.y };
      const dist = Math.hypot(aim.x - hack.x, aim.y - hack.y);
      speed = WEIGHT.speedToStopAt(dist + 130, iceFactor);
      break;
    }
    default: { // draw: a spot in the house, favouring the button and sides
      const spots = [
        { x: SHEET.houseX, y: SHEET.houseY },
        { x: SHEET.houseX - 34, y: SHEET.houseY - 52 },
        { x: SHEET.houseX - 34, y: SHEET.houseY + 52 },
        { x: SHEET.houseX + 44, y: SHEET.houseY },
        { x: SHEET.houseX - 66, y: SHEET.houseY },
      ];
      stopAt = call.stopAt ||
        (rng ? spots[Math.floor(rng() * spots.length)] : spots[0]);
    }
  }
  if (stopAt) {
    aim = stopAt;
    const dist = Math.hypot(stopAt.x - hack.x, stopAt.y - hack.y);
    speed = WEIGHT.speedToStopAt(dist, iceFactor);
  }
  // Pick the turn that bends the stone toward the centre line.
  const spin = aim.y <= SHEET.centerY ? 1 : -1;
  return {
    type: call.type, target: call.target || null, team,
    aim, stopAt, baseSpeed: speed, spin,
  };
}

// Score one simulated outcome for the call that produced it: the count
// it leaves, where the thrown stone died, what happened to the target,
// and whether the contact was the intended one. Higher is better.
function evaluateShot(stonesBefore, intent, sim, ruling = null) {
  const me = intent.team;
  const opp = 1 - me;
  // sim.stones is the field AFTER the formal rulings: a candidate that
  // would be penalised is scored on the restored field it would really
  // leave, never on the pre-penalty position, and a known violation is
  // priced out of contention outright.
  const score = currentScore(sim.stones);
  let value = score.team === me ? score.points * 120
    : score.team === opp ? -score.points * 120 : 0;
  const ghost = sim.ghost;
  if (ruling && ruling.violation) value -= 600;
  if (ghost.removed) value -= 260;
  if (!ghost.removed && !ghost.touched &&
      ghost.x - SHEET.stoneR <= SHEET.hogX) value -= 220; // hogged
  const beforeIds = new Map(stonesBefore.map((s) => [s.id, s]));
  for (const stone of sim.stones) {
    const before = beforeIds.get(stone.id);
    if (before && !before.removed && stone.removed) {
      value += stone.team === opp ? 25 : -25;
    }
  }
  const targetAfter = intent.target
    ? sim.stones.find((s) => s.id === intent.target.id)
    : null;
  switch (intent.type) {
    case 'guard': {
      value -= Math.hypot(sim.rest.x - intent.stopAt.x,
        sim.rest.y - intent.stopAt.y) * 1.1;
      if (inFreeGuardZone(ghost)) value += 60;
      // A guard that slides into the house is not a guard: it counts for
      // now and gets peeled next stone, unprotected. The count bonus in
      // the general term must not talk the solver into it.
      if (inHouse(ghost)) value -= 140;
      break;
    }
    case 'freeze': {
      value -= Math.hypot(sim.rest.x - intent.stopAt.x,
        sim.rest.y - intent.stopAt.y) * 1.1;
      if (inHouse(ghost)) value += 40;
      break;
    }
    case 'takeout': {
      if (!sim.contact) value -= 90;
      else if (sim.contact.hit.id !== intent.target.id) value -= 70;
      if (targetAfter) {
        if (targetAfter.removed) value += 180;
        else if (!inHouse(targetAfter)) value += 130;
        else value += Math.min(60, Math.hypot(
          targetAfter.x - intent.target.x,
          targetAfter.y - intent.target.y) * 0.35);
      }
      if (inHouse(ghost)) value += 50;
      break;
    }
    case 'raise': {
      if (!sim.contact) value -= 90;
      else if (sim.contact.hit.id !== intent.target.id) value -= 70;
      if (targetAfter && !targetAfter.removed) {
        if (inHouse(targetAfter)) value += 140;
        value += (distanceToButton(intent.target) -
          distanceToButton(targetAfter)) * 0.8;
      }
      if (inHouse(ghost)) value += 30;
      break;
    }
    default: { // draw
      value -= Math.hypot(sim.rest.x - intent.stopAt.x,
        sim.rest.y - intent.stopAt.y) * 1.1;
      if (inHouse(ghost)) value += 40;
      if (sim.contact) value -= 30; // a draw that crashes is a lesser draw
    }
  }
  return value;
}

// Search the delivery over the real physics: candidate aim angles and
// release speeds around the seed, swept and unswept where sweeping is
// part of the call, each candidate played out to rest with simulateShot
// (the preview's own step), put through the formal delivery rulings and
// scored on the position it would really leave. Sweeping candidates
// replay the shared sweeping policy, not a swept-forever fiction, so
// the searched delivery is the executed delivery. matchContext carries
// the pre-delivery stone count (and hammer/end) explicitly — the
// candidate is stone stonesThrown + 1 for the free-guard ruling. A
// coarse grid finds the neighbourhood, a fine grid settles it. The
// winner is deterministic — same sheet, same ice, same answer.
export function solveShot(stones, call, context = 1, team = 1,
    matchContext = null) {
  const stonesThrown = matchContext && typeof matchContext === 'object'
    ? (matchContext.stonesThrown || 0)
    : (typeof matchContext === 'number' ? matchContext : 0);
  const iceFactor = iceOf(context);
  const intent = call.intent || callIntent(call, team, iceFactor);
  const hack = { x: SHEET.hackX, y: SHEET.centerY };
  // Centre the angle grid on the aim point offset against the expected
  // curl, measured from the physics rather than guessed.
  const drift = estimateCurlDrift(intent.baseSpeed, context, team);
  const aimPoint = { x: intent.aim.x, y: intent.aim.y - intent.spin * drift };
  const baseAngle = Math.atan2(aimPoint.y - hack.y, aimPoint.x - hack.x);
  const sweepOptions = (intent.type === 'takeout' || intent.type === 'raise')
    ? [false] : [false, true];
  const speedFactors = intent.type === 'takeout' ? [0.92, 1, 1.08]
    : intent.type === 'raise' ? [0.94, 1, 1.06] : [0.96, 1, 1.04];

  let best = null;
  const consider = (angle, speed, sweeping) => {
    const clamped = Math.max(WEIGHT.minSpeed, Math.min(WEIGHT.maxSpeed, speed));
    const snapshot = stones.filter((s) => !s.removed).map((s) => ({ ...s }));
    const sim = simulateShot(stones, team, angle, clamped, intent.spin,
      sweepingPredicate(intent.type, context, sweeping, team), context);
    const ruling = applyDeliveryRulings(sim.stones, sim.ghost, snapshot,
      stonesThrown + 1);
    const value = evaluateShot(stones, intent, sim, ruling);
    if (!best || value > best.value) {
      best = {
        angle, speed: clamped, spin: intent.spin, sweeping,
        value, rest: sim.finalRest, contact: sim.firstContact,
        violation: Boolean(ruling.violation),
        sweepSteps: sim.sweepSteps,
      };
    }
  };
  for (const sweeping of sweepOptions) {
    for (const dAngle of [-0.018, 0, 0.018]) {
      for (const factor of speedFactors) {
        consider(baseAngle + dAngle, intent.baseSpeed * factor, sweeping);
      }
    }
  }
  // Fine pass around the coarse winner, same sweeping choice.
  const coarse = best;
  for (const dAngle of [-0.009, 0, 0.009]) {
    for (const factor of [0.98, 1, 1.02]) {
      consider(coarse.angle + dAngle, coarse.speed * factor, coarse.sweeping);
    }
  }
  // No legal candidate for this call: do not default to the least-bad
  // violation. Regenerate a draw, then a guard, under the same rulings.
  if (best.violation && intent.type !== 'draw' && intent.type !== 'guard') {
    for (const type of ['draw', 'guard']) {
      const fallback = solveShot(stones, { type, target: null }, context,
        team, matchContext);
      if (!fallback.violation) return { ...fallback, fallbackFrom: intent.type };
    }
  }
  return { ...best, intent, aimPoint };
}

// Turn a call into a delivery: solve it over the real trajectories, then
// add human error like a real arm would — sideways on the aim, along the
// track on the weight, both scaled by the rival's ladder tier. The
// solver's sweeping choice rides along so her sweepers can execute it.
export function planDelivery(stones, call, rival, rng, context = 1, team = 1,
    matchContext = null) {
  const intent = callIntent(call, team, iceOf(context), rng);
  const solved = solveShot(stones, { ...call, intent }, context, team,
    matchContext);
  const effective = solved.intent || intent;
  const hack = { x: SHEET.hackX, y: SHEET.centerY };
  const aimDist = Math.max(120, Math.hypot(
    effective.aim.x - hack.x, effective.aim.y - hack.y));
  const angle = solved.angle + gaussian(rng, rival.error) / aimDist;
  let speed = solved.speed + gaussian(rng, rival.weightError) * 4.2;
  speed = Math.max(WEIGHT.minSpeed, Math.min(WEIGHT.maxSpeed, speed));
  return {
    angle, speed, spin: solved.spin, call: effective.type,
    aimPoint: solved.aimPoint, stopAt: effective.stopAt,
    target: effective.target, sweeping: solved.sweeping,
    // The executable sweeping plan: policy + inputs, replayed verbatim
    // by the controller at every physics substep.
    sweepPlan: {
      callType: effective.type, planSweep: solved.sweeping, team,
    },
    solvedValue: solved.value, solvedRest: solved.rest,
    solvedViolation: solved.violation,
    solvedSweepSteps: solved.sweepSteps,
  };
}

// How far sideways a stone drifts over a full delivery at this speed,
// measured by asking the physics module rather than guessing.
function estimateCurlDrift(speed, context = 1, team = 1) {
  const probe = previewPath([], team, 0, speed, 1, false, context);
  return Math.abs(probe.rest.y - SHEET.centerY);
}

// Should the AI's sweepers be scrubbing? The decision itself lives in
// sweeping-policy.js, shared with the solver's simulation; this stays
// as the controller's named entry point to the same function.
export function aiWantsSweep(stone, callType, context = 1,
    planSweep = false, team = 1) {
  return sweepingPolicy(stone, callType, context, planSweep, team);
}

export function describeCall(call, rivalName) {
  const names = {
    draw: 'calls the draw', guard: 'puts up a guard',
    takeout: 'calls the takeout', freeze: 'freezes to your counter',
    raise: 'raises her own stone',
  };
  return `${rivalName.split(' ')[0]} ${names[call.type] || 'throws'}.`;
}
