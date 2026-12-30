// ledger.mjs — headless check that the screenshot story adds up and that
// every number in it comes from the deterministic replay: hammer
// retention after a steal, end sums, steals, career arithmetic, the
// cover frame's telemetry read off the simulated stone, and the final
// frame settled through the real rules. The fixture coordinates below
// are golden regression values for the replay, not claims about a real
// match. Run: node tests/ledger.mjs

import { REPLAY, stageShot } from '../game/src/staging.js';
import { landingRange, previewPath } from '../game/src/preview.js';
import { WEIGHT } from '../game/src/config.js';
import {
  curlAccel, effectiveFriction, speedOf,
} from '../game/src/physics.js';
import { currentScore } from '../game/src/rules.js';
import { dailyStreak } from '../game/src/save.js';

let failures = 0;
let checks = 0;
function check(label, ok, detail = '') {
  checks++;
  console.log(`${ok ? 'PASS' : 'FAIL'} ${label} ${detail}`);
  if (!ok) failures++;
}
const near = (a, b, eps) => Math.abs(a - b) <= eps;

const clear = stageShot('clear');
const { match } = clear;
check('final score 8-4', match.score[0] === 8 && match.score[1] === 4,
  JSON.stringify(match.score));
check('six ends recorded', match.endScores.length === 6);
const sums = [0, 1].map((t) =>
  match.endScores.reduce((sum, e) => sum + e.points[t], 0));
check('end sums match final', sums[0] === 8 && sums[1] === 4, JSON.stringify(sums));

// Hammer chain: scoring team hands hammer over; a steal therefore leaves
// hammer with the team that held it. Rebuild the chain from end 1.
let hammer = match.endScores[0].hammer;
let steals = [0, 0];
let chainOk = true;
for (const end of match.endScores) {
  if (end.hammer !== hammer) chainOk = false;
  const scorer = end.points[0] > 0 ? 0 : end.points[1] > 0 ? 1 : -1;
  if (scorer >= 0 && scorer !== end.hammer) steals[scorer]++;
  if (scorer >= 0) hammer = 1 - scorer;
}
check('hammer dots follow the rules', chainOk,
  match.endScores.map((e) => e.hammer).join(','));
check('two Lanterns steals', steals[0] === 2 && match.steals[0] === 2,
  JSON.stringify(steals));
check('best end 3', match.bestEnd[0] === 3);

const aim = stageShot('aim');
check('aim: 5-4, hammer Lanterns, counting 2',
  aim.match.score[0] === 5 && aim.match.score[1] === 4 &&
  aim.match.hammer === 0 && currentScore(aim.stones).points === 2);
check('aim: fifteen stones gone, hammer in hand',
  aim.match.stonesThrown === 15);
check('aim settings are the replay inputs',
  aim.aimAngle === REPLAY.angle && aim.weight === REPLAY.weight &&
  aim.spin === REPLAY.spin && aim.physics.iceFactor === REPLAY.iceFactor);
const speed = WEIGHT.speedFor(aim.weight);
const unswept = previewPath(aim.stones, 0, aim.aimAngle, speed, aim.spin,
  false, aim.physics);
const swept = previewPath(aim.stones, 0, aim.aimAngle, speed, aim.spin,
  true, aim.physics);
check('no-sweep preview dies short in the house, no contact',
  near(unswept.rest.x, 927.7, 2) && near(unswept.rest.y, 426.7, 2) &&
  !unswept.contact, JSON.stringify(unswept.rest));
check('swept-all-way preview runs straighter into the guard',
  Boolean(swept.contact), JSON.stringify(swept.contact && swept.contact.hit.team));

// Landing-range ellipse span is the simulated ±3 weight spread: on open
// ice a draw-weight ±3 is a long band well over 100px, and in the aim
// frame the guards make ±3 swing wider still. A fixed-size ellipse
// (the old 46px radius) would fail both magnitudes.
const openRange = landingRange([], 0, 0, 40, 1, false, 1);
check('±3 weight span on open ice is a real long band',
  openRange.hi.x > openRange.lo.x && openRange.span > 100 &&
  openRange.span < 260, JSON.stringify(openRange));
