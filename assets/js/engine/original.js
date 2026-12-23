// The first Icewire estimate, kept unchanged as a benchmark: two hits and two misses added to the last 20 games.
export const estimate = (hits, n, side = 'yes') => ((side === 'yes' ? hits : n - hits) + 2) / (n + 4);
export const fee = (p) => Math.ceil(100 * 0.11 * p * (1 - p)) / 100;
export function ceiling(hits, n, side = 'yes') {
  for (let cents = 99; cents >= 1; cents--) if (estimate(hits, n, side) - cents / 100 - fee(cents / 100) >= 0.05 - 1e-9) return cents / 100;
  return 0;
}
const SLOT = { g1: 1, g2: 2, a1: 3, a2: 4, p1: 5, p2: 6, p3: 7 };
/** Estimate from the counts published with each player, or null below fifteen games. */
export function fromPlayer(player, event, side = 'yes') {
  const n = player.v1[0];
  return n >= 15 && SLOT[event] ? estimate(player.v1[SLOT[event]], n, side) : null;
}
