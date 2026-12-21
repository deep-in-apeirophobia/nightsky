import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const html = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');
const part = (a, b) => html.slice(html.indexOf(a), html.indexOf(b, html.indexOf(a)));
const { moonOrbit, moonPhase, moonPhases, moonRiseSet, moonAt, separation, sky } = runInNewContext(
  part('const D = Math.PI', 'const cities =') +
    'let place, base, offset = 0, northPole, southPole;' +
    part('const stamp =', '// Stereographic view') +
    part('const dot3', 'let shownAz') +
    `({ moonOrbit, moonPhase, moonPhases, moonRiseSet, moonAt, separation: (a, b) => acos(limit(a.v * b.v + a.u * b.u * cos((a.ra - b.ra) * D), -1, 1)) / D,
      sky(lat, lon, time) {
        place = ['Test', lat, lon, 0];
        base = Date.parse(time);
        coords();
        return { ...moon };
      } })`,
  {},
);

test('the orbit matches Meeus example 47.a', () => {
  // 1992 April 12, 0h dynamical time: λ 133.1627°, β −3.2291°, 368 410 km.
  const { lon, lat, km } = moonOrbit(Date.parse('1992-04-12T00:00:00Z') - 59000);
  assert.ok(Math.abs(lon - 133.1627) < 0.05, lon);
  assert.ok(Math.abs(lat + 3.2291) < 0.02, lat);
  assert.ok(Math.abs(km - 368410) < 300, km);
});

test('phases land on the published dates', () => {
  const at = (time) => sky(40, 0, time);
  const full = at('2026-01-03T10:03:00Z'),
    fresh = at('2026-01-18T19:52:00Z'),
    first = at('2026-01-26T04:47:00Z');
  assert.ok(full.lit > 0.99);
  assert.ok(fresh.lit < 0.01);
  assert.ok(Math.abs(first.lit - 0.5) < 0.02 && first.waxing);
  assert.equal(moonPhase(full.lit, full.waxing), 'Full Moon');
  assert.equal(moonPhase(first.lit, first.waxing), 'First quarter');
  const later = at('2026-01-07T00:00:00Z');
  assert.equal(moonPhase(later.lit, later.waxing), 'Waning gibbous');
});

