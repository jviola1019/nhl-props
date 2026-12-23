import { h } from '../ui/dom.js';
import { count, empty, longDay, note, pct, plural, signed, table } from '../ui/parts.js';
import { intervals, reliability } from '../ui/charts.js';
import { ledger, validation } from '../data/forecasts.js';
import { changed, state } from '../store.js';

const NAMES = { icewire_v1: 'Original Icewire', league: 'League average', season: 'Season rate', beta_binomial: 'Season rate, shrunk', ewma10: 'Last 10 games, weighted', ewma60: 'Last 60 games, weighted', logistic: 'Logistic regression', hier: 'Player rates only', forest: 'Random forest', gbm: 'Boosted trees', glm: 'Poisson regression', stack: 'Weighted ensemble' };
const GROUP = { 'ice time': 'Ice time', playmaking: 'Assist record', opponent: 'Opponent defence', finishing: 'Goals and chances', schedule: 'Schedule and venue', 'line quality': 'Linemates', shooting: 'Shot volume', 'own team': 'Own team scoring', status: 'Position, experience', 'recent form': 'Last 10 games', 'power play': 'Power play', goaltending: 'Likely goalie', travel: 'Travel' };
let asked = false;
async function load() {
  if (asked) return; asked = true;
  await Promise.all([validation().then((v) => { state.validation = v; }, (e) => { state.validationError = e.message; asked = false; }), ledger().then((v) => { state.ledger = v; }, () => { state.ledger = { entries: [], failed: true }; })]);
  changed('validation');
}
const season = (y) => `${y}-${String(Number(y) + 1).slice(2)}`, ll = (v) => v.toFixed(4), p = (v) => (v < 0.001 ? 'under 0.001' : v.toFixed(3));
const section = (title, ...kids) => h('section', { class: 'sheet' }, h('h2', {}, title), ...kids);

