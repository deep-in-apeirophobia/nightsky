import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// prefs live in localStorage, so give Node one before the modules load.
const disk = new Map();
globalThis.localStorage = {
  getItem: (k) => (disk.has(k) ? disk.get(k) : null),
  setItem: (k, v) => void disk.set(k, String(v)),
  removeItem: (k) => void disk.delete(k),
};

const { missingScopes, NSID, permits, prefs, SCOPE } = await import('../public/social/config.js');
const { canErase, eraseLocal, eraseRemote, forgetSynced, OWN_COLLECTIONS } = await import('../public/social/erase.js');
const { createStore, memoryBackend } = await import('../public/social/store.js');
const { hero } = await import('../public/social/moon-ui.js');
const { tally } = await import('../public/social/moonlog.js');

const file = (name) => readFileSync(new URL('../public/' + name, import.meta.url), 'utf8');
const DID = 'did:plc:tester';

/** A repository that keeps records by collection and notes every write. */
function fakePds({ batches = true, failAfter = Infinity } = {}) {
  const records = new Map(),
    calls = [];
  let writes = 0;
  const key = (collection, rkey) => collection + '/' + rkey;
  const remove = (collection, rkey) => {
    if (++writes > failAfter) throw new Error('server went away');
    records.delete(key(collection, rkey));
  };
  return {
    records,
    calls,
    seed(collection, count, prefix = 'r') {
      for (let i = 0; i < count; i++) records.set(key(collection, prefix + i), { collection, rkey: prefix + i });
    },
    in: (collection) => [...records.values()].filter((r) => r.collection === collection).length,
    assertDid: DID,
    com: {
      atproto: {
        repo: {
          async listRecords({ repo, collection, limit }) {
            assert.equal(repo, DID);
            calls.push('list');
            const page = [...records.values()].filter((r) => r.collection === collection).slice(0, limit);
            return { data: { records: page.map((r) => ({ uri: `at://${DID}/${r.collection}/${r.rkey}`, value: {} })) } };
          },
          async applyWrites({ repo, writes: list }) {
            assert.equal(repo, DID);
            calls.push('batch');
            if (!batches) throw new Error('InvalidRequest: batches are off');
            for (const write of list) {
              assert.equal(write.$type, 'com.atproto.repo.applyWrites#delete');
              remove(write.collection, write.rkey);
            }
          },
          async deleteRecord({ repo, collection, rkey }) {
            assert.equal(repo, DID);
            calls.push('delete');
            remove(collection, rkey);
          },
        },
      },
    },
  };
}

test('deleting from Bluesky removes our two collections and nothing else', async () => {
  const pds = fakePds();
  pds.seed(NSID.observation, 250);
  pds.seed(NSID.badge, 7);
  pds.seed(NSID.calendarEvent, 2);
  pds.seed(NSID.calendarRsvp, 3);
  pds.seed('app.bsky.feed.post', 4);
  const steps = [];
  assert.equal(await eraseRemote(pds, { progress: (n) => steps.push(n) }), 257);
  assert.deepEqual(steps, [100, 200, 250, 257]);
  assert.equal(pds.in(NSID.observation), 0);
  assert.equal(pds.in(NSID.badge), 0);
  // Events, replies and posts are someone's own to delete where they made them.
  assert.equal(pds.in(NSID.calendarEvent), 2);
  assert.equal(pds.in(NSID.calendarRsvp), 3);
  assert.equal(pds.in('app.bsky.feed.post'), 4);
  assert.ok(!pds.calls.includes('delete'));
  assert.deepEqual(OWN_COLLECTIONS, [NSID.observation, NSID.badge]);
  for (const collection of OWN_COLLECTIONS) assert.ok(collection.startsWith('dev.atrin.nightsky.'));
  // Nothing there: nothing to do, and no error.
  assert.equal(await eraseRemote(pds), 0);
});

test('a server that refuses batches still has every record deleted, one at a time', async () => {
  const pds = fakePds({ batches: false });
  pds.seed(NSID.observation, 120);
  pds.seed(NSID.badge, 3);
  assert.equal(await eraseRemote(pds), 123);
  assert.equal(pds.records.size, 0);
  assert.equal(pds.calls.filter((c) => c === 'delete').length, 123);
});

test('a failure part-way rejects, and running it again finishes the job', async () => {
  const pds = fakePds({ failAfter: 150 });
  pds.seed(NSID.observation, 250);
  await assert.rejects(eraseRemote(pds), /server went away/);
  assert.ok(pds.in(NSID.observation) > 0 && pds.in(NSID.observation) < 250);
  const again = fakePds();
  for (const [k, v] of pds.records) again.records.set(k, v);
  await eraseRemote(again);
  assert.equal(again.records.size, 0);
});

