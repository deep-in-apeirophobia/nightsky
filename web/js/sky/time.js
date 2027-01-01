// What the chart's place and time make of the sky.

import { observer, siderealAt, toHorizon } from '../astronomy/coordinates.js';
import { moonAt } from '../astronomy/moon.js';
import { moon, stars } from '../astronomy/stars.js';
import { DEG, asin, atan2, wrap } from '../lib/math.js';
import { DAY, HOUR, MINUTE, clockText, dateText } from '../lib/time.js';
import { chart } from '../state.js';

// A Date whose UTC fields read as local time at the chart's place.
export const localDate = (time = chart.time) => new Date(time + chart.place.zone * HOUR);
const siderealTime = () => siderealAt(chart.time, chart.place.lon) + chart.spin;

// Put every star and the Moon where they are now.
export function placeStars() {
  const here = observer(chart.place.lat, siderealTime());
  for (const s of stars) {
    s.direction = toHorizon(s, here);
    s.alt = asin(s.direction[2]) / DEG;
    s.az = wrap(atan2(s.direction[0], s.direction[1]) / DEG);
  }
  Object.assign(moon, moonAt(chart.time, chart.place, { turn: chart.spin }));
}

// Altitude some minutes from now, without moving the chart.
export function altitudeLater(s, minutes) {
  const here = observer(chart.place.lat, siderealTime() + minutes * 0.2506845);
  return asin(toHorizon(s, here)[2]) / DEG;
}

// Times at the chart's place, as text. To the nearest minute, as almanacs give them.
export const clockAt = (time) => clockText(localDate(time + MINUTE / 2));
export const dateAt = (time, format = { weekday: 'short', month: 'short', day: 'numeric' }) =>
  dateText(localDate(time), format);

// Local midnight that starts the day containing `time`.
export function dayStart(time) {
  const shift = chart.place.zone * HOUR;
  return Math.floor((time + shift) / DAY) * DAY - shift;
}

// How the place reads in a sentence.
export const placeName = ({ name } = chart.place) =>
  name === 'Custom' || name === 'My location' ? 'your place' : name;
