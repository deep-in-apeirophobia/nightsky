// One frame, and the loop that decides when to draw the next.

import { canvas, ctx } from './canvas.js';
import { drawChallenge, frameChallenge } from './challenge.js';
import { colors, repaint } from './colors.js';
import { drawFilm } from './film.js';
import { drawLiveSky } from './live-sky.js';
import { drawBackdrop, drawPeaks, paintScenery } from './scenery.js';
import { drawStars } from './stars.js';
import { expireMessage } from '../features/challenges.js';
import { $, reducedMotion } from '../lib/dom.js';
import { max, min } from '../lib/math.js';
import { levelAxes } from '../lib/orientation.js';
import { settleLayout, stepCamera } from '../sky/camera.js';
import { stepTime } from '../sky/clock.js';
import { FILM, SKY, app, frame, motion, options, quest, view } from '../state.js';
import { watchForCalm } from '../ui/calm.js';
import { stepComet } from '../ui/comet.js';
import { endGesture } from '../ui/gestures.js';

function render(dt = 0) {
  if (!view.w) return;
  if (!motion.tracking && !view.settling) view.pose = levelAxes(view.az, view.pitch);
  ctx.clearRect(0, 0, view.w, view.h);
  if (app.mode === SKY) frame.restless = drawLiveSky(dt);
  else {
    frame.restless = false;
    drawChallengeScene();
  }
  if (options.red) {
    ctx.save();
    ctx.globalCompositeOperation = 'multiply';
    ctx.fillStyle = colors.red;
    ctx.fillRect(0, 0, view.w, view.h);
    ctx.restore();
  }
}

function drawChallengeScene() {
  frameChallenge();
  paintScenery();
  drawBackdrop();
  drawStars();
  drawPeaks();
  if (app.mode === FILM) drawFilm();
  else drawChallenge();
}

// Where the sky ends and the controls at the foot begin. On a short, wide screen the tour's card
// stands beside the sky instead.
export function measureDeck() {
  const cardBeside = !!app.tour && innerHeight <= 500 && innerWidth > innerHeight;
  view.deck = view.h - (cardBeside ? 30 : $('foreground').offsetHeight);
}

export function resize() {
  endGesture();
  const { clientWidth: w, clientHeight: h } = canvas,
    scale = min(2, window.devicePixelRatio || 1),
    isNew = w !== view.w || h !== view.h || scale !== view.scale;
  Object.assign(view, { w, h, scale });
  if (!w || !h) return;
  // This also runs when only the controls have changed. Painting the scenery again is slow, so that
  // waits for a new size.
  if (isNew) {
    canvas.width = w * scale;
    canvas.height = h * scale;
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    repaint();
  }
  measureDeck();
  settleLayout();
  render();
}

let lastStep = 0,
  sinceFrame = 0;

export function loop(now) {
  requestAnimationFrame(loop);
  const dt = min(0.1, max(0, now - lastStep) / 1000),
    covered = !$('panel').hidden;
  lastStep = now;
  if (!view.w) return;
  stepTime(dt);
  const moving = stepCamera(dt);
  stepComet(dt);
  watchForCalm(dt);
  sinceFrame += dt;
  // Redraw at full rate while anything moves, and slowly for the twinkle alone.
  const idle = reducedMotion || covered ? Infinity : app.mode === SKY ? 45 : 0;
  if (!frame.dirty && !moving && !frame.restless && now - frame.lastPaint < idle) return;
  frame.dirty = false;
  frame.lastPaint = frame.time = now;
  if (!covered) expireMessage(now);
  if (app.mode === FILM && !reducedMotion) quest.filmTime = now - quest.filmStart;
  render(sinceFrame);
  sinceFrame = 0;
}
