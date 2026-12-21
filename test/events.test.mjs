import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  allowed,
  buildEvent,
  buildPost,
  buildRsvp,
  coarse,
  createEvent,
  darkness,
  deleteEvent,
  EVENT,
  eventFromHash,
  eventLink,
  fetchEvent,
  moonFor,
  parseAtUri,
  problems,
  readDidDocument,
  readEvent,
  readRsvp,
  replyCount,
  RSVP,
  setRsvp,
  splitDescription,
  sunAltitude,
  toICS,
  updateEvent,
} from '../public/social/events-core.js';
import { CLIENT_METADATA, SCOPE } from '../public/social/config.js';
import { TID_PATTERN } from '../public/social/tid.js';

const at = (text) => Date.parse(text);
const lexicon = (id) => JSON.parse(readFileSync(new URL(`./fixtures/lexicons/${id}.json`, import.meta.url), 'utf8'));
const DID = 'did:plc:tgudj2fjm77pzkuawquqhsxm',
  URI = `at://${DID}/${EVENT}/3ltwd5cjq742a`,
  CID = 'bafyreiaqwdygkh2do53yoosdbrven6dmezl67i7guf5k2s7mph5dhovcce';

// A small validator for the lexicon features these two records use. It reads
// the schemas as published by lexicon-community (copied into test/fixtures).
const FORMATS = {
  datetime: (v) => /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d+)?(Z|[+-]\d\d:\d\d)$/.test(v) && !Number.isNaN(Date.parse(v)),
  uri: (v) => /^[a-z][a-z0-9+.-]*:\S+$/i.test(v),
  'at-uri': (v) => !!parseAtUri(v),
  cid: (v) => /^b[a-z2-7]{20,}$/.test(v),
};
const STRONG_REF = { type: 'object', required: ['uri', 'cid'], properties: { uri: { type: 'string', format: 'at-uri' }, cid: { type: 'string', format: 'cid' } } };
function resolve(ref, home) {
  if (ref === 'com.atproto.repo.strongRef') return [STRONG_REF, home];
  const [id, name = 'main'] = ref.split('#'),
    doc = id ? lexicon(id) : home;
  assert.ok(doc.defs[name], 'unknown ref ' + ref);
  return [doc.defs[name], doc];
}
function check(value, schema, home, path) {
  const fail = (why) => assert.fail(`${path}: ${why} (${JSON.stringify(value)})`);
  if (schema.type === 'ref') return check(value, ...resolve(schema.ref, home), path);
  if (schema.type === 'union') {
    if (typeof value?.$type !== 'string' || !schema.refs.includes(value.$type)) fail('not a member of the union');
    return check(value, ...resolve(value.$type, home), path);
  }
  if (schema.type === 'record') return check(value, schema.record, home, path);
  if (schema.type === 'string') {
    if (typeof value !== 'string') fail('not a string');
    if (schema.format && !FORMATS[schema.format](value)) fail('not a ' + schema.format);
    if (schema.knownValues && !schema.knownValues.includes(value)) fail('not a known value');
    if (schema.minLength > value.length || schema.maxLength < value.length) fail('wrong length');
    return;
  }
  if (schema.type === 'boolean') return typeof value === 'boolean' || fail('not a boolean');
  if (schema.type === 'array') {
    if (!Array.isArray(value)) fail('not an array');
    return value.forEach((item, i) => check(item, schema.items, home, `${path}[${i}]`));
  }
  if (schema.type === 'object') {
    if (!value || typeof value !== 'object' || Array.isArray(value)) fail('not an object');
    for (const key of schema.required || []) if (!(key in value)) fail('missing ' + key);
    for (const [key, item] of Object.entries(value)) {
      if (key === '$type') continue;
      // These records are built from scratch here, so nothing outside the schema should appear.
      if (!schema.properties[key]) fail('field not in the schema: ' + key);
      check(item, schema.properties[key], home, path + '.' + key);
    }
    return;
  }
  fail('unhandled schema type ' + schema.type);
}
const valid = (record) => {
  const doc = lexicon(record.$type);
  check(record, doc.defs.main, doc, record.$type);
  // atproto's data model has no floats.
  JSON.stringify(record, (key, v) => (typeof v === 'number' && !Number.isInteger(v) ? assert.fail('float at ' + key) : v));
};

