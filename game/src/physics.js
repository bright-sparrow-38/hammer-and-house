// physics.js — the ice itself. Stones slide with constant friction, bend
// under their rotation, and collide as equal granite discs. The same step
// function drives the live game, the aim-preview ghost and the AI's shot
// search, so the dotted line the player plans with is the line the stone
// will really take. This is a deterministic curling-inspired model, not a
// full simulation of granite, pebble and angular momentum.
//
// Ice condition is not module state: every caller passes one explicit
// physics context ({ iceFactor, remainder }) from makePhysicsContext(),
// so preview, AI and the live delivery always read the same ice, and
// parallel simulations cannot overwrite each other.

import { ICE, SHEET } from './config.js';

// Fixed physics timestep. Frame time accumulates in the context and is
// consumed in whole 1/240 s steps, so the same delivery simulated at
// 30, 60 or 120 frames per second lands in the same place.
export const PHYSICS_STEP = 1 / 240;

let nextStoneId = 1;

export function makePhysicsContext(iceFactor = 1) {
  return {
    // 1.00 is the reference sheet; below that the ice runs fast (less
    // friction), above it slow and grippy. The factor multiplies friction
    // in every step, so the HUD number, the aim preview and the delivered
    // stone all agree about the ice.
    iceFactor: Math.max(0.85, Math.min(1.15, iceFactor)),
    remainder: 0, // unconsumed frame time, carried between steps
  };
}

// Callers may pass a context object or a bare ice factor (tests, one-off
// probes); a bare factor gets a throwaway context with no remainder.
function asContext(context) {
  if (context && typeof context === 'object') return context;
  return makePhysicsContext(typeof context === 'number' ? context : 1);
}

export function effectiveFriction(sweeping = false, iceFactor = 1) {
  return ICE.friction * iceFactor * (sweeping ? ICE.sweepFriction : 1);
}

export function makeStone(team, x, y) {
  return {
    id: nextStoneId++,
    team, x, y,
    vx: 0, vy: 0,
    spin: 0,            // +1 curls one way, -1 the other, 0 at rest
    angle: 0,           // handle rotation, for drawing
    moving: false,
    delivered: false,   // true for the stone currently being thrown
    touched: false,     // has it made contact this delivery (hog-line rule)
    removed: false,
    swept: false,       // being swept this frame (for trail + sound)
  };
}

// The preview ghost gets a reserved id outside the match sequence:
// aiming must never consume a real stone's id or disturb the allocator.
export const GHOST_STONE_ID = -1000000;
export function makeGhostStone(team, x, y) {
  const ghost = makeStone(team, x, y);
  ghost.id = GHOST_STONE_ID;
  nextStoneId--; // hand the id back; the ghost never owned it
  return ghost;
}

// The one way a stone comes to rest: velocity, spin and the moving flag
// clear together, whether friction died it, a collision stopped it, or
// it left the sheet. No stone is ever "stopped but still drifting".
export function stopStone(stone) {
  stone.vx = 0;
  stone.vy = 0;
  stone.spin = 0;
  stone.moving = false;
  stone.swept = false;
  return stone;
}

export function speedOf(stone) {
  return Math.hypot(stone.vx, stone.vy);
}

export function distanceToButton(stone) {
  return Math.hypot(stone.x - SHEET.houseX, stone.y - SHEET.houseY);
}

// Curl acceleration for a stone at this speed: gentle at release, strongest
// as the stone dies. Sweeping straightens the line by shrinking it — in
// this model sweeping reduces friction and curl, nothing more mystical.
export function curlAccel(stone, sweeping, speed = speedOf(stone)) {
  if (stone.spin === 0) return 0;
  const late = Math.min(1, Math.max(0.22, 1.18 - speed / 620));
  return stone.spin * ICE.curl * late * (sweeping ? ICE.sweepCurl : 1);
}

// Advance every stone by dt seconds of frame time, consumed in fixed
// PHYSICS_STEP increments from the context accumulator. `sweepingId` is
// the stone under the brushes (only the delivered stone may be swept),
// or a predicate stone -> boolean evaluated at every substep — the AI's
// sweeping policy rides in this way, so its switch points land on the
// same substep in the search simulation and the live delivery whatever
// the frame grouping. Returns collision events ({a, b, impact}) so the
// caller can play granite sounds and shake nothing.
export function stepStones(stones, dt, sweepingId = -1, context = 1) {
  const ctx = asContext(context);
  const events = [];
  ctx.remainder += dt;
  const steps = Math.floor((ctx.remainder + 1e-9) / PHYSICS_STEP);
  ctx.remainder = Math.max(0, ctx.remainder - steps * PHYSICS_STEP);
  for (let s = 0; s < steps; s++) {
    for (const stone of stones) {
      if (stone.removed || !stone.moving) continue;
      const sweeping = typeof sweepingId === 'function'
        ? Boolean(sweepingId(stone))
        : stone.id === sweepingId;
      stone.swept = sweeping;
      const speed = speedOf(stone);
      let finalSpeed = speed;
      if (speed > 0) {
        // Lateral curl, perpendicular to travel.
        const curl = curlAccel(stone, sweeping, speed);
        const px = -stone.vy / speed;
        const py = stone.vx / speed;
        stone.vx += px * curl * PHYSICS_STEP;
        stone.vy += py * curl * PHYSICS_STEP;
        // Friction opposes travel and never reverses it.
        const friction = effectiveFriction(sweeping, ctx.iceFactor);
        const curledSpeed = speedOf(stone);
        const newSpeed = Math.max(0, curledSpeed - friction * PHYSICS_STEP);
        if (newSpeed < ICE.stopSpeed && !willCollide(stones, stone)) {
          stopStone(stone);
          finalSpeed = 0;
        } else {
          const scale = newSpeed / curledSpeed;
          stone.vx *= scale; stone.vy *= scale;
          finalSpeed = newSpeed;
        }
      }
      stone.x += stone.vx * PHYSICS_STEP;
      stone.y += stone.vy * PHYSICS_STEP;
      stone.angle += stone.spin * ICE.spinRate * PHYSICS_STEP *
        Math.min(1, finalSpeed / 200);
      markOutOfPlay(stone);
    }
    collide(stones, events);
  }
  return events;
}

