// The badge engine: what can be earned and how the log earns it. Pure: it
// reads stored events and returns facts, with no browser APIs, so it runs in
// Node. Storing, syncing and showing badges is achievements.js.
//
// A badge is { id, title, description, icon, group, tier?, secret?, earned }.
//   id       also the record key of its dev.atrin.nightsky.badge record
//   icon     path data for a 24×24 stroked icon, like the app's own
//   tier     1–3 for badges that come in steps
//   secret   hidden until earned
//   earned   (facts) => boolean | { progress, goal, evidence? }
// `facts` is summarise(events, tonight), worked out once for all badges.
//
// What counts as finding something unaided (see findsIn):
//   In a challenge  every star of the target was tapped with no hint showing,
//                   and the challenge was then finished without opening a hint.
//   On a tour       "I see it" was pressed with the phone not pointing the way,
//                   after dark by the clock, at least DWELL after the previous
//                   stop. Pressing through a tour in seconds, or reading it at
//                   lunch, earns nothing.
// Tapping a labelled star on the live chart is never logged, so it never counts.

import { PHASE_NAMES } from './moon.js';
import { streakOf } from './streak.js';

/** How many challenges the app has (levels 1 to this). A test checks it against index.html. */
export const CHALLENGES = 13;
/** Shortest believable time between two tour stops, in milliseconds. */
export const DWELL = 15000;
/** A tour find counts from this local hour in the evening until DAWN. */
export const DUSK = 16;
export const DAWN = 8;
const RUN = 30 * 60000;

/**
 * What the app teaches you to find. `level` and `stars` are the challenge
 * that covers it (HIP numbers; negative for a point that is not a star),
 * `tour` the tour stop's key.
 */
export const TARGETS = [
  { id: 'dipper', name: 'Big Dipper', level: 1, stars: [67301, 65378, 62956, 59774, 58001, 53910, 54061], tour: 'dipper' },
  { id: 'polaris', name: 'Polaris', level: 2, stars: [11767], tour: 'polaris' },
  { id: 'north', name: 'True north', level: 3, stars: [-1] },
  { id: 'belt', name: 'Orion’s Belt', level: 4, stars: [25930, 26311, 26727], tour: 'belt' },
  { id: 'sirius', name: 'Sirius', level: 5, stars: [32349], tour: 'sirius' },
  { id: 'cross', name: 'Southern Cross', level: 6, stars: [61084, 60718, 59747, 62434], tour: 'cross' },
  { id: 'pole', name: 'South celestial pole', level: 7, stars: [-2], tour: 'south' },
  { id: 'south', name: 'True south', level: 8, stars: [-3] },
  { id: 'little', name: 'Little Dipper', tour: 'little' },
  { id: 'arcturus', name: 'Arcturus', tour: 'arcturus' },
  { id: 'aldebaran', name: 'Aldebaran', tour: 'aldebaran' },
  { id: 'triangle', name: 'Summer Triangle', tour: 'triangle' },
  { id: 'scorpius', name: 'Scorpius', tour: 'scorpius' },
  { id: 'teapot', name: 'Teapot', tour: 'teapot' },
  { id: 'leo', name: 'Leo', tour: 'leo' },
  { id: 'square', name: 'Great Square', tour: 'square' },
  { id: 'cassiopeia', name: 'Cassiopeia', tour: 'cassiopeia' },
];
const TAUGHT = TARGETS.filter((t) => t.level);

const localHour = (event) => new Date(event.at + (event.tz || 0) * 60000).getUTCHours();
const afterDark = (event) => localHour(event) >= DUSK || localHour(event) < DAWN;
const byTime = (a, b) => a.at - b.at || (a.id < b.id ? -1 : 1);

/**
 * Every target found unaided, as a Map of target id to its first find:
 * { at, night, via: 'challenge' | 'tour', sky: found on a tour at least once, evidence: event ids }.
 */
export function findsIn(events) {
  const finds = new Map(),
    sorted = [...events].sort(byTime);
  const note = (target, find) => {
    const had = finds.get(target.id);
    if (!had) finds.set(target.id, { ...find, sky: find.via === 'tour' });
    else if (find.via === 'tour') had.sky = true;
  };

  let lastStop = null;
  for (const event of sorted) {
    if (event.type === 'tourStart') lastStop = event;
    if (event.type === 'star' && event.context === 'tour') {
      const target = TARGETS.find((t) => t.tour && t.tour === event.target),
        waited = !lastStop || event.at - lastStop.at >= DWELL;
      lastStop = event;
      if (target && event.unaided === true && !event.pointer && waited && afterDark(event))
        note(target, { at: event.at, night: event.night, via: 'tour', evidence: [event.id] });
    }
    if (event.type === 'challenge' && event.unaided === true && !event.hints) {
      const target = TAUGHT.find((t) => t.level === event.level);
      if (!target) continue;
      const taps = sorted.filter(
        (e) =>
          e.type === 'star' &&
          e.context === 'challenge' &&
          e.level === event.level &&
          e.unaided === true &&
          !e.hint &&
          e.at <= event.at &&
          e.at > event.at - RUN,
      );
      if (target.stars.every((star) => taps.some((e) => e.star === star)))
        note(target, {
          at: event.at,
          night: event.night,
          via: 'challenge',
          evidence: [...new Set(target.stars.map((star) => taps.findLast((e) => e.star === star).id)), event.id],
        });
    }
  }
  return finds;
}

