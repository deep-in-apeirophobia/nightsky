// Choosing a star, by a tap or from a list.

import { moon, star } from '../astronomy/stars.js';
import { challenges } from '../data/challenges.js';
import { NORTH_HORIZON, SOUTH_HORIZON, SOUTH_POLE } from '../data/star-ids.js';
import { scenePoint } from '../draw/challenge.js';
import { tapTarget } from '../features/challenges.js';
import { $ } from '../lib/dom.js';
import { hypot, max } from '../lib/math.js';
import { CHALLENGE, SKY, app, quest, requestDraw } from '../state.js';
import { isCalm, wake } from './calm.js';
import { closePanel, openPanel } from './panel.js';
import { describeSelection, hideReadout } from './readout.js';
import { showTimeline } from './timeline.js';

export function tapSky(x, y) {
  const reach = (s) => (s === moon ? max(15, moon.r + 6) : 15),
    // Brighter wins a close call, but no more than Sirius does, so the Moon doesn't take taps on its
    // neighbours.
    score = ({ s, distance }) => distance + max(s.magnitude, -1.5) * 1.3,
    [nearest] = app.inView
      .map(({ s, x: sx, y: sy }) => ({ s, distance: hypot(x - sx, y - sy) }))
      .filter(({ s, distance }) => distance < reach(s))
      .sort((a, b) => score(a) - score(b));
  if (!nearest) {
    // The first tap brings the controls back, or puts the timeline away. The next one lets go of the star.
    if (isCalm()) return wake();
    if (!$('timeline').hidden) return showTimeline(false);
    return clearSelection();
  }
  wake();
  selectStar(nearest.s);
}

export function selectStar(s) {
  if (app.guide && app.guide.s !== s) app.guide = null;
  const [first] = app.selected,
    isSecond = app.measuring && app.selected.length === 1 && first !== s;
  app.selected = isSecond ? [first, s] : [s];
  describeSelection();
  requestDraw();
}

export function clearSelection() {
  app.guide = null;
  app.selected = [];
  hideReadout();
}

const horizonNames = {
  [NORTH_HORIZON]: 'North horizon below Polaris',
  [SOUTH_POLE]: 'South celestial pole',
  [SOUTH_HORIZON]: 'South horizon below the pole',
};
export const targetName = (id) => horizonNames[id] ?? star(id).name;

// Everything that can be tapped, as buttons. A tap here selects and scores as one on the sky does.
export function openTargetList() {
  if (app.mode === SKY) openStarList();
  else if (app.mode === CHALLENGE && !quest.victory) openChallengeList();
}

const entry = (i, name, info, disabled = false) =>
  `<button class="entry" id="object${i}"${disabled ? ' disabled' : ''}>${name}<span>${info}</span></button>`;

function openStarList() {
  const list = app.inView
      .map(({ s }) => s)
      .sort((a, b) => a.magnitude - b.magnitude)
      .slice(0, 30),
    entries = list.map((s, i) => entry(i, s.name, `${Math.round(s.alt)}° high · ${Math.round(s.az)}°`));
  openPanel(
    'Brightest stars in view',
    `<p>Select a star for details. The angles give height and bearing from north.</p>
    ${entries.join('') || '<p>Zoom out to bring more stars into view.</p>'}`,
  );
  list.forEach((s, i) => {
    $(`object${i}`).onclick = () => {
      closePanel();
      selectStar(s);
    };
  });
}

function openChallengeList() {
  const { name, task, targets } = challenges[quest.level],
    entries = targets.map((id, i) => {
      const lit = quest.found.has(id);
      return entry(i, targetName(id), lit ? 'Lit' : 'Select', lit);
    });
  openPanel(name, `<p>${task}</p>${entries.join('')}`);
  targets.forEach((id, i) => {
    const item = $(`object${i}`);
    item.onclick = () => {
      tapTarget(...scenePoint(id));
      if (quest.victory) return closePanel();
      item.disabled = true;
      item.querySelector('span').textContent = 'Lit';
      $('panel').querySelector('.entry:not(:disabled)')?.focus();
    };
  });
}
