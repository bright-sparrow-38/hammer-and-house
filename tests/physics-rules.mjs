// physics-rules.mjs — automated proof for the physics and rules anchors:
// parameters really move the stone, collisions never fuse or creep,
// the free guard zone restores every disturbed guard, measured ties do
// not depend on array order, and frame rate does not change outcomes.
// Run: node tests/physics-rules.mjs

import { SHEET, WEIGHT } from '../game/src/config.js';
import {
  GHOST_STONE_ID, makeGhostStone, makePhysicsContext, makeStone,
  speedOf, stepStones, stopStone,
} from '../game/src/physics.js';
import { landingRange, previewPath, simulateShot } from '../game/src/preview.js';
import {
  applyDeliveryRulings, currentScore, freeGuardViolation, newMatch,
  recordEnd, settleEnd, teamToThrow, violatesHogLine,
} from '../game/src/rules.js';

let failures = 0;
let checks = 0;
function check(label, ok, detail = '') {
  checks++;
  console.log(`${ok ? 'PASS' : 'FAIL'} ${label} ${detail}`);
  if (!ok) failures++;
}
function placed(team, x, y) {
  return makeStone(team, x, y);
}
function runToRest(stones, sweepingId = -1, context = 1, dt = 1 / 60) {
  const ctx = context && typeof context === 'object'
    ? context : makePhysicsContext(context);
  for (let t = 0; t < 30 && stones.some((s) => s.moving && !s.removed); t += dt) {
    stepStones(stones, dt, sweepingId, ctx);
  }
  return ctx;
}
const near = (a, b, eps) => Math.abs(a - b) <= eps;

// --- physics: weight, spin, friction, sweeping, ice, fixed scene --------
const light = previewPath([], 0, 0, WEIGHT.speedFor(30), 1, false, 1).rest;
const heavy = previewPath([], 0, 0, WEIGHT.speedFor(45), 1, false, 1).rest;
check('weight decides travel', heavy.x > light.x + 150, `${light.x} -> ${heavy.x}`);

const curlIn = previewPath([], 0, 0, WEIGHT.speedFor(37), 1, false, 1).rest;
const curlOut = previewPath([], 0, 0, WEIGHT.speedFor(37), -1, false, 1).rest;
check('spin direction bends opposite ways',
  curlIn.y > SHEET.centerY + 20 && curlOut.y < SHEET.centerY - 20,
  `${curlIn.y} vs ${curlOut.y}`);

const swept = previewPath([], 0, 0, WEIGHT.speedFor(37), 1, true, 1).rest;
check('sweeping runs farther and straighter',
  swept.x > curlIn.x + 80 && Math.abs(swept.y - SHEET.centerY) < Math.abs(curlIn.y - SHEET.centerY),
  JSON.stringify({ swept, curlIn }));

// Parameter sensitivity: ice factor moves the rest point monotonically.
const iceRests = [0.9, 1, 1.1].map((f) =>
  previewPath([], 0, 0, WEIGHT.speedFor(37), 1, false, f).rest.x);
check('ice condition changes travel monotonically',
  iceRests[0] > iceRests[1] + 60 && iceRests[1] > iceRests[2] + 60,
  iceRests.map((x) => x.toFixed(1)).join(' > '));

// Fixed-scene regression: this delivery's rest point is a recorded
// baseline; physics changes must move it deliberately, not by accident.
check('fixed scene rest point holds its baseline',
  near(curlIn.x, 1015.7, 2) && near(curlIn.y, 553.2, 2),
  JSON.stringify(curlIn));

// Ice contexts are explicit and isolated: interleaved simulations on
// different ice cannot overwrite each other.
{
  const fast = placed(0, SHEET.hackX, SHEET.centerY);
  fast.vx = WEIGHT.speedFor(37); fast.spin = 1; fast.moving = true;
  const slow = placed(0, SHEET.hackX, SHEET.centerY);
  slow.vx = WEIGHT.speedFor(37); slow.spin = 1; slow.moving = true;
  const fastCtx = makePhysicsContext(0.9);
  const slowCtx = makePhysicsContext(1.1);
  for (let t = 0; t < 20 && (fast.moving || slow.moving); t += 1 / 60) {
    stepStones([fast], 1 / 60, -1, fastCtx);
    stepStones([slow], 1 / 60, -1, slowCtx);
  }
  check('parallel ice contexts stay isolated',
    near(fast.x, iceRests[0], 1) && near(slow.x, iceRests[2], 1),
    `${fast.x.toFixed(1)} vs ${slow.x.toFixed(1)}`);
}

