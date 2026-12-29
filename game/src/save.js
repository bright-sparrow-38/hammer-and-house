// save.js — career persistence in localStorage: ladder progress, lifetime
// statistics and the daily-challenge record. One key, one JSON object.
//
// Versioning is real, not decorative: version 1 is the current shape;
// a save with no version field is the pre-versioning legacy shape and is
// migrated field by field; any other version is unknown to this build
// and safely downgrades to a fresh career rather than being misread.
// Loading and saving share one schema validator — only allowed fields
// are ever written, every number is finite and in range, relationships
// between fields hold (wins cannot exceed matches, a champion has the
// whole ladder open, daily keys are real UTC calendar dates), and a
// failed write reports back instead of pretending the record saved.

import { dailyKey as utcDailyKey } from './rng.js';

const KEY = 'hammer-and-house-v1';
export const CAREER_VERSION = 1;
const MAX_RAW_BYTES = 65536;   // a career is small; bigger is not ours
const MAX_DAILY_ENTRIES = 400; // a year and change of daily results

export function freshCareer() {
  return {
    version: CAREER_VERSION,
    ladder: 0,            // highest rival unlocked (index into RIVALS)
    champion: false,
    matches: 0,
    wins: 0,
    steals: 0,            // ends stolen across the career
    bestEnd: 0,           // most points in one end
    stonesThrown: 0,
    takeouts: 0,          // opponent counters removed by your stone
    daily: {},            // UTC 'YYYYMMDD' -> {won, score:[a,b]}
  };
}

// A daily key must name a real UTC calendar date: 20260230 is not a day
// anyone played, whatever a hand-edited save claims.
function isRealDailyKey(key) {
  if (!/^\d{8}$/.test(key)) return false;
  const year = Number(key.slice(0, 4));
  const month = Number(key.slice(4, 6));
  const day = Number(key.slice(6, 8));
  if (year < 2020 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) {
    return false;
  }
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

// The one schema validator, used on the way in and on the way out.
// Returns a clean career holding only allowed fields, or null when the
// input is not a career-shaped object at all.
export function validateCareer(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return null;
  const career = freshCareer();
  const count = (value, max = 100000) =>
    Number.isFinite(value) ? Math.max(0, Math.min(max, Math.floor(value))) : 0;
  career.ladder = count(input.ladder, 3);
  career.champion = input.champion === true;
  career.matches = count(input.matches);
  career.wins = Math.min(career.matches, count(input.wins));
  career.steals = count(input.steals);
  career.bestEnd = count(input.bestEnd, 8);
  career.stonesThrown = count(input.stonesThrown, 1000000);
  career.takeouts = count(input.takeouts);
  // Relationships: no matches means no wins, steals or best end yet;
  // a champion beat the last rival, so the whole ladder stands open.
  if (career.matches === 0) {
    career.wins = 0;
    career.steals = 0;
    career.bestEnd = 0;
  }
  if (career.champion) career.ladder = 3;
  if (input.daily && typeof input.daily === 'object' && !Array.isArray(input.daily)) {
    const entries = Object.entries(input.daily)
      .filter(([key, entry]) => isRealDailyKey(key) && entry &&
        typeof entry === 'object' && !Array.isArray(entry) &&
        Array.isArray(entry.score) && entry.score.length === 2 &&
        entry.score.every((n) => Number.isInteger(n) && n >= 0 && n <= 99))
      .sort(([a], [b]) => (a < b ? -1 : 1))
      .slice(-MAX_DAILY_ENTRIES);
    for (const [key, entry] of entries) {
      // `won` is derived from the score, never trusted on its own: a
      // daily match always settles, so the higher score won it.
      career.daily[key] = {
        won: entry.score[0] > entry.score[1],
        score: [entry.score[0], entry.score[1]],
      };
    }
  }
  return career;
}

function defaultStorage() {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null; // accessing localStorage itself can throw in some modes
  }
}

export function loadCareer(storage = defaultStorage()) {
  try {
    if (!storage) return freshCareer();
    const raw = storage.getItem(KEY);
    if (!raw || typeof raw !== 'string' || raw.length > MAX_RAW_BYTES) {
      return freshCareer();
    }
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return freshCareer();
    }
    if (parsed.version === CAREER_VERSION) {
      return validateCareer(parsed) || freshCareer();
    }
    if (parsed.version === undefined) {
      // Pre-versioning legacy save: same fields, no version stamp.
      // Migrate it through the validator into the current shape.
      return validateCareer(parsed) || freshCareer();
    }
    // A version this build does not know: do not guess at its shape.
    return freshCareer();
  } catch {
    return freshCareer();
  }
}

// Save through the validator: only allowed fields reach storage, in
// canonical form. Returns {ok:true} or {ok:false, error} so the caller
// can tell the player the record did not save instead of staying silent.
export function saveCareer(career, storage = defaultStorage()) {
  const clean = validateCareer(career);
  if (!clean) return { ok: false, error: 'not a career object' };
  if (!storage) return { ok: false, error: 'storage unavailable' };
  try {
    storage.setItem(KEY, JSON.stringify(clean));
    return { ok: true };
  } catch (err) {
    // Private mode or a full store: the match goes on, the record does not.
    return { ok: false, error: String(err && err.message ? err.message : err) };
  }
}

// Consecutive UTC days with a daily result, counting back from today
// (or yesterday, if today's daily is still unplayed). The streak walks
// the same UTC calendar the seed and the save keys use.
export function dailyStreak(career, today = new Date()) {
  const cursor = new Date(Date.UTC(
    today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate()));
  if (!career.daily[utcDailyKey(cursor)]) {
    cursor.setUTCDate(cursor.getUTCDate() - 1);
  }
  let streak = 0;
  while (career.daily[utcDailyKey(cursor)]) {
    streak++;
    cursor.setUTCDate(cursor.getUTCDate() - 1);
  }
  return streak;
}

// Fold a finished match into the career and persist it. Returns the
// career plus whether the save landed, so a storage failure can be
// surfaced lightly instead of discovered next visit.
export function recordMatch(career, match, dailyKey = null, storage = undefined) {
  career.matches++;
  const won = match.winner === 0;
  if (won) {
    career.wins++;
    if (!match.daily) {
      career.ladder = Math.max(career.ladder, Math.min(3, match.rivalIndex + 1));
      if (match.rivalIndex === 3) career.champion = true;
    }
  }
  career.steals += match.steals[0];
  career.bestEnd = Math.max(career.bestEnd, match.bestEnd[0]);
  if (dailyKey && isRealDailyKey(dailyKey)) {
    career.daily[dailyKey] = { won, score: [...match.score] };
  }
  const saved = storage === undefined
    ? saveCareer(career)
    : saveCareer(career, storage);
  return { career, saved: saved.ok, saveError: saved.ok ? null : saved.error };
}