test('parallax shifts the Moon by up to a degree, most near the horizon', () => {
  // Two observers 90° of longitude apart see the Moon at the same instant against different stars.
  const time = '2026-01-26T04:47:00Z',
    shifts = [];
  for (let lon = -180; lon < 180; lon += 15) {
    const here = sky(0, lon, time);
    const centre = moonOrbit(Date.parse(time));
    if (here.alt > 0) shifts.push([here.alt, here]);
    assert.ok(here.size > 0.24 && here.size < 0.28);
    assert.ok(Number.isFinite(here.alt + here.az + here.e[0] + here.sun[0]));
    assert.ok(Math.abs(Math.hypot(...here.e) - 1) < 1e-9);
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
  const site = ['Test', 41.88, -87.63, -6],
    from = Date.parse('2026-03-01T06:00Z'),
    events = moonRiseSet(from, from + 30 * 86400000, site);
  for (let i = 1; i < events.length; i++) assert.notEqual(events[i].rise, events[i - 1].rise);
  const rises = events.filter((e) => e.rise).map((e) => e.time),
    gaps = rises.slice(1).map((t, i) => (t - rises[i]) / 60000 - 1440);
  assert.ok(rises.length >= 27 && rises.length <= 30);
  const mean = gaps.reduce((a, b) => a + b) / gaps.length;
  assert.ok(mean > 35 && mean < 65, mean);
  // Halfway between a rise and the next set, the Moon is well up.
  const up = events.findIndex((e) => e.rise),
    middle = (events[up].time + events[up + 1].time) / 2;
  assert.ok(moonAt(middle, site).alt > 10);
});

test('the Moon is drawn in the same J2000 frame as the stars', () => {
  // Denver, 2026 April 25: the Moon passes about 0.36° from Regulus (J2000 RA 152.093°, Dec 11.967°),
  // a near miss that comes out as a central occultation if the Moon is left in the frame of the date.
  const time = Date.parse('2026-04-25T23:30:00Z'),
    site = ['Denver', 39.74, -104.99, -7],
    regulus = { ra: 152.093, u: Math.cos((11.967 * Math.PI) / 180), v: Math.sin((11.967 * Math.PI) / 180) },
    gap = separation(moonAt(time, site), regulus);
  assert.ok(gap > 0.25 && gap < 0.5, gap);
  // Precession has moved the sky about 0.37° along the ecliptic since 2000.
  const drift = separation(moonAt(time, site), moonAt(time, site, true));
  assert.ok(drift > 0.3 && drift < 0.42, drift);
});

// The Moon panel's helpers, on a flat horizon.
const panel = runInNewContext(
  part('const D = Math.PI', 'const cities =') +
    'let place, base = 0, offset = 0, northPole, southPole, relief = 1.6, hills = 0; const skyline = () => hills * relief / 1.6;' +
    part('const stamp =', '// Stereographic view') +
    part('const dot3', 'let shownAz') +
    part('function sunAltitude', 'function minutesToDark') +
    part('// The Moon panel', 'function moonTonight') +
    `({ riseSetText, nextRiseSetText, moonNight, clockAt, dayStart, sunAltitude, at(site) { place = site; },
      ground(height, lowered = 1.6) { hills = height; relief = lowered; } })`,
  {},
);

test('far north, a day says whether the Moon is up or down all of it', () => {
  const tromso = ['Custom', 69.65, 18.96, 1];
  panel.at(tromso);
  const day = (date) => panel.dayStart(Date.parse(date + 'T12:00:00Z'));
  // Arrays from another realm compare by value through JSON.
  assert.equal(JSON.stringify(panel.riseSetText(day('2026-12-23'))), '[["Moonrise and set","Up all day"]]');
  assert.equal(JSON.stringify(panel.riseSetText(day('2026-06-28'))), '[["Moonrise and set","Down all day"]]');
  // And on that day there is nothing to show.
  assert.ok(panel.moonNight(day('2026-06-28')).alt <= 0);
  assert.ok(panel.moonNight(day('2026-12-23')).alt > 0);
});

test('tonight lists the next moonset before the next moonrise when it comes first', () => {
  // Chicago, 2026 December 19, 20:00 local: the Moon is up and sets after midnight.
  panel.at(['Chicago', 41.88, -87.63, -6]);
  const rows = panel.nextRiseSetText(Date.parse('2026-12-20T02:00:00Z'));
  assert.equal(rows[0][0], 'Next moonset');
  assert.match(rows[0][1], /^Tomorrow, 0[23]:\d\d$/);
  assert.equal(rows[1][0], 'Next moonrise');
  assert.match(rows[1][1], /^Tomorrow, 1[23]:\d\d$/);
});

test('times round to the nearest minute', () => {
  panel.at(['Test', 0, 0, 0]);
  assert.equal(panel.clockAt(Date.parse('2026-01-01T12:40:31Z')), '12:41');
  assert.equal(panel.clockAt(Date.parse('2026-01-01T12:40:29Z')), '12:40');
});

test('a Moon just clear of the hills after dark beats a high one in daylight', () => {
  // Sydney, 2026 January 21: a thin crescent, about 9° up when the sky gets dark and set by 21:40.
  panel.at(['Sydney', -33.87, 151.21, 11]);
  const day = panel.dayStart(Date.parse('2026-01-21T02:00:00Z'));
  // Hills 5° high leave it a few degrees clear after dark.
  panel.ground(5);
  const night = panel.moonNight(day);
  assert.ok(night.alt > 0 && night.alt < 5, night.alt);
  assert.ok(panel.sunAltitude(night.time) < -8, panel.sunAltitude(night.time));
  // Compass mode lowers the hills, but the buttons judge them at the height they return to.
  panel.ground(5, 0.4);
  assert.equal(panel.moonNight(day).alt, night.alt);
  panel.ground(0);
});

test('an event in the last half minute of a day belongs to the next one', () => {
  // Tokyo: the Moon sets about 23:59:58 on 2026 December 17, which rounds to midnight.
  panel.at(['Tokyo', 35.68, 139.69, 9]);
  const day = panel.dayStart(Date.parse('2026-12-17T03:00:00Z'));
  const today = JSON.stringify(panel.riseSetText(day)),
    tomorrow = JSON.stringify(panel.riseSetText(day + 86400000));
  assert.ok(!today.includes('00:00'), today);
  assert.ok(tomorrow.includes('"Moonset","00:00"'), tomorrow);
});
