import { h } from '../ui/dom.js';
import { button, count, empty, longDay, note, odds, pct, plural, strip, table } from '../ui/parts.js';
import { form } from '../ui/charts.js';
import { CLUBS, injuryOf, nextGame, playerById } from '../board.js';
import { addDays, dayKey } from '../engine/time.js';
import { forecast, probability, EVENTS, TESTED } from '../engine/model.js';
import { fromPlayer } from '../engine/original.js';
import { plain } from '../engine/names.js';
import { logs } from '../data/forecasts.js';
import { changed, state } from '../store.js';

const POSITION = { C: 'Centre', L: 'Left wing', R: 'Right wing', D: 'Defence' }, PART = { ice: 'Ice time', finishing: 'Goals and chance quality', shooting: 'Shot volume', playmaking: 'Assist record', line: 'Linemates on the ice', status: 'Position and experience', opponent: 'Opponent defence', schedule: 'Home ice and rest' };
async function loadLogs(team) {
  if (state.logs.has(team)) return;
  state.logs.set(team, { loading: true });
  try { state.logs.set(team, { data: await logs(team) }); } catch (error) { state.logs.set(team, { error: error.message }); }
  changed('logs');
}
const setup = (player, p) => {
  const next = p.opp ? null : nextGame(player.team), chosen = state.games.get(p.game), game = !p.opp && chosen && [chosen.home.code, chosen.away.code].includes(player.team) ? chosen : p.opp ? null : next;
  if (game) { const home = game.home.code === player.team; return { opponent: home ? game.away.code : game.home.code, home, day: game.day, game, tired: state.model.clubs[player.team].last === addDays(game.day, -1), opponentTired: false }; }
  return { opponent: state.model.clubs[p.opp] && p.opp !== player.team ? p.opp : Object.keys(state.model.clubs).find((c) => c !== player.team), home: p.at !== 'away', day: dayKey(Date.now()), tired: p.rest === 'tired', opponentTired: false, game: null };
};
function list(params) {
  const q = plain(params.q || ''), found = state.model.players.filter((p) => (!q || plain(p.name).includes(q)) && (!params.team || p.team === params.team) && (!params.pos || (params.pos === 'D') === (p.pos === 'D'))), limit = Number(params.n) || 50;
  const sort = params.sort || 'points', value = { points: (p) => (p.season[1] + p.season[2]) / p.season[0], goals: (p) => p.season[1], assists: (p) => p.season[2], shots: (p) => p.season[3], ice: (p) => p.season[4], games: (p) => p.season[0], name: (p) => p.name }[sort] || ((p) => p.season[0]);
  const sorted = [...found].sort((a, b) => (sort === 'name' ? a.name.localeCompare(b.name) : value(b) - value(a)) || a.name.localeCompare(b.name) || a.id - b.id), mark = (id) => (sort === id ? (id === 'name' ? 'ascending' : 'descending') : null), col = (id, text, cls) => ({ text, act: id, sort: mark(id), ...(cls === undefined ? {} : { cls }) });
  return [h('header', { class: 'top' }, h('div', {}, h('h1', { tabindex: '-1' }, 'Players'), h('p', { class: 'lead' }, `${count(state.model.players.length)} skaters who have played this season, through ${longDay(state.model.through)}.`))),
    h('form', { class: 'filters', 'aria-label': 'Find a player' }, h('label', { class: 'field grow' }, h('span', {}, 'Name'), h('input', { type: 'search', data: { set: 'q' }, value: params.q || '', autocomplete: 'off' })), h('label', { class: 'field' }, h('span', {}, 'Team'), h('select', { data: { set: 'team' } }, h('option', { value: '' }, 'All'), Object.entries(CLUBS).map(([c, n]) => h('option', { value: c, selected: params.team === c }, n)))), h('label', { class: 'field' }, h('span', {}, 'Position'), h('select', { data: { set: 'pos' } }, [['', 'All'], ['F', 'Forwards'], ['D', 'Defence']].map(([v, t]) => h('option', { value: v, selected: (params.pos || '') === v }, t))))),
    found.length ? h('section', { class: 'sheet flush' }, table({ caption: 'Players', key: (i) => String(sorted[i].id), head: [col('name', 'Player', ''), { text: 'Team' }, col('games', 'Games'), col('goals', 'Goals'), col('assists', 'Assists'), col('points', 'Points a game'), col('shots', 'Shots'), col('ice', 'Ice time')], rows: sorted.slice(0, limit).map((p) => [h('a', { href: `#/players/${p.id}`, class: 'name' }, p.name), `${p.team} ${p.pos}`, String(p.season[0]), String(p.season[1]), String(p.season[2]), ((p.season[1] + p.season[2]) / p.season[0]).toFixed(2), String(p.season[3]), `${p.season[4].toFixed(1)} min`]) }), sorted.length > limit ? h('p', { class: 'center' }, button('more', 'Show 50 more', { arg: limit + 50 })) : null) : empty('No player matches.', 'Check the spelling, or search by last name only.')];
}
function why(f) {
  const rows = (t) => Object.entries(f.parts[t]).filter(([k]) => k !== 'base').map(([k, v]) => ({ k, m: Math.exp(v) })), a = rows('g'), b = rows('a');
  const cell = (m) => h('span', { class: 'times', vars: { w: `${Math.min(50, Math.abs(Math.log2(m)) * 40).toFixed(1)}%` }, data: { way: m >= 1 ? 'up' : 'down' } }, `×${m.toFixed(2)}`);
  return h('section', { class: 'sheet' }, h('h2', {}, 'Why this number'), note(`Start from a league average skater (${f.parts.g.base.toFixed(2)} goals, ${f.parts.a.base.toFixed(2)} assists a game). Each line multiplies that.`), table({ caption: 'Forecast factors', cls: 'why', head: [{ text: 'Factor', cls: '' }, { text: 'Goals' }, { text: 'Assists' }], rows: [...a.map((x, i) => [PART[x.k], cell(x.m), cell(b[i].m)]), [h('b', {}, 'Expected'), h('b', { class: 'model' }, f.g.toFixed(2)), h('b', { class: 'model' }, f.a.toFixed(2))]] }));
}
function history(player) {
  const file = state.logs.get(player.from || player.team), games = file?.data?.[player.id];
  if (!games) return h('section', { class: 'sheet' }, h('h2', {}, 'This season'), h('p', {}, file?.error ? 'The game log could not be loaded.' : 'Loading the game log.'));
  const short = (d) => longDay(d, false).replace(/^\w+, /, ''), actual = games.reduce((n, g) => n + g[4] + g[5], 0), expected = games.reduce((n, g) => n + g[7] + g[8], 0);
  return h('section', { class: 'sheet' }, h('h2', {}, 'This season'), h('p', {}, `${plural(actual, 'point')} against ${expected.toFixed(1)} forecast over ${plural(games.length, 'game')}.`), form(games.map(([d, opp, home, , g, a, , mg, ma]) => ({ label: short(d), tip: `${short(d)} ${home ? 'v' : 'at'} ${opp}`, actual: g + a, expected: mg + ma })), 'Points by game'),
    h('details', { key: 'log' }, h('summary', {}, 'Game by game'), table({ caption: `${player.name} game log`, head: [{ text: 'Game', cls: '' }, { text: 'Goals' }, { text: 'Assists' }, { text: 'Shots' }, { text: 'Ice time' }, { text: 'Forecast points' }], rows: [...games].reverse().map(([d, opp, home, ice, g, a, s, mg, ma]) => [`${short(d)} ${home ? 'v' : 'at'} ${opp}`, String(g), String(a), String(s), `${ice.toFixed(1)} min`, (mg + ma).toFixed(2)]) })));
}
export default {
  title: (p) => (state.model && playerById(p.id)?.name) || 'Players', prices: false,
  draw(params) {
    if (!state.model) return state.modelError ? empty('Forecasts could not be loaded.', 'Reload the page, or check Settings for the cause.') : empty('Loading players.');
    if (!params.id) return list(params);
    const player = playerById(params.id);
    if (!player) return empty('This player has not appeared this season.', 'Forecasts need at least one appearance.', h('a', { href: '#/players' }, 'See all players'));
    loadLogs(player.from || player.team);
    const s = setup(player, params), f = forecast(state.model, player, s), hurt = injuryOf(player), [gp, g, a, sog, ice] = player.season;
    const options = (list, value) => list.map(([v, t]) => h('option', { value: v, selected: v === value }, t));
    return [h('header', { class: 'top' }, h('div', {}, h('h1', { tabindex: '-1' }, player.name), h('p', { class: 'lead' }, `${CLUBS[player.team]}, ${(POSITION[player.pos] || 'Skater').toLowerCase()}. ${plural(g, 'goal')} and ${plural(a, 'assist')} in ${plural(gp, 'game')}, ${plural(sog, 'shot')}, ${ice.toFixed(1)} minutes a night.`), player.from ? note(`Now with ${CLUBS[player.team]}. The record below was built with ${CLUBS[player.from]}.`) : null, hurt ? note(`${hurt.label} on the injury report. The forecast below assumes ${player.name} plays.`, 'warn') : player.dress < 0.85 ? note(`Dressed for the next game about ${pct(player.dress, 0)} of the time with this recent record.`, 'warn') : null)),
      h('section', { class: 'sheet' }, h('h2', {}, `Against ${CLUBS[s.opponent]}`), h('form', { class: 'filters', 'aria-label': 'Change the matchup' }, h('label', { class: 'field' }, h('span', {}, 'Opponent'), h('select', { data: { set: 'opp' } }, options(Object.entries(CLUBS).filter(([c]) => c !== player.team), s.opponent))), h('label', { class: 'field' }, h('span', {}, 'Venue'), h('select', { data: { set: 'at' } }, options([['home', 'Home'], ['away', 'Away']], s.home ? 'home' : 'away'))), h('label', { class: 'field' }, h('span', {}, 'Rest'), h('select', { data: { set: 'rest' } }, options([['rested', 'Rested'], ['tired', 'Played last night']], s.tired ? 'tired' : 'rested')))),
        h('p', {}, `${s.game ? `${longDay(s.game.day)}. ` : params.opp ? 'Your own matchup. ' : 'No upcoming game found, so this is an example matchup. '}${f.ice.toFixed(1)} minutes expected.`), table({ caption: 'Chances for this matchup', cls: 'chances', head: [{ text: 'Outcome', cls: '' }, { text: 'Model' }, { text: 'Range', cls: 'mid' }, { text: 'Fair odds' }, { text: 'Original model' }], rows: EVENTS.filter((e) => TESTED.has(e.id)).map((e) => { const v = probability(state.model, player, f, e.stat, e.need), o = fromPlayer(player, e.id); return [`${e.need}+ ${e.stat}`, h('b', { class: 'model' }, pct(v.p)), strip(v), odds(v.p), o === null ? 'Under 15 games' : pct(o, 0)]; }) })),
      h('div', { class: 'two' }, history(player), why(f))];
  },
};
