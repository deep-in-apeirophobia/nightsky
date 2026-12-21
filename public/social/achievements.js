// Achievements: keeps earned badges, syncs them, and shows the "badge earned"
// toast. The rules are in badges.js and streak.js, and the Achievements page
// in achievements-ui.js, which is fetched when the page is opened.
//
// Earned badges live in prefs under `badges`:
//   { [id]: { at, night, synced: 0 | 1, seen: boolean, evidence?: event ids } }
// A badge, once earned, stays earned. Signed in with sync on, each is also a
// dev.atrin.nightsky.badge record whose key is the badge id, so writing it
// twice is harmless and a reinstall gets them back with their first date.

import { getAccount, getAgent, getStore, nightOf, NSID, prefs } from './index.js';
import { BADGES, evaluate, summarise } from './badges.js';
import { CLOUDY_TYPE, isActive } from './streak.js';

/** Events after which a toast is welcome: something just ended, nobody is mid-task. */
const NATURAL = ['challenge', 'tourEnd', 'moon'];
const TOAST_MS = 9000;
const known = new Map(BADGES.map((b) => [b.id, b]));

let api,
  queue = Promise.resolve(),
  pulledFor = null;

// ---- Earned badges ----

export const earnedBadges = () => prefs.get('badges', {}) || {};
const save = (state) => prefs.set('badges', state);

/**
 * Looks at the log and records any badge newly earned. Resolves to
 * { results, fresh, streak }: every badge's standing, the ones earned just
 * now, and the streak (see streak.js).
 * `quiet` marks them as already seen, so no toast follows.
 */
export function check({ quiet = false, now = Date.now() } = {}) {
  return (queue = queue.catch(() => {}).then(async () => {
    const events = await (await getStore()).all(),
      facts = summarise(events, nightOf(now)),
      results = evaluate(events, nightOf(now), BADGES, facts),
      state = earnedBadges(),
      fresh = [];
    for (const { badge, earned, evidence } of results) {
      if (!earned || state[badge.id]) continue;
      state[badge.id] = { at: now, night: nightOf(now), synced: 0, seen: quiet };
      if (evidence.length) state[badge.id].evidence = evidence.slice(0, 50);
      fresh.push(badge);
    }
    if (fresh.length) save(state);
    return { results, fresh, streak: facts.streak };
  }));
}

// ---- Sync ----

/** The record for an earned badge. `evidence` is at-uris of synced observations. */
export function toBadgeRecord(badge, earned, evidence = []) {
  const record = {
    $type: NSID.badge,
    badge: badge.id,
    name: badge.title,
    createdAt: new Date(earned.at).toISOString(),
    night: earned.night,
  };
  if (badge.tier) record.level = badge.tier;
  if (evidence.length) record.evidence = evidence;
  return record;
}

/** Merges badge records from the PDS into `state`, keeping the earlier date. Returns how many changed. */
export function mergeRecords(state, records) {
  let changed = 0;
  for (const { uri, value } of records) {
    const id = String(uri).split('/').pop(),
      at = Date.parse(value?.createdAt);
    if (!id || value?.badge !== id || !Number.isFinite(at)) continue;
    const had = state[id];
    if (had && had.at <= at) {
      if (!had.synced && had.at === at) (had.synced = 1), changed++;
      continue;
    }
    // Earned first on another device: take its date, and don't announce it here.
    state[id] = {
      ...had,
      at,
      night: typeof value.night === 'string' ? value.night.slice(0, 10) : new Date(at).toISOString().slice(0, 10),
      synced: 1,
      seen: true,
    };
    changed++;
  }
  return changed;
}

/**
 * Brings badges down, then sends the ones the PDS lacks. `state` is changed
 * in place. Stops at the first failed write. Resolves to { pulled, pushed }.
 */
export async function syncBadges(agent, state, { store, pull = true, badges = known } = {}) {
  const repo = agent.assertDid,
    done = { pulled: 0, pushed: 0 };
  if (pull) {
    let cursor;
    for (let page = 0; page < 20; page++) {
      const { data } = await agent.com.atproto.repo.listRecords({ repo, collection: NSID.badge, limit: 100, cursor });
      done.pulled += mergeRecords(state, data.records);
      cursor = data.cursor;
      if (!cursor || !data.records.length) break;
    }
  }
  for (const [id, earned] of Object.entries(state)) {
    const badge = badges.get(id);
    if (earned.synced || !badge) continue;
    const evidence = [];
    for (const eventId of earned.evidence || [])
      if ((await store?.get(eventId))?.synced) evidence.push(`at://${repo}/${NSID.observation}/${eventId}`);
    await agent.com.atproto.repo.putRecord({ repo, collection: NSID.badge, rkey: id, record: toBadgeRecord(badge, earned, evidence) });
    earned.synced = 1;
    done.pushed++;
  }
  return done;
}

