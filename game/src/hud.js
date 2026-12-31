// hud.js — the match furniture that never leaves the screen: the
// scoreboard (end, hammer, score, ice, whose throw), the control bar
// (shot call, turn, weight meter, deliver, live telemetry) and the
// aim-preview ghost lines. Drawing only; input lives in main.js, which
// reads the hit regions registered here each frame.

import { ICE, MATCH, SHEET, VIEW, WEIGHT } from './config.js';
import { RIVALS, TEAMS } from './teams.js';
import { SHOT_TYPES } from './calls.js';
import {
  currentScore, endLabel, inFreeGuardZone, inHouse, teamToThrow,
} from './rules.js';
import { ACCENT, button, font, roundRect, text } from './draw-utils.js';
import { drawStone } from './stone-art.js';

// End, hammer and score stay on screen at all times: that trio is the match.
export function drawScoreboard(ctx, state) {
  const { match } = state;
  ctx.fillStyle = 'rgba(6,28,44,0.92)';
  ctx.fillRect(0, 0, VIEW.width, 96);
  ctx.fillStyle = ACCENT;
  ctx.fillRect(0, 96, VIEW.width, 3);

  const rival = RIVALS[match.rivalIndex];
  const names = [TEAMS[0].name, match.daily ? 'DAILY RIVAL' : TEAMS[1].name];
  const subs = ['YOU · SKIP', match.daily ? rival.name.toUpperCase() : rival.team];
  [0, 1].forEach((team) => {
    const left = team === 0;
    const x = left ? 36 : VIEW.width - 36;
    const align = left ? 'left' : 'right';
    // Team colour chip and hammer marker.
    ctx.fillStyle = TEAMS[team].stone;
    roundRect(ctx, left ? x : x - 18, 20, 18, 18, 5);
    ctx.fill();
    text(ctx, names[team], left ? x + 28 : x - 28, 30, 27, '#ffffff', align, 900);
    text(ctx, subs[team], left ? x + 28 : x - 28, 54, 13, '#9fc6dd', align, 700);
    text(ctx, String(match.score[team]), left ? 298 : VIEW.width - 298, 48, 58,
      '#ffffff', 'center', 900);
    if (match.hammer === team && !match.over) {
      // A pill of its own, clear of the score digit: hammer, last stone.
      const hx = left ? 392 : VIEW.width - 392;
      ctx.fillStyle = '#ffd94d';
      roundRect(ctx, hx - 52, 22, 104, 34, 17);
      ctx.fill();
      text(ctx, '⚒ HAMMER', hx, 34, 15, '#3a2c00', 'center', 900);
      text(ctx, 'LAST STONE', hx, 49, 10, '#3a2c00', 'center', 800);
    }
    // Stones still in hand, as labelled pips. The stone in motion is
    // NOT in hand: it gets a hollow outlined pip of its own and the
    // label says it is running, so "1 LEFT" never reads as a stone
    // still waiting to be thrown while one is already away.
    const thrownByTeam = countThrown(match, team);
    const inMotion = state.phase === 'sliding' && state.deliveredTeam === team;
    const leftCount = MATCH.stonesPerEnd - thrownByTeam;
    for (let i = 0; i < MATCH.stonesPerEnd; i++) {
      const px = (left ? 36 : VIEW.width - 36 - 8 * 22) + i * 22;
      ctx.beginPath();
      ctx.arc(px + 8, 80, 7.5, 0, Math.PI * 2);
      if (inMotion && i === leftCount) {
        ctx.strokeStyle = TEAMS[team].stone;
        ctx.lineWidth = 2.5;
        ctx.stroke();
      } else {
        ctx.fillStyle = i < leftCount
          ? TEAMS[team].stone : 'rgba(255,255,255,0.16)';
        ctx.fill();
      }
    }
    const leftLabel = match.over ? 'MATCH OVER'
      : inMotion
        ? (leftCount === 0 ? 'LAST RUNNING' : 'STONE RUNNING')
        : leftCount === 1 ? '1 TO THROW'
          : `${leftCount} TO THROW`;
    text(ctx, leftLabel,
      left ? 220 : VIEW.width - 228, 80, 11, '#9fc6dd', left ? 'left' : 'right', 800);
  });

  text(ctx, 'HAMMER & HOUSE', VIEW.width / 2, 26, 17, '#ffd94d', 'center', 900);
  text(ctx, match.over ? 'FINAL' : endLabel(match), VIEW.width / 2, 54, 30, '#ffffff', 'center', 900);
  const counting = currentScore(state.stones);
  const line = match.over
    ? `${TEAMS[match.winner].name} WIN ${match.score[0]}–${match.score[1]}`
    : counting.tied
      ? 'MEASURED TIE — NO COUNT'
      : counting.team === -1
        ? 'HOUSE EMPTY'
        : `${TEAMS[counting.team].short} COUNTING ${counting.points}`;
  text(ctx, line, VIEW.width / 2, 82, 14,
    match.over ? '#ffd94d'
      : counting.team === -1 ? '#9fc6dd' : TEAMS[counting.team].handle, 'center', 800);
  // Ice condition + whose throw: the two facts that frame every decision.
  // The ice number is the physics context's own factor — one source.
  const ice = state.physics ? state.physics.iceFactor : 1;
  const iceLabel = ice < 0.99 ? 'FAST' : ice > 1.01 ? 'GRIPPY' : 'TRUE';
  // Throw pill on your side of the board, ice on theirs: ownership is
  // readable at a glance, never borrowed from the neighbouring team.
  ctx.fillStyle = 'rgba(255,255,255,0.14)';
  roundRect(ctx, VIEW.width / 2 + 180, 68, 150, 24, 12);
  ctx.fill();
  text(ctx, `ICE ${ice.toFixed(2)}× ${iceLabel}`, VIEW.width / 2 + 255, 81, 12,
    '#cfe8f5', 'center', 800);
  if (!match.over) {
    const yours = state.deliveredTeam === 0;
    ctx.fillStyle = yours ? '#2e9e6b' : '#7a1f3d';
    roundRect(ctx, VIEW.width / 2 - 306, 68, 140, 24, 12);
    ctx.fill();
    text(ctx, yours ? '● YOUR THROW' : '● THEIR THROW', VIEW.width / 2 - 236, 81, 12,
      '#ffffff', 'center', 900);
  }
}

