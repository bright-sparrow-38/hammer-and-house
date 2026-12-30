// save-daily.mjs — career persistence and the UTC daily: version
// recognition, legacy migration, unknown-version downgrade, schema
// validation on load and save, relationship repair, real calendar
// dates, write-failure reporting, and one UTC date basis for seed,
// label, save key and streak across timezones.
// Run: node tests/save-daily.mjs

import {
  dailyStreak, freshCareer, loadCareer, recordMatch, saveCareer,
  validateCareer,
} from '../game/src/save.js';
import { dailyKey, dailyLabel, dailySeed } from '../game/src/rng.js';
import { createMatchController } from '../game/src/match-controller.js';

let failures = 0;
let checks = 0;
function check(label, ok, detail = '') {
  checks++;
  console.log(`${ok ? 'PASS' : 'FAIL'} ${label} ${detail}`);
  if (!ok) failures++;
}

function fakeStorage(initial = null) {
  let value = initial;
  return {
    getItem: () => value,
    setItem: (key, v) => { value = v; },
    dump: () => value,
  };
}
const stored = (obj) => fakeStorage(JSON.stringify(obj));

// No save, corrupted save, wrong root shapes: all fresh, never a crash.
check('no save loads fresh', loadCareer(fakeStorage()).matches === 0);
check('corrupted JSON loads fresh',
  loadCareer(fakeStorage('{not json')).matches === 0);
check('array root loads fresh', loadCareer(fakeStorage('[1,2]')).matches === 0);
check('null root loads fresh', loadCareer(fakeStorage('null')).matches === 0);
check('string root loads fresh', loadCareer(fakeStorage('"career"')).matches === 0);
check('oversized save loads fresh',
  loadCareer(fakeStorage('x'.repeat(70000))).matches === 0);
check('missing storage loads fresh', loadCareer(null).matches === 0);

// Current version round-trips through the validator.
{
  const career = {
    ...freshCareer(), ladder: 2, matches: 14, wins: 9, steals: 6,
    bestEnd: 4, stonesThrown: 412, takeouts: 37,
    daily: { 20261229: { won: true, score: [7, 2] } },
  };
  const storage = fakeStorage();
  const result = saveCareer(career, storage);
  const loaded = loadCareer(storage);
  check('version 1 save/load round-trips',
    result.ok && loaded.matches === 14 && loaded.wins === 9 &&
    loaded.daily['20261229'].score[0] === 7);
}
// Legacy pre-versioning save migrates; unknown versions downgrade safely.
{
  const legacy = stored({
    ladder: 1, matches: 5, wins: 3, steals: 2, bestEnd: 3,
    stonesThrown: 100, takeouts: 4, daily: {},
  });
  const migrated = loadCareer(legacy);
  check('legacy unversioned save migrates to version 1',
    migrated.version === 1 && migrated.matches === 5 && migrated.wins === 3);
  const future = stored({ version: 99, matches: 50, wins: 50 });
  check('unknown future version downgrades to fresh',
    loadCareer(future).matches === 0);
  const weird = stored({ version: '1', matches: 50, wins: 50 });
  check('non-numeric version downgrades to fresh',
    loadCareer(weird).matches === 0);
}
// Missing fields default; wrong types and impossible numbers are tamed.
{
  const loaded = loadCareer(stored({ version: 1, matches: 4 }));
  check('missing fields default to zero',
    loaded.matches === 4 && loaded.wins === 0 && loaded.ladder === 0);
  const tamed = loadCareer(fakeStorage(
    '{"version":1,"matches":1e999,"wins":-3,"ladder":99,"bestEnd":42,' +
    '"steals":"many","champion":"yes","stonesThrown":null}'));
  check('Infinity, negatives, over-limit and wrong types are clamped',
    tamed.matches === 0 && tamed.wins === 0 && tamed.ladder === 3 &&
    tamed.bestEnd === 0 && tamed.steals === 0 && tamed.champion === false,
    JSON.stringify(tamed));
  const nan = validateCareer({ version: 1, matches: NaN, wins: Infinity });
  check('NaN/Infinity fields validate to zero',
    nan.matches === 0 && nan.wins === 0);
}
// Relationships: wins <= matches, champion opens the ladder, no matches
// means no wins/steals/best end.
{
  const rel = loadCareer(stored({
    version: 1, matches: 3, wins: 9, champion: true, ladder: 0,
    steals: 2, bestEnd: 3,
  }));
  check('wins clamp to matches; champion implies full ladder',
    rel.wins === 3 && rel.ladder === 3 && rel.champion === true);
  const empty = loadCareer(stored({
    version: 1, matches: 0, wins: 0, steals: 5, bestEnd: 4,
  }));
  check('zero matches zeroes wins, steals and best end',
    empty.steals === 0 && empty.bestEnd === 0);
}
// Daily entries: real UTC dates only, won derived from score, capped.
{
  const loaded = loadCareer(stored({
    version: 1, matches: 4, wins: 2,
    daily: {
      20260230: { won: true, score: [5, 1] },   // February 30th: not a day
      20261301: { won: true, score: [5, 1] },   // month 13
      20261229: { won: false, score: [7, 2] },  // won contradicts score
      20261228: { won: true, score: [2, 7] },   // won contradicts score
      20261227: { won: true, score: [5] },      // malformed score
      20261226: { won: true, score: [5.5, 1] },// non-integer score
      notadate: { won: true, score: [5, 1] },
    },
  }));
  check('impossible daily dates and malformed entries are dropped',
    Object.keys(loaded.daily).length === 2,
    Object.keys(loaded.daily).join(','));
  check('daily won is derived from the score, not trusted',
    loaded.daily['20261229'].won === true &&
    loaded.daily['20261228'].won === false);
}
// Saving writes only allowed fields, in canonical form.
{
  const storage = fakeStorage();
  const dirty = {
    ...freshCareer(), matches: 2, wins: 1,
    hacker: 'field', version: 1, daily: { 20261229: { won: true, score: [3, 1], extra: 1 } },
  };
  const result = saveCareer(dirty, storage);
  const written = JSON.parse(storage.dump());
  check('save strips unknown fields at every level',
    result.ok && !('hacker' in written) &&
    !('extra' in written.daily['20261229']) &&
    written.version === 1 && written.matches === 2);
  check('saving a non-career reports failure',
    saveCareer(null, fakeStorage()).ok === false &&
    saveCareer([1], fakeStorage()).ok === false);
}
// Write failure is reported, not swallowed.
{
  const broken = {
    getItem: () => null,
    setItem: () => { throw new Error('quota exceeded'); },
  };
  const result = saveCareer(freshCareer(), broken);
  check('storage write failure returns ok:false with the error',
    result.ok === false && /quota/.test(result.error));
  const match = {
    winner: 0, daily: false, rivalIndex: 3,
    steals: [1, 0], bestEnd: [3, 0], score: [8, 4],
  };
  const recorded = recordMatch(freshCareer(), match, null, broken);
  check('recordMatch surfaces save failure and still folds the result',
    recorded.saved === false && recorded.career.matches === 1 &&
    recorded.career.champion === true && recorded.career.ladder === 3);
  const good = fakeStorage();
  const recordedOk = recordMatch(freshCareer(), match, '20261229', good);
  check('recordMatch persists career and daily entry',
    recordedOk.saved === true &&
    loadCareer(good).daily['20261229'].won === true);
}

