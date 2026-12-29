// render.js — everything the player sees: a bright arena sheet from above,
// the scoreboard with end, hammer and score always on screen, granite
// stones with coloured handles, two sweepers and their brush trail, and the
// menu, codex and summary screens. Drawing only; input lives in main.js,
// which reads the hit regions registered here each frame.

import { BOARDS, MATCH, RIVALS, SHEET, SHOT_TYPES, TEAMS, VIEW, WEIGHT } from './config.js';
import { makeRng } from './rng.js';
import { currentScore, endLabel } from './rules.js';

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

  // Advertising boards framing the ice.
  drawBoards(ctx, SHEET.top - 34, true);
  drawBoards(ctx, SHEET.bottom + 6, false);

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
  ctx.strokeStyle = 'rgba(10,25,35,0.45)';
  ctx.lineWidth = 1.5;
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
    ctx.beginPath();
    ctx.ellipse(mark.x, mark.y, 26, 9, mark.angle, 0, Math.PI * 2);
    ctx.fillStyle = `rgba(255,255,255,${0.55 * mark.life})`;
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(mark.x, mark.y, 16, 5, mark.angle, 0, Math.PI * 2);
    ctx.fillStyle = `rgba(150,205,240,${0.55 * mark.life})`;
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
    text(ctx, String(match.score[team]), left ? 330 : VIEW.width - 330, 48, 58,
      '#ffffff', 'center', 900);
    if (match.hammer === team) {
      const hx = left ? 392 : VIEW.width - 392;
      text(ctx, 'HAMMER', hx, 34, 15, '#ffd94d', 'center', 900);
      text(ctx, 'LAST STONE', hx, 56, 11, '#9fc6dd', 'center', 700);
    }
    // Stones still to throw this end, as pips.
    const thrownByTeam = countThrown(match, team);
    for (let i = 0; i < MATCH.stonesPerEnd; i++) {
      const px = (left ? 36 : VIEW.width - 36 - 8 * 22) + i * 22;
      ctx.beginPath();
      ctx.arc(px + 8, 80, 7.5, 0, Math.PI * 2);
      ctx.fillStyle = i < MATCH.stonesPerEnd - thrownByTeam
        ? TEAMS[team].stone : 'rgba(255,255,255,0.16)';
      ctx.fill();
    }
  });

  text(ctx, 'HAMMER & HOUSE', VIEW.width / 2, 26, 17, '#ffd94d', 'center', 900);
  text(ctx, endLabel(match), VIEW.width / 2, 54, 30, '#ffffff', 'center', 900);
  const counting = currentScore(state.stones);
  const line = counting.team === -1
    ? 'HOUSE EMPTY'
    : `${TEAMS[counting.team].short} COUNTING ${counting.points}`;
  text(ctx, line, VIEW.width / 2, 82, 14,
    counting.team === -1 ? '#9fc6dd' : TEAMS[counting.team].handle, 'center', 800);
}