function countThrown(match, team) {
  let n = 0;
  for (let i = 0; i < match.stonesThrown; i++) {
    if (teamToThrow(match.hammer, i) === team) n++;
  }
  return n;
}

// Sweeping multipliers read off the physics constants, never re-typed:
// friction ×0.7 is +43% free-ice travel, curl ×0.42 is −58% bend.
export function sweepEffectLabel() {
  const curl = Math.round((1 - ICE.sweepCurl) * 100);
  const travel = Math.round((1 / ICE.sweepFriction - 1) * 100);
  return `−${curl}% CURL, +${travel}% TRAVEL`;
}

function countLabel(score) {
  if (score.tied) return 'TIED';
  if (score.team === -1) return 'EMPTY';
  return `${TEAMS[score.team].short} ${score.points}`;
}

// BEFORE → IF IT WORKS, from the controller's ruled simulation of the
// current aim (state.previewOutcome). Falls back to intent-only wording
// when no simulation has run yet — never to an invented count.
export function consequenceText(state) {
  const outcome = state.previewOutcome;
  if (!outcome) {
    return {
      draw: 'Stop closest and the count is yours.',
      guard: 'Blocks their line — they must curl around or peel it.',
      takeout: 'Clears their best stone out of the house.',
      freeze: 'Touching theirs: a hit now risks promoting your stone.',
      raise: 'Your front stone promotes into the house if it sticks.',
    }[state.shotType] || '';
  }
  if (outcome.violation) {
    return 'FGZ PROTECTED — knocking it out restores the field.';
  }
  if (outcome.hogged) return 'HOGGED at this weight — it never crosses.';
  const before = countLabel(outcome.before);
  const after = countLabel(outcome.after);
  const contact = outcome.contact
    ? ` · contact: ${TEAMS[outcome.contact.hit.team].short}` +
      `${inHouse(outcome.contact.hit) ? ' counter'
        : inFreeGuardZone(outcome.contact.hit) ? ' guard' : ' stone'}`
    : '';
  return `COUNT ${before} → ${after} if this line holds${contact}.`;
}

// ---- controls ---------------------------------------------------------------
// The bottom bar: shot call, turn, weight meter and the deliver button.
// Every clickable thing registers a hit region for main.js.

