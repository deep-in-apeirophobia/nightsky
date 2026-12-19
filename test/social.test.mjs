import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { moonAt, moonEquatorial, moonStamp, nextPhase } from '../public/social/moon.js';
import { createStore, localBackend, memoryBackend, nightOf, normalise } from '../public/social/store.js';
import { tid, tidTime, TID_PATTERN } from '../public/social/tid.js';
import { fromRecord, pull, push, replace, toRecord } from '../public/social/sync.js';
import { CLIENT_METADATA, clientMetadata, NSID, SCOPE } from '../public/social/config.js';

const at = (text) => Date.parse(text);
const file = (path) => readFileSync(new URL('../public/' + path, import.meta.url), 'utf8');

test('the Moon is new and full when the almanac says', () => {
  // Published instants of the principal phases, UTC.
  const phases = [
    ['2000-01-06T18:14Z', 0],
    ['2024-04-08T18:21Z', 0], // total solar eclipse
    ['2024-04-15T19:13Z', 90],
    ['2024-04-23T23:49Z', 180],
    ['2024-05-01T11:27Z', 270],
    ['2025-11-05T13:19Z', 180],
    ['2026-08-12T17:37Z', 0], // total solar eclipse
  ];
  for (const [when, angle] of phases) {
    const moon = moonAt(at(when)),
      off = ((moon.angle - angle + 540) % 360) - 180;
    // Half a degree is about an hour of the Moon's motion.
    assert.ok(Math.abs(off) < 0.5, `${when}: ${moon.angle}`);
    assert.ok(Math.abs(moon.illumination - (1 - Math.cos((angle * Math.PI) / 180)) / 2) < 0.01, when);
    assert.equal(moon.name, { 0: 'New Moon', 90: 'First Quarter', 180: 'Full Moon', 270: 'Last Quarter' }[angle]);
    const found = nextPhase(at(when) - 6 * 86400000, angle);
    assert.ok(Math.abs(found - at(when)) < 45 * 60000, `${when}: found ${found.toISOString()}`);
  }
});

test('the Moon waxes, wanes and sits where Meeus puts it', () => {
  const waxing = moonAt(at('2024-04-12T00:00Z')),
    waning = moonAt(at('2024-04-28T00:00Z'));
  assert.ok(waxing.waxing && waxing.name === 'Waxing Crescent' && waxing.age > 3 && waxing.age < 4);
  assert.ok(!waning.waxing && waning.name === 'Waning Gibbous');
  // Meeus, Astronomical Algorithms, example 47.a: RA 8h58m45s, Dec +13°46′.
  const { ra, dec } = moonEquatorial(at('1992-04-12T00:00Z'));
  assert.ok(Math.abs(ra - 8.979) < 0.03 && Math.abs(dec - 13.77) < 0.3);
  const stamp = moonStamp(at('2024-04-23T23:49Z'));
  assert.deepEqual(stamp, { phase: 180, lit: 100, name: 'Full Moon' });
  assert.ok(nextPhase(at('2024-04-23T23:50Z'), 180) > at('2024-05-20T00:00Z'));
});

test('TIDs sort by time, never repeat and give the time back', () => {
  const when = at('2026-12-19T21:00:00.123Z'),
    a = tid(when),
    b = tid(when),
    later = tid(when + 1);
  assert.match(a, TID_PATTERN);
  assert.ok(a < b && b < later);
  assert.equal(tidTime(a), when);
  // Bluesky's documented example.
  assert.match('3jzfcijpj2z2a', TID_PATTERN);
});

test('a night runs from noon to noon in local time', () => {
  assert.equal(nightOf(at('2026-12-19T23:30Z'), 0), '2026-12-19');
  assert.equal(nightOf(at('2026-12-20T02:00Z'), 0), '2026-12-19');
  assert.equal(nightOf(at('2026-12-20T12:00Z'), 0), '2026-12-20');
  // 9 pm in Chicago on the 19th is already the 20th in UTC.
  assert.equal(nightOf(at('2026-12-20T03:00Z'), -360), '2026-12-19');
  assert.equal(nightOf(at('2026-12-19T15:00Z'), 600), '2026-12-19');
});

