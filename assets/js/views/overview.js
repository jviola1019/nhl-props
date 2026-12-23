import { h } from '../ui/dom.js';
import { age, button, checks, count, crest, empty, gameLine, legend, link, longDay, note, odds, pct, playerLink, plural, strip, tag, watchButton } from '../ui/parts.js';
import { propName, rows, slate, view } from '../board.js';
import { state } from '../store.js';

export const CHOICES = [['next', 'Next game day'], ['24h', 'Next 24 hours'], ['today', 'Today'], ['tomorrow', 'Tomorrow']];
export function picker(when) {
  const day = /^\d/.test(when) ? when : '';
  return h('div', { class: 'picker', role: 'group', 'aria-label': 'Games to show' }, CHOICES.map(([id, text]) => button('when', text, { arg: id, pressed: when === id })), h('label', { class: 'date' }, h('span', { class: 'sr' }, 'Pick a date'), h('input', { type: 'date', data: { set: 'when' }, value: day })));
}
export function heading(s) {
  const day = s.days[0];
  if (s.when === '24h') return 'Next 24 hours';
  return day ? longDay(day) : 'Schedule';
}
/** One sentence on why the slate looks the way it does. */
export function slateNote(s) {
  const entry = state.days.get(s.days[0]);
  if (s.games.length) return s.skipped ? `No games today. Showing the next game day.` : '';
  if (entry?.error) return 'The schedule could not be loaded. Forecasts still work under Players. Trying again shortly.';
  if (!entry?.readAt) return 'Loading the schedule.';
  const next = state.calendar.find((d) => d > s.days[s.days.length - 1]);
  return `No NHL games on this date.${next ? ` The next game day is ${longDay(next)}.` : ''}`;
}

