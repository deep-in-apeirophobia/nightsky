// The guided tour: what is up right now from here, one stop at a time.
//
// `app.tour` while it runs: { stops, i, stop, wait, on, held, near, drawn, shot, steer }
//   wait    minutes until dark, or -1 if it stays light
//   on      the stop is in view: the flight has landed, or the phone points at it
//   held    for how many seconds it has been
//   near    how far its marks have faded in, and `drawn` how much of its lines are drawn (0–1)
//   shot    seconds into the shooting star that runs along a path
//   steer   what the card says about where to look

import { star } from '../astronomy/stars.js';
import { minutesToDark } from '../astronomy/sun.js';
import { linesOf } from '../data/patterns.js';
import { ACRUX, SOUTH_POLE } from '../data/star-ids.js';
import { ctx, dissolve, glow, line, ring } from '../draw/canvas.js';
import { colors, faded, mix } from '../draw/colors.js';
import { drawShootingStar } from '../draw/shooting-star.js';
import { announceArrival, drawArrow, pulse, steerWords } from './guide.js';
import { openSky } from './mode.js';
import { alignToStar, connectMotion, phoneSky, stopMotion, updateMotionControls } from './motion.js';
import { followsPath, planTour, stopDirection, stopStars, wayBetween, whereIs } from './tour-plan.js';
import { $, button, main, reducedMotion } from '../lib/dom.js';
import { icon } from '../lib/icons.js';
import { DEG, abs, catchUp, clamp, ease, hypot, max, min } from '../lib/math.js';
import { MINUTE, clockText } from '../lib/time.js';
import { altitudeOf, angleBetween, azimuthOf, middleOf, unit } from '../lib/vectors.js';
import { flyTo, lookFrom } from '../sky/camera.js';
import { cutToNow, setTime, updateClock } from '../sky/clock.js';
import { askForPlace, currentPlace } from '../sky/place.js';
import { directionOf, project } from '../sky/projection.js';
import { isValid, savePlace, savedPlace } from '../sky/saved-place.js';
import { localDate } from '../sky/time.js';
import { SKY, app, chart, motion, options, requestDraw, view } from '../state.js';
import { closePanel, openPanel } from '../ui/panel.js';
import { hideReadout } from '../ui/readout.js';
import { updateSkyControls } from '../ui/sky-controls.js';
import { playTone } from '../ui/sound.js';

export function startTour() {
  const canLead = phoneSky(),
    lead = `<p>Point your phone at the sky and an arrow leads you to each one.</p>
      ${button('tourPhone', 'Guide me with my phone', 'primary entry')}`;
  openPanel(
    'Tonight’s tour',
    `<p>A short walk through the stars that are up where you are, starting with whatever sets first. Each stop says where to look, which end to start from and how to tell it from its lookalike.</p>
    ${canLead ? lead : ''}
    ${button('tourTouch', 'Use my location on screen', canLead ? 'entry' : 'primary entry')}
    ${button('tourPlace', 'Choose a place', 'entry')}
    <p role="status" id="tourNote">Your location stays on this device.</p>`,
  );
  const fromStart = { from: 0 };
  if (canLead)
    $('tourPhone').onclick = () => {
      app.tourPending = fromStart;
      connectMotion(null);
    };
  $('tourPlace').onclick = () => {
    openSky();
    askForPlace();
    app.tourPending = fromStart;
  };
  $('tourTouch').onclick = tourFromHere;
}

async function tourFromHere() {
  const note = $('tourNote');
  note.textContent = 'Finding your location…';
  $('tourTouch').disabled = true;
  const place = (await currentPlace()) || savedPlace();
  // The panel was closed in the meantime.
  if (!note.isConnected) return;
  $('tourTouch').disabled = false;
  if (!isValid(place)) {
    note.textContent = 'Couldn’t get a location. Choose a place instead.';
    return;
  }
  closePanel();
  openSky();
  dissolve();
  lookFrom(place, Date.now(), 0, 32);
  savePlace(place);
  updateSkyControls();
  beginTour();
}

export function beginTour(from = 0) {
  app.tourPending = app.guidePending = app.guide = null;
  if (app.mode !== SKY) openSky();
  closePanel();
  app.selected = [];
  hideReadout();
  const wait = minutesToDark(Date.now(), chart.place);
  // The plan below reads the sky at the chart's time, so cut to it rather than sweep.
  if (wait > 0) {
    dissolve();
    setTime(Date.now() + wait * MINUTE);
    updateClock();
  } else cutToNow();
  options.lines = options.names = true;
  options.faintest = 6.2;
  app.tour = { stops: planTour(), i: -1, wait };
  main.classList.add('touring');
  $('tour').hidden = false;
  updateMotionControls();
  goToStop(min(from, app.tour.stops.length));
}

