// The lines of the constellations on the live sky.

import { star } from '../astronomy/stars.js';
import { patterns, starsIn } from '../data/patterns.js';
import { ctx, line } from './canvas.js';
import { colors } from './colors.js';
import { isVisible } from './stars.js';
import { isOnTour } from '../features/tour.js';
import { reducedMotion } from '../lib/dom.js';
import { abs, catchUp, clamp, hypot, min } from '../lib/math.js';
import { projectStar } from '../sky/projection.js';
import { app, options, view } from '../state.js';

const lights = new Map(); // how far each pattern has faded in
let named = new Set();

// A fresh look at the sky decides afresh what to name.
export const forgetNamed = () => named.clear();

// Draws the patterns that are up. Returns those with enough in view to name, and whether any is fading.
export function drawPatterns(dt) {
  const inView = [];
  let fading = false;
  for (const { name, lines } of patterns) {
    const list = starsIn(lines).map(star),
      low = min(...list.map((s) => s.alt)),
      complete = low > 0 && list.every((s) => s.magnitude <= options.faintest),
      goal = complete && options.lines ? clamp(low / 4, 0, 1) * (app.tour && !isOnTour(name) ? 0.3 : 1) : 0;
    let light = lights.get(name) ?? (reducedMotion ? goal : 0);
    light = reducedMotion || abs(goal - light) < 0.004 ? goal : light + (goal - light) * catchUp(dt, 0.3);
    if (light !== goal) fading = true;
    lights.set(name, light);
    if (light) drawLines(lines, light);
    if (!complete) continue;
    // Once named, a pattern keeps its name until most of it has gone.
    const share = list.filter((s) => isVisible(s, projectStar(s))).length / list.length;
    if (share >= (named.has(name) ? 0.4 : 0.7)) inView.push({ name, list });
  }
  named = new Set(inView.map(({ name }) => name));
  return { inView, fading };
}

function drawLines(lines, light) {
  ctx.globalAlpha = 0.68 * light;
  for (const ids of lines) {
    const points = ids.map((id) => projectStar(star(id)));
    for (let i = 1; i < points.length; i++) {
      const [[x, y], [u, v]] = [points[i - 1], points[i]];
      // Close to the edge of the projection a line would shoot across the screen.
      if (hypot(u - x, v - y) < view.focal * 1.35)
        line(ctx, [points[i - 1], points[i]], colors.stars.cool, 1.1);
    }
  }
  ctx.globalAlpha = 1;
}
