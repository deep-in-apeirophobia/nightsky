// The Moon panel: tonight, a month calendar and the coming phases, all for the chart's place and time.

import { directionName } from '../astronomy/coordinates.js';
import { moonAge, moonAt, moonLight, moonPhases, moonShape, phaseName } from '../astronomy/moon.js';
import { moon } from '../astronomy/stars.js';
import { hillsAt } from '../draw/hills.js';
import { faceTarget } from './guide.js';
import { moonNight, moonTip, nextRiseSetText, riseSetText } from './moon-facts.js';
import { stopMotion } from './motion.js';
import { endTour } from './tour.js';
import { $, button, reducedMotion } from '../lib/dom.js';
import { icon } from '../lib/icons.js';
import { abs, clamp, max, min } from '../lib/math.js';
import { DAY, HOUR, MINUTE } from '../lib/time.js';
import { flyTo } from '../sky/camera.js';
import { sweepTo } from '../sky/clock.js';
import { clockAt, dateAt, dayStart, localDate, placeName } from '../sky/time.js';
import { app, chart, view } from '../state.js';
import { closePanel, openPanel } from '../ui/panel.js';
import { selectStar } from '../ui/selection.js';
import { initTabs, markTab, tabRow } from '../ui/tabs.js';

const tabs = [
  ['tonight', 'Tonight'],
  ['calendar', 'Calendar'],
  ['phases', 'Phases'],
];
let openTab = 'tonight',
  month = null, // on the calendar, as [year, month]
  day = null; // picked there, as the time it starts

export function openMoonPanel(tab = openTab) {
  // Open on the chart's month and day, which may have moved since last time, as may the place.
  month = monthOf(chart.time);
  day = null;
  openPanel(
    'Moon',
    `${tabRow('tab-', tabs, { label: 'Moon views', controls: () => 'moonView' })}
    <div id="moonView" role="tabpanel"></div>`,
  );
  initTabs('tab-', tabs, showTab);
  showTab(tab);
}

const views = {
  tonight: { html: tonightView, init: initTonight },
  calendar: { html: calendarView, init: initCalendar },
  phases: { html: phasesView, init: initPhases },
};

function showTab(tab) {
  openTab = tab;
  markTab('tab-', tabs, tab);
  const view = $('moonView');
  view.setAttribute('aria-labelledby', `tab-${tab}`);
  view.innerHTML = views[tab].html();
  views[tab].init(view);
}

const monthOf = (time) => {
  const date = localDate(time);
  return [date.getUTCFullYear(), date.getUTCMonth()];
};
const percent = (lit) => `${Math.round(lit * 100)}% lit`;
const LONG_DATE = { weekday: 'long', month: 'long', day: 'numeric' };

// As the Moon looks from this hemisphere: waxing lit on the right in the north.
function moonIcon({ lit, waxing }, size) {
  const bulge = abs(10 * (2 * lit - 1)).toFixed(2),
    isMirrored = waxing === chart.place.lat < 0,
    flip = isMirrored ? ' transform="scale(-1 1)"' : '';
  let shape = `<path class="lit"${flip} d="M0-10A10 10 0 0 1 0 10A${bulge} 10 0 0 ${lit > 0.5 ? 1 : 0} 0-10Z"/>`;
  if (lit < 0.01) shape = '';
  if (lit > 0.99) shape = '<circle r="10" class="lit"/>';
  return `<svg class="moon" viewBox="-11 -11 22 22" style="width:${size}px;height:${size}px" aria-hidden="true"><circle r="10" class="dark"/>${shape}</svg>`;
}

const facts = (rows) =>
  `<dl class="facts">${rows.map(([label, text]) => `<dt>${label}</dt><dd>${text}</dd>`).join('')}</dl>`;

// --- Tonight

