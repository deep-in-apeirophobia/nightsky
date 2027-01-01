// The Moon's place, phase and comings and goings, worked out on the device.

import { daysSince2000, observer, siderealAt, toHorizon } from './coordinates.js';
import { EARTH_TILT, sunPosition } from './sun.js';
import { DEG, abs, acos, asin, atan2, clamp, cos, hypot, signedAngle, sin, wrap } from '../lib/math.js';
import { HOUR, MINUTE } from '../lib/time.js';

// The largest terms of Meeus's lunar theory (Astronomical Algorithms, ch. 47), good to about 0.1°.
// Each row starts with the multiples of D, M, M′ and F that make up its angle: the Moon's elongation,
// the Sun's and the Moon's anomalies, and the Moon's distance from its node.

// … then longitude in 1e-6° and distance in metres
const longitudeTerms = [
  [0, 0, 1, 0, 6288774, -20905355],
  [2, 0, -1, 0, 1274027, -3699111],
  [2, 0, 0, 0, 658314, -2955968],
  [0, 0, 2, 0, 213618, -569925],
  [0, 1, 0, 0, -185116, 48888],
  [0, 0, 0, 2, -114332, -3149],
  [2, 0, -2, 0, 58793, 246158],
  [2, -1, -1, 0, 57066, -152138],
  [2, 0, 1, 0, 53322, -170733],
  [2, -1, 0, 0, 45758, -204586],
  [0, 1, -1, 0, -40923, -129620],
  [1, 0, 0, 0, -34720, 108743],
  [0, 1, 1, 0, -30383, 104755],
  [2, 0, 0, -2, 15327, 10321],
  [0, 0, 1, 2, -12528, 0],
  [0, 0, 1, -2, 10980, 79661],
  [4, 0, -1, 0, 10675, -34782],
  [0, 0, 3, 0, 10034, -23210],
  [4, 0, -2, 0, 8548, -21636],
  [2, 1, -1, 0, -7888, 24208],
  [2, 1, 0, 0, -6766, 30824],
  [1, 0, -1, 0, -5163, -8379],
  [1, 1, 0, 0, 4987, -16675],
  [2, -1, 1, 0, 4036, -12831],
  [2, 0, 2, 0, 3994, -10445],
];

// … then latitude in 1e-6°
const latitudeTerms = [
  [0, 0, 0, 1, 5128122],
  [0, 0, 1, 1, 280602],
  [0, 0, 1, -1, 277693],
  [2, 0, 0, -1, 173237],
  [2, 0, -1, 1, 55413],
  [2, 0, -1, -1, 46271],
  [2, 0, 0, 1, 32573],
  [0, 0, 2, 1, 17198],
  [2, 0, 1, -1, 9266],
  [0, 0, 2, -1, 8822],
  [2, -1, 0, -1, 8216],
  [2, 0, -2, -1, 4324],
  [2, 0, 1, 1, 4200],
];

const EARTH_RADIUS = 6378.14; // km
const MOON_RADIUS = 1737.4; // km
const SUN_DISTANCE = 1.496e8; // km

// Geocentric ecliptic longitude and latitude in degrees, distance in km.
export function moonOrbit(time) {
  const centuries = daysSince2000(time) / 36525,
    [d, m, mMoon, f] = [
      297.8501921 + 445267.1114034 * centuries,
      357.5291092 + 35999.0502909 * centuries,
      134.9633964 + 477198.8675055 * centuries,
      93.272095 + 483202.0175233 * centuries,
    ].map((angle) => wrap(angle) * DEG),
    angleOf = (row) => row[0] * d + row[1] * m + row[2] * mMoon + row[3] * f;
  let lon = 218.3164477 + 481267.88123421 * centuries,
    lat = 0,
    km = 385000.56;
  for (const row of longitudeTerms) {
    lon += (row[4] * sin(angleOf(row))) / 1e6;
    km += (row[5] * cos(angleOf(row))) / 1000;
  }
  for (const row of latitudeTerms) lat += (row[4] * sin(angleOf(row))) / 1e6;
  return { lon: wrap(lon), lat, km };
}

// The orbit, with how much of the Moon is lit and its phase longitude: 0° new, 90° first quarter,
// 180° full.
export function moonLight(time) {
  const orbit = moonOrbit(time),
    sun = sunPosition(time),
    // Elongation from the Sun, then the phase angle at the Moon.
    apart = acos(clamp(cos(orbit.lat * DEG) * cos((orbit.lon - sun.lon) * DEG), -1, 1)),
    angle = atan2(SUN_DISTANCE * sin(apart), orbit.km - SUN_DISTANCE * cos(apart)),
    phase = wrap(orbit.lon - sun.lon);
  return { ...orbit, sun, phase, lit: (1 + cos(angle)) / 2, waxing: phase < 180 };
}

