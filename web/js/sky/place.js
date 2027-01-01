// Where the sky is seen from, and the selector that sets it.

import { cities } from '../data/cities.js';
import { dissolve } from '../draw/canvas.js';
import { openSky } from '../features/mode.js';
import { stopMotion } from '../features/motion.js';
import { beginTour } from '../features/tour.js';
import { $ } from '../lib/dom.js';
import { abs, clamp } from '../lib/math.js';
import { MINUTE } from '../lib/time.js';
import { lookFrom } from './camera.js';
import { followClock, timeAhead, updateClock } from './clock.js';
import { placed, savePlace, savedPlace } from './saved-place.js';
import { SKY, app, chart } from '../state.js';
import { showMenu } from '../ui/menu.js';
import { closePanel, openPanel } from '../ui/panel.js';
import { showNote, showReadout } from '../ui/readout.js';

// Which way to face at first: toward the stars that turn, away from the pole on show.
export const facing = ({ lat }) => (lat < 0 ? 180 : 0);

// Change place, keeping the time: the present, if the chart followed it.
export function changePlace(place, toNow = chart.live) {
  const time = timeAhead();
  stopMotion();
  savePlace(place);
  showMenu(false);
  dissolve();
  lookFrom({ ...place }, time, facing(place), 32);
  updatePlaceOptions();
  if (toNow) followClock();
  else updateClock();
  if (app.tourPending || app.tour) beginTour(app.tourPending?.from);
}

// The selector waits at the foot of the sky until it has an answer, then moves into the menu.
export function updatePlaceOptions() {
  const { name, lat, lon } = chart.place,
    isCity = placed && cities.some((city) => city.name === name),
    home = placed ? $('site') : $('where'),
    current = !placed ? 'Choose your place' : name === 'Custom' ? 'Coordinates' : name,
    choices = cities.map(
      (city, i) =>
        `<option value="${i}"${isCity && city.name === name ? ' selected' : ''}>${city.name}</option>`,
    );
  $('placeSelect').innerHTML =
    `${isCity ? '' : `<option value="here" selected>${current}</option>`}${choices.join('')}<option value="custom">Coordinates…</option>`;
  if ($('placeBox').parentElement !== home) home.prepend($('placeBox'));
  $('where').hidden = app.mode !== SKY || placed;
  $('site').hidden = app.mode !== SKY || !placed;
  $('coords').textContent =
    `${abs(lat).toFixed(2)}° ${lat < 0 ? 'S' : 'N'} · ${abs(lon).toFixed(2)}° ${lon < 0 ? 'W' : 'E'}`;
}

export async function locateMe() {
  const button = $('locate');
  if (button.classList.contains('busy')) return;
  button.classList.add('busy');
  showReadout('Finding your location…');
  const place = navigator.geolocation ? await currentPlace() : null;
  button.classList.remove('busy');
  if (app.mode !== SKY) return;
  if (!place) {
    showMenu(false);
    return showNote('Couldn’t get your location. Pick a city or enter coordinates.');
  }
  changePlace(place, true);
  showNote('Your sky, right now · Your location stays on this device');
}

// From the device, or null. The browser's own timeout doesn't cover an unanswered permission prompt,
// so keep one here too.
export async function currentPlace() {
  const timeout = savedPlace() ? 6000 : 15000;
  try {
    const { coords } = await new Promise((resolve, reject) => {
      setTimeout(reject, timeout);
      navigator.geolocation.getCurrentPosition(resolve, reject, { timeout, maximumAge: 5 * MINUTE });
    });
    return {
      name: 'My location',
      lat: clamp(coords.latitude, -89.99, 89.99),
      lon: coords.longitude,
      zone: -new Date().getTimezoneOffset() / 60,
    };
  } catch {
    return null;
  }
}

export function openCoordinates() {
  const { lat, lon, zone } = chart.place;
  openPanel(
    'Your coordinates',
    `<form id="siteForm">
      <div class="row">
        <label>Latitude (+ north)<input type="number" step="any" min="-89.99" max="89.99" required id="lat" value="${lat}"></label>
        <label>Longitude (+ east)<input type="number" step="any" min="-180" max="180" required id="lon" value="${lon}"></label>
      </div>
      <label>Hours from UTC<input type="number" step=".25" min="-12" max="14" id="zone" required value="${zone}"></label>
      <p>Check the offset for daylight saving time. Your coordinates stay on this device.</p>
      <button class="primary entry">Use these coordinates</button>
    </form>`,
  );
  $('siteForm').onsubmit = (e) => {
    e.preventDefault();
    const place = { name: 'Custom', lat: +$('lat').value, lon: +$('lon').value, zone: +$('zone').value };
    closePanel();
    changePlace(place);
  };
}

// For callers that need a place: point at the selector.
export function askForPlace() {
  closePanel();
  if (app.mode !== SKY) openSky();
  if (placed) showMenu(true);
  const select = $('placeSelect');
  select.focus();
  try {
    select.showPicker();
  } catch {} // some browsers open it only for a tap
  if (!placed) showNote('Pick your place below, or tap the arrow beside it to use where you are');
}
