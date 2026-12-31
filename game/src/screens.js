// screens.js — the full-screen overlays: menu with the tournament
// ladder, the shot codex (calls, rules, strategy, ladder), the end
// summary and the final match summary. Each draws over the ice and
// registers its buttons; the live sheet itself is render.js's job.

import { MATCH, SHEET, VIEW } from './config.js';
import { RIVALS, TEAMS } from './teams.js';
import { SHOT_TYPES } from './calls.js';
import { dailyStreak } from './save.js';
import { currentScore } from './rules.js';
import {
  ACCENT, INK, PAPER, button, font, panel, roundRect, text, wrapText,
  wrapTextLeft,
} from './draw-utils.js';
import { iceTexture } from './ice.js';
import { drawStone } from './stone-art.js';
import { drawControlBar, drawFgzChip, drawScoreboard } from './hud.js';

export function drawEndSummary(ctx, state) {
  const r = state.lastEnd;
  if (!r) return;
  panel(ctx, 340, 210, 600, 330);
  text(ctx, r.tied ? 'MEASURED TIE' : r.blank ? 'BLANK END'
    : (r.steal ? 'STEAL!' : 'END SCORED'),
    VIEW.width / 2, 262, 40, r.steal ? '#d7263d' : INK, 'center', 900);
  const line = r.tied
    ? 'Dead level at the button. Nobody counts; the hammer stays.'
    : r.blank
      ? 'Nobody in the house. The hammer stays put.'
      : `${TEAMS[r.scoringTeam].name} take ${r.points} point${r.points > 1 ? 's' : ''}` +
        (r.steal ? ' without the hammer!' : '.');
  text(ctx, line, VIEW.width / 2, 306, 20, INK, 'center', 700);
  text(ctx, `${TEAMS[0].name}  ${state.match.score[0]} — ${state.match.score[1]}  ${TEAMS[1].name}`,
    VIEW.width / 2, 352, 30, INK, 'center', 900);
  text(ctx, state.match.over ? 'That settles the match.'
    : `${TEAMS[state.match.hammer].name} hold the hammer next end.`,
    VIEW.width / 2, 394, 17, '#47657a', 'center', 700);
  drawMiniScoreGrid(ctx, state, VIEW.width / 2, 446);
  button(ctx, state, 'continue', VIEW.width / 2 - 110, 486, 220, 44,
    state.match.over ? 'FINAL SCORE' : 'NEXT END', { fill: '#0e7fb8', size: 18 });
}

// The classic curling scoreboard grid: one column per end under its
// END number, an H in the cell of the team that held last stone (readable
// at contact-sheet size, unlike a dot), totals at the right.
export function drawMiniScoreGrid(ctx, state, cx, cy) {
  const ends = state.match.endScores;
  const cols = Math.max(MATCH.ends, ends.length);
  const cw = 44;
  const x0 = cx - ((cols + 1) * cw) / 2;
  for (let e = 0; e < cols; e++) {
    text(ctx, String(e + 1), x0 + e * cw + (cw - 4) / 2, cy - 24, 13,
      '#7b97a8', 'center', 900);
  }
  text(ctx, 'END', x0 - 8, cy - 24, 11, '#7b97a8', 'right', 900);
  text(ctx, 'TOT', x0 + cols * cw + 16, cy - 24, 11, '#7b97a8', 'center', 900);
  [0, 1].forEach((team) => {
    const y = cy + team * 30;
    text(ctx, TEAMS[team].short, x0 - 8, y, 14, TEAMS[team].stoneDark, 'right', 900);
    for (let e = 0; e < cols; e++) {
      const x = x0 + e * cw;
      // The last recorded end of a finished match is the decider;
      // wash its column so the turning point reads at a glance.
      if (state.match.over && e === ends.length - 1) {
        ctx.fillStyle = 'rgba(255,217,77,0.38)';
        ctx.fillRect(x, y - 13, cw - 4, 26);
      }
      ctx.strokeStyle = 'rgba(18,48,63,0.3)';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(x, y - 13, cw - 4, 26);
      const rec = ends[e];
      if (rec) {
        text(ctx, String(rec.points[team]), x + (cw - 4) / 2, y, 16, INK, 'center', 800);
        if (rec.hammer === team) {
          ctx.fillStyle = '#ffb703';
          roundRect(ctx, x + cw - 17, y + 2, 13, 11, 3);
          ctx.fill();
          text(ctx, 'H', x + cw - 10.5, y + 8, 9, '#3a2c00', 'center', 900);
        }
      }
    }
    text(ctx, String(state.match.score[team]), x0 + cols * cw + 16, y, 20, INK, 'center', 900);
  });
}

