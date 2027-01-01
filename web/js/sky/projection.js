// From a direction in the sky to a point on the screen: a stereographic view through `view.pose`.

import { star } from '../astronomy/stars.js';
import { SOUTH_POLE } from '../data/star-ids.js';
import { max } from '../lib/math.js';
import { dot, horizonVector } from '../lib/vectors.js';
import { chart, view } from '../state.js';

export function project(direction) {
  const { forward, right, up } = view.pose,
    f = (2 * view.focal) / max(0.003, 1 + dot(forward, direction));
  return [view.w / 2 + dot(right, direction) * f, view.cy - dot(up, direction) * f];
}

export const projectAngles = (azimuth, altitude) => project(horizonVector(azimuth, altitude));
export const projectStar = (s) => project(s.direction);

// Where a star is, or the south pole, which has none.
export const directionOf = (id) =>
  id === SOUTH_POLE ? horizonVector(180, -chart.place.lat) : star(id).direction;
