// staging.js — deterministic screenshot scenes for the entry, built by
// replay, not by posing. This is a screenshot fixture: it is never read
// by the live match logic, and nothing in it claims to be a real player's
// history. What it does claim is checkable — the cover's running stone,
// brush trail and telemetry, and the final frame's resting stone and
// score, all come from actually delivering the hammer stone through the
// game's own physics step under fixed inputs, then reading the state.
//
// One story across all four frames: end six of six, Lanterns trailing
// Frostbite 5–6 with the hammer, counting one, one stone left — draw
// for two and the match is theirs 7–6; leave it at one and it is an
// extra end. The third frame replays the takeout that started the
// third-end steal, from the same ledger: steals in the third and
// fourth (hammer retained after a steal), a four against them in the
// fifth, and the hammer handed over for the decider. Every score,
// count and rest position is settled by the rules and physics below,
// not written into the frame.

import { MATCH, SHEET, WEIGHT } from './config.js';
import {
  curlAccel, effectiveFriction, makePhysicsContext, makeStone,
  speedOf, stepStones,
} from './physics.js';
import {
  applyDeliveryRulings, newMatch, recordEnd, settleEnd,
} from './rules.js';
import { buildShotResult } from './shot-result.js';
import { brushPlanById } from './sweeping-policy.js';
import { dailyLabel, makeRng } from './rng.js';

// The fixed replay inputs: one seed, one delivery, one sweeping window,
// one capture point. Angle and weight are the aim frame's own settings,
// so the preview the player sees and the stone the cover shows are the
// same throw: swept through the middle of the sheet for distance, then
// brushes up so the curl can bring it home for the two that win it.
// Left alone the same throw dies short and counting stays one (6–6,
// extra end); swept all the way it runs into the Lanterns' own guard
// and counting still stays one. Only the mid-sheet window scores two —
// the tests replay all three futures through the formal rulings.
export const REPLAY = {
  seed: 20261229,
  angle: -0.15,
  weight: 33,
  spin: 1,
  iceFactor: 1,
  sweepFromX: 520,   // brushes down here…
  sweepUntilX: 680,  // …and up again here, just before the capture
  captureX: 688,     // the cover frame freezes the replay at this x
};

function placed(team, x, y, angle = 0.4) {
  const stone = makeStone(team, x, y);
  stone.angle = angle;
  return stone;
}

// The house as the last end found it: Lanterns counting one, the
// Frostbite second shot sitting just outside the 4-foot — the stone
// the draw must beat to count two — guards up front on both sides.
// This layout is the fixture's starting position; everything that
// moves after it is simulated.
function houseStones() {
  const hx = SHEET.houseX;
  const hy = SHEET.houseY;
  return [
    placed(0, hx - 14, hy - 18, 0.7),          // shot stone, biting the button
    placed(0, hx + 48, hy + 42, -0.4),         // second counter
    placed(1, hx + 42, hy - 42, 1.2),          // Frostbite second shot, outside the 4-foot
    placed(1, hx - 108, hy + 84, 0.2),         // Frostbite on the 12-foot edge
    placed(0, hx - 176, hy - 104, -0.9),       // Lanterns guard, top side
    placed(1, SHEET.hogX + 64, hy + 8, 0.5),   // Frostbite centre guard (FGZ)
    placed(0, hx - 214, hy + 128, 1.5),        // Lanterns corner guard
    placed(1, hx + 122, hy - 34, -1.1),        // Frostbite back of the house
  ];
}

// Five ends already on the board: Lanterns 5, Frostbite 6. Frostbite
// opened with hammer and took two; the Lanterns answered, then stole
// the third AND the fourth — a steal leaves hammer with the team that
// held it, so Frostbite kept last stone and kept losing the end. Then
// Frostbite hung a four on them in the fifth and handed hammer over
// for the last end, one point up. Every hammer mark in the final grid
// follows from the end before it.
function matchInSixth() {
  const match = newMatch(2);
  match.end = 6;
  match.hammer = 0;
  match.score = [5, 6];
  match.endScores = [
    { points: [0, 2], hammer: 1, blank: false },
    { points: [2, 0], hammer: 0, blank: false },
    { points: [1, 0], hammer: 1, blank: false },  // steal one
    { points: [2, 0], hammer: 1, blank: false },  // steal two, hammer retained
    { points: [0, 4], hammer: 1, blank: false },  // the four that flips it
  ];
  match.steals = [2, 0];
  match.bestEnd = [2, 4];
  return match;
}

