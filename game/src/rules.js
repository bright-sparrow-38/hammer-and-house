// rules.js — how an end is scored and whose stone comes next. Pure functions
// over the stone list: the same code calls the live "who is counting"
// highlight, the end summary and the AI's reading of the house.

import { MATCH, SHEET } from './config.js';
import { distanceToButton } from './physics.js';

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
export function countingOrder(stones) {
  return stones
    .filter(inHouse)
    .map((stone) => ({ stone, dist: distanceToButton(stone) }))
    .sort((a, b) => a.dist - b.dist);
}

// Who is scoring right now and by how much: the team owning the closest
// stone scores one for each of its stones closer than the opponent's best.
export function currentScore(stones) {
  const order = countingOrder(stones);
  if (order.length === 0) return { team: -1, points: 0, counters: [] };
  const team = order[0].stone.team;
  const counters = [];
  for (const entry of order) {
    if (entry.stone.team !== team) break;
    counters.push(entry.stone);
  }
  return { team, points: counters.length, counters };
}

// Settle a finished end. A blank end (nobody in the house) keeps the hammer
// where it is; otherwise the scoring team hands the hammer over. Scoring
// without the hammer is a steal — the best feeling in the sport.
export function settleEnd(stones, hammerTeam) {
  const { team, points } = currentScore(stones);
  if (team === -1) {
    return { scoringTeam: -1, points: 0, blank: true, steal: false, nextHammer: hammerTeam };
  }
  return {
    scoringTeam: team,
    points,
    blank: false,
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

export function stonesLeftInEnd(stonesThrown) {
  return MATCH.stonesPerEnd * 2 - stonesThrown;
}

// Hog-line rule: a delivered stone that stops short of fully crossing the
// far hog line, without touching another stone, is removed from play.
export function violatesHogLine(stone) {
  return stone.delivered && !stone.removed && !stone.touched &&
    stone.x - SHEET.stoneR <= SHEET.hogX;
}

// Free-guard-zone rule, simplified and stated in the codex: while the first
// five stones of the end are being played, an opponent guard in the zone
// that gets knocked out is put back where it was and the thrown stone is
// removed. Returns a description when the rule bites, else null.
export function freeGuardViolation(before, after, thrownStone, stonesThrown) {
  if (stonesThrown > MATCH.fgzStones) return null;
  for (const was of before) {
    if (was.team === thrownStone.team) continue;
    if (!inFreeGuardZone(was)) continue;
    const now = after.find((s) => s.id === was.id);
    if (!now || now.removed || !inFreeGuardZone(now)) {
      return { guard: was, thrown: thrownStone };
    }
  }
  return null;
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
  match.endScores.push({ points, hammer: match.hammer, blank: result.blank });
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
