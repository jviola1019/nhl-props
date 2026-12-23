// Turns a forecast and a quote into a verdict with reasons. The rule is conservative and unproven against past prices.
import { breakEvenPrice, costOf, expectedValue, noVig } from './odds.js';

export const RULE = { maxAge: 60000, maxSpread: 0.1, minSize: 20, minDress: 0.85, disagreement: 3, lowPrice: 0.05, highPrice: 0.95 };
export const CHECKS = {
  game: 'Game is open for betting', player: 'Player identified', pregame: 'Game has not started (live scores arrive too late)', health: 'Not on the injury report', dress: 'Expected to dress', tested: 'Line tested in validation', fresh: 'Price read in the last minute',
  size: 'Enough contracts on offer', spread: 'Tight gap between Yes and No', range: 'Price between 5¢ and 95¢', plausible: 'Disagreement is believable', value: 'Pays at the low end of the model range',
};

/** Quote state from how the price was read, how old the read is, and the market's own status. */
export function quoteState(quote, now, { live = false, final = false } = {}) {
  if (final) return 'SETTLED';
  if (!quote) return 'UNAVAILABLE';
  if (quote.status === 'suspended') return 'SUSPENDED';
  if (!(quote.ask > 0 && quote.ask < 1)) return 'UNAVAILABLE';
  const age = now - quote.readAt;
  if (!Number.isFinite(age) || age < -5000) return 'UNVERIFIED';
  if (age > 180000) return 'STALE';
  if (age > RULE.maxAge) return 'DELAYED';
  if (!quote.confirmed) return 'UNVERIFIED';
  return live ? 'LIVE' : 'FRESH';
}

/** Price one side. `forecast` is { p, low, high } for that side; `other` is the opposite side's ask. */
export function assess({ forecast, quote, other, contracts, state, facts }) {
  const out = { p: forecast.p, low: forecast.low, high: forecast.high, state, checks: {}, status: 'unpriced' };
  const rate = quote?.rate ?? 0.11;
  out.target = breakEvenPrice(forecast.low, contracts, rate);
  const c = out.checks;
  c.game = facts.open; c.pregame = !facts.live; c.player = true; c.health = facts.healthy; c.dress = facts.dress >= RULE.minDress; c.tested = facts.tested;
  if (!quote || !(quote.ask > 0 && quote.ask < 1)) return out;
  out.ask = quote.ask;
  out.cost = costOf(quote.ask, contracts, rate);
  out.fair = noVig(quote.ask, other);
  out.edge = forecast.p - out.cost;
  out.ev = expectedValue(forecast.p, out.cost);
  out.lowEv = expectedValue(forecast.low, out.cost);
  const step = Math.max(0.01, (forecast.high - forecast.low) / 2);
  c.fresh = state === 'FRESH' || state === 'LIVE';
  c.size = quote.size >= RULE.minSize;
  c.spread = Number.isFinite(other) && quote.ask + other - 1 <= RULE.maxSpread + 1e-9;
  c.range = quote.ask >= RULE.lowPrice && quote.ask <= RULE.highPrice;
  c.plausible = out.fair !== null && Math.abs(forecast.p - out.fair) <= RULE.disagreement * step;
  c.value = out.lowEv > 0;
  out.failed = Object.keys(CHECKS).filter((name) => !c[name]);
  out.status = !out.failed.length ? 'clears' : c.value && !c.plausible ? 'suspect' : c.value ? 'blocked' : 'priced';
  return out;
}

export const opposite = (f) => ({ p: 1 - f.p, low: 1 - f.high, high: 1 - f.low, settled: f.settled });
