// What the tour shows: which stops are up, in what order, and how to describe where they are.
// The stops themselves are in data/tour-stops.js.

import { windName } from '../astronomy/coordinates.js';
import { star } from '../astronomy/stars.js';
import { starsIn } from '../data/patterns.js';
import { SOUTH_POLE } from '../data/star-ids.js';
import { tourStops } from '../data/tour-stops.js';
import { DEG, atan2, wrap } from '../lib/math.js';
import { levelAxes } from '../lib/orientation.js';
import { altitudeOf, azimuthOf, dot, middleOf } from '../lib/vectors.js';
import { directionOf } from '../sky/projection.js';
import { altitudeLater } from '../sky/time.js';

// The stars that make up a stop, or the one its path leads to.
export const stopStars = (stop) => stop.ids || (stop.trace ? starsIn(stop.trace) : [stop.path.at(-1)]);
export const stopDirection = (stop) => middleOf(stopStars(stop).map(directionOf));
// Whether it is reached from the stop before, rather than on its own.
export const followsPath = (stop) => !!stop.path && stop.led;

// Minutes until some of it is too low to see well.
function minutesLeft(stop) {
  const list = stopStars(stop)
    .filter((id) => id !== SOUTH_POLE)
    .map(star);
  for (let t = 0; t <= 360; t += 10) if (list.some((s) => altitudeLater(s, t) < 10)) return t;
  return Infinity;
}

// Follow-on stops stay behind the pattern they start from. Whatever sets first comes first.
// Each stop gets `led` (it follows from another) and `left` (minutes until it is too low).
export function planTour() {
  const up = new Map();
  for (const stop of tourStops) {
    const lowest = stop.trace ? 11 : 9;
    if (!stopStars(stop).every((id) => altitudeOf(directionOf(id)) >= lowest)) continue;
    const led = up.has(stop.after);
    if (stop.after && !led && !stop.alone) continue;
    up.set(stop.key, { ...stop, led, left: minutesLeft(stop) });
  }
  const chains = [];
  for (const stop of up.values()) {
    const chain = stop.led && chains.find((list) => list.some((s) => s.key === stop.after));
    if (chain) chain.push(stop);
    else chains.push([stop]);
  }
  const urgency = ([first]) => (first.left < 150 ? first.left : 999);
  return chains
    .sort((a, b) => urgency(a) - urgency(b))
    .flat()
    .slice(0, 9);
}

// Which way to travel from a to b, as it looks with your head upright.
export function wayBetween(a, b) {
  const { right, up } = levelAxes(azimuthOf(a), altitudeOf(a)),
    angle = wrap(atan2(dot(b, right), dot(b, up)) / DEG);
  return [
    'straight up',
    'up and to the right',
    'to the right',
    'down and to the right',
    'straight down',
    'down and to the left',
    'to the left',
    'up and to the left',
  ][Math.round(angle / 45) % 8];
}

// Where to look, in fists above the horizon.
export function whereIs(direction) {
  const altitude = altitudeOf(direction);
  if (altitude > 74) return 'Look almost straight up.';
  const fists = Math.round(altitude / 5) / 2,
    count = ['', 'one', 'two', 'three', 'four', 'five', 'six', 'seven'][Math.floor(fists)];
  let height = 'half a fist';
  if (count) height = `${count}${fists % 1 ? ' and a half fists' : fists === 1 ? ' fist' : ' fists'}`;
  return `Face ${windName(azimuthOf(direction))} and look ${height} above the horizon.`;
}
