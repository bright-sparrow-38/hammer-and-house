// save.js — career persistence in localStorage: ladder progress, lifetime
// statistics and the daily-challenge record. One key, one JSON object,
// versioned so a future build can migrate instead of wiping a career.

const KEY = 'hammer-and-house-v1';

const freshCareer = () => ({
  version: 1,
  ladder: 0,            // highest rival unlocked (index into RIVALS)
  champion: false,
  matches: 0,
  wins: 0,
  steals: 0,            // ends stolen across the career
  bestEnd: 0,           // most points in one end
  stonesThrown: 0,
  takeouts: 0,          // opponent counters removed by your stone
  daily: {},            // 'YYYYMMDD' -> {won, score:[a,b]}
});

export function loadCareer() {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return freshCareer();
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return freshCareer();
    }
    // Validate every field: a corrupted or hand-edited save must never
    // produce impossible career numbers on screen.
    const career = freshCareer();
    const count = (value, max = 100000) =>
      Number.isFinite(value) ? Math.max(0, Math.min(max, Math.floor(value))) : 0;
    career.ladder = count(parsed.ladder, 3);
    career.champion = parsed.champion === true;
    career.matches = count(parsed.matches);
    career.wins = Math.min(career.matches, count(parsed.wins));
    career.steals = count(parsed.steals);
    career.bestEnd = count(parsed.bestEnd, 8);
    career.stonesThrown = count(parsed.stonesThrown, 1000000);
    career.takeouts = count(parsed.takeouts);
    if (parsed.daily && typeof parsed.daily === 'object' && !Array.isArray(parsed.daily)) {
      for (const [key, entry] of Object.entries(parsed.daily)) {
        if (/^\d{8}$/.test(key) && entry && typeof entry === 'object' &&
            Array.isArray(entry.score) && entry.score.length === 2 &&
            entry.score.every((n) => Number.isFinite(n) && n >= 0 && n <= 99)) {
          career.daily[key] = { won: entry.won === true, score: [...entry.score] };
        }
      }
    }
    return career;
  } catch {
    return freshCareer();
  }
}

export function saveCareer(career) {
  try {
    localStorage.setItem(KEY, JSON.stringify(career));
  } catch {
    // Private mode or a full store: the match goes on, the record does not.
  }
}

// Consecutive days with a daily result, counting back from today (or
// yesterday, if today's daily is still unplayed).
export function dailyStreak(career, today = new Date()) {
  const keyOf = (d) => String(
    d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate());
  const cursor = new Date(today);
  if (!career.daily[keyOf(cursor)]) cursor.setDate(cursor.getDate() - 1);
  let streak = 0;
  while (career.daily[keyOf(cursor)]) {
    streak++;
    cursor.setDate(cursor.getDate() - 1);
  }
  return streak;
}

export function recordMatch(career, match, dailyKey = null) {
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
  if (dailyKey) {
    career.daily[dailyKey] = { won, score: [...match.score] };
  }
  saveCareer(career);
  return career;
}