// Preview and the delivered shot share one physics context: at fast,
// standard and grippy ice the previewed rest point is where the same
// delivery actually stops (empty sheet, so no contact truncates either).
for (const f of [0.85, 1, 1.15]) {
  const speed = WEIGHT.speedFor(37);
  const preview = previewPath([], 0, 0, speed, 1, false, f).rest;
  const delivered = simulateShot([], 0, 0, speed, 1, false, f).rest;
  check(`preview rest matches delivered rest at ice ${f}`,
    near(preview.x, delivered.x, 2) && near(preview.y, delivered.y, 2),
    `${preview.x.toFixed(1)},${preview.y.toFixed(1)} vs `
    + `${delivered.x.toFixed(1)},${delivered.y.toFixed(1)}`);
}

// Preview ghosts never consume a real stone id.
{
  const before = makeStone(0, 0, 0);
  for (let i = 0; i < 100; i++) {
    previewPath([], 0, 0, WEIGHT.speedFor(37), 1, false, 1);
    simulateShot([], 0, 0, WEIGHT.speedFor(37), 1, false, 1);
  }
  const after = makeStone(0, 0, 0);
  check('preview does not consume formal stone ids',
    after.id === before.id + 1, `${before.id} -> ${after.id}`);
  check('ghost stone carries the reserved id',
    makeGhostStone(0, 0, 0).id === GHOST_STONE_ID);
}

// Contact and rest are different events and are reported apart: the
// preview line ends at first contact, the simulation plays to final
// rest, and neither masquerades as the other.
{
  const target = placed(1, SHEET.houseX, SHEET.centerY);
  const speed = WEIGHT.speedFor(70);
  const preview = previewPath([target], 0, 0, speed, 1, false, 1);
  const sim = simulateShot([target], 0, 0, speed, 1, false, 1);
  check('preview reports first contact apart from final rest',
    Boolean(preview.firstContact) &&
    preview.firstContact.hit.id === target.id &&
    preview.pathEnd.x === preview.firstContact.x &&
    Boolean(sim.firstContact) && !sim.timedOut &&
    Math.hypot(sim.finalRest.x - sim.firstContact.x,
      sim.finalRest.y - sim.firstContact.y) > 10,
    JSON.stringify({
      contact: sim.firstContact && sim.firstContact.x,
      rest: sim.finalRest.x,
    }));
  const range = landingRange([target], 0, 0, 70, 1, false, 1);
  check('landing range samples five weights and flags contact risk',
    range.samples.length === 5 && range.contactRisk && range.span >= 0);
  const open = landingRange([], 0, 0, 40, 1, false, 1);
  check('landing range on open ice has no contact risk',
    !open.contactRisk && open.span > 20, `span ${open.span.toFixed(0)}`);
}

// --- collisions: transfer, angles, zero distance, stopping --------------
const thrower = placed(0, 900, SHEET.centerY);
thrower.vx = 320; thrower.moving = true; thrower.delivered = true; thrower.spin = 1;
const target = placed(1, SHEET.houseX, SHEET.centerY);
const field = [thrower, target];
let collision = null;
for (let t = 0; t < 10 && field.some((s) => s.moving); t += 1 / 60) {
  const events = stepStones(field, 1 / 60, -1, 1);
  if (events.length && !collision) collision = events[0];
}
check('collision transfers velocity',
  collision && Math.hypot(collision.bAfter.vx, collision.bAfter.vy) > 150 &&
  Math.hypot(collision.aAfter.vx, collision.aAfter.vy) <
    Math.hypot(collision.aBefore.vx, collision.aBefore.vy),
  JSON.stringify(collision && { a: collision.aAfter, b: collision.bAfter }));