function careerSoFar() {
  return {
    version: 1, ladder: 2, champion: false, matches: 14, wins: 9,
    steals: 6, bestEnd: 4, stonesThrown: 412, takeouts: 37,
    daily: {
      20261226: { won: true, score: [6, 3] },
      20261227: { won: true, score: [5, 4] },
      20261228: { won: false, score: [4, 6] },
      20261229: { won: true, score: [7, 2] },
    },
  };
}

// Deliver the hammer stone for real and step the physics at 60 Hz,
// sweeping inside the fixed window, laying brush-trail marks the way
// the live game does. With `capture` the replay freezes the first frame
// the stone crosses the capture line and also traces where the unswept
// remainder of the throw will go; without it, the throw plays out to
// rest. Every number returned is read off the simulated state.
export function replayHammerShot(capture = false) {
  const rng = makeRng(REPLAY.seed);
  const physics = makePhysicsContext(REPLAY.iceFactor);
  const stones = houseStones();
  const runner = makeStone(0, SHEET.hackX, SHEET.centerY);
  const speed = WEIGHT.speedFor(REPLAY.weight);
  runner.vx = Math.cos(REPLAY.angle) * speed;
  runner.vy = Math.sin(REPLAY.angle) * speed;
  runner.spin = REPLAY.spin;
  runner.moving = true;
  runner.delivered = true;
  stones.push(runner);

  const brushTrail = [];
  let trailTimer = 0;
  let time = 0;
  let collisions = 0;
  let sweeping = false;
  const dt = 1 / 60;
  // The sweeping window is a per-substep predicate, the same mechanism
  // the AI policy rides, so the replay's switch points do not depend on
  // the frame grouping.
  const sweepWindow = (s) => s === runner && s.moving && !s.removed &&
    s.x >= REPLAY.sweepFromX && s.x < REPLAY.sweepUntilX;
  while (stones.some((s) => s.moving && !s.removed) && time < 20) {
    sweeping = sweepWindow(runner);
    for (const mark of brushTrail) mark.life -= dt * 0.16;
    const events = stepStones(stones, dt, sweepWindow, physics);
    collisions += events.length;
    time += dt;
    if (sweeping) {
      trailTimer -= dt;
      if (trailTimer <= 0) {
        trailTimer = 0.045;
        brushTrail.push(
          { x: runner.x + 24, y: runner.y - 20, angle: 0.05, life: 1 },
          { x: runner.x + 18, y: runner.y + 22, angle: -0.04, life: 1 });
      }
    }
    if (capture && runner.x >= REPLAY.captureX) break;
  }
  sweeping = sweepWindow(runner);
  const liveTrail = brushTrail.filter((m) => m.life > 0);

  // Telemetry exactly as the live HUD computes it, from the stone itself.
  const runnerSpeed = speedOf(runner);
  const telemetry = {
    speed: Math.round(runnerSpeed),
    curl: Math.abs(curlAccel(runner, sweeping)).toFixed(1),
    travelLeft: Math.round(
      (runnerSpeed * runnerSpeed) / (2 * effectiveFriction(sweeping, REPLAY.iceFactor))),
    sweeping,
    iceFactor: REPLAY.iceFactor,
  };
  const sweepers = [-1, 1].map((side, i) => ({
    x: runner.x + 26,
    y: runner.y + side * 42,
    side,
    phase: time + i * 0.7 + rng() * 0.001,
  }));

  // Where the throw goes from the capture frame with the brushes up:
  // clone the field and play it out, so the cover's dashed future is
  // the simulation's own answer, not a drawn guess.
  let future = null;
  if (capture) {
    const clones = stones.map((s) => ({ ...s }));
    const ghost = clones.find((s) => s.id === runner.id);
    const futurePhysics = makePhysicsContext(REPLAY.iceFactor);
    const points = [{ x: ghost.x, y: ghost.y }];
    for (let t = 0; t < 20 && clones.some((s) => s.moving && !s.removed); t += dt) {
      stepStones(clones, dt, -1, futurePhysics);
      const last = points[points.length - 1];
      if (Math.hypot(ghost.x - last.x, ghost.y - last.y) > 18) {
        points.push({ x: ghost.x, y: ghost.y });
      }
    }
    points.push({ x: ghost.x, y: ghost.y });
    future = { points, rest: { x: ghost.x, y: ghost.y } };
  }

  return {
    stones, runner, brushTrail: liveTrail, sweepers, telemetry,
    sweeping, collisions, time, physics, future,
    rest: { x: runner.x, y: runner.y },
  };
}

