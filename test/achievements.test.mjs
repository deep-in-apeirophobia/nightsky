import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// The module keeps earned badges in prefs (localStorage) and reads the log
// through getStore(), so give Node a localStorage before anything runs.
const disk = new Map();
globalThis.localStorage = {
  getItem: (k) => (disk.has(k) ? disk.get(k) : null),
  setItem: (k, v) => void disk.set(k, String(v)),
  removeItem: (k) => void disk.delete(k),
};

const { check, earnedBadges, markSeen, mergeRecords, syncBadges, toBadgeRecord } = await import('../public/social/achievements.js');
const { badgeDetail, badgeTile, statTiles, tonightLine } = await import('../public/social/achievements-ui.js');
const { BADGES, evaluate } = await import('../public/social/badges.js');
const { getStore, NSID, prefs } = await import('../public/social/index.js');
const { streak } = await import('../public/social/streak.js');

const badge = (id) => BADGES.find((b) => b.id === id);
const NIGHT = Date.parse('2026-12-19T21:00:00Z');
async function reset() {
  disk.clear();
  return getStore();
}
// Polaris found in a challenge with no hint, as the app logs it.
async function findPolaris(store, at = NIGHT) {
  const star = await store.add({ type: 'star', star: 11767, name: 'Polaris', context: 'challenge', level: 2, hint: false, at, tz: 0 });
  const done = await store.add({ type: 'challenge', level: 2, name: 'Find the North Star', hints: 0, at: at + 2000, tz: 0 });
  return [star, done];
}

// Just enough of a PDS: putRecord and a paged listRecords, per collection.
function fakePds(did = 'did:plc:test') {
  const records = new Map(),
    puts = [];
  return {
    records,
    puts,
    failOn: null,
    assertDid: did,
    com: {
      atproto: {
        repo: {
          putRecord: async ({ repo, collection, rkey, record }) => {
            assert.equal(repo, did);
            if (rkey === pds.failOn) throw new Error('refused');
            puts.push(rkey);
            records.set(collection + '/' + rkey, JSON.parse(JSON.stringify(record)));
            return { data: {} };
          },
          listRecords: async ({ repo, collection, limit, cursor }) => {
            assert.equal(repo, did);
            const keys = [...records.keys()].filter((k) => k.startsWith(collection + '/')).sort(),
              from = cursor ? keys.indexOf(cursor) + 1 : 0,
              page = keys.slice(from, from + Math.min(limit, 2));
            return {
              data: {
                cursor: from + page.length < keys.length ? page.at(-1) : undefined,
                records: page.map((k) => ({ uri: `at://${did}/${k}`, value: records.get(k) })),
              },
            };
          },
        },
      },
    },
  };
}
// putRecord reads failOn from the agent in use.
let pds;
const newPds = (did) => (pds = fakePds(did));

// Checks a record against the published lexicon: required fields, types, lengths.
function assertValid(record) {
  const { record: schema } = JSON.parse(readFileSync(new URL('../public/lexicons/dev.atrin.nightsky.badge.json', import.meta.url), 'utf8')).defs.main;
  assert.equal(record.$type, NSID.badge);
  for (const key of schema.required) assert.ok(key in record, key);
  for (const [key, value] of Object.entries(record)) {
    if (key === '$type') continue;
    const rule = schema.properties[key];
    assert.ok(rule, 'not in the lexicon: ' + key);
    if (rule.type === 'string') {
      assert.equal(typeof value, 'string', key);
      assert.ok(value.length <= (rule.maxLength ?? Infinity), key);
      if (rule.format === 'datetime') assert.match(value, /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/);
    }
    if (rule.type === 'integer') assert.ok(Number.isInteger(value) && value >= rule.minimum, key);
    if (rule.type === 'array') {
      assert.ok(Array.isArray(value) && value.length <= rule.maxLength, key);
      for (const uri of value) assert.match(uri, /^at:\/\/did:[a-z]+:[\w.:%-]+\/[\w.]+\/[\w.:~-]+$/);
    }
  }
}

