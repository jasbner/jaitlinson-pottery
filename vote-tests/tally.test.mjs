// Bucket vote's counting rule. Run with `npm run test:vote`.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { tally, cleanScores } from '../vote/tally.js';

const winner = (b, k) => tally(b, k).at(-1).win;

test('a clear favourite wins in the first pour', () => {
  const r = tally([[10, 0, 0], [9, 1, 0], [8, 2, 0]], 3);
  assert.equal(r.length, 1);
  assert.equal(r[0].win, 0);
});

test('every ballot is worth the same: maxing all sliders adds nothing', () => {
  // Voter 2 scores everything 10, so their 100 drops split evenly and change no ranking.
  const r = tally([[10, 0], [10, 10], [0, 10]], 2)[0];
  assert.ok(Math.abs(r.pct[0] - 50) < 1e-9 && Math.abs(r.pct[1] - 50) < 1e-9);
});

test('the emptiest is knocked out and its drops re-poured (the page’s dinner example)', () => {
  const r = tally([[9, 6, 3, 0], [2, 9, 7, 4], [8, 0, 6, 9], [3, 8, 9, 2], [7, 5, 0, 8]], 4);
  assert.deepEqual(r.map((x) => x.out ?? null), [3, 2, null]);
  assert.equal(r.at(-1).win, 0);
  assert.equal(Math.round(r.at(-1).pct[0]), 53);
  for (const x of r) {
    const total = x.pct.reduce((a, b) => a + b, 0);
    assert.ok(Math.abs(total - 100) < 1e-6, 'each round pours exactly 100%');
  }
});

test('a ballot with nothing left above 0 sits the round out', () => {
  const r = tally([[10, 0, 0], [0, 5, 5], [0, 6, 4], [0, 0, 0]], 3);
  assert.ok(r.every((x) => x.spilt >= 1));
});

test('a dead heat goes to the higher total score', () => {
  // Shares tie 50/50; choice 1 has the higher raw total.
  assert.equal(winner([[10, 10], [0, 2], [1, 0]], 2), 1);
});

test('one choice left always wins, and no ballots still returns a round', () => {
  assert.equal(winner([[0, 3]], 2), 1);
  assert.equal(tally([], 3).length, 1);
});

test('cleanScores clamps and rejects malformed ballots', () => {
  assert.deepEqual(cleanScores([1, '4', 12, -3, 2.6], 5), [1, 4, 10, 0, 3]);
  assert.equal(cleanScores([1, 2], 3), null);
  assert.equal(cleanScores('nope', 2), null);
});
