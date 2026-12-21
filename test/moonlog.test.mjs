import test from 'node:test';
import assert from 'node:assert/strict';
import { moonAt, moonEquatorial, moonParallax, moonStamp, moonView, phaseIndex, PHASE_NAMES } from '../public/social/moon.js';
import { logSighting, phaseIcon, phaseOf, seenTonight, sightings, tally } from '../public/social/moonlog.js';
import { createStore, memoryBackend } from '../public/social/store.js';
import { push, pull } from '../public/social/sync.js';
import { NSID } from '../public/social/config.js';

const at = (text) => Date.parse(text);
const D = Math.PI / 180;

// JPL Horizons (ssd.jpl.nasa.gov), target 301, apparent and airless, fetched 2026-12-19.
const INSTANTS = ['2000-01-06T18:14Z', '2024-04-15T19:13Z', '2025-11-05T13:19Z', '2026-06-21T09:30Z', '2026-12-19T21:00Z'];
const GEOCENTRIC = [
  // RA and Dec in degrees, from the Earth's centre.
  [286.86711, -20.89591],
  [119.40078, 25.98887],
  [39.56897, 19.8967],
  [173.61497, 0.68525],
  [26.46114, 16.0136],
];
const FROM = [
  // Azimuth and altitude in degrees from the surface, where parallax moves the Moon by up to a degree.
  { name: 'Denver', lat: 39.74, lon: -104.99, sky: [[166.50569, 27.413075], [68.488601, 14.148184], [291.707038, 4.103768], [301.769828, -32.237644], [78.782815, 10.719795]] },
  { name: 'Sydney', lat: -33.87, lon: 151.21, sky: [[122.307135, -9.372388], [243.670063, -74.689962], [4.171375, 35.292122], [314.921456, 44.937913], [213.590563, -69.570821]] },
];
// Great-circle distance between two directions given as (longitude-like, latitude-like) degrees.
const apart = (a, b) =>
  Math.acos(Math.min(1, Math.sin(a[1] * D) * Math.sin(b[1] * D) + Math.cos(a[1] * D) * Math.cos(b[1] * D) * Math.cos((a[0] - b[0]) * D))) / D;

test('the Moon is where JPL puts it, from the centre of the Earth', () => {
  INSTANTS.forEach((when, i) => {
    const { ra, dec } = moonEquatorial(at(when));
    assert.ok(apart([ra * 15, dec], GEOCENTRIC[i]) < 0.3, `${when}: ${ra * 15}, ${dec}`);
  });
});

test('the Moon is where JPL puts it in the sky of both hemispheres', () => {
  for (const { name, lat, lon, sky } of FROM)
    INSTANTS.forEach((when, i) => {
      const moon = moonView(at(when), lat, lon);
      assert.ok(apart([moon.az, moon.alt], sky[i]) < 0.3, `${name} ${when}: az ${moon.az}, alt ${moon.alt}`);
      assert.equal(moon.name, moonAt(at(when)).name);
    });
  // Without parallax the Moon would sit most of a degree too high near the horizon.
  const low = moonView(at(INSTANTS[2]), 39.74, -104.99);
  assert.ok(moonParallax(at(INSTANTS[2])) > 0.89 && moonParallax(at(INSTANTS[2])) < 1.03);
  assert.ok(Math.abs(low.alt - 4.1) < 0.3);
});

test('the lit edge faces the Sun', () => {
  // A waxing crescent after sunset in Denver: Sun below the western horizon, Moon above it.
  const dusk = moonView(at('2026-12-14T00:30Z'), 39.74, -104.99);
  assert.ok(dusk.waxing && dusk.alt > 0 && dusk.sun.alt < 0 && dusk.sun.alt < dusk.alt);
  assert.ok(Math.abs(dusk.sun.az - 245) < 15, 'the Sun set in the southwest: ' + dusk.sun.az);
});

