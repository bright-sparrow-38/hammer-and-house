// render.js — everything the player sees: a bright arena sheet from above,
// the scoreboard with end, hammer and score always on screen, granite
// stones with coloured handles, two sweepers and their brush trail, and the
// menu, codex and summary screens. Drawing only; input lives in main.js,
// which reads the hit regions registered here each frame.

import { MATCH, SHEET, VIEW, WEIGHT } from './config.js';
import { BOARDS, RIVALS, TEAMS } from './teams.js';
import { SHOT_TYPES } from './calls.js';
import { dailyStreak } from './save.js';
import { makeRng } from './rng.js';
import { currentScore, endLabel, teamToThrow } from './rules.js';

const INK = '#12303f';
const PAPER = '#f4fbff';
const ACCENT = '#0e7fb8';

function font(size, weight = 700) {
  return `${weight} ${size}px "Segoe UI", system-ui, -apple-system, sans-serif`;
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function text(ctx, str, x, y, size, color = INK, align = 'left', weight = 700) {
  ctx.font = font(size, weight);
  ctx.fillStyle = color;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.fillText(str, x, y);
}

// ---- the ice, pre-rendered once -------------------------------------------
// Pebbled texture, skate scratches and a diagonal sheen give the sheet its
// character; drawing it from an offscreen canvas keeps the frame cheap.
let iceCache = null;
function iceTexture() {
  if (iceCache) return iceCache;
  const c = document.createElement('canvas');
  c.width = VIEW.width; c.height = VIEW.height;
  const ctx = c.getContext('2d');
  const rng = makeRng(20261229);

  // Arena surround: deep blue stands fading to the boards.
  const arena = ctx.createLinearGradient(0, 0, 0, VIEW.height);
  arena.addColorStop(0, '#0a2a44');
  arena.addColorStop(0.5, '#0e3a5c');
  arena.addColorStop(1, '#082238');
  ctx.fillStyle = arena;
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);
  // Crowd speckle in the stands above and below the sheet.
  for (let i = 0; i < 2600; i++) {
    const top = rng() < 0.5;
    const x = rng() * VIEW.width;
    const y = top ? 96 + rng() * 46 : 690 + rng() * 96;
    ctx.fillStyle = `hsla(${Math.floor(rng() * 360)},45%,${58 + rng() * 30}%,0.5)`;
    ctx.fillRect(x, y, 3, 3);
  }

  // One row of advertising boards above the ice; below it the crowd and
  // the control bar carry the frame, no duplicated strip.
  drawBoards(ctx, SHEET.top - 34, true);

  // The ice itself: bright, faintly blue, lighter toward the house.
  const ice = ctx.createLinearGradient(SHEET.left, 0, SHEET.right, 0);
  ice.addColorStop(0, '#dceef7');
  ice.addColorStop(0.55, '#eef7fc');
  ice.addColorStop(1, '#e2f0f9');
  ctx.fillStyle = ice;
  ctx.fillRect(SHEET.left, SHEET.top, SHEET.right - SHEET.left, SHEET.bottom - SHEET.top);

  // Pebble: thousands of frozen droplets catching the light.
  for (let i = 0; i < 9000; i++) {
    const x = SHEET.left + rng() * (SHEET.right - SHEET.left);
    const y = SHEET.top + rng() * (SHEET.bottom - SHEET.top);
    ctx.fillStyle = rng() < 0.5 ? 'rgba(255,255,255,0.55)' : 'rgba(140,180,205,0.28)';
    ctx.fillRect(x, y, 1.6, 1.6);
  }
  // Skate scratches and old sweep polish, mostly along the playing lanes.
  ctx.lineWidth = 1;
  for (let i = 0; i < 130; i++) {
    const y = SHEET.centerY + (rng() - 0.5) * 330;
    const x = SHEET.left + rng() * 800;
    const len = 60 + rng() * 260;
    ctx.strokeStyle = `rgba(255,255,255,${0.10 + rng() * 0.16})`;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.quadraticCurveTo(x + len / 2, y + (rng() - 0.5) * 14, x + len, y + (rng() - 0.5) * 8);
    ctx.stroke();
  }
  // Arena-light sheen sweeping diagonally across the sheet.
  const sheen = ctx.createLinearGradient(200, SHEET.top, 900, SHEET.bottom);
  sheen.addColorStop(0, 'rgba(255,255,255,0)');
  sheen.addColorStop(0.45, 'rgba(255,255,255,0.16)');
  sheen.addColorStop(0.6, 'rgba(255,255,255,0.05)');
  sheen.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = sheen;
  ctx.fillRect(SHEET.left, SHEET.top, SHEET.right - SHEET.left, SHEET.bottom - SHEET.top);

  drawSheetMarkings(ctx);
  iceCache = c;
  return c;
}

