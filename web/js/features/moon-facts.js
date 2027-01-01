// What the Moon panel says about a day or a night at the chart's place.

import { moonAt, moonRiseSet, moonTop } from '../astronomy/moon.js';
import { sunAltitude } from '../astronomy/sun.js';
import { hillsAt } from '../draw/hills.js';
import { DAY, HOUR, MINUTE } from '../lib/time.js';
import { clockAt, dateAt, dayStart } from '../sky/time.js';
import { chart } from '../state.js';

// Moonrise and moonset on the day that starts at `day`, as [label, text] rows.
export function riseSetText(day) {
  const events = moonRiseSet(day, day + DAY, chart.place),
    rise = events.find((e) => e.rise),
    set = events.find((e) => !e.rise);
  // Far from the equator the Moon can stay up, or down, for a whole day.
  if (!events.length)
    return [['Moonrise and set', moonTop(day, chart.place) > 0 ? 'Up all day' : 'Down all day']];
  return [
    ['Moonrise', rise ? clockAt(rise.time) : 'None this day'],
    ['Moonset', set ? clockAt(set.time) : 'None this day'],
  ];
}

// The next rise and set from `now`, said as today, tomorrow or a weekday. Whichever comes first leads.
export function nextRiseSetText(now) {
  const events = moonRiseSet(now, now + 2 * DAY, chart.place),
    rise = events.find((e) => e.rise),
    set = events.find((e) => !e.rise),
    when = (event) => {
      if (!event) return 'Not in the next two days';
      const days = Math.round((dayStart(event.time) - dayStart(now)) / DAY),
        day = ['Today', 'Tomorrow'][days] ?? dateAt(event.time, { weekday: 'long' });
      return `${day}, ${clockAt(event.time)}`;
    },
    rows = [
      ['Next moonrise', when(rise)],
      ['Next moonset', when(set)],
    ];
  return set && (!rise || set.time < rise.time) ? rows.reverse() : rows;
}

// The time on one day's night, noon to noon, when the Moon stands highest above the hills in a
// dark sky. When it isn't up after dark, the time it is highest in daylight. `alt` is how far it
// then clears the hills, so at or below zero the chart can't show it.
export function moonNight(day) {
  const inDark = { time: day + 21 * HOUR, alt: -90 },
    atAll = { ...inDark };
  for (let time = day + 12 * HOUR; time <= day + 36 * HOUR; time += 20 * MINUTE) {
    const moon = moonAt(time, chart.place),
      alt = moon.alt - hillsAt(moon.az);
    if (alt > inDark.alt && sunAltitude(time, chart.place) < -8) Object.assign(inDark, { time, alt });
    if (alt > atAll.alt) Object.assign(atAll, { time, alt });
  }
  // Any clear view after dark beats a daylight one.
  return inDark.alt < 0.5 ? atAll : inDark;
}

export function moonTip({ lit, waxing }) {
  if (lit < 0.06)
    return 'The Moon is close to the Sun and lost in its glare. These are the darkest nights of the month, the best for faint stars and the Milky Way.';
  if (lit < 0.4)
    return waxing
      ? 'Look west after sunset. The unlit part often glows faintly with earthshine, sunlight bounced off Earth.'
      : 'A waning crescent rises in the small hours and is best seen in the east before dawn.';
  if (lit < 0.6)
    return 'Half lit. Along the line between light and dark, low sunlight throws long shadows, so craters stand out even in binoculars.';
  if (lit < 0.94)
    return 'Bright enough to wash out the faintest stars. Bright patterns such as Orion or the Big Dipper still show well.';
  return 'Full Moon rises around sunset and stays up all night. Its glare hides faint stars, so stick to the bright patterns.';
}