test('earning is recorded once, with the date, and survives a reload', async () => {
  const store = await reset();
  assert.deepEqual((await check({ now: NIGHT })).fresh, []);
  assert.deepEqual(earnedBadges(), {});
  const events = await findPolaris(store);
  const first = await check({ now: NIGHT + 5000 });
  assert.deepEqual(first.fresh.map((b) => b.id), ['first-find', 'find-polaris']);
  assert.equal(first.results.length, BADGES.length);
  assert.equal(first.streak.best, 1);
  const state = earnedBadges();
  assert.deepEqual(state['find-polaris'], { at: NIGHT + 5000, night: '2026-12-19', synced: 0, seen: false, evidence: events.map((e) => e.id) });
  // Looking again earns nothing new and does not move the date.
  assert.deepEqual((await check({ now: NIGHT + 86400000 })).fresh, []);
  assert.equal(earnedBadges()['find-polaris'].at, NIGHT + 5000);
  // It is plain JSON under one key.
  assert.deepEqual(JSON.parse(disk.get('nightsky.social.badges')), state);
});

test('a badge stays earned when the log is gone, and a quiet check is already seen', async () => {
  const store = await reset();
  await findPolaris(store);
  await check({ quiet: true, now: NIGHT });
  assert.equal(earnedBadges()['find-polaris'].seen, true, 'found on start-up: no toast');
  await store.clear();
  const again = await check({ now: NIGHT + 1000 });
  assert.deepEqual(again.fresh, []);
  assert.ok(earnedBadges()['find-polaris']);
  assert.equal(again.results.find((r) => r.badge.id === 'find-polaris').earned, false, 'the log no longer shows it, the record of earning does');
});

test('checks do not race each other', async () => {
  const store = await reset();
  await findPolaris(store);
  const runs = await Promise.all([check({ now: NIGHT }), check({ now: NIGHT + 1 }), check({ now: NIGHT + 2 })]);
  assert.deepEqual(runs.map((r) => r.fresh.length), [2, 0, 0]);
});

test('a badge record matches the lexicon', () => {
  const earned = { at: NIGHT, night: '2026-12-19', synced: 0, seen: true };
  const plain = toBadgeRecord(badge('find-polaris'), earned);
  assert.deepEqual(plain, { $type: NSID.badge, badge: 'find-polaris', name: 'North Star', createdAt: '2026-12-19T21:00:00.000Z', night: '2026-12-19' });
  assertValid(plain);
  const tiered = toBadgeRecord(badge('streak-30'), earned, [`at://did:plc:test/${NSID.observation}/3mabcdefghi2a`]);
  assert.equal(tiered.level, 3);
  assertValid(tiered);
  for (const b of BADGES) assertValid(toBadgeRecord(b, earned));
  // Nothing in a record is a float or says where anyone was.
  for (const b of BADGES)
    for (const [key, value] of Object.entries(toBadgeRecord(b, earned))) {
      assert.ok(['$type', 'badge', 'name', 'createdAt', 'night', 'level'].includes(key), key);
      assert.ok(typeof value === 'string' || Number.isInteger(value), key);
    }
});

test('badges are written once, with evidence that is really on the PDS', async () => {
  const store = await reset(),
    [star, done] = await findPolaris(store);
  await check({ now: NIGHT + 5000 });
  await store.markSynced([star.id]); // the challenge event has not been pushed yet
  const agent = newPds(),
    state = earnedBadges();
  assert.deepEqual(await syncBadges(agent, state, { store }), { pulled: 0, pushed: 2 });
  assert.deepEqual(agent.puts, ['first-find', 'find-polaris']);
  const record = agent.records.get(NSID.badge + '/find-polaris');
  assertValid(record);
  assert.deepEqual(record.evidence, [`at://did:plc:test/${NSID.observation}/${star.id}`]);
  assert.ok(!record.evidence.some((uri) => uri.endsWith(done.id)));
  assert.equal(record.createdAt, new Date(NIGHT + 5000).toISOString());
  assert.ok(Object.values(state).every((e) => e.synced === 1));
  // Again: nothing to send, and what comes back changes nothing.
  assert.deepEqual(await syncBadges(agent, state, { store }), { pulled: 0, pushed: 0 });
  assert.equal(agent.puts.length, 2);
});

