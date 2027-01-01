// Following a phone: asking for its sensors, finding north, and letting go again.

import { dissolve } from '../draw/canvas.js';
import { showOnScreen, startGuide } from './guide.js';
import { openSky } from './mode.js';
import { beginTour, updateTourCard } from './tour.js';
import { $, button, main, reducedMotion } from '../lib/dom.js';
import { icon } from '../lib/icons.js';
import { abs, clamp, signedAngle } from '../lib/math.js';
import { altitudeOf, azimuthOf } from '../lib/vectors.js';
import { chase, lookFrom } from '../sky/camera.js';
import { returnToNow } from '../sky/clock.js';
import { askForPlace, currentPlace, facing } from '../sky/place.js';
import { hasPlace, isValid, savePlace, savedPlace } from '../sky/saved-place.js';
import { forgetReadings, pointing, takeReading } from '../sky/sensor.js';
import { SKY, app, chart, motion, requestDraw, view } from '../state.js';
import { wake } from '../ui/calm.js';
import { closePanel, openPanel } from '../ui/panel.js';
import { hideReadout } from '../ui/readout.js';
import { updateSkyControls } from '../ui/sky-controls.js';

// Whether this is a phone that can lead the way in the real sky.
export const phoneSky = () =>
  matchMedia('(pointer:coarse)').matches && !!window.DeviceOrientationEvent && window.isSecureContext;

let request = 0, // counts attempts, so an answer that comes late is ignored
  noReadings, // gives up when the sensors stay silent
  noCompass, // asks for north when there is no compass
  hasFollowed = false; // once it has worked, it can start again without any screens in between

// Show the controls that fit, whether or not the view follows a phone.
export function updateMotionControls() {
  const aim = $('aim'),
    { tracking } = motion;
  if (app.mode === SKY) {
    // Dragging the sky stops it following the phone, and this starts it again.
    aim.className = 'glass';
    aim.innerHTML = icon('phone');
    aim.ariaLabel = aim.title = 'Follow my phone';
    aim.hidden = tracking || !!app.tour || !phoneSky();
  } else {
    aim.className = 'primary';
    aim.innerHTML = `${icon('phone')}Point at sky`;
    aim.removeAttribute('aria-label');
  }
  main.classList.toggle('tracking', tracking);
  $('realign').hidden = $('reticle').hidden = !tracking;
  $('realign').textContent =
    motion.source === 'relative' ? 'Aligned by hand · Set north again' : 'Compass estimate · Align to north';
  if (app.tour) updateTourCard();
}

export function stopMotion() {
  request++;
  clearTimeout(noReadings);
  clearTimeout(noCompass);
  noCompass = 0;
  window.removeEventListener('deviceorientationabsolute', onOrientation);
  window.removeEventListener('deviceorientation', onOrientation);
  if (motion.tracking) {
    view.settling = !reducedMotion;
    view.pitch = clamp(view.pitch, 0, 90);
  }
  app.aimed = app.guide = null;
  motion.tracking = motion.aligning = false;
  forgetReadings();
  updateMotionControls();
  requestDraw();
}

function listen() {
  noReadings = setTimeout(
    () =>
      offerTouch(
        'No orientation readings arrived. Check motion permissions or try a phone with orientation sensors.',
      ),
    4500,
  );
  window.addEventListener('deviceorientationabsolute', onOrientation);
  window.addEventListener('deviceorientation', onOrientation);
}

function onOrientation(e) {
  if (!takeReading(e)) return;
  clearTimeout(noReadings);
  if (motion.tracking) return;
  if (motion.source === 'relative') {
    // A compass reading may still be on its way.
    if (!noCompass && !motion.aligning) noCompass = setTimeout(alignNorth, 550);
    return;
  }
  clearTimeout(noCompass);
  noCompass = 0;
  startFollowing();
}

function startFollowing() {
  if (!motion.tracking) {
    motion.tracking = hasFollowed = true;
    updateMotionControls();
    view.settling = false;
    chase({ zoom: 1.7 }, 0.45);
    returnToNow();
  }
  motion.aligning = false;
  // Go on with whatever this was for.
  const { tourPending, guidePending } = app;
  app.guidePending = null;
  closePanel();
  hideReadout();
  wake();
  if (tourPending) beginTour(tourPending.from);
  else if (guidePending) startGuide(guidePending);
}

// For the panels shown before the view follows: closing one means giving up.
function whenClosed() {
  if (!motion.tracking) stopMotion();
  motion.aligning = false;
}

function alignNorth() {
  const noCompassNote =
      '<p>Your phone isn’t sharing a compass heading, so the map needs to know where north is.</p>',
    touchButton = ` ${button('noNorth', 'Use touch instead')}`;
  motion.aligning = true;
  openPanel(
    'Find north',
    `${motion.source === 'relative' ? noCompassNote : ''}
    <p>Aim the back of your phone at the horizon directly north. Use a known landmark or a separate compass to check true north.</p>
    <p role="status" id="levelNote"></p>
    ${button('setNorth', 'Set north', 'primary')}${motion.tracking ? '' : touchButton}`,
    { whenClosed },
  );
  $('setNorth').onclick = () => {
    if (!motion.latest) return;
    const { forward } = pointing();
    if (abs(forward[2]) > 0.65) {
      $('levelNote').textContent = 'Hold the phone upright, with its back facing the horizon.';
      return;
    }
    motion.northCorrection += azimuthOf(forward);
    startFollowing();
  };
  if (!motion.tracking)
    $('noNorth').onclick = () => {
      const { tourPending } = app;
      stopMotion();
      closePanel();
      openSky();
      if (tourPending) beginTour(tourPending.from);
    };
}

