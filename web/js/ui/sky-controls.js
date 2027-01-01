// The tools of the live sky: find, measure, layers, the Moon and the place selector.

import { cities } from '../data/cities.js';
import { openMoonPanel } from '../features/moon-panel.js';
import { $ } from '../lib/dom.js';
import { updateClock } from '../sky/clock.js';
import { changePlace, locateMe, openCoordinates, updatePlaceOptions } from '../sky/place.js';
import { app, options } from '../state.js';
import { closePanel, openPanel } from './panel.js';
import { hideReadout, showReadout } from './readout.js';
import { openStarFinder } from './star-finder.js';

export function initSkyControls() {
  $('find').onclick = openStarFinder;
  $('layers').onclick = openLayers;
  $('moonTool').onclick = () => openMoonPanel();
  $('measure').onclick = toggleMeasuring;
  $('locate').onclick = locateMe;
  $('placeSelect').onchange = (e) => {
    const { value } = e.target;
    if (value === 'custom') {
      // Back to the current place, in case the form is closed.
      updatePlaceOptions();
      openCoordinates();
    } else if (value !== 'here') changePlace(cities[value]);
  };
}

// Show the sky's controls for the current place and settings.
export function updateSkyControls() {
  updatePlaceOptions();
  $('measure').setAttribute('aria-pressed', app.measuring);
  updateClock();
}

export function toggleMeasuring() {
  closePanel();
  app.measuring = !app.measuring;
  $('measure').setAttribute('aria-pressed', app.measuring);
  app.selected = [];
  if (app.measuring) showReadout('Tap two stars to measure their separation.');
  else hideReadout();
}

const skies = [
  [6.2, 'Dark countryside'],
  [4.6, 'Suburbs'],
  [3.2, 'Bright city'],
];

function openLayers() {
  const checkbox = (id, on, label) =>
    `<label><input id="${id}" type="checkbox"${on ? ' checked' : ''}>${label}</label>`;
  openPanel(
    'Map layers',
    `${checkbox('names', options.names, 'Names')}
    ${checkbox('lines', options.lines, 'Constellation lines')}
    ${checkbox('grid', options.grid, 'Altitude and azimuth grid')}
    <label>Sky brightness<select id="mag">
      ${skies.map(([magnitude, name]) => `<option value="${magnitude}">${name} · mag ${magnitude}</option>`).join('')}
    </select></label>
    <p style="margin-top:9px">Only complete patterns get outlines. A brighter sky can hide even a familiar shape.</p>`,
  );
  $('mag').value = options.faintest;
  $('panel').onchange = () => {
    // Other panels have fields too.
    if (!$('names')) return;
    options.names = $('names').checked;
    options.lines = $('lines').checked;
    options.grid = $('grid').checked;
    options.faintest = +$('mag').value;
    app.selected = [];
    hideReadout();
  };
}