test('afterwards this device knows nothing is on the PDS, and keeps its log unless asked to clear it', async () => {
  disk.clear();
  const store = createStore(memoryBackend());
  const a = await store.add({ type: 'star', star: 11767, name: 'Polaris', context: 'challenge', level: 2, hint: false });
  const b = await store.add({ type: 'moon' });
  await store.markSynced([a.id, b.id]);
  prefs.set('badges', { 'first-find': { at: 1, night: '2026-12-19', synced: 1, seen: true } });
  prefs.set('lastSync', { at: 1, pushed: 2, pulled: 0, error: null });
  prefs.set('moon.seen', true);
  prefs.set('share.link', false);
  prefs.set('events.recent', [{ uri: 'at://x/y/z' }]);

  await forgetSynced(store);
  assert.equal((await store.all()).length, 2);
  assert.ok((await store.all()).every((e) => e.synced === 0));
  assert.equal(prefs.get('badges')['first-find'].synced, 0);
  assert.equal(prefs.get('badges')['first-find'].at, 1);
  assert.equal(prefs.get('lastSync'), null);

  await eraseLocal(store);
  assert.equal((await store.all()).length, 0);
  assert.equal(prefs.get('badges'), null);
  assert.equal(prefs.get('moon.seen'), null);
  // Not part of the log: sharing defaults and the events opened here stay.
  assert.equal(prefs.get('share.link'), false);
  assert.equal(prefs.get('events.recent').length, 1);
});

test('the scopes asked for already allow deleting our records, so no new scope is needed', () => {
  assert.equal(canErase(SCOPE), true);
  assert.equal(canErase('atproto transition:generic'), true);
  assert.equal(canErase(null), null);
  assert.equal(canErase(`atproto repo:${NSID.observation}?action=create repo:${NSID.badge}`), false);
  assert.equal(canErase(`atproto repo:${NSID.observation}`), false);
  assert.equal(permits(`repo:${NSID.badge}?action=create&action=delete`, NSID.badge, 'delete'), true);
  assert.equal(permits(`repo:${NSID.badge}?action=create&action=delete`, NSID.badge, 'update'), false);
  assert.equal(permits('repo:*', NSID.badge, 'delete'), true);
  // Posts can be made but never deleted by this app.
  assert.equal(permits(SCOPE, 'app.bsky.feed.post', 'create'), true);
  assert.equal(permits(SCOPE, 'app.bsky.feed.post', 'delete'), false);
  // The published metadata asks for the same.
  assert.equal(JSON.parse(file('client-metadata.json')).scope, SCOPE + ' transition:generic');
});

test('a sign-in from before a feature was added is noticed', () => {
  assert.deepEqual(missingScopes(SCOPE), []);
  assert.deepEqual(missingScopes(SCOPE.split(' ').reverse().join(' ')), []);
  assert.deepEqual(missingScopes(null), []);
  assert.deepEqual(missingScopes('atproto transition:generic'), []);
  const old = `atproto repo:${NSID.observation} repo:${NSID.badge}`;
  assert.deepEqual(missingScopes(old), [`repo:${NSID.calendarEvent}`, `repo:${NSID.calendarRsvp}`, 'repo:app.bsky.feed.post?action=create', 'blob:image/*']);
});

test('the Moon page names the most-seen phase', () => {
  const moon = (night, phase) => ({ type: 'moon', night, at: Date.parse(night + 'T21:00:00Z'), moon: { phase } });
  assert.equal(hero(tally([])), null);
  const one = hero(tally([moon('2026-12-01', 180)]));
  assert.deepEqual(one, { title: 'Full Moon', subtitle: 'Your most-seen phase, on 1 night', angle: 180 });
  const more = hero(tally([moon('2026-12-01', 180), moon('2026-12-02', 180), moon('2026-12-08', 270)]));
  assert.equal(more.subtitle, 'Your most-seen phase, on 2 nights of 3');
});

test('every module the app can load is in the offline cache, and the pages load on demand', () => {
  const worker = file('sw.js');
  for (const module of ['account', 'erase', 'moon-ui', 'achievements-ui']) assert.ok(worker.includes(`'social/${module}.js'`), module);
  // What draws a page is fetched when the page opens, never at start-up.
  const index = file('social/index.js');
  for (const module of ['account', 'erase', 'moon-ui', 'achievements-ui', 'events-ui', 'share-sheet'])
    assert.ok(!new RegExp(`from '\\./${module}\\.js'`).test(index) && !index.includes(`'./${module}.js']`), module);
  for (const [stub, page] of [['moonlog', 'moon-ui'], ['achievements', 'achievements-ui'], ['events', 'events-ui'], ['share', 'share-sheet']]) {
    const source = file(`social/${stub}.js`);
    assert.ok(source.includes(`import('./${page}.js')`), `${stub} loads ${page} lazily`);
    assert.ok(!new RegExp(`^import .*'\\./${page}\\.js'`, 'm').test(source), `${stub} must not import ${page} up front`);
  }
  // No feature brings its own toast or stylesheet for layout any more.
  for (const module of ['achievements', 'achievements-ui', 'moonlog', 'account', 'events', 'share'])
    assert.ok(!/createElement\('style'\)/.test(file(`social/${module}.js`)), module);
  assert.ok(!/nb-toast|\.nb-|\.nm-/.test(file('social/achievements.js') + file('social/moonlog.js')));
});
