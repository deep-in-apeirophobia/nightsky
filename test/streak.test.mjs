import test from 'node:test';
import assert from 'node:assert/strict';
import { nightOf, normalise } from '../public/social/store.js';
import { activeNights, addNights, cloudyNights, isActive, nightsBetween, streak, streakOf } from '../public/social/streak.js';

const run = (from, count) => Array.from({ length: count }, (_, i) => addNights(from, i));
const pick = (s) => [s.current, s.best];

test('no nights, one night, and a plain run', () => {
  assert.deepEqual(pick(streak([], '2026-12-19')), [0, 0]);
  const one = streak(['2026-12-19'], '2026-12-19');
  assert.deepEqual(pick(one), [1, 1]);
  assert.ok(one.activeTonight && one.start === '2026-12-19' && one.last === '2026-12-19');
  const five = streak(run('2026-12-15', 5), '2026-12-19');
  assert.deepEqual(pick(five), [5, 5]);
  assert.equal(five.start, '2026-12-15');
  assert.deepEqual(five.rested, []);
});

test('order, repeats, rubbish and nights after tonight do not matter', () => {
  const s = streak(['2026-12-19', '2026-12-17', '2026-12-18', '2026-12-18', 'nope', null, '2026-13-45', '2026-12-25'], '2026-12-19');
  assert.deepEqual(pick(s), [3, 3]);
});

test('tonight is still open: not having looked yet does not end a streak', () => {
  const s = streak(run('2026-12-16', 3), '2026-12-19');
  assert.deepEqual(pick(s), [3, 3]);
  assert.equal(s.activeTonight, false);
  assert.equal(s.last, '2026-12-18');
  assert.deepEqual(s.rested, []);
  assert.equal(s.freeLeft, 1);
});

test('one missed night a week is forgiven and is not counted', () => {
  // Missed the 17th.
  const s = streak(['2026-12-15', '2026-12-16', '2026-12-18', '2026-12-19'], '2026-12-19');
  assert.deepEqual(pick(s), [4, 4]);
  assert.deepEqual(s.rested, [{ night: '2026-12-17', cloudy: false }]);
  assert.equal(s.freeLeft, 0);
  // Missed last night, and tonight is not over.
  assert.deepEqual(pick(streak(['2026-12-16', '2026-12-17'], '2026-12-19')), [2, 2]);
  // By tomorrow, with nothing tonight either, it is gone; the best stays.
  assert.deepEqual(pick(streak(['2026-12-16', '2026-12-17'], '2026-12-20')), [0, 2]);
});

test('two missed nights in a row, or two in a week, end it', () => {
  assert.deepEqual(pick(streak(['2026-12-14', '2026-12-15', '2026-12-18', '2026-12-19'], '2026-12-19')), [2, 2]);
  // Misses on the 12th and the 16th are four nights apart.
  const close = streak(['2026-12-10', '2026-12-11', '2026-12-13', '2026-12-14', '2026-12-15', '2026-12-17'], '2026-12-17');
  assert.deepEqual(pick(close), [1, 5]);
  assert.equal(close.bestStart, '2026-12-10');
  assert.equal(close.bestEnd, '2026-12-15');
  // Seven nights apart is a new week.
  const apart = streak([...run('2026-12-01', 3), ...run('2026-12-05', 6), ...run('2026-12-12', 2)], '2026-12-13');
  assert.deepEqual(pick(apart), [11, 11]);
  assert.deepEqual(
    apart.rested.map((r) => r.night),
    ['2026-12-04', '2026-12-11'],
  );
});

test('a cloudy check-in keeps the streak without adding to it', () => {
  const nights = ['2026-12-14', '2026-12-15', '2026-12-18', '2026-12-19'];
  const s = streak(nights, '2026-12-19', { cloudy: ['2026-12-16', '2026-12-17'] });
  assert.deepEqual(pick(s), [4, 4]);
  assert.deepEqual(s.rested, [
    { night: '2026-12-16', cloudy: true },
    { night: '2026-12-17', cloudy: true },
  ]);
  assert.equal(s.cloudyLeft, 0);
  assert.equal(s.freeLeft, 1);
  // Cloudy, cloudy, then one free night: three in a row is the most that can be bridged.
  assert.deepEqual(pick(streak(['2026-12-14', '2026-12-18'], '2026-12-18', { cloudy: ['2026-12-15', '2026-12-16'] })), [2, 2]);
  assert.deepEqual(pick(streak(['2026-12-14', '2026-12-19'], '2026-12-19', { cloudy: run('2026-12-15', 4) })), [1, 1]);
  // Checking in every night does not hold a streak forever.
  assert.deepEqual(pick(streak(['2026-12-01'], '2026-12-19', { cloudy: run('2026-12-02', 18) })), [0, 1]);
});

