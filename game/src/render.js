// render.js — the scene composer. One authoritative match state comes
// in; this module decides what is on screen and in what order, and
// delegates every surface to its owner: ice.js the sheet, stone-art.js
// the stones and sweepers, hud.js the scoreboard, controls and preview,
// screens.js the menu, codex and summaries. Drawing only; input lives
// in main.js, which reads the hit regions registered here each frame.

import { MATCH, SHEET, VIEW } from './config.js';
import { currentScore } from './rules.js';
import { roundRect, text } from './draw-utils.js';
import { iceTexture } from './ice.js';
import { drawBrushTrail, drawStone, drawSweeper } from './stone-art.js';
import { drawControlBar, drawPreview, drawScoreboard } from './hud.js';
import {
  drawCodex, drawEndSummary, drawMenu, drawSummary,
} from './screens.js';

export function drawScene(ctx, state, time) {
  state.hit = [];
  if (state.screen === 'menu') { drawMenu(ctx, state); return; }
  if (state.screen === 'codex') { drawCodex(ctx, state); return; }
  if (state.screen === 'summary') { drawSummary(ctx, state); return; }

  ctx.drawImage(iceTexture(), 0, 0);
  // The free guard zone only protects the first five stones; say so live
  // instead of leaving a static label up all end.
  const fgzX = (SHEET.hogX + SHEET.teeX) / 2;
  ctx.fillStyle = 'rgba(226,240,249,0.95)';
  ctx.fillRect(fgzX - 118, SHEET.top + 5, 236, 22);
  const fgzOpen = state.match.stonesThrown < MATCH.fgzStones;
  text(ctx, fgzOpen
    ? `FREE GUARD ZONE · ${state.match.stonesThrown}/${MATCH.fgzStones} STONES`
    : 'FGZ CLOSED · FIRST 5 STONES PLAYED',
    fgzX, SHEET.top + 17, 12,
    fgzOpen ? 'rgba(14,90,130,0.9)' : 'rgba(120,130,140,0.9)', 'center', 800);
  drawBrushTrail(ctx, state.brushTrail);
  if (state.phase === 'aim') drawPreview(ctx, state);

  const counting = currentScore(state.stones);
  const counterIds = new Map(counting.counters.map((s, i) => [s.id, i + 1]));
  for (const stone of state.stones) {
    if (stone.removed) continue;
    drawStone(ctx, stone, {
      counting: counterIds.has(stone.id),
      badge: counterIds.get(stone.id),
      live: stone.moving && stone.delivered,
      time,
    });
  }
  // Predicted vs actual markers for the last delivery.
  if (state.shotReport) {
    const r = state.shotReport;
    ctx.beginPath();
    ctx.arc(r.predicted.x, r.predicted.y, SHEET.stoneR + 3, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(14,77,115,0.85)';
    ctx.lineWidth = 2.5;
    ctx.setLineDash([6, 5]);
    ctx.stroke();
    ctx.setLineDash([]);
    text(ctx, 'PREDICTED', r.predicted.x, r.predicted.y - SHEET.stoneR - 14, 11,
      '#0e4d73', 'center', 900);
    ctx.beginPath();
    ctx.arc(r.actual.x, r.actual.y, SHEET.stoneR + 7, 0, Math.PI * 2);
    ctx.strokeStyle = '#2e9e6b';
    ctx.lineWidth = 3;
    ctx.stroke();
    text(ctx, 'ACTUAL', r.actual.x, r.actual.y + SHEET.stoneR + 18, 11,
      '#1d6b45', 'center', 900);
  }
  for (const sweeper of state.sweepers) {
    drawSweeper(ctx, sweeper, state.deliveredTeam, state.sweeping);
  }

  if (state.coverLine && state.coverFuture) {
    // Cover furniture: a title band on the quiet end of the sheet, sized
    // so the ice, the crest and the running stone stay the picture. The
    // dashed line is the replay's own unswept remainder, traced by the
    // simulation from the capture frame to rest — where this stone is
    // actually going with the brushes up.
    text(ctx, 'HAMMER & HOUSE', 84, 218, 34, '#0e4d73', 'left', 900);
    text(ctx, '6 ENDS · 8 STONES A SIDE · 4 RIVALS · 1 HAMMER',
      86, 246, 15, '#d7263d', 'left', 900);
    text(ctx, 'Last end, one point in it, hammer stone running —',
      86, 272, 16, '#33566b', 'left', 700);
    text(ctx, 'let it curl home for three.',
      86, 294, 16, '#33566b', 'left', 700);
    const future = state.coverFuture;
    ctx.strokeStyle = 'rgba(90,110,125,0.65)';
    ctx.lineWidth = 3;
    ctx.setLineDash([9, 8]);
    ctx.beginPath();
    future.points.forEach((p, i) => {
      if (i === 0) ctx.moveTo(p.x, p.y);
      else ctx.lineTo(p.x, p.y);
    });
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.beginPath();
    ctx.arc(future.rest.x, future.rest.y, SHEET.stoneR + 4, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(90,110,125,0.8)';
    ctx.lineWidth = 2.5;
    ctx.stroke();
    const mid = future.points[Math.floor(future.points.length / 2)];
    text(ctx, 'BRUSHES UP — CURLS IN', mid.x - 120, mid.y + 122, 12,
      'rgba(70,95,115,0.95)', 'center', 900);
    if (state.brushTrail.length > 0) {
      const trailMid = state.brushTrail[Math.floor(state.brushTrail.length / 2)];
      text(ctx, 'BRUSH TRAIL', trailMid.x, trailMid.y - 34, 12, '#2f7fc8', 'center', 900);
    }
  }
  drawScoreboard(ctx, state);
  drawControlBar(ctx, state);
  if (state.phase === 'endSummary') drawEndSummary(ctx, state);
  if (state.banner) {
    ctx.fillStyle = 'rgba(5,24,38,0.72)';
    roundRect(ctx, VIEW.width / 2 - 330, 118, 660, 44, 12);
    ctx.fill();
    text(ctx, state.banner, VIEW.width / 2, 141, 20, '#ffd94d', 'center', 900);
  }
}
