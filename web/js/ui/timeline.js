// The clock at the top of the sky, and the timeline it opens.
//
// The timeline is centred on the chart's time. Near the middle it moves by minutes and hours,
// farther out by whole days, up to 45 days either way. Let go and the sky sweeps to the new time,
// which becomes the middle.

import { clearOverlay, disc } from '../draw/canvas.js';
import { colors, cssColor } from '../draw/colors.js';
import { stopMotion } from '../features/motion.js';
import { $, main } from '../lib/dom.js';
import { abs, clamp, max } from '../lib/math.js';
import { DAY, HOUR, MINUTE, clockText, dateText } from '../lib/time.js';
import { returnToNow, sweepTo, timeAhead } from '../sky/clock.js';
import { localDate } from '../sky/time.js';
import { SKY, app, chart, requestDraw } from '../state.js';

// Hours from the middle at a point on the timeline, which runs from -1 to 1, and back.
const END = 45 * 24,
  CURVE = 6.22,
  UNIT = END / Math.sinh(CURVE);
const hoursAt = (x) => UNIT * Math.sinh(CURVE * x);
const pointAt = (hours) => Math.asinh(clamp(hours, -END, END) / UNIT) / CURVE;

const EDGE = 12; // pixels kept clear at either end

let dragged = null; // the time under the finger

// To five minutes near the middle, whole days beyond.
function timeUnder(x) {
  const hours = hoursAt(clamp(x, -1, 1)),
    fiveMinutes = 5 * MINUTE;
  if (abs(hours) <= 36) return Math.round((chart.time + hours * HOUR) / fiveMinutes) * fiveMinutes;
  return chart.time + Math.sign(hours) * max(2, Math.round(abs(hours) / 24)) * DAY;
}

const goal = () => dragged ?? timeAhead();

function fromNow(time) {
  const minutes = Math.round((time - Date.now()) / MINUTE),
    m = abs(minutes);
  if (m < 2) return 'Right now';
  let size = `${Math.round(m / 1440)} days`;
  if (m < 60) size = `${m} min`;
  else if (m < 36 * 60) size = `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}`;
  return minutes > 0 ? `In ${size}` : `${size} ago`;
}

export function showTime() {
  if (app.mode !== SKY) return;
  const now = localDate(),
    away = !chart.live && abs(Date.now() - timeAhead()) > MINUTE,
    date = away ? `${dateText(now, { month: 'short', day: 'numeric' })} · ` : '',
    text = date + clockText(now),
    clock = $('clock');
  clock.textContent = text;
  clock.classList.toggle('moved', away);
  clock.ariaLabel = `${away ? text : `Now, ${text}`}. Change the time`;
  $('now').setAttribute('aria-pressed', chart.live);
  updateTimeline();
}

export function showTimeline(open = $('timeline').hidden) {
  $('timeline').hidden = !open;
  $('clock').setAttribute('aria-expanded', open);
  main.classList.toggle('timing', open);
  if (open) updateTimeline();
}

function updateTimeline() {
  const moving = dragged !== null || !!chart.sweep?.scrubbed;
  if (main.classList.contains('scrubbing') !== moving) {
    main.classList.toggle('scrubbing', moving);
    requestDraw();
  }
  const tape = $('tape');
  if ($('timeline').hidden || !tape.clientWidth) return;
  drawTape(tape);
  const at = pointAt((goal() - chart.time) / HOUR) * (tape.clientWidth / 2 - EDGE),
    date = localDate(goal()),
    when = `${dateText(date, { weekday: 'short', month: 'short', day: 'numeric' })} · ${clockText(date)}`,
    gap = chart.live && !dragged ? 'Following the clock' : fromNow(goal());
  $('knob').style.transform = `translateX(${at.toFixed(1)}px)`;
  $('tlWhen').firstElementChild.textContent = when;
  $('tlWhen').lastElementChild.textContent = gap;
  tape.setAttribute('aria-valuenow', Math.round((goal() - Date.now()) / DAY));
  tape.setAttribute('aria-valuetext', `${when}, ${gap}`);
}

