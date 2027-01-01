// The mark's flight between its corner and the menu button, with a tail and sparks behind it.

import { clearOverlay, glow } from '../draw/canvas.js';
import { colors } from '../draw/colors.js';
import { $, main, reducedMotion } from '../lib/dom.js';
import { clamp, sin } from '../lib/math.js';
import { app } from '../state.js';

const SECONDS = 0.62;
let progress = 0, // 0 at home, 1 at the menu button
  from = [0, 0],
  to = [0, 0],
  tail = [], // { x, y, life }
  sparks = []; // { x, y, vx, vy, life }

export function aimComet() {
  const middle = (el) => {
    const box = el.getBoundingClientRect();
    return [box.left + box.width / 2, box.top + box.height / 2];
  };
  if (!progress) from = middle($('mark'));
  to = middle($('menu'));
}

// Slow away, quick across, and round a low arc.
function headNow() {
  const t = progress * progress * (3 - 2 * progress);
  return [from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t + 30 * sin(Math.PI * t)];
}

export function stepComet(dt) {
  const goal = app.menuOpen ? 1 : 0,
    flying = progress !== goal;
  if (!flying && !tail.length && !sparks.length) return;
  if (flying) progress = reducedMotion ? goal : clamp(progress + ((goal || -1) * dt) / SECONDS, 0, 1);
  const head = headNow();
  if (flying) moveMark(head);
  if (reducedMotion) return;
  if (flying) shed(head);
  for (const p of tail) p.life -= dt / 0.38;
  for (const p of sparks) {
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.life -= dt / 0.6;
  }
  tail = tail.filter((p) => p.life > 0);
  sparks = sparks.filter((p) => p.life > 0);
  drawComet(flying && head);
}

function moveMark([x, y]) {
  $('mark').style.transform = progress
    ? `translate(${x - from[0]}px,${y - from[1]}px) rotate(${progress * 540}deg) scale(${1 - 0.12 * progress})`
    : '';
  main.classList.toggle('docked', app.menuOpen && progress === 1);
}

function shed([x, y]) {
  const last = tail.at(-1);
  if (!last) tail.push({ x, y, life: 1 });
  // Points between frames keep the tail smooth when it's quick.
  else
    for (const f of [0.25, 0.5, 0.75, 1])
      tail.push({ x: last.x + (x - last.x) * f, y: last.y + (y - last.y) * f, life: 1 });
  const drift = () => (Math.random() - 0.5) * 46;
  sparks.push({ x, y, vx: drift(), vy: drift() + 14, life: 1 });
}

function drawComet(head) {
  const g = clearOverlay($('tail'));
  g.lineCap = 'round';
  g.globalCompositeOperation = 'lighter';
  for (let i = 1; i < tail.length; i++) {
    const { x, y, life } = tail[i],
      size = life * life;
    // A faint wide stroke, a brighter one in it and a white core.
    for (const [width, light, color] of [
      [15 * size, 0.1, colors.amber],
      [6 * size, 0.35, colors.amber],
      [1.8 * size, 0.9, colors.white],
    ]) {
      g.globalAlpha = light * size;
      g.strokeStyle = color;
      g.lineWidth = width;
      g.beginPath();
      g.moveTo(tail[i - 1].x, tail[i - 1].y);
      g.lineTo(x, y);
      g.stroke();
    }
  }
  g.globalAlpha = 1;
  for (const { x, y, life } of sparks) glow(g, x, y, 5 * life, colors.amber, 0.8 * life);
  if (head) glow(g, ...head, 30, colors.amber, 0.55);
  g.globalCompositeOperation = 'source-over';
}
