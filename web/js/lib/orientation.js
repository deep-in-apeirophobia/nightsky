// Which way a view faces, as three directions: forward, right and up.

import { DEG, cos, max, sin } from './math.js';
import { cross, horizonVector, unit } from './vectors.js';

// Facing a point on the sky, with the horizon level.
export function levelAxes(azimuth, altitude) {
  const forward = horizonVector(azimuth, altitude),
    right = [cos(azimuth * DEG), -sin(azimuth * DEG), 0];
  return { forward, right, up: cross(right, forward) };
}

// Out through the back of a phone, from its orientation angles and how far its screen is rotated.
export function phoneAxes(alpha, beta, gamma, screenAngle) {
  const a = alpha * DEG,
    b = beta * DEG,
    g = gamma * DEG,
    r = screenAngle * DEG;
  const x = [
    cos(a) * cos(g) - sin(a) * sin(b) * sin(g),
    sin(a) * cos(g) + cos(a) * sin(b) * sin(g),
    -cos(b) * sin(g),
  ];
  const y = [-sin(a) * cos(b), cos(a) * cos(b), sin(b)];
  const forward = [
    -cos(a) * sin(g) - sin(a) * sin(b) * cos(g),
    -sin(a) * sin(g) + cos(a) * sin(b) * cos(g),
    -cos(b) * cos(g),
  ];
  const right = x.map((v, i) => cos(r) * v - sin(r) * y[i]);
  return { forward, right, up: cross(right, forward) };
}

function toQuaternion({ right: r, forward: f, up: u }) {
  const root = (x) => 2 * Math.sqrt(max(0, 1 + x));
  let s;
  if (r[0] + f[1] + u[2] > 0) {
    s = root(r[0] + f[1] + u[2]);
    return [s / 4, (f[2] - u[1]) / s, (u[0] - r[2]) / s, (r[1] - f[0]) / s];
  }
  if (r[0] > f[1] && r[0] > u[2]) {
    s = root(r[0] - f[1] - u[2]);
    return [(f[2] - u[1]) / s, s / 4, (f[0] + r[1]) / s, (u[0] + r[2]) / s];
  }
  if (f[1] > u[2]) {
    s = root(f[1] - r[0] - u[2]);
    return [(u[0] - r[2]) / s, (f[0] + r[1]) / s, s / 4, (u[1] + f[2]) / s];
  }
  s = root(u[2] - r[0] - f[1]);
  return [(r[1] - f[0]) / s, (u[0] + r[2]) / s, (u[1] + f[2]) / s, s / 4];
}

// Part of the way `k` (0–1) from one view to another. They blend as quaternions, so crossing north
// or the zenith never spins the map.
export function turnAxes(from, to, k) {
  const a = toQuaternion(from),
    b = toQuaternion(to),
    side = a.reduce((sum, v, i) => sum + v * b[i], 0) < 0 ? -1 : 1,
    [w, x, y, z] = unit(a.map((v, i) => v + (side * b[i] - v) * k));
  return {
    right: [1 - 2 * (y * y + z * z), 2 * (x * y + w * z), 2 * (x * z - w * y)],
    forward: [2 * (x * y - w * z), 1 - 2 * (x * x + z * z), 2 * (y * z + w * x)],
    up: [2 * (x * z + w * y), 2 * (y * z - w * x), 1 - 2 * (x * x + y * y)],
  };
}