export function drawMenu(ctx, state) {
  ctx.drawImage(iceTexture(), 0, 0);
  ctx.fillStyle = 'rgba(5,24,38,0.62)';
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);
  text(ctx, 'HAMMER & HOUSE', VIEW.width / 2, 120, 76, '#ffffff', 'center', 900);
  text(ctx, 'Six ends. Eight stones. One hammer. Steal the house.',
    VIEW.width / 2, 172, 22, '#ffd94d', 'center', 700);
  text(ctx, '6 ENDS · 8 STONES A SIDE · 4 RIVALS · FREE GUARD ZONE IN PLAY',
    VIEW.width / 2, 204, 15, '#cfe8f5', 'center', 800);

  // Ladder cards.
  RIVALS.forEach((rival, i) => {
    const x = 90 + i * 285;
    const unlocked = i <= state.career.ladder;
    const selected = state.selectedRival === i;
    ctx.fillStyle = selected ? '#ffd94d' : 'rgba(244,251,255,0.94)';
    roundRect(ctx, x, 248, 262, 216, 14);
    ctx.fill();
    if (selected) { ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 3; ctx.stroke(); }
    text(ctx, rival.tier, x + 131, 278, 14, '#0e7fb8', 'center', 900);
    text(ctx, rival.name, x + 131, 312, 19, INK, 'center', 900);
    text(ctx, rival.team, x + 131, 340, 14, '#47657a', 'center', 800);
    text(ctx, rival.record, x + 131, 368, 15, INK, 'center', 700);
    wrapText(ctx, rival.line, x + 131, 400, 228, 14, '#47657a');
    text(ctx, unlocked ? (selected ? '● SELECTED' : 'TAP TO SELECT') : '🔒 WIN TO UNLOCK',
      x + 131, 442, 13, unlocked ? '#2e9e6b' : '#8aa5b5', 'center', 900);
    if (unlocked) state.hit.push({ id: `rival:${i}`, x, y: 248, w: 262, h: 216 });
  });

  button(ctx, state, 'play', VIEW.width / 2 - 330, 506, 300, 64, '▶  PLAY MATCH',
    { fill: '#d7263d', size: 24 });
  button(ctx, state, 'daily', VIEW.width / 2 + 30, 506, 300, 64,
    `DAILY · ${state.dailyLabel}`, { fill: '#0e7fb8', size: 20 });
  button(ctx, state, 'codex', VIEW.width / 2 - 150, 590, 300, 52, 'SHOT CODEX & RULES',
    { fill: 'rgba(255,255,255,0.16)', size: 18 });

  const c = state.career;
  text(ctx, `CAREER  ${c.wins}W / ${c.matches - c.wins}L   ·   STEALS ${c.steals}` +
    `   ·   BEST END ${c.bestEnd}${c.champion ? '   ·   ★ WORLD CHAMPION' : ''}`,
    VIEW.width / 2, 692, 17, '#cfe8f5', 'center', 800);
  text(ctx, 'Aim with the mouse · wheel sets weight · Q/E turn · click or SPACE delivers · hold to sweep',
    VIEW.width / 2, 728, 15, '#9fc6dd', 'center', 600);
}

