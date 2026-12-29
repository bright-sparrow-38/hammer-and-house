// physics-rules.mjs — automated proof for the two P0 anchors: the physics
// parameters really move the stone, and the rules state machine settles
// every boundary the codex promises. Run: node tests/physics-rules.mjs

import { SHEET, WEIGHT } from '../game/src/config.js';
import {
  makeStone, setIceFactor, speedOf, stepStones,
} from '../game/src/physics.js';
import { previewPath } from '../game/src/preview.js';
import {
  currentScore, freeGuardViolation, newMatch, recordEnd, settleEnd,
  teamToThrow, violatesHogLine,
} from '../game/src/rules.js';
import { chooseCall } from '../game/src/ai.js';

let failures = 0;
function check(label, ok, detail = '') {
  console.log(`${ok ? 'PASS' : 'FAIL'} ${label} ${detail}`);
  if (!ok) failures++;
}
function placed(team, x, y) {
  const s = makeStone(team, x, y);
  return s;
}
function runToRest(stones, sweepingId = -1) {
  for (let t = 0; t < 30 && stones.some((s) => s.moving && !s.removed); t += 1 / 60) {
    stepStones(stones, 1 / 60, sweepingId);
  }
}

// --- physics: weight, spin, friction, sweeping, collision, rest ---------
setIceFactor(1);
const light = previewPath([], 0, 0, WEIGHT.speedFor(30), 1, false).rest;
const heavy = previewPath([], 0, 0, WEIGHT.speedFor(45), 1, false).rest;
check('weight decides travel', heavy.x > light.x + 150, `${light.x} -> ${heavy.x}`);

const curlIn = previewPath([], 0, 0, WEIGHT.speedFor(37), 1, false).rest;
const curlOut = previewPath([], 0, 0, WEIGHT.speedFor(37), -1, false).rest;
check('spin direction bends opposite ways',
  curlIn.y > SHEET.centerY + 20 && curlOut.y < SHEET.centerY - 20,
  `${curlIn.y} vs ${curlOut.y}`);

const swept = previewPath([], 0, 0, WEIGHT.speedFor(37), 1, true).rest;
check('sweeping runs farther and straighter',
  swept.x > curlIn.x + 80 && Math.abs(swept.y - SHEET.centerY) < Math.abs(curlIn.y - SHEET.centerY),
  JSON.stringify({ swept, curlIn }));

setIceFactor(0.9);
const fastIce = previewPath([], 0, 0, WEIGHT.speedFor(37), 1, false).rest;
setIceFactor(1.1);
const slowIce = previewPath([], 0, 0, WEIGHT.speedFor(37), 1, false).rest;
setIceFactor(1);
check('ice condition changes travel', fastIce.x > slowIce.x + 60,
  `${fastIce.x} vs ${slowIce.x}`);

// Collision: dead-centre hit stops the thrower, sends the target away.
const thrower = placed(0, 900, SHEET.centerY);
thrower.vx = 320; thrower.moving = true; thrower.delivered = true; thrower.spin = 1;
const target = placed(1, SHEET.houseX, SHEET.centerY);
const field = [thrower, target];
let collision = null;
for (let t = 0; t < 10 && field.some((s) => s.moving); t += 1 / 60) {
  const events = stepStones(field, 1 / 60);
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

// Rest stability: no jitter, no drift after stopping.
const restStone = placed(0, 700, SHEET.centerY);
restStone.vx = 120; restStone.moving = true; restStone.spin = 1;
runToRest([restStone]);
const restPos = { x: restStone.x, y: restStone.y };
for (let i = 0; i < 120; i++) stepStones([restStone], 1 / 60);
check('stopped stone does not jitter or drift',
  restStone.x === restPos.x && restStone.y === restPos.y && speedOf(restStone) === 0);

// --- rules: scoring, steal, blank, hammer, hog, FGZ, match end ----------
const house = (team, dx, dy) => placed(team, SHEET.houseX + dx, SHEET.houseY + dy);
check('closest stone counts its nearer stones',
  currentScore([house(0, 0, 0), house(0, 40, 0), house(1, 80, 0)]).points === 2);
check('empty house scores nobody', currentScore([]).team === -1);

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

const guard = placed(1, SHEET.hogX + 80, SHEET.centerY);
const before = [{ id: guard.id, team: 1, x: guard.x, y: guard.y, removed: false }];
const thrown = placed(0, SHEET.houseX, SHEET.centerY);
check('FGZ guard knocked out early is a violation',
  freeGuardViolation(before, [{ ...guard, removed: true }], thrown, 3) !== null);
check('FGZ opens after five stones',
  freeGuardViolation(before, [{ ...guard, removed: true }], thrown, 6) === null);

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

// --- AI situational calls --------------------------------------------------
const rival = { smarts: 1, error: 5, weightError: 1 };
const rng = () => 0.1;
const behind = newMatch(2);
behind.end = 6; behind.score = [6, 3]; behind.hammer = 0; behind.stonesThrown = 10;
check('AI behind late attacks the counter',
  chooseCall([house(0, 0, 0)], behind, rival, rng).type === 'takeout');
const ahead = newMatch(2);
ahead.end = 6; ahead.score = [2, 6]; ahead.hammer = 0; ahead.stonesThrown = 6;
check('AI ahead late protects its counter',
  chooseCall([house(1, 0, 0)], ahead, rival, rng).type === 'guard');

if (failures) {
  console.error(`${failures} physics/rules check(s) failed`);
  process.exit(1);
}
console.log('physics-rules: all checks passed');
