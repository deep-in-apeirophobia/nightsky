// The chart's clock: following the real one, or sweeping to another time.

import { TURN_PER_DAY } from '../astronomy/coordinates.js';
import { dissolve } from '../draw/canvas.js';
import { reducedMotion } from '../lib/dom.js';
import { abs, clamp, ease, signedAngle } from '../lib/math.js';
import { DAY, HOUR, MINUTE } from '../lib/time.js';
import { placeStars } from './time.js';
import { SKY, app, chart, requestDraw } from '../state.js';
import { describeSelection } from '../ui/readout.js';
import { showTime } from '../ui/timeline.js';

let ticking;

export function updateClock() {
  placeStars();
  describeSelection();
  showTime();
  requestDraw();
}

export function stopClock() {
  clearInterval(ticking);
  chart.live = false;
}

// Cut to a time and stay there.
export function setTime(time) {
  stopClock();
  chart.sweep = null;
  chart.spin = 0;
  chart.time = time;
}

// Follow the clock, refreshing every 15 seconds.
export function followClock() {
  setTime(Date.now());
  chart.live = true;
  ticking = setInterval(() => {
    if (document.hidden || chart.sweep) return;
    chart.time = Date.now();
    updateClock();
  }, 15000);
  updateClock();
}

// Back to the present in a sweep across the sky.
export function returnToNow() {
  if (app.mode === SKY) sweepTo(Date.now(), { done: followClock });
}

// Back to the present at once, for when something else is about to move the sky.
export function cutToNow() {
  if (abs(Date.now() - chart.time) > 2 * MINUTE) dissolve();
  followClock();
}

// The time the chart shows, or is on its way to.
export const timeAhead = () => chart.sweep?.end ?? chart.time;

// Sweep the chart's time to `end`. Within half a day the sky turns as it really would. Further,
// it turns the short way to the new hour while the date and the Moon run on, so it doesn't whirl.
export function sweepTo(end, { seconds, done } = {}) {
  stopClock();
  const from = chart.time,
    hours = abs(end - from) / HOUR,
    natural = (TURN_PER_DAY * (end - from)) / DAY,
    turn = hours <= 12 ? natural - chart.spin : signedAngle(natural - chart.spin);
  chart.sweep = {
    from,
    end,
    spinFrom: chart.spin,
    spinBy: turn - natural,
    age: 0,
    seconds: reducedMotion ? 0 : (seconds ?? clamp(0.8 + 0.3 * Math.log2(1 + hours), 0.9, 2.4)),
    done,
  };
  requestDraw();
}

export function stepTime(dt) {
  const { sweep } = chart;
  if (!sweep) return;
  sweep.age += dt;
  if (sweep.age >= sweep.seconds) {
    setTime(sweep.end);
    updateClock();
    sweep.done?.();
    return;
  }
  const t = ease(sweep.age / sweep.seconds);
  chart.time = sweep.from + (sweep.end - sweep.from) * t;
  chart.spin = sweep.spinFrom + sweep.spinBy * t;
  updateClock();
}