export function endTour() {
  if (!app.tour) return;
  app.tour = null;
  main.classList.remove('touring');
  $('tour').hidden = true;
  $('tour').replaceChildren();
  updateMotionControls();
  requestDraw();
}

function goToStop(i) {
  const { tour } = app,
    stop = tour.stops[i];
  Object.assign(tour, { i, stop, on: false, held: 0, drawn: 0, near: 0, shot: null });
  updateTourCard(true);
  requestDraw();
  if (stop && !motion.tracking) showStop();
}

// Turn to the stop, zoomed so that all of it fits above the card.
function showStop() {
  const { stop } = app.tour,
    along = followsPath(stop),
    list = (along ? stop.path : stopStars(stop)).map(directionOf),
    middle = middleOf(along ? [list[0], list.at(-1)] : list),
    reach = max(4, ...list.map((v) => angleBetween(v, middle))),
    room = min(view.w * 0.4, (view.deck - 96) * 0.4),
    zoom = clamp(room / (reach * DEG) / min(view.w * 0.47, view.h * 0.88), 0.72, 2.6);
  flyTo(azimuthOf(middle), clamp(altitudeOf(middle), 0, 90), zoom);
}

export function updateTourCard(isNew = false) {
  const { stop } = app.tour;
  $('tour').classList.toggle('enter', isNew);
  if (stop) showStopCard();
  else showEndCard();
}

function showEndCard() {
  const isEmpty = !app.tour.stops.length,
    [eyebrow, title, text] = isEmpty
      ? [
          'Nothing well placed',
          'Try again a little later',
          'No beginner pattern is high enough from here right now. The sky shifts by a fist and a half every hour.',
        ]
      : [
          '✦  Tour complete',
          'That’s your sky for now',
          'Come back in a couple of hours and the list changes as new stars rise.',
        ];
  $('tour').innerHTML = `
    <div class="eyebrow">${eyebrow}</div>
    <h2>${title}</h2>
    <p>${text}</p>
    <div class="row">
      ${isEmpty ? '' : button('tourAgain', 'Start over')}
      ${button('tourDone', 'Explore sky', 'primary')}
    </div>`;
  if (!isEmpty) $('tourAgain').onclick = () => goToStop(0);
  $('tourDone').onclick = endTour;
}

// A note on the first stop when it isn't dark yet.
function lightNote({ i, wait }) {
  if (i || !wait) return '';
  const text =
    wait > 0
      ? `It’s still light out, so this is your sky at ${clockText(localDate())}.`
      : 'The Sun stays up or close to it here today, so you may not see these.';
  return `<p class="check">${text}</p>`;
}

function showStopCard() {
  const { tour } = app,
    { stop, stops, i } = tour,
    { tracking } = motion,
    [, through, goal] = (stop.path || []).map(directionOf),
    how = stop.path && !stop.led && stop.solo ? stop.solo() : stop.look(goal && wayBetween(through, goal)),
    setsSoon = stop.left < 150 && !stop.led,
    buttons = [
      i && button('tourBack', icon('back'), 'square', 'Previous stop'),
      phoneSky() && button('tourMotion', tracking ? `${icon('pause')}Pause` : `${icon('phone')}Point phone`),
      tracking && stop.path && button('tourAlign', 'Align'),
      button('tourNext', `I see it${icon('next')}`, 'primary'),
    ].filter(Boolean);
  $('tour').innerHTML = `
    <div class="row spread">
      <div class="eyebrow">Stop ${i + 1} of ${stops.length}${setsSoon ? ' · sets soon' : ''}</div>
      ${button('tourEnd', icon('close'), 'square', 'End tour')}
    </div>
    <h2>${(stop.led && stop.title) || stop.name}</h2>
    <p id="steer" role="status"></p>
    <p>${how}</p>
    <p class="check"><b>Make sure.</b> ${stop.check}</p>
    ${lightNote(tour)}
    <div class="row">${buttons.join('')}</div>`;
  tour.steer = '';
  steerTour();
  $('tourEnd').onclick = () => {
    stopMotion();
    endTour();
  };
  $('tourNext').onclick = () => {
    playTone(i);
    goToStop(i + 1);
  };
  if ($('tourBack')) $('tourBack').onclick = () => goToStop(i - 1);
  if ($('tourMotion')) $('tourMotion').onclick = toggleMotion;
  if ($('tourAlign')) {
    const target = stop.path.at(-1);
    // The south pole has no star, so match the nearest bright one.
    $('tourAlign').onclick = () => alignToStar(star(target === SOUTH_POLE ? ACRUX : target));
  }
}

function toggleMotion() {
  if (motion.tracking) {
    stopMotion();
    showStop();
  } else {
    app.tourPending = { from: app.tour.i };
    connectMotion(chart.place);
  }
}

// Keep the card's line on where to look up to date.
function steerTour() {
  const { tour } = app,
    goal = stopDirection(tour.stop);
  let text = whereIs(goal);
  if (motion.tracking) text = tour.on ? 'You’re on it. Now look past the phone.' : steerWords(goal);
  if (text !== tour.steer) $('steer').textContent = tour.steer = text;
}