function willCollide(stones, stone) {
  const reach = SHEET.stoneR * 2 + 2;
  for (const other of stones) {
    if (other === stone || other.removed) continue;
    const dx = other.x - stone.x;
    const dy = other.y - stone.y;
    if (dx * dx + dy * dy < reach * reach) return true;
  }
  return false;
}

// A stone fully past a boundary is out of play and leaves the sheet.
function markOutOfPlay(stone) {
  const r = SHEET.stoneR;
  if (stone.x - r > SHEET.backX || stone.x + r < SHEET.left ||
      stone.y - r < SHEET.top || stone.y + r > SHEET.bottom) {
    stone.removed = true;
    stopStone(stone);
  }
}

// Equal-mass elastic collisions with a touch of granite liveliness. Along
// the line of centres the stones exchange velocity, scaled by restitution;
// a dead-centre hit stops the thrower and sends the target away, a glancing
// hit deflects both — which is where roll-outs and doubles come from.
//
// Centres can coincide (a stone delivered onto a resting one at the last
// substep, a restored guard, a constructed test). The separation normal
// then comes from the relative velocity; if that is also ~zero, a fixed
// axis oriented by stone id decides, so the pair always separates the
// same way regardless of array order. Separation happens before the
// impulse, and a stone left below stop speed is stopped outright —
// velocity and spin zeroed, never left creeping.
function collide(stones, events) {
  const diameter = SHEET.stoneR * 2;
  for (let i = 0; i < stones.length; i++) {
    const a = stones[i];
    if (a.removed) continue;
    for (let j = i + 1; j < stones.length; j++) {
      const b = stones[j];
      if (b.removed) continue;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      if (dx > diameter || dx < -diameter || dy > diameter || dy < -diameter) {
        continue; // bounding-box reject before the hypot
      }
      const dist = Math.hypot(dx, dy);
      if (dist >= diameter) continue;
      let nx;
      let ny;
      if (dist >= SHEET.stoneR) {
        nx = dx / dist;
        ny = dy / dist;
      } else {
        // Coincident or deeply overlapped — the moving stone may already
        // have crossed the centre, so the centre line can point backwards
        // and would teleport it through. Separate along relative velocity:
        // separate along the relative velocity, else along a fixed axis
        // with the lower id pushed back and the higher id pushed on.
        const rvx = a.vx - b.vx;
        const rvy = a.vy - b.vy;
        const relSpeed = Math.hypot(rvx, rvy);
        if (relSpeed > 1e-9) {
          nx = rvx / relSpeed;
          ny = rvy / relSpeed;
        } else {
          nx = a.id <= b.id ? 1 : -1;
          ny = 0;
        }
      }
      // Separate the overlap first so stones never fuse or stay stacked.
      const overlap = (diameter - dist) / 2;
      a.x -= nx * overlap; a.y -= ny * overlap;
      b.x += nx * overlap; b.y += ny * overlap;
      const relNormal = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny;
      if (relNormal <= 0) continue; // already parting; separation was enough
      const impulse = (relNormal * (1 + ICE.restitution)) / 2;
      const aBefore = { vx: a.vx, vy: a.vy };
      const bBefore = { vx: b.vx, vy: b.vy };
      const aSpin = a.spin;
      a.vx -= impulse * nx; a.vy -= impulse * ny;
      b.vx += impulse * nx; b.vy += impulse * ny;
      // A struck stone picks up a whisper of the thrower's turn; a stone
      // the collision leaves below stop speed stops dead, spin and all.
      if (speedOf(b) >= ICE.stopSpeed) {
        b.moving = true;
        if (b.spin === 0) b.spin = aSpin * 0.4;
      } else {
        stopStone(b);
      }
      if (speedOf(a) >= ICE.stopSpeed) {
        a.moving = true;
      } else {
        stopStone(a);
      }
      a.touched = true;
      b.touched = true;
      events.push({
        a, b, impact: relNormal,
        aBefore, bBefore,
        aAfter: { vx: a.vx, vy: a.vy },
        bAfter: { vx: b.vx, vy: b.vy },
      });
    }
  }
}

export function anyMoving(stones) {
  return stones.some((s) => !s.removed && s.moving);
}
