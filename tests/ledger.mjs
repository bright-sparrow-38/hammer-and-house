// ledger.mjs — headless check that the screenshot story adds up: hammer
// retention after a steal, end sums, steals, career arithmetic and the
// preview promise the final frame keeps. Run: node tests/ledger.mjs

import { stageShot } from '../game/src/staging.js';
import { previewPath } from '../game/src/preview.js';
import { WEIGHT } from '../game/src/config.js';
import { currentScore } from '../game/src/rules.js';
import { dailyStreak } from '../game/src/save.js';

let failures = 0;
function check(label, ok, detail = '') {
  console.log(`${ok ? 'PASS' : 'FAIL'} ${label} ${detail}`);
  if (!ok) failures++;
}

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
const speed = WEIGHT.speedFor(aim.weight);
const unswept = previewPath(aim.stones, 0, aim.aimAngle, speed, aim.spin, false);
const swept = previewPath(aim.stones, 0, aim.aimAngle, speed, aim.spin, true);
check('no-sweep preview curls in at (976,417)',
  Math.round(unswept.rest.x) === 976 && Math.round(unswept.rest.y) === 417 &&
  !unswept.contact, JSON.stringify(unswept.rest));
check('swept preview runs straighter into the guard', Boolean(swept.contact),
  JSON.stringify(swept.contact));
const hammerStone = clear.stones[clear.stones.length - 1];
check('final hammer stone rests where preview promised',
  hammerStone.x === 976 && hammerStone.y === 417);
check('final house counts three', currentScore(clear.stones).points === 3);

const codex = stageShot('codex');
check('career entering match 9W/5L, final 10W/5L in 15',
  codex.career.wins === 9 && codex.career.matches === 14 &&
  clear.career.wins === 10 && clear.career.matches === 15);
check('career steals 6 entering, 8 after two more',
  codex.career.steals === 6 && clear.career.steals === 8);
check('daily streak 4 on 29 Dec 2026',
  dailyStreak(codex.career, new Date(2026, 11, 29)) === 4);

if (failures) {
  console.error(`${failures} ledger check(s) failed`);
  process.exit(1);
}
console.log('ledger: all checks passed');