const input = {
  name: '  Geminids  from the\n dunes ',
  description: 'Bring a chair and a red torch.\n\nWe meet at the car park.',
  lookFor: 'Meteors from Gemini, Orion rising',
  startsAt: at('2026-12-14T03:00:00Z'),
  minutes: 150,
  place: 'Indiana Dunes, West Beach car park',
  lat: '41.6234',
  lon: '-87.2071',
};

test('an event is a valid community.lexicon.calendar.event', () => {
  const record = buildEvent({ ...input, uri: URI }, at('2026-12-01T12:00:00Z'));
  valid(record);
  assert.deepEqual(record, {
    $type: EVENT,
    name: 'Geminids from the dunes',
    createdAt: '2026-12-01T12:00:00.000Z',
    startsAt: '2026-12-14T03:00:00.000Z',
    endsAt: '2026-12-14T05:30:00.000Z',
    mode: EVENT + '#inperson',
    status: EVENT + '#scheduled',
    description: 'Bring a chair and a red torch.\n\nWe meet at the car park.\n\nLook for: Meteors from Gemini, Orion rising',
    // Rounded to a tenth of a degree, as strings.
    locations: [{ $type: 'community.lexicon.location.geo', latitude: '41.6', longitude: '-87.2', name: 'Indiana Dunes, West Beach car park' }],
    uris: [{ uri: 'https://nightsky.atrin.dev/#event=' + encodeURIComponent(URI), name: 'Sky for this event on Nightsky' }],
  });
});

test('a place without coordinates never invents a location', () => {
  const record = buildEvent({ ...input, lat: '', lon: '', lookFor: '' });
  valid(record);
  assert.ok(!('locations' in record) && !('uris' in record));
  assert.equal(record.description, 'Where: Indiana Dunes, West Beach car park\n\nBring a chair and a red torch.\n\nWe meet at the car park.');
  const read = readEvent({ uri: URI, cid: CID, value: record });
  assert.deepEqual(read.place, { name: 'Indiana Dunes, West Beach car park', lat: null, lon: null });
  assert.equal(read.description, 'Bring a chair and a red torch.\n\nWe meet at the car park.');
  assert.equal(read.lookFor, '');
  valid(buildEvent({ name: 'x', startsAt: 0, minutes: 60, place: 'y' }));
});

test('coordinates are rounded before they are published', () => {
  assert.deepEqual(coarse(41.8781, -87.6298), { latitude: '41.9', longitude: '-87.6' });
  assert.deepEqual(coarse('-0.04', '0.04'), { latitude: '0.0', longitude: '0.0' });
  assert.deepEqual(coarse('-33.87', 151.21), { latitude: '-33.9', longitude: '151.2' });
  for (const bad of [['', ''], [null, 3], ['x', 1], [91, 0], [0, 181]]) assert.equal(coarse(...bad), null);
});

test('the form is checked before anything is written', () => {
  assert.deepEqual(problems(input), []);
  assert.deepEqual(problems({ ...input, lat: '', lon: '' }), []);
  assert.equal(problems({ ...input, name: ' ' }).length, 1);
  assert.equal(problems({ ...input, startsAt: NaN }).length, 1);
  assert.equal(problems({ ...input, minutes: 5 }).length, 1);
  assert.equal(problems({ ...input, place: '' }).length, 1);
  assert.equal(problems({ ...input, lon: '' }).length, 1);
  assert.equal(problems({ ...input, lat: 99 }).length, 1);
});

test('an event reads back as it was written', () => {
  const read = readEvent({ uri: URI, cid: CID, value: buildEvent({ ...input, uri: URI }) });
  assert.equal(read.name, 'Geminids from the dunes');
  assert.equal(read.description, input.description);
  assert.equal(read.lookFor, input.lookFor);
  assert.equal(read.startsAt, input.startsAt);
  assert.equal(read.minutes, 150);
  assert.deepEqual(read.place, { name: input.place, lat: 41.6, lon: -87.2 });
  assert.deepEqual([read.mode, read.status, read.did, read.rkey], ['inperson', 'scheduled', DID, '3ltwd5cjq742a']);
  // Our own link is not listed back as an outside link.
  assert.deepEqual(read.links, []);
  assert.deepEqual(splitDescription('Look for: the Pleiades'), { description: '', lookFor: 'the Pleiades', where: '' });
});

