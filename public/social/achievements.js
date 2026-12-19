// Achievements: keeps earned badges, syncs them, and draws the Achievements
// section and the "badge earned" toast. The rules are in badges.js and
// streak.js; this file is the part that touches the browser.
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
const safe = (text) => String(text).replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';');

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

// ---- Drawing ----

const CSS = `
.nb-stats{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin:0 0 12px}
.nb-stat{padding:12px 10px;border:1px solid var(--edge);border-radius:15px;background:var(--wash);text-align:center}
.nb-stat b{display:block;font-size:26px;line-height:1.1;letter-spacing:-.03em;color:var(--paper)}
.nb-stat span{display:block;margin-top:4px;font-size:12px;color:var(--soft)}
.nb-stat.is-live b{color:var(--gold)}
.nb-tonight{display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin:0 0 16px}
#panel .nb-tonight p{margin:0;flex:1 1 200px}
.nb-tonight button{min-height:40px;padding:8px 12px;font-size:14px}
.nb-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(96px,1fr));gap:8px;margin:0 0 12px}
.nb-badge{position:relative;flex-direction:column;justify-content:flex-start;gap:6px;min-height:118px;padding:12px 6px 10px;font-size:13px;font-weight:600;text-align:center;color:var(--soft)}
.nb-badge-icon{display:grid;place-items:center;width:44px;height:44px;border-radius:50%;border:1px solid var(--edge);flex:none}
.nb-badge-icon svg,.nb-detail-icon svg,.nb-toast-icon svg{width:22px;height:22px}
.nb-badge.is-earned{color:var(--paper)}
.nb-badge.is-earned .nb-badge-icon,.nb-detail.is-earned .nb-detail-icon,.nb-toast-icon{background:var(--gold);color:var(--ink);border-color:transparent}
.nb-badge.is-locked .nb-badge-icon{opacity:.45}
.nb-badge.is-new::after{content:"";position:absolute;top:9px;right:9px;width:8px;height:8px;border-radius:50%;background:var(--gold)}
.nb-badge[aria-pressed="true"]{border-color:var(--gold)}
.nb-progress{font-size:11px;font-weight:500;color:var(--soft)}
.nb-bar{display:block;width:44px;height:3px;border-radius:2px;background:var(--edge);overflow:hidden}
.nb-bar i{display:block;height:100%;background:var(--soft)}
.nb-pips{display:flex;gap:3px;height:4px}
.nb-pips i{width:4px;height:4px;border-radius:50%;background:currentColor;opacity:.3}
.nb-pips i.on{opacity:1}
.nb-detail{display:flex;gap:12px;align-items:flex-start;margin:0 0 12px;padding:14px;border:1px solid var(--edge);border-radius:15px;background:var(--wash)}
.nb-detail[hidden]{display:none}
.nb-detail-icon{display:grid;place-items:center;width:44px;height:44px;border-radius:50%;border:1px solid var(--edge);flex:none;color:var(--soft)}
.nb-detail h4{margin:0 0 4px;font-size:16px}
#panel .nb-detail p{margin:0 0 4px;font-size:14px}
#panel .nb-detail p:last-child{margin:0}
#panel .nb-note{font-size:13px}
.nb-toast{position:absolute;z-index:5;left:50%;top:calc(env(safe-area-inset-top) + 72px);transform:translateX(-50%);display:flex;align-items:stretch;width:max-content;max-width:calc(100% - 32px);border:1px solid var(--edge);border-radius:18px;background:var(--surface);color:var(--paper);box-shadow:0 8px 30px #0008;animation:nb-in .25s ease-out}
.nb-toast button{background:none;border:0;min-height:52px}
.nb-toast-open{gap:10px;padding:8px 6px 8px 10px;text-align:left;justify-content:flex-start;min-width:0}
.nb-toast-icon{display:grid;place-items:center;width:34px;height:34px;border-radius:50%;flex:none}
.nb-toast-text{display:block;min-width:0;font-size:14px;line-height:1.25}
.nb-toast-text small{display:block;font-weight:500;font-size:12px;color:var(--soft)}
.nb-toast-close{padding:8px 12px;color:var(--soft)}
.nb-toast-close svg{width:16px;height:16px}
@keyframes nb-in{from{opacity:0;transform:translate(-50%,-8px)}}
@media (prefers-reduced-motion:reduce){.nb-toast{animation:none}}
`;
function style() {
  if (document.getElementById('nb-style')) return;
  const el = document.createElement('style');
  el.id = 'nb-style';
  el.textContent = CSS;
  document.head.append(el);
}

