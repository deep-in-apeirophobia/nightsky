import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const html = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');
const math = html.slice(html.indexOf('const D = Math.PI'), html.indexOf('const data ='));
const axes = html.slice(html.indexOf('const dot3'), html.indexOf('function drawMotionSky'));
const { phoneAxes, heading, project } = runInNewContext(
  math +
    axes +
    `
    let pose, W=390, cy=422, F=350;
    ({phoneAxes, heading, project(camera, a, b) {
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
