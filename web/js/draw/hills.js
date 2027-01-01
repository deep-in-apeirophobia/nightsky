// The live view's hills are fixed to compass bearings, so they turn with the sky.

import { DEG, abs, atan2, cos, hypot, max, min, seededRandom, sin, wrap } from '../lib/math.js';
import { dot, horizonVector } from '../lib/vectors.js';
import { project } from '../sky/projection.js';
import { view } from '../state.js';

const STEPS = 1440; // heights around the horizon, four to a degree
const PLAIN_RELIEF = 1.6; // how tall the hills stand in the plain sky view

// Each row of hills adds up waves of [cycles round the horizon, height]. The nearer rows have trees,
// of `tall` plus up to `grove` in the thick of a wood.
const rows = [
  { level: 3.9, waves: [[2, 1.3], [5, 1.1], [11, 0.65], [23, 0.35], [47, 0.2], [96, 0.1]] }, // prettier-ignore
  { level: 2.5, waves: [[3, 0.9], [7, 0.75], [16, 0.45], [33, 0.25], [71, 0.12]] }, // prettier-ignore
  { level: 1.5, waves: [[4, 0.55], [9, 0.4], [21, 0.22], [52, 0.1]], trees: { gap: 0.28, tall: 0.35, grove: 1.5 } }, // prettier-ignore
  { level: 0.5, waves: [[3, 0.35], [13, 0.2], [37, 0.08]], trees: { gap: 0.4, tall: 0.5, grove: 4 } }, // prettier-ignore
];

const random = seededRandom(3321);

export const hills = rows.map(({ level, waves, trees }, row) => {
  const phases = waves.map(() => random() * 6.3),
    heightAt = (azimuth) =>
      waves.reduce(
        (sum, [cycles, height], i) => sum + height * sin(azimuth * DEG * cycles + phases[i]),
        level,
      );
  return {
    heights: Float32Array.from({ length: STEPS }, (_, i) => heightAt(i / 4)),
    trees: trees ? plant(trees, row) : [],
  };
});

// Trees as { azimuth, height, width }, in degrees but for the width, which is a share of the usual.
function plant({ gap, tall, grove }, row) {
  const trees = [];
  for (let azimuth = 0; azimuth < 360; azimuth += gap * (0.3 + 1.5 * random())) {
    const density = 0.5 + 0.5 * sin(azimuth * DEG * 5 + row * 2) * sin(azimuth * DEG * 12 + row),
      height = tall + random() ** 3 * grove * density;
    trees.push({ azimuth, height, width: 0.75 + random() * 0.5 });
  }
  return trees;
}

export function hillHeight(row, azimuth) {
  const at = wrap(azimuth) * 4,
    i = Math.floor(at),
    t = at - i,
    { heights } = hills[row];
  return (heights[i % STEPS] * (1 - t) + heights[(i + 1) % STEPS] * t) * view.relief;
}

// How high the land stands on a bearing, in degrees.
export const skyline = (azimuth) => max(...hills.map((_, row) => hillHeight(row, azimuth)));

// The same as it will be where a Moon button takes you: the plain sky view by default. Compass mode
// and the tour lower the hills, and leaving those modes raises them back.
export const hillsAt = (azimuth, relief = PLAIN_RELIEF) => max(0, (skyline(azimuth) / view.relief) * relief);

// The outline of a row of hills on screen. Points behind the viewer project toward infinity, so they
// slide along a circle well outside the screen instead, and the line never cuts across the view.
export function landOutline(row, step) {
  const far = 6 * view.focal,
    points = [],
    { forward, right, up } = view.pose;
  let last = null;
  for (let azimuth = 0; azimuth <= 360; azimuth += step) {
    const v = horizonVector(azimuth, hillHeight(row, azimuth)),
      x = dot(right, v),
      y = -dot(up, v),
      side = hypot(x, y) || 1e-9,
      near = 1 + dot(forward, v),
      reach = near < 0.001 ? Infinity : (2 * view.focal * side) / near,
      out = reach > far,
      turn = atan2(y, x),
      k = min(reach, far) / side;
    if (out && last !== null) {
      const gap = atan2(sin(turn - last), cos(turn - last)),
        parts = Math.ceil(abs(gap) / 0.4);
      for (let i = 1; i < parts; i++) {
        const t = last + (gap * i) / parts;
        points.push([view.w / 2 + far * cos(t), view.cy + far * sin(t)]);
      }
    }
    points.push([view.w / 2 + x * k, view.cy + y * k]);
    last = out ? turn : null;
  }
  return points;
}

// Whether the land is outside the outline. Straight up is always sky and straight down is always
// land, and whichever is in front settles it.
export function landOutside(outline) {
  const lookingUp = view.pose.forward[2] >= 0,
    [x, y] = project([0, 0, lookingUp ? 1 : -1]);
  return isInside(outline, x, y) === lookingUp;
}

export function isInside(outline, x, y) {
  let inside = false;
  for (let i = 0, j = outline.length - 1; i < outline.length; j = i++) {
    const [a, b] = outline[i],
      [c, d] = outline[j];
    if (b > y !== d > y && x < ((c - a) * (y - b)) / (d - b) + a) inside = !inside;
  }
  return inside;
}
