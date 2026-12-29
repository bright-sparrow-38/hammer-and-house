// match-integration.mjs — a real fixed-seed match played end to end
// through the game's own AI, physics and rulings (see headless.mjs):
// six ends, sixteen alternating stones each, hammer chain, steals and
// blanks as they fall, career arithmetic matching the result. Scripted
// settlements cover the steal/blank/extra-end paths a single seed may
// not deal. Run: node tests/match-integration.mjs

import { MATCH, SHEET } from '../game/src/config.js';
import { RIVALS } from '../game/src/teams.js';
import { makeStone } from '../game/src/physics.js';
import {
  newMatch, recordEnd, settleEnd, teamToThrow,
} from '../game/src/rules.js';
import { freshCareer, loadCareer, recordMatch } from '../game/src/save.js';
import { playMatch } from './headless.mjs';

let failures = 0;
let checks = 0;
function check(label, ok, detail = '') {
  checks++;
  console.log(`${ok ? 'PASS' : 'FAIL'} ${label} ${detail}`);
  if (!ok) failures++;
}

const { match, stats, throwOrder, endsPlayed } = playMatch({
  seed: 20261229, rivals: [RIVALS[1], RIVALS[2]], rivalIndex: 2,
});
console.log(`integration match: ${match.score[0]}-${match.score[1]} ` +
  `winner ${match.winner} ends ${endsPlayed} ` +
  `steals ${match.steals.join('/')} calls ` +
  JSON.stringify(stats.map((s) => s.calls)));

check('match completes in regulation or extra ends',
  match.over && endsPlayed >= MATCH.ends &&
  match.endScores.length === endsPlayed);
check('sixteen stones thrown every end',
  throwOrder.length === endsPlayed * MATCH.stonesPerEnd * 2 &&
  stats[0].throws === stats[1].throws &&
  stats[0].throws === endsPlayed * MATCH.stonesPerEnd);
{
  // Alternation: within each end the non-hammer leads and teams strictly
  // alternate; the hammer team throws the sixteenth stone.
  let alternates = true;
  for (let end = 0; end < endsPlayed; end++) {
    const hammer = match.endScores[end].hammer;
    for (let i = 0; i < MATCH.stonesPerEnd * 2; i++) {
      if (throwOrder[end * 16 + i] !== teamToThrow(hammer, i)) {
        alternates = false;
      }
    }
  }
  check('throw order alternates, hammer last, every end', alternates);
}
{
  // Hammer chain and score arithmetic rebuilt from the end records.
  let hammer = match.endScores[0].hammer;
  let chainOk = hammer === 1; // visitors start with hammer
  const sums = [0, 0];
  const steals = [0, 0];
  for (const end of match.endScores) {
    if (end.hammer !== hammer) chainOk = false;
    const scorer = end.points[0] > 0 ? 0 : end.points[1] > 0 ? 1 : -1;
    if (scorer >= 0) {
      sums[scorer] += end.points[scorer];
      if (scorer !== end.hammer) steals[scorer]++;
      hammer = 1 - scorer;
    }
    if (end.blank && scorer !== -1) chainOk = false;
  }
  check('hammer chain follows scoring, blanks keep it', chainOk,
    match.endScores.map((e) => e.hammer).join(','));
  check('end scores sum to the final score',
    sums[0] === match.score[0] && sums[1] === match.score[1]);
  check('recorded steals match the end records',
    steals[0] === match.steals[0] && steals[1] === match.steals[1],
    `${steals} vs ${match.steals}`);
  check('winner is the higher score',
    match.score[match.winner] > match.score[1 - match.winner]);
}
{
  // Career folding: the saved record must agree with the match played.
  let storedValue = null;
  const storage = {
    getItem: () => storedValue,
    setItem: (key, v) => { storedValue = v; },
  };
  const { career, saved } = recordMatch(freshCareer(), match, null, storage);
  const loaded = loadCareer(storage);
  check('career record matches the match result',
    saved && career.matches === 1 &&
    career.wins === (match.winner === 0 ? 1 : 0) &&
    career.steals === match.steals[0] &&
    career.bestEnd === match.bestEnd[0] &&
    loaded.matches === 1 && loaded.steals === career.steals);
}

// Scripted settlements: steal, blank, measured tie and the extra end,
// through the same settle/record path the live controller uses.
{
  const house = (team, dx, dy) =>
    makeStone(team, SHEET.houseX + dx, SHEET.houseY + dy);
  const m = newMatch(0);
  m.end = 6;
  m.score = [4, 4];
  m.hammer = 1;
  // Blank sixth: nobody counts, hammer stays, extra end.
  recordEnd(m, settleEnd([makeStone(0, 600, SHEET.centerY)], m.hammer));
  check('blank last end keeps hammer and forces an extra end',
    !m.over && m.end === 7 && m.hammer === 1);
  // Measured tie in the extra end: still nobody counts.
  recordEnd(m, settleEnd([house(0, 40, 0), house(1, -40, 0)], m.hammer));
  check('measured tie in extra end settles nothing',
    !m.over && m.end === 8 && m.hammer === 1 && m.score[0] === 4);
  // Steal in the next extra end: team 0 scores without hammer and wins.
  const result = settleEnd([house(0, 0, 0)], m.hammer);
  recordEnd(m, result);
  check('steal in extra end wins the match',
    result.steal && m.over && m.winner === 0 && m.steals[0] === 1);
}

// Determinism: the same seed deals the same match.
{
  const again = playMatch({
    seed: 20261229, rivals: [RIVALS[1], RIVALS[2]], rivalIndex: 2,
  });
  check('fixed seed replays the identical match',
    again.match.score[0] === match.score[0] &&
    again.match.score[1] === match.score[1] &&
    again.endsPlayed === endsPlayed);
}

if (failures) {
  console.error(`${failures}/${checks} integration check(s) failed`);
  process.exit(1);
}
console.log(`match-integration: all ${checks} checks passed`);
