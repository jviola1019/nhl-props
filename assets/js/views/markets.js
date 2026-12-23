import { h } from '../ui/dom.js';
import { age, count, empty, link, note, odds, pct, plural, table, tag } from '../ui/parts.js';
import { findPlayer, matchup, slate, view } from '../board.js';
import { quoteState } from '../engine/decision.js';
import { noVig } from '../engine/odds.js';
import { state } from '../store.js';
import { heading, picker, slateNote } from './overview.js';

const latest = (c, side) => { const b = state.books.get(c.slug)?.[side]; return b && b.readAt >= c[side].readAt - 120000 ? b : c[side]; };
export default {
  title: () => 'Markets', prices: true,
  draw(params) {
    const s = slate(), now = Date.now(), lists = s.games.map((g) => ({ g, l: state.listings.get(g.id) }));
    const pick = lists.find((x) => x.g.id === params.game) || lists.find((x) => x.l?.contracts.length) || lists[0], all = pick?.l?.contracts || [], limit = Number(params.n) || 60;
    const sorted = [...all].sort((a, b) => a.name.localeCompare(b.name) || a.stat.localeCompare(b.stat) || a.line - b.line);
    view.wanted = new Set(sorted.slice(0, limit).map((c) => c.slug));
    return [h('header', { class: 'top' }, h('div', {}, h('h1', { tabindex: '-1' }, 'Markets'), h('p', { class: 'lead' }, [heading(s), slateNote(s) || 'Every player contract as Polymarket US lists it, before the model has a say'].join('. ').replace(/\.?$/, '.'))), picker(view.when)),
      lists.length ? h('section', { class: 'sheet flush' }, table({ caption: 'Listings by game', key: (i) => lists[i].g.id, head: [{ text: 'Game', cls: '' }, { text: 'Player contracts' }, { text: 'All markets' }, { text: 'Goals' }, { text: 'Assists' }, { text: 'Points' }, { text: 'Read' }], rows: lists.map(({ g, l }) => { const n = (stat) => count(l?.contracts.filter((c) => c.stat === stat).length || 0); return [link(`#/markets?game=${g.id}`, matchup(g), { class: 'name', 'aria-current': pick?.g === g ? 'true' : null }), l ? count(l.contracts.length) : '', l ? count(l.total) : '', n('goals'), n('assists'), n('points'), l?.error ? 'Unreachable' : l?.readAt ? age(l.readAt) : 'Waiting']; }) })) : null,
      pick ? h('section', { class: 'sheet flush' }, h('h2', { class: 'pad' }, matchup(pick.g)), sorted.length ? [table({ caption: `Contracts for ${matchup(pick.g)}`, key: (i) => sorted[i].slug, head: [{ text: 'Contract', cls: '' }, { text: 'Yes' }, { text: 'No' }, { text: 'Margin' }, { text: 'Yes without margin' }, { text: 'Yes size' }, { text: 'Status' }, { text: 'Matched to' }], rows: sorted.slice(0, limit).map((c) => { const y = latest(c, 'yes'), n = latest(c, 'no'), fair = noVig(y.ask, n.ask), found = findPlayer(c.name, c.team);
        return [h('span', { class: 'who' }, h('span', { class: 'name' }, c.name), h('span', { class: 'sub' }, `${c.line}+ ${c.stat}, ${c.team}`)), y.ask ? odds(y.ask) : 'None', n.ask ? odds(n.ask) : 'None', y.ask && n.ask ? pct(y.ask + n.ask - 1, 1) : '', fair ? pct(fair, 1) : '', y.confirmed ? count(Math.floor(y.size)) : 'Not read', h('span', { class: 'state' }, tag(quoteState(y, now, { live: pick.g.state === 'live' })), age(y.readAt)), found.player ? link(`#/players/${found.player.id}?game=${pick.g.id}`, found.player.name) : h('span', { class: 'warn' }, found.problem === 'ambiguous' ? 'Two players fit' : 'No match')]; }) }), sorted.length > limit ? h('p', { class: 'center' }, h('button', { type: 'button', data: { act: 'more', arg: limit + 60 } }, `Show ${Math.min(60, sorted.length - limit)} more`)) : null]
        : h('div', { class: 'pad' }, h('p', {}, pick.l?.error ? 'Polymarket US could not be reached for this game. Trying again within two minutes.' : pick.l?.missing ? 'Polymarket US has no event for this game yet.' : pick.l ? `No player contracts yet. ${plural(pick.l.total, 'team market')} listed.` : 'Waiting for the first reading.'))) : empty('No games in this view.', slateNote(s)),
      note('Prices come straight from Polymarket US to your browser. Listing prices show as not confirmed until the order book itself is read. Kalshi and Bovada are not shown: Kalshi blocks browser access, and Bovada does not permit automated reading.')];
  },
};