// Whether a pattern is the one the tour is showing.
export function isOnTour(pattern) {
  const trace = app.tour.stop?.trace;
  return !!trace && linesOf(pattern).flat().includes(trace[0][0]);
}

// Stars the current stop wants named.
export function tourStars() {
  const { stop, near } = app.tour;
  if (!stop || near < 0.5) return [];
  const ids = [
    ...(followsPath(stop) ? stop.path : []),
    ...(stop.names || []),
    ...(stop.path ? stop.path.slice(-1) : []),
  ];
  return [...new Set(ids)].filter((id) => id !== SOUTH_POLE).map(star);
}

// Draws the stop's lines and, with a phone, the arrow that leads there. Returns true while something is
// still changing.
export function drawTour(dt) {
  const { tour } = app,
    { stop } = tour;
  if (!stop) return false;
  const goal = stopDirection(stop),
    gap = angleBetween(goal, view.pose.forward),
    along = followsPath(stop),
    reach = along ? 8 : max(8, ...stopStars(stop).map((id) => angleBetween(directionOf(id), goal) * 0.6));
  checkArrival(dt, gap, reach);
  const closeBy = gap < 55 || !motion.tracking ? 1 : 0;
  tour.near = reducedMotion ? closeBy : tour.near + (closeBy - tour.near) * catchUp(dt, 0.4);
  tour.drawn = reducedMotion ? 1 : clamp(tour.drawn + (tour.on || along ? dt / 1.8 : 0), 0, 1);
  steerTour();
  ctx.globalAlpha = tour.near;
  if (along) drawPath(dt);
  else drawTrace(goal);
  if (motion.tracking) drawArrow(goal, clamp((gap - reach) / 8, 0, 1));
  ctx.globalAlpha = 1;
  const isAnimated = !reducedMotion && (motion.tracking || along);
  return isAnimated || tour.drawn < 1 || abs(tour.near - 1) > 0.01;
}

// On screen the stop is there when the flight lands. With a phone, hold it on target for a moment.
function checkArrival(dt, gap, reach) {
  const { tour } = app,
    { tracking } = motion,
    inside = tracking ? gap < (tour.on ? reach * 2.2 : reach) : !view.move;
  tour.held = inside ? tour.held + dt : 0;
  if (!tour.on && tour.held > (tracking ? 0.4 : 0)) {
    tour.on = true;
    if (tracking && !tour.drawn) announceArrival();
  } else if (tour.on && tracking && !inside) tour.on = false;
}

const gold = () => mix(colors.amber, colors.white, 0.3);

// From two stars on to a third, or to the south pole.
function drawPath(dt) {
  const { tour } = app,
    [a, b, end] = tour.stop.path.map(directionOf),
    // Straight across the sky is a curve on the screen.
    curve = Array.from({ length: 21 }, (_, i) =>
      project(unit(b.map((part, axis) => part + (end[axis] - part) * (i / 20)))),
    ),
    whole = [project(a), ...curve];
  line(ctx, whole, faded(gold(), 0.45), 1.3, [2, 6]);
  line(ctx, whole.slice(0, 2), gold(), 2.4);
  if (tour.on) {
    // On arrival, then now and again for anyone looking back down at the phone.
    tour.shot = ((tour.shot ?? -dt) + dt) % 8;
    drawShootingStar(whole, tour.shot);
  }
  ctx.globalAlpha = tour.near;
  glow(ctx, ...whole.at(-1), 30, colors.amber, 0.4 * ease(tour.drawn));
  ring(...whole.at(-1), 13 + pulse() * 4, colors.amber);
}

// A pattern, drawn line by line, or a ring around a star on its own.
function drawTrace(goal) {
  const { stop, drawn } = app.tour,
    grown = ease(drawn),
    strokes = (stop.trace || []).flatMap((ids) => {
      const points = ids.map((id) => project(directionOf(id)));
      return points.slice(1).map((to, i) => {
        const from = points[i];
        return { from, to, length: hypot(to[0] - from[0], to[1] - from[1]) };
      });
    });
  let left = grown * strokes.reduce((sum, { length }) => sum + length, 0);
  for (const { from, to, length } of strokes) {
    if (left <= 0) break;
    const share = min(1, left / (length || 1));
    // Close to the edge of the projection a line would shoot across the screen.
    if (length < view.focal * 1.35)
      line(ctx, [from, from.map((v, axis) => v + (to[axis] - v) * share)], gold(), 2.2);
    left -= length || 1;
  }
  for (const id of stopStars(stop))
    glow(ctx, ...project(directionOf(id)), 20, colors.amber, 0.2 + 0.3 * grown);
  if (!stop.trace) ring(...project(goal), 14, colors.amber);
}