test('events are cleaned as they are recorded', () => {
  const session = normalise({ type: 'session', at: at('2024-04-23T23:49Z'), tz: 0, place: { lat: 41.8781, lon: -87.6298 }, junk: 1 });
  assert.deepEqual(session.place, { lat: '41.9', lon: '-87.6' });
  assert.deepEqual(session.moon, { phase: 180, lit: 100, name: 'Full Moon' });
  assert.ok(!('junk' in session) && session.synced === 0 && session.v === 1 && session.night === '2024-04-23');
  assert.match(session.id, TID_PATTERN);
  assert.ok(!('place' in normalise({ type: 'session', place: null })));
  assert.ok(!('place' in normalise({ type: 'session', place: { lat: 'x', lon: 2 } })));

  assert.equal(normalise({ type: 'star', star: 32349, name: 'Sirius', context: 'challenge', hint: false }).unaided, true);
  assert.equal(normalise({ type: 'star', star: 32349, hint: true }).unaided, false);
  const stop = normalise({ type: 'star', target: 'belt', name: 'Orion’s Belt', context: 'tour', pointer: true });
  assert.ok(stop.unaided === false && stop.target === 'belt' && !('star' in stop));
  assert.deepEqual(
    (({ level, name, hints, unaided }) => ({ level, name, hints, unaided }))(normalise({ type: 'challenge', level: 3, name: 'Find north', hints: 0 })),
    { level: 3, name: 'Find north', hints: 0, unaided: true },
  );
  assert.equal(normalise({ type: 'tourEnd', stops: 4, total: 6, completed: false }).completed, false);
  assert.ok(normalise({ type: 'moon' }).moon.lit >= 0);

  // A feature's own type keeps its fields, but floats cannot be synced.
  assert.equal(normalise({ type: 'photo', uri: 'at://x', stars: 3 }).stars, 3);
  assert.throws(() => normalise({ type: 'photo', exposure: 1.5 }), /whole number/);
  assert.throws(() => normalise({ type: 'Bad type' }), /Bad event type/);
  assert.throws(() => normalise({}), /Bad event type/);
});

async function filled(backend) {
  const store = createStore(backend);
  await store.add({ type: 'session', at: at('2026-12-18T22:00Z'), tz: 0 });
  await store.add({ type: 'star', star: 32349, name: 'Sirius', at: at('2026-12-18T22:10Z'), tz: 0 });
  await store.add({ type: 'star', star: 11767, name: 'Polaris', hint: true, at: at('2026-12-19T01:00Z'), tz: 0 });
  await store.add({ type: 'session', at: at('2026-12-19T21:00Z'), tz: 0, place: { lat: 41.88, lon: -87.63 } });
  await store.add({ type: 'challenge', level: 1, name: 'The Big Dipper', hints: 1, at: at('2026-12-19T21:30Z'), tz: 0 });
  return store;
}
const fakeStorage = () => {
  const map = new Map();
  return { getItem: (k) => map.get(k) ?? null, setItem: (k, v) => map.set(k, v), removeItem: (k) => map.delete(k) };
};

for (const [name, backend] of [
  ['memory', () => memoryBackend()],
  ['localStorage', () => localBackend(fakeStorage())],
])
  test(`the store answers by type, night and time (${name})`, async () => {
    const store = await filled(backend());
    assert.equal((await store.all()).length, 5);
    assert.deepEqual((await store.byType('star')).map((e) => e.name), ['Sirius', 'Polaris']);
    assert.equal((await store.byType(['session', 'challenge'])).length, 3);
    assert.equal((await store.byNight('2026-12-18')).length, 3);
    assert.deepEqual(await store.nights(), ['2026-12-18', '2026-12-19']);
    assert.deepEqual(await store.nights({ type: 'challenge' }), ['2026-12-19']);
    assert.equal(await store.count({ type: 'star', where: (e) => e.unaided }), 1);
    assert.equal((await store.query({ since: at('2026-12-19T00:00Z'), until: at('2026-12-19T21:15Z') })).length, 2);
    assert.equal((await store.latest({ type: 'session' })).place.lat, '41.9');
    assert.equal(await store.latest({ type: 'moon' }), null);
    const [first] = await store.all();
    assert.deepEqual(await store.get(first.id), first);
    assert.equal(await store.count({ synced: false }), 5);
    await store.markSynced([first.id]);
    assert.equal(await store.count({ synced: true }), 1);
    await store.remove(first.id);
    assert.equal(await store.count(), 4);
    await store.clear();
    assert.deepEqual(await store.all(), []);
  });

// Just enough of a PDS for putRecord and listRecords.
function fakeAgent(records = new Map(), did = 'did:plc:test') {
  const calls = [];
  return {
    records,
    calls,
    assertDid: did,
    com: {
      atproto: {
        repo: {
          async putRecord({ repo, collection, rkey, record }) {
            calls.push(rkey);
            assert.equal(repo, did);
            assert.equal(collection, NSID.observation);
            if (record.fail) throw new Error('refused');
            records.set(rkey, JSON.parse(JSON.stringify(record)));
            return { data: {} };
          },
          async listRecords({ limit, cursor }) {
            const keys = [...records.keys()].sort().reverse(),
              from = cursor ? keys.indexOf(cursor) + 1 : 0,
              page = keys.slice(from, from + Math.min(limit, 2));
            return {
              data: {
                cursor: from + page.length < keys.length ? page.at(-1) : undefined,
                records: page.map((k) => ({ uri: `at://${did}/${NSID.observation}/${k}`, value: records.get(k) })),
              },
            };
          },
        },
      },
    },
  };
}