test('cloudy tonight is reported, and an active night outranks its cloudy mark', () => {
  const waiting = streak(['2026-12-17', '2026-12-18'], '2026-12-19', { cloudy: ['2026-12-19'] });
  assert.ok(waiting.cloudyTonight && !waiting.activeTonight);
  assert.equal(waiting.current, 2);
  const both = streak(['2026-12-18', '2026-12-19'], '2026-12-19', { cloudy: ['2026-12-19'] });
  assert.ok(!both.cloudyTonight && both.activeTonight);
  assert.deepEqual(both.rested, []);
  // Tomorrow, last night's cloud has done its job.
  assert.deepEqual(pick(streak(['2026-12-17', '2026-12-18'], '2026-12-20', { cloudy: ['2026-12-19'] })), [2, 2]);
});

test('the rule can be made strict or looser', () => {
  const nights = ['2026-12-15', '2026-12-17', '2026-12-19'];
  assert.deepEqual(pick(streak(nights, '2026-12-19', { rest: { free: 0 } })), [1, 1]);
  assert.deepEqual(pick(streak(nights, '2026-12-19', { rest: { free: 2 } })), [3, 3]);
  assert.deepEqual(pick(streak(nights, '2026-12-19')), [1, 2]);
});

test('runs cross months, years and leap days', () => {
  assert.deepEqual(pick(streak(run('2026-12-28', 8), '2027-01-04')), [8, 8]);
  assert.deepEqual(pick(streak(run('2028-02-26', 6), '2028-03-02')), [6, 6]);
  assert.equal(addNights('2028-02-28', 1), '2028-02-29');
  assert.equal(addNights('2027-02-28', 1), '2027-03-01');
  assert.equal(addNights('2027-01-01', -1), '2026-12-31');
  assert.equal(nightsBetween('2026-12-19', '2027-01-02'), 14);
});

test('what counts as stargazing', () => {
  const event = (fields) => normalise({ at: Date.UTC(2026, 11, 19, 21), tz: 0, ...fields });
  assert.ok(isActive(event({ type: 'star', star: 11767 })));
  assert.ok(isActive(event({ type: 'challenge', level: 1 })));
  assert.ok(isActive(event({ type: 'moon' })));
  assert.ok(isActive(event({ type: 'tourEnd', stops: 2, total: 5 })));
  assert.ok(!isActive(event({ type: 'tourEnd', stops: 0, total: 5 })), 'a tour closed before any stop');
  assert.ok(!isActive(event({ type: 'tourStart', stops: 5 })));
  assert.ok(!isActive(event({ type: 'session' })), 'opening the app');
  assert.ok(!isActive(event({ type: 'cloudy' })));
  assert.ok(!isActive(event({ type: 'photo' })), 'another feature’s type');
});

test('midnight belongs to the evening before', () => {
  // 23:30 and 00:30 either side of midnight in Tehran (UTC+3:30), then the next evening.
  const tz = 210,
    local = (text) => Date.parse(text + 'Z') - tz * 60000,
    events = [
      normalise({ type: 'star', at: local('2026-12-18T23:30'), tz }),
      normalise({ type: 'star', at: local('2026-12-19T00:30'), tz }),
      normalise({ type: 'moon', at: local('2026-12-19T11:59'), tz }),
      normalise({ type: 'star', at: local('2026-12-19T12:00'), tz }),
      normalise({ type: 'session', at: local('2026-12-20T21:00'), tz }),
    ];
  assert.deepEqual(activeNights(events), ['2026-12-18', '2026-12-19']);
  // At 1 am on the 20th it is still the night of the 19th.
  assert.equal(nightOf(local('2026-12-20T01:00'), tz), '2026-12-19');
  assert.deepEqual(pick(streakOf(events, nightOf(local('2026-12-20T01:00'), tz))), [2, 2]);
  // A session alone on the 20th does not extend it.
  assert.deepEqual(pick(streakOf(events, '2026-12-20')), [2, 2]);
  assert.equal(streakOf(events, '2026-12-20').activeTonight, false);
});

