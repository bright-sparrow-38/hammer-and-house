// ice.js — the sheet itself, pre-rendered once: arena surround, boards,
// pebbled ice, house rings, lines, hack and the painted club crest.
// Drawing it from an offscreen canvas keeps the frame cheap; nothing
// here reads match state.

import { SHEET, VIEW } from './config.js';
import { BOARDS } from './teams.js';
import { makeRng } from './rng.js';
import { INK, roundRect, text } from './draw-utils.js';

let iceCache = null;
export function iceTexture() {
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
  // Tiered stands above and below the sheet: three seat rows a side,
  // seeded occupants in muted club colours, aisles left dark. Rows,
  // not speckle — at contact-sheet size it reads as an arena bowl.
  drawStands(ctx, rng, 100, 3);
  drawStands(ctx, rng, 692, 8);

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

function drawStands(ctx, rng, y0, rows) {
  const palette = ['#31597a', '#7a4a52', '#8a7a4a', '#4a6a72', '#5a5a7a',
    '#6a4a3a', '#3a6a5a'];
  for (let row = 0; row < rows; row++) {
    const y = y0 + row * 12;
    // Row tread, a shade lighter toward the ice.
    ctx.fillStyle = row % 2 ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.14)';
    ctx.fillRect(0, y, VIEW.width, 12);
    const offset = row % 2 ? 8 : 0;
    for (let x = 6 + offset; x < VIEW.width - 12; x += 17) {
      if (x % 204 < 17) continue; // aisle
      if (rng() < 0.22) continue; // empty seat
      ctx.fillStyle = palette[Math.floor(rng() * palette.length)];
      ctx.globalAlpha = 0.55 + rng() * 0.4;
      roundRect(ctx, x, y + 2, 12, 8, 3);
      ctx.fill();
      ctx.globalAlpha = 1;
    }
  }
  // Rail between stands and boards.
  ctx.fillStyle = 'rgba(190,220,240,0.35)';
  ctx.fillRect(0, y0 + rows * 12, VIEW.width, 2);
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
  // (The zone's status label is live HUD furniture — drawFgzChip.)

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
  // Painted rink crest at centre ice, deep under the frost: a whisper
  // of club identity that never competes with a running stone, a
  // brush trail or a preview line crossing it.
  ctx.beginPath();
  ctx.arc(452, centerY, 84, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(14,127,184,0.10)';
  ctx.lineWidth = 4;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(452, centerY, 68, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(215,38,61,0.08)';
  ctx.lineWidth = 3;
  ctx.stroke();
  text(ctx, 'LANTERN', 452, centerY - 18, 24, 'rgba(14,77,115,0.14)', 'center', 900);
  text(ctx, 'ICE CLUB', 452, centerY + 10, 24, 'rgba(14,77,115,0.14)', 'center', 900);
  text(ctx, 'EST. 2026', 452, centerY + 34, 12, 'rgba(14,77,115,0.16)', 'center', 800);
}