// Mini diagram for the codex: a pocket house, the stones that matter, and
// the arrow of the shot being described.
function drawShotDiagram(ctx, x, y, shotId) {
  const hx = x + 102, hy = y + 46;
  ctx.fillStyle = '#e8f4fa';
  roundRect(ctx, x, y, 140, 92, 10);
  ctx.fill();
  [[34, '#1b6fc4'], [23, '#ffffff'], [12, '#d7263d']].forEach(([r, color]) => {
    ctx.beginPath(); ctx.arc(hx, hy, r, 0, Math.PI * 2);
    ctx.fillStyle = color; ctx.fill();
  });
  const mini = (mx, my, team) => {
    ctx.beginPath(); ctx.arc(mx, my, 10, 0, Math.PI * 2);
    ctx.fillStyle = '#5d6a74'; ctx.fill();
    ctx.beginPath(); ctx.arc(mx, my, 7, 0, Math.PI * 2);
    ctx.fillStyle = TEAMS[team].stone; ctx.fill();
    ctx.strokeStyle = TEAMS[team].stoneDark; ctx.lineWidth = 1.5; ctx.stroke();
  };
  if (shotId === 'draw') { arrow(ctx, x + 16, y + 76, hx - 4, hy + 2); mini(hx - 2, hy, 0); }
  if (shotId === 'guard') { mini(hx, hy, 0); arrow(ctx, x + 14, y + 70, x + 52, y + 48); mini(x + 62, hy, 0); }
  if (shotId === 'takeout') { mini(hx, hy, 1); arrow(ctx, x + 14, y + 78, hx - 14, hy + 6); }
  if (shotId === 'freeze') { mini(hx + 8, hy - 8, 1); arrow(ctx, x + 14, y + 78, hx - 26, hy + 12); mini(hx - 12, hy + 8, 0); }
  if (shotId === 'raise') { mini(x + 58, y + 62, 0); arrow(ctx, x + 14, y + 80, x + 46, y + 66); arrow(ctx, x + 66, y + 54, hx - 6, hy + 4); }
}

function arrow(ctx, x1, y1, x2, y2) {
  ctx.strokeStyle = '#d7263d';
  ctx.lineWidth = 4;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.quadraticCurveTo((x1 + x2) / 2, Math.min(y1, y2) - 16, x2, y2);
  ctx.stroke();
  const a = Math.atan2(y2 - (Math.min(y1, y2) - 16), x2 - (x1 + x2) / 2);
  ctx.beginPath();
  ctx.moveTo(x2, y2);
  ctx.lineTo(x2 - 12 * Math.cos(a - 0.45), y2 - 12 * Math.sin(a - 0.45));
  ctx.lineTo(x2 - 12 * Math.cos(a + 0.45), y2 - 12 * Math.sin(a + 0.45));
  ctx.closePath();
  ctx.fillStyle = '#d7263d';
  ctx.fill();
}

