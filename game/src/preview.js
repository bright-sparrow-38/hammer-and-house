// preview.js — the aim-preview ghost and the full shot simulation behind
// it. Both run a delivery on a cloned sheet with the real physics step
// and the caller's explicit physics context. The semantics are kept
// apart on purpose: previewPath stops its polyline at first contact and
// reports firstContact / pathEnd — a line, not a prophecy — while
// simulateShot plays the delivery out to rest and reports finalRest /
// finalField, so the AI scores the position it would actually leave and
// the post-shot report compares like with like. The ghost carries a
// reserved id — aiming never consumes a real stone's id.

import { SHEET, WEIGHT } from './config.js';
import { makeGhostStone, makePhysicsContext, stepStones } from './physics.js';

function ghostField(stones, team, angle, speed, spin) {
  const ghost = makeGhostStone(team, SHEET.hackX, SHEET.centerY);
  ghost.vx = Math.cos(angle) * speed;
  ghost.vy = Math.sin(angle) * speed;
  ghost.spin = spin;
  ghost.moving = true;
  ghost.delivered = true;
  const clones = stones.filter((s) => !s.removed).map((s) => ({ ...s }));
  return { ghost, field: [...clones, ghost] };
}

function contextOf(context) {
  // A fresh accumulator per simulation: the caller's context supplies the
  // ice, never its leftover frame time.
  const iceFactor = context && typeof context === 'object'
    ? context.iceFactor
    : (typeof context === 'number' ? context : 1);
  return makePhysicsContext(iceFactor);
}

// The sweeping argument is a boolean (brushes down the whole way, the
// player's two preview futures) or a per-substep predicate (the AI's
// sweeping policy). Either way it reaches the physics the same way the
// live delivery does. Returns the stepStones argument plus a counter of
// swept substeps for the ghost, so a plan records how much sweeping it
// actually used.
function sweepArg(sweeping, ghost, counter) {
  if (typeof sweeping === 'function') {
    return (stone) => {
      const on = Boolean(sweeping(stone));
      if (on && stone === ghost) counter.steps++;
      return on;
    };
  }
  if (!sweeping) return -1;
  return (stone) => {
    const on = stone === ghost;
    if (on) counter.steps++;
    return on;
  };
}

// The ghost's own first contact in an event batch — never assume the
// first event of a chain involves the thrown stone.
function ghostContact(events, ghost) {
  for (const e of events) {
    if (e.a === ghost) return { x: ghost.x, y: ghost.y, hit: e.b };
    if (e.b === ghost) return { x: ghost.x, y: ghost.y, hit: e.a };
  }
  return null;
}

export function previewPath(stones, team, angle, speed, spin,
    sweeping = false, context = 1) {
  const { ghost, field } = ghostField(stones, team, angle, speed, spin);
  const ctx = contextOf(context);
  const counter = { steps: 0 };
  const sweep = sweepArg(sweeping, ghost, counter);
  const points = [{ x: ghost.x, y: ghost.y }];
  let contact = null;
  let t = 0;
  for (; t < 14 && ghost.moving && !ghost.removed; t += 1 / 60) {
    const events = stepStones(field, 1 / 60, sweep, ctx);
    contact = ghostContact(events, ghost);
    if (contact) {
      points.push({ x: ghost.x, y: ghost.y });
      break;
    }
    if (Math.hypot(ghost.x - points[points.length - 1].x,
                   ghost.y - points[points.length - 1].y) > 16) {
      points.push({ x: ghost.x, y: ghost.y });
    }
  }
  points.push({ x: ghost.x, y: ghost.y });
  const pathEnd = { x: ghost.x, y: ghost.y };
  return {
    points,
    // rest is kept as the path end for older readers; it is the contact
    // point when contact happened, never a promised final rest.
    rest: pathEnd,
    pathEnd,
    contact,
    firstContact: contact,
    removed: ghost.removed,
    timedOut: ghost.moving && !ghost.removed,
    sweepSteps: counter.steps,
  };
}

// Play a whole delivery out on clones: collisions, roll-outs and the
// final resting position of every stone, exactly as the live step would
// leave them. The AI's solveShot scores candidates with this; the live
// game never reads it, so it cannot disturb the match.
export function simulateShot(stones, team, angle, speed, spin,
    sweeping = false, context = 1) {
  const { ghost, field } = ghostField(stones, team, angle, speed, spin);
  const ctx = contextOf(context);
  const counter = { steps: 0 };
  const sweep = sweepArg(sweeping, ghost, counter);
  let contact = null;
  let collisions = 0;
  // Frame grouping only: the fixed 1/240 s substeps inside stepStones are
  // identical whatever dt carries them, and a sweeping predicate is
  // evaluated per substep, so 1/20 s frames give the same resting state
  // and the same switch points with a third of the loop overhead.
  for (let t = 0; t < 20 && field.some((s) => s.moving && !s.removed); t += 1 / 20) {
    const events = stepStones(field, 1 / 20, sweep, ctx);
    collisions += events.length;
    if (!contact) contact = ghostContact(events, ghost);
  }
  const finalRest = { x: ghost.x, y: ghost.y };
  return {
    stones: field,
    finalField: field,
    ghost,
    rest: finalRest,
    finalRest,
    contact,
    firstContact: contact,
    collisions,
    removed: ghost.removed,
    // Still moving at the cap is a timeout, not a rest: callers must not
    // read finalRest as where the stone stopped.
    timedOut: field.some((s) => s.moving && !s.removed),
    sweepSteps: counter.steps,
  };
}

// The honest margin around a promised rest point: the same delivery
// simulated at five weights across ±3 (clamped to the meter), played
// out to rest through collisions. Collision outcomes are not monotone
// in weight, so the span is the widest pair among the samples and any
// sample making contact flags contactRisk — the ellipse is a sampled
// spread, never a guaranteed coverage claim.
export function landingRange(stones, team, angle, weight, spin,
    sweeping = false, context = 1) {
  const samples = [-3, -1.5, 0, 1.5, 3].map((delta) => {
    const w = Math.min(100, Math.max(0, weight + delta));
    const sim = simulateShot(stones, team, angle, WEIGHT.speedFor(w),
      spin, sweeping, context);
    return { weight: w, rest: sim.finalRest, contact: Boolean(sim.contact) };
  });
  let lo = samples[0].rest;
  let hi = samples[samples.length - 1].rest;
  let span = 0;
  for (const a of samples) {
    for (const b of samples) {
      const d = Math.hypot(a.rest.x - b.rest.x, a.rest.y - b.rest.y);
      if (d > span) { span = d; lo = a.rest; hi = b.rest; }
    }
  }
  return {
    lo, hi, span, samples,
    contactRisk: samples.some((s) => s.contact),
  };
}
