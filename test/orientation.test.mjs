import test from 'node:test';
import assert from 'node:assert/strict';
import { isInside, landOutline, landOutside } from '../web/js/draw/hills.js';
import { levelAxes, phoneAxes, turnAxes } from '../web/js/lib/orientation.js';
import { azimuthOf } from '../web/js/lib/vectors.js';
import { projectAngles } from '../web/js/sky/projection.js';
import { takeReading } from '../web/js/sky/sensor.js';
import { motion, view } from '../web/js/state.js';

Object.assign(view, { w: 390, h: 844, cy: 422, focal: 350 });
function project(pose, azimuth, altitude) {
  view.pose = pose;
  return projectAngles(azimuth, altitude);
}
function near(actual, expected) {
  assert.ok(Math.abs(actual - expected) < 1e-8, actual + ' should equal ' + expected);
}

test('upright phone points north and tilts toward the zenith', () => {
  for (const [alpha, beta, bearing, altitude] of [
    [0, 90, 0, 0],
    [270, 120, 90, 30],
    [180, 80, 180, -10],
    [90, 135, 270, 45],
  ]) {
    const pose = phoneAxes(alpha, beta, 0, 0);
    near(azimuthOf(pose.forward), bearing);
    const [x, y] = project(pose, bearing, altitude);
    near(x, 195);
    near(y, 422);
    assert.ok(project(pose, bearing + 1, altitude)[0] > 195);
    assert.ok(project(pose, bearing, altitude + 1)[1] < 422);
  }
});

test('screen rotation keeps forward fixed and rotates the projected axes', () => {
  const portrait = phoneAxes(0, 90, 0, 0);
  const landscape = phoneAxes(0, 90, 0, 90);
  assert.deepEqual(landscape.forward, portrait.forward);
  const [x, y] = project(landscape, 1, 0);
  near(x, 195);
  near(422 - y, project(portrait, 1, 0)[0] - 195);
  assert.ok(project(landscape, 0, 1)[0] < 195);
});

test('view remains orthonormal through roll, north and zenith', () => {
  for (const angles of [
    [359, 90, 45, 90],
    [1, 89, -57, 270],
    [0, 180, 0, 0],
    [217, 146, 11, 0],
  ]) {
    const { forward, right, up } = phoneAxes(...angles);
    for (const axis of [forward, right, up]) near(Math.hypot(...axis), 1);
    for (const [a, b] of [
      [forward, right],
      [forward, up],
      [up, right],
    ])
      near(
        a.reduce((sum, v, i) => sum + v * b[i], 0),
        0,
      );
  }
  assert.ok(project(phoneAxes(1, 90, 0, 0), 1, 0)[0] > 195);
  assert.ok(project(phoneAxes(359, 90, 0, 0), 359, 0)[0] < 195);
});

test('the touch view matches a phone held level', () => {
  for (const [bearing, altitude] of [
    [0, 0],
    [90, 30],
    [270, 45],
  ]) {
    const touch = levelAxes(bearing, altitude),
      phone = phoneAxes(360 - bearing, 90 + altitude, 0, 0);
    for (const axis of ['forward', 'right', 'up']) touch[axis].forEach((v, i) => near(v, phone[axis][i]));
  }
});

test('blending turns the short way and lands on the goal', () => {
  const a = levelAxes(350, 10);
  near(azimuthOf(turnAxes(a, levelAxes(10, 10), 0.5).forward), 0);
  for (const goal of [
    levelAxes(170, 80),
    phoneAxes(200, 60, 40, 90),
    phoneAxes(91, 10, -70, 0),
    phoneAxes(180, 90, 180, 0),
  ]) {
    const end = turnAxes(a, goal, 1);
    for (const axis of ['forward', 'right', 'up']) end[axis].forEach((v, i) => near(v, goal[axis][i]));
    let pose = a;
    for (let i = 0; i < 200; i++) pose = turnAxes(pose, goal, 0.2);
    pose.forward.forEach((v, i) => near(v, goal.forward[i]));
  }
});

test('one compass reading followed by silence does not freeze the map', () => {
  const send = (now, type, alpha) => {
    takeReading({ type, alpha, beta: 100, gamma: 0, absolute: type.endsWith('absolute') }, now);
    return motion.latest.alpha;
  };
  near(send(0, 'deviceorientationabsolute', 10), 10);
  near(send(16, 'deviceorientation', 200), 10);
  near(send(900, 'deviceorientation', 230), 40);
  near(send(916, 'deviceorientationabsolute', 42), 42);
});

test('land stays below the horizon when the phone is nearly level', () => {
  // The nearest hills, as low as compass mode makes them.
  view.relief = 0.4;
  const spots = [
    { altitude: 12, isLand: false },
    { altitude: 6, isLand: false },
    { altitude: -3, isLand: true },
    { altitude: -12, isLand: true },
  ];
  for (let pitch = -5; pitch <= 5; pitch += 0.1)
    for (const azimuth of [0, 47.3, 181, 300.2]) {
      view.pose = levelAxes(azimuth, pitch);
      const outline = landOutline(3, 0.5),
        outside = landOutside(outline);
      for (const { altitude, isLand } of spots)
        for (const turn of [-25, 0, 25]) {
          const inside = isInside(outline, ...projectAngles(azimuth + turn, altitude));
          assert.equal(inside !== outside, isLand, `${azimuth + turn}° ${altitude}°, looking at ${pitch}°`);
        }
    }
});