check('target moved, thrower stayed near contact',
  target.x > SHEET.houseX + 40 && thrower.x < SHEET.houseX + 10,
  `${thrower.x}, ${target.x}`);

// Collision-angle regression: a wider offset deflects the target more
// sideways and leaves the thrower with more of its speed.
{
  const outcomes = [0, 12, 24, 33].map((offset) => {
    const a = placed(0, 940, SHEET.centerY);
    a.vx = 300; a.moving = true; a.delivered = true;
    const b = placed(1, SHEET.houseX, SHEET.centerY + offset);
    let ev = null;
    for (let t = 0; t < 10 && !ev; t += 1 / 60) {
      const events = stepStones([a, b], 1 / 60, -1, 1);
      if (events.length) ev = events[0];
    }
    return {
      targetAngle: Math.abs(Math.atan2(ev.bAfter.vy, ev.bAfter.vx)),
      throwerSpeed: Math.hypot(ev.aAfter.vx, ev.aAfter.vy),
    };
  });
  check('glancing hits deflect more and retain more speed',
    outcomes.every((o, i) => i === 0 ||
      (o.targetAngle > outcomes[i - 1].targetAngle &&
       o.throwerSpeed > outcomes[i - 1].throwerSpeed)),
    JSON.stringify(outcomes.map((o) => [
      o.targetAngle.toFixed(3), Math.round(o.throwerSpeed)])));
}

// Zero-distance collision: centres exactly coincident, one stone moving.
{
  const a = placed(0, 950, SHEET.centerY);
  a.vx = 220; a.spin = 1; a.moving = true; a.delivered = true;
  const b = placed(1, 950, SHEET.centerY);
  runToRest([a, b]);
  const dist = Math.hypot(a.x - b.x, a.y - b.y);
  check('coincident centres separate along relative velocity',
    dist >= SHEET.stoneR * 2 - 0.01 && b.x > a.x, `dist ${dist.toFixed(2)}`);
}
// Near-coincident centres.
{
  const a = placed(0, 950, SHEET.centerY);
  a.vx = 180; a.vy = 40; a.moving = true; a.delivered = true;
  const b = placed(1, 950.01, SHEET.centerY + 0.01);
  runToRest([a, b]);
  const dist = Math.hypot(a.x - b.x, a.y - b.y);
  check('near-coincident centres separate without fusing',
    dist >= SHEET.stoneR * 2 - 0.01, `dist ${dist.toFixed(2)}`);
}
// Coincident and both at rest: the id-ordered fixed axis decides, and
// array order cannot change the outcome.
{
  const mk = () => [placed(0, 950, SHEET.centerY), placed(1, 950, SHEET.centerY)];
  const [a1, b1] = mk();
  stepStones([a1, b1], 1 / 60, -1, 1);
  const [a2, b2] = mk();
  stepStones([b2, a2], 1 / 60, -1, 1);
  check('stationary coincident pair separates by id, order-free',
    a1.x < b1.x && a2.x < b2.x &&
    near(Math.hypot(a1.x - b1.x, a1.y - b1.y), SHEET.stoneR * 2, 0.01),
    `${a1.x},${b1.x} / ${a2.x},${b2.x}`);
}
// A cluster struck at once: no pair left overlapping or tunnelled through.
{
  const stones = [
    placed(1, 1000, SHEET.centerY), placed(1, 1010, SHEET.centerY + 8),
    placed(0, 990, SHEET.centerY - 10), placed(1, 1020, SHEET.centerY - 4),
  ];
  const a = placed(0, 900, SHEET.centerY);
  a.vx = 420; a.moving = true; a.delivered = true;
  stones.push(a);
  runToRest(stones);
  let minDist = Infinity;
  for (let i = 0; i < stones.length; i++) {
    for (let j = i + 1; j < stones.length; j++) {
      if (stones[i].removed || stones[j].removed) continue;
      minDist = Math.min(minDist,
        Math.hypot(stones[i].x - stones[j].x, stones[i].y - stones[j].y));
    }
  }
  check('multi-stone cluster settles without overlap',
    minDist >= SHEET.stoneR * 2 - 0.05, `min pair ${minDist.toFixed(2)}`);
}