const syncOn = () => !!getAccount() && prefs.get('sync', false) === true;

// Runs after the log has synced. Loads the account library only when there is something to do.
function syncSoon() {
  queue = queue
    .catch(() => {})
    .then(async () => {
      if (!syncOn() || globalThis.navigator?.onLine === false) return;
      const did = getAccount().did,
        state = earnedBadges();
      // A different account: nothing here is on its PDS yet.
      if (prefs.get('badges.did') !== did) {
        for (const earned of Object.values(state)) earned.synced = 0;
        prefs.set('badges.did', did);
        save(state);
      }
      const pull = pulledFor !== did;
      if (!pull && !Object.entries(state).some(([id, e]) => !e.synced && known.has(id))) return;
      const agent = await getAgent();
      if (!agent) return;
      try {
        await syncBadges(agent, state, { store: await getStore(), pull });
        pulledFor = did;
      } finally {
        // Merge rather than overwrite: a badge may have been earned while we were away.
        const latest = earnedBadges();
        for (const [id, earned] of Object.entries(state))
          if (!latest[id] || earned.at <= latest[id].at) latest[id] = { ...latest[id], ...earned };
        save(latest);
        redraw();
      }
    })
    .catch((error) => console.warn('Nightsky: badges not synced', error));
}

// ---- The page, drawn by achievements-ui.js when it is opened ----

let drawn = null;
async function render(page, hub) {
  drawn = { page, hub };
  const view = await import('./achievements-ui.js');
  if (page.isConnected) await view.render(page, hub, { log: api.log, ui: api.ui() });
}
const redraw = () => drawn?.page.isConnected && render(drawn.page, { ...drawn.hub, arg: null });

/** Marks every earned badge as seen: it has been looked at, or its toast was dismissed. */
export function markSeen() {
  const state = earnedBadges();
  if (!Object.values(state).some((e) => !e.seen)) return;
  for (const earned of Object.values(state)) earned.seen = true;
  save(state);
}

// ---- The toast: the app's own, and only when something has just ended ----

/**
 * Shows one toast for every earned badge not yet seen. Skipped while the app
 * is busy (a panel open, a challenge or a tour stop under way); they wait for
 * the next natural moment. Returns whether it showed.
 */
export function announce() {
  const state = earnedBadges(),
    unseen = Object.keys(state).filter((id) => !state[id].seen && known.has(id)).map((id) => known.get(id)),
    kit = api.ui();
  if (!unseen.length || api.busy()) return false;
  const [first] = unseen,
    one = unseen.length === 1;
  kit.paths['badge-' + first.id] = first.icon;
  kit.toast({
    icon: 'badge-' + first.id,
    title: one ? 'Badge earned' : unseen.length + ' badges earned',
    text: one ? first.title : 'Tap to see them',
    ms: TOAST_MS,
    action: () => api.openSettings('achievements', one ? { badge: first.id } : undefined),
    closed: markSeen,
  });
  return true;
}

// ---- Wiring ----

let pending = null,
  first = null,
  timer;
function onActivity(event) {
  if (!isActive(event) && event.type !== CLOUDY_TYPE) return;
  // Events arrive in bursts (the last star of a challenge, then the challenge; a pull). Look once.
  pending ||= { quiet: true, natural: false };
  if (!event.pulled) pending.quiet = false;
  if (!event.pulled && NATURAL.includes(event.type)) pending.natural = true;
  clearTimeout(timer);
  timer = setTimeout(async () => {
    await first;
    const { quiet, natural } = pending;
    pending = null;
    const { fresh } = await check({ quiet });
    if (fresh.length) syncSoon();
    // Let the app's own "you did it" land first.
    if (natural) setTimeout(announce, 1200);
    redraw();
  }, 150);
}

export function init(from) {
  api = from;
  api.registerSection({ id: 'achievements', render });
  // Whatever the log already earns is recorded without fanfare: no toast on
  // open. That first look waits for an idle moment, and anything that
  // happens meanwhile waits for it, so nothing it finds is announced.
  first = new Promise((done) =>
    (window.requestIdleCallback || setTimeout)(() => done(check({ quiet: true }).catch((error) => console.warn('Nightsky: badges not checked', error))), { timeout: 2000 }),
  );
  window.addEventListener('nightsky:activity', (e) => onActivity(e.detail));
  window.addEventListener('nightsky:erased', redraw);
  window.addEventListener('nightsky:sync', (e) => e.detail?.error || syncSoon());
  window.addEventListener('nightsky:auth', () => {
    pulledFor = null;
  });
}