// --- UTC daily: one basis for seed, label, key and streak ---------------
// The same instant written in three timezones is the same UTC day.
{
  const tokyo = new Date('2026-12-29T08:30:00+09:00');
  const london = new Date('2026-12-28T23:30:00+00:00');
  const newYork = new Date('2026-12-28T18:30:00-05:00');
  check('same instant, three timezones, one daily seed',
    dailySeed(tokyo) === 20261228 &&
    dailySeed(tokyo) === dailySeed(london) &&
    dailySeed(london) === dailySeed(newYork));
  check('label and save key share the UTC basis',
    dailyLabel(tokyo) === '28 DEC 2026' &&
    dailyKey(tokyo) === '20261228' &&
    dailyKey(newYork) === dailyKey(london));
  // Either side of UTC midnight flips the challenge for everyone at once.
  const before = new Date('2026-12-29T23:59:59Z');
  const after = new Date('2026-12-30T00:00:01Z');
  check('challenge flips at UTC midnight',
    dailySeed(before) === 20261229 && dailySeed(after) === 20261230);
}
// Streak walks UTC days, including across a month boundary, and counts
// from yesterday when today is unplayed.
{
  const career = {
    ...freshCareer(),
    daily: {
      20261230: { won: true, score: [5, 2] },
      20261231: { won: false, score: [2, 5] },
      20270101: { won: true, score: [6, 3] },
    },
  };
  check('streak crosses the year boundary on UTC days',
    dailyStreak(career, new Date('2027-01-01T12:00:00Z')) === 3);
  check('streak counts from yesterday when today is unplayed',
    dailyStreak(career, new Date('2027-01-02T12:00:00Z')) === 3);
  check('streak breaks after a missed day',
    dailyStreak(career, new Date('2027-01-03T12:00:00Z')) === 0);
  // A late-evening New York instant is already tomorrow in UTC.
  check('streak uses UTC today, not local today',
    dailyStreak(career, new Date('2027-01-01T20:00:00-05:00')) === 3);
}

// Live match: a player delivery persists the career stone count at once,
// so reloading mid-match (before recordMatch) keeps the throw.
{
  const storage = fakeStorage();
  globalThis.localStorage = storage;
  const state = {
    career: { ...freshCareer(), stonesThrown: 412 },
    shotType: 'draw', weight: 5, spin: 1, aimAngle: 0, time: 0,
    banner: '', bannerUntil: 0, trailTimer: 0, sweepHeld: false,
  };
  const controller = createMatchController(state,
    { say: () => {}, banner: () => {} });
  controller.startMatch(0);
  controller.playerDeliver();
  check('player delivery persists career stonesThrown immediately',
    loadCareer(storage).stonesThrown === 413,
    `stored=${loadCareer(storage).stonesThrown}`);
  delete globalThis.localStorage;
}

if (failures) {
  console.error(`${failures}/${checks} save/daily check(s) failed`);
  process.exit(1);
}
console.log(`save-daily: all ${checks} checks passed`);
