// The live sky, from back to front: the heavens, patterns, stars, Moon, land, and the names on top.

import { moon, star } from '../astronomy/stars.js';
import { POLARIS, TOLIMAN } from '../data/star-ids.js';
import { ctx, glow, label, line, ring, textSprite } from './canvas.js';
import { colors, mix } from './colors.js';
import { drawCompassStrip, updateBearing } from './compass.js';
import { paintHeavens } from './heavens.js';
import { paintLand } from './land.js';
import { drawMoon } from './moon.js';
import { drawNames, isNamed, slotsBeside } from './names.js';
import { drawPatterns } from './patterns.js';
import { drawStars, isVisible } from './stars.js';
import { drawGuide } from '../features/guide.js';
import { drawTour, tourStars } from '../features/tour.js';
import { $ } from '../lib/dom.js';
import { hypot, max, min } from '../lib/math.js';
import { projectAngles, projectStar } from '../sky/projection.js';
import { app, motion, options, view } from '../state.js';

// Returns true while something in it is still changing.
export function drawLiveSky(dt) {
  view.cy = view.skyY;
  view.focal = min(view.w * 0.47, view.h * 0.88) * view.zoom;
  paintHeavens();
  updateBearing();
  if (options.grid) drawGrid();
  const { inView: groups, fading } = drawPatterns(dt);
  drawStars();
  const at = drawMoon();
  if (at && isVisible(moon, at)) app.inView.push({ s: moon, x: at[0], y: at[1] });
  paintLand();
  const leading = app.tour ? drawTour(dt) : app.guide && motion.tracking ? drawGuide(dt) : false;
  const settling = drawNames(namesWanted(groups), takenByStars(), dt);
  if (app.selected.length === 2) line(ctx, app.selected.map(projectStar), colors.amber, 1.5, [4, 4]);
  // The timeline takes the place of the compass strip.
  if (!motion.tracking && $('timeline').hidden) drawCompassStrip();
  return fading || leading || settling;
}

function drawGrid() {
  ctx.globalAlpha = 0.35;
  for (let altitude = 0; altitude < 90; altitude += 15) {
    const circle = Array.from({ length: 191 }, (_, i) => projectAngles(view.az - 95 + i, altitude));
    line(ctx, circle, colors.white, 0.7, [3, 5]);
    const [, y] = projectAngles(view.az, altitude);
    if (y > 55 && y < view.deckY) label(20, y, `${altitude}°`);
  }
  for (let azimuth = 0; azimuth < 360; azimuth += 15) {
    const upright = Array.from({ length: 31 }, (_, i) => projectAngles(azimuth, i * 3));
    line(ctx, upright, colors.white, 0.6, [3, 6]);
  }
  ctx.globalAlpha = 1;
}

// Boxes that names must stay out of: the controls, and the stars worth seeing.
function takenByStars() {
  const taken = [
    [0, 0, view.w, 96],
    [0, view.deckY - 22, view.w, view.h],
  ];
  if (!$('readout').hidden) taken.push([0, 96, view.w, 150]);
  for (const { s, x, y } of app.inView) {
    const r = s === moon ? moon.r + 2 : 6;
    if (s.pattern || s.magnitude < 1.6 || s.id === POLARIS) taken.push([x - r, y - r, x + r, y + r]);
  }
  return taken;
}

// The names to show, the most important first. Draws the rings around what is selected on the way.
function namesWanted(groups) {
  const wanted = [],
    gold = (share) => mix(colors.amber, colors.white, share),
    nameStar = (s, color, bold = false) =>
      wanted.push({
        key: s.id,
        text: s.name,
        color,
        bold,
        at: () => projectStar(s),
        slots: slotsBeside(s, bold),
      });
  for (const s of app.selected) {
    const at = projectStar(s);
    if (!isVisible(s, at)) continue;
    ring(...at, s === moon ? moon.r + 5 : 10);
    nameStar(s, gold(0.43), true);
  }
  if (app.tour) for (const s of tourStars()) if (isVisible(s, projectStar(s))) nameStar(s, gold(0.43), true);
  if (motion.tracking) {
    app.aimed = app.guide?.on ? app.guide.s : starInCircle();
    if (app.aimed) nameStar(app.aimed, colors.amber, true);
  }
  if (!options.names) return wanted;
  if (app.inView.some(({ s }) => s === moon)) nameStar(moon, gold(0.7), true);
  const polaris = star(POLARIS),
    at = projectStar(polaris);
  if (isVisible(polaris, at)) {
    if (!app.measuring && !app.selected.length) {
      ring(...at, 11);
      glow(ctx, ...at, 22, colors.amber, 0.18);
    }
    nameStar(polaris, gold(0.52), true);
  }
  for (const group of groups) wanted.push(patternName(group));
  // The list runs from faint to bright.
  for (const { s } of app.inView.toReversed()) if (worthNaming(s)) nameStar(s, colors.white);
  return wanted;
}

function worthNaming(s) {
  // Zoomed in, there is room for more. A name already there stays a little longer.
  const close = !app.tour && view.zoom > (isNamed(s.id) ? 1.6 : 1.8);
  if (s === moon || s.magnitude >= (close ? 2.8 : 1.38)) return false;
  return !s.name.startsWith('HYG') && !s.name.endsWith(' B') && s.id !== TOLIMAN;
}

// A pattern's name goes beside, above or below the whole of it.
function patternName({ name, list }) {
  const middle = () => {
      const points = list.map(projectStar);
      return [0, 1].map((axis) => points.reduce((sum, p) => sum + p[axis], 0) / points.length);
    },
    [x, y] = middle(),
    points = list.map(projectStar),
    xs = points.map((p) => p[0]),
    ys = points.map((p) => p[1]),
    half = textSprite(name, colors.white, true).half + 14;
  return {
    key: name,
    text: name,
    color: mix(colors.cyan, colors.white, 0.81),
    bold: true,
    at: middle,
    slots: [
      [max(...xs) - x + half, 0],
      [min(...xs) - x - half, 0],
      [0, min(...ys) - y - 24],
      [0, max(...ys) - y + 24],
    ],
  };
}

// Whatever sits in the circle in the middle, kept until another star is clearly closer.
function starInCircle() {
  let best = null,
    score = Infinity;
  for (const { s, x, y } of app.inView) {
    if (/^H(YG|IP) /.test(s.name)) continue;
    const held = s === app.aimed,
      distance = hypot(x - view.w / 2, y - view.cy),
      value = distance + max(s.magnitude, -1.5) * 2 - (held ? 9 : 0);
    if (distance <= (held ? 26 : 16) + (s === moon ? moon.r : 0) && value < score) {
      best = s;
      score = value;
    }
  }
  return best;
}
