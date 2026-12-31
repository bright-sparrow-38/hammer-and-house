// ai-batch.mjs — the opposing skip under examination: situational call
// choice across score/hammer/stones-left states, solveShot searching
// real trajectories to a good outcome, and a fixed-seed batch of full
// matches per ladder difficulty (against the same fixed opponent)
// recording win rate, points, steals, takeout success and landing
// error. Difficulty must trend the right way; exact monotonicity at
// every step is not demanded of a two-match sample, the trend is.
// Run: node tests/ai-batch.mjs

import { SHEET } from '../game/src/config.js';
import { RIVALS } from '../game/src/teams.js';
import {
  makePhysicsContext, makeStone, stepStones,
} from '../game/src/physics.js';
import {
  applyDeliveryRulings, currentScore, inFreeGuardZone, newMatch,
} from '../game/src/rules.js';
import { chooseCall, planDelivery, solveShot } from '../game/src/ai.js';
import { simulateShot } from '../game/src/preview.js';
import { sweepingPredicate } from '../game/src/sweeping-policy.js';
import { consequenceText } from '../game/src/hud.js';
import { makeRng } from '../game/src/rng.js';
import { playMatch } from './headless.mjs';

let failures = 0;
let checks = 0;
function check(label, ok, detail = '') {
  checks++;
  console.log(`${ok ? 'PASS' : 'FAIL'} ${label} ${detail}`);
  if (!ok) failures++;
}
const house = (team, dx, dy) => makeStone(team, SHEET.houseX + dx, SHEET.houseY + dy);
const clever = { smarts: 1, error: 5, weightError: 1 };
const rngLow = () => 0.1; // always "clever", never the random guard opening

function situation({ end = 3, score = [0, 0], hammer = 0, thrown = 8 }) {
  const match = newMatch(2);
  match.end = end;
  match.score = score;
  match.hammer = hammer;
  match.stonesThrown = thrown;
  return match;
}

// --- situational calls ----------------------------------------------------
check('behind late attacks the counter',
  chooseCall([house(0, 0, 0)],
    situation({ end: 6, score: [6, 3], hammer: 0, thrown: 10 }),
    clever, rngLow).type === 'takeout');
check('ahead late protects its counter',
  chooseCall([house(1, 0, 0)],
    situation({ end: 6, score: [2, 6], hammer: 0, thrown: 6 }),
    clever, rngLow).type === 'guard');
check('level, no hammer, late in end: hunts the steal',
  chooseCall([], situation({ score: [3, 3], hammer: 0, thrown: 11 }),
    clever, rngLow).reason === 'no hammer: hunt the steal');
check('hammer and sitting one: plays for two',
  chooseCall([house(1, 0, 0)],
    situation({ score: [3, 3], hammer: 1, thrown: 10 }),
    clever, rngLow).reason === 'hammer: play for two');
check('last stone against their counter: takeout',
  chooseCall([house(0, 0, 0)],
    situation({ score: [3, 3], hammer: 1, thrown: 15 }),
    clever, rngLow).type === 'takeout');
check('they sit two: takeout even mid-end',
  chooseCall([house(0, 0, 0), house(0, 40, 0)],
    situation({ score: [3, 3], hammer: 0, thrown: 8 }),
    clever, rngLow).type === 'takeout');
{
  const counter = house(0, 0, 0);
  const guard = makeStone(0, SHEET.hogX + 60, SHEET.centerY);
  check('their counter buried behind a guard: freeze',
    chooseCall([counter, guard],
      situation({ score: [3, 3], hammer: 0, thrown: 8 }),
      clever, rngLow).type === 'freeze');
}
check('sitting shot with no guard: puts one up',
  chooseCall([house(1, 0, 0)],
    situation({ score: [3, 3], hammer: 0, thrown: 8 }),
    clever, rngLow).type === 'guard');
{
  // The guard is already up: repeating it would be the invalid tactic.
  const counter = house(1, 0, 0);
  const guard = makeStone(1, SHEET.hogX + 60, SHEET.centerY);
  check('guard already up: does not repeat it, draws instead',
    chooseCall([counter, guard],
      situation({ score: [3, 3], hammer: 0, thrown: 8 }),
      clever, rngLow).type === 'draw');
}
check('empty house early: a draw-weight call, never a takeout',
  ['draw', 'guard'].includes(chooseCall([],
    situation({ score: [0, 0], hammer: 1, thrown: 0 }),
    clever, rngLow).type));