test('a failed write is retried, and the rest are kept', async () => {
  const store = await reset();
  await findPolaris(store);
  await check({ now: NIGHT });
  const agent = newPds(),
    state = earnedBadges();
  agent.failOn = 'find-polaris';
  await assert.rejects(syncBadges(agent, state, { store }), /refused/);
  assert.deepEqual([state['first-find'].synced, state['find-polaris'].synced], [1, 0]);
  agent.failOn = null;
  assert.deepEqual(await syncBadges(agent, state, { store }), { pulled: 0, pushed: 1 });
  assert.deepEqual(agent.puts, ['first-find', 'find-polaris']);
});

test('a reinstall gets its badges back with their first dates', async () => {
  const store = await reset();
  await findPolaris(store);
  await check({ now: NIGHT });
  const agent = newPds(),
    old = earnedBadges();
  // Paged two at a time by the fake, so three records need two pages.
  old['streak-3'] = { at: NIGHT - 86400000, night: '2026-12-18', synced: 0, seen: true };
  await syncBadges(agent, old, { store });

  // A new device with an empty log.
  await reset();
  const fresh = {};
  assert.deepEqual(await syncBadges(agent, fresh, { store: await getStore() }), { pulled: 3, pushed: 0 });
  assert.deepEqual(Object.keys(fresh).sort(), ['find-polaris', 'first-find', 'streak-3']);
  assert.deepEqual(fresh['streak-3'], { at: NIGHT - 86400000, night: '2026-12-18', synced: 1, seen: true });
  assert.equal(agent.puts.length, 3, 'nothing written back');

  // Earned again here before the pull, later than the original: the first date wins and nothing is rewritten.
  const store2 = await reset();
  await findPolaris(store2, NIGHT + 7 * 86400000);
  await check({ now: NIGHT + 7 * 86400000 });
  const local = earnedBadges();
  assert.equal(local['find-polaris'].at, NIGHT + 7 * 86400000);
  assert.deepEqual(await syncBadges(agent, local, { store: store2 }), { pulled: 3, pushed: 0 });
  assert.equal(local['find-polaris'].at, NIGHT);
  assert.equal(local['find-polaris'].night, '2026-12-19');
  assert.equal(agent.records.get(NSID.badge + '/find-polaris').createdAt, new Date(NIGHT).toISOString());
});

test('merging keeps the earlier date and ignores what is not a badge', () => {
  const state = { a: { at: 2000, night: '2026-12-19', synced: 0, seen: false }, b: { at: 2000, night: '2026-12-19', synced: 0, seen: false } };
  const uri = (key) => `at://did:plc:test/${NSID.badge}/${key}`,
    iso = (ms) => new Date(ms).toISOString();
  const changed = mergeRecords(state, [
    { uri: uri('a'), value: { badge: 'a', createdAt: iso(1000), night: '1970-01-01' } }, // earlier elsewhere
    { uri: uri('b'), value: { badge: 'b', createdAt: iso(9000) } }, // later elsewhere: ours stands and is pushed
    { uri: uri('c'), value: { badge: 'c', createdAt: iso(3000) } }, // a badge this version does not know
    { uri: uri('d'), value: { badge: 'other', createdAt: iso(3000) } }, // key and id disagree
    { uri: uri('e'), value: { badge: 'e', createdAt: 'yesterday' } },
    { uri: uri('f'), value: null },
  ]);
  assert.equal(changed, 2);
  assert.deepEqual(state.a, { at: 1000, night: '1970-01-01', synced: 1, seen: true });
  assert.deepEqual(state.b, { at: 2000, night: '2026-12-19', synced: 0, seen: false });
  assert.deepEqual(state.c, { at: 3000, night: '1970-01-01', synced: 1, seen: true });
  assert.deepEqual(Object.keys(state), ['a', 'b', 'c']);
});

test('an unknown badge from a newer version is kept and never pushed', async () => {
  const store = await reset(),
    agent = newPds(),
    state = { 'from-the-future': { at: NIGHT, night: '2026-12-19', synced: 0, seen: true } };
  assert.deepEqual(await syncBadges(agent, state, { store }), { pulled: 0, pushed: 0 });
  assert.ok(state['from-the-future']);
});