test('records written by other apps are read without tripping', () => {
  // Shapes seen in real repositories.
  const old = readEvent({
    uri: `at://${DID}/${EVENT}/lunch-at-copelands`,
    value: { name: 'Lunch', endsAt: null, createdAt: {}, startsAt: '2025-04-12T16:00:00.000Z', locations: [{ lat: 33.877, lon: -84.456, type: 'community.lexicon.location.geo', description: 'Copeland’s, Atlanta' }], uris: [{ uri: 'lsdfaopkljdfs/x.jpg', name: 'Event Image' }] },
  });
  assert.deepEqual(old.place, { name: 'Copeland’s, Atlanta', lat: 33.877, lon: -84.456 });
  assert.deepEqual([old.endsAt, old.minutes, old.cid, old.links.length], [null, null, null, 0]);
  const address = readEvent({
    uri: URI,
    cid: CID,
    value: { name: 'Hike', status: EVENT + '#cancelled', mode: EVENT + '#virtual', locations: [{ $type: 'community.lexicon.location.address', region: 'Georgia', country: 'United States', locality: 'Stone Mountain' }], uris: [{ uri: 'https://example.com/trail', name: 'hiking' }] },
  });
  assert.deepEqual(address.place, { name: 'Stone Mountain, Georgia, United States', lat: null, lon: null });
  assert.deepEqual([address.status, address.mode, address.startsAt], ['cancelled', 'virtual', null]);
  assert.deepEqual(address.links, [{ uri: 'https://example.com/trail', name: 'hiking' }]);
  assert.equal(readEvent({ uri: URI, value: { description: 'no name' } }), null);
  assert.equal(readEvent({ uri: 'nope', value: { name: 'x' } }), null);
  assert.equal(toICS(address), null);
});

test('editing keeps what another app stored and replaces only our link', () => {
  const previous = {
    $type: EVENT,
    name: 'Old',
    createdAt: '2026-01-01T00:00:00.000Z',
    theme: { name: 'minimal' },
    uris: [{ uri: 'https://smokesignal.events/', name: 'Smoke Signal' }, { uri: 'https://nightsky.atrin.dev/#event=stale', name: 'old' }],
    locations: [{ $type: 'community.lexicon.location.geo', latitude: '1.0', longitude: '2.0' }],
  };
  const record = buildEvent({ ...input, lat: '', lon: '', uri: URI, previous, status: 'cancelled' }, at('2026-12-01T12:00:00Z'));
  assert.equal(record.createdAt, '2026-01-01T00:00:00.000Z');
  assert.deepEqual(record.theme, { name: 'minimal' });
  assert.equal(record.status, EVENT + '#cancelled');
  assert.ok(!('locations' in record));
  assert.deepEqual(record.uris.map((u) => u.uri), ['https://smokesignal.events/', eventLink(URI)]);
});

test('an RSVP is a valid community.lexicon.calendar.rsvp', () => {
  for (const status of ['going', 'interested', 'notgoing']) {
    const record = buildRsvp({ uri: URI, cid: CID }, status);
    valid(record);
    assert.deepEqual(record, { $type: RSVP, subject: { uri: URI, cid: CID }, status: `${RSVP}#${status}` });
    assert.deepEqual(readRsvp(record), { uri: URI, status });
  }
  assert.throws(() => buildRsvp({ uri: URI, cid: CID }, 'maybe'));
  assert.throws(() => buildRsvp({ uri: URI }, 'going'));
  // An old record with a bare status and no cid still reads.
  assert.deepEqual(readRsvp({ status: 'going', subject: { uri: URI } }), { uri: URI, status: 'going' });
  assert.equal(readRsvp({ status: 'going', subject: { uri: `at://${DID}/app.bsky.feed.post/3k` } }), null);
});

