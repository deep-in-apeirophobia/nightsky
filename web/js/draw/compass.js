// The compass along the foot of the live sky, and the bearing under the clock.

import { directionName } from '../astronomy/coordinates.js';
import { ctx, label, line } from './canvas.js';
import { colors, faded } from './colors.js';
import { $ } from '../lib/dom.js';
import { DEG, abs, max, signedAngle } from '../lib/math.js';
import { motion, view } from '../state.js';

export function drawCompassStrip() {
  const foot = view.deckY + 26,
    middle = view.w / 2,
    close = view.zoom >= 1.6,
    perDegree = max(1, view.focal * DEG);
  const fade = ctx.createLinearGradient(0, foot - 52, 0, foot);
  fade.addColorStop(0, faded(colors.black));
  fade.addColorStop(1, colors.black);
  ctx.fillStyle = fade;
  ctx.fillRect(0, foot - 52, view.w, 52);
  ctx.fillStyle = colors.black;
  ctx.fillRect(0, foot - 0.5, view.w, view.h - foot + 1);
  const upright = (x, length) =>
    line(
      ctx,
      [
        [x, foot - 32],
        [x, foot - 32 + length],
      ],
      colors.white,
    );
  for (let azimuth = 0; azimuth < 360; azimuth += 5) {
    const x = middle + signedAngle(azimuth - view.az) * perDegree,
      named = azimuth % 45 === 0;
    if (x < 6 || x > view.w - 6) continue;
    ctx.globalAlpha = named ? 1 : 0.52;
    upright(x, named ? 7 : 3);
    // Zoomed in, the bearing takes the middle.
    if (named && (abs(x - middle) > 24 || !close))
      label(x, foot - 13, directionName(azimuth), azimuth % 180 ? colors.white : colors.amber, 'bold 12px');
  }
  ctx.globalAlpha = 1;
  if (close) {
    ctx.fillStyle = colors.black;
    ctx.fillRect(middle - 23, foot - 24, 46, 24);
    label(middle, foot - 13, `${Math.round(view.az) % 360}°`, colors.amber, 'bold 12px');
  }
  const pointer = [
    [middle - 4, foot - 39],
    [middle, foot - 35],
    [middle + 4, foot - 39],
  ];
  line(ctx, pointer, colors.amber, 1.5);
}

const shown = { az: 0, pitch: 0, text: '', top: '' };

export function updateBearing() {
  // A small dead zone stops the numbers flickering between two values.
  if (abs(signedAngle(view.az - shown.az)) > 0.7) shown.az = view.az;
  if (abs(view.pitch - shown.pitch) > 0.7) shown.pitch = view.pitch;
  const tooLow = motion.tracking && view.pitch < -5,
    text = tooLow
      ? 'Lift your phone toward the sky'
      : `${Math.round(shown.az) % 360}° ${directionName(shown.az)} · ${Math.round(shown.pitch)}° up`,
    top = `${Math.round(view.cy)}px`;
  if (shown.text !== text) $('bearing').textContent = shown.text = text;
  if (shown.top !== top) $('reticle').style.top = shown.top = top;
}
