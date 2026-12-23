import { h } from '../ui/dom.js';
import { button, count, empty, link, note, odds, pct, plural, signed, table } from '../ui/parts.js';
import { findPlayer, loadSummary, rows, slate, statWord } from '../board.js';
import { fullStamp } from '../engine/time.js';
import { settle, state, zone } from '../store.js';
import { board } from './props.js';

const name = (d) => (d.side === 'Yes' ? `${d.need}+ ${d.stat}` : d.need === 1 ? `0 ${d.stat}` : `Under ${d.need} ${d.stat}`);
/** Settle recorded prices from final box scores. A player who did not dress gets no result. */
export async function settleLog() {
  const open = state.log.filter((e) => e.result === null && Date.now() - e.start > 3 * 3600000 && Date.now() - e.start < 60 * 86400000), games = [...new Set(open.map((e) => e.game))].slice(0, 12);
  for (const id of games) if (state.summaries.get(id)?.game?.state !== 'final') await loadSummary(id);
  let moved = false;
  const next = state.log.map((e) => {
    const s = state.summaries.get(e.game);
    if (e.result !== null || s?.game?.state !== 'final' || !s.people.length) return e;
    const p = s.people.find((x) => !x.goalie && x.team === e.team && findPlayer(x.name, x.team, x.pos).player?.id === e.player);
    moved = true;
    if (!p?.dressed || p[e.stat] === null) return { ...e, result: 'none' };
    return { ...e, result: (p[e.stat] >= e.need) === (e.side === 'Yes') ? 'won' : 'lost' };
  });
  if (moved) settle(next);
}
export function summaryOf(log) {
  const first = [...new Map([...log].reverse().map((e) => [e.id, e])).values()].filter((e) => e.result === 'won' || e.result === 'lost'), n = first.length;      // earliest price per prop, so repeats do not count twice
  if (!n) return null;
  const mean = (f) => first.reduce((s, e) => s + f(e), 0) / n, hit = (e) => (e.result === 'won' ? 1 : 0);
  return { n, forecast: mean((e) => e.p), paid: mean((e) => e.cost), hit: mean(hit), profit: mean((e) => hit(e) - e.cost), brier: mean((e) => (e.p - hit(e)) ** 2), marketBrier: mean((e) => (e.cost - hit(e)) ** 2) };
}
export function csv(log) {
  const keys = ['at', 'why', 'name', 'team', 'match', 'start', 'side', 'need', 'stat', 'ask', 'cost', 'p', 'low', 'status', 'live', 'through', 'version', 'result'], safe = (v) => { let t = v === null || v === undefined ? '' : String(v); if (/^[=+\-@\t\r]/.test(t) && !/^-?\d/.test(t)) t = `'${t}`; return /[",\n]/.test(t) ? `"${t.replaceAll('"', '""')}"` : t; };
  return [keys.join(','), ...log.map((e) => keys.map((k) => safe(k === 'at' || k === 'start' ? new Date(e[k]).toISOString() : e[k])).join(','))].join('\n');
}
export default {
  title: () => 'Watchlist', prices: true, enter() { settleLog(); },
  draw(params) {
    const all = rows([...new Map([...slate().games, ...[...state.games.values()].filter((g) => g.state === 'pre' || g.state === 'live')].map((g) => [g.id, g])).values()]).rows.filter((r) => state.watch.has(r.id)), here = new Set(all.map((r) => r.id)), gone = [...state.watch].filter(([id]) => !here.has(id)), s = summaryOf(state.log);
    return [h('header', { class: 'top' }, h('div', {}, h('h1', { tabindex: '-1' }, 'Watchlist'), h('p', { class: 'lead' }, state.watch.size ? `${plural(state.watch.size, 'saved prop')}, kept in this browser only.` : 'Saved props are kept in this browser only.'))), state.storage ? null : note('This browser is blocking storage, so saved props will be lost when you close the page.', 'warn'),
      state.watch.size ? null : empty('Nothing saved yet.', 'Use Save on any prop to follow its price here.', link('#/props', 'Browse props')), all.length ? h('section', { class: 'sheet flush' }, board(all, params, state.settings.columns)) : null,
      gone.length ? h('section', { class: 'sheet flush' }, h('h2', { class: 'pad' }, 'Not on the current board'), table({ caption: 'Saved props without a current row', key: (i) => gone[i][0], head: [{ text: 'Prop', cls: '' }, { text: 'Game' }, { text: 'Model when saved' }, { text: 'Remove' }], rows: gone.map(([id, d]) => [d ? h('span', { class: 'who' }, h('span', { class: 'name' }, d.name), h('span', { class: 'sub' }, `${name(d)}, ${d.team}`)) : h('span', { class: 'sub' }, `Saved in an earlier version: ${id}`), d ? d.match : '', d ? pct(d.p) : '', button('unwatch', 'Remove', { arg: id, label: `Remove ${d?.name || id}` })]) })) : null,
      h('section', { class: 'sheet' }, h('h2', {}, 'Your forward test'), h('p', {}, 'When you save a priced prop, or a price clears every check, the price and forecast are recorded here before the result is known. It stays in this browser.'),
        s ? [h('dl', { class: 'facts' }, [['Settled props', count(s.n)], ['Average forecast', pct(s.forecast, 1)], ['Average cost', pct(s.paid, 1)], ['Came in', pct(s.hit, 1)], ['Profit per contract', signed(100 * s.profit, 1, '¢')], ['Brier, model', s.brier.toFixed(3)], ['Brier, price', s.marketBrier.toFixed(3)]].map(([k, v]) => h('div', {}, h('dt', {}, k), h('dd', {}, v)))), s.n < 200 ? note(`${plural(s.n, 'result is', 'results are')} far too few to judge a rule. Luck dominates below a few hundred.`, 'warn') : null] : h('p', { class: 'strong' }, state.log.length ? `${plural(state.log.length, 'price')} recorded, none settled yet.` : 'No prices recorded yet.'),
        state.log.length ? [h('details', { key: 'log' }, h('summary', {}, 'Recorded prices'), table({ caption: 'Recorded prices', head: [{ text: 'Prop', cls: '' }, { text: 'Recorded' }, { text: 'Price' }, { text: 'Model' }, { text: 'Result' }], rows: [...state.log].reverse().slice(0, 100).map((e) => [`${e.name}, ${name(e)}`, fullStamp(e.at, zone()), odds(e.ask), pct(e.p), { won: 'Came in', lost: 'Did not', none: 'Did not play' }[e.result] || 'Open']) })), h('p', { class: 'row' }, button('export', 'Download as CSV'), button('forget', 'Delete record', { arg: 'log', class: 'plain' }))] : null)];
  },
};
export { statWord };
