import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const html = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');
const part = (a, b) => html.slice(html.indexOf(a), html.indexOf(b, html.indexOf(a)));
const { sky, figure, siriusTimes, beltRule } = runInNewContext(
  part('const D = Math.PI', 'const cities =') +
    'let place, base, offset = 0, northPole, southPole;' +
    part('const stamp =', '// Stereographic view') +
    'const belt = [25930, 26311, 26727], bowl = patterns[0][1].slice(0, 7);' +
    part('const dot3', 'let shownAz') +
    part('const tourStops', 'let tour = null') +
    part('function figure(kind', '\nnav.innerHTML') +
    `({ figure, siriusTimes, beltRule, sky(lat, lon, time) {
      place = ['Test', lat, lon, 0];
      base = Date.parse(time);
      coords();
      return { plan: planTour(), spot, whereIs, wayBetween, altitudeLater, star, minutesToDark: minutesToDark(base), sunAltitude };
    }})`,
  {},
);
const keys = ({ plan }) => Array.from(plan, (s) => s.key);

test('the tour fits the hemisphere and keeps follow-on stops behind their start', () => {
  const chicago = keys(sky(41.88, -87.63, '2026-01-16T03:00:00Z'));
  assert.ok(chicago.includes('belt') && chicago.includes('polaris'));
  assert.equal(chicago.indexOf('sirius'), chicago.indexOf('belt') + 1);
  assert.ok(!chicago.includes('cross') && !chicago.includes('south'));
  const sydney = keys(sky(-33.87, 151.21, '2026-05-16T11:00:00Z'));
  assert.equal(sydney.indexOf('south'), sydney.indexOf('cross') + 1);
  for (const key of ['dipper', 'polaris', 'little']) assert.ok(!sydney.includes(key));
});

test('every stop is above the horizon, wherever and whenever', () => {
  for (const lat of [-80, -34, 0, 28, 42, 65, 89])
    for (let hour = 0; hour < 24; hour += 3) {
      const now = sky(lat, 20, `2026-10-03T${String(hour).padStart(2, '0')}:00:00Z`);
      assert.ok(now.plan.length <= 9);
      for (const stop of now.plan) {
        const target = now.spot(stop.path ? stop.path.at(-1) : stop.trace[0][0]);
        assert.ok(target[2] > 0.15, stop.key);
        assert.ok(!/undefined|NaN/.test(stop.look('x') + stop.check + now.whereIs(target)));
      }
    }
});

test('patterns about to set come first', () => {
  const { plan } = sky(41.88, -87.63, '2026-03-30T02:00:00Z');
  const first = plan.filter((s) => !s.led).map((s) => s.left);
  assert.ok(first[0] < 150);
  assert.equal(first[0], Math.min(...first));
});

test('the way off the belt follows the local sky', () => {
  // Orion faces south and upright from Chicago, and north and upside down from Sydney.
  const north = sky(41.88, -87.63, '2026-01-16T04:30:00Z');
  assert.match(north.wayBetween(north.spot(26727), north.spot(32349)), /left/);
  const south = sky(-33.87, 151.21, '2026-01-16T12:00:00Z');
  assert.match(south.wayBetween(south.spot(26727), south.spot(32349)), /right/);
});

test('the end of the belt the guide names leads to Sirius all night', () => {
  for (const lat of [-50, -34, -26, 26, 35, 42, 55, 62])
    for (let minute = 0; minute < 1440; minute += 20) {
      const now = sky(lat, 0, new Date(Date.UTC(2026, 0, 16, 0, minute)).toISOString());
      if (now.star(26727).alt < 5 || now.star(32349).alt < 5) continue;
      const way = now.wayBetween(now.spot(26727), now.spot(32349));
      assert.match(beltRule(lat), lat > 0 ? /lower end.*left/ : /upper end.*right/);
      assert.match(way, lat > 0 ? /down|to the left$/ : /up|to the right$/, `${lat} ${minute} ${way}`);
    }
});

test('the guide gives a dark time when Sirius is up', () => {
  const chicago = ['Chicago', 41.88, -87.63, -6];
  const said = siriusTimes(chicago, Date.parse('2026-01-15T18:00:00Z'));
  const [, hour, minute] = said.match(/between about (\d\d):(\d\d)/);
  const start = sky(41.88, -87.63, new Date(Date.UTC(2026, 0, 16, +hour - 18, +minute)).toISOString());
  assert.ok(start.star(32349).alt >= 9.9 && start.star(32349).alt < 13, said);
  assert.match(siriusTimes(chicago, Date.parse('2026-01-16T04:00:00Z')), /up now/);
  assert.match(siriusTimes(chicago, Date.parse('2026-06-20T18:00:00Z')), /doesn’t get high enough/);
});

test('the Sun and later altitudes agree with the chart', () => {
  const noon = sky(0, 0, '2026-03-20T12:07:00Z');
  assert.ok(noon.sunAltitude(Date.parse('2026-03-20T12:07:00Z')) > 88);
  assert.ok(noon.minutesToDark > 300 && noon.minutesToDark < 460);
  assert.equal(sky(78, 15, '2026-06-21T00:00:00Z').minutesToDark, -1);
  assert.equal(sky(41.88, -87.63, '2026-01-16T04:00:00Z').minutesToDark, 0);
  const predicted = sky(41.88, -87.63, '2026-01-16T04:00:00Z');
  const later = predicted.altitudeLater(predicted.star(32349), 90);
  assert.ok(Math.abs(sky(41.88, -87.63, '2026-01-16T05:30:00Z').star(32349).alt - later) < 0.01);
});

test('guide charts draw without gaps in the data', () => {
  for (const kind of ['dippers', 'belt', 'cross']) assert.ok(!/NaN|undefined/.test(figure(kind) + figure(kind, -34)));
});
