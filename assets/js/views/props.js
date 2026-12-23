import { h } from '../ui/dom.js';
import { age, button, checks, count, empty, legend, link, odds, pct, playerLink, plural, signed, strip, tag, VERDICTS, watchButton } from '../ui/parts.js';
import { matchup, propName, rows, slate, view } from '../board.js';
import { state } from '../store.js';
import { heading, picker, slateNote } from './overview.js';

const PAGE = 40;
export const COLUMNS = {
  model: ['Model', (r) => r.verdict.p], fair: ['Fair odds', (r) => r.verdict.p], strip: ['Range against price', null], cost: ['Price', (r) => r.verdict.ask], implied: ['Price as chance', (r) => r.verdict.ask], novig: ['Without margin', (r) => r.verdict.fair], edge: ['Edge after fee', (r) => r.verdict.edge],
  ev: ['Expected return', (r) => r.verdict.ev], low: ['Return at low end', (r) => r.verdict.lowEv], target: ['Pay up to', (r) => r.verdict.target], dress: ['Chance to dress', (r) => r.look.dress], original: ['Original model', (r) => r.original], state: ['Status', (r) => ({ clears: 4, blocked: 3, suspect: 2, priced: 1, unpriced: 0 })[r.verdict.status]],
};
const cell = {
  model: (r) => h('b', { class: 'model' }, pct(r.verdict.p)), fair: (r) => odds(r.verdict.p), strip: (r) => strip(r.verdict), cost: (r) => (r.verdict.ask ? h('b', { class: 'market' }, odds(r.verdict.ask)) : h('span', { class: 'sub' }, 'None')),
  implied: (r) => pct(r.verdict.ask, 1), novig: (r) => pct(r.verdict.fair, 1), edge: (r) => signed(100 * r.verdict.edge, 1, ' pts'), ev: (r) => signed(100 * r.verdict.ev, 1, '%'), low: (r) => signed(100 * r.verdict.lowEv, 1, '%'), target: (r) => odds(r.verdict.target), dress: (r) => pct(r.look.dress, 0), original: (r) => (r.original === null ? h('span', { class: 'sub' }, 'Under 15 games') : pct(r.original, 0)),
  state: (r) => h('span', { class: 'state' }, r.quote ? [tag(r.verdict.state), age(r.quote.readAt)] : tag('UNAVAILABLE')),
};
const FILTERS = {
  stat: (r, v) => r.stat === v, line: (r, v) => r.need === Number(v), side: (r, v) => r.side === v, game: (r, v) => r.game.id === v, team: (r, v) => r.player.team === v, pos: (r, v) => (v === 'D') === (r.player.pos === 'D'),
  status: (r, v) => (v === 'priced' ? Boolean(r.verdict.ask) : r.verdict.status === v), min: (r, v) => r.verdict.p >= Number(v) / 100, saved: (r) => state.watch.has(r.id), q: (r, v) => r.player.name.toLowerCase().includes(v.toLowerCase()),
};
let held = { key: '', ids: [], stale: false }, touching = false;
export const hold = (on) => { touching = on; };

/** Unpriced props show one side only, since the other side is the same forecast turned around. */
export function filtered(all, params) { return all.filter((r) => (r.side === 'Yes' || r.offer || params.side) && Object.entries(FILTERS).every(([k, test]) => !params[k] || test(r, params[k]))); }
export function ordered(list, sort, dir) {
  const value = sort === 'name' ? (r) => r.player.name : COLUMNS[sort]?.[1] || COLUMNS.ev[1], sign = dir === 'asc' ? 1 : -1;
  return [...list].sort((a, b) => {
    const x = value(a), y = value(b), blankX = x === null || x === undefined || Number.isNaN(x), blankY = y === null || y === undefined || Number.isNaN(y);
    if (blankX !== blankY) return blankX ? 1 : -1;                          // unpriced rows always go last
    if (!blankX && x !== y) return (typeof x === 'string' ? x.localeCompare(y) : x - y) * sign;
    return b.verdict.p - a.verdict.p || a.player.name.localeCompare(b.player.name) || a.id.localeCompare(b.id);
  });
}
/** Keep rows where they are while someone is pointing at or tabbing through the table. */
function steady(list, key) {
  const ids = list.map((r) => r.id);
  if (held.key === key && touching) {
    const now = new Map(list.map((r) => [r.id, r])), kept = held.ids.filter((id) => now.has(id)), seen = new Set(kept);
    const next = [...kept, ...ids.filter((id) => !seen.has(id))];
    held = { key, ids: next, stale: next.some((id, i) => id !== ids[i]) };
    return next.map((id) => now.get(id));
  }
  held = { key, ids, stale: false };
  return list;
}
const open = new Set();
export const toggleRow = (id) => { if (!open.delete(id)) open.add(id); };

