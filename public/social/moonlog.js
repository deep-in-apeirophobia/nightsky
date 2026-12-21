// The Moon log: which phases of the Moon someone has seen.
//
// A sighting is a `moon` event in the on-device log (see README.md), so it
// works logged out and syncs like every other event. The chart tells this
// module when the Moon is tapped or aimed at through a `nightsky:moon` DOM
// event; this module offers "I see it" there. The Moon page in Settings is
// drawn by moon-ui.js, fetched when it is opened. The counting at the top has
// no browser APIs and runs in Node.

import { prefs } from './config.js';
import { moonAt, nextPhase, PHASE_NAMES, phaseIndex } from './moon.js';
import { nightOf } from './store.js';

// ---- Counting ----

/** Which of the eight phases an event's Moon was in, or -1. */
export function phaseOf(event) {
  const moon = event?.moon;
  if (Number.isFinite(moon?.phase)) return phaseIndex(moon.phase);
  return PHASE_NAMES.indexOf(moon?.name);
}

/**
 * The sightings that count: `moon` events with a readable phase, one per
 * night. When a night has several (two devices, say), the earliest is kept.
 * Oldest first.
 */
export function sightings(events) {
  const nights = new Map();
  for (const event of [...events].sort((a, b) => a.at - b.at)) {
    const index = phaseOf(event);
    if (event.type !== 'moon' || index < 0 || nights.has(event.night)) continue;
    nights.set(event.night, { night: event.night, at: event.at, index, name: PHASE_NAMES[index] });
  }
  return [...nights.values()];
}

/**
 * Counts per phase.
 *   counts  nights seen, for each of the eight phases
 *   last    when each was last seen (epoch ms), or 0
 *   nights  nights with a sighting
 *   top     the most-viewed phase's index, or -1 with nothing seen. A tie
 *           goes to the phase seen most recently.
 */
export function tally(events) {
  const counts = Array(8).fill(0),
    last = Array(8).fill(0),
    seen = sightings(events);
  for (const { index, at } of seen) {
    counts[index]++;
    last[index] = Math.max(last[index], at);
  }
  let top = -1;
  for (let i = 0; i < 8; i++)
    if (counts[i] && (top < 0 || counts[i] > counts[top] || (counts[i] === counts[top] && last[i] > last[top]))) top = i;
  return { counts, last, nights: seen.length, top };
}

/** Tonight's sighting, or null. */
export const seenTonight = async (store, now = Date.now()) =>
  (await store.query({ type: 'moon', night: nightOf(now) })).find((e) => phaseOf(e) >= 0) ?? null;

/**
 * Records that the Moon was seen, once a night. `log` is the social layer's
 * log(). Resolves to { event, fresh }: tonight's sighting, and whether this
 * call made it.
 */
export async function logSighting(store, log, now = Date.now()) {
  const before = await seenTonight(store, now);
  if (before) return { event: before, fresh: false };
  return { event: await log({ type: 'moon', at: now }), fresh: true };
}

// ---- Drawing ----

/**
 * A small picture of the Moon at a phase angle (0 new, 180 full), as SVG.
 * In the northern hemisphere a waxing Moon is lit on the right; `south`
 * mirrors it, as it looks from south of the equator.
 */
export function phaseIcon(angle, size = 28, south = false) {
  const a = ((angle % 360) + 360) % 360,
    r = 10,
    bulge = (r * Math.abs(Math.cos((a * Math.PI) / 180))).toFixed(2),
    // From the top of the disc down the lit limb, then back up the terminator.
    limb = a < 180 ? 1 : 0,
    back = a < 90 || a > 270 ? 1 - limb : limb,
    lit = a < 1 || a > 359 ? '' : `<path fill="currentColor" d="M12 2A${r} ${r} 0 0 ${limb} 12 22A${bulge} ${r} 0 0 ${back} 12 2Z"/>`;
  // Drawn in the text colour, so it follows the theme and red light.
  return (
    `<svg viewBox="0 0 24 24" aria-hidden="true" style="width:${size}px;height:${size}px${south ? ';transform:scaleX(-1)' : ''}">` +
    `<circle fill="currentColor" opacity=".13" cx="12" cy="12" r="${r}"/>${lit}<circle fill="none" stroke="currentColor" stroke-opacity=".38" stroke-width=".8" cx="12" cy="12" r="${r}"/></svg>`
  );
}

// The place saved in the app, if any, only to know which way up the Moon looks.
export function southern() {
  try {
    return JSON.parse(localStorage.getItem('nightsky.place'))?.[1] < 0;
  } catch {
    return false;
  }
}
export const nights = (n) => (n === 1 ? '1 night' : n + ' nights');

// ---- The "I see it" moment on the chart ----

// The readout is the chart's own, so this borrows its look: a small gold
// pill to press, then a line of small print with a way to the Moon page.
function renderAction(slot, api, { live, seen }) {
  const { link } = api.ui();
  const noted = (text) => {
    slot.innerHTML = `<small>${text}</small>` + link({ label: 'Moon log' });
    slot.lastChild.onclick = () => api.openSettings('moon');
  };
  if (seen) return noted('Seen tonight');
  if (!live) return void (slot.innerHTML = '');
  slot.innerHTML = '<button class="primary" type="button">I see it</button>';
  slot.firstChild.onclick = async () => {
    slot.firstChild.disabled = true;
    try {
      const store = await api.getStore(),
        { event } = await logSighting(store, api.log),
        index = phaseOf(event),
        count = tally(await store.byType('moon')).counts[index];
      prefs.set('moon.seen', true);
      noted(`Noted · ${PHASE_NAMES[index]} seen on ${nights(count)}`);
    } catch {
      slot.innerHTML = '<small>Couldn’t save that</small>';
    }
  };
}

export function init(api) {
  api.registerSection({ id: 'moon', render: async (page, hub) => {
      const [moon, store] = await Promise.all([import('./moon-ui.js'), api.getStore()]);
      if (page.isConnected) await moon.render(page, hub, store);
    },
  });
  // The Moon page is listed in Settings once there is a sighting. A sighting
  // made before this was kept, or on another device, is noticed here.
  window.addEventListener('nightsky:activity', (e) => e.detail?.type === 'moon' && prefs.set('moon.seen', true));
  if (!prefs.get('moon.seen'))
    (window.requestIdleCallback || setTimeout)(async () => {
      if (await (await api.getStore()).latest({ type: 'moon' })) prefs.set('moon.seen', true);
    });

  const offer = async ({ source, live, card }) => {
    const seen = !!(await seenTonight(await api.getStore()));
    if (source === 'aim') {
      // Pointing the phone at the Moon offers once a night, and only while there is something to log.
      const tonight = nightOf(Date.now());
      if (!live || seen || prefs.get('moon.offered') === tonight) return;
      prefs.set('moon.offered', tonight);
    }
    const slot = source === 'aim' ? card() : document.getElementById('moonSeen');
    if (slot) renderAction(slot, api, { live, seen });
  };
  window.addEventListener('nightsky:moon', (e) => offer(e.detail).catch(() => {}));
  // The Moon may have been tapped while this file was still loading.
  if (document.getElementById('moonSeen')) offer({ source: 'tap', live: false }).catch(() => {});
}