test('at:// addresses and #event= links', () => {
  assert.deepEqual(parseAtUri(URI), { did: DID, collection: EVENT, rkey: '3ltwd5cjq742a' });
  assert.deepEqual(parseAtUri('at://did:web:example.com/a.b.c/self'), { did: 'did:web:example.com', collection: 'a.b.c', rkey: 'self' });
  for (const bad of ['', null, 'https://x.test', 'at://alice.bsky.social/' + EVENT + '/3k', `at://${DID}/${EVENT}`, `at://${DID}/${EVENT}/a/b`, `at://${DID}/${EVENT}/..`, `at://${DID}/notansid/3k`, `at://did:plc:SHOUT/${EVENT}/3k`, `at://${DID}/${EVENT}/3k?x=1`])
    assert.equal(parseAtUri(bad), null, String(bad));

  const link = eventLink(URI);
  assert.equal(link, 'https://nightsky.atrin.dev/#event=at%3A%2F%2Fdid%3Aplc%3Atgudj2fjm77pzkuawquqhsxm%2Fcommunity.lexicon.calendar.event%2F3ltwd5cjq742a');
  assert.equal(eventLink(URI, 'http://localhost:8080/#guide'), 'http://localhost:8080/#event=' + encodeURIComponent(URI));
  // The hash as the browser gives it, a whole pasted link, an unencoded hash, a bare address.
  for (const text of [new URL(link).hash, link, '#event=' + URI, URI, '  ' + link + ' ']) assert.equal(eventFromHash(text), URI, text);
  for (const bad of ['#guide', '#event=', '#event=%E0%A4%A', '#event=' + encodeURIComponent(`at://${DID}/app.bsky.feed.post/3k`), '#event=javascript:alert(1)', `#event=at://${DID}/${EVENT}/<img>`])
    assert.equal(eventFromHash(bad), null, bad);
});

test('the calendar file is in UTC, escaped and folded', () => {
  // 9 pm on 13 December in Chicago (UTC-6) is 03:00 on the 14th in UTC.
  const event = readEvent({ uri: URI, cid: CID, value: buildEvent({ ...input, name: 'Geminids; dunes, bring “chairs”', startsAt: at('2026-12-13T21:00:00-06:00'), uri: URI }) });
  const ics = toICS(event, at('2026-12-01T12:00:00Z'));
  assert.ok(ics.endsWith('END:VCALENDAR\r\n') && !/[^\r]\n/.test(ics));
  for (const line of ics.split('\r\n')) assert.ok(Buffer.byteLength(line) <= 75, line);
  const lines = ics.replace(/\r\n /g, '').split('\r\n');
  const field = (name) => lines.find((l) => l.startsWith(name + ':'))?.slice(name.length + 1);
  assert.equal(field('DTSTART'), '20261214T030000Z');
  assert.equal(field('DTEND'), '20261214T053000Z');
  assert.equal(field('DTSTAMP'), '20261201T120000Z');
  assert.equal(field('SUMMARY'), 'Geminids\\; dunes\\, bring “chairs”');
  assert.equal(field('LOCATION'), 'Indiana Dunes\\, West Beach car park');
  assert.equal(field('GEO'), '41.6;-87.2');
  assert.equal(field('UID'), URI);
  assert.equal(field('STATUS'), 'CONFIRMED');
  assert.equal(field('URL'), eventLink(URI));
  assert.match(field('DESCRIPTION'), /^Bring a chair and a red torch\.\\n\\nWe meet at the car park\.\\n\\nLook for: Meteors from Gemini\\, Orion rising\\n\\nhttps:/);
  assert.deepEqual([lines[0], lines.at(-2)], ['BEGIN:VCALENDAR', 'END:VCALENDAR']);
  // The same instant whatever zone it was typed in, a two-hour default when there is no end, and a cancelled event says so.
  const tokyo = toICS({ ...event, startsAt: at('2026-12-14T12:00:00+09:00'), endsAt: null, status: 'cancelled' });
  assert.match(tokyo, /DTSTART:20261214T030000Z\r\nDTEND:20261214T050000Z/);
  assert.match(tokyo, /STATUS:CANCELLED/);
  // Half-hour zones and a date that changes across the line.
  assert.match(toICS({ ...event, startsAt: at('2026-06-01T00:15:00+05:30'), endsAt: null }), /DTSTART:20260531T184500Z/);
});

