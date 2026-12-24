/**
 * FLUX — Pure ELO rating, win-streak & leaderboard math (zero I/O, zero DOM).
 */

export const START_RATING = 1000;
const K_FACTOR = 28;
const MIN_RATING = 100;

export function makeDefaultEntry(name) {
  return {
    name: String(name || 'Builder').slice(0, 18),
    rating: START_RATING,
    wins: 0,
    losses: 0,
    streak: 0,
    bestStreak: 0,
  };
}

/**
 * Compute updated ELO + win streak entries for a decisive match.
 * Pure function — never mutates inputs.
 */
export function computeMatchRatings(winnerEntry, loserEntry) {
  const w = { ...makeDefaultEntry(winnerEntry?.name), ...winnerEntry };
  const l = { ...makeDefaultEntry(loserEntry?.name), ...loserEntry };

  const expectedW = 1 / (1 + Math.pow(10, (l.rating - w.rating) / 400));
  const expectedL = 1 - expectedW;

  const deltaW = Math.max(8, Math.round(K_FACTOR * (1 - expectedW)));
  const deltaL = Math.max(8, Math.round(K_FACTOR * expectedL));

  const nextStreak = w.streak + 1;
  return {
    winner: {
      ...w,
      rating: w.rating + deltaW,
      wins: w.wins + 1,
      streak: nextStreak,
      bestStreak: Math.max(w.bestStreak || 0, nextStreak),
    },
    loser: {
      ...l,
      rating: Math.max(MIN_RATING, l.rating - deltaL),
      losses: l.losses + 1,
      streak: 0,
    },
    deltaW,
    deltaL,
  };
}

/** Sort top entries by rating desc, then wins desc, then bestStreak desc. */
export function sortLeaderboard(entries, limit = 10) {
  return entries
    .slice()
    .sort((a, b) => (b.rating - a.rating) || (b.wins - a.wins) || ((b.bestStreak || 0) - (a.bestStreak || 0)))
    .slice(0, limit);
}
