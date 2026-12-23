import { h } from '../ui/dom.js';
import { age, count, crest, empty, gameLine, link, note, odds, pct, plural, table } from '../ui/parts.js';
import { flow } from '../ui/charts.js';
import { findPlayer, injuryOf, loadSummary, outlook, rows, slate, view } from '../board.js';
import { probability } from '../engine/model.js';
import { state } from '../store.js';
import { gameRow, heading, picker, slateNote } from './overview.js';
import { board, filtered, filters } from './props.js';

const TABS = [['forecast', 'Forecast'], ['prices', 'Prices'], ['flow', 'Game flow'], ['box', 'Box score']];
const started = (g) => g.state === 'live' || g.state === 'final';

function squad(game, club) {
  if (!state.model) return null;
  const list = state.model.players.filter((p) => p.team === club.code).map((p) => ({ p, look: outlook(p, game), hurt: injuryOf(p) })).filter((x) => x.look.dress >= 0.5);
  const chance = (x, stat, need) => { if (game.state === 'live' && !x.look.live) return null; return probability(state.model, x.p, x.look.mean, stat, need, x.look.live ? { left: x.look.live.left, had: x.look.live[stat] } : null); };
  const data = list.map((x) => ({ ...x, one: chance(x, 'points', 1), cells: [['points', 1], ['goals', 1], ['assists', 1], ['points', 2]].map(([s, n]) => chance(x, s, n)) })).sort((a, b) => (b.one?.p ?? -1) - (a.one?.p ?? -1) || b.look.mean.g - a.look.mean.g);
  const known = data.length > 0 && data.every((x) => x.look.confirmed);
  const show = (f) => (!f ? h('span', { class: 'sub' }, 'Clock unknown') : f.settled ? h('b', { class: 'good' }, 'Done') : h('span', { class: 'duo' }, h('b', { class: 'model' }, pct(f.p)), h('span', { class: 'sub' }, odds(f.p))));
  return h('section', { class: 'sheet', 'aria-label': `${club.name} forecast` }, h('h2', {}, crest(club), ` ${club.short}`), known ? h('p', { class: 'sub' }, 'Lineup confirmed.') : null, data.length ? table({ caption: `${club.name} player forecasts`, cls: 'squad', key: (i) => String(data[i].p.id), head: [{ text: 'Player', cls: '' }, { text: 'Minutes' }, { text: '1+ points' }, { text: '1+ goals' }, { text: '1+ assists' }, { text: '2+ points' }, ...(known ? [] : [{ text: 'Dresses' }])],
    rows: data.map((x) => [link(`#/players/${x.p.id}?game=${game.id}`, x.p.name, { class: 'name' }), x.look.mean.ice.toFixed(1), ...x.cells.map(show), ...(known ? [] : [pct(x.look.dress, 0)])]) }) : h('p', {}, 'No forecast is available for this club.'));
}
function outs(game) {
  const list = (state.model?.players || []).filter((p) => [game.away.code, game.home.code].includes(p.team) && injuryOf(p)).map((p) => ({ p, i: injuryOf(p) }));
  return h('section', { class: 'sheet' }, h('h2', {}, 'Injury report'), state.injuries.error && !state.injuries.readAt ? note('The injury report is unavailable. Lineup chances use recent games only.', 'warn') : list.length ? h('ul', { class: 'plainlist' }, list.map(({ p, i }) => h('li', { key: String(p.id) }, h('b', {}, p.name), ` ${p.team}, ${i.label.toLowerCase()}`))) : h('p', {}, 'No skaters listed for these clubs.'), state.injuries.readAt ? h('p', { class: 'sub' }, 'Read ', age(state.injuries.readAt)) : null);
}
function box(game, s) {
  if (!s.people?.length) return empty(game.state === 'pre' ? 'The box score opens at puck drop.' : 'No box score has been published yet.');
  const side = (club) => {
    const skaters = s.people.filter((p) => p.team === club.code && !p.goalie && p.dressed), goalies = s.people.filter((p) => p.team === club.code && p.goalie && p.dressed), dash = (v) => (v === null || v === '' ? 'n/a' : String(v));
    return h('section', { class: 'sheet' }, h('h2', {}, crest(club), ` ${club.short}`), table({ caption: `${club.name} skaters`, head: [{ text: 'Player', cls: '' }, { text: 'Goals' }, { text: 'Assists' }, { text: 'Points' }, { text: 'Shots' }, { text: 'Ice time' }], rows: skaters.sort((a, b) => (b.points ?? -1) - (a.points ?? -1) || (b.shots ?? -1) - (a.shots ?? -1)).map((p) => { const id = findPlayer(p.name, p.team, p.pos).player?.id; return [id ? link(`#/players/${id}?game=${game.id}`, p.name, { class: 'name' }) : p.name, dash(p.goals), dash(p.assists), dash(p.points), dash(p.shots), dash(p.ice)]; }) }),
      goalies.length ? table({ caption: `${club.name} goalies`, head: [{ text: 'Goalie', cls: '' }, { text: 'Saves' }, { text: 'Shots faced' }, { text: 'Ice time' }], rows: goalies.map((p) => [p.name, dash(p.saves), dash(p.faced), dash(p.ice)]) }) : null);
  };
  return h('div', { class: 'two even' }, side(game.away), side(game.home));
}
const STATS = [['shotsTotal', 'Shots'], ['powerPlayGoals', 'Power-play goals'], ['powerPlayOpportunities', 'Power plays'], ['faceoffPercent', 'Faceoffs won %'], ['hits', 'Hits'], ['blockedShots', 'Blocked shots'], ['penaltyMinutes', 'Penalty minutes'], ['giveaways', 'Giveaways'], ['takeaways', 'Takeaways']];
function flowPanel(game, s) {
  if (!s.events?.length) return empty(game.state === 'pre' ? 'Game flow starts at puck drop.' : 'No play-by-play has been published yet.');
  const a = s.totals[game.away.code] || {}, b = s.totals[game.home.code] || {}, stats = STATS.filter(([k]) => a[k] !== undefined && b[k] !== undefined);
  return h('div', { class: 'two' }, h('section', { class: 'sheet' }, flow(s.events, game.away.code, game.home.code, s.elapsed), stats.length ? table({ caption: 'Team statistics', head: [{ text: 'Team total', cls: '' }, { text: game.away.code }, { text: game.home.code }], rows: stats.map(([k, name]) => [name, a[k], b[k]]) }) : null),
    h('section', { class: 'sheet' }, h('h2', {}, 'Goals'), s.scoring.length ? h('ol', { class: 'scoring' }, [...s.scoring].reverse().map((g) => h('li', { key: `${g.time}${g.score}` }, h('b', {}, `${game[g.team].code} ${g.score}`), h('span', { class: 'sub' }, `${g.period > 3 ? 'Overtime' : `Period ${g.period}`}, ${g.clock}`), h('span', {}, g.text)))) : h('p', {}, 'No goals yet.')));
}
export default {
  title: (p) => { const g = state.games.get(p.id); return g ? `${g.away.short} at ${g.home.short}` : 'Games'; }, prices: true,
  enter(p) { view.game = p.id || null; if (p.id && !state.summaries.get(p.id)?.readAt) loadSummary(p.id); },
  draw(params) {
    if (!params.id) { const s = slate(), text = slateNote(s); return [h('header', { class: 'top' }, h('div', {}, h('h1', { tabindex: '-1' }, 'Games'), h('p', { class: 'lead' }, [heading(s), text].filter(Boolean).join('. '))), picker(view.when)), s.games.length ? h('section', { class: 'sheet' }, h('ul', { class: 'games wide' }, s.games.map(gameRow))) : empty('Nothing to show.', text)]; }
    const game = state.games.get(params.id), s = state.summaries.get(params.id) || { people: [], events: [], scoring: [], totals: {} };
    if (!game) return s.error ? empty('This game could not be loaded.', 'The address may be out of date, or the score service may be down.', link('#/games', 'See all games')) : empty('Loading the game.');
    const tab = TABS.some(([id]) => id === params.tab) ? params.tab : game.state === 'final' ? 'box' : 'forecast', scored = started(game);
    const club = (c) => h('div', { class: 'side' }, crest(c, 56), h('div', {}, h('p', { class: 'strong' }, c.name), h('p', { class: 'sub' }, c.record)), scored ? h('p', { class: 'score' }, String(c.score ?? '')) : null);
    let body;
    if (tab === 'forecast') body = game.state === 'final' ? empty('This game is over.', 'Settled outcomes are not shown as forecasts.', link(`#/games/${game.id}?tab=box`, 'See the box score')) : game.state === 'halted' ? empty('This game is not being played as scheduled.', 'Forecasts return when a new date is set.') : [game.state === 'live' ? note('Chances cover the whole game: what has happened plus what is left on the clock. Goals were tested live. Live assists and points use the same clock curve and are untested.') : null, h('div', { class: 'two even' }, squad(game, game.away), squad(game, game.home)), outs(game)];
    else if (tab === 'prices') { const { rows: all, coverage } = rows([game]), list = filtered(all.filter((r) => r.offer), params), listing = state.listings.get(game.id);
      body = [filters(params, [game], { pickGame: false }), list.length ? h('section', { class: 'sheet flush' }, board(list, params, state.settings.columns)) : empty(coverage?.posted ? 'No prices match these filters.' : scored && game.state === 'final' ? 'Player prices have closed.' : listing?.error ? 'Polymarket US could not be reached.' : 'No player prices are posted for this game.', listing?.readAt ? `Checked ${new Date(listing.readAt).toLocaleTimeString('en-US')}. ${listing.total ? `${plural(listing.total, 'team market')} listed.` : ''}` : '')]; }
    else if (tab === 'flow') body = flowPanel(game, s); else body = box(game, s);
    return [h('header', { class: `match ${game.state}` }, h('h1', { tabindex: '-1', class: 'sr' }, `${game.away.name} at ${game.home.name}`), club(game.away), h('div', { class: 'middle' }, h('p', { class: `strong ${game.state === 'live' ? 'good' : ''}` }, gameLine(game)), h('p', { class: 'sub' }, game.venue), s.readAt && game.state === 'live' ? h('p', { class: 'sub' }, 'Read ', age(s.readAt)) : null), club(game.home)),
      h('nav', { class: 'tabs', 'aria-label': 'Game sections' }, TABS.map(([id, text]) => h('a', { href: `#/games/${game.id}?tab=${id}`, 'aria-current': tab === id ? 'page' : null }, text))), s.error ? note(`The live score service did not reply. ${s.readAt ? 'Showing the last reading.' : 'Forecasts below use pregame information.'}`, 'warn') : null, body];
  },
};
export { count };