/** Which of the eight phases a stored `moon` stamp is, 0 (new) to 7, or -1. */
export function phaseIndex(moon) {
  if (Number.isFinite(moon?.phase)) return Math.floor(((((moon.phase + 22.5) % 360) + 360) % 360) / 45);
  return PHASE_NAMES.indexOf(moon?.name);
}

/** Everything the badges ask about, worked out once from the stored events. */
export function summarise(events, tonight) {
  const sorted = [...events].sort(byTime),
    done = new Set(),
    clean = new Set(),
    tourNights = new Set(),
    phases = new Set(),
    moonNights = new Set();
  let tours = 0,
    started = null;
  for (const event of sorted) {
    if (event.type === 'challenge' && event.level >= 1 && event.level <= CHALLENGES) {
      done.add(event.level);
      if (event.unaided === true && !event.hints) clean.add(event.level);
    }
    if (event.type === 'tourStart') started = event;
    // A finished tour, at a pace someone could have looked up between stops.
    if (event.type === 'tourEnd' && event.completed === true && event.stops > 0) {
      if (!started || event.at - started.at >= DWELL * event.stops) {
        tours++;
        tourNights.add(event.night);
      }
      started = null;
    }
    if (event.type === 'moon') {
      const index = phaseIndex(event.moon);
      if (index >= 0) phases.add(index);
      moonNights.add(event.night);
    }
  }
  return {
    finds: findsIn(sorted),
    challenges: { done, clean },
    tours: { count: tours, nights: tourNights },
    moon: { phases, nights: moonNights },
    streak: streakOf(sorted, tonight),
  };
}

// ---- The badges ----

const SPARK = 'm12 2 2.6 7.4L22 12l-7.4 2.6L12 22l-2.6-7.4L2 12l7.4-2.6Z';
const RING = 'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0';
const dot = (x, y) => `M${x + 1.5} ${y}a1.5 1.5 0 1 1-3 0 1.5 1.5 0 1 1 3 0`;
const FLAME = 'M12 22a7 7 0 0 1-7-7c0-3 2-5 3-7 1 2 2 2.5 3 2.5C11 7 12 4 12 2c4 3 7 7 7 13a7 7 0 0 1-7 7Z';
const PIN = 'M19 10q0 5-7 12Q5 15 5 10a7 7 0 1 1 14 0ZM14 10a2 2 0 1 1-4 0 2 2 0 1 1 4 0';

const found = (id) => (facts) => {
  const find = facts.finds.get(id);
  return find ? { progress: 1, goal: 1, evidence: find.evidence } : false;
};
const evidenceOf = (finds) => [...finds].flatMap((find) => find.evidence).slice(0, 50);
const count = (progress, goal) => ({ progress: Math.min(progress, goal), goal });
const streakBadge = (nights, tier, title) => ({
  id: 'streak-' + nights,
  group: 'streak',
  tier,
  title,
  icon: FLAME,
  description: `Stargaze ${nights} nights in a row. One missed night a week is forgiven, and so are cloudy ones you check in.`,
  earned: (facts) => count(facts.streak.best, nights),
});

