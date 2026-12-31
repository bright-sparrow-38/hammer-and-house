// shot-result.js — one delivery, remembered whole. The live controller,
// the takeout replay screen and the headless tests all read this same
// record: the field before, the field after the formal rulings, the
// first contact, what was removed or moved, and the count on both sides
// of the throw. Counts come from rules.currentScore on the two fields,
// never from a label somebody typed, so a replay cannot announce a
// score change the stones did not actually produce.

import { currentScore, inHouse } from './rules.js';

function positions(stones) {
  return stones.map((s) => ({
    id: s.id, team: s.team, x: s.x, y: s.y,
    removed: Boolean(s.removed), inHouse: inHouse(s),
  }));
}

function countOf(stones) {
  const score = currentScore(stones);
  return {
    team: score.team,
    points: score.points,
    tied: score.tied,
    counterIds: score.counters.map((s) => s.id),
  };
}

// before / after are stone lists (snapshots are fine); after is the
// field once applyDeliveryRulings has had its say, removed stones
// included so their exit positions survive. contact is the thrown
// stone's first contact ({x, y, hit} or {x, y, hitId, hitTeam}).
export function buildShotResult({
  before, after, thrownId, contact = null, collisions = 0,
  ruling = null, path = [], release = null,
}) {
  const beforePos = positions(before);
  const afterPos = positions(after);
  const afterById = new Map(afterPos.map((p) => [p.id, p]));
  const removedStoneIds = beforePos
    .filter((p) => !p.removed &&
      (!afterById.has(p.id) || afterById.get(p.id).removed))
    .map((p) => p.id);
  const movedStoneIds = beforePos
    .filter((p) => {
      const now = afterById.get(p.id);
      return now && !now.removed && !p.removed &&
        Math.hypot(now.x - p.x, now.y - p.y) > 1;
    })
    .map((p) => p.id);
  const hitId = contact
    ? (contact.hitId ?? (contact.hit ? contact.hit.id : null))
    : null;
  const hitTeam = contact
    ? (contact.hitTeam ?? (contact.hit ? contact.hit.team : null))
    : null;
  const thrownAfter = afterById.get(thrownId) || null;
  return {
    thrownId,
    beforeCount: countOf(before),
    afterCount: countOf(after),
    beforePositions: beforePos,
    afterPositions: afterPos,
    contact: contact
      ? { x: contact.x, y: contact.y, hitId, hitTeam }
      : null,
    targetId: hitId,
    removedStoneIds,
    movedStoneIds,
    collisions,
    ruleResult: {
      violation: Boolean(ruling && ruling.violation),
      hogged: Boolean(ruling && ruling.hogged),
    },
    actualRest: thrownAfter
      ? { x: thrownAfter.x, y: thrownAfter.y, removed: thrownAfter.removed }
      : null,
    path,
    release,
  };
}