test('a post links to the event with byte-accurate facets', () => {
  const event = readEvent({ uri: URI, cid: CID, value: buildEvent(input) }),
    post = buildPost('Come watch the Geminids ✨ with me — Indiana Dunes', event),
    bytes = Buffer.from(post.text);
  const [{ index, features }] = post.facets;
  assert.equal(bytes.subarray(index.byteStart, index.byteEnd).toString(), 'nightsky.atrin.dev/#event');
  assert.equal(index.byteEnd, bytes.length);
  assert.equal(features[0].uri, eventLink(URI));
  assert.deepEqual(post.embed.external, { uri: eventLink(URI), title: 'Geminids from the dunes', description: 'Stargazing at Indiana Dunes, West Beach car park' });
  assert.ok([...buildPost('é'.repeat(400), event).text].length <= 300);
  assert.equal(buildPost('', event).text, 'nightsky.atrin.dev/#event');
});

test('when it gets dark', () => {
  const hhmm = (ms, zone) => new Date(ms + zone * 3600000).toISOString().slice(11, 16),
    near = (ms, text, slack = 6) => assert.ok(Math.abs(ms - at(text)) <= slack * 60000, `${new Date(ms).toISOString()} is not near ${text}`);
  // Chicago, 13 December 2026, 6 pm local: sunset was 16:20 CST; nautical dusk (−12°) is 17:27,
  // so −10° falls between civil dusk (16:51) and that.
  const chicago = darkness(at('2026-12-14T00:00:00Z'), 41.88, -87.63);
  assert.equal(chicago.state, 'night');
  assert.equal(chicago.wait, 0);
  near(chicago.sunset, '2026-12-13T22:20:00Z');
  assert.ok(hhmm(chicago.dark, -6) > '16:55' && hhmm(chicago.dark, -6) < '17:25', hhmm(chicago.dark, -6));
  assert.ok(Math.abs(sunAltitude(chicago.dark, 41.88, -87.63) + 10) < 0.2);
  assert.ok(chicago.light > chicago.dark && hhmm(chicago.light, -6) > '06:00' && hhmm(chicago.light, -6) < '06:30');

  // An event that starts before dark: London, 20 June, 8 pm BST. Sunset 21:21 BST.
  const london = darkness(at('2026-06-20T19:00:00Z'), 51.51, -0.13);
  assert.equal(london.state, 'evening');
  near(london.sunset, '2026-06-20T20:21:00Z');
  assert.ok(london.wait > 150 && london.wait < 210, String(london.wait));
  assert.equal(london.dark, at('2026-06-20T19:00:00Z') + london.wait * 60000);
  assert.ok(london.light > london.dark);

  // Started after midnight: the darkness that began the evening before.
  const late = darkness(at('2026-12-14T08:00:00Z'), 41.88, -87.63);
  assert.equal(late.dark, chicago.dark);
  assert.equal(late.light, chicago.light);

  // Southern hemisphere: Sydney, 21 December, sunset 20:05 AEDT.
  near(darkness(at('2026-12-21T07:00:00Z'), -33.87, 151.21).sunset, '2026-12-21T09:05:00Z');

  // Midsummer in Tromsø never gets dark; midwinter at the pole never gets light.
  const tromso = darkness(at('2026-06-21T20:00:00Z'), 69.65, 18.96);
  assert.deepEqual([tromso.state, tromso.dark, tromso.wait], ['light', null, null]);
  const pole = darkness(at('2026-12-21T20:00:00Z'), 89, 0);
  assert.deepEqual([pole.state, pole.wait], ['dark', 0]);
  // Inverness in midsummer: the Sun sets but only gets 9° down.
  assert.equal(darkness(at('2026-06-21T20:00:00Z'), 57.48, -4.22).state, 'light');
});

