// Streaks: consecutive nights of real stargazing. Pure functions, no imports
// and no browser APIs, so the moon feature, the UI and Node tests can share it.
//
// A night is the store's `night` key ('YYYY-MM-DD', noon to noon local time),
// so 11 pm and 1 am are the same night and nothing here reads a clock or a
// time zone: all the arithmetic is on calendar dates.
//
// What makes a night count (ACTIVE below):
//   a star find, a finished challenge, a Moon sighting, or a tour that ended
//   with at least one stop seen. Opening the app (`session`) or starting a
//   tour does not: looking at the app at lunch is not stargazing.
//
// What keeps a streak alive through a missed night (REST below):
//   - one free night in any 7, no questions asked;
//   - up to two nights in any 7 marked "cloudy tonight" (a `cloudy` event).
// Forgiven nights bridge the streak but are not added to its length.

/** Event types that can make a night count. */
export const ACTIVE_TYPES = ['star', 'challenge', 'moon', 'tourEnd'];
/** The event type of the "cloudy tonight" check-in. */
export const CLOUDY_TYPE = 'cloudy';
/** How forgiving a streak is. `window` is in nights. */
export const REST = { window: 7, free: 1, cloudy: 2 };

const DAY = 86400000;
const NIGHT = /^\d{4}-\d{2}-\d{2}$/;
const toDay = (night) => Math.round(Date.parse(night + 'T00:00:00Z') / DAY);
const toNight = (day) => new Date(day * DAY).toISOString().slice(0, 10);
const valid = (night) => typeof night === 'string' && NIGHT.test(night) && Number.isFinite(Date.parse(night + 'T00:00:00Z'));

/** The night `count` nights after `night` (negative for before). */
export const addNights = (night, count) => toNight(toDay(night) + count);
/** How many nights `to` is after `from`. */
export const nightsBetween = (from, to) => toDay(to) - toDay(from);

/** Whether a stored event is real stargazing. */
export function isActive(event) {
  if (!event || !ACTIVE_TYPES.includes(event.type)) return false;
  return event.type !== 'tourEnd' || event.stops > 0;
}

/** The nights with real stargazing in a list of events: sorted, no repeats. */
export const activeNights = (events) => [...new Set(events.filter(isActive).map((e) => e.night).filter(valid))].sort();
/** The nights checked in as cloudy: sorted, no repeats. */
export const cloudyNights = (events) =>
  [...new Set(events.filter((e) => e.type === CLOUDY_TYPE).map((e) => e.night).filter(valid))].sort();

/**
 * The current and best streak.
 *
 *   nights   active nights, 'YYYY-MM-DD', any order, repeats allowed
 *   today    tonight's key (nightOf(Date.now())); nights after it are ignored
 *   options  { cloudy: nights checked in as cloudy, rest: overrides for REST }
 *
 * Returns
 *   current        active nights in the streak that is still alive, else 0
 *   best           the longest streak ever
 *   activeTonight  tonight already counts
 *   cloudyTonight  tonight is checked in as cloudy (and not active)
 *   start, last    first and latest active night of the current streak, or null
 *   bestStart, bestEnd
 *   rested         forgiven nights inside the current streak: [{ night, cloudy }]
 *   freeLeft       free nights still available in the window ending tonight
 *   cloudyLeft     cloudy check-ins still available in that window
 *
 * Tonight never breaks a streak: until it is over there is still time. A
 * streak ends when a past night was missed and could not be forgiven.
 */
export function streak(nights, today, { cloudy = [], rest = {} } = {}) {
  const rule = { ...REST, ...rest },
    now = toDay(today),
    days = [...new Set([...nights].filter(valid).map(toDay))].filter((d) => d <= now).sort((a, b) => a - b),
    marked = new Set([...cloudy].filter(valid).map(toDay));
  const empty = { length: 0, start: null, end: null, rested: [] };
  let run = empty,
    best = empty;
  // Forgiven days so far, for the rolling window. Only ever grows.
  const used = [];
  const spent = (day, isCloudy) => used.filter((r) => r.cloudy === isCloudy && r.day > day - rule.window).length;
  // Forgives every day in [from, to), or as many as the rule allows. Returns the forgiven days, or null if one could not be.
  const bridge = (from, to) => {
    const taken = [];
    for (let day = from; day < to; day++) {
      const isCloudy = marked.has(day) && spent(day, true) < rule.cloudy;
      if (!isCloudy && spent(day, false) >= rule.free) {
        used.length -= taken.length;
        return null;
      }
      const forgiven = { day, cloudy: isCloudy };
      used.push(forgiven);
      taken.push(forgiven);
    }
    return taken;
  };
  const keep = () => {
    if (run.length > best.length) best = run;
  };

  for (const day of days) {
    const gap = run.length && day > run.end + 1 ? bridge(run.end + 1, day) : [];
    if (run.length && gap) run = { ...run, length: run.length + 1, end: day, rested: run.rested.concat(gap) };
    else run = { length: 1, start: day, end: day, rested: [] };
    keep();
  }

  // Is the latest run still alive tonight? Every night since must be forgiven; tonight itself is still open.
  let current = empty;
  if (run.length) {
    const tail = run.end < now ? bridge(run.end + 1, now) : [];
    if (tail) current = { ...run, rested: run.rested.concat(tail) };
  }
  const activeTonight = days.at(-1) === now;
  return {
    current: current.length,
    best: best.length,
    activeTonight,
    cloudyTonight: !activeTonight && marked.has(now),
    start: current.length ? toNight(current.start) : null,
    last: current.length ? toNight(current.end) : null,
    bestStart: best.length ? toNight(best.start) : null,
    bestEnd: best.length ? toNight(best.end) : null,
    rested: current.rested.map((r) => ({ night: toNight(r.day), cloudy: r.cloudy })),
    freeLeft: Math.max(0, rule.free - spent(now, false)),
    cloudyLeft: Math.max(0, rule.cloudy - spent(now, true)),
  };
}

/** The streak for a list of stored events. */
export const streakOf = (events, today, options) =>
  streak(activeNights(events), today, { cloudy: cloudyNights(events), ...options });
