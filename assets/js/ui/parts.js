// Shared pieces: number formats, the price strip, state tags, tables and empty states.
import { h } from './dom.js';
import { show } from '../engine/odds.js';
import { CHECKS } from '../engine/decision.js';
import { ago, clockTime, dayName } from '../engine/time.js';
import { propName } from '../board.js';
import { state, zone } from '../store.js';

export const pct = (p, digits) => (!Number.isFinite(p) ? '' : p > 0.999 && p < 1 ? '>99.9%' : p > 0 && p < 0.001 ? '<0.1%' : `${(100 * p).toFixed(digits ?? (p < 0.0995 || p > 0.9005 ? 1 : 0))}%`);
export const signed = (v, digits = 1, unit = '') => (Number.isFinite(v) ? `${v > 0 ? '+' : v < 0 ? '-' : ''}${Math.abs(v).toFixed(digits)}${unit}` : '');
export const count = (n) => new Intl.NumberFormat('en-US').format(n);
/** Past 200 to 1 the exact fair price is model noise, so say so in words. */
export const odds = (p) => (p > 200 / 201 && p < 1 ? 'Near certain' : p > 0 && p < 1 / 201 ? 'Near zero' : show(p, state.settings.odds));
export const time = (stamp) => clockTime(stamp, zone());
export const plural = (n, one, many = `${one}s`) => `${count(n)} ${n === 1 ? one : many}`;
export const age = (stamp, prefix = '') => h('span', { class: 'age', data: { stamp: stamp || '', prefix } }, prefix + ago(Date.now() - (stamp || NaN)));

export const STATES = { LIVE: ['Live', 'good'], FRESH: ['Fresh', 'good'], DELAYED: ['Delayed', 'warn'], STALE: ['Stale', 'warn'], UNAVAILABLE: ['No price', 'off'], UNVERIFIED: ['Not confirmed', 'warn'], SUSPENDED: ['Suspended', 'warn'], SETTLED: ['Settled', 'off'] };
export const tag = (code) => h('span', { class: `tag ${STATES[code][1]}` }, STATES[code][0]);
export const VERDICTS = { clears: 'Clears every check', suspect: 'Check the news first', blocked: 'Value, but blocked', priced: 'No value at this price', unpriced: 'No price posted' };

/** Model range as a blue band, model estimate as its centre, price to pay as a red line, on a 0 to 100% scale. */
export function strip(v, wide = false) {
  const x = (p) => `${(100 * Math.min(1, Math.max(0, p))).toFixed(2)}%`;
  const label = `Model ${pct(v.p)}, range ${pct(v.low)} to ${pct(v.high)}${v.cost ? `. Price to pay ${pct(v.cost)}` : '. No price'}`;
  return h('span', { class: `strip${wide ? ' wide' : ''}`, role: 'img', 'aria-label': label, data: { tip: label } },
    h('span', { class: 'band', vars: { x: x(v.low), w: x(v.high - v.low) } }), h('span', { class: 'mid', vars: { x: x(v.p) } }), v.cost ? h('span', { class: 'price', vars: { x: x(v.cost) } }) : null);
}
export const legend = () => h('p', { class: 'legend' }, h('span', { class: 'swatch band', 'aria-hidden': 'true' }), 'Model, 90% range', h('span', { class: 'swatch price', 'aria-hidden': 'true' }), 'Price to pay, with fee');

export const link = (href, text, props = {}) => h('a', { href, ...props }, text);
export const playerLink = (row, text = row.player.name) => link(`#/players/${row.player.id}?game=${row.game.id}`, text, { class: 'name' });
export const button = (act, text, props = {}) => h('button', { type: 'button', data: { act, arg: props.arg }, class: props.class, 'aria-pressed': props.pressed === undefined ? null : String(props.pressed), 'aria-label': props.label, disabled: props.disabled }, text);
export const empty = (title, text, ...more) => h('div', { class: 'empty' }, h('p', { class: 'strong' }, title), text ? h('p', {}, text) : null, ...more);
export const note = (text, kind = '') => h('p', { class: `note ${kind}` }, text);

export function table({ caption, head, rows, cls = '', key }) {
  return h('div', { class: 'scroll', tabindex: '0', role: 'region', 'aria-label': caption }, h('table', { class: cls, role: 'table' }, h('caption', { class: 'sr' }, caption),
    h('thead', { role: 'rowgroup' }, h('tr', { role: 'row' }, head.map((c) => h('th', { scope: 'col', role: 'columnheader', class: c.cls ?? 'num', 'aria-sort': c.sort }, c.act ? button('sort', c.text, { arg: c.act, class: 'sort' }) : c.text)))),
    h('tbody', { role: 'rowgroup' }, rows.map((cells, i) => h('tr', { role: 'row', key: key ? key(i) : null }, cells.map((c, j) => (j === 0 ? h('th', { scope: 'row', role: 'rowheader' }, c) : h('td', { role: 'cell', class: head[j].cls ?? 'num', data: { label: head[j].text } }, c))))))));
}

export function watchButton(row) {
  const on = state.watch.has(row.id);
  return button('watch', on ? 'Saved' : 'Save', { arg: row.id, pressed: on, class: 'save', label: `${on ? 'Saved' : 'Save'} ${row.player.name}, ${propName(row)}` });
}
/** The list of checks behind a verdict, with plain words for each failure. */
export const checks = (v) => h('ul', { class: 'checks' }, Object.entries(CHECKS).filter(([k]) => k in v.checks).map(([k, text]) => h('li', { class: v.checks[k] ? 'pass' : 'fail' }, h('span', { class: 'sr' }, v.checks[k] ? 'Passed: ' : 'Failed: '), text)));

export function gameLine(g) {
  if (g.state === 'live') return g.detail || 'Under way';
  if (g.state === 'final') return g.detail || 'Final';
  if (g.state === 'halted') return g.detail || 'Postponed';
  return `${time(g.start)}${g.delayed ? ', delayed' : ''}`;
}
/** The full crests weigh 20 KB or more. The provider can send them at the drawn size for under 2 KB; if that ever fails, the full ones are used. */
let resizer = true;
export const fullCrests = () => { resizer = false; };
const crestAt = (url, size) => (resizer && url.startsWith('https://a.espncdn.com/i/teamlogos/') ? `https://a.espncdn.com/combiner/i?img=${new URL(url).pathname}&w=${size * 2}&h=${size * 2}` : url);
export const crest = (club, size = 28) => (club.logo ? h('img', { src: crestAt(club.logo, size > 28 ? 56 : 28), alt: '', width: size, height: size, loading: 'lazy', class: 'crest' }) : h('span', { class: 'crest blank', 'aria-hidden': 'true' }));
export const longDay = dayName;
