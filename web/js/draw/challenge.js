// The first eight challenges: stars to find in a still scene. What each one needs is in data/challenges.js.

import { star } from '../astronomy/stars.js';
import { challenges } from '../data/challenges.js';
import { dipperBowl, linesOf, orionBelt } from '../data/patterns.js';
import {
  ACRUX,
  ALNITAK,
  BETELGEUSE,
  GACRUX,
  HADAR,
  IMAI,
  KOCHAB,
  MEGREZ,
  MIMOSA,
  MINTAKA,
  NORTH_HORIZON,
  POLARIS,
  RIGEL,
  RIGIL_KENTAURUS,
  SOUTH_HORIZON,
  SOUTH_POLE,
} from '../data/star-ids.js';
import { ctx, glow, label, line, ring, sparkle } from './canvas.js';
import { colors, mix } from './colors.js';
import { drawShootingStar } from './shooting-star.js';
import { reducedMotion } from '../lib/dom.js';
import { DEG, clamp, ease, max, min, sin } from '../lib/math.js';
import { directionOf, project, projectStar } from '../sky/projection.js';
import { FILM, app, frame, options, quest, view } from '../state.js';

const challenge = () => challenges[quest.level];
const horizonY = () => view.h * (view.h < 620 ? 0.54 : 0.58);

// Point and zoom the view so that the challenge fills the space above its text.
export function frameChallenge() {
  const { w, h } = view,
    top = h < 500 ? 40 : h < 650 ? 60 : 87,
    bottom = horizonY(),
    height = max(100, bottom - top);
  view.cy = top + height * 0.51;
  if (app.mode === FILM) {
    view.focal = min(w * 0.62, h * 0.65);
    return;
  }
  const { scene, width, height: tall, poleHeight } = challenge();
  view.focal = min((w * 0.73) / (width * DEG), (height * 0.8) / (tall * DEG));
  if (scene === 'dipper') {
    // The first thing anyone sees, so it gets all the room there is.
    view.focal *= h < 500 ? 0.94 : w > h * 0.8 ? 1.03 : 1.21;
    const ys = dipperBowl.map((id) => projectStar(star(id))[1]);
    view.cy += (top + bottom) / 2 - (min(...ys) + max(...ys)) / 2;
  }
  if (poleHeight) {
    view.cy = top + height * 0.45;
    view.focal = min(view.focal, (height * 0.87) / (DEG * poleHeight));
  }
  // On the way over from the last challenge.
  const from = view.move?.from;
  if (from?.focal) {
    view.focal = from.focal * (view.focal / from.focal) ** view.move.done;
    view.cy = from.cy + (view.cy - from.cy) * view.move.done;
  }
}

// Where a target is on screen. Points on the horizon sit on the picture's, not the true one.
export function scenePoint(id) {
  if (id === NORTH_HORIZON) return [project(directionOf(POLARIS))[0], horizonY()];
  if (id === SOUTH_HORIZON) return [project(directionOf(SOUTH_POLE))[0], horizonY()];
  return project(directionOf(id));
}

function caption(id, text, dx = 0, dy = -24) {
  const [x, y] = scenePoint(id);
  label(clamp(x + dx, 42, view.w - 42), y + dy, text, mix(colors.white, colors.amber, 0.44), '600 13px');
}

// A solid line between two stars, or a dotted one while it isn't `lit`. `reach` is how much of it to draw.
function ray(a, b, lit = true, reach = 1) {
  const from = scenePoint(a),
    to = scenePoint(b).map((v, i) => from[i] + (v - from[i]) * reach);
  if (lit) line(ctx, [from, to], mix(colors.amber, colors.white, 0.47), 2.2);
  else line(ctx, [from, to], mix(colors.cyan, colors.white, 0.66), 1.5, [3, 6]);
}

// How far a star's light has spread since it was found, from 0 to 1.
const spread = (id) => (reducedMotion ? 1 : ease((frame.time - (quest.foundAt.get(id) ?? -1e6)) / 600));

// A hint shows its marks for a few seconds, counted from the first frame after it was asked for.
const hintAge = () => (frame.time - (quest.hintAt ??= frame.time)) / 1000;
function hintGlow() {
  if (!quest.hint || quest.victory) return 0;
  if (reducedMotion) return 1;
  return clamp((hintAge() - 0.7) * 3, 0, 1) * clamp((4.5 - hintAge()) / 1.2, 0, 1);
}

// From the pointing stars to the target: with the hint, and once it is found.
function hintRay() {
  const { lead, targets } = challenge();
  ctx.globalAlpha = quest.victory ? 1 : hintGlow();
  if (ctx.globalAlpha) ray(lead.at(-1), targets[0], false);
  ctx.globalAlpha = 1;
}

function pointers() {
  const [from, through] = challenge().lead;
  ray(from, through);
  caption(from, star(from).name, 0, 20);
  caption(through, star(through).name, 0, -20);
  hintRay();
}

const dipperPath = [...dipperBowl, MEGREZ];
const pairs = (path) => path.slice(1).map((id, i) => [path[i], id]);

