// The mountain lake behind the challenges. It is painted once for each size of screen.
// The live sky has none of this: every point there is a star from the catalog.

import { canvas, ctx, disc, glow, sparkle } from './canvas.js';
import { colors, mix, onRepaint } from './colors.js';
import { DEG, abs, cos, max, min, seededRandom, signedAngle } from '../lib/math.js';
import { view } from '../state.js';

const layer = () => document.createElement('canvas');
const back = layer(),
  front = layer(), // the same picture with its sky cut away, so stars pass behind the peaks
  dust = layer(); // faint specks, which drift on their own
let painted = false;
onRepaint(() => (painted = false));

export function paintScenery() {
  if (painted) return;
  painted = true;
  for (const each of [back, front, dust]) {
    each.width = canvas.width;
    each.height = canvas.height;
    each.getContext('2d').scale(view.scale, view.scale);
  }
  const skyline = paintLake(back.getContext('2d'), dust.getContext('2d'), seededRandom(3213)),
    g = front.getContext('2d');
  g.drawImage(back, 0, 0, view.w, view.h);
  g.globalCompositeOperation = 'destination-out';
  g.beginPath();
  g.moveTo(0, 0);
  for (let x = 0; x <= view.w; x++) g.lineTo(x, skyline[x]);
  g.lineTo(view.w, 0);
  g.fill();
}

export function drawBackdrop() {
  ctx.drawImage(back, 0, 0, view.w, view.h);
  // The specks drift a little as the view turns, which gives the scene depth.
  const mod = (x, n) => ((x % n) + n) % n,
    x = mod(-signedAngle(view.az - 327) * DEG * view.focal * cos(view.pitch * DEG) * 0.4, view.w),
    y = mod((view.pitch - 21) * DEG * view.focal * 0.4, view.h);
  for (const i of x ? [0, 1] : [0])
    for (const j of y ? [0, 1] : [0]) ctx.drawImage(dust, x - i * view.w, y - j * view.h, view.w, view.h);
}

export const drawPeaks = () => ctx.drawImage(front, 0, 0, view.w, view.h);

// From the farthest ridge to the near shore. `peaks` are [across, up], as shares of the picture.
const ridges = [
  {
    roughness: 0.39,
    fill: '#a76d81',
    peaks: [[0, 0.51], [0.3, 0.28], [0.4, 0.4], [0.51, 0.19], [0.6, 0.24], [0.65, 0.16], [0.77, 0.44], [1, 0.49]], // prettier-ignore
  },
  {
    roughness: 0.46,
    fill: [[0, '#263354'], [0.6, '#444879'], [1, '#8e5e79']], // prettier-ignore
    snow: '#ffb6a2',
    peaks: [[0, 0.69], [0.09, 0.85], [0.16, 0.65], [0.24, 0.96], [0.32, 0.68], [0.35, 0.72], [0.48, 0.33], [0.56, 0.18], [0.66, 0.08], [0.74, 0.34], [0.79, 0.31], [0.92, 0.74], [1, 0.48]], // prettier-ignore
  },
  {
    roughness: 0.31,
    fill: '#262e52',
    peaks: [[0, 0.62], [0.15, 0.42], [0.24, 0.48], [0.44, 0.14], [0.62, 0.02], [0.77, 0.16], [0.88, 0.41], [1, 0.68]], // prettier-ignore
  },
  {
    roughness: 0.19,
    fill: '#101934',
    peaks: [[0, 0.53], [0.26, 0.13], [0.52, 0.012], [0.64, 0], [0.79, 0.1], [1, 0.33]], // prettier-ignore
  },
];

