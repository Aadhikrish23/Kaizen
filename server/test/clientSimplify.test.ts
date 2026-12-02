import test from 'node:test';
import assert from 'node:assert/strict';
import { loadClientModule } from './helpers/loadClientModule';

const weights = loadClientModule('client/src/features/inventory/weights.ts');
const clock = loadClientModule('client/src/utils/clockTime.ts');

test('weights from a step up to the heaviest', () => {
  assert.deepEqual(weights.generateWeights(10, 2), [2, 4, 6, 8, 10]);
  assert.deepEqual(weights.generateWeights(10, 2.5), [2.5, 5, 7.5, 10]);
  assert.deepEqual(weights.generateWeights(1, 0.25), [0.25, 0.5, 0.75, 1]);
  assert.deepEqual(weights.generateWeights(0.3, 0.1), [0.1, 0.2, 0.3]); // no floating point drift
});

test('nonsense numbers give no weights rather than a wrong list', () => {
  for (const [heaviest, step] of [[0, 2], [10, 0], [-5, 2], [10, 20], [NaN, 2], [10, NaN], [1000, 1]]) {
    assert.deepEqual(weights.generateWeights(heaviest, step), [], `${heaviest}/${step}`);
  }
});

test('the heaviest weight comes from the equipment, not from logged workouts', () => {
  assert.equal(weights.heaviestAvailableKg([]), 0);
  assert.equal(weights.heaviestAvailableKg([{ availableWeightsKg: [] }, {}]), 0);
  assert.equal(weights.heaviestAvailableKg([{ availableWeightsKg: [2, 4, 10] }, { availableWeightsKg: [5, 20] }, {}]), 20);
});

test('the time sent to the API is 24-hour HH:MM whatever the browser locale is', () => {
  assert.equal(clock.clockTime24(new Date(2026, 0, 5, 9, 5)), '09:05');
  assert.equal(clock.clockTime24(new Date(2026, 0, 5, 0, 0)), '00:00');
  assert.equal(clock.clockTime24(new Date(2026, 0, 5, 23, 59)), '23:59');
  assert.match(clock.clockTime24(), /^\d{2}:\d{2}$/);
});