function orionNames() {
  // Too crowded on a short screen.
  if (view.h <= 480) return;
  caption(BETELGEUSE, 'Betelgeuse');
  caption(RIGEL, 'Rigel', 0, 21);
}

function crossBars(lit) {
  ray(GACRUX, ACRUX, lit(GACRUX) && lit(ACRUX));
  ray(IMAI, MIMOSA, lit(IMAI) && lit(MIMOSA));
}

// From the pole down to the horizon, which has a tick every 30 px.
function poleAndHorizon(name) {
  const [pole] = challenge().lead,
    y = horizonY();
  caption(pole, name);
  ring(...scenePoint(pole), 10);
  hintRay();
  const across = [
    [0, y],
    [view.w, y],
  ];
  line(ctx, across, mix(colors.amber, colors.white, 0.4), 1, [2, 6]);
  for (let x = (view.w * 0.5) % 30; x < view.w; x += 30) {
    const tick = [
      [x, y - 4],
      [x, y + 4],
    ];
    line(ctx, tick, colors.white);
  }
}

// What is drawn around the targets.
const scenes = {
  dipper() {
    const { found, foundAt } = quest;
    for (const [a, b] of pairs(dipperPath)) {
      ray(a, b, false);
      if (!found.has(a) || !found.has(b)) continue;
      // Grow from the star that was lit first.
      if ((foundAt.get(a) ?? 0) <= (foundAt.get(b) ?? 0)) ray(a, b, true, spread(b));
      else ray(b, a, true, spread(a));
    }
  },
  polaris() {
    for (const [a, b] of pairs(dipperPath)) ray(a, b);
    if (quest.victory) {
      // Polaris leads on to the Little Dipper.
      const grown = spread(POLARIS);
      for (const [a, b] of pairs(linesOf('Little Dipper')[0])) ray(a, b, false, grown);
      ctx.globalAlpha = grown;
      caption(KOCHAB, 'Little Dipper', 0, -22);
      ctx.globalAlpha = 1;
    }
    pointers();
  },
  north: () => poleAndHorizon('Polaris'),
  belt: orionNames,
  sirius() {
    for (const [a, b] of pairs(orionBelt)) ray(a, b);
    caption(MINTAKA, 'Mintaka', 24, -19);
    caption(ALNITAK, 'Alnitak', -20, 21);
    orionNames();
    hintRay();
  },
  cross() {
    crossBars((id) => quest.found.has(id));
    ray(RIGIL_KENTAURUS, HADAR, false);
    caption(HADAR, 'Pointers', 0, 23);
  },
  southPole() {
    pointers();
    crossBars(() => true);
  },
  south: () => poleAndHorizon('South pole'),
};

function drawTarget(id, i) {
  const { captions, targets } = challenge(),
    { found } = quest,
    [x, y] = scenePoint(id),
    lit = found.has(id),
    focused = quest.focusIndex === i,
    pulse = reducedMotion ? 0.5 : 0.5 + 0.5 * sin(frame.time * 0.003 - i * 0.65),
    shown = lit || focused ? 1 : hintGlow(),
    marked = (shown > 0 && !lit) || focused;
  if (!lit && !marked && !captions) return;
  const plain = options.red ? colors.red : mix(colors.white, colors.cyan, 0.38),
    color = lit || marked ? colors.amber : plain,
    strength = captions ? 1 : shown;
  ctx.globalAlpha = strength;
  glow(ctx, x, y, lit ? 42 : 25 + pulse * 10, color, lit ? 0.54 : 0.3);
  if (lit && spread(id) < 1) {
    const k = spread(id);
    ctx.globalAlpha = 1 - k;
    ring(x, y, 11 + 46 * k, colors.amber);
    glow(ctx, x, y, 80, colors.amber, 0.5);
  }
  ctx.globalAlpha = strength;
  const hasStar = id > 0;
  if (hasStar || lit) sparkle(ctx, x, y, lit ? 4.8 : 3.6, color, true);
  ctx.globalAlpha = lit || marked ? shown : 0.35 + pulse * 0.36;
  // The Dipper's path already shows where its stars are.
  if (challenge().scene !== 'dipper' || marked)
    ring(x, y, lit ? 11 : marked ? 16 + pulse * 5 : 10 + pulse * 3, color);
  ctx.globalAlpha = 1;
  // A narrow screen has room for the first and the last name only.
  const roomy = view.w > 620 || i === targets.length - 1 || found.size === 1;
  if (captions && lit && hasStar && roomy) caption(id, star(id).name, 0, captions[i]);
}

// The way a hint's shooting star takes: from the pointing stars, or on from the last star that was lit.
function hintPath() {
  const { lead, targets } = challenge(),
    { found } = quest;
  if (lead) return [...lead, ...targets];
  return [...targets.filter((id) => found.has(id)).slice(-1), ...targets.filter((id) => !found.has(id))];
}

export function drawChallenge() {
  scenes[challenge().scene]();
  challenge().targets.forEach(drawTarget);
  if (quest.hint && !quest.victory) {
    // Keep the route it set off on, even if a star is tapped while it flies.
    if (hintAge() === 0) quest.hintRoute = hintPath();
    drawShootingStar(quest.hintRoute.map(scenePoint), hintAge());
  }
}
