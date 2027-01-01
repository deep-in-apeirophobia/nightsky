import test from 'node:test';
import assert from 'node:assert/strict';
import { savedPlace } from '../web/js/sky/saved-place.js';

const withSaved = (text) => {
  globalThis.localStorage = { getItem: () => text };
  return savedPlace();
};

test('a saved place comes back, under a name the app knows', () => {
  const sydney = { name: 'Sydney', lat: -33.87, lon: 151.21, zone: 10 };
  assert.deepEqual(withSaved('["Sydney",-33.87,151.21,10]'), sydney);
  assert.equal(withSaved('["Old name",10,20,1]').name, 'Custom');
});

test('a damaged saved place counts as none, and the app still starts', () => {
  for (const text of ['{"a":1}', '5', 'true', '{broken', 'null']) assert.equal(withSaved(text), null, text);
});
