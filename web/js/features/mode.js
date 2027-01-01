// Going between the live sky and the challenges.

import { cities } from '../data/cities.js';
import { canvas, dissolve } from '../draw/canvas.js';
import { clearNames } from '../draw/names.js';
import { forgetNamed } from '../draw/patterns.js';
import { resize } from '../draw/render.js';
import { track } from './analytics.js';
import { stopMotion, updateMotionControls } from './motion.js';
import { endTour } from './tour.js';
import { $, main } from '../lib/dom.js';
import { recall, remember } from '../lib/storage.js';
import { lookFrom } from '../sky/camera.js';
import { followClock, stopClock, timeAhead } from '../sky/clock.js';
import { facing } from '../sky/place.js';
import { savedPlace } from '../sky/saved-place.js';
import { FILM, SKY, app, chart, options, quest, view } from '../state.js';
import { endGesture } from '../ui/gestures.js';
import { closePanel } from '../ui/panel.js';
import { hideReadout, showNote } from '../ui/readout.js';
import { updateSkyControls } from '../ui/sky-controls.js';
import { showTimeline, stopScrubbing } from '../ui/timeline.js';

let leftSky = null; // how the live sky was when a challenge took over

// Put away whatever belongs to the old mode and show the controls of the new one.
export function setMode(mode) {
  const live = mode === SKY;
  endTour();
  stopMotion();
  clearNames();
  forgetNamed();
  endGesture();
  stopClock();
  clearTimeout(quest.timer);
  closePanel();
  hideReadout();
  showTimeline(false);
  stopScrubbing();
  app.mode = mode;
  main.classList.toggle('free', live);
  for (const id of ['hud', 'game']) $(id).hidden = !live;
  for (const id of ['explore', 'switch', 'mission', 'status', 'hint']) $(id).hidden = live;
  $('skyList').hidden = mode === FILM;
  $('aim').hidden = false;
  $('pointMenu').hidden = true;
  if (!live) $('where').hidden = $('site').hidden = true;
  updateMotionControls();
  canvas.setAttribute(
    'aria-label',
    live
      ? 'Drag to pan. Arrow keys turn, plus and minus zoom, Enter selects the center.'
      : 'Sky challenge. Tap the targets or use Tab to focus the sky and arrow keys to select stars.',
  );
}

export function rememberSky() {
  const { az, pitch, zoom, home } = view;
  leftSky = {
    chart: { place: chart.place, time: timeAhead() },
    live: chart.live,
    view: { az, pitch, zoom, home },
    options: { ...options },
    measuring: app.measuring,
  };
}

// The live sky opens where it was left, or on the present.
export function openSky() {
  if (app.mode === SKY) return;
  track('sky opened');
  dissolve();
  setMode(SKY);
  quest.victory = false;
  if (leftSky) {
    const { names, lines, grid, faintest } = leftSky.options;
    Object.assign(chart, leftSky.chart, { spin: 0 });
    Object.assign(view, leftSky.view);
    Object.assign(options, { names, lines, grid, faintest });
    app.measuring = leftSky.measuring;
    app.selected = [];
  } else {
    const place = savedPlace() ?? { ...cities[0] };
    lookFrom(place, Date.now(), facing(place), 31);
    options.lines = options.names = true;
    options.faintest = 6.2;
  }
  if (!leftSky || leftSky.live) followClock();
  updateSkyControls();
  resize();
  if (!recall('shown', false)) showNote('Drag to turn · Pinch to zoom · Tap a star');
  remember('shown', true);
}
