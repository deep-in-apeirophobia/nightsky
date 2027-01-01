import { altitudeAt, daysSince2000 } from './coordinates.js';
import { DEG, asin, atan2, cos, sin, wrap } from '../lib/math.js';
import { MINUTE } from '../lib/time.js';

export const EARTH_TILT = 23.439; // degrees

// The Sun's ecliptic longitude and its place on the sky, to about 0.01°.
export function sunPosition(time) {
  const days = daysSince2000(time),
    anomaly = (357.528 + 0.9856003 * days) * DEG,
    lon = (280.46 + 0.9856474 * days + 1.915 * sin(anomaly) + 0.02 * sin(2 * anomaly)) * DEG,
    tilt = EARTH_TILT * DEG;
  return {
    lon: wrap(lon / DEG),
    ra: wrap(atan2(cos(tilt) * sin(lon), cos(lon)) / DEG),
    dec: asin(sin(tilt) * sin(lon)) / DEG,
  };
}
export function sunAltitude(time, place) {
  const { ra, dec } = sunPosition(time);
  return altitudeAt(ra, dec, place, time);
}

// Minutes until it is dark enough for stars. 0 means now, -1 means it stays light for the next day.
export function minutesToDark(now, place) {
  if (sunAltitude(now, place) < -7) return 0;
  for (let t = 10; t <= 1440; t += 10) if (sunAltitude(now + t * MINUTE, place) < -10) return t;
  return -1;
}
