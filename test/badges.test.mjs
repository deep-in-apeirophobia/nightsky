import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { BADGES, CHALLENGES, DWELL, evaluate, findsIn, phaseIndex, summarise, TARGETS } from '../public/social/badges.js';
import { NSID } from '../public/social/config.js';
import { nextPhase } from '../public/social/moon.js';
import { createStore, memoryBackend, normalise } from '../public/social/store.js';
import { toRecord } from '../public/social/sync.js';

const file = (path) => readFileSync(new URL('../public/' + path, import.meta.url), 'utf8');
const MIN = 60000,
  DAY = 86400000;

// A log written the way the app writes it: a clock that moves, in one time zone.
function logbook(start = '2026-12-19T21:00:00Z', tz = 0) {
  const book = {
    events: [],
    at: Date.parse(start),
    wait(ms) {
      book.at += ms;
      return book;
    },
    nextNight() {
      book.at += DAY;
      return book;
    },
    add(fields) {
      book.events.push(normalise({ ...fields, at: book.at, tz }));
      book.at += 1000;
      return book;
    },
    // One challenge, as index.html logs it: a star event per target, then the challenge.
    challenge(level, { hintAfter = Infinity, hints = hintAfter < Infinity ? 1 : 0 } = {}) {
      const target = TARGETS.find((t) => t.level === level);
      (target?.stars || []).forEach((star, i) =>
        book.wait(4000).add({ type: 'star', star, name: 'x', context: 'challenge', level, hint: i >= hintAfter }),
      );
      return book.wait(2000).add({ type: 'challenge', level, name: 'x', hints });
    },
    // A tour: `gap` between stops, `pointer` if the phone leads the way.
    tour(keys, { gap = 40000, pointer = false, finish = true, total = keys.length } = {}) {
      book.add({ type: 'tourStart', stops: total, pointer });
      for (const target of keys) book.wait(gap).add({ type: 'star', target, name: target, context: 'tour', pointer });
      return book.add({ type: 'tourEnd', stops: keys.length, total, completed: finish, pointer });
    },
    moon(at) {
      book.at = at instanceof Date ? at.getTime() : at;
      return book.add({ type: 'moon' });
    },
    earned(tonight = book.events.at(-1)?.night ?? '2026-12-19') {
      return evaluate(book.events, tonight)
        .filter((r) => r.earned)
        .map((r) => r.badge.id);
    },
    standing(id, tonight = book.events.at(-1)?.night ?? '2026-12-19') {
      return evaluate(book.events, tonight).find((r) => r.badge.id === id);
    },
  };
  return book;
}

test('badges are well formed', () => {
  const ids = BADGES.map((b) => b.id);
  assert.equal(new Set(ids).size, ids.length);
  for (const badge of BADGES) {
    // Also the record key: letters, digits and dashes are always legal there.
    assert.match(badge.id, /^[a-z0-9][a-z0-9-]{1,62}$/);
    assert.ok(badge.title && badge.title.length <= 24, badge.id);
    assert.ok(badge.description.length > 10 && badge.description.length <= 240, badge.id);
    assert.match(badge.icon, /^[Mm][\d\sA-Za-z.,-]+$/, badge.id);
    assert.ok(['finds', 'challenges', 'tours', 'streak', 'moon'].includes(badge.group), badge.id);
    assert.ok(badge.tier === undefined || [1, 2, 3].includes(badge.tier), badge.id);
  }
  // A new log earns nothing, and every badge reports whole-number progress.
  for (const { badge, earned, progress, goal } of evaluate([], '2026-12-19')) {
    assert.equal(earned, false, badge.id);
    assert.equal(progress, 0, badge.id);
    assert.ok(Number.isInteger(goal) && goal >= 1, badge.id);
  }
});

