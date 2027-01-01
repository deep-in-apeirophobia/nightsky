import test from 'node:test';
import assert from 'node:assert/strict';
import { separation } from '../web/js/astronomy/coordinates.js';
import { moonAt, moonOrbit, moonPhases, moonRiseSet, phaseName } from '../web/js/astronomy/moon.js';
import { moon } from '../web/js/astronomy/stars.js';
import { sunAltitude } from '../web/js/astronomy/sun.js';
import { hills } from '../web/js/draw/hills.js';
import { moonNight, nextRiseSetText, riseSetText } from '../web/js/features/moon-facts.js';
import { clockAt, dayStart } from '../web/js/sky/time.js';
import { chart, view } from '../web/js/state.js';
import { setSky } from './sky.mjs';

function moonFrom(lat, lon, time) {
  setSky(lat, lon, time);
  return { ...moon };
}

test('the orbit matches Meeus example 47.a', () => {
  // 1992 April 12, 0h dynamical time: λ 133.1627°, β −3.2291°, 368 410 km.
  const { lon, lat, km } = moonOrbit(Date.parse('1992-04-12T00:00:00Z') - 59000);
  assert.ok(Math.abs(lon - 133.1627) < 0.05, lon);
  assert.ok(Math.abs(lat + 3.2291) < 0.02, lat);
  assert.ok(Math.abs(km - 368410) < 300, km);
});

test('phases land on the published dates', () => {
  const at = (time) => moonFrom(40, 0, time);
  const full = at('2026-01-03T10:03:00Z'),
    fresh = at('2026-01-18T19:52:00Z'),
    first = at('2026-01-26T04:47:00Z');
  assert.ok(full.lit > 0.99);
  assert.ok(fresh.lit < 0.01);
  assert.ok(Math.abs(first.lit - 0.5) < 0.02 && first.waxing);
  assert.equal(phaseName(full), 'Full Moon');
  assert.equal(phaseName(first), 'First quarter');
  const later = at('2026-01-07T00:00:00Z');
  assert.equal(phaseName(later), 'Waning gibbous');
});

test('parallax shifts the Moon by up to a degree, most near the horizon', () => {
  // Two observers 90° of longitude apart see the Moon at the same instant against different stars.
  const time = '2026-01-26T04:47:00Z',
    shifts = [];
  for (let lon = -180; lon < 180; lon += 15) {
    const here = moonFrom(0, lon, time);
    const centre = moonOrbit(Date.parse(time));
    if (here.alt > 0) shifts.push([here.alt, here]);
    assert.ok(here.size > 0.24 && here.size < 0.28);
    assert.ok(Number.isFinite(here.alt + here.az + here.direction[0] + here.sun[0]));
    assert.ok(Math.abs(Math.hypot(...here.direction) - 1) < 1e-9);
    assert.ok(centre.km > 356000 && centre.km < 407000);
  }
  const low = shifts.reduce((a, b) => (a[0] < b[0] ? a : b))[1],
    high = shifts.reduce((a, b) => (a[0] > b[0] ? a : b))[1];
  const gap = separation(low, high);
  assert.ok(gap > 0.6 && gap < 1.1, gap);
});

test('the main phases fall within 15 minutes of the published times', () => {
  const published = [
    ['Full Moon', '2026-01-03T10:03Z'],
    ['Last quarter', '2026-01-10T15:48Z'],
    ['New Moon', '2026-01-18T19:52Z'],
    ['First quarter', '2026-01-26T04:47Z'],
    ['Full Moon', '2026-02-01T22:09Z'],
  ];
  const found = moonPhases(Date.parse('2026-01-01T00:00Z'), 5);
  found.forEach((p, i) => {
    assert.equal(p.name, published[i][0]);
    const off = Math.abs(p.time - Date.parse(published[i][1])) / 60000;
    assert.ok(off < 15, `${p.name} is ${off.toFixed(1)} minutes out`);
  });
});

test('moonrise and moonset alternate and drift later each day', () => {
  const place = { lat: 41.88, lon: -87.63 },
    from = Date.parse('2026-03-01T06:00Z'),
    events = moonRiseSet(from, from + 30 * 86400000, place);
  for (let i = 1; i < events.length; i++) assert.notEqual(events[i].rise, events[i - 1].rise);
  const rises = events.filter((e) => e.rise).map((e) => e.time),
    gaps = rises.slice(1).map((t, i) => (t - rises[i]) / 60000 - 1440);
  assert.ok(rises.length >= 27 && rises.length <= 30);
  const mean = gaps.reduce((a, b) => a + b) / gaps.length;
  assert.ok(mean > 35 && mean < 65, mean);
  // Halfway between a rise and the next set, the Moon is well up.
  const up = events.findIndex((e) => e.rise),
    middle = (events[up].time + events[up + 1].time) / 2;
  assert.ok(moonAt(middle, place).alt > 10);
});