export const BADGES = [
  {
    id: 'first-find',
    group: 'finds',
    title: 'By eye',
    icon: 'M2 12Q12-4 22 12 12 28 2 12ZM15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
    description: 'Find any star or pattern on your own: no hint in a challenge, no phone pointing the way on a tour.',
    earned: (facts) => (facts.finds.size ? { progress: 1, goal: 1, evidence: evidenceOf([...facts.finds.values()].slice(0, 1)) } : false),
  },
  {
    id: 'find-dipper',
    group: 'finds',
    title: 'Seven stars',
    icon: 'M2 6l4 1 4 3 3 3 1 6h7l1-7-9 1',
    description: 'Find the Big Dipper unaided.',
    earned: found('dipper'),
  },
  {
    id: 'find-polaris',
    group: 'finds',
    title: 'North Star',
    icon: SPARK,
    description: 'Find Polaris unaided, from the two stars at the front of the Dipper’s bowl.',
    earned: found('polaris'),
  },
  {
    id: 'find-belt',
    group: 'finds',
    title: 'Three in a row',
    icon: dot(5, 17) + dot(12, 12) + dot(19, 7),
    description: 'Find Orion’s Belt unaided.',
    earned: found('belt'),
  },
  {
    id: 'find-sirius',
    group: 'finds',
    title: 'Dog Star',
    icon: 'M12 3v18M3 12h18M7 7l10 10M17 7 7 17',
    description: 'Follow the belt to Sirius, the brightest star in the night sky, unaided.',
    earned: found('sirius'),
  },
  {
    id: 'find-cross',
    group: 'finds',
    title: 'Southern Cross',
    icon: 'M12 2v20M6 9h12',
    description: 'Find the Southern Cross unaided, and tell it from the false one.',
    earned: found('cross'),
  },
  {
    id: 'finds-5',
    group: 'finds',
    tier: 1,
    title: 'Star hopper',
    icon: 'M3 17 9 6l7 10 5-9M5 17a2 2 0 1 1-4 0 2 2 0 1 1 4 0M11 6a2 2 0 1 1-4 0 2 2 0 1 1 4 0M18 16a2 2 0 1 1-4 0 2 2 0 1 1 4 0',
    description: 'Find five different stars or patterns unaided.',
    earned: (facts) => ({ ...count(facts.finds.size, 5), evidence: evidenceOf([...facts.finds.values()].slice(0, 5)) }),
  },
  {
    id: 'finds-all',
    group: 'finds',
    tier: 2,
    title: 'Navigator',
    icon: 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M16 8l-2 6-6 2 2-6Z',
    description: `Find everything the challenges teach unaided: ${TAUGHT.map((t) => t.name).join(', ')}.`,
    earned: (facts) => {
      const got = TAUGHT.map((t) => facts.finds.get(t.id)).filter(Boolean);
      return { ...count(got.length, TAUGHT.length), evidence: evidenceOf(got) };
    },
  },
  {
    id: 'two-skies',
    group: 'finds',
    secret: true,
    title: 'Two skies',
    icon: 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M2 12h20M12 2a15 15 0 0 1 0 20 15 15 0 0 1 0-20',
    description: 'See Polaris and the Southern Cross for real, each on a tour under its own sky.',
    earned: (facts) => !!facts.finds.get('polaris')?.sky && !!facts.finds.get('cross')?.sky,
  },
  {
    id: 'challenges-all',
    group: 'challenges',
    tier: 1,
    title: 'Graduate',
    icon: 'M9 4H5v17h14V4h-4M9 2h6v5H9ZM8 14l3 3 5-6',
    description: `Finish all ${CHALLENGES} challenges.`,
    earned: (facts) => count(facts.challenges.done.size, CHALLENGES),
  },
  {
    id: 'challenges-clean',
    group: 'challenges',
    tier: 2,
    title: 'No hints',
    icon: 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M7 12l3.5 3.5L17 9',
    description: `Finish all ${CHALLENGES} challenges without opening a hint.`,
    earned: (facts) => count(facts.challenges.clean.size, CHALLENGES),
  },
  {
    id: 'tour-first',
    group: 'tours',
    title: 'Tonight’s tour',
    icon: PIN,
    description: 'Finish a tour of the sky where you are.',
    earned: (facts) => facts.tours.count > 0,
  },
  {
    id: 'tour-nights-3',
    group: 'tours',
    tier: 1,
    title: 'Regular',
    icon: PIN,
    description: 'Finish a tour on three different nights.',
    earned: (facts) => count(facts.tours.nights.size, 3),
  },
  {
    id: 'tour-nights-10',
    group: 'tours',
    tier: 2,
    title: 'Sky guide',
    icon: PIN,
    description: 'Finish a tour on ten different nights. The sky will have turned by then.',
    earned: (facts) => count(facts.tours.nights.size, 10),
  },
  streakBadge(3, 1, 'Three nights'),
  streakBadge(7, 2, 'A week of nights'),
  streakBadge(30, 3, 'A month of nights'),
  {
    id: 'moon-first',
    group: 'moon',
    title: 'Moon watcher',
    icon: 'M20 15a9 9 0 0 1-11-11 9 9 0 1 0 11 11Z',
    description: 'Log a sighting of the Moon.',
    earned: (facts) => facts.moon.nights.size > 0,
  },
  {
    id: 'moon-full',
    group: 'moon',
    title: 'Full Moon',
    icon: RING,
    description: 'See the Moon when it is full.',
    earned: (facts) => facts.moon.phases.has(4),
  },
  {
    id: 'moon-phases',
    group: 'moon',
    tier: 2,
    title: 'Whole month',
    icon: RING + 'M12 3v18',
    description: 'See the Moon in all seven of its visible phases, from waxing crescent round to waning crescent.',
    earned: (facts) => count([1, 2, 3, 4, 5, 6, 7].filter((i) => facts.moon.phases.has(i)).length, 7),
  },
  {
    id: 'moon-thin',
    group: 'moon',
    secret: true,
    title: 'Thinnest crescent',
    icon: 'M12 3a9 9 0 1 0 0 18 13 13 0 0 1 0-18Z',
    description: 'Catch the Moon within two days of new, when it is a sliver beside the Sun.',
    earned: (facts) => facts.moon.phases.has(0),
  },
];

/**
 * Where every badge stands for a list of stored events:
 * [{ badge, earned, progress, goal, evidence }], in BADGES order.
 */
export function evaluate(events, tonight, badges = BADGES, facts = summarise(events, tonight)) {
  return badges.map((badge) => {
    const result = badge.earned(facts),
      { progress, goal, evidence = [] } = typeof result === 'object' && result ? result : { progress: result ? 1 : 0, goal: 1 };
    return { badge, earned: progress >= goal, progress, goal, evidence };
  });
}
