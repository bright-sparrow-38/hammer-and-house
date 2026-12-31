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

// Fully past a sheet boundary: out of play, matching the physics
// module's own removal test, so a constructed after-state that never
// ran through the step is judged the same as a simulated one.
export function outOfPlay(stone) {
  const r = SHEET.stoneR;
  return stone.removed || stone.x - r > SHEET.backX ||
    stone.x + r < SHEET.left || stone.y - r < SHEET.top ||
    stone.y + r > SHEET.bottom;
}

// Free-guard-zone rule, simplified and stated in the codex (no centre-line
// no-tick rule): while the first five stones of the end are being played
// — stonesThrown is the 1-based number of the stone just delivered, so
// stones 1–5 are protected and the sixth is free — an opponent guard in
// the zone cannot be knocked OUT OF PLAY. Legal displacement is fair:
// pushed into the house, shoved sideways, or ticked back over the hog
// line while still in play is not a violation. A guard ticked back over
// the hog line keeps its protection (fgzProtected) for the next stone,
// as in the real R6(a); entering the house ends the protection.
export function freeGuardViolation(before, after, thrownStone, stonesThrown) {
  if (stonesThrown > MATCH.fgzStones) return null;
  const guards = [];
  for (const was of before) {
    if (was.team === thrownStone.team) continue;
    if (!inFreeGuardZone(was) && !was.fgzProtected) continue;
    const now = after.find((s) => s.id === was.id);
    if (!now || outOfPlay(now)) guards.push(was);
  }
  if (guards.length === 0) return null;
  return { guards, protectedGuards: guards, thrown: thrownStone };
}

// Apply the two removal rulings to a finished delivery, in rule order:
// free guard zone first, then the hog line. A free-guard violation
// restores the WHOLE pre-delivery field from the snapshot — every stone
// of both teams, guards and counters alike, including any knocked out
// of play — then removes the thrown stone, so no illegal residue of the
// delivery survives. The live controller, the AI's candidate scoring and
// the headless tests share this exact code, so a ruling can never differ
// between the game, the search and its proof. Returns what happened:
// violation.protectedGuards caused it, violation.restoredStones were
// put back.
export function applyDeliveryRulings(stones, thrownStone, snapshot, stonesThrown) {
  let violation = null;
  if (thrownStone && snapshot) {
    violation = freeGuardViolation(snapshot, stones, thrownStone, stonesThrown);
    if (violation) {
      const restoredStones = [];
      for (const was of snapshot) {
        const stone = stones.find((s) => s.id === was.id);
        if (!stone) continue;
        Object.assign(stone, { ...was });
        stone.removed = false;
        stopStone(stone);
        restoredStones.push(stone);
      }
      violation.restoredStones = restoredStones;
      thrownStone.removed = true;
      stopStone(thrownStone);
    }
  }
  const hogged = Boolean(thrownStone && violatesHogLine(thrownStone));
  if (hogged) {
    thrownStone.removed = true;
    stopStone(thrownStone);
  }
  // Refresh protection flags for the next delivery: a stone resting in
  // the zone is protected; one ticked back over the hog line but still
  // in play keeps protection; anything in the house or past the tee
  // line is just a stone again.
  for (const stone of stones) {
    if (stone.removed) { stone.fgzProtected = false; continue; }
    const was = snapshot ? snapshot.find((s) => s.id === stone.id) : null;
    const wasProtected = Boolean(stone.fgzProtected ||
      (was && (was.fgzProtected || inFreeGuardZone(was))));
    if (inFreeGuardZone(stone)) stone.fgzProtected = true;
    else if (!(wasProtected && !inHouse(stone) &&
               stone.x <= SHEET.hogX + SHEET.stoneR)) {
      stone.fgzProtected = false;
    } else {
      stone.fgzProtected = true;
    }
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

// The stakes on the hammer stone, derived from the match state alone:
// in the last regulation end (or an extra end), with one stone left in
// the end and the hammer team not already ahead, how many points must
// the hammer team score in this end to win the match outright, and what
// is counting right now. Null whenever the last stone does not decide
// the match, so no screen can claim a decider that is not one. Scoring
// `needed` wins; scoring one fewer at best ties and plays an extra end.
export function finalStoneStakes(match, stones) {
  if (!match || match.over || match.end < MATCH.ends) return null;
  if (match.stonesThrown < MATCH.stonesPerEnd * 2 - 1) return null;
  const team = match.hammer;
  const needed = match.score[1 - team] - match.score[team] + 1;
  if (needed < 1) return null;
  const counting = currentScore(stones);
  return {
    team,
    needed,
    countingTeam: counting.team,
    countingPoints: counting.points,
    tied: counting.tied,
  };
}

export function endLabel(match) {
  return match.end > MATCH.ends
    ? `EXTRA END ${match.end - MATCH.ends}`
    : `END ${match.end} OF ${MATCH.ends}`;
}