export function drawCodex(ctx, state) {
  ctx.drawImage(iceTexture(), 0, 0);
  panel(ctx, 60, 118, 1160, 612);
  text(ctx, 'SHOT CODEX', 110, 162, 36, INK, 'left', 900);
  text(ctx, 'Five calls cover every end: draws score, takeouts erase, guards set the trap.',
    110, 196, 17, '#47657a', 'left', 600);
  SHOT_TYPES.forEach((shot, i) => {
    const x = 104 + (i % 3) * 372;
    const y = 216 + Math.floor(i / 3) * 150;
    drawShotDiagram(ctx, x, y, shot.id);
    text(ctx, shot.name, x + 152, y + 18, 20, INK, 'left', 900);
    wrapTextLeft(ctx, shot.blurb, x + 152, y + 46, 204, 14, '#33566b');
    wrapTextLeft(ctx, shot.detail, x + 152, y + 92, 204, 12.5, '#7b97a8');
  });
  // Bottom left: the rules, then strategy — labelled as strategy, because
  // no rule makes a hammer team play for two; that is a choice. Bottom
  // right: the ladder and your record.
  const ry = 500;
  text(ctx, 'THE RULES THAT MATTER', 104, ry, 19, INK, 'left', 900);
  const rules = [
    'Closest stone scores, one per stone nearer than their best. Dead level is a measured tie: nobody counts.',
    'Hammer is the last stone: scoring hands it over, a blank end keeps it.',
    'Hog line: stop short of it untouched and the stone is removed.',
    'Free guard zone (simplified, no no-tick): for five stones, an opponent guard cannot be knocked out of play — field restored, your stone goes. Into the house is legal.',
    'Sweeping reduces friction and curl in this simulation, so the stone travels farther and straighter.',
  ];
  let ruleY = ry + 24;
  for (const rule of rules) {
    ruleY = wrapTextLeft(ctx, `• ${rule}`, 104, ruleY, 600, 13, '#33566b') + 3;
  }
  text(ctx, 'STRATEGY TIP', 104, ruleY + 6, 15, '#0e7fb8', 'left', 900);
  wrapTextLeft(ctx,
    'With the hammer, play for two or blank the end; without it, force one or steal. A choice, not a rule.',
    104, ruleY + 28, 600, 13, '#47657a');
  const lx = 764;
  text(ctx, 'TOURNAMENT LADDER', lx, ry, 19, INK, 'left', 900);
  text(ctx, 'rival records', lx + 408, ry, 12, '#7b97a8', 'right', 700);
  RIVALS.forEach((rival, i) => {
    const y = ry + 30 + i * 27;
    const unlocked = i <= state.career.ladder;
    const inProgress = i === state.match.rivalIndex && !state.match.over;
    if (inProgress) {
      ctx.fillStyle = '#fff3c4';
      roundRect(ctx, lx - 8, y - 13, 424, 26, 8);
      ctx.fill();
    }
    text(ctx, `${i + 1}. ${rival.name}`, lx, y, 15,
      unlocked ? INK : '#9db4c2', 'left', 800);
    text(ctx, inProgress ? `${rival.tier} · IN PROGRESS`
      : unlocked ? `${rival.tier} · ${rival.record}` : 'LOCKED — WIN TO UNLOCK',
      lx + 408, y, 13, inProgress ? '#8a5a00'
        : unlocked ? '#47657a' : '#9db4c2', 'right', 700);
  });
  const c = state.career;
  text(ctx, `ENTERING MATCH ${c.wins}W/${c.matches - c.wins}L · STEALS ${c.steals} · ` +
    `BEST END ${c.bestEnd} · TAKEOUTS ${c.takeouts}`,
    lx, ry + 140, 13, '#0e7fb8', 'left', 800);
  const streak = dailyStreak(c, state.today || new Date());
  if (streak > 1) {
    text(ctx, `DAILY STREAK ${streak} DAYS · TODAY ${state.dailyLabel}`,
      lx, ry + 162, 14, '#2e9e6b', 'left', 800);
  }
  button(ctx, state, 'back', VIEW.width - 250, 142, 150, 44, '← BACK',
    { fill: '#0e7fb8', size: 17 });
  // The match HUD stays up over the codex: end, hammer and score are
  // never off screen, even while reading the calls.
  drawScoreboard(ctx, state);
}

