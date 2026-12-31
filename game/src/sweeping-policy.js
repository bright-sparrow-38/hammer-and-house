// sweeping-policy.js — the one sweeping decision, shared verbatim by
// the AI's candidate search (preview.js simulateShot) and the live AI
// delivery (match-controller.js). The solver does not search a bare
// "swept forever" future the sweepers then improvise on: both sides
// replay this pure function of the stone's current state, evaluated at
// every physics substep, so a searched plan and its execution are the
// same delivery. Player sweeping stays the player's own hand.

import { SHEET } from './config.js';
import { GHOST_STONE_ID, effectiveFriction } from './physics.js';

// The player's brush plan: a chosen sweeping window down the sheet.
// The aim preview simulates the selected window with the same physics
// step as the live stone, so the bold PLAN line is a real future, and
// the two faint extremes (never / always) frame what the window buys.
// Sweeping live stays the player's hand; the plan is the intention the
// preview prices, not an autopilot.
export const BRUSH_PLANS = [
  { id: 'early', label: 'EARLY', fromX: 360, untilX: 560 },
  { id: 'mid', label: 'MID-SHEET', fromX: 520, untilX: 680 },
  { id: 'late', label: 'LATE', fromX: 680, untilX: 860 },
];

export function brushPlanById(id) {
  return BRUSH_PLANS.find((p) => p.id === id) || BRUSH_PLANS[1];
}

// Per-substep predicate for preview simulations: brushes down only
// while the ghost is inside the plan window. The ghost id check keeps
// the plan from sweeping other stones a collision sets moving.
export function plannedSweepPredicate(plan) {
  const { fromX, untilX } = plan || BRUSH_PLANS[1];
  return (stone) => stone.id === GHOST_STONE_ID &&
    stone.x >= fromX && stone.x < untilX;
}

function iceOf(context) {
  return context && typeof context === 'object'
    ? context.iceFactor
    : (typeof context === 'number' ? context : 1);
}

// Should the AI's sweepers be scrubbing this stone right now?
// planSweep is the solver's chosen line: scrub it until the stone
// reaches its target zone (the guard spot for a guard, the house for a
// draw or freeze), then brushes up and let it curl home. Without a
// swept plan, scrub only a stone dying short of the call. A takeout or
// raise is never swept — she wants the curl and the authority.
// Deterministic in (stone, callType, planSweep, ice): same inputs,
// same switch points, whatever the render frame rate.
export function sweepingPolicy(stone, callType, context = 1,
    planSweep = false, team = 1) {
  if (!stone || !stone.moving || stone.removed || stone.team !== team) {
    return false;
  }
  if (callType === 'takeout' || callType === 'raise') return false;
  if (planSweep) {
    return stone.x < (callType === 'guard' ? SHEET.hogX + 72 : SHEET.houseX);
  }
  const speed = Math.hypot(stone.vx, stone.vy);
  const remaining = (speed * speed) /
    (2 * effectiveFriction(false, iceOf(context)));
  const toHouse = SHEET.houseX - 60 - stone.x;
  if (callType === 'guard') return remaining < (SHEET.hogX + 70 - stone.x);
  return stone.x < SHEET.houseX && remaining < toHouse + 40;
}

// Bind a plan into the per-substep predicate stepStones consumes, so
// search and execution hand the physics the identical decision.
export function sweepingPredicate(callType, context, planSweep, team = 1) {
  return (stone) => sweepingPolicy(stone, callType, context, planSweep, team);
}
