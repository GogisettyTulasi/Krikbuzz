import test from 'node:test';
import assert from 'node:assert/strict';
import { points, bucketOf, openCycle, answer } from '../src/rules.js';
test('prediction scoring', () => {
  assert.deepEqual([bucketOf(5), bucketOf(6), bucketOf(11)], ['0-5', '6-10', '11+']);
  assert.deepEqual([points('0-5', '0-5'), points('0-5', '6-10'), points('0-5', '11+')], [10, 3, 0]);
});
test('started overs are locked', () => {
  const s = { cycle: 3, innings: 1, status: 'live', startedOver: 4 };
  assert.equal(openCycle(s, 1, 4), null);
  assert.equal(openCycle(s, 1, 5), 3);
  assert.equal(openCycle({ ...s, status: 'complete' }, 1, 1), 4);
});
test('ask does not invent a target', () => assert.match(answer('runs required?', { target: null }), /no target/));