const aimRange = landingRange(aim.stones, 0, aim.aimAngle, aim.weight,
  aim.spin, false, aim.physics);
check('±3 weight span in the aim frame reflects the guard swing',
  aimRange.span > 100, JSON.stringify(aimRange));

// Cover frame: a frozen replay, checked against its own state.
const play = stageShot('play');
const runner = play.stones[play.stones.length - 1];
check('cover: hammer stone running at the capture line',
  runner.delivered && runner.moving &&
  runner.x >= REPLAY.captureX && runner.x < REPLAY.captureX + 6,
  `${runner.x.toFixed(1)},${runner.y.toFixed(1)}`);
check('cover: counting two, sixteen thrown, brushes up',
  currentScore(play.stones).points === 2 &&
  play.match.stonesThrown === 16 && play.sweeping === false);
const runnerSpeed = speedOf(runner);
check('cover telemetry is read off the simulated stone',
  play.telemetry.speed === Math.round(runnerSpeed) &&
  play.telemetry.curl === Math.abs(curlAccel(runner, false)).toFixed(1) &&
  play.telemetry.travelLeft === Math.round(
    (runnerSpeed * runnerSpeed) / (2 * effectiveFriction(false, REPLAY.iceFactor))),
  JSON.stringify(play.telemetry));
check('cover brush trail was laid by the replay sweeping window',
  play.brushTrail.length >= 20 &&
  play.brushTrail.every((m) => m.x > REPLAY.sweepFromX &&
    m.x < REPLAY.sweepUntilX + 30 && m.life > 0),
  `${play.brushTrail.length} marks`);
check('cover sweepers ride with the stone',
  play.sweepers.length === 2 &&
  play.sweepers.every((s) => near(s.x, runner.x + 26, 0.01)));
check('cover future trace ends where the clear frame rests',
  near(play.coverFuture.rest.x, clear.stones[clear.stones.length - 1].x, 0.01) &&
  near(play.coverFuture.rest.y, clear.stones[clear.stones.length - 1].y, 0.01),
  JSON.stringify(play.coverFuture.rest));

// Determinism: staging the same frame twice gives the same state.
const playAgain = stageShot('play');
const runnerAgain = playAgain.stones[playAgain.stones.length - 1];
check('replay is deterministic across stagings',
  runnerAgain.x === runner.x && runnerAgain.y === runner.y &&
  playAgain.telemetry.speed === play.telemetry.speed &&
  playAgain.telemetry.travelLeft === play.telemetry.travelLeft);

const hammerStone = clear.stones[clear.stones.length - 1];
check('final hammer stone rests at the replay rest point',
  near(hammerStone.x, 976.3, 2) && near(hammerStone.y, 417.5, 2) &&
  !hammerStone.moving && hammerStone.vx === 0 && hammerStone.vy === 0,
  `${hammerStone.x.toFixed(1)},${hammerStone.y.toFixed(1)}`);
check('final house counts three', currentScore(clear.stones).points === 3);
check('final end was settled, not written in',
  clear.lastEnd && clear.lastEnd.scoringTeam === 0 &&
  clear.lastEnd.points === 3 && match.winner === 0 && match.over);

const codex = stageShot('codex');
check('career entering match 9W/5L, final 10W/5L in 15',
  codex.career.wins === 9 && codex.career.matches === 14 &&
  clear.career.wins === 10 && clear.career.matches === 15);
check('career steals 6 entering, 8 after two more',
  codex.career.steals === 6 && clear.career.steals === 8);
check('career stones thrown adds a full match of Lanterns stones',
  clear.career.stonesThrown ===
    codex.career.stonesThrown + match.endScores.length * 8,
  `${codex.career.stonesThrown} -> ${clear.career.stonesThrown}`);
check('daily streak 4 on 29 Dec 2026 (UTC)',
  dailyStreak(codex.career, new Date(Date.UTC(2026, 11, 29))) === 4 &&
  codex.dailyLabel === '29 DEC 2026');

if (failures) {
  console.error(`${failures}/${checks} ledger check(s) failed`);
  process.exit(1);
}
console.log(`ledger: all ${checks} checks passed`);