function tonightView() {
  const now = chart.time,
    next = moonPhases(now, 4).find(({ name }) => name === 'New Moon' || name === 'Full Moon'),
    where =
      moon.alt > 0 ? `${Math.round(moon.alt)}° high in the ${directionName(moon.az)}` : 'Below the horizon',
    distance = `${(Math.round(moon.km / 1000) * 1000).toLocaleString('en-US')} km`,
    // Face the Moon keeps a running tour, and with it the tour's lower hills.
    isClear = moon.alt > hillsAt(moon.az, app.tour ? 1 : undefined);
  return `
    <div class="moonHero">
      ${moonIcon(moon, 96)}
      <div>
        <b class="big">${phaseName(moon)}</b>
        <span>${percent(moon.lit)} · ${moonAge(moon.phase)}</span>
        <span>${dateAt(now)}, ${clockAt(now)} · ${placeName()}</span>
      </div>
    </div>
    ${facts([
      ['Now', where],
      ...nextRiseSetText(now),
      ['Distance', distance],
      [next.name, `${dateAt(next.time)}, ${clockAt(next.time)}`],
    ])}
    <p>${moonTip(moon)}</p>
    ${isClear ? button('faceMoon', `${icon('focus')}Face the Moon`, 'primary full') : ''}`;
}

function initTonight() {
  if ($('faceMoon')) $('faceMoon').onclick = () => faceTarget(moon);
}

// --- Calendar

// The days of the month on show: when each starts, its Moon at 9 pm and the main phase on it, if any.
function monthDays() {
  const [year, index] = month,
    first = Date.UTC(year, index, 1),
    start = first - chart.place.zone * HOUR,
    count = new Date(Date.UTC(year, index + 1, 0)).getUTCDate(),
    phases = new Map(moonPhases(start - DAY, 6).map((phase) => [dayStart(phase.time), phase]));
  return Array.from({ length: count }, (_, i) => {
    const time = start + i * DAY;
    return { time, light: moonLight(time + 21 * HOUR), phase: phases.get(time) };
  });
}

function calendarView() {
  const days = monthDays(),
    today = dayStart(chart.time),
    weekday = localDate(days[0].time).getUTCDay();
  // Always show one day's details, so picking another doesn't resize the panel under the finger:
  // today in this month, otherwise the month's full Moon.
  const picked =
    days.find(({ time }) => time === day) ??
    days.find(({ time }) => time === today) ??
    days.find(({ phase }) => phase?.name === 'Full Moon') ??
    days[0];
  day = picked.time;
  const heads = ['S', 'M', 'T', 'W', 'T', 'F', 'S'].map((d) => `<span aria-hidden="true">${d}</span>`),
    blanks = '<i></i>'.repeat(weekday);
  return `
    <div class="row spread monthBar">
      ${button('monthBack', icon('back'), 'square', 'Previous month')}
      <h3 aria-live="polite">${dateAt(day, { month: 'long', year: 'numeric' })}</h3>
      ${button('monthNext', icon('next'), 'square', 'Next month')}
    </div>
    <div class="month">${heads.join('')}${blanks}${days.map((each) => dayCell(each, today)).join('')}</div>
    ${dayDetail(picked)}
    <p class="note">Pick a day to see its Moon. Shapes are for 9 pm, times are local to ${placeName()}.</p>`;
}

const shortPhase = {
  'New Moon': 'New',
  'First quarter': '1st Q',
  'Full Moon': 'Full',
  'Last quarter': 'Last Q',
};

function dayCell({ time, light, phase }, today) {
  const shape = phase ? phase.name : moonShape(light.lit, light.waxing);
  return `<button data-day="${time}" class="${time === today ? 'today' : ''}" aria-pressed="${time === day}" aria-label="${dateAt(time, LONG_DATE)}, ${shape}, ${percent(light.lit)}">${dateAt(time, { day: 'numeric' })}${moonIcon(light, 22)}<small>${phase ? shortPhase[phase.name] : ''}</small></button>`;
}

