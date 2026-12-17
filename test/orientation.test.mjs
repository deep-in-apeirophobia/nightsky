import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const html = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');
const math = html.slice(html.indexOf('const D = Math.PI'), html.indexOf('const data ='));
const axes = html.slice(html.indexOf('const dot3'), html.indexOf('function updateBearing'));
const { phoneAxes, heading, project, levelAxes, turnAxes } = runInNewContext(
  math +
    axes +
    `
    let pose, W=390, cy=422, F=350;
    ({phoneAxes, heading, levelAxes, turnAxes, project(camera, a, b) {
      pose = camera;
      return motionProjection(a,b);
    }})
  `,
  {},
);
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
    near(heading(pose.forward), bearing);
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
  near(heading(turnAxes(a, levelAxes(10, 10), 0.5).forward), 0);
  for (const goal of [levelAxes(170, 80), phoneAxes(200, 60, 40, 90), phoneAxes(91, 10, -70, 0), phoneAxes(180, 90, 180, 0)]) {
    const end = turnAxes(a, goal, 1);
    for (const axis of ['forward', 'right', 'up']) end[axis].forEach((v, i) => near(v, goal[axis][i]));
    let pose = a;
    for (let i = 0; i < 200; i++) pose = turnAxes(pose, goal, 0.2);
    pose.forward.forEach((v, i) => near(v, goal.forward[i]));
  }
});

test('one compass reading followed by silence does not freeze the map', () => {
  const reading = html.slice(html.indexOf('function orientationReading'), html.indexOf('function motionHelp'));
  const sensor = runInNewContext(
    math +
      axes +
      `
      let latest = null, source = '', compassOffset = null, northCorrection = 0, now = 0;
      let tracking = true, aligning = false, motionTimeout, alignmentTimer;
      const performance = { now: () => now }, clearTimeout = () => {};
      ${reading}
      ({ send(time, type, alpha) {
        now = time;
        orientationReading({ type, alpha, beta: 100, gamma: 0, absolute: type.endsWith('absolute') });
        return latest.alpha;
      }})
    `,
    {},
  );
  near(sensor.send(0, 'deviceorientationabsolute', 10), 10);
  near(sensor.send(16, 'deviceorientation', 200), 10);
  near(sensor.send(900, 'deviceorientation', 230), 40);
  near(sensor.send(916, 'deviceorientationabsolute', 42), 42);
});

test('land stays below the horizon when the phone is nearly level', () => {
  const land = html.slice(html.indexOf('function landOutline'), html.indexOf('function paintEarth'));
  const wrongSide = runInNewContext(
    math +
      axes +
      `
      const W = 390, H = 844, cy = 422, F = 300;
      let pose;
      // A wavy ridge between 1 and 3 degrees high.
      const hillHeight = (n, a) => 2 + sin(a * D * 9);
      ${land}
      ((azimuth, altitude) => {
        pose = levelAxes(azimuth, altitude);
        const line = landOutline(0, 0.5), outside = landOutside(line);
        let wrong = 0;
        for (const [up, ground] of [[12, false], [6, false], [-3, true], [-12, true]])
          for (const turn of [-25, 0, 25]) {
            const [x, y] = projectVector(horizonVector(azimuth + turn, up));
            let inside = false;
            for (let i = 0, j = line.length - 1; i < line.length; j = i++) {
              const [a, b] = line[i], [c, d] = line[j];
              if (b > y !== d > y && x < ((c - a) * (y - b)) / (d - b) + a) inside = !inside;
            }
            if ((inside !== outside) !== ground) wrong++;
          }
        return wrong;
      })
    `,
    {},
  );
  for (let altitude = -5; altitude <= 5; altitude += 0.1)
    for (const azimuth of [0, 47.3, 181, 300.2]) assert.equal(wrongSide(azimuth, altitude), 0, `${azimuth} ${altitude}`);
});