test('the targets match what the app teaches', () => {
  const html = file('index.html');
  const list = (name) =>
    html
      .match(new RegExp(`\\b${name} = \\[([\\d, ]+)\\]`))[1]
      .split(',')
      .map(Number);
  const stars = (id) => TARGETS.find((t) => t.id === id).stars;
  assert.deepEqual(stars('dipper'), list('bowl'));
  assert.deepEqual(stars('cross'), list('cross'));
  assert.deepEqual(stars('belt'), list('belt'));
  // Challenges 1 to 8 in order, by the title the app shows.
  const titles = ['Big Dipper', 'Find the North Star', 'Mark true north', 'Trace Orion’s Belt', 'Chase the Dog Star', 'Trace the Southern Cross', 'Find the invisible pole', 'Mark true south'];
  let from = html.indexOf('const challenges = [');
  for (const title of titles) {
    const at = html.indexOf(`'${title}'`, from);
    assert.ok(at > from, title);
    from = at;
  }
  assert.deepEqual(TARGETS.filter((t) => t.level).map((t) => t.level), [1, 2, 3, 4, 5, 6, 7, 8]);
  for (const [id, hip] of [['polaris', 11767], ['sirius', 32349], ['north', -1], ['pole', -2], ['south', -3]]) assert.deepEqual(stars(id), [hip]);
  assert.ok(html.includes('[11767],') && html.includes('[32349],') && html.includes('[-2],'));
  // Every tour stop is a target and the other way round.
  const stops = [...html.slice(html.indexOf('const tourStops = [')).matchAll(/^    key: '(\w+)',$/gm)].map((m) => m[1]);
  assert.deepEqual(TARGETS.filter((t) => t.tour).map((t) => t.tour).sort(), stops.sort());
  assert.equal(html.match(/const zones = \[([\d, ]+)\]/)[1].split(',').length, CHALLENGES);
});

test('a challenge finished without hints is an unaided find', () => {
  const book = logbook().challenge(2);
  assert.deepEqual(book.earned(), ['first-find', 'find-polaris']);
  const find = findsIn(book.events).get('polaris');
  assert.equal(find.via, 'challenge');
  assert.equal(find.sky, false);
  assert.deepEqual(find.evidence, book.events.map((e) => e.id));
  // The Dipper needs all seven.
  assert.deepEqual(logbook().challenge(1).earned(), ['first-find', 'find-dipper']);
});

test('a hint anywhere in the run means it was not unaided', () => {
  // The hint was showing for the tap.
  assert.deepEqual(logbook().challenge(2, { hintAfter: 0 }).earned(), []);
  // Six stars alone, then a hint for the seventh.
  assert.deepEqual(logbook().challenge(1, { hintAfter: 6 }).earned(), []);
  // The hint was opened, read and closed before tapping: the taps look clean, the run does not.
  assert.deepEqual(logbook().challenge(5, { hints: 1 }).earned(), []);
  // A later clean run earns it.
  assert.deepEqual(logbook().challenge(5, { hints: 2 }).wait(MIN).challenge(5).earned(), ['first-find', 'find-sirius']);
});

test('finds need the taps, not just a finished challenge, and no chart taps count', () => {
  const book = logbook();
  book.add({ type: 'challenge', level: 2, name: 'x', hints: 0 });
  assert.deepEqual(book.earned(), [], 'a challenge event with no star finds behind it');
  // Half a Dipper in one go and the other half in another, with a hint.
  const split = logbook();
  for (const star of TARGETS[0].stars.slice(0, 4)) split.add({ type: 'star', star, context: 'challenge', level: 1 });
  split.wait(2 * 60 * MIN).challenge(1, { hintAfter: 4 });
  assert.deepEqual(split.earned(), []);
  // Stars found long before the run that finished do not count towards it.
  const stale = logbook();
  for (const star of TARGETS[0].stars.slice(0, 4)) stale.add({ type: 'star', star, context: 'challenge', level: 1 });
  stale.wait(2 * 60 * MIN);
  for (const star of TARGETS[0].stars.slice(4)) stale.add({ type: 'star', star, context: 'challenge', level: 1 });
  stale.add({ type: 'challenge', level: 1, hints: 0 });
  assert.deepEqual(stale.earned(), []);
  // Looking a star up on the chart is `context: 'sky'` if it is ever logged, and earns nothing.
  const chart = logbook().add({ type: 'star', star: 11767, name: 'Polaris', context: 'sky' }).add({ type: 'star', star: 32349 });
  assert.deepEqual(chart.earned(), []);
  assert.equal(findsIn(chart.events).size, 0);
});

