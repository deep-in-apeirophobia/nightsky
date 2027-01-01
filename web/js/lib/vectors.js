// Directions as unit vectors: [east, north, up] from where you stand.

import { DEG, acos, asin, atan2, clamp, cos, hypot, sin, wrap } from './math.js';

export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a, b) => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];

export function unit(v) {
  const length = hypot(...v);
  return v.map((part) => part / length);
}

export function horizonVector(azimuth, altitude) {
  const h = altitude * DEG,
    a = azimuth * DEG;
  return [cos(h) * sin(a), cos(h) * cos(a), sin(h)];
}

export const azimuthOf = (v) => wrap(atan2(v[0], v[1]) / DEG);
export const altitudeOf = (v) => asin(clamp(v[2], -1, 1)) / DEG;
export const angleBetween = (a, b) => acos(clamp(dot(a, b), -1, 1)) / DEG;
export const middleOf = (list) => unit([0, 1, 2].map((i) => list.reduce((sum, v) => sum + v[i], 0)));
