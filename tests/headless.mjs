// headless.mjs — a whole match with no browser: both skips choose calls
// and solve deliveries with the game's own AI, stones slide through the
// game's own physics step (sweeping decided frame by frame, as live),
// rulings come from rules.js, ends settle and record exactly as the
// controller does. Shared by the AI batch and match integration tests.

import { MATCH, SHEET } from '../game/src/config.js';
import { makePhysicsContext, makeStone, stepStones } from '../game/src/physics.js';
import {
  applyDeliveryRulings, currentScore, newMatch, recordEnd, settleEnd,
  teamToThrow,
} from '../game/src/rules.js';
import { chooseCall, planDelivery } from '../game/src/ai.js';
import { sweepingPredicate } from '../game/src/sweeping-policy.js';
import { makeRng } from '../game/src/rng.js';

// The controller's per-end ice schedule, mirrored so headless ends run
// on the same sheet the live game would deal.
export function iceForEnd(end) {
  return 0.96 + ((end * 7) % 5) * 0.02;
}

export function playMatch({ seed = 1, rivals, rivalIndex = 1 }) {
  const rng = makeRng(seed);
  const match = newMatch(rivalIndex);
  const stats = [0, 1].map(() => ({
    throws: 0, calls: {}, takeouts: 0, takeoutHits: 0,
    landingErrors: [], steals: 0,
  }));
  const throwOrder = [];
  let endsPlayed = 0;
  while (!match.over && endsPlayed < 12) {
    const physics = makePhysicsContext(iceForEnd(match.end));
    let stones = [];
    match.stonesThrown = 0;
    for (let thrown = 0; thrown < MATCH.stonesPerEnd * 2; thrown++) {
      const team = teamToThrow(match.hammer, match.stonesThrown);
      throwOrder.push(team);
      const rival = rivals[team];
      const call = chooseCall(stones, match, rival, rng, team);
      const plan = planDelivery(stones, call, rival, rng, physics, team, {
        stonesThrown: match.stonesThrown,
        hammer: match.hammer,
        end: match.end,
      });
      const snapshot = stones.filter((s) => !s.removed)
        .map((s) => ({ ...s }));
      const stone = makeStone(team, SHEET.hackX, SHEET.centerY);
      stone.vx = Math.cos(plan.angle) * plan.speed;
      stone.vy = Math.sin(plan.angle) * plan.speed;
      stone.spin = plan.spin;
      stone.moving = true;
      stone.delivered = true;
      stones.push(stone);
      match.stonesThrown++;
      const sweep = sweepingPredicate(plan.sweepPlan.callType, physics,
        plan.sweepPlan.planSweep, team);
      for (let t = 0; t < 25 && stones.some((s) => s.moving && !s.removed); t += 1 / 60) {
        stepStones(stones, 1 / 60, sweep, physics);
      }
      applyDeliveryRulings(stones, stone, snapshot, match.stonesThrown);
      const st = stats[team];
      st.throws++;
      st.calls[plan.call] = (st.calls[plan.call] || 0) + 1;
      if (plan.call === 'takeout' && plan.target) {
        st.takeouts++;
        // Success is neutralising the counter: removed, out of the
        // house, or simply no longer counting behind the thrown stone.
        const targetAfter = stones.find((s) => s.id === plan.target.id);
        const counting = currentScore(stones.filter((s) => !s.removed));
        if (!targetAfter || targetAfter.removed ||
            !counting.counters.some((s) => s.id === targetAfter.id)) {
          st.takeoutHits++;
        }
      }
      if (plan.stopAt && !stone.removed) {
        st.landingErrors.push(Math.hypot(
          stone.x - plan.stopAt.x, stone.y - plan.stopAt.y));
      }
      stones = stones.filter((s) => !s.removed);
    }
    const result = settleEnd(stones, match.hammer);
    if (result.steal) stats[result.scoringTeam].steals++;
    recordEnd(match, result);
    endsPlayed++;
  }
  return { match, stats, throwOrder, endsPlayed };
}
