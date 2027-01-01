import test from 'node:test';
import assert from 'node:assert/strict';
import { star } from '../web/js/astronomy/stars.js';
import { challenges, lightNames } from '../web/js/data/challenges.js';
import { lessonOrder, lessons, practiceLabels } from '../web/js/data/lessons.js';
import { patterns } from '../web/js/data/patterns.js';

test('every pattern and challenge uses stars that are in the catalog', () => {
  for (const { name, lines } of patterns)
    for (const id of lines.flat()) assert.ok(star(id), `${name}: ${id}`);
  for (const { name, targets = [], lead = [] } of challenges)
    for (const id of [...targets, ...lead]) assert.ok(id < 0 || star(id), `${name}: ${id}`);
});

test('the order of challenges and lessons still fits the progress people have saved', () => {
  assert.equal(challenges.length, 13);
  assert.equal(challenges[1].name, 'Find the North Star');
  assert.equal(challenges[12].light, 'Meteor');
  assert.equal(lessons.length, 11);
  assert.equal(lessons[4].title, 'Find north with Polaris');
  assert.equal(lessons[10].title, 'Tell the two Dippers apart');
});

test('lessons and challenges are complete', () => {
  assert.deepEqual(
    lessonOrder.toSorted((a, b) => a - b),
    [...lessons.keys()],
  );
  for (const { title, answers, correct, practice } of lessons) {
    assert.ok(answers[correct], title);
    assert.ok(challenges[practice] || practiceLabels[practice], title);
  }
  for (const { name, light, captions, targets } of challenges) {
    if (light) assert.ok(lightNames.includes(light), name);
    if (captions) assert.equal(captions.length, targets.length, name);
  }
});
