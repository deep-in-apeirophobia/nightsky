// Reading a phone's orientation sensors, which differ a lot between phones.

import { DEG, abs, cos, signedAngle } from '../lib/math.js';
import { phoneAxes } from '../lib/orientation.js';
import { motion } from '../state.js';

const fresh = () => ({
  compassOffset: null, // from the motion sensor's zero to the compass's north, on iPhones
  rough: false, // that offset was taken with the phone held badly for it
  last: null, // the last absolute reading
  lastAt: 0,
  relative: null, // the last alpha of the motion sensor, for phones whose compass goes quiet
  gap: null, // from there to north
});
let sensor = fresh();

export function forgetReadings() {
  sensor = fresh();
  Object.assign(motion, { latest: null, source: '', northCorrection: 0 });
}

// Where the phone points, as the axes of a view.
export const pointing = () =>
  phoneAxes(
    motion.latest.alpha + motion.northCorrection,
    motion.latest.beta,
    motion.latest.gamma,
    window.screen.orientation?.angle ?? window.orientation ?? 0,
  );

// Takes in a deviceorientation event. Returns true if it says something new.
export function takeReading(e, now = performance.now()) {
  if (![e.alpha, e.beta, e.gamma].every(Number.isFinite)) return false;
  const isAbsolute = e.type === 'deviceorientationabsolute' || e.absolute,
    alpha = isAbsolute ? fromCompass(e, now) : motion.source === 'absolute' ? fromGap(e, now) : fromIPhone(e);
  if (alpha === null) return false;
  motion.latest = { alpha, beta: e.beta, gamma: e.gamma };
  return true;
}

function fromCompass({ alpha, beta, gamma }, now) {
  if (motion.source !== 'absolute') motion.northCorrection = 0;
  motion.source = 'absolute';
  const { last } = sensor;
  if (last && abs(last.alpha - alpha) + abs(last.beta - beta) + abs(last.gamma - gamma) < 0.01) return null;
  sensor.last = { alpha, beta, gamma };
  sensor.lastAt = now;
  if (sensor.relative !== null) sensor.gap = alpha - sensor.relative;
  return alpha;
}

// Some phones send one compass reading and go quiet. Carry on from it with the motion sensor.
function fromGap({ alpha }, now) {
  sensor.relative = alpha;
  sensor.gap ??= sensor.last.alpha - alpha;
  return now - sensor.lastAt < 500 ? null : alpha + sensor.gap;
}

function fromIPhone({ alpha, beta, webkitCompassHeading: heading, webkitCompassAccuracy: accuracy }) {
  if (Number.isFinite(heading) && heading >= 0 && accuracy !== -1) {
    // The compass reads the top edge of the phone, which says little once that points straight up.
    const steady = cos(beta * DEG) > 0.35,
      offset = -heading - alpha,
      byHand = motion.northCorrection;
    if (sensor.compassOffset === null) {
      motion.northCorrection = 0;
      sensor.compassOffset = offset;
      sensor.rough = !steady;
    } else if (steady && !byHand) {
      if (sensor.rough) sensor.compassOffset = offset;
      else sensor.compassOffset += signedAngle(offset - sensor.compassOffset) * 0.02;
      sensor.rough = false;
    }
  }
  motion.source = sensor.compassOffset === null ? 'relative' : 'webkit';
  return alpha + (sensor.compassOffset ?? 0);
}
