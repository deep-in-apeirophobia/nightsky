// Finding one star or the Moon. A phone that can follow the sky leads the way to it; otherwise the view
// turns there.

import { windName } from '../astronomy/coordinates.js';
import { moon } from '../astronomy/stars.js';
import { ctx, glow, ring } from '../draw/canvas.js';
import { colors } from '../draw/colors.js';
import { connectMotion, phoneSky, stopMotion } from './motion.js';
import { button, reducedMotion } from '../lib/dom.js';
import { icon } from '../lib/icons.js';
import { DEG, abs, atan2, clamp, cos, max, signedAngle, sin } from '../lib/math.js';
import { altitudeOf, angleBetween, azimuthOf, dot } from '../lib/vectors.js';
import { flyTo } from '../sky/camera.js';
import { projectStar } from '../sky/projection.js';
import { savedPlace } from '../sky/saved-place.js';
import { app, chart, frame, motion, options, requestDraw, view } from '../state.js';
import { closePanel } from '../ui/panel.js';
import { describeSelection, showReadout } from '../ui/readout.js';
import { selectStar } from '../ui/selection.js';
import { playTone } from '../ui/sound.js';

export function faceTarget(s) {
  closePanel();
  if (s.magnitude > options.faintest) options.faintest = 6.2;
  if (motion.tracking) return startGuide(s);
  if (!phoneSky()) return showOnScreen(s);
  app.guidePending = s;
  // Directions only make sense from where you stand, so ask for it unless a place was chosen.
  connectMotion(savedPlace() ? chart.place : null);
}

export function showOnScreen(s) {
  stopMotion();
  flyTo(s.az, s.alt, max(view.zoom, s === moon ? 1 : 1.5));
  selectStar(s);
}

export function startGuide(s) {
  app.guide = { s, on: false, held: 0, text: '' };
  app.selected = [s];
  describeSelection();
  requestDraw();
}

// Say which way to go, if it has changed.
export function steerGuide(force = false) {
  const { guide } = app,
    { s } = guide,
    hint = guide.on ? 'You’re on it' : steerWords(s.direction).slice(0, -1),
    below = `Below the horizon now<small>It’s ${Math.round(-s.alt)}° under the ${windName(s.az)} horizon. Try again later.</small>`,
    text = `<b>${s.name}</b> · ${s.alt < 0 ? below : hint}`;
  if (text === guide.text && !force) return;
  guide.text = text;
  showReadout(text, button('onScreen', icon('eye'), 'square', 'Show it on screen instead'));
}

// Which way to move the phone to bring `goal` into the circle.
export function steerWords(goal) {
  const altitude = altitudeOf(goal),
    turn = signedAngle(azimuthOf(goal) - view.az),
    rise = altitude - view.pitch,
    side = turn > 0 ? 'right' : 'left',
    parts = [];
  if (abs(turn) * cos(altitude * DEG) > 5)
    parts.push(abs(turn) > 100 ? `turn around to your ${side}` : `turn ${side}`);
  if (abs(rise) > 5) parts.push(`tilt ${rise > 0 ? 'up' : 'down'}`);
  const text = parts.join(' and ') || 'hold it there';
  return `${text[0].toUpperCase()}${text.slice(1)}.`;
}

// A ring that breathes: from 0 to 1 and back.
export const pulse = () => (reducedMotion ? 0.5 : 0.5 + 0.5 * sin(frame.time * 0.003));

export function announceArrival() {
  playTone(4);
  navigator.vibrate?.(25);
}

// Returns true while something is still changing.
export function drawGuide(dt) {
  const { guide } = app,
    { s } = guide,
    isUp = s.alt >= 0,
    gap = angleBetween(s.direction, view.pose.forward),
    reach = 4 + (s === moon ? moon.size : 0),
    // Once there, it takes a real move to leave.
    inside = isUp && gap < (guide.on ? reach * 2.2 : reach);
  guide.held = inside ? guide.held + dt : 0;
  if (!guide.on && guide.held > 0.4) {
    guide.on = true;
    announceArrival();
  } else if (!inside) guide.on = false;
  steerGuide();
  if (isUp) {
    const at = projectStar(s);
    glow(ctx, ...at, 30, colors.amber, guide.on ? 0.5 : 0.25);
    ring(...at, (s === moon ? moon.r + 8 : 14) + pulse() * 4, colors.amber);
    drawArrow(s.direction, clamp((gap - reach) / 8, 0, 1));
  }
  ctx.globalAlpha = 1;
  return !reducedMotion;
}

// Off target, an arrow orbits the circle in the middle and shows the shortest way there.
export function drawArrow(goal, strength) {
  if (!strength) return;
  const nudge = reducedMotion ? 0 : 4 * sin(frame.time * 0.005);
  ctx.save();
  ctx.globalAlpha = strength;
  ctx.translate(view.w / 2, view.cy);
  ctx.rotate(atan2(-dot(view.pose.up, goal), dot(view.pose.right, goal)));
  glow(ctx, 62 + nudge, 0, 34, colors.amber, 0.4);
  ctx.fillStyle = colors.amber;
  ctx.beginPath();
  ctx.moveTo(76 + nudge, 0);
  ctx.lineTo(54 + nudge, -12);
  ctx.lineTo(60 + nudge, 0);
  ctx.lineTo(54 + nudge, 12);
  ctx.fill();
  ctx.restore();
}
