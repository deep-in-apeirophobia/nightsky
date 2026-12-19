import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const html = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');
const part = (a, b) => html.slice(html.indexOf(a), html.indexOf(b, html.indexOf(a)));
const { moonOrbit, moonPhase, separation, sky } = runInNewContext(
  part('const D = Math.PI', 'const cities =') +
    'let place, base, offset = 0, northPole, southPole;' +
    part('const stamp =', '// Stereographic view') +
    part('const dot3', 'let shownAz') +
    `({ moonOrbit, moonPhase, separation: (a, b) => acos(limit(a.v * b.v + a.u * b.u * cos((a.ra - b.ra) * D), -1, 1)) / D,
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
