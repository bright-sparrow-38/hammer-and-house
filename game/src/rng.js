// rng.js — a tiny seeded generator (mulberry32). The daily challenge and the
// screenshot staging run on fixed seeds so every player, and every render,
// sees the same ice. Normal matches seed from the clock.

export function makeRng(seed) {
  let state = (seed >>> 0) || 1;
  return function next() {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// A bell-curve sample around 0 with the given spread, from a uniform rng.
// Aim error wants this shape: most stones close, the odd one way off.
export function gaussian(rng, spread) {
  let u = 0;
  let v = 0;
  while (u === 0) u = rng();
  while (v === 0) v = rng();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v) * spread;
}

// The daily challenge runs on the UTC calendar: seed, label, save key and
// streak all derive from the same UTC date, so every player on Earth is
// dealt the same ice at the same moment, whatever their local midnight
// is doing. One function owns the date arithmetic; the rest format it.
export function dailySeed(date = new Date()) {
  return date.getUTCFullYear() * 10000 +
    (date.getUTCMonth() + 1) * 100 + date.getUTCDate();
}

// The save-file key for a day: the seed itself, as an 8-digit string.
export function dailyKey(date = new Date()) {
  return String(dailySeed(date));
}

export function dailyLabel(date = new Date()) {
  const months = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN',
    'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
  return `${date.getUTCDate()} ${months[date.getUTCMonth()]} ${date.getUTCFullYear()}`;
}
