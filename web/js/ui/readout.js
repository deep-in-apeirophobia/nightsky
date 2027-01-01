// The strip near the top that names the chosen star, or says something in passing.

import { directionName, separation } from '../astronomy/coordinates.js';
import { phaseName } from '../astronomy/moon.js';
import { moon } from '../astronomy/stars.js';
import { showOnScreen, steerGuide } from '../features/guide.js';
import { openMoonPanel } from '../features/moon-panel.js';
import { $, button } from '../lib/dom.js';
import { icon } from '../lib/icons.js';
import { app, requestDraw } from '../state.js';
import { wake } from './calm.js';
import { clearSelection } from './selection.js';

let noteTimer;

// `extra` is markup for buttons beside the text.
export function showReadout(html, extra = '') {
  clearTimeout(noteTimer);
  const box = $('readout'),
    wasOpen = !box.hidden;
  box.hidden = false;
  requestDraw();
  if (wasOpen) {
    box.firstElementChild.innerHTML = html;
    // Replace the extra buttons only when they change, so a press in progress isn't lost.
    const more = $('readMore');
    if (more.dataset.html !== extra) more.innerHTML = more.dataset.html = extra;
    return;
  }
  box.innerHTML = `<div>${html}</div><span id="readMore">${extra}</span>${button('dismiss', icon('close'), '', 'Close')}`;
  $('readMore').dataset.html = extra;
  $('readMore').onclick = (e) => {
    if (e.target.closest('#moonMore')) openMoonPanel('tonight');
    if (e.target.closest('#onScreen')) showOnScreen(app.guide.s);
  };
  $('dismiss').onclick = clearSelection;
  wake();
}

export function hideReadout() {
  clearTimeout(noteTimer);
  $('readout').hidden = true;
  requestDraw();
}

// A passing remark: it leaves by itself.
export function showNote(text) {
  showReadout(text);
  noteTimer = setTimeout(hideReadout, 5000);
}

// What there is to say about the selected star, or the two being measured.
export function describeSelection() {
  const [s, other] = app.selected;
  if (!s) return;
  if (app.guide?.s === s) return steerGuide(true);
  if (app.measuring) return describeGap(s, other);
  const where = `${s.alt.toFixed(1)}° high · ${s.az.toFixed(1)}° ${directionName(s.az)}`;
  if (s === moon) {
    const more = button('moonMore', icon('calendar'), 'square', 'Moon phases and calendar');
    showReadout(
      `<b>Moon</b> · ${phaseName(moon)}<small>${Math.round(moon.lit * 100)}% lit · ${where}</small>`,
      more,
    );
  } else {
    const pattern = s.pattern ? ` · ${s.pattern}` : '';
    showReadout(`<b>${s.name}</b>${pattern}<small>${where} · mag ${s.magnitude.toFixed(1)}</small>`);
  }
}

function describeGap(s, other) {
  if (!other) return showReadout(`<b>${s.name}</b> · Pick a second star`);
  const gap = separation(s, other),
    size = `${gap.toFixed(2)}° · ${(gap / 10).toFixed(1)} fists at arm’s length`;
  showReadout(`<b>${s.name} → ${other.name}</b><small>${size}</small>`);
}
