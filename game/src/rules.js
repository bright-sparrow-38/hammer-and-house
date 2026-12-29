// rules.js — how an end is scored and whose stone comes next. Pure functions
// over the stone list: the same code calls the live "who is counting"
// highlight, the end summary and the AI's reading of the house.

import { MATCH, SHEET } from './config.js';
import { distanceToButton, stopStone } from './physics.js';

// A stone counts if any part of it overlaps the 12-foot ring.
export function inHouse(stone) {
  return !stone.removed &&
    distanceToButton(stone) <= SHEET.houseR + SHEET.stoneR;
}

// The free guard zone: between the hog line and the tee line, outside the
// house. Guards parked here are protected early in the end.
export function inFreeGuardZone(stone) {
  return !stone.removed && !inHouse(stone) &&
    stone.x > SHEET.hogX && stone.x < SHEET.teeX &&
    stone.y > SHEET.top && stone.y < SHEET.bottom;
}

// Stones in the house, closest first, each tagged with its distance.
// Equal distances order by stone id, never by array position, so the
// reading of the house cannot depend on insertion order.
export function countingOrder(stones) {
  return stones
    .filter(inHouse)
    .map((stone) => ({ stone, dist: distanceToButton(stone) }))
    .sort((a, b) => (a.dist - b.dist) || (a.stone.id - b.stone.id));
}

// Measured-tie policy: distances within half a pixel are a dead heat the
// measure cannot split. If the closest stones of the two teams are tied,
// nobody counts — the end is blank for scoring and the hammer stays,
// exactly as if the house were empty, and the HUD says MEASURED TIE.
// A stone only counts when it beats the opponent's best by more than
// this margin; stones inside the margin of the opponent's best do not.
export const TIE_EPSILON = 0.5;

// Who is scoring right now and by how much: the team owning the closest
// stone scores one for each of its stones nearer than the opponent's
// best by more than the measured-tie margin.
export function currentScore(stones) {
  const order = countingOrder(stones);
  if (order.length === 0) {
    return { team: -1, points: 0, counters: [], tied: false, tiedStones: [] };
  }
  const best = order[0];
  const opponentBest = order.find((e) => e.stone.team !== best.stone.team);
  if (opponentBest && opponentBest.dist - best.dist <= TIE_EPSILON) {
    const tiedStones = order
      .filter((e) => e.dist - best.dist <= TIE_EPSILON)
      .map((e) => e.stone);
    return { team: -1, points: 0, counters: [], tied: true, tiedStones };
  }
  const limit = opponentBest ? opponentBest.dist - TIE_EPSILON : Infinity;
  const counters = order
    .filter((e) => e.stone.team === best.stone.team && e.dist < limit)
    .map((e) => e.stone);
  return {
    team: best.stone.team, points: counters.length, counters,
    tied: false, tiedStones: [],
  };
}

// Settle a finished end. A blank end (nobody counting — empty house or a
// measured tie) keeps the hammer where it is; otherwise the scoring team
// hands the hammer over. Scoring without the hammer is a steal — the
// best feeling in the sport.
export function settleEnd(stones, hammerTeam) {
  const { team, points, tied } = currentScore(stones);
  if (team === -1) {
    return {
      scoringTeam: -1, points: 0, blank: true, tied: Boolean(tied),
      steal: false, nextHammer: hammerTeam,
    };
  }
  return {
    scoringTeam: team,
    points,
    blank: false,
    tied: false,
    steal: team !== hammerTeam,
    nextHammer: 1 - team,
  };
}

// Whose throw is it? The team without the hammer leads off, then they
// alternate; the hammer team throws the last stone of the end.
export function teamToThrow(hammerTeam, stonesThrown) {
  const lead = 1 - hammerTeam;
  return stonesThrown % 2 === 0 ? lead : hammerTeam;
}

