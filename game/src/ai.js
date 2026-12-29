// ai.js — the opposing skip. She reads the house the way the rules module
// does, picks a call (draw, guard, takeout, freeze, raise), then solves for
// an aim point and weight that the physics module agrees with, and finally
// adds human error scaled by her ladder tier. She also sweeps her own stone
// when it is dying short of the call.

import { ICE, SHEET, WEIGHT } from './config.js';
import { gaussian } from './rng.js';
import { currentScore, inFreeGuardZone, inHouse } from './rules.js';
import { distanceToButton } from './physics.js';
import { previewPath } from './preview.js';

// Decide the call. `smarts` gates the tactical options: a club skip mostly
// draws; a world skip freezes, guards her counters and peels yours.
export function chooseCall(stones, match, rival, rng) {
  const me = 1;
  const score = currentScore(stones);
  const myCounters = score.team === me ? score.counters : [];
  const theirCounters = score.team === 0 ? score.counters : [];
  const stonesLeft = 16 - match.stonesThrown;
  const lastStone = stonesLeft === 1;
  const clever = rng() < rival.smarts;

  if (clever && theirCounters.length > 0) {
    const target = theirCounters[0];
    // Late in the end, or they are sitting two: hit it.
    if (lastStone || theirCounters.length >= 2 || stonesLeft <= 4) {
      return { type: 'takeout', target };
    }
    // Their counter is buried behind a guard: freeze to it instead.
    if (guardedBy(stones, target, 0)) return { type: 'freeze', target };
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

// Turn a call into a delivery: aim angle, release speed, turn direction.
// The aim point is offset against the curl so the stone bends onto the
// target; error is then added like a real arm would.
export function planDelivery(stones, call, rival, rng) {
  const hack = { x: SHEET.hackX, y: SHEET.centerY };
  let aim = { x: SHEET.houseX, y: SHEET.houseY };
  let stopAt = null;      // where the stone should die, for draw-weight calls
  let speed = null;

  switch (call.type) {
    case 'guard': {
      const guardY = call.target ? call.target.y : SHEET.centerY;
      stopAt = { x: SHEET.hogX + 96, y: guardY + (rng() - 0.5) * 30 };
      break;
    }
    case 'freeze': {
      stopAt = { x: call.target.x - SHEET.stoneR * 2 - 2, y: call.target.y };
      break;
    }
    case 'takeout': {
      aim = { x: call.target.x, y: call.target.y };
      const dist = Math.hypot(aim.x - hack.x, aim.y - hack.y);
      speed = WEIGHT.speedToStopAt(dist + 300); // arrive with authority
      break;
    }
    case 'raise': {
      aim = { x: call.target.x, y: call.target.y };
      const dist = Math.hypot(aim.x - hack.x, aim.y - hack.y);
      speed = WEIGHT.speedToStopAt(dist + 130);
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
      stopAt = spots[Math.floor(rng() * spots.length)];
    }
  }

  if (stopAt) {
    aim = stopAt;
    const dist = Math.hypot(stopAt.x - hack.x, stopAt.y - hack.y);
    speed = WEIGHT.speedToStopAt(dist);
  }

  // Pick the turn that bends the stone toward the centre line, then offset
  // the aim against the expected curl so the bend lands on the target.
  const spin = aim.y <= SHEET.centerY ? 1 : -1;
  const curlDrift = estimateCurlDrift(speed);
  const aimPoint = { x: aim.x, y: aim.y - spin * curlDrift };
  // Human error: sideways on the aim point, along-track on the weight.
  aimPoint.y += gaussian(rng, rival.error);
  speed += gaussian(rng, rival.weightError) * 4.2;
  speed = Math.max(WEIGHT.minSpeed, Math.min(WEIGHT.maxSpeed, speed));

  const angle = Math.atan2(aimPoint.y - hack.y, aimPoint.x - hack.x);
  return { angle, speed, spin, call: call.type, aimPoint };
}

// How far sideways a stone drifts over a full delivery at this speed,
// measured by asking the physics module rather than guessing.
function estimateCurlDrift(speed) {
  const probe = previewPath([], 1, 0, speed, 1);
  return Math.abs(probe.rest.y - SHEET.centerY);
}

// Should the AI's sweepers be scrubbing? Yes when her stone is going to die
// short of the house on a draw-weight call, or to hold it straight past a
// guard. She never sweeps a takeout — she wants the curl.
export function aiWantsSweep(stone, callType) {
  if (!stone || !stone.moving || stone.team !== 1) return false;
  if (callType === 'takeout' || callType === 'raise') return false;
  const speed = Math.hypot(stone.vx, stone.vy);
  const remaining = (speed * speed) / (2 * ICE.friction);
  const toHouse = SHEET.houseX - 60 - stone.x;
  if (callType === 'guard') return remaining < (SHEET.hogX + 70 - stone.x);
  return stone.x < SHEET.houseX && remaining < toHouse + 40;
}

export function describeCall(call, rivalName) {
  const names = {
    draw: 'calls the draw', guard: 'puts up a guard',
    takeout: 'calls the takeout', freeze: 'freezes to your counter',
    raise: 'raises her own stone',
  };
  return `${rivalName.split(' ')[0]} ${names[call.type] || 'throws'}.`;
}

export { inHouse, distanceToButton };