// Collision stop: below stop speed means velocity and spin exactly zero,
// and the stone never creeps afterwards.
{
  const a = placed(0, 900, SHEET.centerY);
  a.vx = 10; a.spin = 1; a.moving = true; a.delivered = true;
  const b = placed(1, 930, SHEET.centerY);
  stepStones([a, b], 1 / 60, -1, 1);
  const pos = { x: a.x, y: a.y };
  for (let i = 0; i < 120; i++) stepStones([a], 1 / 60, -1, 1);
  check('collision-stopped stone is exactly at rest, no drift',
    !a.moving && a.vx === 0 && a.vy === 0 && a.spin === 0 &&
    a.x === pos.x && a.y === pos.y,
    JSON.stringify({ vx: a.vx, vy: a.vy, spin: a.spin }));
  const c = placed(0, 700, SHEET.centerY);
  c.vx = 3; c.vy = -2; c.spin = -1; c.moving = true;
  stopStone(c);
  check('stopStone clears velocity, spin and moving together',
    c.vx === 0 && c.vy === 0 && c.spin === 0 && !c.moving);
}

// Rest stability: no jitter, no drift after natural stopping.
const restStone = placed(0, 700, SHEET.centerY);
restStone.vx = 120; restStone.moving = true; restStone.spin = 1;
runToRest([restStone]);
const restPos = { x: restStone.x, y: restStone.y };
for (let i = 0; i < 120; i++) stepStones([restStone], 1 / 60, -1, 1);
check('stopped stone does not jitter or drift',
  restStone.x === restPos.x && restStone.y === restPos.y && speedOf(restStone) === 0);

// Fixed timestep: the same delivery at 30/60/120/240 fps, collision and
// all, lands in the same place.
{
  const rests = [1 / 30, 1 / 60, 1 / 120, 1 / 240].map((dt) => {
    const a = placed(0, SHEET.hackX, SHEET.centerY);
    a.vx = Math.cos(-0.1) * 430; a.vy = Math.sin(-0.1) * 430;
    a.spin = 1; a.moving = true; a.delivered = true;
    const b = placed(1, SHEET.houseX - 40, SHEET.centerY + 30);
    runToRest([a, b], -1, 1, dt);
    return { ax: a.x, ay: a.y, bx: b.x, by: b.y };
  });
  const spread = Math.max(...rests.map((r) =>
    Math.hypot(r.ax - rests[0].ax, r.ay - rests[0].ay) +
    Math.hypot(r.bx - rests[0].bx, r.by - rests[0].by)));
  check('frame rate does not change the outcome', spread < 0.05,
    `spread ${spread.toFixed(4)}px`);
}

// --- rules: scoring, measured tie, steal, blank, hammer, hog ------------
const house = (team, dx, dy) => placed(team, SHEET.houseX + dx, SHEET.houseY + dy);
check('closest stone counts its nearer stones',
  currentScore([house(0, 0, 0), house(0, 40, 0), house(1, 80, 0)]).points === 2);
check('empty house scores nobody', currentScore([]).team === -1);

// Measured tie: exact equality, either array order, nobody counts.
{
  const a = house(0, 40, 0);
  const b = house(1, -40, 0);
  const s1 = currentScore([a, b]);
  const s2 = currentScore([b, a]);
  check('exactly equidistant counters are a measured tie, order-free',
    s1.tied && s2.tied && s1.team === -1 && s1.points === 0 &&
    s1.tiedStones.length === 2);
  const settled = settleEnd([a, b], 1);
  check('measured tie settles blank and keeps hammer',
    settled.blank && settled.tied && settled.nextHammer === 1);
}
// Several stones tied at the measure.
{
  const s = currentScore([house(0, 30, 0), house(1, -30, 0), house(0, 0, 30)]);
  check('multiple equidistant stones tie together',
    s.tied && s.tiedStones.length === 3 && s.points === 0);
}
// Near the margin: inside half a pixel ties, outside it counts.
{
  const inside = currentScore([house(0, 40, 0), house(1, -40.4, 0)]);
  const outside = currentScore([house(0, 40, 0), house(1, -40.6, 0)]);
  check('tie margin is half a pixel, both sides honoured',
    inside.tied && !outside.tied && outside.team === 0 && outside.points === 1);
  // A second counter inside the margin of the opponent's best does not count.
  const marginal = currentScore([house(0, 10, 0), house(0, 30, 0), house(1, -30.4, 0)]);
  check('counter inside the tie margin of their best does not count',
    marginal.team === 0 && marginal.points === 1);
}

