// preview.js — the aim-preview ghost. Simulates a delivery on a cloned
// sheet with the real physics step, twice over if asked: once left alone
// (the curl has its way) and once swept the whole way (farther, straighter).
// The dotted lines the player plans with are the lines the stone will
// really take; the polyline stops at first contact, promising a line,
// not a prophecy.

import { SHEET } from './config.js';
import { makeStone, stepStones } from './physics.js';

export function previewPath(stones, team, angle, speed, spin, sweeping = false) {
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
    const events = stepStones(field, 1 / 60, sweeping ? ghost.id : -1);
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