// Paints the whole scene and returns its skyline: the height of the land at each pixel across.
// The order of the steps matters, as they all draw from one run of random numbers.
function paintLake(g, specks, random) {
  const { w, h } = view,
    lake = h * (h < 500 ? 0.59 : h < 620 ? 0.565 : h < 740 ? 0.602 : 0.641),
    // How tall the mountains stand.
    extent = min(lake * 0.32, w * 0.37),
    scene = { g, specks, random, w, h, lake, extent };
  paintDusk(scene);
  paintMilkyWay(scene);
  paintSpecks(scene);
  const heights = ridges.map((ridge) => paintRidge(scene, ridge));
  paintWater(scene);
  paintForest(scene, heights.at(-1));
  paintFoot(scene);
  return Array.from({ length: w + 1 }, (_, x) => min(lake, ...heights.map((ridge) => ridge[x])));
}

function vertical(g, top, bottom, stops) {
  const gradient = g.createLinearGradient(0, top, 0, bottom);
  for (const [at, color] of stops) gradient.addColorStop(at, color);
  return gradient;
}

function paintDusk({ g, w, h, lake }) {
  g.fillStyle = vertical(g, 0, lake, [
    [0, '#03091a'],
    [0.32, '#102450'],
    [0.61, '#345786'],
    [0.78, '#9979a3'],
    [0.88, '#f28c85'],
    [0.955, '#ffb075'],
    [1, '#ffe49e'],
  ]);
  g.fillRect(0, 0, w, h);
  glow(g, 0.61 * w, lake, w * 0.34, '#ffd989', 0.35);
}

function paintMilkyWay({ g, specks, random, w, h }) {
  const haze = mix(colors.cyan, colors.violet, 0.25);
  for (let i = 0; i < 180; i++) {
    const x = random() * w,
      y = h * (0.49 - (0.5 * x) / w + (random() + random() - 1) * 0.34);
    glow(g, x, y, (0.04 + random() * 0.13) * w, haze, 0.048);
  }
  for (let i = 0; i < Math.floor((w * h) / 64); i++) {
    const x = random() * w,
      y = h * (0.55 - (0.51 * x) / w + (random() + random() + random() - 1.5) * 0.24);
    specks.globalAlpha = random() * 0.52;
    disc(specks, x, y, random() * 0.8, colors.white);
  }
  specks.globalAlpha = 1;
}

function paintSpecks({ specks, random, w, lake }) {
  for (let i = 0; i < (w * lake) / 240; i++) {
    const x = random() * w,
      y = random() * lake * 0.9;
    specks.globalAlpha = random() * 0.76;
    sparkle(specks, x, y, random() ** 4 * 1.04 + 0.26, colors.white, false);
  }
}

// Midpoint displacement gives each ridge its own fractured skyline.
function fracture(heights, roughness, random, [x, y], [u, v]) {
  heights[x] = y;
  if (u - x < 2) return;
  const middle = (x + u) >> 1,
    height = (y + v) / 2 + roughness * (random() - 0.5) * (u - x) ** 0.82;
  fracture(heights, roughness, random, [x, y], [middle, height]);
  fracture(heights, roughness, random, [middle, height], [u, v]);
}

function paintRidge(scene, { peaks, fill, snow, roughness }) {
  const { g, random, w, lake, extent } = scene,
    points = peaks.map(([across, up]) => [Math.round(across * w), lake - up * extent]),
    heights = [];
  for (let i = 1; i < points.length; i++) fracture(heights, roughness, random, points[i - 1], points[i]);
  heights[w] = points.at(-1)[1];
  g.fillStyle = typeof fill === 'string' ? fill : vertical(g, lake - extent, lake, fill);
  g.beginPath();
  for (let x = 0; x <= w; x++) g.lineTo(x, heights[x]);
  g.lineTo(w, lake + 1);
  g.lineTo(0, lake + 1);
  g.fill();
  if (snow) {
    g.save();
    g.clip();
    paintSnow(scene, heights, snow);
    g.restore();
  }
  return heights;
}