const scored = settleEnd([house(0, 0, 0)], 0);
check('scoring with hammer hands it over',
  scored.points === 1 && !scored.steal && scored.nextHammer === 1);
const steal = settleEnd([house(0, 0, 0), house(0, 30, 0)], 1);
check('scoring without hammer is a steal, hammer retained',
  steal.steal && steal.points === 2 && steal.nextHammer === 1);
const blank = settleEnd([placed(0, 600, SHEET.centerY)], 1);
check('blank end keeps hammer', blank.blank && blank.nextHammer === 1);

check('non-hammer leads, hammer throws last',
  teamToThrow(1, 0) === 0 && teamToThrow(1, 15) === 1 && teamToThrow(0, 15) === 0);

const hogged = placed(0, SHEET.hogX - 40, SHEET.centerY);
hogged.delivered = true;
check('short untouched stone hogs', violatesHogLine(hogged));
hogged.touched = true;
check('touched stone survives the hog line', !violatesHogLine(hogged));

// --- free guard zone: every disturbed guard, every boundary -------------
function fgzScene(guardSpecs) {
  const guards = guardSpecs.map(([x, y]) => placed(1, x, y));
  const snapshot = guards.map((g) => ({ ...g }));
  const thrown = placed(0, SHEET.houseX, SHEET.centerY);
  thrown.delivered = true;
  return { guards, snapshot, thrown, stones: [...guards, thrown] };
}
{
  // Single guard knocked out.
  const { guards, snapshot, thrown, stones } =
    fgzScene([[SHEET.hogX + 60, SHEET.centerY]]);
  guards[0].removed = true;
  const v = freeGuardViolation(snapshot, stones, thrown, 3);
  check('FGZ single guard knocked out is a violation',
    v && v.guards.length === 1 && v.guards[0].id === guards[0].id);
}
{
  // One guard knocked out triggers the ruling; the other guard, legally
  // pushed into the house by the same delivery, is restored too because
  // the whole pre-delivery field comes back — but only the knocked-out
  // guard is the protected cause.
  const { guards, snapshot, thrown, stones } = fgzScene([
    [SHEET.hogX + 60, SHEET.centerY - 30],
    [SHEET.hogX + 90, SHEET.centerY + 70],
  ]);
  guards[0].x = SHEET.houseX; guards[0].y = SHEET.centerY; // pushed in: legal
  guards[1].removed = true;                                 // knocked out
  const { violation } = applyDeliveryRulings(stones, thrown, snapshot, 4);
  check('FGZ violation restores the whole field, cause is the removed guard',
    violation && violation.protectedGuards.length === 1 &&
    violation.protectedGuards[0].id === guards[1].id &&
    violation.restoredStones.length === 2 &&
    guards[0].x === snapshot[0].x && guards[0].y === snapshot[0].y &&
    guards[1].x === snapshot[1].x && !guards[1].removed &&
    guards.every((g) => !g.moving && g.vx === 0 && g.vy === 0 && g.spin === 0) &&
    thrown.removed);
}
{
  // Legal displacement alone is fair play: into the house, sideways, or
  // ticked back over the hog line while still in play. The fifth stone
  // is protected; the sixth may clear the guard outright.
  const { guards, snapshot, thrown, stones } = fgzScene([
    [SHEET.hogX + 60, SHEET.centerY],
    [SHEET.hogX + 90, SHEET.centerY - 70],
  ]);
  guards[0].x = SHEET.houseX - 20; guards[0].y = SHEET.centerY;
  guards[1].x = SHEET.hogX - 30;
  check('FGZ legal displacement into house or over hog is no violation',
    freeGuardViolation(snapshot, stones, thrown, 5) === null);
  guards[0].removed = true;
  check('FGZ fifth stone protected, sixth stone may clear',
    freeGuardViolation(snapshot, stones, thrown, 5) !== null &&
    freeGuardViolation(snapshot, stones, thrown, 6) === null);
}
{
  // Chain collision: two protected guards out, a counter and an own
  // stone displaced — everything returns to the pre-delivery field.
  const guardA = placed(1, SHEET.hogX + 60, SHEET.centerY - 40);
  const guardB = placed(1, SHEET.hogX + 60, SHEET.centerY + 90);
  const counter = placed(1, SHEET.houseX, SHEET.centerY);
  const own = placed(0, SHEET.houseX - 60, SHEET.centerY + 60);
  const field = [guardA, guardB, counter, own];
  const snapshot = field.map((s) => ({ ...s }));
  const thrown = placed(0, SHEET.houseX + 40, SHEET.centerY);
  thrown.delivered = true;
  guardA.removed = true;
  guardB.removed = true;
  counter.x += 120; counter.removed = true;
  own.x -= 90; own.vx = 50; own.moving = true;
  const { violation } = applyDeliveryRulings(
    [...field, thrown], thrown, snapshot, 3);
  check('FGZ chain collision restores counters and own stones too',
    violation && violation.protectedGuards.length === 2 &&
    violation.restoredStones.length === 4 &&
    field.every((s, i) => s.x === snapshot[i].x && s.y === snapshot[i].y &&
      !s.removed && !s.moving && s.vx === 0) &&
    thrown.removed &&
    currentScore(field).team === 1);
}
{
  // Ticked back over the hog line but still in play: protection is
  // inherited for the next stone, and knocking it out then violates.
  const { guards, snapshot, thrown, stones } = fgzScene([
    [SHEET.hogX + 60, SHEET.centerY],
  ]);
  guards[0].x = SHEET.hogX - 25;
  applyDeliveryRulings(stones, thrown, snapshot, 3);
  check('FGZ guard ticked over hog keeps protection',
    guards[0].fgzProtected === true && !guards[0].removed);
  const snap2 = guards.map((g) => ({ ...g }));
  const thrown2 = placed(0, SHEET.houseX, SHEET.centerY);
  thrown2.delivered = true;
  guards[0].removed = true;
  check('FGZ inherited protection still bites next stone',
    freeGuardViolation(snap2, [...guards, thrown2], thrown2, 4) !== null);
}
{
  // A guard that only moves inside the zone is fair play.
  const { guards, snapshot, thrown, stones } =
    fgzScene([[SHEET.hogX + 60, SHEET.centerY]]);
  guards[0].x += 15; guards[0].y += 10;
  check('FGZ guard moving inside the zone is no violation',
    freeGuardViolation(snapshot, stones, thrown, 3) === null);
  // Own guards are never protected from their own team.
  const own = placed(0, SHEET.hogX + 80, SHEET.centerY);
  const ownSnap = [{ id: own.id, team: 0, x: own.x, y: own.y, removed: false }];
  own.removed = true;
  check('FGZ does not protect the thrower\'s own guard',
    freeGuardViolation(ownSnap, [own, thrown], thrown, 3) === null);
}

// Match end: regulation win, tie goes to extra end, extra end settles.
const m1 = newMatch(0);
m1.end = 6; m1.score = [5, 4];
recordEnd(m1, settleEnd([house(0, 0, 0)], 0));
check('last end settles the match', m1.over && m1.winner === 0);
const m2 = newMatch(0);
m2.end = 6; m2.score = [4, 4];
recordEnd(m2, settleEnd([], 0));
check('tie after six plays an extra end', !m2.over && m2.end === 7);
recordEnd(m2, settleEnd([house(1, 0, 0)], 0));
check('extra end settles the tie', m2.over && m2.winner === 1);

if (failures) {
  console.error(`${failures}/${checks} physics/rules check(s) failed`);
  process.exit(1);
}
console.log(`physics-rules: all ${checks} checks passed`);