function detail(r) {
  const v = r.verdict, facts = [['Model chance', pct(v.p, 1)], ['90% range', `${pct(v.low, 1)} to ${pct(v.high, 1)}`], ['Fair odds', odds(v.p)], ['Offered', v.ask ? odds(v.ask) : 'No price'], ['Price as chance', pct(v.ask, 1)], ['Without margin', v.fair ? pct(v.fair, 1) : ''], ['Cost with fee', v.cost ? `${(100 * v.cost).toFixed(1)}¢` : ''],
    ['Edge after fee', signed(100 * v.edge, 1, ' points')], ['Expected return', signed(100 * v.ev, 1, '%')], ['Return at low end', signed(100 * v.lowEv, 1, '%')], ['Pay up to', v.target ? odds(v.target) : 'Any price is too high'], ['On offer', r.quote?.confirmed ? `${count(Math.floor(r.quote.size))} contracts` : r.quote ? 'Not read yet' : ''],
    ['Book last changed', r.quote?.changedAt ? age(r.quote.changedAt) : ''], ['Source', r.quote ? 'Polymarket US' : ''], ['Chance to dress', r.look.confirmed ? (r.look.dress ? 'Confirmed in lineup' : 'Not in lineup') : pct(r.look.dress, 0)]];
  return h('div', { class: 'detail' }, h('div', {}, h('p', { class: 'strong' }, VERDICTS[v.status]), v.status === 'suspect' ? h('p', {}, 'The market is far from the model. That usually means news the model has not seen, such as a lineup change.') : null, checks(v)), h('dl', { class: 'facts' }, facts.filter(([, x]) => x).map(([k, x]) => h('div', {}, h('dt', {}, k), h('dd', {}, x)))));
}
export function board(list, params, columns) {
  const sort = params.sort || (list.some((r) => r.verdict.ask) ? 'low' : 'model'), dir = params.dir || (sort === 'name' ? 'asc' : 'desc'), limit = Number(params.n) || PAGE;
  const order = steady(ordered(list, sort, dir), JSON.stringify([params, columns])), shown = order.slice(0, limit);
  view.wanted = new Set(shown.filter((r) => r.offer).map((r) => r.offer.slug));
  const mark = (id) => (sort === id ? (dir === 'asc' ? 'ascending' : 'descending') : null), head = (id, text, cls = 'num') => h('th', { scope: 'col', role: 'columnheader', class: `${cls} c-${id}`, 'aria-sort': mark(id) }, id !== 'name' && !COLUMNS[id][1] ? text : button('sort', text, { arg: id, class: 'sort' }));
  const width = columns.length + 3;
  return [h('div', { class: 'tools' }, h('p', {}, h('span', { role: 'status' }, `${count(list.length)} ${list.length === 1 ? 'prop' : 'props'}`), h('span', { class: 'sub' }, ` sorted by ${(sort === 'name' ? 'player' : COLUMNS[sort]?.[0] || COLUMNS.ev[0]).toLowerCase()}`)), legend(), h('span', { class: 'held', hidden: !held.stale }, 'Order has changed. ', button('resort', 'Sort again'))),
    h('div', { class: 'scroll' }, h('table', { class: 'board', role: 'table' }, h('caption', { class: 'sr' }, 'Player props with model chance and current price'), h('thead', { role: 'rowgroup' }, h('tr', { role: 'row' }, head('name', 'Player and prop', ''), head('model', 'Model'), columns.map((c) => head(c, COLUMNS[c][0], c === 'strip' ? 'mid' : 'num')), h('th', { scope: 'col', role: 'columnheader' }, h('span', { class: 'sr' }, 'Save')))),
      h('tbody', { role: 'rowgroup' }, shown.flatMap((r) => [h('tr', { key: r.id, role: 'row', class: `v-${r.verdict.status}` }, h('th', { scope: 'row', role: 'rowheader' }, h('span', { class: 'who' }, playerLink(r), h('button', { type: 'button', class: 'prop', data: { act: 'open', arg: r.id }, 'aria-expanded': String(open.has(r.id)) }, propName(r), h('span', { class: 'sr' }, `, details for ${r.player.name}`)), h('span', { class: 'sub' }, `${r.player.team} ${r.look.home ? 'v' : 'at'} ${r.look.rival}`))),
        h('td', { class: 'num c-model', role: 'cell', data: { label: 'Model' } }, cell.model(r)), columns.map((c) => h('td', { class: `${c === 'strip' ? 'mid' : 'num'} c-${c}`, role: 'cell', data: { label: COLUMNS[c][0] } }, cell[c](r))), h('td', { class: 'c-save', role: 'cell' }, watchButton(r))),
      open.has(r.id) ? h('tr', { key: `${r.id}/open`, class: 'more', role: 'row' }, h('td', { colspan: width, role: 'cell' }, detail(r))) : null].filter(Boolean))))), order.length > limit ? h('p', { class: 'center' }, button('more', `Show ${Math.min(PAGE, order.length - limit)} more`, { arg: limit + PAGE })) : null];
}
const select = (name, label, options, value) => h('label', { class: 'field' }, h('span', {}, label), h('select', { data: { set: name } }, options.map(([v, text]) => h('option', { value: v, selected: v === (value || '') }, text))));
let extra = false;
export const toggleFilters = () => { extra = !extra; };
export function filters(params, games, { pickGame = true } = {}) {
  const teams = [...new Set(games.flatMap((g) => [g.away.code, g.home.code]))].sort(), used = ['line', 'side', 'game', 'team', 'pos', 'status', 'min', 'saved'].filter((k) => params[k]).length;
  return h('form', { class: 'filters', 'aria-label': 'Filter props' }, h('label', { class: 'field' }, h('span', {}, 'Player'), h('input', { type: 'search', data: { set: 'q' }, value: params.q || '', placeholder: 'Name', autocomplete: 'off' })),
    select('stat', 'Stat', [['', 'All'], ['points', 'Points'], ['goals', 'Goals'], ['assists', 'Assists']], params.stat), h('button', { type: 'button', class: 'moreFilters', data: { act: 'filters' }, 'aria-expanded': String(extra), 'aria-controls': 'extra' }, used ? `More filters (${used})` : 'More filters'),
    h('div', { class: 'extra', id: 'extra', data: { open: String(extra) } }, select('line', 'Line', [['', 'All'], ['1', '1+'], ['2', '2+'], ['3', '3+']], params.line), select('side', 'Side', [['', 'Both'], ['Yes', 'Reaches it'], ['No', 'Falls short']], params.side),
      pickGame ? select('game', 'Game', [['', 'All'], ...games.map((g) => [g.id, matchup(g)])], params.game) : null, select('team', 'Team', [['', 'All'], ...teams.map((t) => [t, t])], params.team), select('pos', 'Position', [['', 'All'], ['F', 'Forwards'], ['D', 'Defence']], params.pos),
      select('status', 'Price', [['', 'All'], ['priced', 'Has a price'], ['clears', 'Clears every check'], ['blocked', 'Value, but blocked'], ['suspect', 'Check the news']], params.status), select('min', 'Model at least', [['', 'Any'], ...[10, 25, 40, 50, 60, 75].map((v) => [String(v), `${v}%`])], params.min),
      h('label', { class: 'tick' }, h('input', { type: 'checkbox', data: { set: 'saved' }, checked: Boolean(params.saved) }), 'Saved only'), button('clear', 'Clear filters', { class: 'plain' })));
}
export default {
  title: () => 'Props', prices: true,
  draw(params) {
    const s = slate(), { rows: all } = rows(s.games), list = filtered(all, params), columns = state.settings.columns.filter((c) => COLUMNS[c]);
    return [h('header', { class: 'top' }, h('div', {}, h('h1', { tabindex: '-1' }, 'Props'), h('p', { class: 'lead' }, [heading(s), s.games.length ? plural(s.games.length, 'game') : '', slateNote(s)].filter(Boolean).join('. ').replace('..', '.'))), picker(view.when)), filters(params, s.games),
      h('details', { class: 'columns', key: 'columns' }, h('summary', {}, 'Columns'), h('div', { class: 'checksGroup' }, Object.entries(COLUMNS).filter(([k]) => k !== 'model').map(([k, [text]]) => h('label', { class: 'tick' }, h('input', { type: 'checkbox', data: { column: k }, checked: columns.includes(k) }), text)))),
      list.length ? h('section', { class: 'sheet flush', 'aria-label': 'Props' }, board(list, params, columns)) : empty(all.length ? 'No props match these filters.' : state.model ? 'No props to show.' : state.modelError ? 'Forecasts could not be loaded.' : 'Loading forecasts.', all.length ? 'Loosen a filter or clear them all.' : slateNote(s), all.length ? button('clear', 'Clear filters') : link('#/players', 'Browse players instead'))];
  },
};