// Small groups of adjoining facets catch the last light on the inward slopes.
function paintSnow({ g, random, w, lake, extent }, heights, snow) {
  let x = 0;
  while (x < w) {
    const end = min(x + 2 + Math.floor(random() * extent * 0.061), w),
      side = x < w * 0.56 ? 1 : -1,
      lit = heights[end] * side > heights[x] * side,
      depth = max(0, lake - heights[x] - 0.26 * extent) * (0.08 + random() * 0.34),
      dx = depth * side * (0.35 + random() * 0.64);
    g.fillStyle = lit ? snow : '#8c91bd';
    g.globalAlpha = lit ? 0.55 + random() * 0.34 : 0.17 + random() * 0.25;
    g.beginPath();
    g.moveTo(x, heights[x] - 5);
    for (let i = x; i <= end; i++) g.lineTo(i, heights[i] - 0.7);
    g.lineTo(end - dx * 0.29, heights[end] + depth * 0.5);
    g.lineTo(end - dx, heights[end] + depth);
    g.lineTo(x - dx * 0.34, heights[x] + depth * 0.49);
    g.fill();
    x = end;
  }
}

function paintWater({ g, random, w, h, lake, extent }) {
  g.fillStyle = vertical(g, lake, h, [
    [0, '#ffae84'],
    [0.16, '#805e81'],
    [0.39, '#253558'],
    [1, '#050914'],
  ]);
  g.fillRect(0, lake, w, h - lake);
  // Reflect thin, irregular slices of the mountains in the lake. They come from a copy: drawing a canvas
  // onto itself makes the browser duplicate all of it for every slice, which took a second in total.
  const { scale } = view,
    mountains = layer();
  mountains.width = back.width;
  mountains.height = Math.ceil(lake * scale);
  mountains.getContext('2d').drawImage(back, 0, 0);
  g.save();
  for (let y = 0; y < min(h - lake, extent); y++) {
    g.globalAlpha = 0.82 * (1 - y / extent);
    const dx = (random() - 0.5) * (2 + y * 0.36);
    g.drawImage(mountains, 0, (lake - y - 1) * scale, back.width, scale, dx, lake + y, w, 1.3);
    for (let j = 0; j < w / 15; j++) {
      const x = random() * w,
        glint = abs(x / w - 0.63) < random() * 0.14;
      g.fillStyle = glint ? '#ffcd8b91' : '#2427446b';
      g.fillRect(x, lake + y, random() * 14, 0.6);
    }
  }
  g.restore();
}

function paintFir({ g, random }, x, foot, height, color) {
  g.fillStyle = color;
  g.fillRect(x - height * 0.009, foot - height * 0.85, height * 0.018, height * 0.88);
  const tiers = 16;
  for (let tier = 0; tier < tiers; tier++) {
    const k = tier / tiers,
      half = (0.015 + k * 0.155) * height * (0.58 + random() * 0.44),
      y = foot - height + k * height * 0.85;
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x - half, y + height * 0.19);
    g.lineTo(x, y + height * 0.14);
    g.lineTo(x + half, y + height * 0.18);
    g.fill();
  }
}

// Small trees along the far shore, and tall ones framing the picture on both sides.
function paintForest(scene, shore) {
  const { g, random, w, h, lake, extent } = scene;
  for (let x = 0; x < w; x += 2)
    paintFir(scene, x, shore[x] + 2, random() * max(3, (lake - shore[x]) * 0.29), '#101934');
  for (let x = 0; x < w; x++) {
    const edge = max(0, 1 - min(x / w, (w - x) / w) * 3.1),
      ground = lake + extent * (0.48 - 0.21 * edge) + random() * 1.8;
    g.fillStyle = '#050b1a';
    g.fillRect(x, ground, 1, h);
    if (edge > 0 && random() < 0.45)
      paintFir(scene, x, ground + 3, extent * (0.22 + random() ** 3 * 0.65) * edge, '#050b1a');
  }
}

// Darkens toward the foot, where the challenge's text goes.
function paintFoot({ g, w, h, lake, extent }) {
  const top = lake - extent * 0.17;
  g.fillStyle = vertical(g, top, h, [
    [0, '#05091400'],
    [0.31, '#050914b8'],
    [0.68, '#050914f7'],
    [1, '#050914'],
  ]);
  g.fillRect(0, top, w, h);
}