test('each phase name owns the 45 degrees centred on it', () => {
  const names = (angle) => PHASE_NAMES[phaseIndex(angle)];
  assert.equal(names(0), 'New Moon');
  assert.equal(names(22.4), 'New Moon');
  assert.equal(names(22.5), 'Waxing Crescent');
  assert.equal(names(67.4), 'Waxing Crescent');
  assert.equal(names(67.5), 'First Quarter');
  assert.equal(names(112.5), 'Waxing Gibbous');
  assert.equal(names(157.4), 'Waxing Gibbous');
  assert.equal(names(157.5), 'Full Moon');
  assert.equal(names(202.4), 'Full Moon');
  assert.equal(names(202.5), 'Waning Gibbous');
  assert.equal(names(247.5), 'Last Quarter');
  assert.equal(names(292.5), 'Waning Crescent');
  assert.equal(names(337.4), 'Waning Crescent');
  assert.equal(names(337.5), 'New Moon');
  assert.equal(names(359.9), 'New Moon');
  assert.equal(names(360), 'New Moon');
  assert.equal(names(-10), 'New Moon');
  for (let angle = 0; angle < 360; angle += 7) assert.equal(moonAtAngle(angle), phaseIndex(angle));
  // The stored integer form, and a record with only a name, both resolve.
  assert.equal(phaseOf({ moon: { phase: 180, lit: 100, name: 'Full Moon' } }), 4);
  assert.equal(phaseOf({ moon: { name: 'Last Quarter' } }), 6);
  assert.equal(phaseOf({ moon: {} }), -1);
  assert.equal(phaseOf({}), -1);
});
// moonAt() names its phase the same way phaseIndex() does.
function moonAtAngle(angle) {
  for (let t = at('2026-01-01T00:00Z'); ; t += 3600000) {
    const moon = moonAt(t);
    if (Math.abs(((moon.angle - angle + 540) % 360) - 180) < 0.4) return moon.index;
  }
}

const log = (store) => (input) => store.add(input);

test('one sighting a night counts', async () => {
  const store = createStore(memoryBackend()),
    // 9 pm on this machine's clock, whatever its time zone.
    evening = new Date(2026, 11, 19, 21).getTime();
  assert.equal(await seenTonight(store, evening), null);
  const first = await logSighting(store, log(store), evening);
  assert.ok(first.fresh);
  assert.deepEqual(first.event.moon, moonStamp(evening));
  assert.equal(first.event.moon.name, 'Waxing Gibbous');
  assert.equal(first.event.type, 'moon');
  assert.equal(first.event.night, '2026-12-19');

  // Again an hour later, and after midnight: the same night.
  for (const later of [evening + 3600000, evening + 5 * 3600000]) {
    const again = await logSighting(store, log(store), later);
    assert.ok(!again.fresh);
    assert.equal(again.event.id, first.event.id);
  }
  assert.equal(await store.count({ type: 'moon' }), 1);

  // The next evening is a new night.
  const next = await logSighting(store, log(store), evening + 24 * 3600000);
  assert.ok(next.fresh);
  assert.equal(await store.count({ type: 'moon' }), 2);

  // Two devices logged the same night before syncing: it still counts once, as the earlier one.
  await store.put({ ...first.event, id: '3zzzzzzzzzzzz', at: evening - 60000, moon: { phase: 100, lit: 59, name: 'First Quarter' } });
  const counted = sightings(await store.all());
  assert.equal(counted.length, 2);
  assert.equal(counted[0].name, 'First Quarter');
  // Other events, and a moon event with nothing readable in it, are not sightings.
  await store.add({ type: 'session', at: evening + 72 * 3600000 });
  await store.put({ id: '3zzzzzzzzzzzy', v: 1, type: 'moon', at: evening + 96 * 3600000, tz: 0, night: '2026-12-23', synced: 1 });
  assert.equal(sightings(await store.all()).length, 2);
});