test('the Moon is drawn in the same J2000 frame as the stars', () => {
  // Denver, 2026 April 25: the Moon passes about 0.36° from Regulus (J2000 RA 152.093°, Dec 11.967°),
  // a near miss that comes out as a central occultation if the Moon is left in the frame of the date.
  const time = Date.parse('2026-04-25T23:30:00Z'),
    place = { lat: 39.74, lon: -104.99 },
    dec = (11.967 * Math.PI) / 180,
    regulus = { ra: 152.093, cosDec: Math.cos(dec), sinDec: Math.sin(dec) },
    gap = separation(moonAt(time, place), regulus);
  assert.ok(gap > 0.25 && gap < 0.5, gap);
  // Precession has moved the sky about 0.37° along the ecliptic since 2000.
  const drift = separation(moonAt(time, place), moonAt(time, place, { ofDate: true }));
  assert.ok(drift > 0.3 && drift < 0.42, drift);
});

// The Moon panel's text and choice of night.

const at = (name, lat, lon, zone) => (chart.place = { name, lat, lon, zone });

// Level ground all round, so that the results depend on the Moon alone.
function flattenHills(degrees) {
  for (const { heights } of hills) heights.fill(degrees / view.relief);
}
flattenHills(0);

test('far north, a day says whether the Moon is up or down all of it', () => {
  at('Custom', 69.65, 18.96, 1);
  const day = (date) => dayStart(Date.parse(date + 'T12:00:00Z'));
  assert.deepEqual(riseSetText(day('2026-12-23')), [['Moonrise and set', 'Up all day']]);
  assert.deepEqual(riseSetText(day('2026-06-28')), [['Moonrise and set', 'Down all day']]);
  // And on that day there is nothing to show.
  assert.ok(moonNight(day('2026-06-28')).alt <= 0);
  assert.ok(moonNight(day('2026-12-23')).alt > 0);
});

test('tonight lists the next moonset before the next moonrise when it comes first', () => {
  // Chicago, 2026 December 19, 20:00 local: the Moon is up and sets after midnight.
  at('Chicago', 41.88, -87.63, -6);
  const rows = nextRiseSetText(Date.parse('2026-12-20T02:00:00Z'));
  assert.equal(rows[0][0], 'Next moonset');
  assert.match(rows[0][1], /^Tomorrow, 0[23]:\d\d$/);
  assert.equal(rows[1][0], 'Next moonrise');
  assert.match(rows[1][1], /^Tomorrow, 1[23]:\d\d$/);
});

test('times round to the nearest minute', () => {
  at('Test', 0, 0, 0);
  assert.equal(clockAt(Date.parse('2026-01-01T12:40:31Z')), '12:41');
  assert.equal(clockAt(Date.parse('2026-01-01T12:40:29Z')), '12:40');
});

test('a Moon just clear of the hills after dark beats a high one in daylight', () => {
  // Sydney, 2026 January 21: a thin crescent, about 9° up when the sky gets dark and set by 21:40.
  at('Sydney', -33.87, 151.21, 11);
  const day = dayStart(Date.parse('2026-01-21T02:00:00Z'));
  // Hills 5° high leave it a few degrees clear after dark.
  flattenHills(5);
  const night = moonNight(day);
  assert.ok(night.alt > 0 && night.alt < 5, night.alt);
  assert.ok(sunAltitude(night.time, chart.place) < -8);
  // Compass mode lowers the hills, but the buttons judge them at the height they return to.
  view.relief = 0.4;
  assert.ok(Math.abs(moonNight(day).alt - night.alt) < 1e-9);
  view.relief = 1.6;
  flattenHills(0);
});

test('an event in the last half minute of a day belongs to the next one', () => {
  // Tokyo: the Moon sets about 23:59:58 on 2026 December 17, which rounds to midnight.
  at('Tokyo', 35.68, 139.69, 9);
  const day = dayStart(Date.parse('2026-12-17T03:00:00Z'));
  const today = JSON.stringify(riseSetText(day)),
    tomorrow = JSON.stringify(riseSetText(day + 86400000));
  assert.ok(!today.includes('00:00'), today);
  assert.ok(tomorrow.includes('"Moonset","00:00"'), tomorrow);
});