// The third frame: a real takeout, replayed. End three of the same
// match, 2–2, Frostbite holding hammer and counting two. The Lanterns'
// eleventh stone of the end is delivered at takeout weight through the
// same physics step as a live throw; it removes the shot stone out the
// back, rolls to count one itself, and the steal is on. Inputs were
// found by searching angle/weight over this layout with simulateShot
// and keeping the clean single-contact removal — the result below is
// whatever the simulation and rulings produce, recorded as one
// ShotResult the replay screen and the tests both read.
export const TAKEOUT_REPLAY = {
  angle: -0.03,
  weight: 66,        // the TAKEOUT call's own preset weight
  spin: 1,
  iceFactor: 1,
  stonesThrownBefore: 10,
};

function takeoutStones() {
  const hx = SHEET.houseX;
  const hy = SHEET.houseY;
  return [
    placed(1, hx - 14, hy - 10, 0.9),          // Frostbite shot stone
    placed(1, hx + 44, hy + 34, -0.6),         // Frostbite second counter
    placed(0, hx - 64, hy - 58, 0.3),          // Lanterns third, in the 8-foot
    placed(0, hx - 190, hy - 90, -1.0),        // Lanterns guard, top side
    placed(1, hx - 150, hy + 128, 0.5),        // Frostbite corner guard
    placed(1, hx + 132, hy + 112, -1.3),       // Frostbite back corner
    placed(0, hx - 36, hy + 152, 1.4),         // Lanterns on the 12-foot edge
  ];
}

export function replayTakeoutShot() {
  const physics = makePhysicsContext(TAKEOUT_REPLAY.iceFactor);
  const stones = takeoutStones();
  const before = stones.map((s) => ({ ...s }));
  const runner = makeStone(0, SHEET.hackX, SHEET.centerY);
  const speed = WEIGHT.speedFor(TAKEOUT_REPLAY.weight);
  runner.vx = Math.cos(TAKEOUT_REPLAY.angle) * speed;
  runner.vy = Math.sin(TAKEOUT_REPLAY.angle) * speed;
  runner.spin = TAKEOUT_REPLAY.spin;
  runner.moving = true;
  runner.delivered = true;
  stones.push(runner);

  const path = [{ x: runner.x, y: runner.y }];
  let contact = null;
  let collisions = 0;
  const dt = 1 / 60;
  for (let time = 0; time < 20 &&
       stones.some((s) => s.moving && !s.removed); time += dt) {
    const events = stepStones(stones, dt, -1, physics);
    collisions += events.length;
    if (!contact) {
      const hit = events.find((e) => e.a === runner || e.b === runner);
      if (hit) {
        const other = hit.a === runner ? hit.b : hit.a;
        contact = {
          x: runner.x, y: runner.y, hitId: other.id, hitTeam: other.team,
        };
        path.push({ x: runner.x, y: runner.y });
      }
    }
    const last = path[path.length - 1];
    if (Math.hypot(runner.x - last.x, runner.y - last.y) > 18) {
      path.push({ x: runner.x, y: runner.y });
    }
  }
  path.push({ x: runner.x, y: runner.y });
  const ruling = applyDeliveryRulings(stones, runner, before,
    TAKEOUT_REPLAY.stonesThrownBefore + 1);
  const shotResult = buildShotResult({
    before, after: stones, thrownId: runner.id, contact, collisions,
    ruling, path,
    release: {
      angle: TAKEOUT_REPLAY.angle, weight: TAKEOUT_REPLAY.weight,
      spin: TAKEOUT_REPLAY.spin, sweepPolicy: 'none',
    },
  });
  return { stones, runner, before, shotResult, physics, ruling };
}