// Seen from the ground, not Earth's centre: the Moon is close enough to shift by up to a degree.
// The stars are plotted at their J2000 places, so by default the Moon is moved back to that frame
// too (precession, about 50″ of longitude a year) to sit right among them. Pass `ofDate` for the
// true sky, as rise and set times need. `turn` turns the sky further, for the chart's sweeps.
export function moonAt(time, place, { ofDate = false, turn = 0 } = {}) {
  const light = moonLight(time),
    precession = ofDate ? 0 : (1.3969713 * daysSince2000(time)) / 36525,
    lon = (light.lon - precession) * DEG,
    lat = light.lat * DEG,
    tilt = EARTH_TILT * DEG,
    far = light.km / EARTH_RADIUS,
    here = observer(place.lat, siderealAt(time, place.lon) + turn),
    { sidereal, sinLat, cosLat } = here,
    // From the observer to the Moon along the equator's axes, in Earth radii.
    [x, y, z] = [
      far * cos(lat) * cos(lon) - cosLat * cos(sidereal * DEG),
      far * (cos(lat) * sin(lon) * cos(tilt) - sin(lat) * sin(tilt)) - cosLat * sin(sidereal * DEG),
      far * (cos(lat) * sin(lon) * sin(tilt) + sin(lat) * cos(tilt)) - sinLat,
    ],
    near = hypot(x, y, z),
    ra = wrap(atan2(y, x) / DEG),
    dec = asin(z / near) / DEG,
    spot = { ra, dec, cosDec: cos(dec * DEG), sinDec: sin(dec * DEG) },
    direction = toHorizon(spot, here),
    { sun } = light;
  return {
    ...light,
    ...spot,
    direction,
    alt: asin(direction[2]) / DEG,
    az: wrap(atan2(direction[0], direction[1]) / DEG),
    size: asin(MOON_RADIUS / (near * EARTH_RADIUS)) / DEG,
    sun: toHorizon({ ra: sun.ra, cosDec: cos(sun.dec * DEG), sinDec: sin(sun.dec * DEG) }, here),
  };
}

const toMinute = (time) => Math.round(time / MINUTE) * MINUTE;
const phaseNames = ['New Moon', 'First quarter', 'Full Moon', 'Last quarter'];

// The next new, first quarter, full and last quarter Moons, to within a few minutes of the published
// times. `kind` is the place in that order.
export function moonPhases(from, count) {
  const list = [];
  let t = from;
  while (list.length < count) {
    const kind = (Math.floor(moonLight(t).phase / 90) + 1) % 4,
      isBefore = (time) => signedAngle(moonLight(time).phase - kind * 90) < 0;
    // Step until it has passed, then halve the gap down to a second, so every list agrees on the minute.
    let before = t,
      after = t + 6 * HOUR;
    while (isBefore(after)) [before, after] = [after, after + 6 * HOUR];
    while (after - before > 1000) {
      const middle = (before + after) / 2;
      if (isBefore(middle)) before = middle;
      else after = middle;
    }
    // Rounded to the minute here, so the day it falls on and the clock shown always agree.
    list.push({ kind, name: phaseNames[kind], time: toMinute(after) });
    t = after + HOUR;
  }
  return list;
}

// How high the top of the disc is above a flat horizon, allowing for refraction. It rises and sets at 0.
export function moonTop(time, place) {
  const { alt, size } = moonAt(time, place, { ofDate: true });
  return alt + size + 0.5667;
}

// Moonrise and moonset from one time to another, as a list of { rise, time }.
export function moonRiseSet(from, to, place) {
  const step = 10 * MINUTE,
    list = [];
  // Times are rounded to the minute, so look half a minute past each end and keep what rounds inside.
  let t0 = from - MINUTE / 2,
    h0 = moonTop(t0, place);
  for (let t = t0 + step; t0 < to + MINUTE / 2; t += step) {
    const h = moonTop(t, place);
    if (h0 < 0 !== h < 0) {
      const time = toMinute(t0 + ((t - t0) * h0) / (h0 - h));
      if (time >= from && time < to) list.push({ rise: h > 0, time });
    }
    [t0, h0] = [t, h];
  }
  return list;
}

// Crescent or gibbous, for the days between the main phases.
export const moonShape = (lit, waxing) =>
  `${waxing ? 'Waxing' : 'Waning'} ${lit < 0.5 ? 'crescent' : 'gibbous'}`;

export function phaseName({ lit, waxing }) {
  if (lit < 0.03) return 'New Moon';
  if (lit > 0.97) return 'Full Moon';
  if (abs(lit - 0.5) < 0.04) return waxing ? 'First quarter' : 'Last quarter';
  return moonShape(lit, waxing);
}

export function moonAge(phase) {
  const days = Math.round((phase / 360) * 29.53);
  if ((phase / 360) * 29.53 < 1) return 'under a day old';
  return `${days} ${days === 1 ? 'day' : 'days'} old`;
}
