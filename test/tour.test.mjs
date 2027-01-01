import test from 'node:test';
import assert from 'node:assert/strict';
import { star } from '../web/js/astronomy/stars.js';
import { minutesToDark, sunAltitude } from '../web/js/astronomy/sun.js';
import { ALNITAK, SIRIUS } from '../web/js/data/star-ids.js';
import { drawFigure } from '../web/js/features/figure.js';
import { beltRule, siriusTimes } from '../web/js/features/sirius.js';
import { planTour, wayBetween, whereIs } from '../web/js/features/tour-plan.js';
import { directionOf } from '../web/js/sky/projection.js';
import { altitudeLater } from '../web/js/sky/time.js';
import { setSky } from './sky.mjs';

function planAt(lat, lon, time) {
  setSky(lat, lon, time);
  return planTour();
}
const wayToSirius = () => wayBetween(directionOf(ALNITAK), directionOf(SIRIUS));
const keys = (plan) => plan.map((stop) => stop.key);

test('the tour fits the hemisphere and keeps follow-on stops behind their start', () => {
  const chicago = keys(planAt(41.88, -87.63, '2026-01-16T03:00:00Z'));
  assert.ok(chicago.includes('belt') && chicago.includes('polaris'));
  assert.equal(chicago.indexOf('sirius'), chicago.indexOf('belt') + 1);
  assert.ok(!chicago.includes('cross') && !chicago.includes('south'));
  const sydney = keys(planAt(-33.87, 151.21, '2026-05-16T11:00:00Z'));
  assert.equal(sydney.indexOf('south'), sydney.indexOf('cross') + 1);
  for (const key of ['dipper', 'polaris', 'little']) assert.ok(!sydney.includes(key));
});

test('every stop is above the horizon, wherever and whenever', () => {
  for (const lat of [-80, -34, 0, 28, 42, 65, 89])
    for (let hour = 0; hour < 24; hour += 3) {
      const plan = planAt(lat, 20, `2026-10-03T${String(hour).padStart(2, '0')}:00:00Z`);
      assert.ok(plan.length <= 9);
      for (const stop of plan) {
        const target = directionOf(stop.path ? stop.path.at(-1) : stop.trace[0][0]);
        assert.ok(target[2] > 0.15, stop.key);
        assert.ok(!/undefined|NaN/.test(stop.look('x') + stop.check + whereIs(target)));
      }
    }
});

test('patterns about to set come first', () => {
  const plan = planAt(41.88, -87.63, '2026-03-30T02:00:00Z');
  const first = plan.filter((s) => !s.led).map((s) => s.left);
  assert.ok(first[0] < 150);
  assert.equal(first[0], Math.min(...first));
});

test('the way off the belt follows the local sky', () => {
  // Orion faces south and upright from Chicago, and north and upside down from Sydney.
  setSky(41.88, -87.63, '2026-01-16T04:30:00Z');
  assert.match(wayToSirius(), /left/);
  setSky(-33.87, 151.21, '2026-01-16T12:00:00Z');
  assert.match(wayToSirius(), /right/);
});

test('the end of the belt the guide names leads to Sirius all night', () => {
  for (const lat of [-50, -34, -26, 26, 35, 42, 55, 62])
    for (let minute = 0; minute < 1440; minute += 20) {
      setSky(lat, 0, Date.UTC(2026, 0, 16, 0, minute));
      if (star(ALNITAK).alt < 5 || star(SIRIUS).alt < 5) continue;
      const way = wayToSirius();
      assert.match(beltRule(lat), lat > 0 ? /lower end.*left/ : /upper end.*right/);
      assert.match(way, lat > 0 ? /down|to the left$/ : /up|to the right$/, `${lat} ${minute} ${way}`);
    }
});

test('the guide gives a dark time when Sirius is up', () => {
  const chicago = { name: 'Chicago', lat: 41.88, lon: -87.63, zone: -6 };
  const said = siriusTimes(chicago, Date.parse('2026-01-15T18:00:00Z'));
  const [, hour, minute] = said.match(/between about (\d\d):(\d\d)/);
  setSky(41.88, -87.63, Date.UTC(2026, 0, 16, +hour - 18, +minute));
  assert.ok(star(SIRIUS).alt >= 9.9 && star(SIRIUS).alt < 13, said);
  assert.match(siriusTimes(chicago, Date.parse('2026-01-16T04:00:00Z')), /up now/);
  assert.match(siriusTimes(chicago, Date.parse('2026-06-20T18:00:00Z')), /doesn’t get high enough/);
});

test('the Sun and later altitudes agree with the chart', () => {
  const equator = { lat: 0, lon: 0 },
    chicago = { lat: 41.88, lon: -87.63 },
    noon = Date.parse('2026-03-20T12:07:00Z');
  assert.ok(sunAltitude(noon, equator) > 88);
  assert.ok(minutesToDark(noon, equator) > 300 && minutesToDark(noon, equator) < 460);
  assert.equal(minutesToDark(Date.parse('2026-06-21T00:00:00Z'), { lat: 78, lon: 15 }), -1);
  assert.equal(minutesToDark(Date.parse('2026-01-16T04:00:00Z'), chicago), 0);
  setSky(chicago.lat, chicago.lon, '2026-01-16T04:00:00Z');
  const later = altitudeLater(star(SIRIUS), 90);
  setSky(chicago.lat, chicago.lon, '2026-01-16T05:30:00Z');
  assert.ok(Math.abs(star(SIRIUS).alt - later) < 0.01);
});

test('guide charts draw without gaps in the data', () => {
  for (const kind of ['dippers', 'belt', 'cross'])
    assert.ok(!/NaN|undefined/.test(drawFigure(kind) + drawFigure(kind, -34)));
});