function drawTape(tape) {
  const { clientWidth: w, clientHeight: h } = tape,
    g = clearOverlay(tape.firstElementChild),
    half = w / 2 - EDGE,
    baseline = h - 10,
    zone = chart.place.zone * HOUR,
    x = (time) => w / 2 + pointAt((time - chart.time) / HOUR) * half,
    [paper, soft, gold] = ['paper', 'soft', 'gold'].map(cssColor);
  g.font = `500 11px ${colors.font}`;
  g.textAlign = 'center';
  g.lineCap = 'round';
  const tick = (at, height, color, width = 1) => {
    g.strokeStyle = color;
    g.lineWidth = width;
    g.beginPath();
    g.moveTo(at, baseline);
    g.lineTo(at, baseline - height);
    g.stroke();
  };
  // The middle, and the line everything stands on.
  g.globalAlpha = 0.5;
  tick(w / 2, h - 6, soft);
  g.globalAlpha = 0.28;
  g.strokeStyle = paper;
  g.beginPath();
  g.moveTo(4, baseline);
  g.lineTo(w - 4, baseline);
  g.stroke();
  // Hours, while they are far enough apart to tell. Hours and days are counted on the local clock.
  const thisHour = (chart.time + zone) / HOUR;
  for (let n = Math.ceil(thisHour - 48); n <= thisHour + 48; n++) {
    const time = n * HOUR - zone,
      hour = ((n % 24) + 24) % 24,
      gap = abs(x(time + HOUR) - x(time)),
      isSixth = hour % 6 === 0;
    if (!hour || (isSixth ? gap * 6 < 7 : gap < 5)) continue;
    g.globalAlpha = isSixth ? 0.6 : 0.35;
    tick(x(time), isSixth ? 10 : 6, paper);
  }
  // Days: a tick at each midnight, the date over the day while there's room, months farther out.
  const today = Math.floor((chart.time + zone) / DAY),
    dates = [],
    months = [];
  for (let n = today - 46; n <= today + 46; n++) {
    const time = n * DAY - zone,
      left = x(time),
      width = x(time + DAY) - left,
      date = new Date(n * DAY),
      day = date.getUTCDate();
    if (left < 0 || left > w) continue;
    g.globalAlpha = width < 3 ? 0.35 : 0.75;
    tick(left, day === 1 ? 20 : 14, day === 1 ? gold : paper, 1.2);
    const weekday = width > 70 ? `${dateText(date, { weekday: 'short' })} ` : '';
    if (width > 26) dates.push({ at: left + width / 2, text: weekday + day, color: soft });
    if (day === 1) months.push({ at: left + 2, text: dateText(date, { month: 'short' }), color: gold });
  }
  g.globalAlpha = 1;
  writeLabels(g, w, [months, dates]);
  const now = Date.now();
  if (abs(now - chart.time) < END * HOUR) disc(g, x(now), baseline, 3.5, cssColor('cyan'));
}

// Each list in turn, from the middle outward, leaving out what doesn't fit.
function writeLabels(g, w, lists) {
  const taken = [],
    fromMiddle = ({ at }) => abs(at - w / 2);
  for (const { at, text, color } of lists.flatMap((list) =>
    list.sort((a, b) => fromMiddle(a) - fromMiddle(b)),
  )) {
    const half = g.measureText(text).width / 2 + 5,
      [left, right] = [at - half, at + half];
    if (left < 0 || right > w || taken.some(([a, b]) => right > a && left < b)) continue;
    taken.push([left, right]);
    g.fillStyle = color;
    g.fillText(text, at, 12);
  }
}

// `scrubbed` keeps everything else out of the way until the sky has arrived.
function scrubTo(time) {
  sweepTo(time);
  chart.sweep.scrubbed = true;
}

// Drop a drag in progress without moving the chart.
export function stopScrubbing() {
  dragged = null;
  main.classList.remove('scrubbing');
}

export function initTimeline() {
  $('clock').onclick = () => showTimeline();
  $('now').onclick = returnToNow;
  const tape = $('tape'),
    dragTo = ({ clientX }) => {
      const box = tape.getBoundingClientRect();
      dragged = timeUnder((clientX - box.left - box.width / 2) / (box.width / 2 - EDGE));
      updateTimeline();
    };
  tape.onpointerdown = (e) => {
    tape.setPointerCapture(e.pointerId);
    dragTo(e);
  };
  tape.onpointermove = (e) => {
    if (dragged !== null) dragTo(e);
  };
  tape.onpointerup = () => {
    if (dragged === null) return;
    const time = dragged;
    dragged = null;
    stopMotion();
    scrubTo(time);
  };
  tape.onpointercancel = () => {
    dragged = null;
    updateTimeline();
  };
  tape.onkeydown = (e) => {
    const step = { ArrowRight: 1, ArrowLeft: -1, PageUp: 24, PageDown: -24 }[e.key];
    if (e.key === 'Home') {
      returnToNow();
      chart.sweep.scrubbed = true;
    } else if (step) scrubTo(goal() + step * (e.shiftKey ? 24 : 1) * HOUR);
    else return;
    e.preventDefault();
  };
}