const glyph = (path) =>
  `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${path}"/></svg>`;
const nights = (n) => (n === 1 ? '1 night' : n + ' nights');
const dateOf = (at) => new Date(at).toLocaleDateString([], { day: 'numeric', month: 'short', year: 'numeric' });
const pips = (tier) => (tier ? `<span class="nb-pips" aria-hidden="true">${[1, 2, 3].map((i) => `<i class="${i <= tier ? 'on' : ''}"></i>`).join('')}</span>` : '');

export function renderStats(streak, earned, total) {
  const tile = (value, label, live) => `<div class="nb-stat${live ? ' is-live' : ''}"><b>${value}</b><span>${label}</span></div>`;
  return (
    '<div class="nb-stats">' +
    tile(streak.current, streak.current === 1 ? 'night streak' : 'nights streak', streak.current > 0) +
    tile(streak.best, 'best streak') +
    tile(`${earned}<small> / ${total}</small>`, 'badges') +
    '</div>'
  );
}

export function renderTonight(streak) {
  let line,
    cloudy = false;
  if (streak.activeTonight) line = 'Tonight counts. ' + (streak.current > 1 ? `That’s ${nights(streak.current)} in a row.` : 'Come back tomorrow night to start a streak.');
  else if (streak.cloudyTonight) line = 'Marked cloudy. Your streak is safe tonight.';
  else {
    cloudy = streak.current > 0 && streak.cloudyLeft > 0;
    line = streak.current
      ? 'Find a star, finish a challenge or a tour, or spot the Moon tonight to keep your streak.'
      : 'A night counts when you find a star, finish a challenge or a tour, or spot the Moon.';
  }
  return `<div class="nb-tonight"><p>${line}</p>${cloudy ? '<button type="button" class="nb-cloudy">Cloudy tonight</button>' : ''}</div>`;
}

export function renderBadge({ badge, progress, goal }, earned) {
  const state = earned ? 'is-earned' : 'is-locked',
    label = badge.title + (earned ? ', earned' : goal > 1 ? `, ${progress} of ${goal}` : ', not earned yet');
  return (
    `<button type="button" role="listitem" class="nb-badge ${state}${earned && !earned.seen ? ' is-new' : ''}" data-badge="${badge.id}" aria-pressed="false" aria-label="${safe(label)}">` +
    `<span class="nb-badge-icon">${glyph(badge.icon)}</span><span>${safe(badge.title)}</span>` +
    (earned
      ? pips(badge.tier)
      : goal > 1
        ? `<span class="nb-progress">${progress} / ${goal}</span><span class="nb-bar"><i style="width:${Math.round((progress / goal) * 100)}%"></i></span>`
        : '') +
    '</button>'
  );
}

export function renderDetail({ badge, progress, goal }, earned) {
  const status = earned
    ? `Earned ${dateOf(earned.at)}.`
    : goal > 1
      ? `${progress} of ${goal} so far.`
      : 'Not earned yet.';
  return (
    `<span class="nb-detail-icon">${glyph(badge.icon)}</span><div><h4>${safe(badge.title)}</h4>` +
    `<p>${safe(badge.description)}</p><p><b>${status}</b></p></div>`
  );
}

let drawn = null;
/** Draws the Achievements section into `el`. `open` is a badge id to show in detail. */
export async function render(el, { account = getAccount(), open } = {}) {
  style();
  const { results, streak } = await check(),
    state = earnedBadges(),
    shown = results.filter((r) => !r.badge.secret || state[r.badge.id]),
    hidden = results.length - shown.length,
    earnedCount = shown.filter((r) => state[r.badge.id]).length;
  el.innerHTML =
    '<div class="nb-root">' +
    renderStats(streak, earnedCount, shown.length) +
    renderTonight(streak) +
    `<div class="nb-grid" role="list">${shown.map((r) => renderBadge(r, state[r.badge.id])).join('')}</div>` +
    '<div class="nb-detail" role="status" hidden></div>' +
    (hidden ? `<p class="nb-note">${hidden === 1 ? 'One more badge is' : hidden + ' more badges are'} a secret until earned.</p>` : '') +
    (account && syncOn() ? '<p class="nb-note">Badges you earn are saved to your account’s repository, which anyone can read.</p>' : '') +
    '</div>';
  drawn = el;

  const detail = el.querySelector('.nb-detail');
  const show = (id) => {
    const result = shown.find((r) => r.badge.id === id),
      was = el.querySelector('.nb-badge[aria-pressed="true"]');
    was?.setAttribute('aria-pressed', 'false');
    if (!result || was?.dataset.badge === id) return (detail.hidden = true);
    el.querySelector(`.nb-badge[data-badge="${id}"]`)?.setAttribute('aria-pressed', 'true');
    detail.className = 'nb-detail' + (state[id] ? ' is-earned' : '');
    detail.innerHTML = renderDetail(result, state[id]);
    detail.hidden = false;
    detail.scrollIntoView({ block: 'nearest' });
  };
  el.querySelector('.nb-grid').onclick = (e) => {
    const tile = e.target.closest('.nb-badge');
    if (tile) show(tile.dataset.badge);
  };
  const cloudy = el.querySelector('.nb-cloudy');
  if (cloudy)
    cloudy.onclick = async () => {
      cloudy.disabled = true;
      await api.log({ type: CLOUDY_TYPE });
      render(el, { account });
    };
  if (open) show(open);

  // Having looked at the grid, the new ones are no longer news.
  hideToast();
  if (Object.values(state).some((e) => !e.seen)) {
    for (const earned of Object.values(state)) earned.seen = true;
    save(state);
  }
}
const redraw = () => drawn?.isConnected && render(drawn);

