import test from 'node:test';
import assert from 'node:assert/strict';

// The module reads the page it is on when it loads, so each test loads a fresh copy into a fake one.
let copies = 0;
async function app({ url = 'https://nightsky.atrin.dev/', dnt = false } = {}) {
  const values = new Map(),
    events = {},
    requests = [],
    ui = { statistics: {}, statisticsNote: {} },
    navigator = { doNotTrack: dnt ? '1' : '0', onLine: false },
    window = { addEventListener: (key, handler) => (events[key] = handler) };
  window.top = window;
  const page = {
    window,
    navigator,
    location: new URL(url),
    isSecureContext: true,
    document: { getElementById: (id) => ui[id], querySelector: () => null },
    matchMedia: () => ({ matches: false }),
    localStorage: {
      getItem: (key) => values.get(key) ?? null,
      setItem: (key, value) => values.set(key, value),
      removeItem: (key) => values.delete(key),
    },
    setTimeout() {},
    clearTimeout() {},
    async fetch(target, options) {
      requests.push({ target, options });
      return { ok: true };
    },
  };
  for (const [name, value] of Object.entries(page))
    Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
  const { track, initAnalytics, initStatisticsSetting } = await import(
    `../web/js/features/analytics.js?copy=${++copies}`
  );
  initAnalytics();
  initStatisticsSetting();
  return {
    track,
    navigator,
    requests,
    box: ui.statistics,
    flush: () => events.pagehide?.(),
    has: (key) => values.has(`nightsky.${key}`),
    get: (key) => JSON.parse(values.get(`nightsky.${key}`)),
    set: (key, value) => values.set(`nightsky.${key}`, JSON.stringify(value)),
  };
}

test('only intended properties reach PostHog, even with unexpected offline storage', async () => {
  const { track, requests, navigator, get, set, flush } = await app();
  set('events', [['journal text', 1, crypto.randomUUID(), Date.now()]]);
  track('topic mastered', 3);
  track('topic mastered', 'personal note');
  await flush();
  assert.equal(requests.length, 0);
  navigator.onLine = true;
  await flush();
  const [{ target, options }] = requests;
  assert.equal(target, 'https://us.i.posthog.com/batch/');
  assert.equal(options.referrerPolicy, 'no-referrer');
  assert.equal(options.credentials, 'omit');
  const { api_key, batch } = JSON.parse(options.body);
  assert.match(api_key, /^phc_/);
  assert.equal(batch.length, 1);
  assert.equal(batch[0].event, 'starfinder topic mastered');
  assert.deepEqual(batch[0].properties, {
    distinct_id: get('visitor'),
    $process_person_profile: false,
    $geoip_disable: true,
    $ip: null,
    app: 'Nightsky',
    deployment: 'web',
    topic_number: 3,
  });
  assert.equal(get('events').length, 0);
});

test('opt-out clears unsent events and the identifier without deleting notes', async () => {
  const { track, box, navigator, has, get, set, requests, flush } = await app();
  set('log', 'private');
  navigator.onLine = true;
  track('app opened');
  await flush();
  assert.ok(has('visitor'));
  track('sky opened');
  box.checked = false;
  box.onchange();
  track('guide opened');
  await flush();
  assert.equal(requests.length, 1);
  assert.equal(has('visitor'), false);
  assert.equal(has('events'), false);
  assert.equal(get('log'), 'private');
});

test('unrelated copies and browser privacy signals disable collection', async () => {
  for (const settings of [
    { dnt: true },
    { url: 'https://example.org/' },
    { url: 'https://nightsky.atrin.dev/other/' },
  ]) {
    const { track, box, has } = await app(settings);
    track('app opened');
    assert.equal(box.disabled, true);
    assert.equal(has('events'), false);
  }
});