test('a tour stop counts by eye, after dark, at a human pace', () => {
  const tour = logbook().tour(['dipper', 'polaris', 'little']);
  assert.deepEqual(tour.earned(), ['first-find', 'find-dipper', 'find-polaris', 'tour-first']);
  assert.equal(findsIn(tour.events).get('little').via, 'tour');
  assert.equal(findsIn(tour.events).get('polaris').sky, true);
  // The phone pointed the way.
  assert.deepEqual(logbook().tour(['dipper', 'polaris'], { pointer: true }).earned(), ['tour-first']);
  // Pressing "I see it" straight through.
  const mashed = logbook().tour(['dipper', 'polaris', 'little', 'arcturus', 'belt', 'sirius'], { gap: 800 });
  assert.deepEqual(mashed.earned(), []);
  assert.equal(summarise(mashed.events, '2026-12-19').tours.count, 0);
  // Just under and just at the pace.
  assert.equal(findsIn(logbook().tour(['belt'], { gap: DWELL - 1001 }).events).size, 0);
  assert.equal(findsIn(logbook().tour(['belt'], { gap: DWELL }).events).size, 1);
  // The tour previews tonight's sky in daylight; reading it at lunch finds nothing.
  assert.deepEqual(logbook('2026-12-19T13:00:00Z').tour(['dipper', 'polaris']).earned(), ['tour-first']);
  // The hour is the one on the phone that logged it: 13:00 UTC is 22:00 in Tokyo.
  assert.ok(logbook('2026-12-19T13:00:00Z', 540).tour(['dipper']).earned().includes('find-dipper'));
  assert.ok(!logbook('2026-12-19T23:30:00Z', 540).tour(['dipper']).earned().includes('find-dipper'), '08:30, after dawn');
  assert.ok(logbook('2026-12-19T21:30:00Z', 540).tour(['dipper']).earned().includes('find-dipper'), '06:30 before dawn');
  // An unknown stop, from a newer version of the app, is ignored.
  assert.equal(findsIn(logbook().tour(['pleiades']).events).size, 0);
});

test('finds add up across the two ways of finding, once each', () => {
  const book = logbook().challenge(1).challenge(2).tour(['dipper', 'polaris', 'arcturus']);
  assert.equal(findsIn(book.events).size, 3);
  assert.deepEqual(book.standing('finds-5'), { ...book.standing('finds-5'), earned: false, progress: 3, goal: 5 });
  book.wait(MIN).challenge(4).challenge(5);
  assert.ok(book.earned().includes('finds-5'));
  assert.equal(book.standing('finds-5').progress, 5);
  assert.ok(book.standing('finds-5').evidence.length >= 5);
  // Navigator wants all eight the challenges teach; tour-only targets do not help.
  assert.equal(book.standing('finds-all').progress, 4);
  book.challenge(3).challenge(6).challenge(7);
  assert.equal(book.standing('finds-all').progress, 7);
  assert.ok(!book.earned().includes('finds-all'));
  book.challenge(8);
  assert.ok(book.earned().includes('finds-all'));
  assert.ok(book.standing('finds-all').evidence.length <= 50);
  // The secret one needs both for real, on tours.
  assert.ok(!book.earned().includes('two-skies'), 'Polaris on a tour, the Cross only in a challenge');
  book.nextNight().tour(['cross', 'south']);
  assert.ok(book.earned().includes('two-skies'));
});

test('challenge badges: all of them, and all of them without hints', () => {
  const book = logbook();
  for (let level = 1; level <= CHALLENGES; level++) book.challenge(level, { hints: level === 9 ? 1 : 0 });
  assert.ok(book.earned().includes('challenges-all'));
  assert.equal(book.standing('challenges-clean').progress, CHALLENGES - 1);
  // Doing one twice is still one; a level the app does not have is ignored.
  book.challenge(3).add({ type: 'challenge', level: 14, hints: 0 }).add({ type: 'challenge', level: 0, hints: 0 });
  assert.equal(book.standing('challenges-all').progress, CHALLENGES);
  assert.equal(book.standing('challenges-clean').progress, CHALLENGES - 1);
  book.challenge(9);
  assert.ok(book.earned().includes('challenges-clean'));
  assert.equal(logbook().challenge(1).challenge(1).standing('challenges-all').progress, 1);
});

test('tour badges count finished tours on different nights', () => {
  const book = logbook();
  book.tour(['dipper', 'polaris']).wait(MIN).tour(['belt', 'sirius']);
  assert.ok(book.earned().includes('tour-first'));
  assert.equal(book.standing('tour-nights-3').progress, 1, 'two tours in one night');
  book.nextNight().tour(['dipper'], { finish: false, total: 5 });
  assert.equal(book.standing('tour-nights-3').progress, 1, 'closed early');
  book.wait(MIN).tour(['dipper', 'polaris']).nextNight().tour(['dipper']);
  assert.ok(book.earned().includes('tour-nights-3'));
  assert.equal(book.standing('tour-nights-10').progress, 3);
  for (let i = 0; i < 7; i++) book.nextNight().tour(['dipper', 'polaris']);
  assert.ok(book.earned().includes('tour-nights-10'));
  // Ten nights in a row of tours is also a week-long streak.
  assert.ok(book.earned().includes('streak-7'));
});