// The device's own zone, as the app sees it. Node rereads TZ when it changes.
function inZone(zone, work) {
  const before = process.env.TZ;
  process.env.TZ = zone;
  try {
    return work();
  } finally {
    if (before === undefined) delete process.env.TZ;
    else process.env.TZ = before;
  }
}

test('an evening a day makes a streak in every time zone, through clock changes', () => {
  const cases = [
    ['America/New_York', 2026, 2, 5], // clocks go forward 8 March 2026
    ['America/New_York', 2026, 9, 29], // and back 1 November
    ['Europe/London', 2026, 2, 26], // forward 29 March
    ['Australia/Lord_Howe', 2026, 9, 1], // a half-hour change, 4 October
    ['Pacific/Auckland', 2026, 8, 24], // southern spring, 27 September
    ['Pacific/Kiritimati', 2026, 11, 28], // UTC+14, across new year
    ['Pacific/Pago_Pago', 2026, 11, 28], // UTC−11
    ['Asia/Kathmandu', 2026, 5, 10], // UTC+5:45
    ['UTC', 2026, 1, 25],
  ];
  for (const [zone, year, month, day] of cases)
    inZone(zone, () => {
      const events = [];
      for (let i = 0; i < 8; i++) {
        // Alternate early evening and the small hours of the next morning.
        const at = i % 2 ? new Date(year, month, day + i + 1, 2, 30) : new Date(year, month, day + i, 20, 15);
        events.push(normalise({ type: 'star', at: at.getTime() }));
      }
      const nights = activeNights(events),
        tonight = nightOf(new Date(year, month, day + 7, 23, 0).getTime());
      assert.equal(nights.length, 8, zone + ': ' + nights);
      assert.equal(nightsBetween(nights[0], nights[7]), 7, zone);
      assert.equal(tonight, nights[7], zone);
      assert.deepEqual(pick(streakOf(events, tonight)), [8, 8], zone);
    });
});

test('the hour that is skipped or repeated lands in one night', () =>
  inZone('America/New_York', () => {
    // 01:30 happens twice on 1 November 2026; both belong to the night of 31 October.
    const first = Date.parse('2026-11-01T05:30:00Z'),
      second = Date.parse('2026-11-01T06:30:00Z');
    assert.equal(nightOf(first), '2026-10-31');
    assert.equal(nightOf(second), '2026-10-31');
    // 02:30 does not exist on 8 March 2026; 03:30 EDT is still the night of the 7th.
    assert.equal(nightOf(Date.parse('2026-03-08T07:30:00Z')), '2026-03-07');
    // Noon starts the next night on both days, whichever offset is in force.
    assert.equal(nightOf(new Date(2026, 10, 1, 11, 59).getTime()), '2026-10-31');
    assert.equal(nightOf(new Date(2026, 10, 1, 12, 0).getTime()), '2026-11-01');
    assert.equal(nightOf(new Date(2026, 2, 8, 11, 59).getTime()), '2026-03-07');
    assert.equal(nightOf(new Date(2026, 2, 8, 12, 0).getTime()), '2026-03-08');
  }));

test('travelling keeps the night each event was logged in', () => {
  // London evening, then Tokyo the next evening: each uses the zone it was logged in.
  const events = [
    normalise({ type: 'star', at: Date.parse('2026-12-17T22:00:00Z'), tz: 0 }),
    normalise({ type: 'star', at: Date.parse('2026-12-18T12:00:00Z'), tz: 540 }), // 21:00 in Tokyo
    normalise({ type: 'star', at: Date.parse('2026-12-19T13:00:00Z'), tz: 540 }),
    normalise({ type: 'cloudy', at: Date.parse('2026-12-20T13:00:00Z'), tz: 540 }),
  ];
  assert.deepEqual(activeNights(events), ['2026-12-17', '2026-12-18', '2026-12-19']);
  assert.deepEqual(cloudyNights(events), ['2026-12-20']);
  assert.deepEqual(pick(streakOf(events, '2026-12-21')), [3, 3]);
});