test('the Moon for an event', () => {
  // Full Moon on 24 December 2026 (01:28 UTC): up all night from Chicago and worth a warning.
  const full = moonFor(at('2026-12-24T01:00:00Z'), at('2026-12-24T03:00:00Z'), 41.88, -87.63);
  assert.deepEqual([full.name, full.nearFull, full.up, full.during], ['Full Moon', true, true, true]);
  assert.ok(full.lit >= 99 && full.set > at('2026-12-24T12:00:00Z') && full.set < at('2026-12-24T15:00:00Z'));
  // New Moon on 9 December 2026: nothing to warn about, and it has set by evening.
  const dark = moonFor(at('2026-12-10T02:00:00Z'), at('2026-12-10T04:00:00Z'), 41.88, -87.63);
  assert.deepEqual([dark.nearFull, dark.up, dark.during], [false, false, false]);
  assert.ok(dark.lit < 5 && dark.rise > at('2026-12-10T04:00:00Z'));
  // Last quarter rises around midnight: 1 December 2026, Chicago, moonrise about 23:40 CST on the 30th.
  const late = moonFor(at('2026-12-01T02:00:00Z'), at('2026-12-01T08:00:00Z'), 41.88, -87.63);
  assert.deepEqual([late.up, late.during, late.nearFull], [false, true, false]);
  assert.ok(Math.abs(late.rise - at('2026-12-01T05:40:00Z')) < 25 * 60000, new Date(late.rise).toISOString());
  // Without a place there is still a phase.
  const anywhere = moonFor(at('2026-12-24T01:00:00Z'), at('2026-12-24T03:00:00Z'));
  assert.deepEqual([anywhere.name, anywhere.nearFull, anywhere.up, anywhere.rise], ['Full Moon', true, null, null]);
});

// ---- Network, against fakes ----

const DOC = { alsoKnownAs: ['at://host.example'], service: [{ id: '#atproto_pds', type: 'AtprotoPersonalDataServer', serviceEndpoint: 'https://pds.example/' }] };
const web = (routes, seen = []) => async (url) => {
  seen.push(url);
  const hit = Object.entries(routes).find(([start]) => url.startsWith(start));
  return hit ? { ok: true, status: 200, json: async () => hit[1] } : { ok: false, status: 404, json: async () => ({}) };
};

test('a shared event is read from its owner’s PDS without credentials', async () => {
  const did = 'did:plc:aaaaaaaaaaaaaaaaaaaaaaaa',
    uri = `at://${did}/${EVENT}/3kevent`,
    seen = [];
  const event = await fetchEvent(uri, web({ ['https://plc.directory/' + did]: DOC, 'https://pds.example/xrpc/com.atproto.repo.getRecord': { uri, cid: CID, value: buildEvent(input) } }, seen));
  assert.deepEqual([event.name, event.host, event.cid, event.uri], ['Geminids from the dunes', 'host.example', CID, uri]);
  assert.deepEqual(seen, ['https://plc.directory/' + did, `https://pds.example/xrpc/com.atproto.repo.getRecord?repo=${encodeURIComponent(did)}&collection=${EVENT}&rkey=3kevent`]);

  assert.deepEqual(readDidDocument(DOC), { pds: 'https://pds.example', handle: 'host.example' });
  // A PDS that is not https is refused.
  assert.equal(readDidDocument({ service: [{ id: 'did:x#atproto_pds', serviceEndpoint: 'http://10.0.0.1' }] }).pds, null);
  assert.equal(readDidDocument({}).pds, null);
  await assert.rejects(fetchEvent(`at://${did}/app.bsky.feed.post/3k`, web({})));
  await assert.rejects(fetchEvent(`at://did:plc:bbbbbbbbbbbbbbbbbbbbbbbb/${EVENT}/3k`, web({})));
  // did:web is looked up on its own site.
  const site = [];
  await fetchEvent(`at://did:web:stars.example/${EVENT}/3k`, web({ 'https://stars.example/.well-known/did.json': DOC, 'https://pds.example/': { cid: CID, value: { name: 'x' } } }, site));
  assert.equal(site[0], 'https://stars.example/.well-known/did.json');

  assert.equal(await replyCount(uri, web({ 'https://constellation.microcosm.blue/links/count/distinct-dids': { total: 4 } })), 4);
  assert.equal(await replyCount(uri, web({})), null);
  assert.equal(await replyCount(uri, async () => Promise.reject(new Error('offline'))), null);
});

