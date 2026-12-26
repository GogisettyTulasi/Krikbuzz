import test from 'node:test';
import assert from 'node:assert/strict';
import { step, score, result } from '../src/engine.js';
test('dismissals, partnerships and results stay consistent', () => {
  let seed = 11, s = null;
  const rng = () => (seed = (seed * 48271) % 2147483647) / 2147483647, types = new Set();
  for (let i = 0; i < 30000; i++) {
    const r = step(s, rng); s = r.state;
    if (r.ball.wicket) types.add(r.ball.wicket.type);
    const stands = (s.fow ?? []).reduce((n, f) => n + f.partnership, 0) + s.partnership.runs;
    assert.equal(stands, s.runs);
    assert.equal(Object.values(s.batting).filter(b => b.out).length, s.wickets);
    assert.ok(Object.values(s.bowling).reduce((n, b) => n + b.wickets, 0) <= s.wickets);
    if (s.status === 'complete') assert.ok(score(s).result);
  }
  assert.equal(types.size, 5);
});
test('result wording', () => {
  const s = { status: 'complete', target: 101, wickets: 7 };
  assert.match(result({ ...s, runs: 101 }), /Violet Vipers won by 3 wickets/);
  assert.match(result({ ...s, runs: 99 }), /Lavender Lions won by 1 run$/);
  assert.equal(result({ ...s, runs: 100 }), 'Match tied');
});