// Hog-line rule: a delivered stone that stops short of fully crossing the
// far hog line, without touching another stone, is removed from play.
export function violatesHogLine(stone) {
  return stone.delivered && !stone.removed && !stone.touched &&
    stone.x - SHEET.stoneR <= SHEET.hogX;
}

// Free-guard-zone rule, simplified and stated in the codex: while the first
// five stones of the end are being played, opponent guards in the zone
// cannot be knocked out. One delivery can disturb several guards at
// once, so this collects EVERY affected guard — removed, pushed into
// the house, or shoved out of the zone — and returns them all; the
// caller restores them all and removes the thrown stone. A guard that
// merely moves inside the zone is not a violation. Returns null when
// the rule does not bite (including from the sixth stone on).
export function freeGuardViolation(before, after, thrownStone, stonesThrown) {
  if (stonesThrown > MATCH.fgzStones) return null;
  const guards = [];
  for (const was of before) {
    if (was.team === thrownStone.team) continue;
    if (!inFreeGuardZone(was)) continue;
    const now = after.find((s) => s.id === was.id);
    if (!now || now.removed || !inFreeGuardZone(now)) guards.push(was);
  }
  if (guards.length === 0) return null;
  return { guards, thrown: thrownStone };
}

// Apply the two removal rulings to a finished delivery, in rule order:
// free guard zone first (every affected guard back where it stood, at
// rest, thrown stone removed), then the hog line. The live controller
// and the headless match tests share this exact code, so a ruling can
// never differ between the game and its proof. Returns what happened.
export function applyDeliveryRulings(stones, thrownStone, snapshot, stonesThrown) {
  let violation = null;
  if (thrownStone && snapshot) {
    violation = freeGuardViolation(snapshot, stones, thrownStone, stonesThrown);
    if (violation) {
      for (const was of violation.guards) {
        const guard = stones.find((s) => s.id === was.id);
        if (guard) {
          guard.x = was.x;
          guard.y = was.y;
          guard.removed = false;
          stopStone(guard);
        }
      }
      thrownStone.removed = true;
      stopStone(thrownStone);
    }
  }
  const hogged = Boolean(thrownStone && violatesHogLine(thrownStone));
  if (hogged) {
    thrownStone.removed = true;
    stopStone(thrownStone);
  }
  return { violation, hogged };
}

// Match state helpers -------------------------------------------------------

export function newMatch(rivalIndex, daily = false) {
  return {
    rivalIndex,
    daily,
    end: 1,
    hammer: 1,               // the visitors start with hammer; you lead off
    score: [0, 0],
    endScores: [],           // [{points:[a,b], hammer}] per finished end
    stonesThrown: 0,
    steals: [0, 0],
    bestEnd: [0, 0],
    over: false,
    winner: -1,
  };
}

// Record a settled end into the match and decide whether the match is done.
// A tie after regulation plays extra ends until somebody scores.
export function recordEnd(match, result) {
  const points = [0, 0];
  if (result.scoringTeam >= 0) {
    points[result.scoringTeam] = result.points;
    match.score[result.scoringTeam] += result.points;
    if (result.steal) match.steals[result.scoringTeam]++;
    match.bestEnd[result.scoringTeam] =
      Math.max(match.bestEnd[result.scoringTeam], result.points);
  }
  match.endScores.push({
    points, hammer: match.hammer, blank: result.blank,
    tied: Boolean(result.tied),
  });
  match.hammer = result.nextHammer;
  const regulationDone = match.end >= MATCH.ends;
  if (regulationDone && match.score[0] !== match.score[1]) {
    match.over = true;
    match.winner = match.score[0] > match.score[1] ? 0 : 1;
  } else {
    match.end++;
    match.stonesThrown = 0;
  }
  return match;
}

export function endLabel(match) {
  return match.end > MATCH.ends
    ? `EXTRA END ${match.end - MATCH.ends}`
    : `END ${match.end} OF ${MATCH.ends}`;
}