const box = (title, ...rest) => h('section', { class: 'verdict', 'aria-labelledby': 'verdict' }, h('h2', { id: 'verdict' }, title), ...rest);
function verdict(all, coverage, waiting) {
  const good = all.filter((r) => r.verdict.status === 'clears').sort((a, b) => b.verdict.lowEv - a.verdict.lowEv);
  if (good.length) {
    return h('section', { class: 'verdict found', 'aria-labelledby': 'verdict' }, h('h2', { id: 'verdict' }, `${plural(good.length, 'price')} ${good.length === 1 ? 'clears' : 'clear'} every check`),
      note(`From ${plural(coverage.posted, 'posted contract')}. The rule behind this list has never been tested against past prices, so treat it as research.`), legend(),
      h('ul', { class: 'picks' }, good.slice(0, 5).map((r) => h('li', { key: r.id }, h('div', { class: 'who' }, playerLink(r), h('span', { class: 'sub' }, `${propName(r)}, ${r.player.team}`)), strip({ ...r.verdict, cost: r.verdict.cost }), h('dl', { class: 'pair' }, h('div', {}, h('dt', {}, 'Pay'), h('dd', { class: 'market' }, odds(r.verdict.ask))), h('div', {}, h('dt', {}, 'Fair'), h('dd', { class: 'model' }, odds(r.verdict.p)))), h('span', { class: 'state' }, tag(r.verdict.state), age(r.quote.readAt)), watchButton(r)))));
  }
  if (waiting) return box('Checking prices.', h('p', {}, 'Reading what is posted and comparing it with the model.'));
  const failed = coverage?.posted ? 0 : [...state.listings.values()].filter((l) => l.error).length;
  let reason = 'Prices are read as they are posted and checked against the low end of the model range.';
  if (!coverage || !coverage.open) reason = 'There are no upcoming games in this view.';
  else if ([...state.listings.values()].every((l) => l.error) && state.listings.size) reason = 'Polymarket US could not be reached, so no price could be checked.';
  else if (failed) reason = `Prices for ${plural(failed, 'game')} could not be read, so nothing there could be checked.`;
  else if (!coverage.posted) reason = `Polymarket US has not posted player prices for ${coverage.open === 1 ? 'this game' : `these ${coverage.open} games`} yet. They usually appear closer to puck drop.`;
  else { const near = all.filter((r) => r.verdict.status === 'blocked' || r.verdict.status === 'suspect').length; reason = `${plural(coverage.priced, 'contract was', 'contracts were')} compared with the model. ${near ? `${plural(near, 'looks', 'look')} good on price alone but ${near === 1 ? 'fails' : 'fail'} another check.` : 'None pays enough at the low end of the model range.'}`; }
  return box('No qualifying opportunities at current prices.', h('p', {}, reason), coverage?.posted ? h('p', {}, link('#/props?status=priced', 'See every priced prop')) : null);
}
function funnel(c) {
  const steps = [['Scheduled games', c.games], ['Players expected to dress', c.expected], ['Lineups confirmed', c.confirmed], ['Player prices posted', c.posted], ['Covered by the model', c.priced], ['Book read, deep and tight', c.executable], ['Clear every check', c.clears]];
  return h('section', { class: 'sheet', 'aria-labelledby': 'coverage' }, h('h2', { id: 'coverage' }, 'What was checked'), h('dl', { class: 'funnel' }, steps.map(([name, n]) => h('div', { class: n ? '' : 'zero' }, h('dt', {}, name), h('dd', {}, count(n))))),
    c.unmatched ? note(`${plural(c.unmatched, 'posted price')} could not be tied to one player, so ${c.unmatched === 1 ? 'it was' : 'they were'} left out.`) : null, c.hurt ? note(`${plural(c.hurt, 'player')} on the injury report ${c.hurt === 1 ? 'is' : 'are'} excluded.`) : null,
    state.injuries.error && !state.injuries.readAt ? note('The injury report is unavailable, so nothing can qualify.', 'warn') : null);
}
export function gameRow(g) {
  const posted = state.listings.get(g.id)?.contracts.length || 0, scored = g.state === 'live' || g.state === 'final';
  const club = (c, other) => h('span', { class: `club${scored && c.score < other.score ? ' lost' : ''}` }, crest(c, 24), h('span', {}, c.short), scored ? h('b', {}, String(c.score ?? '')) : null);
  return h('li', { key: g.id }, h('a', { href: `#/games/${g.id}`, class: `game ${g.state}` }, h('span', { class: 'clubs' }, club(g.away, g.home), club(g.home, g.away)), h('span', { class: 'when' }, h('b', { class: g.state === 'live' ? 'good' : '' }, gameLine(g)), h('span', { class: 'sub' }, g.state === 'pre' || g.state === 'live' ? (posted ? `${count(posted)} prices` : 'No player prices') : ''))));
}
function leaders(all) {
  const best = (event) => all.filter((r) => r.event === event && r.side === 'Yes' && r.look.dress >= 0.5).sort((a, b) => b.verdict.p - a.verdict.p || a.player.id - b.player.id).slice(0, 5);
  return h('section', { class: 'sheet', 'aria-labelledby': 'forecasts' }, h('h2', { id: 'forecasts' }, 'Highest forecasts'), note('Most likely outcomes, not bets. A likely outcome can still be a bad price.'),
    h('div', { class: 'thirds' }, [['p1', '1+ points'], ['g1', '1+ goals'], ['a1', '1+ assists']].map(([id, text]) => h('div', {}, h('h3', {}, text), h('ol', { class: 'rank' }, best(id).map((r) => h('li', { key: r.id }, playerLink(r), h('span', { class: 'sub' }, `${r.player.team} ${r.look.home ? 'v' : 'at'} ${r.look.rival}`), h('b', { class: 'model' }, pct(r.verdict.p, 0)), h('span', {}, odds(r.verdict.p)))))))), h('p', {}, link('#/props', 'All forecasts and prices')));
}
export default {
  title: () => 'Overview', prices: true,
  draw() {
    const s = slate(), { rows: all, coverage } = rows(s.games), text = slateNote(s), day = state.days.get(s.days[0]), ready = (s.games.length || day?.readAt || day?.error) && (state.model || state.modelError);
    const waiting = !ready || s.games.some((g) => g.state !== 'final' && g.state !== 'halted' && !state.listings.has(g.id));
    return [h('header', { class: 'top' }, h('div', {}, h('h1', { tabindex: '-1' }, heading(s)), h('p', { class: 'lead' }, [s.games.length ? plural(s.games.length, 'game') : '', text].filter(Boolean).join('. ').replace('..', '.'))), picker(view.when)),
      state.model || !state.modelError ? verdict(all, coverage, waiting) : empty('Forecasts could not be loaded.', 'Reload the page, or check Settings for the cause.'),
      ready ? h('div', { class: 'two' }, h('section', { class: 'sheet', 'aria-labelledby': 'games' }, h('h2', { id: 'games' }, 'Games'), s.games.length ? h('ul', { class: 'games' }, s.games.map(gameRow)) : h('p', {}, text)), coverage ? funnel(coverage) : null) : null,
      all.length ? leaders(all) : null];
  },
};
export { checks };
