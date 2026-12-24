/**
 * Unit tests for FLUX ELO rating, win-streak & leaderboard sorting.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  START_RATING,
  makeDefaultEntry,
  computeMatchRatings,
  sortLeaderboard,
} from '../cloudflare/src/leaderboard.js';

test('ELO: equal players exchange symmetric points and update streaks', () => {
  const a = makeDefaultEntry('Alice');
  const b = makeDefaultEntry('Bob');
  const res = computeMatchRatings(a, b);

  assert.equal(res.winner.rating, START_RATING + res.deltaW);
  assert.equal(res.loser.rating, START_RATING - res.deltaL);
  assert.equal(res.winner.wins, 1);
  assert.equal(res.winner.streak, 1);
  assert.equal(res.winner.bestStreak, 1);
  assert.equal(res.loser.losses, 1);
  assert.equal(res.loser.streak, 0);
});

test('ELO: beating a stronger opponent awards more points than beating a weaker one', () => {
  const underdog = { ...makeDefaultEntry('U'), rating: 900 };
  const champ = { ...makeDefaultEntry('C'), rating: 1200 };
  const upset = computeMatchRatings(underdog, champ);
  const expected = computeMatchRatings(champ, underdog);

  assert.ok(upset.deltaW > expected.deltaW);
});

test('ELO: rating never drops below floor 100 and winner streak resets only on loss', () => {
  const low = { ...makeDefaultEntry('Low'), rating: 102, streak: 3, bestStreak: 3 };
  const hi = { ...makeDefaultEntry('Hi'), rating: 1400, streak: 2, bestStreak: 4 };
  const res = computeMatchRatings(hi, low);

  assert.ok(res.loser.rating >= 100);
  assert.equal(res.loser.streak, 0);
  assert.equal(res.loser.bestStreak, 3);
  assert.equal(res.winner.streak, 3);
  assert.equal(res.winner.bestStreak, 4);
});

test('sortLeaderboard orders by rating desc, then wins desc, and caps length', () => {
  const list = [
    { name: 'B', rating: 1050, wins: 2, losses: 1, streak: 1, bestStreak: 1 },
    { name: 'A', rating: 1100, wins: 3, losses: 0, streak: 3, bestStreak: 3 },
    { name: 'C', rating: 1050, wins: 5, losses: 2, streak: 0, bestStreak: 2 },
  ];
  const sorted = sortLeaderboard(list, 2);
  assert.deepEqual(sorted.map((x) => x.name), ['A', 'C']);
});
