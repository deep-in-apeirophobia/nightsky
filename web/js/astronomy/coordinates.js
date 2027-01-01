// From right ascension and declination to a direction in the local sky.
// Geometry after the US Naval Observatory: https://aa.usno.navy.mil/faq/alt_az

import { DEG, acos, asin, clamp, cos, sin, wrap } from '../lib/math.js';
import { DAY } from '../lib/time.js';

// Days since noon on 1 January 2000, the epoch these formulas count from.
export const daysSince2000 = (time) => time / DAY - 10957.5;
// How far the sky turns in a day of 24 hours, in degrees.
export const TURN_PER_DAY = 360.98564736629;

// The right ascension that is due south (or north) now.
export const siderealAt = (time, lon) => wrap(280.46061837 + TURN_PER_DAY * daysSince2000(time) + lon);

// What is needed to place things in the sky from one spot.
export const observer = (lat, sidereal) => ({
  sidereal,
  sinLat: sin(lat * DEG),
  cosLat: cos(lat * DEG),
});

// As [east, north, up]. Declination comes as its sine and cosine, which are worked out once per star.
export function toHorizon({ ra, sinDec, cosDec }, { sidereal, sinLat, cosLat }) {
  const hour = (sidereal - ra) * DEG,
    k = cosDec * cos(hour);
  return [-cosDec * sin(hour), cosLat * sinDec - sinLat * k, clamp(sinLat * sinDec + cosLat * k, -1, 1)];
}

// The altitude alone, from declination in degrees.
export function altitudeAt(ra, dec, { lat, lon }, time) {
  const hour = (280.46061837 + TURN_PER_DAY * daysSince2000(time) + lon - ra) * DEG;
  return asin(sin(lat * DEG) * sin(dec * DEG) + cos(lat * DEG) * cos(dec * DEG) * cos(hour)) / DEG;
}

// The angle between two stars, in degrees.
export const separation = (a, b) =>
  acos(clamp(a.sinDec * b.sinDec + a.cosDec * b.cosDec * cos((a.ra - b.ra) * DEG), -1, 1)) / DEG;

const eighth = (azimuth) => Math.round(azimuth / 45) % 8;
export const directionName = (azimuth) => ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'][eighth(azimuth)];
export const windName = (azimuth) =>
  ['north', 'northeast', 'east', 'southeast', 'south', 'southwest', 'west', 'northwest'][eighth(azimuth)];
