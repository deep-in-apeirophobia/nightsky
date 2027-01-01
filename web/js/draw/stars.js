// The stars of the catalog, in both the live sky and the challenges.

import { stars } from '../astronomy/stars.js';
import { POLARIS } from '../data/star-ids.js';
import { ctx, sparkle } from './canvas.js';
import { colors } from './colors.js';
import { skyline } from './hills.js';
import { reducedMotion } from '../lib/dom.js';
import { abs, clamp, max, min, sin } from '../lib/math.js';
import { projectStar } from '../sky/projection.js';
import { SKY, app, frame, options, view } from '../state.js';

// On screen, and clear of the land.
export function isVisible(s, [x, y]) {
  const onScreen = x >= 0 && x < view.w && y >= 0 && y < view.h;
  return onScreen && s.alt > 0 && s.alt > skyline(s.az);
}

const tintOf = ({ colorIndex }) =>
  colorIndex > 1 ? colors.stars.warm : colorIndex < 0.25 ? colors.stars.cool : colors.stars.plain;

// Air bends starlight. The effect is strongest low in the sky.
function twinkle(s) {
  if (reducedMotion || s.magnitude >= 4) return 0;
  const time = frame.time / 1000;
  return (
    (0.05 + 0.16 * Math.exp(-s.alt / 18)) *
    (sin(time * 3.1 + s.ra * 9) * 0.6 + sin(time * 7.3 + s.dec * 7) * 0.4)
  );
}

export function drawStars() {
  const live = app.mode === SKY,
    margin = 12;
  app.inView = [];
  // The brightest come first in the catalog, and go on top.
  for (let i = stars.length - 1; i >= 0; i--) {
    const s = stars[i];
    if (s.alt < 0 || s.magnitude > options.faintest) continue;
    const at = projectStar(s),
      [x, y] = at;
    if (x < -margin || x > view.w + margin || y < -margin || y > view.h + margin) continue;
    const inPattern = live && s.pattern && options.lines,
      r = max(0.52, 2.38 - 0.326 * s.magnitude) + (inPattern ? 0.55 : 0) + (s.id === POLARIS ? 0.6 : 0),
      light = min(1, 0.43 + (6.2 - s.magnitude) * 0.29) * (live ? clamp(s.alt / 5, 0, 1) : 1),
      flicker = twinkle(s);
    ctx.globalAlpha = light * (1 - abs(flicker));
    sparkle(ctx, x, y, r * (1 + flicker * 0.6), tintOf(s), r > 2.42);
    if (live && isVisible(s, at)) app.inView.push({ s, x, y });
  }
  ctx.globalAlpha = 1;
}
