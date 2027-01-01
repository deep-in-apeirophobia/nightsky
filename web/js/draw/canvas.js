// The sky's canvas, and the strokes everything on it is made of.

import { colors, faded, onRepaint } from './colors.js';
import { $, reducedMotion } from '../lib/dom.js';
import { min } from '../lib/math.js';
import { frame, view } from '../state.js';

export const canvas = $('sky');
export const ctx = canvas.getContext('2d');

export function line(g, points, color, width = 1, dash = []) {
  g.strokeStyle = color;
  g.lineWidth = width;
  g.setLineDash(dash);
  g.beginPath();
  for (const [x, y] of points) g.lineTo(x, y);
  g.stroke();
  g.setLineDash([]);
}

export function disc(g, x, y, r, color) {
  g.fillStyle = color;
  g.beginPath();
  g.arc(x, y, r, 0, Math.PI * 2);
  g.fill();
}

export function glow(g, x, y, r, color, strength) {
  const gradient = g.createRadialGradient(x, y, 0, x, y, r);
  gradient.addColorStop(0, color);
  gradient.addColorStop(1, faded(color));
  g.save();
  g.globalAlpha *= strength;
  disc(g, x, y, r, gradient);
  g.restore();
}

export function ring(x, y, r = 12, color = colors.amber) {
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.stroke();
}

export function label(x, y, text, color = colors.white, font = '500 12px') {
  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `${font} ${colors.font}`;
  ctx.shadowColor = colors.black;
  ctx.shadowBlur = 5;
  ctx.fillStyle = color;
  ctx.fillText(text, x, y);
  ctx.restore();
}

// Glowing stars and names are drawn once per look, then copied.
const starSprites = new Map(),
  textSprites = new Map();
onRepaint(() => {
  starSprites.clear();
  textSprites.clear();
});

function starSprite(tint, strong, small) {
  const key = tint + strong + small;
  if (starSprites.has(key)) return starSprites.get(key);
  const r = small ? 4 : 11,
    half = r * 5,
    sprite = document.createElement('canvas'),
    g = sprite.getContext('2d');
  sprite.width = sprite.height = half * 2;
  glow(g, half, half, half, tint, 0.27);
  glow(g, half, half, r * 2.6, tint, 0.48);
  if (strong) {
    // Two thin diamonds make the cross of light around a bright star.
    g.globalAlpha = 0.64;
    g.fillStyle = tint;
    for (const [wide, high] of [
      [4.4 * r, 0.22 * r],
      [0.22 * r, 4.4 * r],
    ]) {
      g.beginPath();
      g.moveTo(half - wide, half);
      g.lineTo(half, half - high);
      g.lineTo(half + wide, half);
      g.lineTo(half, half + high);
      g.fill();
    }
    g.globalAlpha = 1;
  }
  disc(g, half, half, r, tint);
  disc(g, half, half, r * 0.65, colors.white);
  starSprites.set(key, sprite);
  return sprite;
}

export function sparkle(g, x, y, r, tint, strong = false) {
  if (r <= 1.3) return disc(g, x, y, r, tint);
  g.drawImage(starSprite(tint, strong, r * view.scale < 5.5), x - r * 5, y - r * 5, r * 10, r * 10);
}

// `half` on the result is half the width of the text itself.
export function textSprite(text, color, bold) {
  const key = text + color + bold;
  if (textSprites.has(key)) return textSprites.get(key);
  const sprite = document.createElement('canvas'),
    g = sprite.getContext('2d'),
    font = `${bold ? '600 13px' : '500 12px'} ${colors.font}`;
  g.font = font;
  const width = g.measureText(text).width;
  sprite.width = Math.ceil((width + 16) * view.scale);
  sprite.height = 28 * view.scale;
  g.scale(view.scale, view.scale);
  g.font = font;
  g.textBaseline = 'middle';
  g.shadowColor = colors.black;
  g.shadowBlur = 5 * view.scale;
  g.fillStyle = color;
  // Twice, for a firmer shadow.
  g.fillText(text, 8, 14);
  g.fillText(text, 8, 14);
  sprite.half = width / 2;
  if (textSprites.size > 300) textSprites.clear();
  textSprites.set(key, sprite);
  return sprite;
}

// Cross-fade from the frame on screen to whatever is drawn next.
export function dissolve() {
  if (reducedMotion || !view.w || !frame.lastPaint) return;
  const duration = 1100;
  $('ghost')?.remove();
  const ghost = document.createElement('canvas');
  ghost.id = 'ghost';
  ghost.width = canvas.width;
  ghost.height = canvas.height;
  ghost.getContext('2d').drawImage(canvas, 0, 0);
  canvas.after(ghost);
  const fade = ghost.animate([{ opacity: 1 }, { opacity: 0 }], { duration, easing: 'ease-in-out' });
  fade.onfinish = () => ghost.remove();
  // An animation in a hidden tab may never finish.
  setTimeout(() => ghost.remove(), duration + 400);
}

// Clears a small canvas over the page, sized to its box, and returns what to draw on it with.
export function clearOverlay(el) {
  const { clientWidth: w, clientHeight: h } = el,
    scale = min(2, devicePixelRatio || 1),
    g = el.getContext('2d');
  if (el.width !== Math.round(w * scale)) {
    el.width = Math.round(w * scale);
    el.height = Math.round(h * scale);
  }
  g.setTransform(scale, 0, 0, scale, 0, 0);
  g.clearRect(0, 0, w, h);
  return g;
}