// ---- The toast: one at a time, only when something has just ended ----

let toast, toastTimer;
function hideToast() {
  clearTimeout(toastTimer);
  toast?.remove();
  toast = null;
}
function dismissToast() {
  const state = earnedBadges();
  for (const earned of Object.values(state)) earned.seen = true;
  save(state);
  hideToast();
}

/** Shows one toast for every earned badge not yet seen. Skipped while a panel is open; they wait for next time. */
export function announce() {
  const state = earnedBadges(),
    unseen = Object.keys(state).filter((id) => !state[id].seen && known.has(id)).map((id) => known.get(id)),
    { $, icon } = api.ui();
  if (!unseen.length || !$('panel').hidden) return false;
  style();
  hideToast();
  const [first] = unseen,
    title = unseen.length === 1 ? first.title : unseen.length + ' new badges';
  toast = document.createElement('div');
  toast.className = 'nb-toast';
  toast.setAttribute('role', 'status');
  toast.innerHTML =
    `<button type="button" class="nb-toast-open"><span class="nb-toast-icon">${glyph(first.icon)}</span>` +
    `<span class="nb-toast-text"><small>${unseen.length === 1 ? 'Badge earned' : 'Badges earned'}</small>${safe(title)}</span></button>` +
    `<button type="button" class="nb-toast-close" aria-label="Dismiss">${icon('close')}</button>`;
  toast.querySelector('.nb-toast-close').onclick = dismissToast;
  toast.querySelector('.nb-toast-open').onclick = async () => {
    hideToast();
    await api.openAccount();
    const section = document.getElementById('accountSection-achievements');
    section?.scrollIntoView({ block: 'start' });
    if (unseen.length === 1) section?.querySelector(`.nb-badge[data-badge="${first.id}"]`)?.click();
  };
  document.querySelector('main').append(toast);
  toastTimer = setTimeout(dismissToast, TOAST_MS);
  return true;
}

// ---- Wiring ----

let pending = null,
  timer;
function onActivity(event) {
  if (!isActive(event) && event.type !== CLOUDY_TYPE) return;
  // Events arrive in bursts (the last star of a challenge, then the challenge; a pull). Look once.
  pending ||= { quiet: true, natural: false };
  if (!event.pulled) pending.quiet = false;
  if (!event.pulled && NATURAL.includes(event.type)) pending.natural = true;
  clearTimeout(timer);
  timer = setTimeout(async () => {
    const { quiet, natural } = pending;
    pending = null;
    const { fresh } = await check({ quiet });
    if (fresh.length) syncSoon();
    // Let the app's own "you did it" land first.
    if (natural) setTimeout(announce, 1200);
    redraw();
  }, 150);
}

export async function init(from) {
  api = from;
  api.registerSection({ id: 'achievements', title: 'Achievements', order: 20, render: (el, context) => render(el, context) });
  // Whatever the log already earns is recorded without fanfare: no toast on open.
  await check({ quiet: true }).catch((error) => console.warn('Nightsky: badges not checked', error));
  window.addEventListener('nightsky:activity', (e) => onActivity(e.detail));
  window.addEventListener('nightsky:sync', (e) => e.detail?.error || syncSoon());
  window.addEventListener('nightsky:auth', () => {
    pulledFor = null;
  });
}