export function drawControlBar(ctx, state) {
  const y = 712;
  ctx.fillStyle = 'rgba(6,28,44,0.94)';
  ctx.fillRect(0, y - 6, VIEW.width, VIEW.height - y + 6);
  ctx.fillStyle = ACCENT;
  ctx.fillRect(0, y - 6, VIEW.width, 3);

  if (state.phase === 'sliding') {
    const yours = state.deliveredTeam === 0;
    text(ctx, state.sweeping ? 'SWEEPING — FARTHER AND STRAIGHTER'
      : (yours ? 'HOLD SPACE TO SWEEP — OR LET IT CURL' : 'THEIR STONE IS RUNNING…'),
      VIEW.width / 2, y + 30, 24, state.sweeping ? '#ffd94d' : '#ffffff', 'center', 900);
    const t = state.telemetry;
    text(ctx, t
      ? `SPEED ${t.speed} · CURL ${t.curl} px/s² · EST. TRAVEL ~${t.travelLeft}px` +
        (t.sweeping ? ` · SWEEP: ${sweepEffectLabel()}` : '')
      : (state.message || ''), VIEW.width / 2, y + 62, 16, '#9fc6dd', 'center', 700);
    return;
  }
  if (state.phase !== 'aim') {
    text(ctx, state.message || '', VIEW.width / 2, y + 32, 22, '#ffffff', 'center', 800);
    if (state.subMessage) {
      text(ctx, state.subMessage, VIEW.width / 2, y + 62, 15, '#9fc6dd', 'center', 700);
    }
    return;
  }

  // Shot call buttons.
  SHOT_TYPES.forEach((shot, i) => {
    button(ctx, state, `shot:${shot.id}`, 28 + i * 128, y + 8, 118, 40, shot.name, {
      active: state.shotType === shot.id, size: 16,
    });
  });
  const call = SHOT_TYPES.find((s) => s.id === state.shotType);
  // Consequence line: the count before and the count the simulated
  // no-sweep delivery actually leaves, after the formal rulings. A
  // takeout against a sitting two reads 2 → 1, never a promised 0;
  // the call names the intent, the simulation names the outcome.
  const consequence = consequenceText(state);
  text(ctx, call ? `${call.blurb} ${consequence}` : '', 28, y + 68, 14, '#cfe8f5', 'left', 600);
  if (state.shotReport && state.shotReport.team === 0) {
    const r = state.shotReport;
    text(ctx, `LAST: weight ${r.weight} · ${r.reason}`,
      28, y + 88 > VIEW.height - 4 ? VIEW.height - 8 : y + 88, 12, '#ffd94d', 'left', 700);
  }

  // Turn selector: in-turn and out-turn, shown as curl arrows, with the
  // exact aim angle the preview is drawn from.
  const aimDeg = Math.round(state.aimAngle * 180 / Math.PI);
  text(ctx, `TURN · AIM ${aimDeg}°`, 700, y + 16, 12, '#9fc6dd', 'center', 800);
  button(ctx, state, 'spin:-1', 652, y + 26, 92, 40, '↰ IN', { active: state.spin === -1 });
  button(ctx, state, 'spin:1', 752, y + 26, 92, 40, 'OUT ↱', { active: state.spin === 1 });

  // Weight meter with labelled bands; the marker is the promised weight.
  // Caption sits clear above the marker so the two never collide.
  const mx = 872, mw = 252;
  const band = WEIGHT.bandFor(state.weight);
  text(ctx, `WEIGHT ${Math.round(state.weight)} · ${WEIGHT.labelFor(state.weight)} ${band}`,
    mx + mw / 2, y + 10, 14, '#ffffff', 'center', 900);
  const bands = [[0, 33, '#7fc8e8'], [33, 46, '#2e9e6b'], [46, 58, '#ffd94d'],
    [58, 76, '#f08c2e'], [76, 100, '#d7263d']];
  for (const [from, to, color] of bands) {
    ctx.fillStyle = color;
    ctx.fillRect(mx + (from / 100) * mw, y + 30, ((to - from) / 100) * mw - 2, 20);
  }
  const markerX = mx + (state.weight / 100) * mw;
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.moveTo(markerX, y + 29);
  ctx.lineTo(markerX - 7, y + 19);
  ctx.lineTo(markerX + 7, y + 19);
  ctx.closePath();
  ctx.fill();
  ctx.fillRect(markerX - 2, y + 29, 4, 25);
  state.hit.push({ id: 'weight', x: mx, y: y + 20, w: mw, h: 40 });
  text(ctx, `SWEEPING: ${sweepEffectLabel()}`, mx + mw / 2, y + 68, 11,
    '#9fc6dd', 'center', 700);

  button(ctx, state, 'deliver', 1148, y + 10, 112, 62, 'DELIVER', {
    fill: '#d7263d', size: 18,
  });
}