// --- solveShot: real trajectories, scored outcomes ------------------------
{
  const solved = solveShot([], { type: 'draw', target: null }, 1, 1);
  check('solver draw stops near the button on empty ice',
    Math.hypot(solved.rest.x - SHEET.houseX, solved.rest.y - SHEET.houseY) < 45,
    JSON.stringify(solved.rest));
  const again = solveShot([], { type: 'draw', target: null }, 1, 1);
  check('solver is deterministic on the same sheet',
    again.angle === solved.angle && again.speed === solved.speed &&
    again.sweeping === solved.sweeping);
}
{
  const target = house(0, 0, 0);
  const solved = solveShot([target], { type: 'takeout', target }, 1, 1);
  const sim = simulateShot([target], 1, solved.angle, solved.speed,
    solved.spin, solved.sweeping, 1);
  const counting = currentScore(sim.stones);
  check('solver takeout makes contact and neutralises the counter',
    Boolean(solved.contact) &&
    !counting.counters.some((s) => s.id === target.id),
    `value ${Math.round(solved.value)}`);
}
{
  const solved = solveShot([], { type: 'guard', target: null }, 1, 1);
  const sim = simulateShot([], 1, solved.angle, solved.speed,
    solved.spin, solved.sweeping, 1);
  check('solver guard parks in the free guard zone',
    inFreeGuardZone(sim.ghost), JSON.stringify(sim.rest));
}
{
  const target = house(0, 0, 0);
  const solved = solveShot([target], { type: 'freeze', target }, 1, 1);
  check('solver freeze stops against their counter',
    Math.hypot(solved.rest.x - (target.x - SHEET.stoneR * 2 - 2),
      solved.rest.y - target.y) < 45, JSON.stringify(solved.rest));
}
{
  // Difficulty error is added after solving, and it shows: the world
  // skip's executed draws land closer than the club skip's.
  const meanError = (rival, seed) => {
    const rng = makeRng(seed);
    let total = 0;
    const trials = 10;
    for (let i = 0; i < trials; i++) {
      const plan = planDelivery([], { type: 'draw', target: null },
        rival, rng, 1, 1);
      const sim = simulateShot([], 1, plan.angle, plan.speed, plan.spin,
        plan.sweeping, 1);
      total += Math.hypot(sim.rest.x - plan.stopAt.x,
        sim.rest.y - plan.stopAt.y);
    }
    return total / trials;
  };
  const club = meanError(RIVALS[0], 42);
  const world = meanError(RIVALS[3], 42);
  check('executed landing error shrinks with difficulty',
    world < club, `club ${club.toFixed(0)}px vs world ${world.toFixed(0)}px`);
}

// --- formal rulings inside the search -------------------------------------
{
  // Clearing the opponent guard is the call: on the fifth stone the
  // solver must not plan the violation (it regenerates a legal call);
  // on the sixth the same clear is legal and stays a takeout.
  const guard = makeStone(0, SHEET.hogX + 70, SHEET.centerY);
  // A peel-weight intent whose contact candidates knock the guard out
  // of play: priced as a violation on stone five, legal on stone six.
  const intent = {
    type: 'takeout', target: guard, team: 1,
    aim: { x: guard.x, y: guard.y }, stopAt: null,
    baseSpeed: 660, spin: 1,
  };
  const fifth = solveShot([guard], { type: 'takeout', target: guard, intent },
    1, 1, { stonesThrown: 4, hammer: 1, end: 3 });
  check('AI fifth-stone plan avoids the FGZ violation',
    !fifth.violation && fifth.intent.type !== 'takeout',
    `intent ${fifth.intent.type}`);
  const sixth = solveShot([guard], { type: 'takeout', target: guard, intent },
    1, 1, { stonesThrown: 5, hammer: 1, end: 3 });
  check('AI sixth-stone plan may clear the guard',
    !sixth.violation && sixth.intent.type === 'takeout' &&
    Boolean(sixth.contact));
}
{
  // Search and execution replay the identical sweeping policy: same
  // solved inputs at three ice factors land within 2px, sweep the same
  // number of substeps, and take the same ruling.
  for (const ice of [0.96, 1, 1.04]) {
    const counter = house(0, 0, 0);
    const solved = solveShot([counter], { type: 'freeze', target: counter },
      ice, 1, { stonesThrown: 8, hammer: 1, end: 3 });
    const predicate = sweepingPredicate('freeze', ice, solved.sweeping, 1);
    const searched = simulateShot([counter], 1, solved.angle, solved.speed,
      solved.spin, predicate, ice);
    const liveCounter = { ...counter };
    const live = makeStone(1, SHEET.hackX, SHEET.centerY);
    live.vx = Math.cos(solved.angle) * solved.speed;
    live.vy = Math.sin(solved.angle) * solved.speed;
    live.spin = solved.spin;
    live.moving = true;
    live.delivered = true;
    const field = [liveCounter, live];
    const snapshot = [{ ...liveCounter }];
    let liveSweepSteps = 0;
    const livePredicate = (s) => {
      const on = predicate(s);
      if (on && s === live) liveSweepSteps++;
      return on;
    };
    const ctx = makePhysicsContext(ice);
    for (let t = 0; t < 25 && field.some((s) => s.moving && !s.removed);
         t += 1 / 60) {
      stepStones(field, 1 / 60, livePredicate, ctx);
    }
    const ruling = applyDeliveryRulings(field, live, snapshot, 9);
    check(`AI searched and executed freeze agree at ice ${ice}`,
      Math.hypot(live.x - searched.finalRest.x,
        live.y - searched.finalRest.y) < 2 &&
      liveSweepSteps === searched.sweepSteps && !ruling.violation,
      `rest ${live.x.toFixed(1)},${live.y.toFixed(1)} vs ` +
      `${searched.finalRest.x.toFixed(1)},${searched.finalRest.y.toFixed(1)} ` +
      `sweep ${liveSweepSteps}/${searched.sweepSteps}`);
  }
}
{
  // Sitting two, removing one counter leaves one: the HUD consequence
  // quotes the simulated count, never a promised zero.
  const text = consequenceText({
    shotType: 'takeout',
    previewOutcome: {
      before: { team: 1, points: 2, tied: false },
      after: { team: 1, points: 1, tied: false },
      contact: null, violation: false, hogged: false,
    },
  });
  check('takeout consequence against sitting two reads 2 to 1',
    text.includes('FRO 2 → FRO 1') && !text.includes('becomes 0'), text);
}

