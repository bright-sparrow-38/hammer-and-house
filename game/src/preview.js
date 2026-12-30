// preview.js — the aim-preview ghost and the full shot simulation behind
// it. Both run a delivery on a cloned sheet with the real physics step
// and the caller's explicit physics context: previewPath stops its
// polyline at first contact, promising a line, not a prophecy;
// simulateShot plays the delivery out to rest so the AI can score the
// position it would actually leave. The ghost carries a reserved id —
// aiming never consumes a real stone's id.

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

export function previewPath(stones, team, angle, speed, spin,
    sweeping = false, context = 1) {
  const { ghost, field } = ghostField(stones, team, angle, speed, spin);
  const ctx = contextOf(context);
  const points = [{ x: ghost.x, y: ghost.y }];
  let contact = null;
  for (let t = 0; t < 14 && ghost.moving && !ghost.removed; t += 1 / 60) {
    const events = stepStones(field, 1 / 60, sweeping ? ghost.id : -1, ctx);
    if (events.length > 0 && !contact) {
      const other = events[0].a === ghost ? events[0].b : events[0].a;
      contact = { x: ghost.x, y: ghost.y, hit: other };
      points.push({ x: ghost.x, y: ghost.y });
      break;
    }
    if (Math.hypot(ghost.x - points[points.length - 1].x,
                   ghost.y - points[points.length - 1].y) > 16) {
      points.push({ x: ghost.x, y: ghost.y });
    }
  }
  points.push({ x: ghost.x, y: ghost.y });
  return { points, rest: { x: ghost.x, y: ghost.y }, contact, removed: ghost.removed };
}

// Play a whole delivery out on clones: collisions, roll-outs and the
// final resting position of every stone, exactly as the live step would
// leave them. The AI's solveShot scores candidates with this; the live
// game never reads it, so it cannot disturb the match.
export function simulateShot(stones, team, angle, speed, spin,
    sweeping = false, context = 1) {
  const { ghost, field } = ghostField(stones, team, angle, speed, spin);
  const ctx = contextOf(context);
  let contact = null;
  let collisions = 0;
  // Frame grouping only: the fixed 1/240 s substeps inside stepStones are
  // identical whatever dt carries them, so 1/20 s frames give the same
  // resting state with a third of the loop overhead.
  for (let t = 0; t < 20 && field.some((s) => s.moving && !s.removed); t += 1 / 20) {
    const events = stepStones(field, 1 / 20, sweeping ? ghost.id : -1, ctx);
    collisions += events.length;
    if (events.length > 0 && !contact) {
      const other = events[0].a === ghost ? events[0].b : events[0].a;
      contact = { x: ghost.x, y: ghost.y, hit: other };
    }
  }
  return {
    stones: field,
    ghost,
    rest: { x: ghost.x, y: ghost.y },
    contact,
    collisions,
    removed: ghost.removed,
  };
}

// The honest margin around a promised rest point: the same delivery
// simulated at weight −3 and weight +3 (clamped to the meter), played
// out to rest through collisions. The HUD draws its landing-range
// ellipse from the real span between these two rests, so the margin
// grows where ±3 weight truly swings the outcome — a guard in the way
// makes it wide, open ice makes it a long thin band.
export function landingRange(stones, team, angle, weight, spin,
    sweeping = false, context = 1) {
  const restAt = (w) => simulateShot(stones, team, angle,
    WEIGHT.speedFor(Math.min(100, Math.max(0, w))), spin, sweeping,
    context).rest;
  const lo = restAt(weight - 3);
  const hi = restAt(weight + 3);
  return { lo, hi, span: Math.hypot(hi.x - lo.x, hi.y - lo.y) };
}
