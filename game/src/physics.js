// physics.js — the ice itself. Stones slide with constant friction, bend
// under their rotation, and collide as equal granite discs. The same step
// function drives the live game and the aim-preview ghost, so the dotted
// line the player plans with is the line the stone will really take.

import { ICE, SHEET } from './config.js';

let nextStoneId = 1;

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

export function speedOf(stone) {
  return Math.hypot(stone.vx, stone.vy);
}

export function distanceToButton(stone) {
  return Math.hypot(stone.x - SHEET.houseX, stone.y - SHEET.houseY);
}

// Curl acceleration for a stone at this speed: gentle at release, strongest
// as the stone dies. Sweeping straightens the line by shrinking it.
function curlAccel(stone, sweeping) {
  if (stone.spin === 0) return 0;
  const speed = speedOf(stone);
  const late = Math.min(1, Math.max(0.22, 1.18 - speed / 620));
  return stone.spin * ICE.curl * late * (sweeping ? ICE.sweepCurl : 1);
}

// Advance every stone by dt seconds. `sweepingId` is the stone under the
// brushes (only the delivered stone may be swept). Returns collision events
// ({a, b, impact}) so the caller can play granite sounds and shake nothing.
export function stepStones(stones, dt, sweepingId = -1) {
  const events = [];
  const sub = Math.max(1, Math.ceil(dt / (1 / 240)));
  const h = dt / sub;
  for (let s = 0; s < sub; s++) {
    for (const stone of stones) {
      if (stone.removed || !stone.moving) continue;
      const sweeping = stone.id === sweepingId;
      stone.swept = sweeping;
      const speed = speedOf(stone);
      if (speed > 0) {
        // Lateral curl, perpendicular to travel.
        const curl = curlAccel(stone, sweeping);
        const px = -stone.vy / speed;
        const py = stone.vx / speed;
        stone.vx += px * curl * h;
        stone.vy += py * curl * h;
        // Friction opposes travel and never reverses it.
        const friction = ICE.friction * (sweeping ? ICE.sweepFriction : 1);
        const newSpeed = Math.max(0, speedOf(stone) - friction * h);
        if (newSpeed < ICE.stopSpeed && !willCollide(stones, stone)) {
          stone.vx = 0; stone.vy = 0; stone.moving = false; stone.spin = 0;
        } else {
          const scale = newSpeed / speedOf(stone);
          stone.vx *= scale; stone.vy *= scale;
        }
      }
      stone.x += stone.vx * h;
      stone.y += stone.vy * h;
      stone.angle += stone.spin * ICE.spinRate * h * Math.min(1, speedOf(stone) / 200);
      markOutOfPlay(stone);
    }
    collide(stones, events);
  }
  return events;
}

function willCollide(stones, stone) {
  for (const other of stones) {
    if (other === stone || other.removed) continue;
    const d = Math.hypot(other.x - stone.x, other.y - stone.y);
    if (d < SHEET.stoneR * 2 + 2) return true;
  }
  return false;
}

// A stone fully past a boundary is out of play and leaves the sheet.
function markOutOfPlay(stone) {
  const r = SHEET.stoneR;
  if (stone.x - r > SHEET.backX || stone.x + r < SHEET.left ||
      stone.y - r < SHEET.top || stone.y + r > SHEET.bottom) {
    stone.removed = true;
    stone.moving = false;
    stone.vx = 0; stone.vy = 0;
  }
}

// Equal-mass elastic collisions with a touch of granite liveliness. Along
// the line of centres the stones exchange velocity, scaled by restitution;
// a dead-centre hit stops the thrower and sends the target away, a glancing
// hit deflects both — which is where roll-outs and doubles come from.
function collide(stones, events) {
  const diameter = SHEET.stoneR * 2;
  for (let i = 0; i < stones.length; i++) {
    const a = stones[i];
    if (a.removed) continue;
    for (let j = i + 1; j < stones.length; j++) {
      const b = stones[j];
      if (b.removed) continue;
      if (!a.moving && !b.moving) continue;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const dist = Math.hypot(dx, dy);
      if (dist === 0 || dist >= diameter) continue;
      const nx = dx / dist;
      const ny = dy / dist;
      // Separate the overlap so stones never fuse.
      const overlap = (diameter - dist) / 2;
      a.x -= nx * overlap; a.y -= ny * overlap;
      b.x += nx * overlap; b.y += ny * overlap;
      const relNormal = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny;
      if (relNormal <= 0) continue; // already parting
      const impulse = (relNormal * (1 + ICE.restitution)) / 2;
      a.vx -= impulse * nx; a.vy -= impulse * ny;
      b.vx += impulse * nx; b.vy += impulse * ny;
      a.moving = speedOf(a) >= ICE.stopSpeed;
      b.moving = speedOf(b) >= ICE.stopSpeed;
      if (b.moving && b.spin === 0) b.spin = a.spin * 0.4;
      a.touched = true;
      b.touched = true;
      events.push({ a, b, impact: relNormal });
    }
  }
}

export function anyMoving(stones) {
  return stones.some((s) => !s.removed && s.moving);
}

// Simulate a delivery on a cloned sheet and return the path points plus
// where the ghost stone ends up. Used for the aim preview and by the AI to
// check its own call before throwing. Stops the polyline at first contact
// so the preview promises a line, not a prophecy.
export function previewPath(stones, team, angle, speed, spin) {
  const ghost = makeStone(team, SHEET.hackX, SHEET.centerY);
  ghost.vx = Math.cos(angle) * speed;
  ghost.vy = Math.sin(angle) * speed;
  ghost.spin = spin;
  ghost.moving = true;
  ghost.delivered = true;
  const clones = stones.filter((s) => !s.removed).map((s) => ({ ...s }));
  const field = [...clones, ghost];
  const points = [{ x: ghost.x, y: ghost.y }];
  let contact = null;
  for (let t = 0; t < 14 && ghost.moving && !ghost.removed; t += 1 / 60) {
    const events = stepStones(field, 1 / 60);
    if (events.length > 0 && !contact) {
      const other = events[0].a === ghost ? events[0].b : events[0].a;
      contact = { x: ghost.x, y: ghost.y, hit: other };
      points.push({ x: ghost.x, y: ghost.y });
      break;
    }
    if (points.length === 0 ||
        Math.hypot(ghost.x - points[points.length - 1].x,
                   ghost.y - points[points.length - 1].y) > 16) {
      points.push({ x: ghost.x, y: ghost.y });
    }
  }
  points.push({ x: ghost.x, y: ghost.y });
  return { points, rest: { x: ghost.x, y: ghost.y }, contact, removed: ghost.removed };
}