// Once you can see the real star, pin the map to it. Compasses drift.
export function alignToStar(target) {
  openPanel(
    'Match the real sky',
    `<p>If the map sits to one side of the real stars, fix it here. Find the real <b>${target.name}</b>, hold the phone so the circle covers it, then tap.</p>
    <p role="status" id="levelNote"></p>
    ${button('setNorth', `The circle is on ${target.name}`, 'primary')}`,
    { whenClosed },
  );
  $('shade').classList.add('clear');
  $('setNorth').onclick = () => {
    const { forward } = pointing(),
      altitude = altitudeOf(forward);
    if (abs(altitude - target.alt) > 18 || altitude > 80) {
      $('levelNote').textContent =
        `${target.name} should be about ${Math.round(target.alt)}° up. Try again when you’re on it.`;
      return;
    }
    motion.northCorrection += signedAngle(azimuthOf(forward) - target.az);
    closePanel();
    requestDraw();
  };
}

// When the phone can't lead, the same sky works by touch.
function offerTouch(reason) {
  const { tourPending, guidePending } = app;
  app.guidePending = null;
  stopMotion();
  openPanel(
    'Explore by touch',
    `<p>${reason}</p>
    <p>Drag the sky to look around, pinch to zoom and tap a star to identify it.</p>
    ${button('manual', 'Open sky', 'primary')} ${button('pickSite', 'Set location')}`,
  );
  $('manual').onclick = () => {
    closePanel();
    openSky();
    if (tourPending) beginTour(tourPending.from);
    else if (guidePending) showOnScreen(guidePending);
  };
  $('pickSite').onclick = () => {
    openSky();
    askForPlace();
    app.tourPending = tourPending;
  };
}

function offerMotion() {
  app.tourPending = null;
  if (!window.DeviceOrientationEvent || !window.isSecureContext)
    return offerTouch('Open Nightsky directly in a secure browser on a phone with motion sensors.');
  const saved = savedPlace();
  openPanel(
    'Point at sky',
    `<p>Hold your phone up like a window. The map follows where its back points, using motion and your observing location. No camera access is needed.</p>
    <p>Sensor readings stay on your device. Compass headings can drift. Check alignment against a landmark.</p>
    ${button('enableMotion', 'Use current location', 'primary entry')}
    ${saved ? button('savedMotion', 'Use saved location', 'entry') : ''}
    ${button('pickSite', 'Choose a place manually', 'entry')}`,
  );
  $('enableMotion').onclick = () => connectMotion(null);
  if (saved) $('savedMotion').onclick = () => connectMotion(saved);
  $('pickSite').onclick = () => {
    openSky();
    askForPlace();
  };
}

// Start following the phone from `place`, or from wherever the device says it is.
export async function connectMotion(place) {
  const mine = ++request,
    resuming = hasFollowed && app.mode === SKY && place === chart.place;
  // This must come first: browsers only ask in direct answer to a tap.
  const permission = askPermission();
  if (resuming) $('aim').classList.add('busy');
  else showWaiting();
  const allowed = await permission;
  if (mine !== request) return;
  if (!allowed)
    return offerTouch(
      'Motion access is off. You can allow motion in your browser’s site settings and try again.',
    );
  if (resuming) return listen();
  if (!place) {
    $('motionStatus').textContent = 'Finding your location…';
    place = (await currentPlace()) || savedPlace();
    if (mine !== request) return;
    if (!place)
      return offerTouch(
        'Location is unavailable. Set a nearby city or enter coordinates, then point your phone from there.',
      );
  }
  if (!isValid(place)) return offerTouch('Choose a valid observing location first.');
  closePanel();
  openSky();
  dissolve();
  lookFrom(place, Date.now(), facing(place), 32);
  savePlace(place);
  updateSkyControls();
  openPanel(
    'Point at sky',
    '<p id="motionStatus">Lift your phone and turn it gently to start tracking.</p>',
    {
      whenClosed,
    },
  );
  listen();
}

// Resolves to whether the sensors may be used. Only iPhones ask.
async function askPermission() {
  try {
    const answer = await window.DeviceOrientationEvent.requestPermission?.(true);
    return !answer || answer === 'granted';
  } catch {
    return false;
  }
}

function showWaiting() {
  openPanel(
    'Looking for the sky',
    `<p role="status" id="motionStatus">Waiting for motion access…</p>
    ${button('skipWait', 'Choose a place instead', 'entry')}`,
    { whenClosed },
  );
  $('skipWait').onclick = () => {
    const { tourPending } = app;
    stopMotion();
    openSky();
    askForPlace();
    app.tourPending = tourPending;
  };
}

function onVisibility() {
  const waiting = $('motionStatus') || motion.aligning || $('aim').matches('.busy');
  if (!document.hidden || !(motion.tracking || waiting)) return;
  const isMine = $('motionStatus') || $('setNorth');
  stopMotion();
  if (isMine) closePanel();
}

export function initMotion() {
  $('aim').onclick = () => (app.mode === SKY && hasPlace() ? connectMotion(chart.place) : offerMotion());
  $('realign').onclick = alignNorth;
  $('pointMenu').onclick = offerMotion;
  window.addEventListener('pagehide', stopMotion);
  document.addEventListener('visibilitychange', onVisibility);
}