export function stageShot(name) {
  const match = matchInSixth();
  const today = new Date(Date.UTC(2026, 11, 29));
  const base = {
    match,
    career: careerSoFar(),
    selectedRival: 2,
    dailyLabel: dailyLabel(today),
    today,
    stones: houseStones(),
    brushTrail: [],
    sweepers: [],
    message: '',
    subMessage: '',
    banner: '',
    shotType: 'draw',
    brushPlan: brushPlanById('mid'),
    shotResult: null,
    spin: REPLAY.spin,
    weight: REPLAY.weight,
    aimAngle: REPLAY.angle,
    deliveredTeam: 0,
    sweeping: false,
    preview: null,
    lastEnd: null,
    hit: [],
    physics: makePhysicsContext(REPLAY.iceFactor),
  };

  if (name === 'play') {
    // Cover: the replay frozen as the hammer stone crosses x=688,
    // brushes just up, polished trail behind it, house and scoreboard
    // in frame. Position, velocity, trail, sweepers and telemetry are
    // all read from the simulated state at that frame.
    const replay = replayHammerShot(true);
    base.stones = replay.stones;
    base.brushTrail = replay.brushTrail;
    base.sweepers = replay.sweepers;
    base.telemetry = replay.telemetry;
    base.physics = replay.physics;
    base.coverFuture = replay.future;
    base.screen = 'play';
    base.phase = 'sliding';
    base.sweeping = replay.sweeping;
    base.match.stonesThrown = 16;  // the hammer stone, last of the end
    base.coverLine = true;
    base.message = 'Brushes up — let it curl home for two and the match!';
    return base;
  }

  if (name === 'aim') {
    // Hammer in hand: fifteen stones gone, one red pip left, 5–6 down
    // and counting one. The preview shows the selected mid-sheet brush
    // plan bold between the two faint extremes at the replay's own
    // angle and weight — left alone it dies short and the match goes
    // to an extra end, swept all the way it runs into the top guard,
    // and only the plan curls home for the two that win it.
    base.screen = 'play';
    base.phase = 'aim';
    base.match.stonesThrown = 15;
    base.message = '';
    return base;
  }

  if (name === 'takeout') {
    // The replay frame: end three of the same match, settled by
    // replaying the delivery, not by posing the after-state.
    const replay = replayTakeoutShot();
    match.end = 3;
    match.hammer = 1;
    match.score = [2, 2];
    match.endScores = match.endScores.slice(0, 2);
    match.steals = [0, 0];
    match.bestEnd = [2, 2];
    match.stonesThrown = TAKEOUT_REPLAY.stonesThrownBefore + 1;
    base.stones = replay.stones.filter((s) => !s.removed);
    base.shotResult = replay.shotResult;
    base.physics = replay.physics;
    base.screen = 'replay';
    base.phase = 'replay';
    base.shotType = 'takeout';
    base.weight = TAKEOUT_REPLAY.weight;
    base.aimAngle = TAKEOUT_REPLAY.angle;
    base.spin = TAKEOUT_REPLAY.spin;
    base.message = 'TAKEOUT — counter removed, hit and roll.';
    base.subMessage =
      'Dashed outline: before · ✕ first contact · green ring: after';
    return base;
  }

  if (name === 'codex') {
    // Same moment as the aim frame, codex open over the live match.
    base.screen = 'codex';
    base.phase = 'aim';
    base.match.stonesThrown = 15;
    return base;
  }

  // Clear: the same replay played out to rest, settled and recorded
  // through the real rules — the final grid, score and career line are
  // derived from that result, not written in by hand.
  const replay = replayHammerShot(false);
  base.stones = replay.stones.filter((s) => !s.removed);
  base.physics = replay.physics;
  match.stonesThrown = 16;
  const result = settleEnd(base.stones, match.hammer);
  base.lastEnd = result;
  recordEnd(match, result);
  const entering = careerSoFar();
  base.career = {
    ...entering,
    matches: entering.matches + 1,
    wins: entering.wins + (match.winner === 0 ? 1 : 0),
    steals: entering.steals + match.steals[0],
    bestEnd: Math.max(entering.bestEnd, match.bestEnd[0]),
    // The Lanterns throw stonesPerEnd in every end actually played,
    // extra ends included — derived from the recorded ends, not +1.
    stonesThrown: entering.stonesThrown +
      match.endScores.length * MATCH.stonesPerEnd,
  };
  base.screen = 'summary';
  base.phase = 'matchOver';
  return base;
}