function fakeAgent(did = 'did:plc:aaaaaaaaaaaaaaaaaaaaaaaa') {
  const records = new Map(),
    calls = [],
    key = (i) => i.collection + '/' + i.rkey;
  const write = (name) => async (input) => {
    calls.push([name, input]);
    assert.equal(input.repo, did);
    if (name === 'createRecord' && records.has(key(input))) throw new Error('exists');
    records.set(key(input), input.record);
    return { data: { uri: `at://${did}/${key(input)}`, cid: CID } };
  };
  return {
    assertDid: did,
    records,
    calls,
    com: {
      atproto: {
        repo: {
          createRecord: write('createRecord'),
          putRecord: write('putRecord'),
          deleteRecord: async (input) => void (calls.push(['deleteRecord', input]), records.delete(key(input))),
          listRecords: async ({ collection }) => ({
            data: { records: [...records].filter(([k]) => k.startsWith(collection + '/')).map(([k, value]) => ({ uri: `at://${did}/${k}`, cid: CID, value })) },
          }),
        },
      },
    },
  };
}

test('hosting, editing, cancelling and deleting an event', async () => {
  const agent = fakeAgent(),
    made = await createEvent(agent, input, at('2026-12-01T12:00:00Z')),
    parts = parseAtUri(made.uri);
  assert.match(parts.rkey, TID_PATTERN);
  assert.deepEqual([parts.did, parts.collection], [agent.assertDid, EVENT]);
  valid(made.record);
  // The record links back to itself in the app.
  assert.equal(made.record.uris[0].uri, eventLink(made.uri));
  assert.equal(agent.records.get(EVENT + '/' + parts.rkey), made.record);

  const event = readEvent({ uri: made.uri, cid: made.cid, value: made.record });
  const changed = await updateEvent(agent, event, { ...input, name: 'Geminids, new spot', status: 'cancelled' });
  valid(changed.record);
  assert.deepEqual([changed.record.name, changed.record.status, changed.record.createdAt], ['Geminids, new spot', EVENT + '#cancelled', '2026-12-01T12:00:00.000Z']);
  assert.equal(agent.records.size, 1);

  await assert.rejects(updateEvent(fakeAgent('did:plc:bbbbbbbbbbbbbbbbbbbbbbbb'), event, input), /host/);
  await assert.rejects(deleteEvent(fakeAgent('did:plc:bbbbbbbbbbbbbbbbbbbbbbbb'), event), /host/);
  await deleteEvent(agent, event);
  assert.equal(agent.records.size, 0);
});

test('changing your mind rewrites one RSVP instead of adding another', async () => {
  const agent = fakeAgent(),
    event = { uri: URI, cid: CID };
  const first = await setRsvp(agent, event, 'interested');
  assert.match(first.rkey, TID_PATTERN);
  valid(first.record);
  const second = await setRsvp(agent, event, 'going');
  assert.equal(second.rkey, first.rkey);
  assert.equal(agent.records.size, 1);
  assert.equal(agent.records.get(RSVP + '/' + first.rkey).status, RSVP + '#going');
  // A reply to another event is its own record.
  await setRsvp(agent, { uri: `at://${DID}/${EVENT}/other`, cid: CID }, 'notgoing');
  assert.equal(agent.records.size, 2);
  assert.ok(agent.calls.every(([name, i]) => name !== 'putRecord' || i.collection === RSVP));
});

test('the session is granted the two calendar collections and nothing wider', () => {
  const scopes = SCOPE.split(' ');
  assert.ok(scopes.includes('repo:' + EVENT) && scopes.includes('repo:' + RSVP));
  assert.ok(!scopes.some((s) => s.startsWith('rpc:') || s === 'repo:*'));
  const published = JSON.parse(readFileSync(new URL('../public/client-metadata.json', import.meta.url), 'utf8'));
  assert.equal(published.scope, CLIENT_METADATA.scope);
  assert.ok(published.scope.split(' ').includes('repo:' + EVENT) && published.scope.split(' ').includes('repo:' + RSVP));

  assert.ok(allowed(SCOPE, EVENT) && allowed(SCOPE, RSVP));
  // Someone who signed in before events existed has to sign in again.
  assert.ok(!allowed('atproto repo:dev.atrin.nightsky.observation repo:app.bsky.feed.post?action=create', EVENT));
  assert.ok(allowed('atproto transition:generic', EVENT) && allowed(null, EVENT) && allowed('atproto repo:*', RSVP));
  assert.ok(allowed(`atproto repo:${EVENT}?action=create`, EVENT));
});