function headline(v) {
  const e = v.holdout.eligible, events = Object.entries(e.events), wins = events.filter(([, x]) => x.rivals.icewire_v1.gap.high < 0).length;
  return section(`Better than the original on ${wins} of ${events.length} markets`, h('p', {}, `The test uses ${count(e.rows)} player games from ${season(v.holdout.season)}, played by ${count(e.players)} players over ${e.dates} nights. The model was fixed before this season was scored, and it was scored once. Only games where the original could make an estimate are compared.`),
    intervals(events.map(([k, x]) => ({ name: v.labels[k], value: 1000 * x.rivals.icewire_v1.gap.diff, low: 1000 * x.rivals.icewire_v1.gap.low, high: 1000 * x.rivals.icewire_v1.gap.high })), { title: 'Change in log loss against the original, thousandths, 95% intervals', left: 'New model better', right: 'Original better' }),
    table({ caption: 'Holdout results by market', head: [{ text: 'Market', cls: '' }, { text: 'Happened' }, { text: 'Log loss, new' }, { text: 'Original' }, { text: 'Season rate, shrunk' }, { text: 'Brier, new' }, { text: 'Original' }, { text: 'Average miss, new' }, { text: 'Original' }, { text: 'Slope' }, { text: 'Adjusted p' }],
      rows: events.map(([k, x]) => [v.labels[k], pct(x.champion.base, 1), h('b', {}, ll(x.champion.log_loss)), ll(x.rivals.icewire_v1.log_loss), ll(x.rivals.beta_binomial.log_loss), ll(x.champion.brier), ll(x.rivals.icewire_v1.brier), pct(x.champion.ece10, 1), pct(x.rivals.icewire_v1.ece10, 1), x.champion.cal_slope.toFixed(2), p(x.rivals.icewire_v1.gap.p_holm)]) }),
    note('Log loss and Brier score punish confident mistakes, so lower is better. Average miss is the gap between forecast and outcome across ten equal groups. A slope of 1 means the spread of forecasts is right. Intervals resample whole nights, and p values are adjusted for testing several markets.'));
}
function calibrationPart(v, params) {
  const k = v.labels[params.market] ? params.market : 'p1', x = v.holdout.eligible.events[k];
  return section('Do the percentages mean what they say?', h('form', { class: 'filters', 'aria-label': 'Choose a market' }, h('label', { class: 'field' }, h('span', {}, 'Market'), h('select', { data: { set: 'market' } }, Object.entries(v.labels).map(([id, t]) => h('option', { value: id, selected: id === k }, t))))),
    reliability(x.reliability, x.original_reliability, `Forecast against outcome, ${v.labels[k]}, ${season(v.holdout.season)}`), h('details', { key: 'rel' }, h('summary', {}, 'Numbers behind the chart'), table({ caption: 'Reliability', head: [{ text: 'Group', cls: '' }, { text: 'Player games' }, { text: 'New model said' }, { text: 'Happened' }, { text: 'Original said' }, { text: 'Happened' }], rows: x.reliability.map((r, i) => [String(i + 1), count(r.n), pct(r.predicted, 1), pct(r.observed, 1), pct(x.original_reliability[i].predicted, 1), pct(x.original_reliability[i].observed, 1)]) })));
}
function choice(v) {
  const models = Object.entries(v.registry.models).sort((a, b) => a[1].p1.log_loss - b[1].p1.log_loss), full = v.registry.gap_to_glm;
  return section('Twelve models tried, the simplest good one kept', h('p', {}, `Scored on ${count(v.registry.rows)} player games from three earlier seasons, each forecast by models trained only on seasons before it. The ensemble edged ahead by ${(1000 * full['p1|stack'].diff).toFixed(2)} thousandths on 1+ points, about ${Math.round(v.holdout.eligible.events.p1.rivals.icewire_v1.gap.diff / -full['p1|stack'].diff)} times smaller than the gain over the original. That did not justify a model nobody can inspect.`),
    table({ caption: 'Model comparison', head: [{ text: 'Model', cls: '' }, { text: '1+ goals' }, { text: '1+ assists' }, { text: '1+ points' }, { text: '2+ points' }, { text: 'Average miss, 1+ points' }], rows: models.map(([m, e]) => [m === 'glm' ? h('b', {}, `${NAMES[m]}, basis of the live model`) : NAMES[m], ll(e.g1.log_loss), ll(e.a1.log_loss), ll(e.p1.log_loss), ll(e.p2.log_loss), pct(e.p1.ece10, 1)]) }), note('Log loss, lower is better. The original cannot forecast players with under 15 games, so it appears only in the comparison above.'));
}
function inputs(v) {
  const rows = Object.entries(GROUP).map(([k, name]) => { const a = v.ablation[`${k}|a`], g = v.ablation[`${k}|g`]; return { name, value: 1e4 * (a.diff + g.diff), low: 1e4 * (a.low + g.low), high: 1e4 * (a.high + g.high), a, g }; }).sort((x, y) => y.value - x.value);
  return section('What the forecast needs', h('p', {}, 'Each group of inputs was removed in turn. Ice time matters most. Last-10 form, travel, power-play splits and the likely goalie added nothing measurable once the rest was known, so the live model leaves them out.'), intervals(rows, { title: 'Loss from removing each input, ten-thousandths, goals plus assists', left: 'No loss', right: 'Forecast gets worse', half: true }),
    h('details', { key: 'abl' }, h('summary', {}, 'Goals and assists separately'), table({ caption: 'Ablation', head: [{ text: 'Input removed', cls: '' }, { text: 'Goals' }, { text: 'Assists' }, { text: 'Adjusted p, goals' }, { text: 'Adjusted p, assists' }], rows: rows.map((r) => [r.name, signed(1e4 * r.g.diff, 1), signed(1e4 * r.a.diff, 1), p(r.g.p_holm), p(r.a.p_holm)]) })), note('The bar ends add the separate goal and assist intervals, which makes them wider than a joint interval would be.'));
}
function curse(v) {
  const s = v.selection;
  return section('Why picking the biggest gap loses', h('p', {}, `This is a simulation, not a record of real prices. The new model's fair odds stood in for the market, and the original rule picked whatever looked at least five points too cheap. It flagged ${count(s.flagged)} of ${count(s.contracts_checked)} contracts and claimed ${(100 * s.claimed_edge).toFixed(1)}¢ of edge on each. Results came in at ${signed(100 * s.realised_edge.diff, 1, '¢')} (95% interval ${signed(100 * s.realised_edge.low, 1, '¢')} to ${signed(100 * s.realised_edge.high, 1, '¢')}).`), h('p', {}, 'Prices picked because they look too cheap are partly picked for the mistakes of the model itself. That is why a price here must pay at the low end of the range, and why a huge gap is treated as missing news.'));
}
function live(v) {
  const part = v.live.holdout_2026;
  return section('Forecasts during games', h('p', {}, 'Live chances use the pregame forecast, the clock and the score. This table asks for at least one more goal from a player at four points in the game.'), table({ caption: 'Live forecast results', head: [{ text: 'After', cls: '' }, { text: 'Player games' }, { text: 'Happened' }, { text: 'New live model' }, { text: 'Clock only' }, { text: 'Original live rule' }], rows: Object.entries(part).map(([m, r]) => [`${m} minutes`, count(r.champion.n), pct(r.champion.base, 1), h('b', {}, ll(r.champion.log_loss)), ll(r.clock_only.log_loss), ll(r.icewire_v1.log_loss)]) }), note('Log loss, lower is better. Assists have no event times in the source, so live assist and point forecasts are untested and never qualify.'));
}
function forward() {
  const entries = state.ledger?.entries || [];
  const total = entries.reduce((n, e) => n + e.n, 0);
  return section('Forward test', h('p', {}, 'After each update, the forecasts that were already public are scored on games played since. Nothing is filled in afterwards.'), entries.length ? [h('p', { class: 'strong' }, `${plural(total, 'player game')} over ${plural(entries.length, 'night')}.`), table({ caption: 'Forward test by night', head: [{ text: 'Night', cls: '' }, { text: 'Players' }, { text: 'Goals, 1+ expected' }, { text: 'Happened' }, { text: 'Points, 1+ expected' }, { text: 'Happened' }, { text: 'Log loss, 1+ points' }], rows: [...entries].reverse().slice(0, 30).map((e) => [longDay(e.date, false), String(e.n), e.events.g1.expected.toFixed(1), String(e.events.g1.actual), e.events.p1.expected.toFixed(1), String(e.events.p1.actual), ll(e.events.p1.log_loss)]) })] : h('p', { class: 'strong' }, state.ledger?.failed ? 'The forward test file could not be loaded.' : 'No nights scored yet. The first appears after the next update that includes new games.'));
}
function limits(v) {
  const e = v.error.coverage.uncertainty_fitted_on_2023_2024_covering_2025, first = v.integrity[0], last = v.integrity[v.integrity.length - 1];
  return section('What is not known', h('ul', { class: 'bullets' }, h('li', {}, h('b', {}, 'Profit. '), 'No licensed history of player prices was available, so there is no evidence that any rule here makes money.'), h('li', {}, h('b', {}, 'Lineups and news. '), 'Forecasts assume a player dresses in the usual role. Promotions, minor injuries and goalie choices are not seen.'),
    h('li', {}, h('b', {}, 'The range. '), `It covers error in a player's rate, not luck in one game. For season totals, a nominal 80% range held ${pct(e.pts.covered, 0)} of the time.`), h('li', {}, h('b', {}, 'Teammates. '), `Teammates' points move together (correlation about ${v.shape.teammate_points_residual_correlation.toFixed(2)}), so several bets on one team are not independent.`),
    h('li', {}, h('b', {}, '3+ goals and 3+ assists. '), 'Shown when listed, but untested, so they never qualify.')), h('p', { class: 'sub' }, `Built on ${count(v.player_games)} player games from ${longDay(first.first)} ${first.first.slice(0, 4)} to ${longDay(last.last)} ${last.last.slice(0, 4)}. Data: MoneyPuck.com.`));
}
export default {
  title: () => 'Model lab', prices: false,
  draw(params) {
    load();
    const v = state.validation, top = h('header', { class: 'top' }, h('div', {}, h('h1', { tabindex: '-1' }, 'Model lab'), h('p', { class: 'lead' }, 'How the forecasts are made, how they were tested, and where they fall short.')));
    return v ? [top, headline(v), h('div', { class: 'two even' }, calibrationPart(v, params), inputs(v)), choice(v), h('div', { class: 'two even' }, live(v), h('div', { class: 'stack' }, forward(), curse(v))), limits(v)] : [top, state.validationError ? empty('The validation results could not be loaded.', 'Reload the page to try again.') : empty('Loading results.')];
  },
};