test('streak badges follow the best streak, not the current one', () => {
  const book = logbook();
  for (let i = 0; i < 7; i++) book.challenge(2).nextNight();
  const tonight = book.events.at(-1).night;
  assert.ok(book.earned(tonight).includes('streak-3') && book.earned(tonight).includes('streak-7'));
  assert.equal(book.standing('streak-30', tonight).progress, 7);
  // A year later the streak is gone and the badges are still earned by the log.
  const later = evaluate(book.events, '2027-12-19');
  assert.ok(later.find((r) => r.badge.id === 'streak-7').earned);
  assert.equal(summarise(book.events, '2027-12-19').streak.current, 0);
  // Sessions alone never make one.
  const idle = logbook();
  for (let i = 0; i < 5; i++) idle.add({ type: 'session' }).nextNight();
  assert.equal(idle.standing('streak-3').progress, 0);
});

test('moon badges read the stored phase', () => {
  const start = Date.parse('2026-12-01T00:00:00Z'),
    full = nextPhase(start, 180),
    book = logbook().moon(full);
  assert.deepEqual(book.events[0].moon.name, 'Full Moon');
  assert.deepEqual(book.earned(), ['moon-first', 'moon-full']);
  assert.equal(book.standing('moon-phases').progress, 1);
  // One sighting in each of the other visible phases.
  for (const angle of [45, 90, 135, 225, 270]) book.moon(nextPhase(full, angle));
  assert.equal(book.standing('moon-phases').progress, 6);
  assert.ok(!book.earned().includes('moon-phases'));
  book.moon(nextPhase(full, 315));
  assert.ok(book.earned().includes('moon-phases'));
  // New Moon is not asked for, and seeing it is the secret.
  assert.ok(!book.earned().includes('moon-thin'));
  book.moon(nextPhase(full, 0).getTime() + 30 * 3600000);
  assert.ok(book.earned().includes('moon-thin'));
  // A gibbous Moon is not a full one.
  assert.deepEqual(logbook().moon(nextPhase(start, 135)).earned(), ['moon-first']);
});

test('phases are read from the angle, or the name when that is all there is', () => {
  assert.equal(phaseIndex({ phase: 0, lit: 0, name: 'New Moon' }), 0);
  assert.equal(phaseIndex({ phase: 359 }), 0);
  assert.equal(phaseIndex({ phase: 22 }), 0);
  assert.equal(phaseIndex({ phase: 23 }), 1);
  assert.equal(phaseIndex({ phase: 180 }), 4);
  assert.equal(phaseIndex({ phase: 202 }), 4);
  assert.equal(phaseIndex({ phase: 203 }), 5);
  assert.equal(phaseIndex({ name: 'Last Quarter' }), 6);
  assert.equal(phaseIndex({ name: 'Blue Moon' }), -1);
  assert.equal(phaseIndex(undefined), -1);
});

test('events back from the PDS earn the same badges', async () => {
  // What a reinstall sees: every event through toRecord and JSON, as a pull returns it.
  const { fromRecord } = await import('../public/social/sync.js');
  const book = logbook('2026-12-19T12:30:00Z', 540).challenge(1).challenge(2).tour(['belt', 'sirius']).moon(nextPhase(Date.parse('2026-12-20T00:00:00Z'), 180));
  const pulled = book.events.map((e) => fromRecord(e.id, JSON.parse(JSON.stringify(toRecord(e)))));
  assert.deepEqual(
    evaluate(pulled, '2026-12-31').map((r) => [r.badge.id, r.progress]),
    evaluate(book.events, '2026-12-31').map((r) => [r.badge.id, r.progress]),
  );
  assert.ok(evaluate(pulled, '2026-12-31').filter((r) => r.earned).length >= 7);
  // And through the store.
  const store = createStore(memoryBackend());
  await store.put(pulled);
  assert.deepEqual(findsIn(await store.all()), findsIn(book.events));
});

test('the module is wired in, cached offline and keeps out of the app shell', () => {
  const worker = file('sw.js'),
    html = file('index.html');
  assert.ok(file('social/index.js').includes("'./achievements.js'"));
  for (const module of ['achievements', 'badges', 'streak']) {
    assert.ok(worker.includes(`'social/${module}.js'`), module);
    assert.ok(!file(`social/${module}.js`).includes('vendor/atproto.js'), module);
    assert.ok(!html.includes(module + '.js'), module);
  }
  assert.ok(!html.includes('nb-'), 'the feature’s styles live in its module');
  // The rules do not need a browser.
  for (const module of ['badges', 'streak']) assert.ok(!/\b(document|localStorage|indexedDB)\b|\bwindow\.[a-z]/.test(file(`social/${module}.js`)), module);
  const lexicon = JSON.parse(file(`lexicons/${NSID.badge}.json`)).defs.main;
  assert.equal(lexicon.key, 'any');
  assert.deepEqual(lexicon.record.required, ['badge', 'createdAt']);
});
