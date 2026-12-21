// Settings › Moon: the phase seen most, how often each was seen, and what
// the Moon is doing tonight. Fetched when the page is opened. Layout comes
// from the app's UI kit; only the row of eight phases is this file's own.

import { ui } from './index.js';
import { moonAt, nextPhase, PHASE_NAMES } from './moon.js';
import { nights, phaseIcon, seenTonight, southern, tally } from './moonlog.js';

const CSS = `
.moon-wheel{display:grid;grid-template-columns:repeat(8,1fr);gap:2px;margin:14px 0;padding:0;list-style:none}
.moon-wheel li{display:flex;flex-direction:column;align-items:center;gap:4px;min-width:0;color:var(--paper);font-size:13px;font-variant-numeric:tabular-nums}
.moon-wheel li.unseen{opacity:.4}
.moon-wheel li.top{color:var(--gold)}
`;
function style() {
  if (document.getElementById('moonStyle')) return;
  document.head.append(Object.assign(document.createElement('style'), { id: 'moonStyle', textContent: CSS }));
}
const day = (date) => date.toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' });

/** The most-seen phase as { title, subtitle, angle }, or null with nothing seen. */
export function hero({ top, counts, nights: total }) {
  if (top < 0) return null;
  return {
    title: PHASE_NAMES[top],
    subtitle: `Your most-seen phase, on ${nights(counts[top])}${total > counts[top] ? ' of ' + total : ''}`,
    angle: top * 45,
  };
}

export function renderWheel({ counts, top }, south) {
  return (
    '<ol class="moon-wheel" aria-label="Nights you have seen each phase">' +
    PHASE_NAMES.map(
      (name, i) =>
        `<li class="${counts[i] ? '' : 'unseen'}${i === top ? ' top' : ''}" title="${name}" aria-label="${name}: ${nights(counts[i])}">` +
        `${phaseIcon(i * 45, 26, south)}<span aria-hidden="true">${counts[i] || '·'}</span></li>`,
    ).join('') +
    '</ol>'
  );
}

export async function render(page, hub, store) {
  style();
  const { empty, heading, item, list } = ui(),
    now = Date.now(),
    south = southern(),
    counted = tally(await store.byType('moon')),
    seen = !!(await seenTonight(store, now)),
    moon = moonAt(now),
    most = hero(counted);
  if (!page.isConnected) return;
  page.innerHTML =
    (most
      ? list(item({ art: phaseIcon(most.angle, 48, south), title: most.title, subtitle: most.subtitle }), 'Most seen') + renderWheel(counted, south)
      : empty({ icon: 'moon', title: 'No sightings yet', text: 'When you can see the Moon, tap it on the sky chart and choose “I see it”.' })) +
    heading('Coming up') +
    list(
      [
        item({ art: phaseIcon(moon.angle, 26, south), title: 'Tonight · ' + moon.name, subtitle: Math.round(moon.illumination * 100) + '% lit' + (seen ? ' · seen' : '') }),
        item({ art: phaseIcon(0, 26, south), title: 'New Moon', value: day(nextPhase(now, 0)) }),
        item({ art: phaseIcon(180, 26, south), title: 'Full Moon', value: day(nextPhase(now, 180)) }),
      ],
      'Coming up',
    );
}