function drawBoards(ctx, y, top) {
  const h = 28;
  const segW = (SHEET.right - SHEET.left + 24) / BOARDS.length;
  const palette = ['#0e7fb8', '#d7263d', '#12303f', '#f2b705', '#0e7fb8', '#7a1f3d'];
  BOARDS.forEach((label, i) => {
    const x = SHEET.left - 12 + i * segW;
    ctx.fillStyle = palette[i % palette.length];
    ctx.fillRect(x, y, segW - 3, h);
    text(ctx, label, x + segW / 2, y + h / 2 + 1, 15,
      palette[i % palette.length] === '#f2b705' ? '#3a2c00' : '#ffffff', 'center', 800);
  });
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.fillRect(SHEET.left - 12, top ? y + h : y - 3, SHEET.right - SHEET.left + 24, 3);
}

function drawSheetMarkings(ctx) {
  const { top, bottom, centerY } = SHEET;
  // Free guard zone tint, hog line to tee line outside the house.
  ctx.fillStyle = 'rgba(14,127,184,0.07)';
  ctx.fillRect(SHEET.hogX, top, SHEET.teeX - SHEET.hogX, bottom - top);
  text(ctx, 'FREE GUARD ZONE', (SHEET.hogX + SHEET.teeX) / 2, top + 16, 13,
    'rgba(14,90,130,0.75)', 'center', 800);

  // House rings: blue 12-foot, white, red 4-foot, white button.
  const rings = [
    [SHEET.houseR, '#1b6fc4'], [SHEET.ring8, '#ffffff'],
    [SHEET.ring4, '#d7263d'], [SHEET.buttonR, '#ffffff'],
  ];
  for (const [r, color] of rings) {
    ctx.beginPath();
    ctx.arc(SHEET.houseX, SHEET.houseY, r, 0, Math.PI * 2);
    ctx.fillStyle = color;
    ctx.fill();
    ctx.strokeStyle = 'rgba(18,48,63,0.25)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.arc(SHEET.houseX, SHEET.houseY, 4, 0, Math.PI * 2);
  ctx.fillStyle = INK;
  ctx.fill();

  // Lines: hog (red, thick), tee, back, centre (dashed), sidelines.
  ctx.fillStyle = '#d7263d';
  ctx.fillRect(SHEET.hogX - 3, top, 6, bottom - top);
  text(ctx, 'HOG LINE', SHEET.hogX, bottom - 14, 12, 'rgba(160,20,40,0.8)', 'center', 800);
  ctx.fillStyle = 'rgba(18,48,63,0.55)';
  ctx.fillRect(SHEET.teeX - 1, top, 2, bottom - top);
  ctx.fillRect(SHEET.backX - 1, top, 2, bottom - top);
  ctx.strokeStyle = 'rgba(18,48,63,0.4)';
  ctx.lineWidth = 2;
  ctx.setLineDash([14, 10]);
  ctx.beginPath();
  ctx.moveTo(SHEET.left, centerY);
  ctx.lineTo(SHEET.right, centerY);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.strokeStyle = 'rgba(18,48,63,0.65)';
  ctx.lineWidth = 3;
  ctx.strokeRect(SHEET.left, top, SHEET.right - SHEET.left, bottom - top);

  // The hack: two footholds the thrower pushes from.
  ctx.fillStyle = '#5a4632';
  roundRect(ctx, SHEET.hackX - 26, centerY - 34, 30, 12, 4); ctx.fill();
  roundRect(ctx, SHEET.hackX - 26, centerY + 22, 30, 12, 4); ctx.fill();
  text(ctx, 'HACK', SHEET.hackX - 11, centerY - 52, 11, 'rgba(18,48,63,0.6)', 'center', 800);
  // Painted rink crest at centre ice, under the frost.
  ctx.beginPath();
  ctx.arc(452, centerY, 96, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(14,127,184,0.20)';
  ctx.lineWidth = 5;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(452, centerY, 78, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(215,38,61,0.16)';
  ctx.lineWidth = 3;
  ctx.stroke();
  text(ctx, 'LANTERN', 452, centerY - 22, 30, 'rgba(14,77,115,0.28)', 'center', 900);
  text(ctx, 'ICE CLUB', 452, centerY + 12, 30, 'rgba(14,77,115,0.28)', 'center', 900);
  text(ctx, 'EST. 2026', 452, centerY + 42, 14, 'rgba(14,77,115,0.30)', 'center', 800);
}

// ---- stones, sweepers, trail ----------------------------------------------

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
function drawSweeper(ctx, sweeper, team, sweeping) {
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
function drawBrushTrail(ctx, trail) {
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

// ---- scoreboard -------------------------------------------------------------
// End, hammer and score stay on screen at all times: that trio is the match.

function drawScoreboard(ctx, state) {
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
    // Stones still to throw this end, as labelled pips. A stone in motion
    // still counts as this team's last stone until it stops.
    const thrownByTeam = countThrown(match, team);
    const inMotion = state.phase === 'sliding' && state.deliveredTeam === team ? 1 : 0;
    const leftCount = MATCH.stonesPerEnd - thrownByTeam + inMotion;
    for (let i = 0; i < MATCH.stonesPerEnd; i++) {
      const px = (left ? 36 : VIEW.width - 36 - 8 * 22) + i * 22;
      ctx.beginPath();
      ctx.arc(px + 8, 80, 7.5, 0, Math.PI * 2);
      ctx.fillStyle = i < leftCount
        ? TEAMS[team].stone : 'rgba(255,255,255,0.16)';
      ctx.fill();
    }
    text(ctx, match.over ? 'MATCH OVER' : `${leftCount} STONE${leftCount === 1 ? '' : 'S'} LEFT`,
      left ? 228 : VIEW.width - 228, 80, 11, '#9fc6dd', left ? 'left' : 'right', 800);
  });

  text(ctx, 'HAMMER & HOUSE', VIEW.width / 2, 26, 17, '#ffd94d', 'center', 900);
  text(ctx, match.over ? 'FINAL' : endLabel(match), VIEW.width / 2, 54, 30, '#ffffff', 'center', 900);
  const counting = currentScore(state.stones);
  const line = match.over
    ? `${TEAMS[match.winner].name} WIN ${match.score[0]}–${match.score[1]}`
    : counting.team === -1
      ? 'HOUSE EMPTY'
      : `${TEAMS[counting.team].short} COUNTING ${counting.points}`;
  text(ctx, line, VIEW.width / 2, 82, 14,
    match.over ? '#ffd94d'
      : counting.team === -1 ? '#9fc6dd' : TEAMS[counting.team].handle, 'center', 800);
  // Ice condition + whose throw: the two facts that frame every decision.
  const ice = state.iceFactor || 1;
  const iceLabel = ice < 0.99 ? 'FAST' : ice > 1.01 ? 'GRIPPY' : 'TRUE';
  ctx.fillStyle = 'rgba(255,255,255,0.14)';
  roundRect(ctx, VIEW.width / 2 - 330, 68, 150, 24, 12);
  ctx.fill();
  text(ctx, `ICE ${ice.toFixed(2)}× ${iceLabel}`, VIEW.width / 2 - 255, 81, 12,
    '#cfe8f5', 'center', 800);
  if (!match.over) {
    const yours = state.deliveredTeam === 0;
    ctx.fillStyle = yours ? '#2e9e6b' : '#7a1f3d';
    roundRect(ctx, VIEW.width / 2 + 180, 68, 150, 24, 12);
    ctx.fill();
    text(ctx, yours ? '● YOUR THROW' : '● THEIR THROW', VIEW.width / 2 + 255, 81, 12,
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

// ---- controls ---------------------------------------------------------------
// The bottom bar: shot call, turn, weight meter and the deliver button.
// Every clickable thing registers a hit region for main.js.

function button(ctx, state, id, x, y, w, h, label, opts = {}) {
  const active = opts.active;
  ctx.fillStyle = active ? '#ffd94d' : (opts.fill || 'rgba(255,255,255,0.12)');
  roundRect(ctx, x, y, w, h, 9);
  ctx.fill();
  if (active) {
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2;
    ctx.stroke();
  }
  text(ctx, label, x + w / 2, y + h / 2 + 1, opts.size || 16,
    active ? '#3a2c00' : (opts.color || '#ffffff'), 'center', 900);
  state.hit.push({ id, x, y, w, h });
}

function drawControlBar(ctx, state) {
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
      ? `SPEED ${t.speed} · CURL ${t.curl} px/s² · TRAVEL LEFT ~${t.travelLeft}px` +
        (t.sweeping ? ' · SWEEP: −58% CURL, +43% TRAVEL' : '')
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
  // Consequence line: what this call does to the score if it comes off,
  // read from the live house — tactics change the count, not just the dot.
  const countingNow = currentScore(state.stones);
  const consequence = {
    draw: countingNow.team === 0
      ? `Land inside theirs and you count ${countingNow.points + 1}.`
      : 'Stop closest and the count flips to you.',
    guard: 'Blocks their line — they must curl around or peel it.',
    takeout: countingNow.team === 1
      ? `Remove their counter and their ${countingNow.points} becomes 0.`
      : 'Clears their best stone out of the house.',
    freeze: 'Touching theirs: a hit now risks promoting your stone.',
    raise: 'Your front stone promotes into the house — count +1 if it sticks.',
  }[state.shotType] || '';
  text(ctx, call ? `${call.blurb} ${consequence}` : '', 28, y + 68, 14, '#cfe8f5', 'left', 600);
  if (state.shotReport && state.shotReport.team === 0) {
    const r = state.shotReport;
    text(ctx, `LAST: weight ${r.weight} · stopped ${r.offset}px from preview · ${r.reason}`,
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
  text(ctx, 'SWEEPING: −58% CURL · +43% TRAVEL', mx + mw / 2, y + 68, 11,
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
  if (!preview.contact && !preview.removed) {
    // Landing range: where ±3 weight would stop, so the promise has an
    // honest margin instead of a single magic point.
    ctx.beginPath();
    ctx.ellipse(end.x, end.y, 46, 20, 0, 0, Math.PI * 2);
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

function drawPreview(ctx, state) {
  if (!state.preview) return;
  drawPreviewPath(ctx, state.previewSwept, '#2f7fc8', 'SWEPT — FARTHER, STRAIGHTER', -40);
  drawPreviewPath(ctx, state.preview, '#0e4d73', 'NO SWEEP — CURLS IN', 42);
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

// ---- overlays and screens ---------------------------------------------------

function panel(ctx, x, y, w, h) {
  ctx.fillStyle = 'rgba(5,24,38,0.55)';
  ctx.fillRect(0, 96, VIEW.width, VIEW.height - 96);
  ctx.fillStyle = PAPER;
  roundRect(ctx, x, y, w, h, 18);
  ctx.fill();
  ctx.strokeStyle = ACCENT;
  ctx.lineWidth = 3;
  ctx.stroke();
}

function drawEndSummary(ctx, state) {
  const r = state.lastEnd;
  if (!r) return;
  panel(ctx, 340, 210, 600, 330);
  text(ctx, r.blank ? 'BLANK END' : (r.steal ? 'STEAL!' : 'END SCORED'),
    VIEW.width / 2, 262, 40, r.steal ? '#d7263d' : INK, 'center', 900);
  const line = r.blank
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

// The classic curling scoreboard grid: one column per end, hammer dot under
// the team that held last stone, totals at the right.
function drawMiniScoreGrid(ctx, state, cx, cy) {
  const ends = state.match.endScores;
  const cols = Math.max(MATCH.ends, ends.length);
  const cw = 44;
  const x0 = cx - ((cols + 1) * cw) / 2;
  [0, 1].forEach((team) => {
    const y = cy + team * 30;
    text(ctx, TEAMS[team].short, x0 - 8, y, 14, TEAMS[team].stoneDark, 'right', 900);
    for (let e = 0; e < cols; e++) {
      const x = x0 + e * cw;
      ctx.strokeStyle = 'rgba(18,48,63,0.3)';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(x, y - 13, cw - 4, 26);
      const rec = ends[e];
      if (rec) {
        text(ctx, String(rec.points[team]), x + (cw - 4) / 2, y, 16, INK, 'center', 800);
        if (rec.hammer === team) {
          ctx.beginPath();
          ctx.arc(x + cw - 12, y + 8, 3.5, 0, Math.PI * 2);
          ctx.fillStyle = '#ffb703';
          ctx.fill();
        }
      }
    }
    text(ctx, String(state.match.score[team]), x0 + cols * cw + 16, y, 20, INK, 'center', 900);
  });
}

function drawMenu(ctx, state) {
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

function wrapText(ctx, str, cx, y, maxWidth, size, color) {
  ctx.font = font(size, 600);
  const words = str.split(' ');
  let line = '';
  let ly = y;
  for (const word of words) {
    if (ctx.measureText(`${line} ${word}`).width > maxWidth && line) {
      text(ctx, line, cx, ly, size, color, 'center', 600);
      line = word; ly += size + 5;
    } else {
      line = line ? `${line} ${word}` : word;
    }
  }
  if (line) text(ctx, line, cx, ly, size, color, 'center', 600);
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

function drawCodex(ctx, state) {
  ctx.drawImage(iceTexture(), 0, 0);
  panel(ctx, 60, 118, 1160, 612);
  text(ctx, 'SHOT CODEX', 110, 162, 36, INK, 'left', 900);
  text(ctx, 'Five calls cover every end: draws score, takeouts erase, guards set the trap.',
    110, 196, 17, '#47657a', 'left', 600);
  SHOT_TYPES.forEach((shot, i) => {
    const x = 104 + (i % 3) * 372;
    const y = 220 + Math.floor(i / 3) * 158;
    drawShotDiagram(ctx, x, y, shot.id);
    text(ctx, shot.name, x + 152, y + 18, 20, INK, 'left', 900);
    wrapTextLeft(ctx, shot.blurb, x + 152, y + 46, 204, 14, '#33566b');
    wrapTextLeft(ctx, shot.detail, x + 152, y + 92, 204, 12.5, '#7b97a8');
  });
  // Bottom left: the rules. Bottom right: the ladder and your record.
  const ry = 552;
  text(ctx, 'THE RULES THAT MATTER', 104, ry, 19, INK, 'left', 900);
  const rules = [
    'Closest stone scores — one per stone nearer the button than their best.',
    'Hammer is last stone: with it take two or blank; without it force one or steal. Score and hand it over.',
    'Hog line: stop short of it untouched and the stone is removed.',
    'Free guard zone: for five stones, guards between hog and tee cannot be knocked out — replaced, and your stone goes.',
    'Sweeping melts the pebble: farther and straighter. That is the steering wheel.',
  ];
  let ruleY = ry + 28;
  for (const rule of rules) {
    ruleY = wrapTextLeft(ctx, `• ${rule}`, 104, ruleY, 600, 14, '#33566b') + 6;
  }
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

function wrapTextLeft(ctx, str, x, y, maxWidth, size, color) {
  ctx.font = font(size, 600);
  const words = str.split(' ');
  let line = '';
  let ly = y;
  for (const word of words) {
    if (ctx.measureText(`${line} ${word}`).width > maxWidth && line) {
      text(ctx, line, x, ly, size, color, 'left', 600);
      line = word; ly += size + 4;
    } else {
      line = line ? `${line} ${word}` : word;
    }
  }
  if (line) text(ctx, line, x, ly, size, color, 'left', 600);
  return ly + size + 4;
}

function drawSummary(ctx, state) {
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
  panel(ctx, 110, 150, 640, 540);
  if (won) drawLanternTrophy(ctx, cx - 238, 212);
  text(ctx, won ? 'LANTERNS WIN' : `${TEAMS[1].name} WIN`,
    cx + (won ? 24 : 0), 212, 46, won ? '#b8860b' : INK, 'center', 900);
  text(ctx, `${match.score[0]} — ${match.score[1]}` +
    (match.end > MATCH.ends ? '  ·  settled in an extra end' : ''),
    cx, 262, 34, INK, 'center', 900);
  text(ctx, match.daily
    ? `Daily challenge · ${state.dailyLabel} · same ice for everyone`
    : `vs ${RIVALS[match.rivalIndex].name} · ${RIVALS[match.rivalIndex].tier}`,
    cx, 300, 17, '#47657a', 'center', 700);
  drawMiniScoreGrid(ctx, state, cx, 356);
  const stealEnds = match.endScores
    .map((rec, i) => {
      const scorer = rec.points[0] > 0 ? 0 : rec.points[1] > 0 ? 1 : -1;
      return scorer >= 0 && scorer !== rec.hammer ? i + 1 : null;
    })
    .filter((n) => n !== null);
  text(ctx, '● = held the hammer that end' +
    (stealEnds.length ? ` · steals in end${stealEnds.length > 1 ? 's' : ''} ${stealEnds.join(' and ')}` : ''),
    cx, 428, 13, '#7b97a8', 'center', 600);

  const stats = [
    ['LAN STEALS', match.steals[0]], ['BEST END', match.bestEnd[0]],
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
  if (match.steals[0] > 0) {
    text(ctx, `Turning point: ${match.steals[0]} steal${match.steals[0] > 1 ? 's' : ''} ` +
      `without hammer, then ${match.bestEnd[0]} with it in the last end.`,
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

// ---- the frame ---------------------------------------------------------------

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

  if (state.coverLine) {
    // Cover furniture: a title band on the quiet end of the sheet, sized
    // so the ice, the crest and the running stone stay the picture.
    text(ctx, 'HAMMER & HOUSE', 84, 218, 34, '#0e4d73', 'left', 900);
    text(ctx, '6 ENDS · 8 STONES A SIDE · 4 RIVALS · 1 HAMMER',
      86, 246, 15, '#d7263d', 'left', 900);
    text(ctx, 'Last end, one point in it, hammer stone running —',
      86, 272, 16, '#33566b', 'left', 700);
    text(ctx, 'let it curl home for three.',
      86, 294, 16, '#33566b', 'left', 700);
    // The road not taken: left alone this stone curls down-screen into
    // the house; the brushes are holding it straighter and longer. The
    // dashed grey line is the no-sweep future, the polished lane behind
    // the stone is the swept one.
    ctx.strokeStyle = 'rgba(90,110,125,0.65)';
    ctx.lineWidth = 3;
    ctx.setLineDash([9, 8]);
    ctx.beginPath();
    ctx.moveTo(688, 368);
    ctx.quadraticCurveTo(850, 372, 976, 417);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.beginPath();
    ctx.arc(976, 417, SHEET.stoneR + 4, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(90,110,125,0.8)';
    ctx.lineWidth = 2.5;
    ctx.stroke();
    text(ctx, 'NO SWEEP — CURLS IN', 818, 514, 12, 'rgba(70,95,115,0.95)', 'center', 900);
    text(ctx, 'BRUSH TRAIL', 430, 338, 12, '#2f7fc8', 'center', 900);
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