export function drawSummary(ctx, state) {
  ctx.drawImage(iceTexture(), 0, 0);
  // The final house stays on show beside the panel: counters, guards and
  // the hammer stone where it came to rest.
  const counting = currentScore(state.stones);
  const counterIds = new Map(counting.counters.map((s, i) => [s.id, i + 1]));
  for (const stone of state.stones) {
    if (stone.removed) continue;
    drawStone(ctx, stone, {
      counting: counterIds.has(stone.id),
      badge: counterIds.get(stone.id),
      time: state.time || 0,
    });
  }
  drawScoreboard(ctx, state);
  const { match } = state;
  const won = match.winner === 0;
  const cx = 430;
  // A light wash that fades out before the house: the panel side is
  // shaded, the final stones and their counting badges stay at full
  // strength — they are the evidence for the score beside them.
  const wash = ctx.createLinearGradient(0, 0, VIEW.width, 0);
  wash.addColorStop(0, 'rgba(5,24,38,0.40)');
  wash.addColorStop(0.58, 'rgba(5,24,38,0.14)');
  wash.addColorStop(0.78, 'rgba(5,24,38,0.02)');
  wash.addColorStop(1, 'rgba(5,24,38,0)');
  ctx.fillStyle = wash;
  ctx.fillRect(0, 96, VIEW.width, VIEW.height - 96);
  ctx.fillStyle = PAPER;
  roundRect(ctx, 110, 150, 640, 540, 18);
  ctx.fill();
  ctx.strokeStyle = ACCENT;
  ctx.lineWidth = 3;
  ctx.stroke();
  if (won) drawLanternTrophy(ctx, cx - 238, 212);
  text(ctx, won ? 'LANTERNS WIN' : `${TEAMS[1].name} WIN`,
    cx + (won ? 24 : 0), 212, 46, won ? '#b8860b' : INK, 'center', 900);
  text(ctx, `${match.score[0]} — ${match.score[1]}` +
    (match.end > MATCH.ends ? '  ·  settled in an extra end' : ''),
    cx, 262, 34, INK, 'center', 900);
  text(ctx, match.daily
    ? `Daily challenge · ${state.dailyLabel} · same ice for everyone (UTC)`
    : `vs ${RIVALS[match.rivalIndex].name} · ${RIVALS[match.rivalIndex].tier}`,
    cx, 300, 17, '#47657a', 'center', 700);
  drawMiniScoreGrid(ctx, state, cx, 356);
  // Steals listed per team: an end is a steal only for the team that
  // scored it without the hammer, and either side can be that team.
  const stealEnds = [[], []];
  match.endScores.forEach((rec, i) => {
    const scorer = rec.points[0] > 0 ? 0 : rec.points[1] > 0 ? 1 : -1;
    if (scorer >= 0 && scorer !== rec.hammer) stealEnds[scorer].push(i + 1);
  });
  const stealNote = stealEnds
    .map((ends, team) => ends.length
      ? `${TEAMS[team].short} steals in end${ends.length > 1 ? 's' : ''} ${ends.join(' and ')}`
      : null)
    .filter(Boolean)
    .join(' · ');
  text(ctx, 'H = held the hammer that end' + (stealNote ? ` · ${stealNote}` : ''),
    cx, 428, 13, '#7b97a8', 'center', 600);

  const stats = [
    ['LAN STEALS', match.steals[0]], ['MATCH BEST END', match.bestEnd[0]],
    ['CAREER WINS', state.career.wins], ['MATCHES', state.career.matches],
  ];
  stats.forEach(([label, value], i) => {
    const x = cx - 225 + i * 150;
    ctx.fillStyle = '#e8f4fa';
    roundRect(ctx, x - 64, 458, 128, 84, 12);
    ctx.fill();
    text(ctx, String(value), x, 490, 36, INK, 'center', 900);
    text(ctx, label, x, 524, 12, '#47657a', 'center', 800);
  });
  if (match.steals[0] > 0 && match.endScores.length) {
    // The last-end clause is read off the final end's own record —
    // who scored it, how many, and who held the hammer — never assumed
    // from the match best end, which may have come earlier.
    const last = match.endScores[match.endScores.length - 1];
    const lastClause = last.points[0] > 0
      ? `, then ${last.points[0]} in the last end` +
        (last.hammer === 0 ? ' with it.' : ' — one more steal.')
      : last.points[1] > 0
        ? `, but ${TEAMS[1].short} took ${last.points[1]} in the last end` +
          (last.hammer === 1 ? ' with it.' : ' on a steal.')
        : ', and a blanked last end.';
    text(ctx, `Turning point: ${match.steals[0]} steal${match.steals[0] > 1 ? 's' : ''} ` +
      `without hammer${lastClause}`,
      cx, 560, 14, '#47657a', 'center', 700);
  }
  if (won && !match.daily && match.rivalIndex < 3) {
    text(ctx, `Next on the ladder: ${RIVALS[match.rivalIndex + 1].name}`,
      cx, 586, 17, '#2e9e6b', 'center', 800);
  } else if (won && match.rivalIndex === 3 && !match.daily) {
    text(ctx, '★ You beat the Hammer of Åre. The rink is yours. ★',
      cx, 586, 17, '#b8860b', 'center', 800);
  }
  button(ctx, state, 'rematch', cx - 300, 606, 280, 56, 'REMATCH',
    { fill: '#d7263d', size: 20 });
  button(ctx, state, 'menu', cx + 20, 606, 280, 56, 'TOURNAMENT',
    { fill: '#0e7fb8', size: 20 });
}