test('records leave the place behind unless it is shared, and come back as the same event', async () => {
  const store = await filled(memoryBackend()),
    session = await store.latest({ type: 'session' }),
    record = toRecord(session);
  assert.ok(!('place' in record) && !('id' in record) && !('synced' in record) && !('at' in record));
  assert.equal(record.$type, 'dev.atrin.nightsky.observation');
  assert.equal(record.kind, 'session');
  assert.equal(record.createdAt, '2026-12-19T21:00:00.000Z');
  assert.deepEqual(toRecord(session, { shareLocation: true }).place, { lat: '41.9', lon: '-87.6' });
  // Nothing in a record may be a float.
  JSON.stringify(toRecord(session, { shareLocation: true }), (_, v) => (assert.ok(typeof v !== 'number' || Number.isInteger(v)), v));
  assert.deepEqual(fromRecord(session.id, toRecord(session, { shareLocation: true })), { ...session, synced: 1 });
  assert.equal(fromRecord('not-a-tid', record), null);
  assert.equal(fromRecord(session.id, { kind: 'session' }), null);
});

test('syncing twice writes each event once, and a new device gets the log back', async () => {
  const phone = await filled(memoryBackend()),
    pds = fakeAgent();
  assert.equal(await push(pds, phone), 5);
  assert.equal(await push(pds, phone), 0);
  assert.equal(pds.records.size, 5);
  assert.ok([...pds.records.values()].every((r) => !('place' in r)));
  assert.deepEqual([...pds.records.keys()].sort(), (await phone.all()).map((e) => e.id).sort());

  const laptop = createStore(memoryBackend());
  await laptop.add({ type: 'moon', at: at('2026-12-20T20:00Z'), tz: 0 });
  assert.equal((await pull(pds, laptop)).length, 5);
  assert.equal((await pull(pds, laptop)).length, 0);
  assert.equal(await laptop.count(), 6);
  assert.equal(await laptop.count({ synced: false }), 1);
  assert.deepEqual(await laptop.nights(), ['2026-12-18', '2026-12-19', '2026-12-20']);
  assert.equal(await push(pds, laptop), 1);
  assert.equal(pds.records.size, 6);

  // Turning location sharing on re-sends only the events that have a place.
  await replace(phone);
  assert.equal(await phone.count({ synced: false }), 1);
  await push(pds, phone, { shareLocation: true });
  assert.equal([...pds.records.values()].filter((r) => r.place).length, 1);
  await replace(phone);
  await push(pds, phone);
  assert.equal([...pds.records.values()].filter((r) => r.place).length, 0);
});

test('a failed push keeps what went through and retries the rest', async () => {
  const store = createStore(memoryBackend()),
    pds = fakeAgent();
  await store.add({ type: 'note', at: 1000, tz: 0 });
  const bad = await store.add({ type: 'note', at: 2000, tz: 0, fail: true });
  await store.add({ type: 'note', at: 3000, tz: 0 });
  await assert.rejects(push(pds, store), /refused/);
  assert.equal(await store.count({ synced: true }), 1);
  await store.put({ ...bad, fail: false });
  assert.equal(await push(pds, store), 2);
});

test('the published client metadata matches the app and asks for narrow scopes', () => {
  assert.deepEqual(JSON.parse(file('client-metadata.json')), CLIENT_METADATA);
  assert.equal(
    SCOPE,
    'atproto repo:dev.atrin.nightsky.observation repo:dev.atrin.nightsky.badge repo:community.lexicon.calendar.event repo:community.lexicon.calendar.rsvp repo:app.bsky.feed.post?action=create blob:image/*',
  );
  assert.equal(clientMetadata({ origin: 'https://nightsky.atrin.dev', hostname: 'nightsky.atrin.dev' }), CLIENT_METADATA);
  assert.equal(clientMetadata({ origin: 'https://example.com', hostname: 'example.com' }), null);
  const dev = clientMetadata({ origin: 'http://localhost:8080', hostname: 'localhost', port: '8080' });
  assert.deepEqual(dev.redirect_uris, ['http://127.0.0.1:8080/']);
  assert.ok(dev.client_id.startsWith('http://localhost?scope=atproto'));
  for (const name of ['observation', 'badge']) {
    const lexicon = JSON.parse(file(`lexicons/dev.atrin.nightsky.${name}.json`));
    assert.equal(lexicon.id, NSID[name]);
    assert.equal(lexicon.defs.main.type, 'record');
  }
});

test('the app shell wires the hook and the offline cache knows the modules', () => {
  const html = file('index.html'),
    worker = file('sw.js');
  for (const type of ['session', 'star', 'challenge', 'tourStart', 'tourEnd']) assert.ok(html.includes(`type: '${type}'`), type);
  for (const module of ['index', 'store', 'tid', 'moon', 'config', 'auth', 'sync', 'account']) {
    assert.ok(worker.includes(`'social/${module}.js'`), module);
    // Nothing but auth.js may pull in the megabyte of OAuth library.
    assert.equal(file(`social/${module}.js`).includes('vendor/atproto.js'), module === 'auth', module);
  }
  // The inline script never names the social modules except through the lazy hook.
  assert.equal(html.split("import('./social/index.js')").length, 2);
  assert.ok(!/<script[^>]+src=/.test(html));
});
