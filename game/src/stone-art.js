// stone-art.js — the things on the ice: granite stones with coloured
// handles and turn arrows, the two sweepers, and the polished brush
// trail their brushes leave. Pure drawing of state the physics owns.

import { SHEET } from './config.js';
import { TEAMS } from './teams.js';
import { roundRect, text } from './draw-utils.js';

export function drawStone(ctx, stone, opts = {}) {
  const team = TEAMS[stone.team];
  const r = SHEET.stoneR;
  // Contact shadow, offset like arena light from the upper left.
  ctx.beginPath();
  ctx.ellipse(stone.x + 4, stone.y + 6, r, r * 0.92, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(10,40,60,0.28)';
  ctx.fill();
  // Granite body.
  const body = ctx.createRadialGradient(
    stone.x - r * 0.4, stone.y - r * 0.4, r * 0.2, stone.x, stone.y, r);
  body.addColorStop(0, '#8d99a4');
  body.addColorStop(0.7, '#5d6a74');
  body.addColorStop(1, '#39434b');
  ctx.beginPath();
  ctx.arc(stone.x, stone.y, r, 0, Math.PI * 2);
  ctx.fillStyle = body;
  ctx.fill();
  ctx.strokeStyle = 'rgba(10,25,35,0.6)';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  // Coloured top plate and the handle, rotating with the stone's turn.
  ctx.beginPath();
  ctx.arc(stone.x, stone.y, r * 0.72, 0, Math.PI * 2);
  ctx.fillStyle = team.stone;
  ctx.fill();
  ctx.strokeStyle = team.stoneDark;
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.save();
  ctx.translate(stone.x, stone.y);
  ctx.rotate(stone.angle);
  ctx.fillStyle = team.handle;
  roundRect(ctx, -r * 0.62, -3.5, r * 1.24, 7, 3.5);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(0, 0, 4.5, 0, Math.PI * 2);
  ctx.fillStyle = '#e8edf0';
  ctx.fill();
  ctx.restore();
  // Turn indicator: a curved arrow on the plate showing which way the
  // stone is bending, so spin is readable on the rock itself.
  if (stone.spin) {
    ctx.save();
    ctx.translate(stone.x, stone.y);
    ctx.strokeStyle = 'rgba(255,255,255,0.95)';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    const dir = stone.spin > 0 ? 1 : -1;
    ctx.arc(0, 0, r * 0.52, dir > 0 ? -2.4 : 0.7, dir > 0 ? -0.7 : 2.4, dir < 0);
    ctx.stroke();
    const tipA = dir > 0 ? -0.7 : 2.4;
    const tipX = Math.cos(tipA) * r * 0.52;
    const tipY = Math.sin(tipA) * r * 0.52;
    ctx.beginPath();
    ctx.moveTo(tipX, tipY);
    ctx.lineTo(tipX - 6 * Math.cos(tipA - dir * 0.6), tipY - 6 * Math.sin(tipA - dir * 0.6));
    ctx.lineTo(tipX - 6 * Math.cos(tipA + dir * 0.6), tipY - 6 * Math.sin(tipA + dir * 0.6));
    ctx.closePath();
    ctx.fillStyle = 'rgba(255,255,255,0.95)';
    ctx.fill();
    ctx.restore();
  }
  if (opts.live) {
    // The stone in motion wears a white ring; settled stones do not.
    ctx.beginPath();
    ctx.arc(stone.x, stone.y, r + 5, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(255,255,255,0.95)';
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(stone.x, stone.y, r + 8, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(14,127,184,0.8)';
    ctx.lineWidth = 2;
    ctx.stroke();
  }
  if (opts.counting) {
    ctx.beginPath();
    ctx.arc(stone.x, stone.y, r + 6 + Math.sin(opts.time * 4) * 2, 0, Math.PI * 2);
    ctx.strokeStyle = '#ffb703';
    ctx.lineWidth = 3.5;
    ctx.stroke();
  }
  if (opts.badge) {
    ctx.beginPath();
    ctx.arc(stone.x + r - 2, stone.y - r + 2, 10, 0, Math.PI * 2);
    ctx.fillStyle = '#ffb703';
    ctx.fill();
    text(ctx, opts.badge, stone.x + r - 2, stone.y - r + 3, 13, '#3a2c00', 'center', 900);
  }
}

// A sweeper from above: kit-coloured body, head, and a brush scrubbing the
// ice ahead of the stone. `phase` animates the scrub strokes.
export function drawSweeper(ctx, sweeper, team, sweeping) {
  const kit = TEAMS[team];
  const { x, y } = sweeper;
  const scrub = sweeping ? Math.sin(sweeper.phase * 22) * 9 : 0;
  ctx.beginPath();
  ctx.ellipse(x + 3, y + 5, 15, 12, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(10,40,60,0.25)';
  ctx.fill();
  // Legs trailing behind, body leaning into the sweep.
  ctx.strokeStyle = '#22303a';
  ctx.lineWidth = 6;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(x - 4, y - 4); ctx.lineTo(x - 17, y - 11);
  ctx.moveTo(x - 4, y + 4); ctx.lineTo(x - 16, y + 13);
  ctx.stroke();
  ctx.beginPath();
  ctx.ellipse(x, y, 15, 11, 0.25, 0, Math.PI * 2);
  ctx.fillStyle = kit.kit;
  ctx.fill();
  // Pale outline so a sweeper never reads as another stone.
  ctx.strokeStyle = 'rgba(255,255,255,0.9)';
  ctx.lineWidth = 2.5;
  ctx.stroke();
  ctx.strokeStyle = 'rgba(10,25,35,0.45)';
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(x + 9, y - 2, 7, 0, Math.PI * 2);
  ctx.fillStyle = '#f0c8a0';
  ctx.fill();
  ctx.beginPath();
  ctx.arc(x + 9, y - 2, 7, Math.PI * 0.9, Math.PI * 1.9);
  ctx.fillStyle = kit.stoneDark;
  ctx.fill();
  // Arms and brush, angled toward the stone's path.
  const brushX = x + 30;
  const brushY = y + sweeper.side * -16 + scrub;
  ctx.strokeStyle = kit.kit;
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(x + 8, y); ctx.lineTo(brushX - 6, brushY);
  ctx.stroke();
  ctx.strokeStyle = '#8a6b42';
  ctx.lineWidth = 3.5;
  ctx.beginPath();
  ctx.moveTo(brushX - 12, brushY - 8); ctx.lineTo(brushX + 4, brushY + 6);
  ctx.stroke();
  ctx.fillStyle = sweeping ? '#ffd94d' : '#c8b28a';
  roundRect(ctx, brushX - 4, brushY - 11, 20, 9, 3);
  ctx.fill();
}

// Polished streaks the brushes leave behind, fading as the ice refreezes.
export function drawBrushTrail(ctx, trail) {
  for (const mark of trail) {
    // A polished lane with a blue edge, so the swept path reads at a glance
    // against the pebbled ice around it.
    ctx.beginPath();
    ctx.ellipse(mark.x, mark.y, 30, 11, mark.angle, 0, Math.PI * 2);
    ctx.fillStyle = `rgba(20,90,160,${0.55 * mark.life})`;
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(mark.x, mark.y, 24, 8, mark.angle, 0, Math.PI * 2);
    ctx.fillStyle = `rgba(255,255,255,${0.75 * mark.life})`;
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(mark.x, mark.y, 14, 4, mark.angle, 0, Math.PI * 2);
    ctx.fillStyle = `rgba(150,205,240,${0.65 * mark.life})`;
    ctx.fill();
  }
}
