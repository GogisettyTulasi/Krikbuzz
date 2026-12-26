import test from 'node:test';
import assert from 'node:assert/strict';
import { step } from '../src/engine.js';

test('invariants hold over 20,000 deliveries', () => {
  let seed = 7, state = null, completed = 0;
  const rng = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  for (let i = 0; i < 20000; i++) {
    const before = state?.status === 'live' ? state.legal : 0;
    const { state: s, ball } = step(state, rng);
    assert.equal(s.legal - before, ['wd', 'nb'].includes(ball.kind) ? 0 : 1);
    assert.equal(Object.values(s.batting).reduce((n, b) => n + b.runs, 0) + s.extras, s.runs);
    assert.ok(s.legal <= 120 && s.wickets <= 10);
    if (s.wickets < 10) assert.notEqual(s.striker, s.nonStriker);
    if (s.status === 'complete') completed++;
    state = s;
  }
  assert.ok(completed > 10);
});

test('a single rotates strike; a single off the last ball keeps strike', () => {
  const single = () => 0.4; // lands in the "1" weight band
  const first = step(null, single);
  assert.equal(first.ball.kind, '1');
  assert.equal(first.state.striker, 1);
  let s = null;
  for (let i = 0; i < 6; i++) s = step(s, single).state;
  assert.equal(s.striker, 1);
  assert.equal(s.legal, 6);
  assert.equal(s.bowler, 7);
});
