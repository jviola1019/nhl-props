// Forecasts from data/forecast/model.json. The arithmetic mirrors pipeline/icewire/publish.py and is parity tested.
import { daysBetween } from './time.js';

export const EVENTS = [
  { id: 'g1', stat: 'goals', need: 1 }, { id: 'g2', stat: 'goals', need: 2 }, { id: 'g3', stat: 'goals', need: 3 },
  { id: 'a1', stat: 'assists', need: 1 }, { id: 'a2', stat: 'assists', need: 2 }, { id: 'a3', stat: 'assists', need: 3 },
  { id: 'p1', stat: 'points', need: 1 }, { id: 'p2', stat: 'points', need: 2 }, { id: 'p3', stat: 'points', need: 3 },
];
export const TESTED = new Set(['g1', 'g2', 'a1', 'a2', 'p1', 'p2', 'p3']);
const KEY = { goals: 'g', assists: 'a', points: 'pts' };
const clamp = (v, low, high) => Math.min(high, Math.max(low, v));

/** P(count ≥ need) for a Poisson count. Needs of zero or less are certain. */
export function tail(mean, need) {
  if (need <= 0) return 1;
  if (!(mean > 0)) return 0;
  let term = Math.exp(-mean), below = term;
  for (let k = 1; k < need; k++) { term *= mean / k; below += term; }
  return clamp(1 - below, 0, 1);
}

/** Expected ice time, goals and assists for one player against one opponent, given that the player dresses. */
export function forecast(model, player, { opponent, home, day, tired = false, opponentTired = false }) {
  const { coef, clubs } = model, rival = clubs[opponent];
  if (!rival || !player) return null;
  const idle = daysBetween(player.last, day) > 9, m = coef.minutes;
  const ice = clamp(player.ice + m.home * home + m.own_b2b * tired + m.opp_b2b * opponentTired + m.idle * idle, 4, 30);
  const z = clamp((Math.log(ice) - coef.ice.centre) / coef.ice.scale, -6, 6);
  const out = { ice, parts: {} };
  ['g', 'a'].forEach((t, i) => {
    const flags = [['home', home], ['own_b2b', tired], ['opp_b2b', opponentTired]];
    const schedule = flags.reduce((sum, [name, on]) => sum + coef.switch[name][on ? 'on' : 'off'][i], 0);
    const own = player[t].reduce((a, b) => a + b, 0), minutes = coef.ice.beta[i] * z;
    out[t] = Math.exp(clamp(coef.base[i] + minutes + own + rival[t] + schedule, -12, 4)) * coef.level[i];
    out.parts[t] = { base: Math.exp(coef.base[i]) * coef.level[i], ice: minutes, ...Object.fromEntries(model.groups.map((name, k) => [name, player[t][k]])), opponent: rival[t], schedule };
  });
  return out;
}

/** Share of a pregame expectation still to come, by game clock and score margin. */
export function shareLeft(live, elapsed, lead, overtime = null) {
  const column = clamp(Math.round(lead), -2, 2) + 2, clock = live.clock;
  if (overtime !== null) return live.share[clock.length - 1][2] * clamp(overtime / 300, 0, 1);
  const t = clamp(elapsed, 0, 3600);
  let i = 1;
  while (i < clock.length - 1 && clock[i] < t) i++;
  const f = (t - clock[i - 1]) / (clock[i] - clock[i - 1]);
  return live.share[i - 1][column] * (1 - f) + live.share[i][column] * f;
}

const Z = 1.645;      // 90% range
/** Probability and 90% range that a player finishes with at least `need`. `progress` conditions on a game under way. */
export function probability(model, player, mean, stat, need, progress = null) {
  const key = KEY[stat], left = progress ? progress.left : 1, had = progress ? progress.had : 0;
  const base = (stat === 'points' ? mean.g + mean.a : mean[key]) * left, error = model.error[key][player.band];
  const p = tail(base, need - had);
  return { p, low: tail(base * Math.exp(-Z * error), need - had), high: tail(base * Math.exp(Z * error), need - had), mean: base + had, settled: had >= need };
}
