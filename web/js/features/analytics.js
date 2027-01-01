// Usage statistics for the public site, through PostHog. Only the events listed here can be sent: nothing
// is captured from the page, and there are no cookies and no session replay.

import { $ } from '../lib/dom.js';
import { forget, recall, remember } from '../lib/storage.js';
import { DAY } from '../lib/time.js';

const PROJECT = 'phc_uCToUcEEYRQLwcreWGQLZH7NNcqYKfDX4mYcSW3VAx8w';
const ENDPOINT = 'https://us.i.posthog.com/batch/';
const DEPLOYMENTS = { 'https://nightsky.atrin.dev/': 'web' };

// Each event, and the highest number that may go with it: a challenge or a lesson.
const EVENTS = {
  'app opened': 0,
  'app installed': 0,
  'sky opened': 0,
  'guide opened': 0,
  'journal opened': 0,
  'challenge started': 13,
  'challenge completed': 13,
  'hint used': 13,
  'topic opened': 11,
  'topic mastered': 11,
};
const MAX_WAITING = 80; // events kept while offline
const MAX_AGE = 7 * DAY;
const FIRST_RETRY = 2000;
const LAST_RETRY = 300000;
const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/;

// Served over the web in a tab of its own. Embedded and downloaded copies can't be installed either.
export const hosted = window.top === window && /^https?:$/.test(location.protocol) && isSecureContext;
const deployment = hosted && DEPLOYMENTS[new URL('./', location.href).href];
const available = !!(deployment && crypto.randomUUID);
const refused = navigator.globalPrivacyControl === true || navigator.doNotTrack === '1';

let timer,
  sending, // aborts the upload under way
  retry = FIRST_RETRY;

const enabled = () => available && !refused && recall('analytics', true) === true;

function clear() {
  clearTimeout(timer);
  sending?.abort();
  retry = FIRST_RETRY;
  forget('events');
  forget('visitor');
}

// Storage can hold anything, so check every row before it leaves the device.
function isEvent(row) {
  if (!Array.isArray(row)) return false;
  const [event, number, id, time] = row;
  return (
    typeof event === 'string' &&
    Object.hasOwn(EVENTS, event) &&
    Number.isInteger(number) &&
    number >= (EVENTS[event] ? 1 : 0) &&
    number <= EVENTS[event] &&
    typeof id === 'string' &&
    uuid.test(id) &&
    Number.isSafeInteger(time) &&
    Math.abs(Date.now() - time) < MAX_AGE
  );
}

function waiting() {
  const rows = recall('events', []);
  return Array.isArray(rows) ? rows.filter(isEvent).slice(-MAX_WAITING) : [];
}

// `number` is the challenge or lesson, counted from 1.
export function track(event, number = 0) {
  if (!enabled()) return;
  remember('events', [...waiting(), [event, number, crypto.randomUUID(), Date.now()]].slice(-MAX_WAITING));
  if (retry === FIRST_RETRY) schedule(750);
}

function schedule(delay) {
  clearTimeout(timer);
  if (enabled() && navigator.onLine) timer = setTimeout(send, delay);
}

// A random name for this device, kept until statistics are turned off.
function visitorId() {
  const saved = recall('visitor', null);
  if (typeof saved === 'string' && uuid.test(saved)) return saved;
  const fresh = crypto.randomUUID();
  remember('visitor', fresh);
  return fresh;
}

function toPostHog([event, number, id, time], visitor) {
  const numberName = event.startsWith('topic') ? 'topic_number' : 'challenge_number';
  return {
    event: `starfinder ${event}`, // the app's first name; keeps old and new events together
    uuid: id,
    timestamp: new Date(time).toISOString(),
    properties: {
      distinct_id: visitor,
      $process_person_profile: false,
      $geoip_disable: true,
      $ip: null,
      app: 'Nightsky',
      deployment,
      ...(number ? { [numberName]: number } : {}),
    },
  };
}

async function send() {
  if (!enabled() || sending || !navigator.onLine) return;
  const batch = waiting().slice(0, 20);
  if (!batch.length) return;
  const visitor = visitorId();
  sending = new AbortController();
  const timeout = setTimeout(() => sending?.abort(), 10000);
  try {
    const response = await fetch(ENDPOINT, {
      method: 'POST',
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      redirect: 'error',
      signal: sending.signal,
      keepalive: true,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ api_key: PROJECT, batch: batch.map((row) => toPostHog(row, visitor)) }),
    });
    if (!response.ok) throw new Error('Event upload unavailable');
    if (!enabled()) return;
    const sent = new Set(batch.map(([, , id]) => id)),
      left = waiting().filter(([, , id]) => !sent.has(id));
    remember('events', left);
    retry = FIRST_RETRY;
    if (left.length) schedule(200);
  } catch {
    if (!enabled()) return;
    schedule(retry);
    retry = Math.min(LAST_RETRY, retry * 2);
  } finally {
    clearTimeout(timeout);
    sending = null;
  }
}

const settingNote = () => {
  if (!available) return 'Usage statistics are off for this copy.';
  if (refused) return 'Off because of your browser privacy settings.';
  return 'PostHog receives a random ID, feature usage and challenge or guide progress. No star searches, coordinates, notes or recordings. Up to 80 events wait offline for seven days. Turning this off clears pending events and resets the ID on this device.';
};

// The checkbox in the journal, when it is on show.
export function initStatisticsSetting() {
  const box = $('statistics');
  if (!box) return;
  box.checked = enabled();
  box.disabled = !available || refused;
  $('statisticsNote').textContent = settingNote();
  box.onchange = () => {
    remember('analytics', box.checked);
    if (!box.checked) clear();
    initStatisticsSetting();
  };
}

export function initAnalytics() {
  if (!available) return;
  if (!enabled()) clear();
  window.addEventListener('online', () => schedule(0));
  window.addEventListener('pagehide', send);
  // Turned off in another tab.
  window.addEventListener('storage', (e) => {
    if (e.key !== 'nightsky.analytics') return;
    if (!enabled()) clear();
    initStatisticsSetting();
  });
}