// The club trophy: a gold lantern on a granite plinth, drawn in-world
// rather than borrowed clip-art.
function drawLanternTrophy(ctx, x, y) {
  ctx.strokeStyle = '#b8860b';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(x, y - 34); ctx.lineTo(x, y - 24);
  ctx.stroke();
  ctx.fillStyle = '#8f1224';
  roundRect(ctx, x - 16, y - 26, 32, 8, 3); ctx.fill();
  const glow = ctx.createRadialGradient(x, y, 2, x, y, 26);
  glow.addColorStop(0, '#ffe9a8');
  glow.addColorStop(1, '#f2b705');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.ellipse(x, y, 17, 20, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(143,18,36,0.55)';
  ctx.lineWidth = 1.5;
  for (const dx of [-11, 0, 11]) {
    ctx.beginPath();
    ctx.ellipse(x, y, Math.max(2, 17 - Math.abs(dx)), 20, 0, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.fillStyle = '#8f1224';
  roundRect(ctx, x - 13, y + 18, 26, 7, 3); ctx.fill();
  ctx.fillStyle = '#39434b';
  roundRect(ctx, x - 20, y + 27, 40, 9, 3); ctx.fill();
}

// ---- shot replay ------------------------------------------------------------
// One delivery replayed from its ShotResult: the thrown stone's real
// path, the target's dashed BEFORE outline, the first-contact cross,
// where everything finished, and the count change the rules computed
// on the two fields. Nothing here is posed — move a stone in the
// simulation and every mark on this screen moves with it.

function replayChip(ctx, label, x, y, color, fill) {
  ctx.font = font(12, 900);
  const w = ctx.measureText(label).width + 18;
  ctx.fillStyle = fill;
  roundRect(ctx, x - w / 2, y - 12, w, 24, 12);
  ctx.fill();
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.5;
  ctx.stroke();
  text(ctx, label, x, y + 1, 12, color, 'center', 900);
  return w;
}

function countPhrase(count) {
  if (count.tied) return 'TIED';
  if (count.team === -1) return 'EMPTY';
  return `${TEAMS[count.team].short} ${count.points}`;
}

export function drawShotReplay(ctx, state) {
  const result = state.shotResult || state.lastShotResult;
  ctx.drawImage(iceTexture(), 0, 0);
  drawFgzChip(ctx, state);
  if (!result) { drawScoreboard(ctx, state); drawControlBar(ctx, state); return; }

  const beforeById = new Map(result.beforePositions.map((p) => [p.id, p]));
  const afterById = new Map(result.afterPositions.map((p) => [p.id, p]));
  const targetBefore = result.targetId != null
    ? beforeById.get(result.targetId) : null;
  const targetAfter = result.targetId != null
    ? afterById.get(result.targetId) : null;
  const targetRemoved = Boolean(targetAfter && targetAfter.removed);

  // The thrown stone's actual path, hack to rest.
  if (result.path && result.path.length > 1) {
    ctx.strokeStyle = 'rgba(215,38,61,0.55)';
    ctx.lineWidth = 3;
    ctx.setLineDash([2, 9]);
    ctx.lineCap = 'round';
    ctx.beginPath();
    result.path.forEach((p, i) => {
      if (i === 0) ctx.moveTo(p.x, p.y);
      else ctx.lineTo(p.x, p.y);
    });
    ctx.stroke();
    ctx.setLineDash([]);
  }

  // Where the target went: a dashed exit line to its real final
  // position, clamped to the sheet edge when it left play.
  if (targetBefore && targetAfter &&
      Math.hypot(targetAfter.x - targetBefore.x,
        targetAfter.y - targetBefore.y) > 4) {
    const exitX = Math.min(targetAfter.x, SHEET.right - 12);
    const exitY = Math.max(SHEET.top + 14,
      Math.min(SHEET.bottom - 14, targetAfter.y));
    ctx.strokeStyle = 'rgba(184,134,11,0.85)';
    ctx.lineWidth = 3;
    ctx.setLineDash([8, 7]);
    ctx.beginPath();
    ctx.moveTo(targetBefore.x, targetBefore.y);
    ctx.lineTo(exitX, exitY);
    ctx.stroke();
    ctx.setLineDash([]);
    const ang = Math.atan2(exitY - targetBefore.y, exitX - targetBefore.x);
    ctx.beginPath();
    ctx.moveTo(exitX, exitY);
    ctx.lineTo(exitX - 14 * Math.cos(ang - 0.45),
      exitY - 14 * Math.sin(ang - 0.45));
    ctx.lineTo(exitX - 14 * Math.cos(ang + 0.45),
      exitY - 14 * Math.sin(ang + 0.45));
    ctx.closePath();
    ctx.fillStyle = 'rgba(184,134,11,0.9)';
    ctx.fill();
  }

  // The field after, counting badges on.
  const counting = currentScore(state.stones);
  const counterIds = new Map(counting.counters.map((s, i) => [s.id, i + 1]));
  for (const stone of state.stones) {
    if (stone.removed) continue;
    drawStone(ctx, stone, {
      counting: counterIds.has(stone.id),
      badge: counterIds.get(stone.id),
      time: state.time || 0,
    });
  }

  // BEFORE: the target where it sat when the stone was released.
  if (targetBefore) {
    ctx.beginPath();
    ctx.arc(targetBefore.x, targetBefore.y, SHEET.stoneR + 3, 0, Math.PI * 2);
    ctx.strokeStyle = '#b8860b';
    ctx.lineWidth = 3.5;
    ctx.setLineDash([7, 5]);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.strokeStyle = 'rgba(184,134,11,0.7)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(targetBefore.x + 14, targetBefore.y - SHEET.stoneR - 4);
    ctx.lineTo(targetBefore.x + 34, targetBefore.y - 52);
    ctx.stroke();
    replayChip(ctx,
      `BEFORE · ${TEAMS[targetBefore.team].short} SHOT STONE`,
      targetBefore.x + 58, targetBefore.y - 64,
      '#8a5a00', 'rgba(255,248,220,0.96)');
  }

  // First contact, marked where the granite actually met.
  if (result.contact) {
    const { x, y } = result.contact;
    ctx.strokeStyle = '#ffb703';
    ctx.lineWidth = 5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x - 13, y - 13); ctx.lineTo(x + 13, y + 13);
    ctx.moveTo(x + 13, y - 13); ctx.lineTo(x - 13, y + 13);
    ctx.stroke();
  }

  // AFTER: the thrown stone where it finished, ringed.
  if (result.actualRest && !result.actualRest.removed) {
    ctx.beginPath();
    ctx.arc(result.actualRest.x, result.actualRest.y, SHEET.stoneR + 8,
      0, Math.PI * 2);
    ctx.strokeStyle = '#2e9e6b';
    ctx.lineWidth = 3.5;
    ctx.stroke();
    replayChip(ctx, '✕ FIRST CONTACT → AFTER',
      result.actualRest.x - 42, result.actualRest.y + 52,
      '#1d6b45', 'rgba(232,248,240,0.96)');
  }
  if (targetRemoved) {
    replayChip(ctx, 'OUT OF PLAY',
      SHEET.right - 86, (targetAfter ? targetAfter.y : SHEET.centerY) + 42,
      '#8a5a00', 'rgba(255,248,220,0.96)');
  }

  // The verdict panel on the quiet end of the sheet: call, count
  // change in type big enough to read at contact-sheet size, and what
  // the collision did — all read off the ShotResult.
  const call = SHOT_TYPES.find((s) => s.id === state.shotType);
  ctx.fillStyle = 'rgba(244,251,255,0.96)';
  roundRect(ctx, 64, 196, 452, 196, 16);
  ctx.fill();
  ctx.strokeStyle = ACCENT;
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.fillStyle = '#d7263d';
  roundRect(ctx, 64, 196, 452, 10, 5);
  ctx.fill();
  text(ctx, `${call ? call.name : 'SHOT'} REPLAY`, 92, 240, 30, INK, 'left', 900);
  text(ctx, `${countPhrase(result.beforeCount)} → ${countPhrase(result.afterCount)}`,
    92, 292, 48, '#d7263d', 'left', 900);
  const verdict = result.ruleResult.violation
    ? 'FGZ VIOLATION — FIELD RESTORED'
    : targetRemoved && result.actualRest && !result.actualRest.removed
      ? 'COUNTER REMOVED · HIT AND ROLL'
      : targetRemoved ? 'COUNTER REMOVED'
        : result.contact ? 'CONTACT MADE' : 'NO CONTACT';
  text(ctx, verdict, 92, 332, 17, '#0e4d73', 'left', 900);
  text(ctx, `END ${state.match.end} OF ${MATCH.ends} · SAME MATCH, REPLAYED`,
    92, 360, 13, '#47657a', 'left', 800);

  drawScoreboard(ctx, state);
  drawControlBar(ctx, state);
}