function dayDetail({ time, light, phase }) {
  const times = riseSetText(time),
    shape = phase ? `${phase.name} at ${clockAt(phase.time)}` : moonShape(light.lit, light.waxing),
    reason = times[0][1] === 'Down all day' ? 'The Moon stays down this night' : 'Too low to see this night',
    night =
      moonNight(time).alt > 0
        ? button('moonNight', `${icon('eye')}See this night`, 'full')
        : `<button id="moonNight" class="full" disabled>${icon('eye')}${reason}</button>`;
  return `
    <div class="notice moonDay" aria-live="polite">
      <div class="moonHero">
        ${moonIcon(light, 56)}
        <div><b>${dateAt(time, LONG_DATE)}</b><span>${shape} · ${percent(light.lit)}</span></div>
      </div>
      ${facts(times)}
      ${night}
    </div>`;
}

function initCalendar(view) {
  $('monthBack').onclick = () => turnMonth(-1);
  $('monthNext').onclick = () => turnMonth(1);
  $('moonNight').onclick = () => showMoonNight(day);
  view.querySelector('.month').onclick = (e) => {
    const cell = e.target.closest('[data-day]');
    if (cell) pickDay(+cell.dataset.day);
  };
}

function turnMonth(step) {
  const date = new Date(Date.UTC(month[0], month[1] + step));
  month = [date.getUTCFullYear(), date.getUTCMonth()];
  day = null;
  showTab('calendar');
  $(step < 0 ? 'monthBack' : 'monthNext').focus();
}

function pickDay(time) {
  day = time;
  showTab('calendar');
  $('moonView').querySelector(`[data-day="${time}"]`).focus({ preventScroll: true });
  revealDay();
}

// Scroll the picked day's details into view, but never so far that the day itself goes under the
// panel's header: on a short screen, the day stays in sight and the details show as far as they fit.
function revealDay() {
  const panel = $('panel'),
    box = (el) => el.getBoundingClientRect(),
    bottom = min(box(panel).bottom, innerHeight),
    need = box(panel.querySelector('.moonDay')).bottom + 12 - bottom,
    header = box(panel.firstElementChild).bottom,
    room = box(panel.querySelector('.month [aria-pressed="true"]')).top - header - 8;
  panel.scrollBy({ top: max(0, min(need, room)), behavior: reducedMotion ? 'auto' : 'smooth' });
}

// Show the sky at the best time of a night and face the Moon.
function showMoonNight(night) {
  const fiveMinutes = 5 * MINUTE,
    best = Math.round(moonNight(night).time / fiveMinutes) * fiveMinutes,
    there = moonAt(best, chart.place);
  endTour();
  closePanel();
  stopMotion();
  // The sky sweeps to that night while the view turns to where the Moon will be.
  sweepTo(best);
  flyTo(there.az, clamp(there.alt, 8, 80), max(view.zoom, 1), { seconds: chart.sweep.seconds });
  selectStar(moon);
}

// --- Phases

function phasesView() {
  const rows = moonPhases(chart.time, 12).map(({ kind, name, time }) => {
    const shape = { lit: [0, 0.5, 1, 0.5][kind], waxing: kind < 2 },
      date = dateAt(time, { weekday: 'long', month: 'short', day: 'numeric' });
    return `<button class="entry phaseRow" data-time="${time}">${moonIcon(shape, 30)}<span><b>${name}</b><span>${date}, ${clockAt(time)}</span></span></button>`;
  });
  return `
    <p>The next twelve main phases. Tap one to find it on the calendar.</p>
    ${rows.join('')}
    <p class="note">A full cycle takes about 29.5 days. Each day the Moon rises about 50 minutes later than the day before.</p>`;
}

function initPhases(view) {
  for (const row of view.querySelectorAll('.phaseRow'))
    row.onclick = () => {
      const time = +row.dataset.time;
      month = monthOf(time);
      // Start the calendar from its top, as if opened afresh, then bring the day's details up.
      $('panel').scrollTop = 0;
      pickDay(dayStart(time));
    };
}
