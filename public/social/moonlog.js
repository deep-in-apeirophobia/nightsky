// The Moon log: which phases of the Moon someone has seen.
//
// A sighting is a `moon` event in the on-device log (see README.md), so it
// works logged out and syncs like every other event. The chart tells this
// module when the Moon is tapped or aimed at through a `nightsky:moon` DOM
// event; this module offers "I see it" there and adds a Moon section to the
// Account panel. The counting at the top has no browser APIs and runs in Node.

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
    lit = a < 1 || a > 359 ? '' : `<path class="nm-lit" d="M12 2A${r} ${r} 0 0 ${limb} 12 22A${bulge} ${r} 0 0 ${back} 12 2Z"/>`;
  return (
    `<svg class="nm-moon" viewBox="0 0 24 24" width="${size}" height="${size}" aria-hidden="true"${south ? ' style="transform:scaleX(-1)"' : ''}>` +
    `<circle class="nm-dark" cx="12" cy="12" r="${r}"/>${lit}<circle class="nm-rim" cx="12" cy="12" r="${r}"/></svg>`
  );
}

const CSS = `
.nm-moon .nm-dark{fill:currentColor;opacity:.13}
.nm-moon .nm-lit{fill:currentColor}
.nm-moon .nm-rim{fill:none;stroke:currentColor;stroke-opacity:.38;stroke-width:.8}
.nm-hero{display:flex;align-items:center;gap:14px;margin:6px 0 14px}
.nm-hero .nm-moon{flex:none;color:var(--gold)}
.nm-hero b{display:block;font-size:18px}
.nm-hero span,.nm-empty,.nm-next{color:var(--soft);font-size:14px}
.nm-wheel{display:grid;grid-template-columns:repeat(8,1fr);gap:2px;margin:0 0 14px;padding:0;list-style:none}
.nm-phase{display:flex;flex-direction:column;align-items:center;gap:3px;font-size:13px;font-variant-numeric:tabular-nums}
.nm-phase.nm-unseen{opacity:.38}
.nm-phase.nm-top{color:var(--gold)}
.nm-tonight{display:flex;align-items:center;gap:10px;margin:0 0 6px}
.nm-next{margin:0}
#moonSeen{display:block}
#moonSeen:empty{display:none}
.nm-see,.nm-noted{margin-top:8px;font:inherit;font-size:14px;letter-spacing:normal;text-transform:none}
.nm-see{padding:6px 14px;border-radius:999px;border:1px solid var(--gold);background:none;color:var(--gold);cursor:pointer}
.nm-noted{display:block;color:var(--soft);font-weight:450}
`;
function style() {
  if (document.getElementById('nm-style')) return;
  const sheet = document.createElement('style');
  sheet.id = 'nm-style';
  sheet.textContent = CSS;
  document.head.append(sheet);
}

// The place saved in the app, if any, only to know which way up the Moon looks.
function southern() {
  try {
    return JSON.parse(localStorage.getItem('nightsky.place'))?.[1] < 0;
  } catch {
    return false;
  }
}
const nights = (n) => (n === 1 ? '1 night' : n + ' nights');
const day = (date) => date.toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' });

export function renderHero({ top, counts, nights: total }, south) {
  if (top < 0)
    return '<p class="nm-empty">No sightings yet. When you can see the Moon, tap it on the sky chart and choose “I see it”.</p>';
  return (
    `<div class="nm-hero">${phaseIcon(top * 45, 56, south)}<div><b>${PHASE_NAMES[top]}</b>` +
    `<span>Your most-seen phase, on ${nights(counts[top])}${total > counts[top] ? ' of ' + total : ''}.</span></div></div>`
  );
}

export function renderWheel({ counts, top }, south) {
  return (
    '<ol class="nm-wheel" aria-label="Nights you have seen each phase">' +
    PHASE_NAMES.map(
      (name, i) =>
        `<li class="nm-phase${counts[i] ? '' : ' nm-unseen'}${i === top ? ' nm-top' : ''}" title="${name}" aria-label="${name}: ${nights(counts[i])}">` +
        `${phaseIcon(i * 45, 26, south)}<span aria-hidden="true">${counts[i] || '·'}</span></li>`,
    ).join('') +
    '</ol>'
  );
}

export function renderTonight(now, south, seen) {
  const moon = moonAt(now);
  return (
    `<p class="nm-tonight">${phaseIcon(moon.angle, 26, south)}<span><b>Tonight</b> · ${moon.name}, ${Math.round(moon.illumination * 100)}% lit${seen ? ' · seen' : ''}</span></p>` +
    `<p class="nm-next">New Moon ${day(nextPhase(now, 0))} · Full Moon ${day(nextPhase(now, 180))}</p>`
  );
}

async function renderSection(el, store) {
  style();
  const now = Date.now(),
    south = southern(),
    counted = tally(await store.byType('moon'));
  el.innerHTML =
    renderHero(counted, south) + renderWheel(counted, south) + renderTonight(now, south, !!(await seenTonight(store, now)));
}

// ---- The "I see it" moment on the chart ----

function renderAction(slot, api, { live, seen }) {
  style();
  const noted = (text) => (slot.innerHTML = `<span class="nm-noted">${text}</span>`);
  if (seen) return noted('Seen tonight');
  if (!live) return void (slot.innerHTML = '');
  slot.innerHTML = '<button class="nm-see" type="button">I see it</button>';
  slot.firstChild.onclick = async () => {
    slot.firstChild.disabled = true;
    try {
      const store = await api.getStore(),
        { event } = await logSighting(store, api.log),
        index = phaseOf(event),
        count = tally(await store.byType('moon')).counts[index];
      noted(`Noted · ${PHASE_NAMES[index]} seen on ${nights(count)}`);
    } catch {
      noted('Couldn’t save that');
    }
  };
}

export function init(api) {
  api.registerSection({
    id: 'moon',
    title: 'Moon',
    order: 30,
    render: async (el) => renderSection(el, await api.getStore()),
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