function countThrown(match, team) {
  // Stones thrown alternate from the non-hammer team.
  const lead = 1 - match.hammer;
  let n = 0;
  for (let i = 0; i < match.stonesThrown; i++) {
    if ((i % 2 === 0 ? lead : match.hammer) === team) n++;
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
    text(ctx, state.sweeping ? 'SWEEPING — LINE STRAIGHTENING, STONE RUNNING LONG'
      : (yours ? 'HOLD SPACE OR MOUSE TO SWEEP' : 'THEIR STONE IS RUNNING…'),
      VIEW.width / 2, y + 30, 24, state.sweeping ? '#ffd94d' : '#ffffff', 'center', 900);
    text(ctx, state.message || '', VIEW.width / 2, y + 62, 16, '#9fc6dd', 'center', 700);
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
  text(ctx, call ? call.blurb : '', 28, y + 68, 15, '#cfe8f5', 'left', 600);

  // Turn selector: in-turn and out-turn, shown as curl arrows.
  text(ctx, 'TURN', 700, y + 16, 12, '#9fc6dd', 'center', 800);
  button(ctx, state, 'spin:-1', 652, y + 26, 92, 40, '↰ IN', { active: state.spin === -1 });
  button(ctx, state, 'spin:1', 752, y + 26, 92, 40, 'OUT ↱', { active: state.spin === 1 });

  // Weight meter with labelled bands; the marker is the promised weight.
  const mx = 872, mw = 252;
  text(ctx, `WEIGHT ${Math.round(state.weight)} · ${WEIGHT.labelFor(state.weight)}`,
    mx + mw / 2, y + 13, 14, '#ffffff', 'center', 900);
  const bands = [[0, 33, '#7fc8e8'], [33, 46, '#2e9e6b'], [46, 58, '#ffd94d'],
    [58, 76, '#f08c2e'], [76, 100, '#d7263d']];
  for (const [from, to, color] of bands) {
    ctx.fillStyle = color;
    ctx.fillRect(mx + (from / 100) * mw, y + 28, ((to - from) / 100) * mw - 2, 22);
  }
  const markerX = mx + (state.weight / 100) * mw;
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.moveTo(markerX, y + 24);
  ctx.lineTo(markerX - 8, y + 12);
  ctx.lineTo(markerX + 8, y + 12);
  ctx.closePath();
  ctx.fill();
  ctx.fillRect(markerX - 2, y + 24, 4, 32);
  state.hit.push({ id: 'weight', x: mx, y: y + 20, w: mw, h: 40 });
  text(ctx, 'WHEEL / DRAG', mx + mw / 2, y + 68, 11, '#9fc6dd', 'center', 700);

  button(ctx, state, 'deliver', 1148, y + 10, 112, 62, 'DELIVER', {
    fill: '#d7263d', size: 18,
  });
}

// Aim preview: dotted ghost path from the real physics, a ring where the
// stone promises to stop, and a cross where it first makes contact.
function drawPreview(ctx, state) {
  const preview = state.preview;
  if (!preview) return;
  preview.points.forEach((p, i) => {
    if (i % 2 === 1) return;
    ctx.beginPath();
    ctx.arc(p.x, p.y, 5, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255,255,255,0.95)';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(p.x, p.y, 3.2, 0, Math.PI * 2);
    ctx.fillStyle = '#0e4d73';
    ctx.fill();
  });
  if (preview.contact) {
    const { x, y } = preview.contact;
    ctx.strokeStyle = '#ffb703';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(x - 12, y - 12); ctx.lineTo(x + 12, y + 12);
    ctx.moveTo(x + 12, y - 12); ctx.lineTo(x - 12, y + 12);
    ctx.stroke();
    text(ctx, 'CONTACT', x - 4, y - 32, 13, '#8a5a00', 'center', 900);
  } else if (!preview.removed) {
    ctx.beginPath();
    ctx.arc(preview.rest.x, preview.rest.y, SHEET.stoneR + 4, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(18,48,63,0.75)';
    ctx.lineWidth = 2.5;
    ctx.setLineDash([6, 5]);
    ctx.stroke();
    ctx.setLineDash([]);
    text(ctx, 'STOPS HERE', preview.rest.x, preview.rest.y - 34, 12,
      'rgba(18,48,63,0.8)', 'center', 900);
  }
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
  ctx.fillStyle = 'rgba(5,24,38,0.88)';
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
  text(ctx, 'Five calls cover the whole game. The skip names one; the ice decides.',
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
    'Hammer is last stone: score and hand it over, blank and keep it. Scoring without it is a steal.',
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
  RIVALS.forEach((rival, i) => {
    const y = ry + 30 + i * 27;
    const unlocked = i <= state.career.ladder;
    text(ctx, `${i + 1}. ${rival.name}`, lx, y, 15,
      unlocked ? INK : '#9db4c2', 'left', 800);
    text(ctx, unlocked ? `${rival.tier} · ${rival.record}` : 'LOCKED',
      lx + 408, y, 13, unlocked ? '#47657a' : '#9db4c2', 'right', 700);
  });
  const c = state.career;
  text(ctx, `CAREER ${c.wins}W/${c.matches - c.wins}L · STEALS ${c.steals} · ` +
    `BEST END ${c.bestEnd} · TAKEOUTS ${c.takeouts}`,
    lx, ry + 148, 14, '#0e7fb8', 'left', 800);
  button(ctx, state, 'back', VIEW.width - 250, 142, 150, 44, '← BACK',
    { fill: '#0e7fb8', size: 17 });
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
  drawScoreboard(ctx, state);
  const { match } = state;
  const won = match.winner === 0;
  panel(ctx, 290, 150, 700, 540);
  text(ctx, won ? '🏆 LANTERNS WIN' : `${TEAMS[1].name} WIN`,
    VIEW.width / 2, 212, 46, won ? '#b8860b' : INK, 'center', 900);
  text(ctx, `${match.score[0]} — ${match.score[1]}` +
    (match.end > MATCH.ends ? '  ·  settled in an extra end' : ''),
    VIEW.width / 2, 262, 34, INK, 'center', 900);
  text(ctx, match.daily
    ? `Daily challenge · ${state.dailyLabel} · same ice for everyone`
    : `vs ${RIVALS[match.rivalIndex].name} · ${RIVALS[match.rivalIndex].tier}`,
    VIEW.width / 2, 300, 17, '#47657a', 'center', 700);
  drawMiniScoreGrid(ctx, state, VIEW.width / 2, 356);
  text(ctx, '● = held the hammer that end', VIEW.width / 2, 428, 13, '#7b97a8', 'center', 600);

  const stats = [
    ['STEALS', match.steals[0]], ['BEST END', match.bestEnd[0]],
    ['CAREER WINS', state.career.wins], ['MATCHES', state.career.matches],
  ];
  stats.forEach(([label, value], i) => {
    const x = 390 + i * 150;
    ctx.fillStyle = '#e8f4fa';
    roundRect(ctx, x - 64, 458, 128, 84, 12);
    ctx.fill();
    text(ctx, String(value), x, 490, 36, INK, 'center', 900);
    text(ctx, label, x, 524, 12, '#47657a', 'center', 800);
  });
  if (won && !match.daily && match.rivalIndex < 3) {
    text(ctx, `Next on the ladder: ${RIVALS[match.rivalIndex + 1].name}`,
      VIEW.width / 2, 572, 17, '#2e9e6b', 'center', 800);
  } else if (won && match.rivalIndex === 3 && !match.daily) {
    text(ctx, '★ You beat the Hammer of Åre. The rink is yours. ★',
      VIEW.width / 2, 572, 17, '#b8860b', 'center', 800);
  }
  button(ctx, state, 'rematch', VIEW.width / 2 - 320, 606, 300, 56, 'REMATCH',
    { fill: '#d7263d', size: 20 });
  button(ctx, state, 'menu', VIEW.width / 2 + 20, 606, 300, 56, 'TOURNAMENT',
    { fill: '#0e7fb8', size: 20 });
}

// ---- the frame ---------------------------------------------------------------

export function drawScene(ctx, state, time) {
  state.hit = [];
  if (state.screen === 'menu') { drawMenu(ctx, state); return; }
  if (state.screen === 'codex') { drawCodex(ctx, state); return; }
  if (state.screen === 'summary') { drawSummary(ctx, state); return; }

  ctx.drawImage(iceTexture(), 0, 0);
  drawBrushTrail(ctx, state.brushTrail);
  if (state.phase === 'aim') drawPreview(ctx, state);

  const counting = currentScore(state.stones);
  const counterIds = new Map(counting.counters.map((s, i) => [s.id, i + 1]));
  for (const stone of state.stones) {
    if (stone.removed) continue;
    drawStone(ctx, stone, {
      counting: counterIds.has(stone.id),
      badge: counterIds.get(stone.id),
      time,
    });
  }
  for (const sweeper of state.sweepers) {
    drawSweeper(ctx, sweeper, state.deliveredTeam, state.sweeping);
  }

  if (state.coverLine) {
    // Cover furniture: the title and the content band, painted on the
    // quiet end of the sheet where the delivery begins.
    text(ctx, 'HAMMER & HOUSE', 84, 238, 54, '#0e4d73', 'left', 900);
    text(ctx, '6 ENDS · 8 STONES A SIDE · 4 RIVALS · 1 HAMMER',
      86, 282, 19, '#d7263d', 'left', 900);
    text(ctx, 'Last end, one point in it, hammer in hand —',
      86, 316, 19, '#33566b', 'left', 700);
    text(ctx, 'sweep it home or watch the steal happen.',
      86, 342, 19, '#33566b', 'left', 700);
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