test('the most-viewed phase is the one seen on most nights, and a tie goes to the latest', () => {
  const seen = (night, at, phase) => ({ type: 'moon', night, at, moon: { phase } });
  assert.deepEqual(tally([]), { counts: [0, 0, 0, 0, 0, 0, 0, 0], last: [0, 0, 0, 0, 0, 0, 0, 0], nights: 0, top: -1 });

  const events = [seen('a', 1, 180), seen('b', 2, 90), seen('c', 3, 185), seen('d', 4, 45)];
  let result = tally(events);
  assert.equal(result.top, 4);
  assert.deepEqual(result.counts, [0, 1, 1, 0, 2, 0, 0, 0]);
  assert.equal(result.nights, 4);
  assert.equal(result.last[4], 3);

  // First Quarter draws level, and was seen more recently than the Full Moon.
  result = tally([...events, seen('e', 5, 95)]);
  assert.deepEqual([result.counts[2], result.counts[4]], [2, 2]);
  assert.equal(result.top, 2);
  // Seeing the Full Moon again after that puts it ahead outright.
  assert.equal(tally([...events, seen('e', 5, 95), seen('f', 6, 170)]).top, 4);
  // Level again, with the Full Moon the latest: the order events arrive in does not matter.
  const level = [...events, seen('e', 5, 95), seen('f', 6, 170), seen('g', 7, 80)];
  assert.equal(tally(level).top, 2);
  assert.equal(tally(level.reverse()).top, 2);
  // A single sighting is the most viewed.
  assert.equal(tally([seen('a', 1, 300)]).top, 7);
});

test('a sighting syncs as an ordinary observation record and comes back on another device', async () => {
  const records = new Map(),
    agent = {
      assertDid: 'did:plc:test',
      com: {
        atproto: {
          repo: {
            async putRecord({ collection, rkey, record }) {
              assert.equal(collection, NSID.observation);
              records.set(rkey, JSON.parse(JSON.stringify(record)));
              return { data: {} };
            },
            async listRecords() {
              return { data: { records: [...records].map(([k, value]) => ({ uri: `at://did:plc:test/${NSID.observation}/${k}`, value })) } };
            },
          },
        },
      },
    };
  const phone = createStore(memoryBackend()),
    { event } = await logSighting(phone, log(phone), at('2024-04-23T23:49Z'));
  assert.equal(await push(agent, phone), 1);
  const record = records.get(event.id);
  assert.equal(record.$type, 'dev.atrin.nightsky.observation');
  assert.equal(record.kind, 'moon');
  assert.deepEqual(record.moon, { phase: 180, lit: 100, name: 'Full Moon' });
  assert.equal(record.night, event.night);
  // Nothing but strings, booleans and whole numbers, and no place.
  assert.ok(!('place' in record));
  JSON.stringify(record, (_, v) => (assert.ok(typeof v !== 'number' || Number.isInteger(v)), v));

  const tablet = createStore(memoryBackend());
  await pull(agent, tablet);
  assert.equal(tally(await tablet.all()).top, 4);
  // Logging there on the same night adds nothing.
  assert.ok(!(await logSighting(tablet, log(tablet), at('2024-04-23T23:55Z'))).fresh);
});

test('the phase icon is lit on the right while waxing in the north, and mirrored in the south', () => {
  assert.ok(!phaseIcon(0).includes('<path') && phaseIcon(90).includes('<path'));
  // Drawn in the text colour, so it needs no stylesheet and follows red light.
  assert.ok(!phaseIcon(90).includes('class=') && phaseIcon(90).includes('currentColor'));
  assert.match(phaseIcon(90), /A10 10 0 0 1 12 22A0\.00 10/);
  assert.match(phaseIcon(270), /A10 10 0 0 0 12 22/);
  assert.match(phaseIcon(180), /A10\.00 10/);
  assert.ok(phaseIcon(90, 28, true).includes('scaleX(-1)') && !phaseIcon(90).includes('scaleX'));
});