test('tiles show earned and progress, as plain data for the UI kit', () => {
  const results = evaluate([], '2026-12-19'),
    of = (id) => results.find((r) => r.badge.id === id);
  const locked = badgeTile({ ...of('finds-5'), progress: 2 }, undefined);
  assert.equal(locked.id, 'badge-finds-5');
  assert.equal(locked.earned, false);
  assert.equal(locked.note, '2 / 5');
  assert.equal(locked.progress, 0.4);
  assert.equal(locked.label, 'Star hopper, 2 of 5');
  assert.equal(locked.tier, undefined);
  const earned = badgeTile(of('finds-5'), { at: NIGHT, seen: false });
  assert.equal(earned.earned, true);
  assert.equal(earned.fresh, true);
  assert.equal(earned.progress, undefined);
  assert.equal(earned.tier, badge('finds-5').tier);
  assert.match(earned.note, /Dec/);
  assert.equal(earned.label, 'Star hopper, earned');
  assert.equal(badgeTile(of('finds-5'), { at: NIGHT, seen: true }).fresh, false);
  assert.equal(badgeTile(of('find-polaris'), undefined).label, 'North Star, not earned yet');
  assert.equal(badgeTile(of('find-polaris'), undefined).note, undefined);
  assert.match(badgeDetail(of('find-polaris'), { at: NIGHT, seen: true }).status, /Earned .*2026/);
  assert.equal(badgeDetail({ ...of('moon-phases'), progress: 3 }, undefined).status, '3 of 7 so far.');
  // Text is handed over as it is; the kit escapes it when it draws.
  const odd = badgeDetail({ badge: { ...badge('find-belt'), title: '<b>x', description: 'a&b' }, progress: 0, goal: 1 }, undefined);
  assert.deepEqual(odd, { title: '<b>x', description: 'a&b', status: 'Not earned yet.' });
  // Every tile's icon is a key the page registers, never markup.
  for (const r of results) assert.match(badgeTile(r, undefined).icon, /^badge-[a-z0-9-]+$/);
});

test('the streak tiles and tonight’s line', () => {
  const none = streak([], '2026-12-19'),
    going = streak(['2026-12-17', '2026-12-18'], '2026-12-19'),
    done = streak(['2026-12-17', '2026-12-18', '2026-12-19'], '2026-12-19'),
    cloudy = streak(['2026-12-17', '2026-12-18'], '2026-12-19', { cloudy: ['2026-12-19'] });
  const tiles = statTiles(going, 4, 19);
  assert.deepEqual(
    tiles.map((t) => [t.label, t.value, t.of]),
    [
      ['Streak', 2, undefined],
      ['Best', 2, undefined],
      ['Badges', 4, 19],
    ],
  );
  // Only a streak that is alive is picked out.
  assert.equal(tiles[0].quiet, false);
  assert.equal(statTiles(none, 0, 19)[0].quiet, true);
  // The cloudy button only shows when there is a streak to save and tonight is not settled.
  assert.equal(tonightLine(none).cloudy, false);
  assert.equal(tonightLine(going).cloudy, true);
  assert.equal(tonightLine(done).cloudy, false);
  assert.match(tonightLine(done).line, /3 nights in a row/);
  assert.equal(tonightLine(cloudy).cloudy, false);
  assert.match(tonightLine(cloudy).line, /Marked cloudy/);
  // Both cloudy nights of the week used: no button to press.
  const spent = streak(['2026-12-14', '2026-12-15', '2026-12-18'], '2026-12-19', { cloudy: ['2026-12-16', '2026-12-17'] });
  assert.equal(spent.cloudyLeft, 0);
  assert.equal(tonightLine(spent).cloudy, false);
});

test('looking at the badges, or dismissing their toast, marks them seen', async () => {
  const store = await reset();
  await findPolaris(store);
  await check({ now: NIGHT });
  assert.ok(Object.values(earnedBadges()).some((e) => !e.seen));
  markSeen();
  assert.ok(Object.values(earnedBadges()).every((e) => e.seen));
});

test('prefs hold only this feature’s keys', async () => {
  const store = await reset();
  await findPolaris(store);
  await check({ now: NIGHT });
  assert.deepEqual([...disk.keys()].filter((k) => !k.endsWith('.events')).sort(), ['nightsky.social.badges']);
  assert.ok(prefs.get('badges')['first-find']);
});
