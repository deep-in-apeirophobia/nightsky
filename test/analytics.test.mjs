import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { webcrypto } from 'node:crypto';
import { runInNewContext } from 'node:vm';

const html = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');
const code = html
  .slice(html.indexOf('const usage ='), html.indexOf('let installEvent,'))
  .replace(/const project = '[^']*';/, "const project = 'phc_mock';");

function app({ url = 'https://nightsky.atrin.dev/', dnt = false } = {}) {
  const values = new Map(),
    events = {},
    requests = [],
    ui = { statistics: {}, statisticsNote: {} };
  const navigator = { doNotTrack: dnt ? '1' : '0', onLine: false };
  const ctx = {
    URL,
    AbortController,
    crypto: webcrypto,
    navigator,
    hosted: true,
    location: { href: url },
    window: {
      addEventListener: (key, handler) => {
        events[key] = handler;
      },
    },
    $: (id) => ui[id],
    localStorage: { removeItem: (key) => values.delete(key.slice('nightsky.'.length)) },
    remember: (key, value) => values.set(key, value),
    recall: (key, def) => values.get(key) ?? def,
    clearTimeout() {},
    setTimeout() {},
    async fetch(target, opts) {
      requests.push({ target, opts });
      return { ok: true };
    },
  };
  const usage = runInNewContext(code + '\nusage', ctx);
  usage.controls();
  return { usage, navigator, requests, values, box: ui.statistics, flush: events.pagehide };
}

test('only intended properties reach PostHog, even with unexpected offline storage', async () => {
  const { usage, requests, navigator, values, flush } = app();
  values.set('events', [['journal text', 1, webcrypto.randomUUID(), Date.now()]]);
  usage.track('topic mastered', 3);
  usage.track('topic mastered', 'personal note');
  await flush();
  assert.equal(requests.length, 0);
  navigator.onLine = true;
  await flush();
  const [{ target, opts }] = requests;
  assert.equal(target, 'https://us.i.posthog.com/batch/');
  assert.equal(opts.referrerPolicy, 'no-referrer');
  assert.equal(opts.credentials, 'omit');
  assert.match(JSON.parse(opts.body).api_key, /^phc_/);
  const { batch } = JSON.parse(opts.body);
  assert.equal(batch.length, 1);
  assert.equal(batch[0].event, 'starfinder topic mastered');
  assert.deepEqual(batch[0].properties, {
    distinct_id: values.get('visitor'),
    $process_person_profile: false,
    $geoip_disable: true,
    $ip: null,
    app: 'Nightsky',
    deployment: 'web',
    topic_number: 3,
  });
  assert.equal(values.get('events').length, 0);
});

test('opt-out clears unsent events and the identifier without deleting notes', async () => {
  const { usage, box, navigator, values, requests, flush } = app();
  values.set('log', 'private');
  navigator.onLine = true;
  usage.track('app opened');
  await flush();
  assert.ok(values.has('visitor'));
  usage.track('sky opened');
  box.checked = false;
  box.onchange();
  usage.track('guide opened');
  await flush();
  assert.equal(requests.length, 1);
  assert.equal(values.has('visitor'), false);
  assert.equal(values.has('events'), false);
  assert.equal(values.get('log'), 'private');
});

test('unrelated copies and browser privacy signals disable collection', () => {
  for (const settings of [
    { dnt: true },
    { url: 'https://example.org/' },
    { url: 'https://nightsky.atrin.dev/other/' },
  ]) {
    const { usage, box, values } = app(settings);
    usage.track('app opened');
    assert.equal(box.disabled, true);
    assert.equal(values.has('events'), false);
  }
});
