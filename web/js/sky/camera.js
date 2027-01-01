// Turning, tilting and zooming the view. Every movement follows one of two curves: `chase` closes in
// on a goal and can be retargeted at any moment, `flyTo` eases from one view to another.

import { stopMotion } from '../features/motion.js';
import { reducedMotion } from '../lib/dom.js';
import {
  DEG,
  abs,
  acos,
  catchUp,
  clamp,
  cos,
  ease,
  hypot,
  max,
  min,
  signedAngle,
  sin,
  wrap,
} from '../lib/math.js';
import { levelAxes, turnAxes } from '../lib/orientation.js';
import { altitudeOf, azimuthOf, dot } from '../lib/vectors.js';
import { setTime } from './clock.js';
import { pointing } from './sensor.js';
import { placeStars } from './time.js';
import { SKY, app, chart, motion, requestDraw, view } from '../state.js';
import { closePanel } from '../ui/panel.js';
import { hideReadout } from '../ui/readout.js';

const MIN_ZOOM = 0.72;
const MAX_ZOOM = 45;
const clampZoom = (zoom) => clamp(zoom, MIN_ZOOM, MAX_ZOOM);

// `goal` has any of az, pitch and zoom. `tau` is about how many seconds it takes to get most of the way.
export function chase(goal, tau) {
  view.move = { goal: { ...view.move?.goal, ...goal }, tau: reducedMotion ? 0.0001 : tau };
  requestDraw();
}

// Where the view is headed, for movements that add to it.
export const headedFor = () => ({ az: view.az, pitch: view.pitch, zoom: view.zoom, ...view.move?.goal });

export function zoomBy(factor, tau = 0.16) {
  chase({ zoom: clampZoom(headedFor().zoom * factor) }, tau);
}

export function zoomTo(zoom, tau) {
  chase({ zoom: clampZoom(zoom) }, tau);
}

// `from` adds to where the view is now what else should change on the way (draw/challenge.js).
export function flyTo(az, pitch, zoom = view.zoom, { seconds, from } = {}) {
  if (reducedMotion) {
    Object.assign(view, { az: wrap(az), pitch, zoom, move: null });
    return requestDraw();
  }
  const turn = signedAngle(az - view.az),
    distance = hypot(turn * cos(((view.pitch + pitch) / 2) * DEG), pitch - view.pitch);
  view.move = {
    from: { az: view.az, pitch: view.pitch, zoom: view.zoom, ...from },
    by: { az: turn, pitch: pitch - view.pitch, zoom: zoom / view.zoom },
    // Back out a little halfway, the more the farther it goes.
    dip: app.mode === SKY ? min(0.32, distance / 300) : 0,
    age: 0,
    seconds: seconds ?? clamp(0.9 + distance / 70, 1.1, 2.8),
    done: 0,
  };
  requestDraw();
}

export function resetView() {
  stopMotion();
  app.selected = [];
  hideReadout();
  flyTo(...view.home, 1);
}

// Show the sky from a place at a time, in milliseconds, facing a given way.
export function lookFrom(place, time, az, pitch) {
  setTime(time);
  chart.place = place;
  placeStars();
  Object.assign(view, { az, pitch, zoom: 1, home: [az, pitch], move: null });
  app.selected = [];
  app.measuring = false;
  hideReadout();
  closePanel();
}

// One step of every movement. Returns true while any is under way.
export function stepCamera(dt) {
  const before = view.pose?.forward,
    wasSettling = view.settling,
    moving = stepMove(dt),
    turning = motion.tracking && motion.latest ? followPhone(dt) : levelOut(dt),
    sliding = stepLayout(dt);
  if (before && dt) {
    const speed = (acos(clamp(dot(before, view.pose.forward), -1, 1)) * view.focal) / dt;
    view.pace += (speed - view.pace) * catchUp(dt, 0.12);
  }
  return wasSettling || moving || turning || sliding;
}

function stepMove(dt) {
  if (!view.move) return false;
  if (view.move.goal) stepChase(dt);
  else stepFlight(dt);
  return true;
}

function stepChase(dt) {
  const { goal, tau } = view.move,
    k = catchUp(dt, tau);
  let left = 0;
  // A phone decides the direction itself, but not the zoom.
  if (!motion.tracking && 'az' in goal) {
    const turn = signedAngle(goal.az - view.az);
    view.az = wrap(view.az + turn * k);
    left = max(left, abs(turn) * view.zoom);
  }
  if (!motion.tracking && 'pitch' in goal) {
    left = max(left, abs(goal.pitch - view.pitch) * view.zoom);
    view.pitch += (goal.pitch - view.pitch) * k;
  }
  if ('zoom' in goal) {
    left = max(left, abs(goal.zoom / view.zoom - 1) * 40);
    view.zoom *= (goal.zoom / view.zoom) ** k;
  }
  if (left < 0.004) view.move = null;
}

function stepFlight(dt) {
  const { move } = view,
    { from, by, dip } = move;
  move.age += dt;
  const t = (move.done = ease(move.age / move.seconds));
  if (!motion.tracking) {
    view.az = wrap(from.az + by.az * t);
    view.pitch = from.pitch + by.pitch * t;
  }
  view.zoom = from.zoom * by.zoom ** t * (1 - dip * sin(Math.PI * t));
  if (move.age >= move.seconds) view.move = null;
}

function followPhone(dt) {
  const next = pointing(),
    off = min(dot(view.pose.forward, next.forward), dot(view.pose.right, next.right)),
    gap = acos(clamp(off, -1, 1)) / DEG,
    moving = gap > 0.004;
  // Steady a still hand, keep up with a fast one.
  if (moving) view.pose = turnAxes(view.pose, next, catchUp(dt, 0.05 + 0.17 * Math.exp(-gap / 2.5)));
  view.pitch = altitudeOf(view.pose.forward);
  // Straight up or down there is no direction to speak of.
  if (abs(view.pitch) < 89.95) view.az = azimuthOf(view.pose.forward);
  return moving;
}

function levelOut(dt) {
  const level = levelAxes(view.az, view.pitch);
  if (!view.settling) {
    view.pose = level;
    return false;
  }
  view.pose = turnAxes(view.pose, level, catchUp(dt, 0.16));
  const near = (axis) => dot(view.pose[axis], level[axis]) > 0.9999999;
  if (near('forward') && near('right')) view.settling = false;
  return true;
}

const skyMiddle = () => (app.tour ? (96 + view.deck) / 2 : view.h / 2);

// Make room for the controls, and lower the hills when they would be in the way.
function stepLayout(dt) {
  const goals = [
    ['relief', motion.tracking ? 0.4 : app.tour ? 1 : 1.6, 0.002],
    ['deckY', view.deck, 0.2],
    ['skyY', skyMiddle(), 0.2],
  ];
  let moving = false;
  for (const [key, goal, close] of goals) {
    const gap = goal - view[key];
    if (abs(gap) < close) view[key] = goal;
    else {
      moving = true;
      view[key] += gap * (reducedMotion ? 1 : catchUp(dt, 0.22));
    }
  }
  return moving;
}

// The same at once, for a new size of screen.
export function settleLayout() {
  view.deckY = view.deck;
  view.skyY = skyMiddle();
}
