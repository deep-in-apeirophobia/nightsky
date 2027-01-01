// The belt points to Sirius from one end and to Aldebaran from the other. Which end is which depends on
// where you stand.

import { altitudeAt } from '../astronomy/coordinates.js';
import { star } from '../astronomy/stars.js';
import { sunAltitude } from '../astronomy/sun.js';
import { SIRIUS } from '../data/star-ids.js';
import { HOUR, MINUTE, clockText } from '../lib/time.js';
import { savedPlace } from '../sky/saved-place.js';
import { placeName } from '../sky/time.js';

// As you see it standing outside. Checked for the whole night at each latitude.
export function beltRule(lat) {
  if (lat >= 25)
    return 'From here it’s always off the lower end of the belt, or the left end when the row lies flat.';
  if (lat <= -25)
    return 'From here it’s always off the upper end of the belt, or the right end when the row lies flat.';
  return 'Near the equator the end changes as Orion crosses the sky. It’s the lower end while Orion climbs in the east and the upper end once it sinks in the west.';
}

// The next stretch of darkness with Sirius at least a fist above the horizon.
export function siriusTimes(place, now) {
  const { ra, dec } = star(SIRIUS),
    isUp = (time) => altitudeAt(ra, dec, place, time) >= 10 && sunAltitude(time, place) < -8,
    clock = (time) => clockText(new Date(time + place.zone * HOUR)),
    where = placeName(place);
  let from = null;
  for (let t = 0; t <= 36 * 60; t += 10) {
    const time = now + t * MINUTE,
      up = isUp(time);
    if (up && from === null) {
      if (t > 24 * 60) break;
      from = time;
    }
    if (up || from === null) continue;
    return from > now
      ? `From ${where}, Sirius is up in the dark between about ${clock(from)} and ${clock(time)}.`
      : `It’s up now from ${where}, until about ${clock(time)}.`;
  }
  return `From ${where}, Sirius doesn’t get high enough in a dark sky over the next day.`;
}

const anywhere =
  'In Europe, North America and most of Asia, use the lower end of the belt, or the left end when the row lies flat. In southern Australia, New Zealand, South Africa and Argentina, use the upper end, or the right end when it lies flat.';

// The steps, for the lesson in the journal. They go inside a paragraph.
export function siriusGuide() {
  const place = savedPlace(),
    steps = [
      `<b>1. Pick the end.</b> ${place ? beltRule(place.lat) : anywhere}`,
      '<b>2. Measure two fists.</b> Stretch out your arm, close one eye and hold your fist against that end, in line with the row. Stack your other fist on it. Sirius is just past the second one.',
      '<b>3. Check the color.</b> Sirius is white, brighter than any other star, and often twinkles hard. If you land on an orange star, that’s Aldebaran. Go back and leave from the other end.',
    ];
  if (place) steps.push(`<b>When to look.</b> ${siriusTimes(place, Date.now())}`);
  return steps.join('</p><p>');
}