// --- fixed-seed batch per difficulty --------------------------------------
// Two full matches per rival against the same fixed opponent (rival 1
// skipping team 0), same seeds for every difficulty.
const rows = RIVALS.map((rival, i) => {
  let wins = 0;
  let points = 0;
  let diff = 0;
  let steals = 0;
  let takeouts = 0;
  let takeoutHits = 0;
  const errors = [];
  const calls = {};
  for (let m = 0; m < 2; m++) {
    const { match, stats } = playMatch({
      seed: 1000 + i * 100 + m, rivals: [RIVALS[1], rival],
    });
    if (match.winner === 1) wins++;
    points += match.score[1];
    diff += match.score[1] - match.score[0];
    steals += stats[1].steals;
    takeouts += stats[1].takeouts;
    takeoutHits += stats[1].takeoutHits;
    errors.push(...stats[1].landingErrors);
    for (const [call, n] of Object.entries(stats[1].calls)) {
      calls[call] = (calls[call] || 0) + n;
    }
  }
  const row = {
    tier: rival.tier, wins, points, diff, steals,
    takeoutRate: takeouts ? takeoutHits / takeouts : 0,
    takeouts, takeoutHits,
    meanError: errors.reduce((a, b) => a + b, 0) / Math.max(1, errors.length),
    calls,
  };
  console.log(`batch ${row.tier}: wins ${wins}/2 points ${points} diff ${diff} ` +
    `steals ${steals} takeout ${takeoutHits}/${takeouts} ` +
    `landingErr ${row.meanError.toFixed(0)}px calls ${JSON.stringify(calls)}`);
  return row;
});
const avg = (list, key) => list.reduce((a, r) => a + r[key], 0) / list.length;
check('hardest rival outscores the easiest against the same opponent',
  rows[3].diff > rows[0].diff && rows[3].wins >= rows[0].wins,
  `diff ${rows[0].diff} -> ${rows[3].diff}`);
check('top half of the ladder outplays the bottom half',
  avg(rows.slice(2), 'diff') > avg(rows.slice(0, 2), 'diff') &&
  avg(rows.slice(2), 'meanError') < avg(rows.slice(0, 2), 'meanError'));
check('takeout success rises with difficulty',
  rows[3].takeoutRate > rows[0].takeoutRate,
  `${rows[0].takeoutRate.toFixed(2)} -> ${rows[3].takeoutRate.toFixed(2)}`);
check('landing error falls with difficulty',
  rows[3].meanError < rows[0].meanError - 15,
  `${rows[0].meanError.toFixed(0)}px -> ${rows[3].meanError.toFixed(0)}px`);
check('batch produced steals and a spread of calls',
  rows.reduce((a, r) => a + r.steals, 0) > 0 &&
  rows.every((r) => Object.keys(r.calls).length >= 3));

if (failures) {
  console.error(`${failures}/${checks} AI check(s) failed`);
  process.exit(1);
}
console.log(`ai-batch: all ${checks} checks passed`);