// Aim preview: two ghost paths from the real physics — left alone the
// stone curls (dark dots), swept all the way it runs farther and
// straighter (blue dots). Each ends in a ring where it promises to stop
// or a cross where it first makes contact. Sweeping is the steering
// wheel, and the preview proves it before the stone is thrown.
function drawPreviewPath(ctx, preview, dotColor, label, labelDy) {
  if (!preview) return;
  preview.points.forEach((p, i) => {
    if (i % 2 === 1) return;
    ctx.beginPath();
    ctx.arc(p.x, p.y, 5, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255,255,255,0.95)';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(p.x, p.y, 3.2, 0, Math.PI * 2);
    ctx.fillStyle = dotColor;
    ctx.fill();
  });
  const end = preview.contact || preview.rest;
  if (!preview.contact && !preview.removed && preview.range) {
    // Landing range: the ellipse spans the two simulated ±3 weight
    // rests (preview.range, computed in refreshPreview), centred on
    // their midpoint and rotated along the span, padded by roughly a
    // stone radius so both rests sit inside it. Its size is the real
    // simulated spread, not a fixed decoration.
    const { lo, hi, span } = preview.range;
    ctx.beginPath();
    ctx.ellipse((lo.x + hi.x) / 2, (lo.y + hi.y) / 2,
      span / 2 + SHEET.stoneR, SHEET.stoneR + 6,
      Math.atan2(hi.y - lo.y, hi.x - lo.x), 0, Math.PI * 2);
    ctx.strokeStyle = dotColor;
    ctx.globalAlpha = 0.45;
    ctx.lineWidth = 2;
    ctx.setLineDash([4, 6]);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.globalAlpha = 1;
  }
  // Ghost stone at the endpoint: where this future leaves the rock.
  ctx.beginPath();
  ctx.arc(end.x, end.y, SHEET.stoneR, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(255,255,255,0.35)';
  ctx.fill();
  ctx.strokeStyle = dotColor;
  ctx.lineWidth = 2;
  ctx.stroke();
  if (preview.contact) {
    ctx.strokeStyle = '#ffb703';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(end.x - 12, end.y - 12); ctx.lineTo(end.x + 12, end.y + 12);
    ctx.moveTo(end.x + 12, end.y - 12); ctx.lineTo(end.x - 12, end.y + 12);
    ctx.stroke();
  } else if (!preview.removed) {
    ctx.beginPath();
    ctx.arc(end.x, end.y, SHEET.stoneR + 4, 0, Math.PI * 2);
    ctx.strokeStyle = dotColor;
    ctx.lineWidth = 2.5;
    ctx.setLineDash([6, 5]);
    ctx.stroke();
    ctx.setLineDash([]);
  }
  // Label on a pale chip so it stays readable over rings and stones.
  ctx.font = font(12, 900);
  const w = ctx.measureText(label).width + 16;
  ctx.fillStyle = 'rgba(244,251,255,0.92)';
  roundRect(ctx, end.x - w / 2, end.y + labelDy - 11, w, 22, 11);
  ctx.fill();
  ctx.strokeStyle = dotColor;
  ctx.lineWidth = 1.5;
  ctx.stroke();
  text(ctx, label, end.x, end.y + labelDy + 1, 12, dotColor, 'center', 900);
}

// The label names the event the line ends in: CONTACT (with whose stone
// it hits) or REST. A swept line ending in contact is never left to
// read as "sweeping stops shorter" beside an unswept rest ring.
function previewLabel(preview, swept) {
  const head = swept ? 'SWEEP ALL' : 'NO SWEEP';
  if (preview.contact) {
    const hit = preview.contact.hit;
    const what = inHouse(hit) ? 'counter'
      : inFreeGuardZone(hit) ? 'guard' : 'stone';
    return `${head} → CONTACT · ${TEAMS[hit.team].short} ${what}`;
  }
  if (preview.removed) return `${head} → OUT`;
  return `${head} → REST`;
}

export function drawPreview(ctx, state) {
  if (!state.preview) return;
  drawPreviewPath(ctx, state.previewSwept, '#2f7fc8',
    previewLabel(state.previewSwept, true), -58);
  drawPreviewPath(ctx, state.preview, '#0e4d73',
    previewLabel(state.preview, false), 42);
  // The stone in hand, waiting at the hack.
  drawStone(ctx, {
    team: 0, x: SHEET.hackX, y: SHEET.centerY,
    angle: state.spin * 0.6,
  });
  // Aim handle: a broom-head target the mouse steers.
  const ax = SHEET.hackX + Math.cos(state.aimAngle) * 300;
  const ay = SHEET.centerY + Math.sin(state.aimAngle) * 300;
  ctx.beginPath();
  ctx.arc(ax, ay, 13, 0, Math.PI * 2);
  ctx.strokeStyle = '#d7263d';
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(ax, ay, 3, 0, Math.PI * 2);
  ctx.fillStyle = '#d7263d';
  ctx.fill();
}
