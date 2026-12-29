// draw-utils.js — the shared drawing vocabulary: palette, type, panels,
// buttons and wrapped text. Every screen module draws with these and
// nothing else, so the HUD, codex and summary cannot drift apart in
// style. Buttons register their hit region on state for main.js.

import { VIEW } from './config.js';

export const INK = '#12303f';
export const PAPER = '#f4fbff';
export const ACCENT = '#0e7fb8';

export function font(size, weight = 700) {
  return `${weight} ${size}px "Segoe UI", system-ui, -apple-system, sans-serif`;
}

export function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

export function text(ctx, str, x, y, size, color = INK, align = 'left', weight = 700) {
  ctx.font = font(size, weight);
  ctx.fillStyle = color;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.fillText(str, x, y);
}

export function button(ctx, state, id, x, y, w, h, label, opts = {}) {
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

export function panel(ctx, x, y, w, h) {
  ctx.fillStyle = 'rgba(5,24,38,0.55)';
  ctx.fillRect(0, 96, VIEW.width, VIEW.height - 96);
  ctx.fillStyle = PAPER;
  roundRect(ctx, x, y, w, h, 18);
  ctx.fill();
  ctx.strokeStyle = ACCENT;
  ctx.lineWidth = 3;
  ctx.stroke();
}

export function wrapText(ctx, str, cx, y, maxWidth, size, color) {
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

export function wrapTextLeft(ctx, str, x, y, maxWidth, size, color) {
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
